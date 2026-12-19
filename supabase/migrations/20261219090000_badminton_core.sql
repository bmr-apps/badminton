-- 별무리 배드민턴 — 표·정책 (BMR APPS 공용 Supabase, badminton 스키마)
-- 예전 Render Flask API(bmrschool-badminton-api)가 별도 Supabase 에 두던
-- badminton_players · badminton_matches · badminton_plans 세 표를 이 앱 스키마 안으로 옮긴다.
--
-- 권한 방침: 예전 웹앱은 로그인 없이 링크를 아는 선생님 누구나 기록·조회했다(공용 기록장).
-- 같은 사용 경험을 그대로 지키도록 브라우저 역할(anon · authenticated) 모두에 읽기·쓰기를 연다.
-- (테이블은 RLS 를 켠 채로 두고, 정책으로만 허용한다. auth.uid() 대신 로그인 정보가 필요 없어
--  bmr.uid() 는 쓰지 않는다.)

-- ── 선생님 명단 ─────────────────────────────────────────────────────────────
create table if not exists badminton.players (
  id          text primary key,
  name        text not null check (length(btrim(name)) > 0),
  ord         integer not null default 0,
  ts          bigint,
  created_at  timestamptz not null default now()
);

-- ── 경기 기록 ───────────────────────────────────────────────────────────────
create table if not exists badminton.matches (
  id          text primary key,
  match_date  text not null check (match_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  mode        text not null check (mode in ('singles', 'doubles', 'triples')),
  team_a      jsonb not null default '[]'::jsonb,
  team_b      jsonb not null default '[]'::jsonb,
  score_a     integer not null check (score_a >= 0 and score_a <= 99),
  score_b     integer not null check (score_b >= 0 and score_b <= 99),
  ts          bigint,
  src         text,
  created_at  timestamptz not null default now(),
  check (score_a <> score_b)
);
create index if not exists matches_date_idx on badminton.matches (match_date);
create index if not exists matches_src_idx on badminton.matches (src) where src is not null;

-- ── 날짜별 자동 대진표 ──────────────────────────────────────────────────────
create table if not exists badminton.plans (
  plan_date   text primary key check (plan_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  mode        text not null check (mode in ('singles', 'doubles', 'triples')),
  player_ids  jsonb not null default '[]'::jsonb,
  per_game    integer,
  src         text,
  ts          bigint,
  matches     jsonb not null default '[]'::jsonb,
  updated_at  timestamptz not null default now()
);

-- ── 행 보안 정책(RLS) — 예전과 같은 '누구나' 공용 기록장 ────────────────────
alter table badminton.players enable row level security;
alter table badminton.matches enable row level security;
alter table badminton.plans enable row level security;

drop policy if exists players_select on badminton.players;
create policy players_select on badminton.players for select to anon, authenticated using (true);
drop policy if exists players_insert on badminton.players;
create policy players_insert on badminton.players for insert to anon, authenticated with check (true);
drop policy if exists players_update on badminton.players;
create policy players_update on badminton.players for update to anon, authenticated using (true) with check (true);
drop policy if exists players_delete on badminton.players;
create policy players_delete on badminton.players for delete to anon, authenticated using (true);

drop policy if exists matches_select on badminton.matches;
create policy matches_select on badminton.matches for select to anon, authenticated using (true);
drop policy if exists matches_insert on badminton.matches;
create policy matches_insert on badminton.matches for insert to anon, authenticated with check (true);
drop policy if exists matches_update on badminton.matches;
create policy matches_update on badminton.matches for update to anon, authenticated using (true) with check (true);
drop policy if exists matches_delete on badminton.matches;
create policy matches_delete on badminton.matches for delete to anon, authenticated using (true);

drop policy if exists plans_select on badminton.plans;
create policy plans_select on badminton.plans for select to anon, authenticated using (true);
drop policy if exists plans_insert on badminton.plans;
create policy plans_insert on badminton.plans for insert to anon, authenticated with check (true);
drop policy if exists plans_update on badminton.plans;
create policy plans_update on badminton.plans for update to anon, authenticated using (true) with check (true);
drop policy if exists plans_delete on badminton.plans;
create policy plans_delete on badminton.plans for delete to anon, authenticated using (true);

-- ── 권한 — 기본은 읽기만 주어지므로 쓰기 권한을 직접 준다 ──────────────────
grant select, insert, update, delete on badminton.players, badminton.matches, badminton.plans
  to anon, authenticated;
