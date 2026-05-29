create table if not exists public.vehicles (
  id text primary key,
  year text,
  title text,
  vin text,
  "stockNumber" text,
  price text,
  mileage text,
  "photoCount" integer default 0,
  "listingUrl" text,
  "imageUrls" jsonb default '[]'::jsonb,
  "postingStatus" text default 'Not posted',
  "generatedCaption" text,
  "internalLocation" text,
  "createdAt" timestamptz default now(),
  "updatedAt" timestamptz default now()
);

create index if not exists vehicles_vin_idx on public.vehicles (vin);
create index if not exists vehicles_stock_number_idx on public.vehicles ("stockNumber");

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  "createdAt" timestamptz default now(),
  "updatedAt" timestamptz default now()
);

alter table public.vehicles enable row level security;
alter table public.app_settings enable row level security;

drop policy if exists "Anon can read vehicles" on public.vehicles;
create policy "Anon can read vehicles"
on public.vehicles for select
to anon
using (true);

drop policy if exists "Anon can write vehicles" on public.vehicles;
create policy "Anon can write vehicles"
on public.vehicles for all
to anon
using (true)
with check (true);

drop policy if exists "Anon can read settings" on public.app_settings;
create policy "Anon can read settings"
on public.app_settings for select
to anon
using (true);

drop policy if exists "Anon can write settings" on public.app_settings;
create policy "Anon can write settings"
on public.app_settings for all
to anon
using (true)
with check (true);
