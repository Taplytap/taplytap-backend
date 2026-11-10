create extension if not exists pgcrypto;

do $$
begin
  create type public.qr_status as enum ('inactive', 'active', 'blocked');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.qr_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  status public.qr_status not null default 'inactive',
  public_url text,
  destination_url text,
  boost_enabled boolean not null default false,
  place_id text,
  business_name text,
  contact_name text,
  whatsapp text,
  owner_email text,
  owner_user_id uuid references auth.users(id),
  shopify_order_number text,
  activated_at timestamptz,
  claimed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint qr_codes_code_format check (code ~ '^[a-z0-9_-]{4,64}$'),
  constraint qr_codes_destination_https check (
    destination_url is null or destination_url ~ '^https://'
  ),
  constraint qr_codes_active_has_destination check (
    status <> 'active' or destination_url is not null
  )
);

create index if not exists qr_codes_status_idx on public.qr_codes (status);
create index if not exists qr_codes_owner_email_idx on public.qr_codes (owner_email);
create index if not exists qr_codes_owner_user_id_idx on public.qr_codes (owner_user_id);

alter table public.qr_codes
  add column if not exists public_url text,
  add column if not exists boost_enabled boolean not null default false,
  add column if not exists place_id text,
  add column if not exists owner_user_id uuid references auth.users(id),
  add column if not exists claimed_at timestamptz,
  add column if not exists contact_name text,
  add column if not exists whatsapp text,
  add column if not exists shopify_order_number text;

create index if not exists qr_codes_owner_user_id_idx on public.qr_codes (owner_user_id);
create index if not exists qr_codes_owner_email_idx on public.qr_codes (owner_email);
create index if not exists qr_codes_boost_enabled_idx on public.qr_codes (boost_enabled);

create table if not exists public.scan_events (
  id uuid primary key default gen_random_uuid(),
  qr_code_id uuid references public.qr_codes(id) on delete set null,
  code text not null,
  status_at_scan text not null check (status_at_scan in ('inactive', 'active', 'blocked', 'not_found')),
  destination_url text,
  user_agent text,
  referrer text,
  ip_hash text,
  created_at timestamptz not null default now(),
  constraint scan_events_code_format check (code ~ '^[a-z0-9_-]{4,64}$')
);

create index if not exists scan_events_qr_code_id_idx on public.scan_events (qr_code_id);
create index if not exists scan_events_code_idx on public.scan_events (code);
create index if not exists scan_events_created_at_idx on public.scan_events (created_at desc);

create table if not exists public.boost_feedback (
  id uuid primary key default gen_random_uuid(),
  qr_code_id uuid references public.qr_codes(id) on delete set null,
  code text not null,
  rating int not null check (rating between 1 and 3),
  message text not null,
  user_agent text,
  ip_hash text,
  created_at timestamptz not null default now(),
  constraint boost_feedback_code_format check (code ~ '^[a-z0-9_-]{4,64}$')
);

create index if not exists boost_feedback_qr_code_id_idx on public.boost_feedback (qr_code_id);
create index if not exists boost_feedback_code_idx on public.boost_feedback (code);
create index if not exists boost_feedback_created_at_idx on public.boost_feedback (created_at desc);

create table if not exists public.boost_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'inactive',
  source text,
  email text,
  shopify_customer_id text,
  shopify_order_id text,
  shopify_subscription_id text,
  stripe_customer_id text,
  stripe_subscription_id text,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint boost_subscriptions_status_check check (status in ('inactive', 'active', 'canceled', 'past_due')),
  constraint boost_subscriptions_user_id_key unique (user_id)
);

alter table public.boost_subscriptions
  add column if not exists source text,
  add column if not exists email text,
  add column if not exists shopify_customer_id text,
  add column if not exists shopify_order_id text,
  add column if not exists shopify_subscription_id text,
  add column if not exists stripe_customer_id text,
  add column if not exists stripe_subscription_id text,
  add column if not exists current_period_end timestamptz;

