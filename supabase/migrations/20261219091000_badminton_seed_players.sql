-- 별무리 배드민턴 — 예전 Render 앱에 있던 선생님 명단을 그대로 옮긴다.
-- 2026-12-19 09:02(KST) 라이브 API(https://bmrschool-badminton-api.onrender.com/api/bootstrap)에서
-- 받아 백업한 backups/badminton-render-data-2026-12-19.json 의 players 10명이다.
-- (그때 matches 0건, plans 0건이라 옮길 경기·대진표 기록은 없다.)
-- 이미 있는 id 는 건드리지 않도록 on conflict do nothing 으로 둔다.

insert into badminton.players (id, name, ord, ts) values
  ('p1',  '강윤민', 1, 1797300098414),
  ('p2',  '정혜은', 2, 1797300098414),
  ('p3',  '김한나', 3, 1797300098414),
  ('p4',  '김동휘', 4, 1797300098414),
  ('p5',  '이은택', 5, 1797300098414),
  ('p6',  '이상찬', 6, 1797300098414),
  ('p7',  '권오상', 7, 1797300098414),
  ('p8',  '강미원', 8, 1797300098414),
  ('p9',  '구본길', 9, 1797300098414),
  ('p10', '박한배', 10, 1797300098414)
on conflict (id) do nothing;
