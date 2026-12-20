-- 별무리 배드민턴 — 모임 공통 설정 (상단 헤더 제목·부제목, 3:3 매치 ON/OFF, 기본 경기 방식,
-- 기본 목표 점수, 상단 한줄 공지).
-- 단일 행(id = 1)만 쓰는 설정 표다. 예전 표(players · matches · plans)와 같은
-- '로그인 없이 링크를 아는 선생님 누구나 조회·변경하는 공용 기록장' 방침을 그대로 따른다.
-- (RLS 는 켠 채로 두고 정책으로만 허용한다.)

create table if not exists badminton.app_settings (
  id                   smallint primary key default 1 check (id = 1),
  title                text not null default '별무리 배드민턴'
                         check (length(btrim(title)) > 0 and length(title) <= 60),
  subtitle             text not null default '매주 월요일 16:30~18:00 선생님 모임'
                         check (length(subtitle) <= 120),
  triples_enabled      boolean not null default true,
  default_mode         text not null default 'doubles'
                         check (default_mode in ('singles', 'doubles', 'triples')),
  default_target_score integer not null default 21
                         check (default_target_score in (11, 15, 21, 25)),
  notice               text not null default '' check (length(notice) <= 200),
  updated_at           timestamptz not null default now()
);

alter table badminton.app_settings enable row level security;

drop policy if exists app_settings_select on badminton.app_settings;
create policy app_settings_select on badminton.app_settings for select to anon, authenticated using (true);
drop policy if exists app_settings_insert on badminton.app_settings;
create policy app_settings_insert on badminton.app_settings for insert to anon, authenticated with check (true);
drop policy if exists app_settings_update on badminton.app_settings;
create policy app_settings_update on badminton.app_settings for update to anon, authenticated using (true) with check (true);
drop policy if exists app_settings_delete on badminton.app_settings;
create policy app_settings_delete on badminton.app_settings for delete to anon, authenticated using (true);

grant select, insert, update, delete on badminton.app_settings to anon, authenticated;

insert into badminton.app_settings (id) values (1) on conflict (id) do nothing;