create index if not exists boost_subscriptions_user_id_idx on public.boost_subscriptions (user_id);
create index if not exists boost_subscriptions_status_idx on public.boost_subscriptions (status);
create index if not exists boost_subscriptions_email_idx on public.boost_subscriptions (email);
create index if not exists boost_subscriptions_stripe_subscription_id_idx on public.boost_subscriptions (stripe_subscription_id);

create table if not exists public.instagram_plates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  status public.qr_status not null default 'inactive',
  public_url text,
  destination_url text,
  owner_user_id uuid references auth.users(id),
  owner_email text,
  activation_code text,
  business_name text,
  instagram_handle text,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint instagram_plates_code_format check (code ~ '^[a-z0-9_-]{4,64}$'),
  constraint instagram_plates_destination_https check (
    destination_url is null or destination_url ~ '^https://'
  ),
  constraint instagram_plates_active_has_destination check (
    status <> 'active' or destination_url is not null
  )
);

alter table public.instagram_plates
  add column if not exists public_url text,
  add column if not exists destination_url text,
  add column if not exists owner_user_id uuid references auth.users(id),
  add column if not exists owner_email text,
  add column if not exists activation_code text,
  add column if not exists activated_at timestamptz;

create index if not exists instagram_plates_status_idx on public.instagram_plates (status);
create index if not exists instagram_plates_created_at_idx on public.instagram_plates (created_at);
create index if not exists instagram_plates_owner_user_id_idx on public.instagram_plates (owner_user_id);
create index if not exists instagram_plates_owner_email_idx on public.instagram_plates (owner_email);

create table if not exists public.facebook_plates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  status public.qr_status not null default 'inactive',
  public_url text,
  destination_url text,
  owner_user_id uuid references auth.users(id),
  owner_email text,
  activation_code text,
  business_name text,
  facebook_handle text,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint facebook_plates_code_format check (code ~ '^[a-z0-9_-]{4,64}$'),
  constraint facebook_plates_destination_https check (
    destination_url is null or destination_url ~ '^https://'
  ),
  constraint facebook_plates_active_has_destination check (
    status <> 'active' or destination_url is not null
  )
);

alter table public.facebook_plates
  add column if not exists public_url text,
  add column if not exists destination_url text,
  add column if not exists owner_user_id uuid references auth.users(id),
  add column if not exists owner_email text,
  add column if not exists activation_code text,
  add column if not exists activated_at timestamptz;

create index if not exists facebook_plates_status_idx on public.facebook_plates (status);
create index if not exists facebook_plates_created_at_idx on public.facebook_plates (created_at);
create index if not exists facebook_plates_owner_user_id_idx on public.facebook_plates (owner_user_id);
create index if not exists facebook_plates_owner_email_idx on public.facebook_plates (owner_email);

create table if not exists public.profile_plates (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  status public.qr_status not null default 'inactive',
  public_url text,
  owner_user_id uuid references auth.users(id),
  owner_email text,
  business_name text,
  description text,
  profile_image_path text,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profile_plates_code_format check (code ~ '^[a-z0-9_-]{4,64}$')
);

create table if not exists public.profile_links (
  id uuid primary key default gen_random_uuid(),
  profile_plate_id uuid not null references public.profile_plates(id) on delete cascade,
  type text not null,
  label text not null,
  source_value text,
  url text,
  bank_account_type text,
  bank_name text,
  account_holder text,
  enabled boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profile_links_type_check check (
    type in ('instagram', 'whatsapp', 'bank_transfer', 'facebook', 'google_reviews', 'doctoralia', 'tiktok', 'website')
  ),
  constraint profile_links_url_https check (
    (type = 'bank_transfer' and url is null)
    or (type <> 'bank_transfer' and url is not null and url ~ '^https://')
  ),
  constraint profile_links_bank_account_type_check check (
    bank_account_type is null or bank_account_type in ('card', 'clabe')
  ),
  constraint profile_links_bank_transfer_data_check check (
    type <> 'bank_transfer'
    or (
      source_value ~ '^[0-9]+$'
      and bank_account_type is not null
      and bank_name is not null
      and length(trim(bank_name)) > 0
      and account_holder is not null
      and length(trim(account_holder)) > 0
      and (
        (bank_account_type = 'card' and length(source_value) = 16)
        or (bank_account_type = 'clabe' and length(source_value) = 18)
      )
    )
  )
);

