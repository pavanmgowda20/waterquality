-- ============================================================================
--  AquaSentinel · Supabase schema
--  Run this in the Supabase SQL editor (or `supabase db push`).
-- ============================================================================

create table if not exists public.sources (
  id          text primary key,
  name        text not null,
  location    text,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.readings (
  id          bigint generated always as identity primary key,
  source_id   text not null references public.sources (id) on delete cascade,
  ph          double precision check (ph is null or (ph >= 0 and ph <= 14)),
  turbidity   double precision check (turbidity is null or turbidity >= 0),
  tds         double precision check (tds is null or tds >= 0),
  temperature double precision,
  measured_at timestamptz not null default now(),
  created_at  timestamptz not null default now()
);

create index if not exists readings_source_time_idx
  on public.readings (source_id, measured_at desc);

create index if not exists readings_time_idx
  on public.readings (measured_at desc);

-- The two kits. Rename these to the real site names whenever you like.
insert into public.sources (id, name, location)
values
  ('source-a', 'River Intake', 'Site A'),
  ('source-b', 'Borewell', 'Site B')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Row level security
-- The dashboard reads with the anon key. Writes are intentionally NOT allowed
-- from the anon key: kits post to /api/ingest, which uses the service-role key
-- and validates a shared INGEST_TOKEN.
-- ---------------------------------------------------------------------------
alter table public.sources enable row level security;
alter table public.readings enable row level security;

drop policy if exists "Public read sources" on public.sources;
create policy "Public read sources"
  on public.sources for select
  using (true);

drop policy if exists "Public read readings" on public.readings;
create policy "Public read readings"
  on public.readings for select
  using (true);

-- If you ever want kits to write to Supabase directly instead of going through
-- /api/ingest, add an insert-only policy. Only do this if you understand that
-- the anon key is public and anyone could forge readings.
--
-- create policy "Device insert readings" on public.readings
--   for insert with check (true);

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'readings'
  ) then
    alter publication supabase_realtime add table public.readings;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Convenience view: latest sample per source
-- ---------------------------------------------------------------------------
create or replace view public.latest_readings as
select distinct on (source_id) *
from public.readings
order by source_id, measured_at desc;

-- ---------------------------------------------------------------------------
-- Optional: hourly aggregates for the ML training set / trend charts
-- ---------------------------------------------------------------------------
create or replace view public.hourly_reading_stats as
select
  source_id,
  date_trunc('hour', measured_at) as hour,
  count(*)                        as samples,
  avg(ph)                         as ph_avg,
  avg(turbidity)                  as turbidity_avg,
  avg(tds)                        as tds_avg,
  avg(temperature)                as temperature_avg,
  max(turbidity)                  as turbidity_max
from public.readings
group by 1, 2;
