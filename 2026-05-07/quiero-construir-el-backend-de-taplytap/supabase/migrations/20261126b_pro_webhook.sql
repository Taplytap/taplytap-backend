-- TaplyTap Pro: webhook entrante de WhatsApp (idempotencia y límite de respuestas automáticas).
-- Tablas solo para el servidor (llave de servicio); ni anon ni authenticated las leen.
-- No depende de 20261126_pro_messaging.sql; solo usa tablas nuevas.

-- Un renglón por mensaje entrante o estado ya procesado (id del proveedor).
create table if not exists public.webhook_events (
  provider_event_id text primary key,
  kind text not null,
  received_at timestamptz not null default now()
);

-- Última respuesta automática genérica por número (una cada 24 horas).
create table if not exists public.inbound_autoreplies (
  whatsapp text primary key,
  last_reply_at timestamptz not null
);

alter table public.webhook_events enable row level security;
alter table public.inbound_autoreplies enable row level security;

drop policy if exists "Deny public webhook events access" on public.webhook_events;
create policy "Deny public webhook events access"
on public.webhook_events
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public inbound autoreplies access" on public.inbound_autoreplies;
create policy "Deny public inbound autoreplies access"
on public.inbound_autoreplies
for all
to anon, authenticated
using (false)
with check (false);

-- Registra un evento. Devuelve false si ya existía (ya se procesó).
create or replace function public.pro_record_webhook_event(p_event_id text, p_kind text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  insert into public.webhook_events as e (provider_event_id, kind)
  values (p_event_id, p_kind)
  on conflict (provider_event_id) do nothing;
  return found;
end;
$$;

-- Devuelve true (y guarda p_now) solo si no hubo respuesta a ese número en las 24 horas previas.
-- Atómico: la condición del do update decide quién gana si llegan dos a la vez.
create or replace function public.pro_touch_autoreply(p_whatsapp text, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  insert into public.inbound_autoreplies as a (whatsapp, last_reply_at)
  values (p_whatsapp, p_now)
  on conflict (whatsapp) do update
    set last_reply_at = p_now
    where a.last_reply_at <= p_now - interval '24 hours';
  return found;
end;
$$;

-- Libera el turno de respuesta automática cuando el envío falló, para poder contestar el siguiente mensaje.
create or replace function public.pro_release_autoreply(p_whatsapp text)
returns void
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  delete from public.inbound_autoreplies a where a.whatsapp = p_whatsapp;
end;
$$;

revoke all on function public.pro_record_webhook_event(text, text) from public, anon, authenticated;
revoke all on function public.pro_touch_autoreply(text, timestamptz) from public, anon, authenticated;
revoke all on function public.pro_release_autoreply(text) from public, anon, authenticated;
grant execute on function public.pro_record_webhook_event(text, text) to service_role;
grant execute on function public.pro_touch_autoreply(text, timestamptz) to service_role;
grant execute on function public.pro_release_autoreply(text) to service_role;