alter table public.profile_links
  add column if not exists bank_account_type text,
  add column if not exists bank_name text,
  add column if not exists account_holder text,
  alter column url drop not null;

create unique index if not exists profile_links_plate_type_key
  on public.profile_links (profile_plate_id, type);
create index if not exists profile_plates_status_idx on public.profile_plates (status);
create index if not exists profile_plates_created_at_idx on public.profile_plates (created_at);
create index if not exists profile_plates_owner_user_id_idx on public.profile_plates (owner_user_id);
create index if not exists profile_plates_owner_email_idx on public.profile_plates (owner_email);
create index if not exists profile_links_profile_plate_id_idx on public.profile_links (profile_plate_id);
create index if not exists profile_links_sort_order_idx on public.profile_links (profile_plate_id, sort_order);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-plate-images',
  'profile-plate-images',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.support_audit_logs (
  id uuid primary key default gen_random_uuid(),
  support_user_id uuid references auth.users(id) on delete set null,
  support_email text,
  qr_code_id uuid references public.qr_codes(id) on delete set null,
  code text not null,
  action text not null,
  previous_place_id text,
  new_place_id text,
  previous_destination_url text,
  new_destination_url text,
  previous_owner_user_id uuid references auth.users(id) on delete set null,
  new_owner_user_id uuid references auth.users(id) on delete set null,
  previous_owner_email text,
  new_owner_email text,
  created_at timestamptz not null default now(),
  constraint support_audit_logs_code_format check (code ~ '^[a-z0-9_-]{4,64}$'),
  constraint support_audit_logs_action_check check (action in ('update_place_id', 'update_owner'))
);

alter table public.support_audit_logs
  add column if not exists previous_owner_user_id uuid references auth.users(id) on delete set null,
  add column if not exists new_owner_user_id uuid references auth.users(id) on delete set null,
  add column if not exists previous_owner_email text,
  add column if not exists new_owner_email text;

do $$
begin
  alter table public.support_audit_logs
    drop constraint if exists support_audit_logs_action_check;

  alter table public.support_audit_logs
    add constraint support_audit_logs_action_check
    check (action in ('update_place_id', 'update_owner'));
end $$;

create index if not exists support_audit_logs_support_user_id_idx on public.support_audit_logs (support_user_id);
create index if not exists support_audit_logs_qr_code_id_idx on public.support_audit_logs (qr_code_id);
create index if not exists support_audit_logs_code_idx on public.support_audit_logs (code);
create index if not exists support_audit_logs_created_at_idx on public.support_audit_logs (created_at desc);

create table if not exists public.support_plate_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  actor_email text not null,
  plate_type text not null,
  plate_id uuid not null,
  code text not null,
  action text not null default 'update',
  previous_data jsonb not null,
  new_data jsonb not null,
  created_at timestamptz not null default now(),
  constraint support_plate_audit_logs_plate_type_check
    check (plate_type in ('google', 'instagram', 'facebook', 'profile')),
  constraint support_plate_audit_logs_action_check check (action in ('update')),
  constraint support_plate_audit_logs_code_format check (code ~ '^[a-z0-9_-]{4,64}$')
);

create index if not exists support_plate_audit_logs_actor_user_id_idx
  on public.support_plate_audit_logs (actor_user_id);
create index if not exists support_plate_audit_logs_plate_idx
  on public.support_plate_audit_logs (plate_type, plate_id);
create index if not exists support_plate_audit_logs_code_idx
  on public.support_plate_audit_logs (code);
create index if not exists support_plate_audit_logs_created_at_idx
  on public.support_plate_audit_logs (created_at desc);

create table if not exists public.shopify_webhook_events (
  id text primary key,
  topic text not null,
  shop_domain text,
  processed_at timestamptz not null default now()
);

create table if not exists public.boost_subscription_pending (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  status text not null default 'active',
  shopify_customer_id text,
  shopify_order_id text,
  payload jsonb,
  created_at timestamptz not null default now(),
  constraint boost_subscription_pending_status_check check (status in ('inactive', 'active', 'canceled', 'past_due'))
);

