-- Pilskaart – Supabase schema. Paste this whole file once into Supabase → SQL Editor → Run.
-- Safe to run again (drops and recreates the views, functions and policies; tables are kept).
--
-- Model: anyone with the site link may ADD a price report or a missing café (no account).
-- Nobody can change or delete via the API; the owner moderates afterwards in Table Editor by
-- setting `hidden = true` on a row. Rate limits per IP (hashed, never shown) live in a trigger.

create table if not exists public.places (
  id          text primary key check (id ~ '^u-[0-9a-f-]{36}$'),
  name        text not null check (char_length(btrim(name)) between 2 and 60),
  lat         double precision not null check (lat between 52.27 and 52.44),
  lng         double precision not null check (lng between 4.72 and 5.08),
  created_at  timestamptz not null default now(),
  hidden      boolean not null default false,
  ip_hash     text
);

create table if not exists public.reports (
  id          bigint generated always as identity primary key,
  place_id    text not null check (place_id ~ '^(osm-[nwr][0-9]{1,12}|u-[0-9a-f-]{36})$'),
  size        text not null check (size in ('fluitje', 'vaasje')),   -- no pint: always cheaper per ml, skews the per-litre ranking
  price       numeric(4,2) not null check (price between 1 and 15),
  happy_hour  boolean not null default false,
  brand       text check (brand is null or char_length(btrim(brand)) between 1 and 30),
  confirm     boolean not null default false,          -- "klopt nog": same price confirmed
  created_at  timestamptz not null default now(),
  hidden      boolean not null default false,
  ip_hash     text
);
create index if not exists reports_place_idx on public.reports (place_id, size, created_at desc);
create index if not exists reports_ip_idx on public.reports (ip_hash, created_at desc);
create index if not exists places_ip_idx on public.places (ip_hash, created_at desc);

-- who is calling (hashed): Supabase passes the client IP in the request headers
create or replace function public.pils_ip_hash() returns text
language sql stable as $$
  select md5('pils:' || coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip',
    split_part(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ',', 1),
    'unknown'))
$$;

-- server-side defaults + limits; clients cannot set hidden/created_at/ip_hash themselves
create or replace function public.pils_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.ip_hash    := public.pils_ip_hash();
  new.created_at := now();
  new.hidden     := false;
  if tg_table_name = 'reports' then
    new.brand := nullif(btrim(new.brand), '');
    select count(*) into n from public.reports where ip_hash = new.ip_hash and created_at > now() - interval '1 hour';
    if n >= 20 then raise exception 'rate_limit' using errcode = 'P0001'; end if;
    select count(*) into n from public.reports
      where ip_hash = new.ip_hash and place_id = new.place_id and size = new.size and created_at > now() - interval '10 minutes';
    if n >= 1 then raise exception 'duplicate' using errcode = 'P0001'; end if;
  else
    new.name := btrim(new.name);
    select count(*) into n from public.places where ip_hash = new.ip_hash and created_at > now() - interval '1 hour';
    if n >= 5 then raise exception 'rate_limit' using errcode = 'P0001'; end if;
  end if;
  return new;
end $$;

drop trigger if exists reports_before_insert on public.reports;
create trigger reports_before_insert before insert on public.reports
  for each row execute function public.pils_before_insert();
drop trigger if exists places_before_insert on public.places;
create trigger places_before_insert before insert on public.places
  for each row execute function public.pils_before_insert();

-- row level security: anonymous visitors may only INSERT; reading goes through the views below
alter table public.reports enable row level security;
alter table public.places  enable row level security;
drop policy if exists "anyone can add a report" on public.reports;
create policy "anyone can add a report" on public.reports for insert to anon, authenticated with check (true);
drop policy if exists "anyone can add a place" on public.places;
create policy "anyone can add a place" on public.places for insert to anon, authenticated with check (true);

revoke all on public.reports, public.places from anon, authenticated;
grant insert (place_id, size, price, happy_hour, brand, confirm) on public.reports to anon, authenticated;
grant insert (id, name, lat, lng) on public.places to anon, authenticated;

-- read side (views run as their owner, so they see the tables but expose no ip_hash and no hidden rows)
drop view if exists public.pils_prices;
drop view if exists public.pils_recent;
drop view if exists public.pils_places;

-- per café, size and happy-hour flag: median of the last 10 visible reports from the past 18 months
create view public.pils_prices as
with r as (
  select place_id, size, happy_hour, price, created_at,
         row_number() over (partition by place_id, size, happy_hour order by created_at desc) as rn
  from public.reports
  where not hidden and created_at > now() - interval '18 months'
)
select place_id, size, happy_hour,
       percentile_disc(0.5) within group (order by price) as price,   -- a price someone actually reported
       count(*)::int as n,
       max(created_at) as last_at
from r where rn <= 10
group by place_id, size, happy_hour;

create view public.pils_recent as
  select place_id, size, price, happy_hour, brand, confirm, created_at
  from public.reports where not hidden;

create view public.pils_places as
  select id, name, lat, lng from public.places where not hidden;

grant select on public.pils_prices, public.pils_recent, public.pils_places to anon, authenticated;

-- ------------------------------------------------------------ notes (also in notes.sql)
create table if not exists public.notes (
  id          bigint generated always as identity primary key,
  place_id    text not null check (place_id ~ '^(osm-[nwr][0-9]{1,12}|u-[0-9a-f-]{36})$'),
  body        text not null check (char_length(btrim(body)) between 2 and 140),
  name        text check (name is null or char_length(btrim(name)) between 1 and 30),
  created_at  timestamptz not null default now(),
  hidden      boolean not null default false,
  ip_hash     text
);
create index if not exists notes_place_idx on public.notes (place_id, created_at desc);
create index if not exists notes_ip_idx on public.notes (ip_hash, created_at desc);

-- limits: 10 notes per hour per network, one per café per 10 minutes; links are refused
create or replace function public.pils_note_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.ip_hash    := public.pils_ip_hash();
  new.created_at := now();
  new.hidden     := false;
  new.body       := btrim(regexp_replace(new.body, '\s+', ' ', 'g'));
  new.name       := nullif(btrim(new.name), '');
  if new.body ~* '(https?://|www\.|\.(com|nl|net|org|io)\b)' then raise exception 'link' using errcode = 'P0001'; end if;
  select count(*) into n from public.notes where ip_hash = new.ip_hash and created_at > now() - interval '1 hour';
  if n >= 10 then raise exception 'rate_limit' using errcode = 'P0001'; end if;
  select count(*) into n from public.notes
    where ip_hash = new.ip_hash and place_id = new.place_id and created_at > now() - interval '10 minutes';
  if n >= 1 then raise exception 'duplicate' using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists notes_before_insert on public.notes;
create trigger notes_before_insert before insert on public.notes
  for each row execute function public.pils_note_before_insert();

alter table public.notes enable row level security;
drop policy if exists "anyone can add a note" on public.notes;
create policy "anyone can add a note" on public.notes for insert to anon, authenticated with check (true);
revoke all on public.notes from anon, authenticated;
grant insert (place_id, body, name) on public.notes to anon, authenticated;

drop view if exists public.pils_notes;
create view public.pils_notes as
  select place_id, body, name, created_at from public.notes where not hidden;
grant select on public.pils_notes to anon, authenticated;
