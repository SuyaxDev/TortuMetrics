-- TortuMetrics: initial tables and permissions.
-- Run it once in the Supabase SQL Editor. It is a single transaction: it applies completely or not at all.
--
-- Who can do what:
--   without account, or account without role -> nothing
--   player -> reads squad, matches and grades
--   staff  -> reads and writes everything, including private notes
begin;

-- ---------------------------------------------------------------------------
-- Accounts and roles
-- ---------------------------------------------------------------------------
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('staff', 'player')),
  display_name text not null default '',
  created_at timestamptz not null default now()
);

-- Helpers for the policies. They live outside "public" so the API does not expose them, and
-- run as their owner because the caller must not need access to every profile.
create schema private;
grant usage on schema private to authenticated;

create function private.is_staff() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and role = 'staff');
$$;

create function private.is_member() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where user_id = auth.uid());
$$;

revoke execute on function private.is_staff(), private.is_member() from public;
grant execute on function private.is_staff(), private.is_member() to authenticated;

-- ---------------------------------------------------------------------------
-- Squad
-- ---------------------------------------------------------------------------
create table public.players (
  id text primary key check (id ~ '^[a-z0-9-]+$'), -- never changes, even if the name does
  nombre text not null check (btrim(nombre) <> ''),
  dorsal text not null default '',
  posicion text not null default '',
  foto text not null default '', -- path inside the private "photos" bucket
  active boolean not null default true, -- players who leave keep their history
  saque smallint check (saque between 0 and 100), -- base grades; null = not set
  recepcion smallint check (recepcion between 0 and 100),
  bloqueo smallint check (bloqueo between 0 and 100),
  defensa smallint check (defensa between 0 and 100),
  colocacion smallint check (colocacion between 0 and 100),
  ataque smallint check (ataque between 0 and 100),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Matches: every action is its own row, so several people can log at once
-- ---------------------------------------------------------------------------
create table public.matches (
  id text primary key default gen_random_uuid()::text,
  fecha date not null,
  rival text not null check (btrim(rival) <> ''),
  lugar text not null check (lugar in ('Local', 'Visitante')),
  status text not null default 'live' check (status in ('live', 'incomplete', 'complete')),
  favor smallint not null default 0 check (favor between 0 and 5),
  contra smallint not null default 0 check (contra between 0 and 5),
  parciales text not null default '',
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.match_events (
  id uuid primary key default gen_random_uuid(), -- made on the device: sending it twice is harmless
  match_id text not null references public.matches (id) on delete cascade,
  set_number smallint check (set_number between 1 and 5), -- null when imported from Excel
  kind text not null check (kind in ('action', 'point', 'set_end')),
  -- kind = 'action'
  player_id text references public.players (id),
  skill text check (skill in ('saque', 'recepcion', 'bloqueo', 'defensa', 'colocacion', 'ataque')),
  action_index smallint, -- position in ACTIONS (js/importar.js)
  amount smallint not null default 1 check (amount between 1 and 999), -- above 1 in imports
  -- kind = 'point'
  won boolean,
  rotation smallint check (rotation between 1 and 6),
  serving boolean,
  occurred_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  voided_at timestamptz, -- corrections void the row instead of deleting it
  constraint action_is_complete check (
    kind <> 'action' or (
      player_id is not null and skill is not null and action_index is not null
      and action_index between 0 and case when skill in ('recepcion', 'ataque') then 3 else 2 end
    )
  ),
  constraint point_is_complete check (kind <> 'point' or won is not null)
);
create index match_events_match on public.match_events (match_id);
create index match_events_player on public.match_events (player_id);

-- ---------------------------------------------------------------------------
-- Training adjustments. Players see the effect; the reason is in a staff-only table.
-- ---------------------------------------------------------------------------
create table public.adjustments (
  id uuid primary key default gen_random_uuid(),
  player_id text not null references public.players (id) on delete cascade,
  skill text not null check (skill in ('saque', 'recepcion', 'bloqueo', 'defensa', 'colocacion', 'ataque')),
  value numeric(4, 1) not null check (value between -20 and 20 and value <> 0),
  fecha date not null default current_date,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index adjustments_player on public.adjustments (player_id);

create table public.adjustment_reasons (
  adjustment_id uuid primary key references public.adjustments (id) on delete cascade,
  motivo text not null check (btrim(motivo) <> '')
);

-- ---------------------------------------------------------------------------
-- Private notes: staff only
-- ---------------------------------------------------------------------------
create table public.player_notes (
  id uuid primary key default gen_random_uuid(),
  player_id text not null references public.players (id) on delete cascade,
  texto text not null check (btrim(texto) <> ''),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index player_notes_player on public.player_notes (player_id);

create table public.match_notes (
  match_id text primary key references public.matches (id) on delete cascade,
  texto text not null default '',
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Permissions. Grants open the door to signed-in users; the policies decide which rows.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'players', 'matches', 'match_events', 'adjustments',
                           'adjustment_reasons', 'player_notes', 'match_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "staff manages" on public.%I for all to authenticated
      using ((select private.is_staff())) with check ((select private.is_staff()))', t);
  end loop;
  foreach t in array array['players', 'matches', 'match_events', 'adjustments'] loop
    execute format('create policy "members read" on public.%I for select to authenticated
      using ((select private.is_member()))', t);
  end loop;
end;
$$;

create policy "own profile" on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Photos: private bucket, images only, up to 2 MB
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']);

create policy "members read photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (select private.is_member()));
create policy "staff adds photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (select private.is_staff()));
create policy "staff changes photos" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (select private.is_staff()))
  with check (bucket_id = 'photos' and (select private.is_staff()));
create policy "staff deletes photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (select private.is_staff()));

commit;
