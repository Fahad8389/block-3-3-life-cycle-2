-- Block 3.3 site: optional accounts (name + ID), saved progress, leaderboard.
-- Run ONCE in Supabase: SQL Editor > New query > paste this whole file > Run.
-- Safe to run again: it only creates what is missing and refreshes the functions.
--
-- How it is locked down: the two tables allow nothing directly. The site can only
-- call the functions at the bottom, and each one checks the name + ID itself.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.b33_users (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  name_key      text not null unique,
  code_hash     text not null,
  show_on_board boolean not null default true,
  created_at    timestamptz not null default now()
);

create table if not exists public.b33_progress (
  user_id          uuid not null references public.b33_users(id) on delete cascade,
  qid              text not null,
  pick             text,
  correct          boolean not null default false,
  first_correct_at timestamptz,
  updated_at       timestamptz not null default now(),
  primary key (user_id, qid)
);
create index if not exists b33_progress_correct_idx on public.b33_progress (first_correct_at) where correct;

alter table public.b33_users    enable row level security;
alter table public.b33_progress enable row level security;
revoke all on public.b33_users, public.b33_progress from anon, authenticated;

-- ---------------------------------------------------------------- helpers (not callable from the site)

create or replace function public.b33_key(p_name text)
returns text language sql immutable set search_path = public as $$
  select lower(left(btrim(coalesce(p_name, '')), 24))
$$;

-- Returns the user's id. Creates the account when p_create is true and the name is free.
-- A taken name with a different ID is refused, which is the only thing that is ever refused.
create or replace function public.b33_auth(p_name text, p_code text, p_create boolean default false, p_show boolean default true)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  k text := public.b33_key(p_name);
  u public.b33_users;
begin
  if k = '' or btrim(coalesce(p_code, '')) = '' then
    raise exception 'Enter a name and an ID' using errcode = '22023';
  end if;
  select * into u from public.b33_users where name_key = k;
  if not found then
    if not p_create then
      raise exception 'No account with that name' using errcode = '28000';
    end if;
    insert into public.b33_users (name, name_key, code_hash, show_on_board)
    values (left(btrim(p_name), 24), k, crypt(btrim(p_code), gen_salt('bf')), coalesce(p_show, true))
    returning * into u;
    return u.id;
  end if;
  if u.code_hash <> crypt(btrim(p_code), u.code_hash) then
    raise exception 'That name is taken. Enter its ID, or pick another name' using errcode = '28000';
  end if;
  return u.id;
end $$;
revoke all on function public.b33_auth(text, text, boolean, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------- what the site calls

-- Sign in, or create the account if the name is free.
create or replace function public.b33_signin(p_name text, p_code text, p_show boolean default true)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  existed boolean := exists (select 1 from public.b33_users where name_key = public.b33_key(p_name));
  uid uuid := public.b33_auth(p_name, p_code, true, p_show);
  u public.b33_users;
begin
  select * into u from public.b33_users where id = uid;
  return jsonb_build_object(
    'name', u.name, 'show', u.show_on_board, 'created', not existed,
    'score', (select count(*) from public.b33_progress where user_id = uid and correct));
end $$;

-- Everything saved for this person.
create or replace function public.b33_load(p_name text, p_code text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  uid uuid := public.b33_auth(p_name, p_code);
  u public.b33_users;
begin
  select * into u from public.b33_users where id = uid;
  return jsonb_build_object(
    'name', u.name, 'show', u.show_on_board,
    'score', (select count(*) from public.b33_progress where user_id = uid and correct),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('q', qid, 'pick', pick, 'ok', correct))
                      from public.b33_progress where user_id = uid), '[]'::jsonb));
end $$;

-- Save answers: p_rows = [{"q":"004.1","pick":"B","ok":true}, ...]. A question once right stays right.
create or replace function public.b33_save(p_name text, p_code text, p_rows jsonb)
returns int language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public.b33_auth(p_name, p_code);
begin
  if jsonb_typeof(p_rows) = 'array' then
    insert into public.b33_progress (user_id, qid, pick, correct, first_correct_at, updated_at)
    select uid, r.q, left(r.pick, 8), r.ok, case when r.ok then now() end, now()
    from (
      select r->>'q' as q, r->>'pick' as pick, coalesce((r->>'ok')::boolean, false) as ok
      from jsonb_array_elements(p_rows) r
      limit 2000
    ) r
    where r.q ~ '^[0-9]{3}\.[0-9]{1,3}$'
    on conflict (user_id, qid) do update set
      pick = excluded.pick,
      correct = public.b33_progress.correct or excluded.correct,
      first_correct_at = coalesce(public.b33_progress.first_correct_at, excluded.first_correct_at),
      updated_at = now();
  end if;
  return (select count(*) from public.b33_progress where user_id = uid and correct);
end $$;

-- The "show me on the leaderboard" switch.
create or replace function public.b33_set_show(p_name text, p_code text, p_show boolean)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := public.b33_auth(p_name, p_code);
begin
  update public.b33_users set show_on_board = coalesce(p_show, true) where id = uid;
  return coalesce(p_show, true);
end $$;

-- Leaderboard. p_range = 'week' (last 7 days) or 'all'. Ranked by different questions answered right.
-- If a name + ID is given and valid, also returns that person's own score and rank.
create or replace function public.b33_board(p_range text default 'all', p_name text default null, p_code text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  uid uuid;
  rows_json jsonb;
  me jsonb;
begin
  begin
    if p_name is not null and p_code is not null then uid := public.b33_auth(p_name, p_code); end if;
  exception when others then
    uid := null;
  end;

  with s as (
    select u.id, u.name, u.show_on_board,
           (count(*) filter (where p.correct and (p_range <> 'week' or p.first_correct_at > now() - interval '7 days')))::int as score
    from public.b33_users u
    join public.b33_progress p on p.user_id = u.id
    group by u.id
  ),
  r as (
    select s.*, rank() over (partition by s.show_on_board order by s.score desc) as rk from s where s.score > 0
  )
  select
    coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'score', t.score, 'rank', t.rk) order by t.rk, t.name)
              from (select * from r where show_on_board order by rk, name limit 20) t), '[]'::jsonb),
    (select jsonb_build_object('score', r.score, 'rank', case when r.show_on_board then r.rk end, 'shown', r.show_on_board)
     from r where r.id = uid)
  into rows_json, me;

  if uid is not null then
    me := coalesce(me, jsonb_build_object('score', 0, 'rank', null, 'shown', true));
  end if;

  return jsonb_build_object('rows', rows_json, 'me', me);
end $$;

grant execute on function
  public.b33_signin(text, text, boolean),
  public.b33_load(text, text),
  public.b33_save(text, text, jsonb),
  public.b33_set_show(text, text, boolean),
  public.b33_board(text, text, text)
to anon, authenticated;
