-- TortuMetrics: what the web needs to read and save shared data.
-- Run it once in the Supabase SQL Editor, after 20261226000000_initial_schema.sql.
--
-- The functions run with the permissions of whoever calls them, so the row level security of the
-- first migration still decides. Each one saves everything or nothing.
begin;

-- Live events are replayed in the order they were saved.
alter table public.match_events add column seq bigint generated always as identity;

-- Manual corrections of the rotation and the serve during a live match.
alter table public.match_events drop constraint match_events_kind_check;
alter table public.match_events
  add constraint match_events_kind_check check (kind in ('action', 'point', 'set_end', 'rotation')),
  add constraint rotation_is_complete check (kind <> 'rotation' or (rotation is not null and serving is not null));

-- ---------------------------------------------------------------------------
-- One row per match, with its actions already added up
-- ---------------------------------------------------------------------------
create view public.match_records with (security_invoker = true) as
select
  m.id, m.fecha, m.rival, m.lugar, m.status, m.favor, m.contra, m.parciales,
  coalesce((
    select jsonb_agg(
      jsonb_build_array(a.player_id, a.skill, a.action_index, a.amount)
      order by a.player_id, a.skill, a.action_index
    )
    from (
      select e.player_id, e.skill, e.action_index, sum(e.amount) as amount
      from public.match_events e
      where e.match_id = m.id and e.kind = 'action' and e.voided_at is null
      group by e.player_id, e.skill, e.action_index
    ) a
  ), '[]') as actions,
  coalesce((
    select jsonb_agg(
      jsonb_build_object('kind', e.kind, 'won', e.won, 'rotation', e.rotation, 'serving', e.serving)
      order by e.seq
    )
    from public.match_events e
    where e.match_id = m.id and e.kind <> 'action' and e.voided_at is null
  ), '[]') as timeline
from public.matches m;

revoke all on public.match_records from anon, authenticated;
grant select on public.match_records to authenticated;

-- ---------------------------------------------------------------------------
-- Saving
-- ---------------------------------------------------------------------------
create function private.require_staff() returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not private.is_staff() then
    raise exception 'permission denied: staff only' using errcode = '42501';
  end if;
end;
$$;

-- The list becomes the active squad. Whoever is missing is deactivated, never deleted.
create function public.save_squad(p_players jsonb) returns void
language plpgsql set search_path = ''
as $$
begin
  perform private.require_staff();
  update public.players set active = false
  where active and id not in (select x ->> 'id' from jsonb_array_elements(p_players) x);

  insert into public.players
    (id, nombre, dorsal, posicion, foto, saque, recepcion, bloqueo, defensa, colocacion, ataque)
  select x.id, x.nombre, coalesce(x.dorsal, ''), coalesce(x.posicion, ''), coalesce(x.foto, ''),
    x.saque, x.recepcion, x.bloqueo, x.defensa, x.colocacion, x.ataque
  from jsonb_to_recordset(p_players) as x(
    id text, nombre text, dorsal text, posicion text, foto text, saque smallint, recepcion smallint,
    bloqueo smallint, defensa smallint, colocacion smallint, ataque smallint)
  on conflict (id) do update set
    nombre = excluded.nombre, dorsal = excluded.dorsal, posicion = excluded.posicion, foto = excluded.foto,
    saque = excluded.saque, recepcion = excluded.recepcion, bloqueo = excluded.bloqueo,
    defensa = excluded.defensa, colocacion = excluded.colocacion, ataque = excluded.ataque, active = true;

  -- The old "nota" column of the CSV becomes a private note, once.
  insert into public.player_notes (player_id, texto)
  select x.id, btrim(x.nota)
  from jsonb_to_recordset(p_players) as x(id text, nota text)
  where btrim(coalesce(x.nota, '')) <> ''
    and not exists (
      select 1 from public.player_notes n where n.player_id = x.id and n.texto = btrim(x.nota)
    );
end;
$$;

-- p_actions holds the final count of every action. Only the ones that changed are voided and replaced.
create function public.save_match(p_match jsonb, p_actions jsonb) returns void
language plpgsql set search_path = ''
as $$
declare
  v_match text := p_match ->> 'id';
