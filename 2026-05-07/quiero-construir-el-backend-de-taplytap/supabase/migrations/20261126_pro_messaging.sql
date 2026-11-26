-- TaplyTap Pro: mensajes de WhatsApp (cola, topes y bajas).
-- Tablas nuevas, columnas en businesses y contacts, y funciones que solo ejecuta el servidor
-- con la llave de servicio. Ninguna tabla es legible por anon ni authenticated.

alter table public.businesses
  add column if not exists plan text,
  add column if not exists plan_set_at timestamptz;

do $$
begin
  alter table public.businesses
    add constraint businesses_plan_check check (plan in ('basico', 'intermedio', 'pro'));
exception
  when duplicate_object then null;
end $$;

alter table public.contacts
  add column if not exists opted_out_at timestamptz;

create table if not exists public.message_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  welcome_on boolean not null default false,
  birthday_on boolean not null default false,
  inactive_on boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Día (hora de Ciudad de México) en que ya se revisaron los cumpleaños y los inactivos de cada negocio.
alter table public.message_settings
  add column if not exists birthday_enqueued_on date,
  add column if not exists inactive_enqueued_on date;

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  segment text not null check (segment in ('todos', 'frecuentes', 'inactivos', 'cumple-mes')),
  text text not null check (char_length(text) between 1 and 160),
  status text not null check (status in ('scheduled', 'queued', 'sent', 'cancelled')),
  scheduled_for timestamptz not null,
  recipients_count int,
  created_at timestamptz not null default now()
);
create index if not exists campaigns_business_created_idx on public.campaigns (business_id, created_at desc);

create table if not exists public.outbox_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  kind text not null check (kind in ('welcome', 'birthday', 'inactive', 'campaign')),
  campaign_id uuid references public.campaigns(id) on delete cascade,
  template_name text not null,
  template_params jsonb not null default '[]'::jsonb,
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  skip_reason text,
  attempts int not null default 0,
  dedupe_key text not null unique,
  scheduled_for timestamptz not null default now(),
  -- Pasado este instante el mensaje ya no tiene sentido (cumpleaños de ayer, bienvenida de hace días): se omite.
  expires_at timestamptz,
  claimed_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now()
);
create index if not exists outbox_messages_status_scheduled_idx
  on public.outbox_messages (status, scheduled_for);
create index if not exists outbox_messages_business_created_idx
  on public.outbox_messages (business_id, created_at desc);

create table if not exists public.message_usage (
  business_id uuid not null references public.businesses(id) on delete cascade,
  month date not null,
  sent int not null default 0,
  primary key (business_id, month)
);

drop trigger if exists set_message_settings_updated_at on public.message_settings;
create trigger set_message_settings_updated_at
before update on public.message_settings
for each row
execute function public.set_updated_at();

alter table public.message_settings enable row level security;
alter table public.campaigns enable row level security;
alter table public.outbox_messages enable row level security;
alter table public.message_usage enable row level security;

drop policy if exists "Deny public message settings access" on public.message_settings;
create policy "Deny public message settings access"
on public.message_settings
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public campaigns access" on public.campaigns;
create policy "Deny public campaigns access"
on public.campaigns
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public outbox access" on public.outbox_messages;
create policy "Deny public outbox access"
on public.outbox_messages
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public message usage access" on public.message_usage;
create policy "Deny public message usage access"
on public.message_usage
for all
to anon, authenticated
using (false)
with check (false);

-- Tope mensual de envíos por plan. Único lugar de SQL donde viven los números.
create or replace function public.pro_plan_cap(p_plan text)
returns int
language sql
immutable
set search_path = public
as $$
  select case p_plan
    when 'basico' then 100
    when 'intermedio' then 400
    when 'pro' then 1000
    else 0
  end;
$$;

