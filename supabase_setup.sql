-- 《奶酪快递 · Cheese Courier》Supabase 在线全服排行榜建表脚本
-- 安全设计：
-- 1. 开启 RLS，仅授予 anon/authenticated 对 leaderboard_scores 的只读 SELECT 权限；
-- 2. 所有成绩写入统一通过带服务端范围校验的 RPC 函数 submit_score 完成，
--    每人每关仅保留一条个人最佳成绩，避免刷屏与直接改写他人数据。

create table if not exists public.leaderboard_scores (
  id bigint generated always as identity primary key,
  level_id text not null default 'level1' check (level_id in ('level1', 'level2')),
  client_id text not null check (char_length(client_id) between 8 and 48),
  player_name text not null check (char_length(player_name) between 1 and 12),
  stars smallint not null check (stars between 1 and 3),
  elapsed_ms integer not null,
  crumbs smallint not null check (crumbs between 0 and 24),
  effective_integrity smallint not null check (effective_integrity between 0 and 3),
  total_hits smallint not null default 0 check (total_hits between 0 and 99),
  device_type text not null default 'mobile' check (device_type in ('mobile', 'desktop')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leaderboard_scores_level_client_unique unique (level_id, client_id),
  constraint leaderboard_scores_elapsed_ms_check check (
    (level_id = 'level1' and elapsed_ms between 12000 and 120000)
    or (level_id = 'level2' and elapsed_ms between 15000 and 135000)
  )
);

create index if not exists idx_leaderboard_rank
  on public.leaderboard_scores (level_id, stars desc, elapsed_ms asc, crumbs desc, updated_at asc);

-- 开启行级安全（RLS）并显式收紧/授予 Data API 只读权限
alter table public.leaderboard_scores enable row level security;

revoke all on table public.leaderboard_scores from public, anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select on table public.leaderboard_scores to anon, authenticated;

drop policy if exists "Public can read leaderboard" on public.leaderboard_scores;
create policy "Public can read leaderboard"
  on public.leaderboard_scores
  for select
  to anon, authenticated
  using (true);

-- 安全提分 RPC：服务端校验数值范围 -> 仅破纪录时更新成绩（未破纪录仅同步改名）-> 返回最新全服名次
create or replace function public.submit_score(
  p_client_id text,
  p_player_name text,
  p_level_id text,
  p_stars integer,
  p_elapsed_ms integer,
  p_crumbs integer,
  p_integrity integer,
  p_hits integer,
  p_device text
)
returns table (is_new_best boolean, rank bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client_id text;
  v_name text;
  v_device text;
  v_min_ms integer;
  v_max_ms integer;
  v_existing public.leaderboard_scores%rowtype;
  v_better boolean := false;
  v_rank bigint;
begin
  v_client_id := trim(coalesce(p_client_id, ''));
  if char_length(v_client_id) < 8 or char_length(v_client_id) > 48 then
    raise exception 'invalid client_id';
  end if;

  if p_level_id = 'level1' then
    v_min_ms := 12000;
    v_max_ms := 120000;
  elsif p_level_id = 'level2' then
    v_min_ms := 15000;
    v_max_ms := 135000;
  else
    raise exception 'invalid level_id';
  end if;

  v_name := left(regexp_replace(coalesce(trim(p_player_name), ''), '[<>\r\n\t]', '', 'g'), 12);
  if char_length(v_name) = 0 then
    v_name := '神秘快递鼠';
  end if;

  v_device := case when p_device = 'desktop' then 'desktop' else 'mobile' end;

  if p_stars is null or p_stars < 1 or p_stars > 3 then
    raise exception 'invalid stars';
  end if;
  if p_elapsed_ms is null or p_elapsed_ms < v_min_ms or p_elapsed_ms > v_max_ms then
    raise exception 'invalid elapsed_ms';
  end if;
  if p_crumbs is null or p_crumbs < 0 or p_crumbs > 24 then
    raise exception 'invalid crumbs';
  end if;
  if p_integrity is null or p_integrity < 0 or p_integrity > 3 then
    raise exception 'invalid integrity';
  end if;
  if p_hits is null or p_hits < 0 or p_hits > 99 then
    raise exception 'invalid hits';
  end if;

  select * into v_existing
  from public.leaderboard_scores
  where level_id = p_level_id and client_id = v_client_id;

  if not found then
    v_better := true;
    insert into public.leaderboard_scores (
      level_id, client_id, player_name, stars, elapsed_ms, crumbs, effective_integrity, total_hits, device_type
    ) values (
      p_level_id, v_client_id, v_name, p_stars::smallint, p_elapsed_ms, p_crumbs::smallint, p_integrity::smallint, p_hits::smallint, v_device
    );
  else
    v_better :=
      (p_stars > v_existing.stars)
      or (p_stars = v_existing.stars and p_elapsed_ms < v_existing.elapsed_ms)
      or (p_stars = v_existing.stars and p_elapsed_ms = v_existing.elapsed_ms and p_crumbs > v_existing.crumbs)
      or (p_stars = v_existing.stars and p_elapsed_ms = v_existing.elapsed_ms and p_crumbs = v_existing.crumbs and p_hits < v_existing.total_hits);

    if v_better then
      update public.leaderboard_scores
      set
        player_name = v_name,
        stars = p_stars::smallint,
        elapsed_ms = p_elapsed_ms,
        crumbs = p_crumbs::smallint,
        effective_integrity = p_integrity::smallint,
        total_hits = p_hits::smallint,
        device_type = v_device,
        updated_at = now()
      where id = v_existing.id;
    elsif v_existing.player_name is distinct from v_name then
      update public.leaderboard_scores
      set player_name = v_name
      where id = v_existing.id;
    end if;
  end if;

  update public.ghost_replays
  set player_name = v_name
  where level_id = p_level_id and client_id = v_client_id and player_name is distinct from v_name;

  select r.rk into v_rank
  from (
    select
      client_id,
      row_number() over (order by stars desc, elapsed_ms asc, crumbs desc, updated_at asc) as rk
    from public.leaderboard_scores
    where level_id = p_level_id
  ) r
  where r.client_id = v_client_id;

  return query select v_better, v_rank;
end;
$$;

revoke all on function public.submit_score(text, text, text, integer, integer, integer, integer, integer, text) from public;
grant execute on function public.submit_score(text, text, text, integer, integer, integer, integer, integer, text) to anon, authenticated;

-- =========================================================================
-- 影子竞速（Ghost Run）云端轨迹表与安全写入 RPC
-- 每人每关仅保存 1 条最佳通关轨迹（紧凑整数数组 JSON，<= 85KB），
-- 与 leaderboard_scores 分离，保证拉取排行榜零额外流量开销。
-- =========================================================================
create table if not exists public.ghost_replays (
  id bigint generated always as identity primary key,
  level_id text not null check (level_id in ('level1', 'level2')),
  client_id text not null check (char_length(client_id) between 8 and 48),
  player_name text not null check (char_length(player_name) between 1 and 12),
  stars smallint not null check (stars between 1 and 3),
  elapsed_ms integer not null,
  crumbs smallint not null check (crumbs between 0 and 24),
  frame_count smallint not null check (frame_count between 10 and 1800),
  frames_json text not null check (octet_length(frames_json) between 24 and 85000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ghost_replays_level_client_unique unique (level_id, client_id),
  constraint ghost_replays_elapsed_ms_check check (
    (level_id = 'level1' and elapsed_ms between 12000 and 120000)
    or (level_id = 'level2' and elapsed_ms between 15000 and 135000)
  )
);

create index if not exists idx_ghost_replays_rank
  on public.ghost_replays (level_id, stars desc, elapsed_ms asc, crumbs desc, updated_at asc);

alter table public.ghost_replays enable row level security;

revoke all on table public.ghost_replays from public, anon, authenticated;
grant select on table public.ghost_replays to anon, authenticated;

drop policy if exists "Public can read ghost replays" on public.ghost_replays;
create policy "Public can read ghost replays"
  on public.ghost_replays
  for select
  to anon, authenticated
  using (true);

create or replace function public.submit_ghost_replay(
  p_client_id text,
  p_player_name text,
  p_level_id text,
  p_stars integer,
  p_elapsed_ms integer,
  p_crumbs integer,
  p_frames_json text
)
returns table (saved boolean, frame_count integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client_id text;
  v_name text;
  v_min_ms integer;
  v_max_ms integer;
  v_arr jsonb;
  v_len integer;
  v_frames integer;
  v_existing public.ghost_replays%rowtype;
  v_better boolean := false;
begin
  v_client_id := trim(coalesce(p_client_id, ''));
  if char_length(v_client_id) < 8 or char_length(v_client_id) > 48 then
    raise exception 'invalid client_id';
  end if;

  if p_level_id = 'level1' then
    v_min_ms := 12000;
    v_max_ms := 120000;
  elsif p_level_id = 'level2' then
    v_min_ms := 15000;
    v_max_ms := 135000;
  else
    raise exception 'invalid level_id';
  end if;

  v_name := left(regexp_replace(coalesce(trim(p_player_name), ''), '[<>\r\n\t]', '', 'g'), 12);
  if char_length(v_name) = 0 then
    v_name := '神秘快递鼠';
  end if;

  if p_stars is null or p_stars < 1 or p_stars > 3 then
    raise exception 'invalid stars';
  end if;
  if p_elapsed_ms is null or p_elapsed_ms < v_min_ms or p_elapsed_ms > v_max_ms then
    raise exception 'invalid elapsed_ms';
  end if;
  if p_crumbs is null or p_crumbs < 0 or p_crumbs > 24 then
    raise exception 'invalid crumbs';
  end if;
  if p_frames_json is null or octet_length(p_frames_json) < 24 or octet_length(p_frames_json) > 85000 then
    raise exception 'invalid frames_json size';
  end if;

  begin
    v_arr := p_frames_json::jsonb;
  exception when others then
    raise exception 'invalid frames_json syntax';
  end;

  if jsonb_typeof(v_arr) <> 'array' then
    raise exception 'frames_json must be array';
  end if;

  v_len := jsonb_array_length(v_arr);
  if v_len < 60 or v_len > 10800 or (v_len % 6) <> 0 then
    raise exception 'invalid frame count';
  end if;
  v_frames := v_len / 6;

  select * into v_existing
  from public.ghost_replays
  where level_id = p_level_id and client_id = v_client_id;

  if not found then
    v_better := true;
    insert into public.ghost_replays (
      level_id, client_id, player_name, stars, elapsed_ms, crumbs, frame_count, frames_json
    ) values (
      p_level_id, v_client_id, v_name, p_stars::smallint, p_elapsed_ms, p_crumbs::smallint, v_frames::smallint, p_frames_json
    );
  else
    v_better :=
      (p_stars > v_existing.stars)
      or (p_stars = v_existing.stars and p_elapsed_ms < v_existing.elapsed_ms)
      or (p_stars = v_existing.stars and p_elapsed_ms = v_existing.elapsed_ms and p_crumbs > v_existing.crumbs);

    if v_better then
      update public.ghost_replays
      set
        player_name = v_name,
        stars = p_stars::smallint,
        elapsed_ms = p_elapsed_ms,
        crumbs = p_crumbs::smallint,
        frame_count = v_frames::smallint,
        frames_json = p_frames_json,
        updated_at = now()
      where id = v_existing.id;
    elsif v_existing.player_name is distinct from v_name then
      update public.ghost_replays
      set player_name = v_name
      where id = v_existing.id;
    end if;
  end if;

  return query select v_better, v_frames;
end;
$$;

revoke all on function public.submit_ghost_replay(text, text, text, integer, integer, integer, text) from public;
grant execute on function public.submit_ghost_replay(text, text, text, integer, integer, integer, text) to anon, authenticated;

notify pgrst, 'reload schema';
