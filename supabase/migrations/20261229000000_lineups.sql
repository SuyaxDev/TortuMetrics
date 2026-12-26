-- TortuMetrics: the six players on court and the substitutions of a live match.
-- Run it once in the Supabase SQL Editor, after 20261228000000_self_registration.sql.
begin;

-- kind = 'lineup': the six players in rotation order, starting with the setter. "rotation" is the zone of the
-- setter, so the zone of everybody else follows from it.
alter table public.match_events add column lineup text[];
-- kind = 'sub': player_id comes in, player_out leaves.
alter table public.match_events add column player_out text references public.players (id);

alter table public.match_events drop constraint match_events_kind_check;
alter table public.match_events
  add constraint match_events_kind_check
    check (kind in ('action', 'point', 'set_end', 'rotation', 'lineup', 'sub')),
  add constraint lineup_is_complete check (
    kind <> 'lineup' or (
      rotation is not null and lineup is not null
      and cardinality(lineup) = 6 and array_position(lineup, null) is null
    )
  ),
  add constraint sub_is_complete check (
    kind <> 'sub' or (player_id is not null and player_out is not null and player_id <> player_out)
  );

notify pgrst, 'reload schema';

commit;
