-- TaplyTap Pro: encender la placa (captura de contactos).
-- Tablas nuevas, dos columnas en qr_codes y tres funciones que solo ejecuta el servidor
-- con la llave de servicio. Ninguna tabla es legible por anon ni authenticated.

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  giro text not null default 'otro'
    check (giro in ('restaurante', 'barberia', 'salon-spa', 'gimnasio', 'clinica', 'otro')),
  google_review_url text check (google_review_url is null or google_review_url ~ '^https://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.qr_codes
  add column if not exists business_id uuid references public.businesses(id) on delete set null,
  add column if not exists mode text not null default 'review';

do $$
begin
  alter table public.qr_codes
    add constraint qr_codes_mode_check check (mode in ('review', 'capture'));
exception
  when duplicate_object then null;
end $$;

create index if not exists qr_codes_business_id_idx on public.qr_codes (business_id);

create table if not exists public.benefits (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  kind text not null check (kind in ('wifi', 'menu', 'cupon', 'otro')),
  title text not null check (char_length(title) between 1 and 60),
  value text not null check (char_length(value) between 1 and 500),
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists benefits_business_id_idx on public.benefits (business_id, sort_order);

create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  whatsapp text not null check (whatsapp ~ '^[0-9]{10}$'),
  email text,
  birthday date,
  opt_in boolean not null,
  opt_in_at timestamptz,
  visit_count int not null default 1,
  last_visit_at timestamptz not null default now(),
  first_qr_code_id uuid references public.qr_codes(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint contacts_business_whatsapp_key unique (business_id, whatsapp)
);
create index if not exists contacts_business_created_idx on public.contacts (business_id, created_at desc);
create index if not exists contacts_business_last_visit_idx on public.contacts (business_id, last_visit_at);

create table if not exists public.visit_feedback (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  rating int check (rating between 1 and 5),
  message text check (message is null or char_length(message) <= 1200),
  created_at timestamptz not null default now()
);
create index if not exists visit_feedback_business_created_idx on public.visit_feedback (business_id, created_at desc);

drop trigger if exists set_businesses_updated_at on public.businesses;
create trigger set_businesses_updated_at
before update on public.businesses
for each row
execute function public.set_updated_at();

drop trigger if exists set_benefits_updated_at on public.benefits;
create trigger set_benefits_updated_at
before update on public.benefits
for each row
execute function public.set_updated_at();

alter table public.businesses enable row level security;
alter table public.benefits enable row level security;
alter table public.contacts enable row level security;
alter table public.visit_feedback enable row level security;

drop policy if exists "Deny public businesses access" on public.businesses;
create policy "Deny public businesses access"
on public.businesses
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public benefits access" on public.benefits;
create policy "Deny public benefits access"
on public.benefits
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public contacts access" on public.contacts;
create policy "Deny public contacts access"
on public.contacts
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public visit feedback access" on public.visit_feedback;
create policy "Deny public visit feedback access"
on public.visit_feedback
for all
to anon, authenticated
using (false)
with check (false);

-- Cambia el modo de una placa del dueño. Sin filas si la placa no es suya o no está activa.
create or replace function public.pro_set_plate_mode(p_user_id uuid, p_code text, p_mode text)
returns table (code text, mode text, business_id uuid)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_plate public.qr_codes%rowtype;
  v_business_id uuid;
  v_name text;
  v_review_url text;
begin
  if p_mode is null or p_mode not in ('review', 'capture') then
    return;
  end if;

  select q.* into v_plate
  from public.qr_codes q
  where q.code = p_code
    and q.owner_user_id = p_user_id
    and q.status = 'active'
  for update;

  if not found then
    return;
  end if;

  if p_mode = 'review' then
    update public.qr_codes q set mode = 'review' where q.id = v_plate.id;
    return query select v_plate.code, 'review'::text, v_plate.business_id;
    return;
  end if;

  v_name := left(btrim(coalesce(v_plate.business_name, '')), 80);
  if char_length(v_name) < 2 then
    v_name := 'Mi negocio';
  end if;

  v_review_url := v_plate.destination_url;
  if v_review_url is null or v_review_url !~ '^https://' then
    v_review_url := null;
  end if;

  insert into public.businesses as b (owner_user_id, name, google_review_url)
  values (p_user_id, v_name, v_review_url)
  on conflict (owner_user_id) do nothing;

  select b.id into v_business_id
  from public.businesses b
  where b.owner_user_id = p_user_id;

  update public.qr_codes q
  set mode = 'capture', business_id = v_business_id
  where q.id = v_plate.id;

  return query select v_plate.code, 'capture'::text, v_business_id;
end;
$$;

-- Registra (o reconoce) a un contacto en una placa en modo captura.
create or replace function public.pro_register_contact(
  p_code text,
  p_name text,
  p_whatsapp text,
  p_email text,
  p_birthday date
)
returns table (contact_id uuid, business_id uuid, is_new boolean)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_plate public.qr_codes%rowtype;
begin
  -- El negocio de la placa debe pertenecer a su dueño ACTUAL.
  select q.* into v_plate
  from public.qr_codes q
  join public.businesses bz on bz.id = q.business_id and bz.owner_user_id = q.owner_user_id
  where q.code = p_code
    and q.status = 'active'
    and q.mode = 'capture'
    and q.business_id is not null;

  if not found then
    return;
  end if;

  return query
  insert into public.contacts as c (
    business_id, name, whatsapp, email, birthday, opt_in, opt_in_at, first_qr_code_id
  )
  values (
    v_plate.business_id, p_name, p_whatsapp, p_email, p_birthday, true, now(), v_plate.id
  )
  on conflict (business_id, whatsapp) do update
  -- Quien ya está registrado no puede ser pisado por un tercero que conozca su WhatsApp:
  -- nombre intacto, correo y cumpleaños solo se rellenan si estaban vacíos.
  set name = c.name,
      email = coalesce(c.email, excluded.email),
      birthday = coalesce(c.birthday, excluded.birthday),
      opt_in = c.opt_in or excluded.opt_in,
      opt_in_at = coalesce(c.opt_in_at, excluded.opt_in_at),
      last_visit_at = now()
  returning c.id, c.business_id, (c.xmax = 0);
end;
$$;

-- Cuenta una visita (máximo una por hora por contacto).
create or replace function public.pro_record_visit(p_code text, p_contact_id uuid)
returns table (visit_count int, counted boolean)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_business_id uuid;
  v_count int;
begin
  select q.business_id into v_business_id
  from public.qr_codes q
  join public.businesses bz on bz.id = q.business_id and bz.owner_user_id = q.owner_user_id
  where q.code = p_code
    and q.status = 'active'
    and q.mode = 'capture';

  if v_business_id is null then
    return;
  end if;

  update public.contacts c
  set visit_count = c.visit_count + 1,
      last_visit_at = now()
  where c.id = p_contact_id
    and c.business_id = v_business_id
    and c.last_visit_at < now() - interval '1 hour'
  returning c.visit_count into v_count;

  if found then
    return query select v_count, true;
    return;
  end if;

  select c.visit_count into v_count
  from public.contacts c
  where c.id = p_contact_id
    and c.business_id = v_business_id;

  if found then
    return query select v_count, false;
  end if;
end;
$$;

-- Crea un beneficio del dueño de forma atómica: asegura el negocio, lo bloquea, aplica el tope
-- de 6 y asigna sort_order, todo en una sola transacción. Con el tope alcanzado devuelve una
-- fila con limit_reached = true y no inserta nada.
create or replace function public.pro_create_benefit(
  p_user_id uuid,
  p_kind text,
  p_title text,
  p_value text,
  p_is_active boolean
)
returns table (
  id uuid,
  kind text,
  title text,
  value text,
  is_active boolean,
  sort_order int,
  limit_reached boolean
)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_plate_name text;
  v_plate_url text;
  v_name text;
  v_business_id uuid;
  v_count int;
  v_next int;
begin
  select q.business_name, q.destination_url into v_plate_name, v_plate_url
  from public.qr_codes q
  where q.owner_user_id = p_user_id
    and q.status = 'active'
  order by q.created_at asc
  limit 1;

  v_name := left(btrim(coalesce(v_plate_name, '')), 80);
  if char_length(v_name) < 2 then
    v_name := 'Mi negocio';
  end if;
  if v_plate_url is null or v_plate_url !~ '^https://' then
    v_plate_url := null;
  end if;

  insert into public.businesses as b (owner_user_id, name, google_review_url)
  values (p_user_id, v_name, v_plate_url)
  on conflict (owner_user_id) do nothing;

  select b.id into v_business_id
  from public.businesses b
  where b.owner_user_id = p_user_id
  for update;

  select count(*)::int, coalesce(max(bn.sort_order), -1) + 1
  into v_count, v_next
  from public.benefits bn
  where bn.business_id = v_business_id;

  if v_count >= 6 then
    return query select null::uuid, null::text, null::text, null::text, null::boolean, null::int, true;
    return;
  end if;

  return query
  insert into public.benefits as bn (business_id, kind, title, value, is_active, sort_order)
  values (v_business_id, p_kind, p_title, p_value, p_is_active, v_next)
  returning bn.id, bn.kind, bn.title, bn.value, bn.is_active, bn.sort_order, false;
end;
$$;

-- Si una placa cambia de dueño (o se queda sin dueño), deja de capturar para el negocio anterior:
-- vuelve a reseña y se desvincula. Soporte y admin cambian owner_user_id sin tocar mode/business_id.
create or replace function public.pro_reset_plate_on_owner_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.owner_user_id is distinct from old.owner_user_id then
    new.mode := 'review';
    new.business_id := null;
  end if;
  return new;
end;
$$;

drop trigger if exists pro_reset_plate_on_owner_change on public.qr_codes;
create trigger pro_reset_plate_on_owner_change
before update on public.qr_codes
for each row
execute function public.pro_reset_plate_on_owner_change();

revoke all on function public.pro_set_plate_mode(uuid, text, text) from public, anon, authenticated;
revoke all on function public.pro_register_contact(text, text, text, text, date) from public, anon, authenticated;
revoke all on function public.pro_record_visit(text, uuid) from public, anon, authenticated;
revoke all on function public.pro_create_benefit(uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.pro_set_plate_mode(uuid, text, text) to service_role;
grant execute on function public.pro_register_contact(text, text, text, text, date) to service_role;
grant execute on function public.pro_record_visit(text, uuid) to service_role;
grant execute on function public.pro_create_benefit(uuid, text, text, text, boolean) to service_role;
