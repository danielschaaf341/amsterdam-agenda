-- Pilskaart – notes ("Notitie achterlaten?" after saving a price, Dec 2026).
-- Paste this once into Supabase → SQL Editor → Run (it is also part of schema.sql). Safe to run again.
-- Anyone may ADD a note (optionally with a name); nobody can change or delete via the API.
-- Moderation afterwards: Table Editor → notes → set `hidden = true`.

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
