// BMR APPS(Supabase 공용 프로젝트, badminton 스키마) 데이터 계층.
// 화면은 예전 Flask API(/api/bootstrap · /api/players · /api/matches · /api/plans)와
// 같은 모양의 객체를 그대로 쓴다 — 안쪽만 supabase-js 로 바뀌었다.
import { supabase } from './supabase.js';

const PLAYER_COLS = 'id,name,ord,ts';
const MATCH_COLS = 'id,match_date,mode,team_a,team_b,score_a,score_b,ts,src';
const PLAN_COLS = 'plan_date,mode,player_ids,per_game,src,ts,matches';

function fail(error){ throw error || new Error('request_failed'); }

function playerFromRow(r){
  return { id: r.id, name: r.name, order: r.ord == null ? 0 : Number(r.ord), ts: r.ts == null ? null : Number(r.ts) };
}

function matchFromRow(r){
  return {
    id: r.id,
    date: r.match_date,
    mode: r.mode,
    a: Array.isArray(r.team_a) ? r.team_a : [],
    b: Array.isArray(r.team_b) ? r.team_b : [],
    sa: r.score_a,
    sb: r.score_b,
    ts: r.ts == null ? null : Number(r.ts),
    src: r.src == null ? null : r.src,
  };
}

function planFromRow(r){
  return {
    date: r.plan_date,
    mode: r.mode,
    playerIds: Array.isArray(r.player_ids) ? r.player_ids : [],
    perGame: r.per_game == null ? null : Number(r.per_game),
    src: r.src == null ? null : r.src,
    ts: r.ts == null ? null : Number(r.ts),
    matches: Array.isArray(r.matches) ? r.matches : [],
  };
}

function matchRow(m){
  return {
    id: m.id,
    match_date: m.date,
    mode: m.mode,
    team_a: m.a || [],
    team_b: m.b || [],
    score_a: Number(m.sa),
    score_b: Number(m.sb),
    ts: m.ts == null ? null : m.ts,
    src: m.src ? m.src : null,
  };
}

// /api/bootstrap — 선생님·경기·대진표 전체
export async function loadAll(){
  const [playersRes, matchesRes, plansRes] = await Promise.all([
    supabase.from('players').select(PLAYER_COLS).order('ord', { ascending: true }).order('name', { ascending: true }),
    supabase.from('matches').select(MATCH_COLS).order('match_date', { ascending: true }).order('ts', { ascending: true }),
    supabase.from('plans').select(PLAN_COLS).order('plan_date', { ascending: true }),
  ]);
  if(playersRes.error) fail(playersRes.error);
  if(matchesRes.error) fail(matchesRes.error);
  if(plansRes.error) fail(plansRes.error);
  const plans = {};
  for(const row of plansRes.data || []){
    const p = planFromRow(row);
    plans[p.date] = p;
  }
  return {
    players: (playersRes.data || []).map(playerFromRow),
    matches: (matchesRes.data || []).map(matchFromRow),
    plans,
  };
}

// POST /api/players — 선생님 추가
export async function insertPlayerRow(p){
  const { data, error } = await supabase.from('players')
    .insert({ id: p.id, name: p.name, ord: p.order || 0, ts: p.ts == null ? null : p.ts })
    .select(PLAYER_COLS)
    .single();
  if(error) fail(error);
  return playerFromRow(data);
}

// PATCH /api/players/<id> — 이름·순서 변경
export async function updatePlayerRow(p){
  const { data, error } = await supabase.from('players')
    .update({ name: p.name, ord: p.order || 0 })
    .eq('id', p.id)
    .select(PLAYER_COLS)
    .single();
  if(error) fail(error);
  return playerFromRow(data);
}

// DELETE /api/players/<id> — 삭제
export async function deletePlayerRow(id){
  const { error } = await supabase.from('players').delete().eq('id', id);
  if(error) fail(error);
  return null;
}

// POST /api/matches — 새 경기 저장 (같은 id 가 있으면 덮어쓴다: ON CONFLICT (id) DO UPDATE)
export async function insertMatchRow(m){
  const { data, error } = await supabase.from('matches')
    .upsert(matchRow(m), { onConflict: 'id' })
    .select(MATCH_COLS)
    .single();
  if(error) fail(error);
  return matchFromRow(data);
}

// PUT /api/matches/<id> — 경기 수정
export async function updateMatchRow(m){
  const { data, error } = await supabase.from('matches')
    .update(matchRow(m))
    .eq('id', m.id)
    .select(MATCH_COLS)
    .single();
  if(error) fail(error);
  return matchFromRow(data);
}

// DELETE /api/matches/<id> — 경기 삭제
export async function deleteMatchRow(id){
  const { error } = await supabase.from('matches').delete().eq('id', id);
  if(error) fail(error);
  return null;
}

// PUT /api/plans/<date> — 날짜별 대진표 저장(날짜마다 하나, 덮어쓰기)
export async function upsertPlanRow(plan){
  const row = {
    plan_date: plan.date,
    mode: plan.mode,
    player_ids: plan.playerIds || [],
    per_game: plan.perGame == null || plan.perGame === '' ? null : Number(plan.perGame),
    src: plan.src ? plan.src : null,
    ts: plan.ts == null ? null : plan.ts,
    matches: plan.matches || [],
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from('plans').upsert(row, { onConflict: 'plan_date' });
  if(error) fail(error);
  return null;
}

// DELETE /api/plans/<date> — 대진표 삭제
export async function deletePlanRow(date){
  const { error } = await supabase.from('plans').delete().eq('plan_date', date);
  if(error) fail(error);
  return null;
}
