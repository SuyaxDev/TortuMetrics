-- TortuMetrics: people create their own account and join as players with the code of the team.
-- Run it once in the Supabase SQL Editor, after 20261227000000_several_loggers.sql.
begin;

-- 'blocked' keeps out someone who had access and still knows the code.
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('staff', 'player', 'blocked'));

create or replace function private.is_member() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and role in ('staff', 'player'));
$$;

-- The code is random, so it cannot be guessed by trying. Nobody reads this table directly.
create function private.random_code() returns text
language sql volatile set search_path = ''
as $$
  select upper(substr(md5(gen_random_uuid()::text || gen_random_uuid()::text), 1, 10));
$$;
create table private.team (
  only_row boolean primary key default true check (only_row),
  code text not null default private.random_code()
);
alter table private.team enable row level security;
revoke all on private.team from public, anon, authenticated;
revoke execute on function private.random_code() from public;
insert into private.team default values;

-- Returns the role of the account, or null if the code is wrong. It never changes an existing role.
create function public.join_team(p_code text, p_name text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_role text;
begin
  if auth.uid() is null then
    raise exception 'An account is needed' using errcode = '42501';
  end if;
  select role into v_role from public.profiles where user_id = auth.uid();
  if found then
    return v_role;
  end if;
  if not exists (
    select 1 from private.team where code = upper(regexp_replace(coalesce(p_code, ''), '[^a-zA-Z0-9]', '', 'g'))
  ) then
    return null;
  end if;
  insert into public.profiles (user_id, role, display_name)
  values (auth.uid(), 'player', left(btrim(coalesce(p_name, '')), 60))
  on conflict (user_id) do nothing;
  return (select role from public.profiles where user_id = auth.uid());
end;
$$;

-- ---------------------------------------------------------------------------
-- For the staff. They run as their owner to read the emails, so each one checks the role first.
-- ---------------------------------------------------------------------------
create function public.team_accounts() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_staff();
  return jsonb_build_object(
    'code', (select code from private.team),
    'accounts', (
      select coalesce(jsonb_agg(
        jsonb_build_object('id', u.id, 'email', u.email, 'name', coalesce(p.display_name, ''), 'role', p.role)
        order by p.role desc nulls first, p.display_name, u.email), '[]')
      from auth.users u left join public.profiles p on p.user_id = u.id
    )
  );
end;
$$;

-- Nobody changes their own role, so there is always someone left who can manage the accounts.
create function public.set_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_staff();
  if p_user = auth.uid() then
    raise exception 'No puedes cambiar tu propio rol.';
  end if;
  insert into public.profiles (user_id, role) values (p_user, p_role)
  on conflict (user_id) do update set role = excluded.role;
end;
$$;

create function public.renew_team_code() returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_code text;
begin
  perform private.require_staff();
  update private.team set code = private.random_code() where only_row returning code into v_code;
  return v_code;
end;
$$;

revoke execute on function public.join_team(text, text), public.team_accounts(), public.set_role(uuid, text),
  public.renew_team_code() from public, anon;
grant execute on function public.join_team(text, text), public.team_accounts(), public.set_role(uuid, text),
  public.renew_team_code() to authenticated;

notify pgrst, 'reload schema';

commit;