begin
  perform private.require_staff();
  insert into public.matches (id, fecha, rival, lugar, status, favor, contra, parciales)
  select x.id, x.fecha, x.rival, x.lugar, coalesce(x.status, 'complete'), x.favor, x.contra, coalesce(x.parciales, '')
  from jsonb_to_record(p_match) as x(
    id text, fecha date, rival text, lugar text, status text, favor smallint, contra smallint, parciales text)
  on conflict (id) do update set
    fecha = excluded.fecha, rival = excluded.rival, lugar = excluded.lugar, status = excluded.status,
    favor = excluded.favor, contra = excluded.contra, parciales = excluded.parciales;

  with wanted as (
    select * from jsonb_to_recordset(p_actions) as x(player_id text, skill text, action_index smallint, amount bigint)
  ), stored as (
    select player_id, skill, action_index, sum(amount) as amount
    from public.match_events
    where match_id = v_match and kind = 'action' and voided_at is null
    group by player_id, skill, action_index
  ), changed as (
    select player_id, skill, action_index, coalesce(w.amount, 0) as amount
    from wanted w full join stored s using (player_id, skill, action_index)
    where w.amount is distinct from s.amount
  ), voided as (
    update public.match_events e set voided_at = now()
    from changed c
    where e.match_id = v_match and e.kind = 'action' and e.voided_at is null
      and e.player_id = c.player_id and e.skill = c.skill and e.action_index = c.action_index
  )
  insert into public.match_events (match_id, kind, player_id, skill, action_index, amount)
  select v_match, 'action', player_id, skill, action_index, amount from changed where amount > 0;
end;
$$;

-- The effect is visible to the players and the reason is not, so they live in two tables.
create function public.add_adjustment(p_player text, p_skill text, p_value numeric, p_fecha date, p_motivo text)
returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_staff();
  insert into public.adjustments (player_id, skill, value, fecha)
  values (p_player, p_skill, p_value, p_fecha) returning id into v_id;
  if btrim(coalesce(p_motivo, '')) <> '' then
    insert into public.adjustment_reasons (adjustment_id, motivo) values (v_id, btrim(p_motivo));
  end if;
  return v_id;
end;
$$;

-- Replaces every match with the ones of a backup, and also the squad and the adjustments if it has them.
-- p_backup: { names: {id: name}, matches: [{match, actions, timeline, note}], squad?, adjustments? }
create function public.restore_backup(p_backup jsonb) returns void
language plpgsql set search_path = ''
as $$
declare
  v_item jsonb;
begin
  perform private.require_staff();
  delete from public.matches where id is not null;
  if jsonb_typeof(p_backup -> 'squad') = 'array' then
    perform public.save_squad(p_backup -> 'squad');
  end if;
  -- People who are not in the squad any more, but have matches.
  insert into public.players (id, nombre, active)
  select key, value, false from jsonb_each_text(p_backup -> 'names')
  on conflict (id) do nothing;

  for v_item in select * from jsonb_array_elements(p_backup -> 'matches') loop
    perform public.save_match(v_item -> 'match', v_item -> 'actions');
    insert into public.match_events (match_id, kind, set_number, won, rotation, serving)
    select v_item -> 'match' ->> 'id', e.item ->> 'kind', (e.item ->> 'set_number')::smallint,
      (e.item ->> 'won')::boolean, (e.item ->> 'rotation')::smallint, (e.item ->> 'serving')::boolean
    from jsonb_array_elements(v_item -> 'timeline') with ordinality as e(item, n)
    order by e.n;
    if coalesce(v_item ->> 'note', '') <> '' then
      insert into public.match_notes (match_id, texto) values (v_item -> 'match' ->> 'id', v_item ->> 'note');
    end if;
  end loop;

  if jsonb_typeof(p_backup -> 'adjustments') = 'array' then
    delete from public.adjustments where id is not null;
    for v_item in select * from jsonb_array_elements(p_backup -> 'adjustments') loop
      perform public.add_adjustment(v_item ->> 'player', v_item ->> 'key', (v_item ->> 'value')::numeric,
        (v_item ->> 'fecha')::date, v_item ->> 'motivo');
    end loop;
  end if;
end;
$$;

revoke execute on function private.require_staff(), public.save_squad(jsonb), public.save_match(jsonb, jsonb),
  public.add_adjustment(text, text, numeric, date, text), public.restore_backup(jsonb) from public, anon;
grant execute on function private.require_staff(), public.save_squad(jsonb), public.save_match(jsonb, jsonb),
  public.add_adjustment(text, text, numeric, date, text), public.restore_backup(jsonb) to authenticated;

-- Tell the API about the new view and functions.
notify pgrst, 'reload schema';

commit;
