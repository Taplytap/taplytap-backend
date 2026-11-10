-- Add Doctoralia and a copyable bank-transfer action to Profile Plates only.
-- Existing profile links and every other plate table remain unchanged.

begin;

alter table public.profile_links
  add column if not exists bank_account_type text,
  add column if not exists bank_name text,
  add column if not exists account_holder text,
  alter column url drop not null;

alter table public.profile_links
  drop constraint if exists profile_links_type_check,
  drop constraint if exists profile_links_url_https,
  drop constraint if exists profile_links_bank_account_type_check,
  drop constraint if exists profile_links_bank_transfer_data_check;

alter table public.profile_links
  add constraint profile_links_type_check check (
    type in (
      'instagram',
      'whatsapp',
      'bank_transfer',
      'facebook',
      'google_reviews',
      'doctoralia',
      'tiktok',
      'website'
    )
  ),
  add constraint profile_links_url_https check (
    (type = 'bank_transfer' and url is null)
    or (type <> 'bank_transfer' and url is not null and url ~ '^https://')
  ),
  add constraint profile_links_bank_account_type_check check (
    bank_account_type is null or bank_account_type in ('card', 'clabe')
  ),
  add constraint profile_links_bank_transfer_data_check check (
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
  );

commit;

select
  column_name,
  data_type,
  is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'profile_links'
  and column_name in ('url', 'bank_account_type', 'bank_name', 'account_holder')
order by ordinal_position;

select
  conname as constraint_name,
  pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.profile_links'::regclass
  and conname in (
    'profile_links_type_check',
    'profile_links_url_https',
    'profile_links_bank_account_type_check',
    'profile_links_bank_transfer_data_check'
  )
order by conname;