create index if not exists boost_subscription_pending_email_idx on public.boost_subscription_pending (email);
create index if not exists boost_subscription_pending_shopify_order_id_idx on public.boost_subscription_pending (shopify_order_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_qr_codes_updated_at on public.qr_codes;
create trigger set_qr_codes_updated_at
before update on public.qr_codes
for each row
execute function public.set_updated_at();

drop trigger if exists set_boost_subscriptions_updated_at on public.boost_subscriptions;
create trigger set_boost_subscriptions_updated_at
before update on public.boost_subscriptions
for each row
execute function public.set_updated_at();

drop trigger if exists set_instagram_plates_updated_at on public.instagram_plates;
create trigger set_instagram_plates_updated_at
before update on public.instagram_plates
for each row
execute function public.set_updated_at();

drop trigger if exists set_facebook_plates_updated_at on public.facebook_plates;
create trigger set_facebook_plates_updated_at
before update on public.facebook_plates
for each row
execute function public.set_updated_at();

drop trigger if exists set_profile_plates_updated_at on public.profile_plates;
create trigger set_profile_plates_updated_at
before update on public.profile_plates
for each row
execute function public.set_updated_at();

drop trigger if exists set_profile_links_updated_at on public.profile_links;
create trigger set_profile_links_updated_at
before update on public.profile_links
for each row
execute function public.set_updated_at();

alter table public.qr_codes enable row level security;
alter table public.scan_events enable row level security;
alter table public.boost_feedback enable row level security;
alter table public.boost_subscriptions enable row level security;
alter table public.instagram_plates enable row level security;
alter table public.facebook_plates enable row level security;
alter table public.profile_plates enable row level security;
alter table public.profile_links enable row level security;
alter table public.support_audit_logs enable row level security;
alter table public.support_plate_audit_logs enable row level security;
alter table public.shopify_webhook_events enable row level security;
alter table public.boost_subscription_pending enable row level security;

drop policy if exists "Admins can read QR codes" on public.qr_codes;
drop policy if exists "Admins can read scan events" on public.scan_events;

drop policy if exists "Deny public QR writes" on public.qr_codes;
create policy "Deny public QR writes"
on public.qr_codes
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public scan writes" on public.scan_events;
create policy "Deny public scan writes"
on public.scan_events
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public boost feedback writes" on public.boost_feedback;
create policy "Deny public boost feedback writes"
on public.boost_feedback
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public boost subscription access" on public.boost_subscriptions;
create policy "Deny public boost subscription access"
on public.boost_subscriptions
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public instagram plates access" on public.instagram_plates;
create policy "Deny public instagram plates access"
on public.instagram_plates
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public facebook plates access" on public.facebook_plates;
create policy "Deny public facebook plates access"
on public.facebook_plates
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public profile plates access" on public.profile_plates;
create policy "Deny public profile plates access"
on public.profile_plates
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public profile links access" on public.profile_links;
create policy "Deny public profile links access"
on public.profile_links
for all
to anon, authenticated
using (false)
with check (false);

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Public profile plate images read'
  ) then
    create policy "Public profile plate images read"
    on storage.objects
    for select
    to anon, authenticated
    using (bucket_id = 'profile-plate-images');
  end if;
end $$;

drop policy if exists "Deny public support audit logs access" on public.support_audit_logs;
create policy "Deny public support audit logs access"
on public.support_audit_logs
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public support plate audit logs access" on public.support_plate_audit_logs;
create policy "Deny public support plate audit logs access"
on public.support_plate_audit_logs
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public shopify webhook events access" on public.shopify_webhook_events;
create policy "Deny public shopify webhook events access"
on public.shopify_webhook_events
for all
to anon, authenticated
using (false)
with check (false);

drop policy if exists "Deny public boost subscription pending access" on public.boost_subscription_pending;
create policy "Deny public boost subscription pending access"
on public.boost_subscription_pending
for all
to anon, authenticated
using (false)
with check (false);
