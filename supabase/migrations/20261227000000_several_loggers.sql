-- TortuMetrics: several people logging the same match.
-- Run it once in the Supabase SQL Editor, after 20261226120000_shared_data.sql.
begin;

-- Which rally of the set a point ends. Two people logging the same rally send the same number,
-- so the web counts it once. In a rotation correction, the rally it comes before.
alter table public.match_events add column rally smallint check (rally > 0);

-- Every change of an event gets a new, higher number: devices only ask for what is new to them.
create sequence public.match_events_rev;
revoke all on sequence public.match_events_rev from anon, authenticated;
alter table public.match_events add column rev bigint not null default nextval('public.match_events_rev');
alter table public.match_events alter column rev drop default;
alter sequence public.match_events_rev owned by public.match_events.rev;

create function private.number_event() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- One at a time per match. Otherwise a lower number could appear after a higher one was already read.
  perform pg_advisory_xact_lock(hashtextextended(new.match_id, 0));
  new.rev := nextval('public.match_events_rev');
  return new;
end;
$$;
revoke execute on function private.number_event() from public;

create trigger number_event before insert or update on public.match_events
  for each row execute function private.number_event();

drop index public.match_events_match;
create index match_events_match on public.match_events (match_id, rev);

-- The same view, now with the set and the rally of each point.
create or replace view public.match_records with (security_invoker = true) as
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
      jsonb_build_object('kind', e.kind, 'won', e.won, 'rotation', e.rotation, 'serving', e.serving,
        'set_number', e.set_number, 'rally', e.rally)
      order by e.seq
    )
    from public.match_events e
    where e.match_id = m.id and e.kind <> 'action' and e.voided_at is null
  ), '[]') as timeline
from public.matches m;

notify pgrst, 'reload schema';

commit;