-- Qué tipos de mensaje permite cada plan. Único lugar de SQL donde vive esta regla (el espejo en
-- TypeScript es planAllows, y una prueba comprueba que coincidan): básico solo felicita; intermedio
-- y pro envían los cuatro tipos; sin plan, nada.
create or replace function public.pro_plan_allows(p_plan text, p_kind text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select case p_plan
    when 'basico' then coalesce(p_kind = 'birthday', false)
    when 'intermedio' then coalesce(p_kind in ('welcome', 'birthday', 'inactive', 'campaign'), false)
    when 'pro' then coalesce(p_kind in ('welcome', 'birthday', 'inactive', 'campaign'), false)
    else false
  end;
$$;

-- Encola un mensaje. Solo si el contacto es del negocio, dio su consentimiento y no se dio de
-- baja, y (si hay campaña) la campaña es del mismo negocio. Devuelve si insertó algo.
create or replace function public.pro_enqueue_message(
  p_business_id uuid,
  p_contact_id uuid,
  p_kind text,
  p_campaign_id uuid,
  p_template_name text,
  p_template_params jsonb,
  p_dedupe_key text,
  p_scheduled_for timestamptz,
  p_expires_at timestamptz default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if p_campaign_id is not null and not exists (
    select 1 from public.campaigns cp
    where cp.id = p_campaign_id and cp.business_id = p_business_id
  ) then
    return false;
  end if;

  insert into public.outbox_messages as o (
    business_id, contact_id, kind, campaign_id, template_name, template_params, dedupe_key, scheduled_for,
    expires_at
  )
  select
    c.business_id, c.id, p_kind, p_campaign_id, p_template_name,
    coalesce(p_template_params, '[]'::jsonb), p_dedupe_key, coalesce(p_scheduled_for, now()),
    p_expires_at
  from public.contacts c
  where c.id = p_contact_id
    and c.business_id = p_business_id
    and c.opt_in
    and c.opted_out_at is null
  on conflict (dedupe_key) do nothing;

  return found;
end;
$$;

-- Toma mensajes para enviar. Las dos llamadas simultáneas se serializan con un candado de
-- transacción (la cuenta de topes es global) y cada renglón se toma con skip locked.
create or replace function public.pro_claim_outbox(p_limit int, p_daily_cap int, p_now timestamptz)
returns setof public.outbox_messages
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_month date := date_trunc('month', p_now at time zone 'America/Mexico_City')::date;
  v_recipients text[];
  v_remaining jsonb := '{}'::jsonb;
  v_claimed int := 0;
  v_cap int := coalesce(p_daily_cap, 0);
  v_left int;
  r record;
  v_row public.outbox_messages%rowtype;
begin
  if p_limit is null or p_limit <= 0 then
    return;
  end if;

  perform pg_advisory_xact_lock(hashtext('pro_claim_outbox'));

  -- (a) Renglones atorados en sending más de 10 minutos vuelven a la cola mientras tengan menos de
  -- 3 intentos (conservan claimed_at para que pro_mark_sent reconozca el envío tardío del primer
  -- trabajador); con 3 o más intentos pasan a failed con last_error 'stale'.
  update public.outbox_messages o
  set status = case when o.attempts < 3 then 'queued' else 'failed' end,
      last_error = case when o.attempts < 3 then o.last_error else 'stale' end
  where o.id in (
    select s.id from public.outbox_messages s
    where s.status = 'sending' and s.claimed_at < p_now - interval '10 minutes'
    for update skip locked
  );

  -- (a2) Lo que ya venció (cumpleaños de ayer, bienvenida de hace días) se omite: nunca se envía tarde.
  update public.outbox_messages o
  set status = 'skipped', skip_reason = 'expired'
  where o.id in (
    select e.id from public.outbox_messages e
    where e.status = 'queued' and e.expires_at is not null and e.expires_at <= p_now
    for update skip locked
  );

  -- (b) Vencidos que ya no se pueden enviar: sin consentimiento, sin plan o sin cupo del mes.
  update public.outbox_messages o
  set status = 'skipped',
      skip_reason = case
        when c.opt_in is not true or c.opted_out_at is not null then 'opted_out'
        when pro_plan_cap(b.plan) = 0 then 'no_plan'
        else 'plan_cap'
      end
  from public.contacts c, public.businesses b
  where c.id = o.contact_id
    and b.id = o.business_id
    and o.id in (
      select q.id
      from public.outbox_messages q
      join public.contacts qc on qc.id = q.contact_id
      join public.businesses qb on qb.id = q.business_id
      left join public.message_usage u on u.business_id = q.business_id and u.month = v_month
      where q.status = 'queued'
        and q.scheduled_for <= p_now
        and (
          qc.opt_in is not true
          or qc.opted_out_at is not null
          or pro_plan_cap(qb.plan) = 0
          or coalesce(u.sent, 0) >= pro_plan_cap(qb.plan)
        )
      for update of q skip locked
    );

  -- Destinatarios distintos que ya cuentan en las últimas 24 horas (enviados o en envío).
  select coalesce(array_agg(distinct c.whatsapp), '{}'::text[])
  into v_recipients
  from public.outbox_messages o
  join public.contacts c on c.id = o.contact_id
  where (o.status = 'sent' and o.sent_at > p_now - interval '24 hours')
     or o.status = 'sending';

  -- (c) Toma los vencidos en orden, respetando tope diario, tope mensual y p_limit.
  for r in
    select o.id, o.business_id, c.whatsapp, pro_plan_cap(b.plan) as cap
    from public.outbox_messages o
    join public.contacts c on c.id = o.contact_id
    join public.businesses b on b.id = o.business_id
    where o.status = 'queued'
      and o.scheduled_for <= p_now
      and c.opt_in
      and c.opted_out_at is null
      and pro_plan_cap(b.plan) > 0
    order by case o.kind when 'welcome' then 0 when 'birthday' then 1 when 'inactive' then 2 else 3 end,
             o.scheduled_for, o.created_at, o.id
    for update of o skip locked
  loop
    if not v_remaining ? r.business_id::text then
      select r.cap
             - coalesce((select u.sent from public.message_usage u
                         where u.business_id = r.business_id and u.month = v_month), 0)
             - (select count(*)::int from public.outbox_messages s
                where s.business_id = r.business_id and s.status = 'sending')
      into v_left;
      v_remaining := v_remaining || jsonb_build_object(r.business_id::text, v_left);
    end if;

    if (v_remaining ->> r.business_id::text)::int <= 0 then
      continue;
    end if;

    if not (r.whatsapp = any (v_recipients)) then
      if coalesce(array_length(v_recipients, 1), 0) >= v_cap then
        continue;
      end if;
      v_recipients := v_recipients || r.whatsapp;
    end if;

    update public.outbox_messages o
    set status = 'sending', claimed_at = p_now, attempts = o.attempts + 1
    where o.id = r.id
    returning o.* into v_row;

    v_remaining := v_remaining || jsonb_build_object(
      r.business_id::text, (v_remaining ->> r.business_id::text)::int - 1
    );
    v_claimed := v_claimed + 1;
    return next v_row;
    exit when v_claimed >= p_limit;
  end loop;

  return;
end;
$$;

-- Marca un envío como hecho y suma el uso del mes, una sola vez. Acepta un renglón en sending o
-- uno que volvió a queued tras atorarse (claimed_at no nulo): el primer envío sí ocurrió.
create or replace function public.pro_mark_sent(p_id uuid, p_provider_message_id text, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_business_id uuid;
begin
  update public.outbox_messages o
  set status = 'sent', sent_at = p_now, provider_message_id = p_provider_message_id, last_error = null
  where o.id = p_id
    and (o.status = 'sending' or (o.status = 'queued' and o.claimed_at is not null))
  returning o.business_id into v_business_id;

  if not found then
    return false;
  end if;

  insert into public.message_usage as u (business_id, month, sent)
  values (v_business_id, date_trunc('month', p_now at time zone 'America/Mexico_City')::date, 1)
  on conflict (business_id, month) do update set sent = u.sent + 1;

  return true;
end;
$$;

-- Registra un fallo. Con reintento y menos de 3 intentos vuelve a la cola en 15 minutos.
-- Devuelve el estado nuevo ('queued' o 'failed'), o nulo si el renglón no estaba en sending.
create or replace function public.pro_mark_failed(p_id uuid, p_error text, p_retry boolean, p_now timestamptz)
returns text
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_status text;
begin
  update public.outbox_messages o
  set status = case when coalesce(p_retry, false) and o.attempts < 3 then 'queued' else 'failed' end,
      scheduled_for = case
        when coalesce(p_retry, false) and o.attempts < 3 then p_now + interval '15 minutes'
        else o.scheduled_for
      end,
      claimed_at = null,
      last_error = left(p_error, 300)
  where o.id = p_id and o.status = 'sending'
  returning o.status into v_status;

  return v_status;
end;
$$;

-- Baja de un WhatsApp en un negocio: marca los contactos y detiene lo que seguía en cola.
-- Devuelve cuántos contactos cambiaron (los que ya estaban dados de baja no se cuentan).
create or replace function public.pro_opt_out(p_business_id uuid, p_whatsapp text, p_now timestamptz)
returns int
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_count int;
begin
  update public.contacts c
  set opted_out_at = p_now
  where c.business_id = p_business_id
    and c.whatsapp = p_whatsapp
    and c.opted_out_at is null;
  get diagnostics v_count = row_count;

  update public.outbox_messages o
  set status = 'skipped', skip_reason = 'opted_out'
  where o.business_id = p_business_id
    and o.status = 'queued'
    and o.contact_id in (
      select c.id from public.contacts c
      where c.business_id = p_business_id and c.whatsapp = p_whatsapp
    );

  return v_count;
end;
$$;

-- Última revisión antes de llamar al proveedor. Devuelve el WhatsApp si todo sigue vigente; si no,
-- y el renglón estaba en sending, lo marca skipped con la razón y no devuelve nada. Razones, en
-- orden de prioridad: opted_out (sin consentimiento o dado de baja), no_plan (sin plan), disabled
-- (el plan actual ya no permite ese tipo, el dueño apagó el ajuste de ese tipo o no tiene ajustes,
-- o la campaña se canceló) y expired (el mensaje ya venció). Cualquier otro estado del renglón: sin filas y sin cambios.
create or replace function public.pro_begin_send(p_id uuid, p_now timestamptz)
returns table (whatsapp text)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_status text;
  v_kind text;
  v_campaign_id uuid;
  v_contact_id uuid;
  v_business_id uuid;
  v_opt_in boolean;
  v_opted_out_at timestamptz;
  v_expires_at timestamptz;
  v_whatsapp text;
  v_plan text;
  v_reason text;
begin
  select o.status, o.kind, o.campaign_id, o.contact_id, o.business_id, o.expires_at
  into v_status, v_kind, v_campaign_id, v_contact_id, v_business_id, v_expires_at
  from public.outbox_messages o
  where o.id = p_id
  for update;

  if not found or v_status <> 'sending' then
    return;
  end if;

  select c.opt_in, c.opted_out_at, c.whatsapp
  into v_opt_in, v_opted_out_at, v_whatsapp
  from public.contacts c
  where c.id = v_contact_id;

  select b.plan into v_plan from public.businesses b where b.id = v_business_id;

  if v_opt_in is not true or v_opted_out_at is not null then
    v_reason := 'opted_out';
  elsif pro_plan_cap(v_plan) <= 0 then
    v_reason := 'no_plan';
  elsif not pro_plan_allows(v_plan, v_kind) then
    v_reason := 'disabled';
  elsif v_kind = 'welcome' and not coalesce(
    (select s.welcome_on from public.message_settings s where s.business_id = v_business_id), false
  ) then
    v_reason := 'disabled';
  elsif v_kind = 'birthday' and not coalesce(
    (select s.birthday_on from public.message_settings s where s.business_id = v_business_id), false
  ) then
    v_reason := 'disabled';
  elsif v_kind = 'inactive' and not coalesce(
    (select s.inactive_on from public.message_settings s where s.business_id = v_business_id), false
  ) then
    v_reason := 'disabled';
  elsif v_kind = 'campaign' and exists (
    select 1 from public.campaigns cp where cp.id = v_campaign_id and cp.status = 'cancelled'
  ) then
    v_reason := 'disabled';
  elsif v_expires_at is not null and v_expires_at <= p_now then
    v_reason := 'expired';
  end if;

  if v_reason is not null then
    update public.outbox_messages o
    set status = 'skipped', skip_reason = v_reason
    where o.id = p_id;
    return;
  end if;

  whatsapp := v_whatsapp;
  return next;
end;
$$;

-- Devuelve a la cola un renglón tomado que no se llegó a intentar (sin gastar un intento).
create or replace function public.pro_release_claim(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  update public.outbox_messages o
  set status = 'queued', attempts = greatest(o.attempts - 1, 0), claimed_at = null
  where o.id = p_id and o.status = 'sending';
  return found;
end;
$$;

-- Omite un renglón tomado (solo desde sending), por ejemplo cuando el proveedor avisa que el cliente
-- dejó de recibir mensajes comerciales. Devuelve si cambió algo.
create or replace function public.pro_skip_claimed(p_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  update public.outbox_messages o
  set status = 'skipped', skip_reason = p_reason, claimed_at = null
  where o.id = p_id and o.status = 'sending';
  return found;
end;
$$;

revoke all on function public.pro_plan_cap(text) from public, anon, authenticated;
revoke all on function public.pro_plan_allows(text, text) from public, anon, authenticated;
revoke all on function public.pro_enqueue_message(uuid, uuid, text, uuid, text, jsonb, text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.pro_claim_outbox(int, int, timestamptz) from public, anon, authenticated;
revoke all on function public.pro_mark_sent(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.pro_mark_failed(uuid, text, boolean, timestamptz) from public, anon, authenticated;
revoke all on function public.pro_opt_out(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.pro_begin_send(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.pro_release_claim(uuid) from public, anon, authenticated;
grant execute on function public.pro_plan_cap(text) to service_role;
grant execute on function public.pro_plan_allows(text, text) to service_role;
grant execute on function public.pro_begin_send(uuid, timestamptz) to service_role;
grant execute on function public.pro_release_claim(uuid) to service_role;
grant execute on function public.pro_enqueue_message(uuid, uuid, text, uuid, text, jsonb, text, timestamptz, timestamptz) to service_role;
grant execute on function public.pro_claim_outbox(int, int, timestamptz) to service_role;
grant execute on function public.pro_mark_sent(uuid, text, timestamptz) to service_role;
grant execute on function public.pro_mark_failed(uuid, text, boolean, timestamptz) to service_role;
grant execute on function public.pro_opt_out(uuid, text, timestamptz) to service_role;
revoke all on function public.pro_skip_claimed(uuid, text) from public, anon, authenticated;
grant execute on function public.pro_skip_claimed(uuid, text) to service_role;
