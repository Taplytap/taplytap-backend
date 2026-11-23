create table if not exists public.pro_early_access (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (char_length(business_name) between 2 and 80),
  whatsapp text not null check (whatsapp ~ '^[0-9]{10}$'),
  plate_code text check (plate_code is null or plate_code ~ '^[a-z0-9_-]{4,64}$'),
  goal text not null check (goal in ('regresen', 'inactivos', 'dias-muertos', 'cumpleanos')),
  plan text not null check (plan in ('basico', 'intermedio', 'pro')),
  source text not null check (source in ('base', 'anuncio')),
  has_plate boolean not null default true,
  utm jsonb not null default '{}'::jsonb,
  user_agent text,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index if not exists pro_early_access_created_at_idx on public.pro_early_access (created_at desc);
create index if not exists pro_early_access_whatsapp_idx on public.pro_early_access (whatsapp);
create index if not exists pro_early_access_ip_hash_idx on public.pro_early_access (ip_hash);
alter table public.pro_early_access enable row level security;
-- Sin políticas: solo el servidor, con la llave de servicio, lee y escribe.
