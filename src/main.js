// 별무리 배드민턴 — 화면·상태·이벤트 (예전 frontend/index.html 의 스크립트를 그대로 옮겼다).
// 데이터는 Supabase(badminton 스키마)에서 직접 읽고 쓴다 (src/data.js).
import './style.css';
import { session } from './store.js';
import * as data from './data.js';
import { initTheme } from './theme.js';
import {
  PER, teamSize, modeLabel, perGameOptions, defaultPerGame, generateSchedule,
  isValidScore, computeStats, partnerRowsOf, matchesOfPlayer, dayOptionsFromMatches,
} from './core.js';

// 테마(Yellow · Navy · Night)를 화면 그리기 전에 먼저 입힌다 — localStorage('badminton:theme')
initTheme();

(function(){
  'use strict';

  // public/ 자산 경로 (/badminton/player.png) — Vite base 기준
  var ASSET = import.meta.env.BASE_URL;



  /* =====================================================
     저장소
     ===================================================== */
  // Supabase(badminton 스키마)에서 받아 온 사본. 렌더는 항상 이 사본을 읽는다.
  var DB = { players: [], matches: [], plans: {} };
  var DATA_READY = false;
  var PENDING_WRITES = 0;


  function track(promise){
    PENDING_WRITES++;
    var done = function(){ PENDING_WRITES = Math.max(0, PENDING_WRITES - 1); };
    return promise.then(function(v){ done(); return v; }, function(e){ done(); throw e; });
  }

  function sortPlayers(list){
    return list.slice().sort(function(a, b){
      var ao = (a.order || 0), bo = (b.order || 0);
      if(ao !== bo) return ao - bo;
      return String(a.name).localeCompare(String(b.name), 'ko');
    });
  }
  function sortMatches(list){
    return list.slice().sort(function(a, b){
      if(a.date !== b.date) return a.date < b.date ? -1 : 1;
      return (a.ts || 0) - (b.ts || 0);
    });
  }

  function applyBootstrap(data){
    data = data || {};
    DB.players = sortPlayers((data.players || []).filter(function(p){ return p && p.id && p.name; }));
    DB.matches = sortMatches((data.matches || []).filter(function(m){ return m && m.id && m.date; }));
    var plans = data.plans || {};
    var next = {};
    Object.keys(plans).forEach(function(k){
      var p = plans[k];
      if(p && p.matches) next[p.date || k] = p;
    });
    DB.plans = next;
  }

  function findPlayer(id){
    for(var i = 0; i < DB.players.length; i++){ if(DB.players[i].id === id) return DB.players[i]; }
    return null;
  }
  function findMatch(id){
    for(var i = 0; i < DB.matches.length; i++){ if(DB.matches[i].id === id) return DB.matches[i]; }
    return null;
  }
  function upsertPlayer(p){
    var hit = false;
    for(var i = 0; i < DB.players.length; i++){
      if(DB.players[i].id === p.id){ DB.players[i] = p; hit = true; break; }
    }
    if(!hit) DB.players.push(p);
    DB.players = sortPlayers(DB.players);
  }
  function upsertMatch(m){
    var hit = false;
    for(var i = 0; i < DB.matches.length; i++){
      if(DB.matches[i].id === m.id){ DB.matches[i] = m; hit = true; break; }
    }
    if(!hit) DB.matches.push(m);
    DB.matches = sortMatches(DB.matches);
  }

  function loadRoster(){ return DB.players; }
  function loadMatches(){ return DB.matches; }
  function loadPlan(date){ return DB.plans[date] || null; }

  function savePlayer(p){
    var rec = { id: p.id, name: p.name, order: p.order || 0, ts: p.ts || Date.now() };
    var had = !!findPlayer(rec.id);
    upsertPlayer(rec);
    var req = had
      ? data.updatePlayerRow({ id: rec.id, name: rec.name, order: rec.order })
      : data.insertPlayerRow(rec);
    return track(req).then(function(row){
      if(row) upsertPlayer(row);
    }).catch(function(err){
      toast('저장하지 못했어요. 연결을 확인해 주세요.');
      refreshData(true);
    });
  }

  function removePlayerRecord(id){
    DB.players = DB.players.filter(function(p){ return p.id !== id; });
    return track(data.deletePlayerRow(id)).then(function(){
      return null;
    }).catch(function(err){
      toast('지우지 못했어요. 연결을 확인해 주세요.');
      refreshData(true);
    });
  }

  function saveMatchRecord(m){
    var had = !!findMatch(m.id);
    upsertMatch(m);
    var req = had
      ? data.updateMatchRow(m)
      : data.insertMatchRow(m);
    return track(req).then(function(row){
      if(row) upsertMatch(row);
    }).catch(function(err){
      toast('경기를 저장하지 못했어요. 연결을 확인해 주세요.');
      refreshData(true);
    });
  }

  function removeMatchRecord(id){
    DB.matches = DB.matches.filter(function(m){ return m.id !== id; });
    return track(data.deleteMatchRow(id)).catch(function(){
      toast('지우지 못했어요. 연결을 확인해 주세요.');
      refreshData(true);
    });
  }

  // 대진표는 점수 입력때마다 저장 요청이 나가지 않도록 잠시 묶어 보낸다.
  var planTimers = {};
  function savePlan(plan){
    DB.plans[plan.date] = plan;
    var date = plan.date;
    if(planTimers[date]) clearTimeout(planTimers[date]);
    planTimers[date] = setTimeout(function(){
      delete planTimers[date];
      var body = {
        date: date,
        mode: plan.mode,
        playerIds: plan.playerIds || [],
        perGame: plan.perGame,
        src: plan.src,
        ts: plan.ts,
        matches: plan.matches || []
      };
      track(data.upsertPlanRow(body)).catch(function(){
        toast('대진표를 저장하지 못했어요. 연결을 확인해 주세요.');
        refreshData(true);
      });
    }, 350);
  }
  function clearPlan(date){
    if(planTimers[date]){ clearTimeout(planTimers[date]); delete planTimers[date]; }
    delete DB.plans[date];
    return track(data.deletePlanRow(date)).catch(function(){
      toast('대진표를 지우지 못했어요. 연결을 확인해 주세요.');
      refreshData(true);
    });
  }

  /* =====================================================
     상태
     ===================================================== */
  var DOW = ['일','월','화','수','목','금','토'];

  function iso(d){
    var p = function(n){ return String(n).length < 2 ? '0' + n : String(n); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function parseISO(s){
    var parts = String(s).split('-');
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  }
  function todayISO(){ return iso(new Date()); }
  function shiftDate(s, days){
    var d = parseISO(s);
    d.setDate(d.getDate() + days);
    return iso(d);
  }
  function fmtDate(s){ var d = parseISO(s); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }
  function fmtDow(s){ return DOW[parseISO(s).getDay()] + '요일'; }
  function fmtShort(s){ var d = parseISO(s); return (d.getMonth() + 1) + '/' + d.getDate(); }
  function monthLabel(ym){
    var parts = ym.split('-');
    var nowY = new Date().getFullYear();
    return (Number(parts[0]) === nowY ? '' : parts[0] + '년 ') + Number(parts[1]) + '월';
  }

  function newId(){
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  var S = {
    tab: 'record',
    date: todayISO(),
    mode: 'doubles',
    entry: { a: [null, null, null], b: [null, null, null], sa: '', sb: '', editId: null },
    focus: null,
    period: { type: 'all', month: null },
    statView: 'rank',
    chem: null,
    playerSheet: null,
    planDraft: null
  };

  function restoreUI(){
    var tab = session.get('tab');
    if(tab === 'record' || tab === 'stats' || tab === 'roster') S.tab = tab;
  }
  function saveUI(){
    session.set('tab', S.tab);
  }

  /* =====================================================
     유틸
     ===================================================== */
  function $(sel){ return document.querySelector(sel); }
  function esc(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var toastTimer = null;
  function toast(msg){
    var el = $('#toast');
    if(!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ el.classList.remove('show'); }, 2200);
  }
  function playerMap(){
    var map = {};
    loadRoster().forEach(function(p){ map[p.id] = p; });
    return map;
  }
  function nameOf(id, map){
    var p = map || playerMap();
    return p[id] ? p[id].name : '(알 수 없음)';
  }
  function namesOf(ids, map){
    var m = map || playerMap();
    return (ids || []).map(function(id){ return esc(nameOf(id, m)); }).join(' · ');
  }

  /* =====================================================
     대화상자
     ===================================================== */
  var dlgState = null;
  function openDialog(opts){
    dlgState = opts || {};
    $('#dlgTitle').textContent = dlgState.title || '확인';
    $('#dlgMsg').textContent = dlgState.msg || '';
    var input = $('#dlgInput');
    if(dlgState.input !== undefined && dlgState.input !== null){
      input.hidden = false;
      input.value = dlgState.input;
      input.placeholder = dlgState.placeholder || '';
    } else {
      input.hidden = true;
      input.value = '';
    }
    $('#dlgCancel').hidden = dlgState.info === true;
    $('#dlgOk').textContent = dlgState.ok || '확인';
    $('#dlgOverlay').hidden = false;
    if(!input.hidden){ setTimeout(function(){ input.focus(); }, 150); }
  }
  function closeDialog(){ $('#dlgOverlay').hidden = true; dlgState = null; }

  /* =====================================================
     렌더 — 공통
     ===================================================== */
  function renderHero(){
    var matches = loadMatches();
    var st = computeStats(matches, loadRoster());
    $('#heroCount').textContent = st.valid.length;
  }

  function renderTabBar(){
    document.querySelectorAll('[data-act="tab"]').forEach(function(btn){
      btn.classList.toggle('on', btn.getAttribute('data-tab') === S.tab);
    });
    $('#screen-record').hidden = S.tab !== 'record';
    $('#screen-stats').hidden = S.tab !== 'stats';
    $('#screen-roster').hidden = S.tab !== 'roster';
  }

  /* =====================================================
     렌더 — 기록
     ===================================================== */
  function renderDateBar(){
    $('#dateNum').textContent = fmtShort(S.date);
    $('#dateDow').textContent = fmtDow(S.date);
    var inp = $('#dateInput');
    if(inp) inp.value = S.date;

    var isToday = S.date === todayISO();
    var tag = $('#dateTodayTag');
    var btn = $('#dateTodayBtn');
    if(tag) tag.hidden = !isToday;
    if(btn) btn.hidden = isToday;
  }

  function renderEntry(){
    var per = teamSize(S.mode);
    var e = S.entry;

    $('#modeSeg').querySelectorAll('button').forEach(function(b){
      b.classList.toggle('on', b.getAttribute('data-mode') === S.mode);
    });

    $('#editBanner').innerHTML = e.editId
      ? '<div class="editbanner"><span>경기를 수정하고 있어요</span><button data-act="cancel-edit">취소</button></div>'
      : '';

    var map = playerMap();

    function teamHTML(key){
      var ids = key === 'a' ? e.a : e.b;
      var slots = '';
      for(var i = 0; i < per; i++){
        var pid = ids[i];
        var p = pid ? map[pid] : null;
        var cls = 'slot' + (p ? ' filled' : '') + (S.focus === key + i ? ' focus' : '');
        slots += '<button class="' + cls + '" data-act="slot" data-team="' + key + '" data-i="' + i + '">' +
          (p ? '<span class="sname">' + esc(p.name) + '</span>' : '<span class="splus">+</span>') +
          '</button>';
      }
      var val = key === 'a' ? e.sa : e.sb;
      return '<div class="team ' + key + '">' +
        '<div class="teamhead"><span class="tag">' + key.toUpperCase() + '팀</span></div>' +
        slots +
        '<div class="scorebox">' +
          '<button class="sc-btn" data-act="score-minus" data-team="' + key + '" aria-label="1점 빼기">−</button>' +
          '<input class="sc-val" data-team="' + key + '" inputmode="numeric" maxlength="2" value="' + esc(val) + '" placeholder="0" aria-label="' + key.toUpperCase() + '팀 점수">' +
          '<button class="sc-btn" data-act="score-plus" data-team="' + key + '" aria-label="1점 더하기">+</button>' +
        '</div>' +
      '</div>';
    }

    $('#court').innerHTML = teamHTML('a') +
      '<div class="vs"><span>VS</span></div>' +
      teamHTML('b');

    var roster = loadRoster();
    if(!roster.length){
      $('#entryRoster').innerHTML = '<div class="hintline m0">등록된 선생님이 없어요.</div>' +
        '<button class="chip add mt8" data-act="goto-add">＋ 선생님 추가</button>';
    } else {
      $('#entryRoster').innerHTML = roster.map(function(p){
        var inA = e.a.slice(0, per).indexOf(p.id) >= 0;
        var inB = e.b.slice(0, per).indexOf(p.id) >= 0;
        var team = inA ? 'A' : (inB ? 'B' : null);
        return '<button class="chip ' + (team ? 'assigned' : '') + '" data-act="pick" data-id="' + p.id + '">' +
          esc(p.name) + (team ? '<span class="ab">' + team + '</span>' : '') + '</button>';
      }).join('');
    }

    $('#pickHint').textContent = S.mode === 'triples' ? 'A팀 3명 → B팀 3명' : (S.mode === 'doubles' ? 'A팀 2명 → B팀 2명' : 'A팀 1명 → B팀 1명');
    syncSaveButton();
  }

  function assignSlotKey(){
    var per = teamSize(S.mode);
    if(S.focus){
      var team = S.focus.slice(0, 1), idx = Number(S.focus.slice(1));
      var arr = team === 'a' ? S.entry.a : S.entry.b;
      if(idx < per && !arr[idx]) return S.focus;
    }
    for(var t = 0; t < 2; t++){
      var key = t === 0 ? 'a' : 'b';
      var list = key === 'a' ? S.entry.a : S.entry.b;
      for(var i = 0; i < per; i++){
        if(!list[i]) return key + i;
      }
    }
    return null;
  }

  function canSaveEntry(){
    var per = teamSize(S.mode);
    var ids = S.entry.a.slice(0, per).concat(S.entry.b.slice(0, per)).filter(Boolean);
    if(ids.length !== per * 2) return false;
    var uniq = {};
    for(var i = 0; i < ids.length; i++){
      if(uniq[ids[i]]) return false;
      uniq[ids[i]] = true;
    }
    return isValidScore(S.entry.sa, S.entry.sb);
  }

  function syncSaveButton(){
    var btn = $('#saveMatch');
    if(!btn) return;
    var ok = canSaveEntry();
    btn.disabled = !ok;
    btn.textContent = S.entry.editId ? (ok ? '수정 저장' : '경기 수정') : (ok ? '경기 저장' : '팀과 점수를 채워 주세요');
  }

  function renderPlanCard(){
    var plan = loadPlan(S.date);
    var card = $('#planCard');
    if(!plan || !plan.matches || !plan.matches.length){
      card.hidden = true;
      $('#planCardList').innerHTML = '';
      return;
    }
    card.hidden = false;
    var done = plan.matches.filter(function(m){ return isValidScore(m.sa, m.sb); }).length;
    $('#planCardTitle').innerHTML = '리그전 대진표 <small>' + modeLabel(plan.mode) + ' · ' + plan.matches.length + '경기 · 입력 ' + done + '</small>';
    $('#planCardList').innerHTML = planMatchesHTML(plan, 'card');
  }

  function planMatchesHTML(plan, scope){
    var map = playerMap();
    var matches = loadMatches();
    return plan.matches.map(function(m, i){
      var src = plan.src + ':' + i;
      var saved = null;
      for(var k = 0; k < matches.length; k++){ if(matches[k].src === src){ saved = matches[k]; break; } }
      var hasScore = isValidScore(m.sa, m.sb);
      return '<div class="rnd ' + (saved ? 'saved' : '') + '">' +
        '<div class="rnd-top">' +
          '<span class="rnd-no">' + (i + 1) + '경기</span>' +
          '<span class="rnd-state ' + (saved ? 'ok' : '') + '">' + (saved ? '저장됨 ' + saved.sa + ':' + saved.sb : (hasScore ? '저장 전' : '점수 입력')) + '</span>' +
        '</div>' +
        '<div class="rnd-body">' +
          '<div class="rnd-team">' + namesOf(m.a, map) + '</div>' +
          '<div class="rnd-score">' +
            '<input inputmode="numeric" maxlength="2" data-plan-score="a" data-scope="' + scope + '" data-i="' + i + '" value="' + esc(m.sa) + '" placeholder="0" aria-label="' + (i + 1) + '경기 A팀 점수">' +
            '<span>:</span>' +
            '<input inputmode="numeric" maxlength="2" data-plan-score="b" data-scope="' + scope + '" data-i="' + i + '" value="' + esc(m.sb) + '" placeholder="0" aria-label="' + (i + 1) + '경기 B팀 점수">' +
          '</div>' +
          '<div class="rnd-team b">' + namesOf(m.b, map) + '</div>' +
        '</div>' +
        '<div class="rnd-foot">' +
          '<button class="mini" data-act="plan-save" data-i="' + i + '">' + (saved ? '결과 수정' : '결과 저장') + '</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function renderDayMatches(){
    var all = loadMatches().filter(function(m){ return m.date === S.date; });
    var map = playerMap();
    $('#dayTitle').textContent = fmtDate(S.date) + ' 경기';
    $('#dayCount').textContent = all.length + '경기';

    if(!all.length){
      var emptyTitle = S.date === todayISO() ? '오늘의 첫 경기를 기록해 보세요!' : '이 날의 첫 경기를 기록해 보세요!';
      $('#dayList').innerHTML =
        '<div class="empty">' +
          '<img src="' + ASSET + 'player.png" alt="">' +
          '<div class="bubble">' + emptyTitle + '</div>' +
          '<div class="sub">위에서 팀을 고르고 점수를 넣으면 이 날의 전적에 쌓여요.</div>' +
        '</div>';
      return;
    }

    $('#dayList').innerHTML = '<ul class="mlist">' + all.map(function(m){
      var sa = Number(m.sa), sb = Number(m.sb);
      var aWin = sa > sb;
      return '<li class="match" data-id="' + m.id + '">' +
        '<div class="mrow" data-act="edit-match" data-id="' + m.id + '">' +
          '<div class="tname ' + (aWin ? 'win' : '') + '">' + namesOf(m.a, map) + '</div>' +
          '<div class="msc"><b class="' + (aWin ? '' : 'lo') + '">' + sa + '</b><i>:</i><b class="' + (aWin ? 'lo' : '') + '">' + sb + '</b></div>' +
          '<div class="tname b ' + (!aWin ? 'win' : '') + '">' + namesOf(m.b, map) + '</div>' +
        '</div>' +
        '<div class="mmeta">' +
          '<span class="mtag">' + modeLabel(m.mode) + (m.src ? ' · 리그전' : '') + '</span>' +
          '<span class="mbtns">' +
            '<button data-act="edit-match" data-id="' + m.id + '">수정</button>' +
            '<button class="del" data-act="del-match" data-id="' + m.id + '">삭제</button>' +
          '</span>' +
        '</div>' +
      '</li>';
    }).join('') + '</ul>';
  }

  /* =====================================================
     렌더 — 통계
     ===================================================== */
  function filterMatches(matches){
    if(S.period.type !== 'month' || !S.period.month) return matches;
    return matches.filter(function(m){ return m.date.slice(0, 7) === S.period.month; });
  }

  function renderStats(){
    var all = loadMatches();
    var filtered = filterMatches(all);
    var roster = loadRoster();
    var st = computeStats(filtered, roster);

    // 기간 UI
    var curMonth = todayISO().slice(0, 7);
    $('#periodSeg').querySelectorAll('button').forEach(function(b){
      var type = b.getAttribute('data-type');
      var on = false;
      if(type === 'all') on = S.period.type === 'all';
      else on = S.period.type === 'month' && S.period.month === curMonth;
      b.classList.toggle('on', on);
    });

    var months = dayOptionsFromMatches(all);
    if(months.indexOf(curMonth) < 0) months.unshift(curMonth);
    if(S.period.type === 'month' && S.period.month && months.indexOf(S.period.month) < 0) months.unshift(S.period.month);
    var sel = $('#monthSelect');
    sel.innerHTML = '<option value="">월별 보기</option>' + months.map(function(ym){
      return '<option value="' + ym + '"' + (S.period.type === 'month' && S.period.month === ym ? ' selected' : '') + '>' + monthLabel(ym) + '</option>';
    }).join('');
    sel.value = (S.period.type === 'month' && S.period.month) ? S.period.month : '';
    var top = st.active[0];
    $('#statSummary').innerHTML =
      '<div class="stat"><b>' + st.valid.length + '</b><span>총 경기</span></div>' +
      '<div class="stat"><b>' + st.active.length + '</b><span>참여 선생님</span></div>' +
      '<div class="stat"><b class="txt">' + (top ? esc(top.name) : '–') + '</b><span>' + (top ? top.wins + '승 · ' + Math.round(top.rate * 100) + '%' : '기록 없음') + '</span></div>';

    // 서브탭
    document.querySelectorAll('[data-act="stat-view"]').forEach(function(b){
      b.classList.toggle('on', b.getAttribute('data-view') === S.statView);
    });
    $('#rankView').hidden = S.statView !== 'rank';
    $('#chemView').hidden = S.statView !== 'chem';

    if(S.statView === 'rank'){
      if(!st.active.length){
        $('#rankView').innerHTML = '<div class="card"><div class="empty"><div class="bubble">아직 쌓인 전적이 없어요</div><div class="sub">경기를 저장하면 순위와 승률이 여기에 쌓입니다.</div></div><div class="mini-actions end mt10"><button data-act="goto-add">＋ 선생님 추가 · 명단 관리</button></div></div>';
      } else {
        $('#rankView').innerHTML = '<div class="card">' +
          '<div class="sec-head"><div class="card-title">순위</div><small class="sec-sub">경기 · 승패 · 평균 득점 · 득실차</small></div>' +
          '<div class="lb">' + st.active.map(function(r, i){
            return '<div class="lbrow" data-act="open-player" data-id="' + r.id + '">' +
              '<div class="rk ' + (i === 0 ? 'top' : '') + '">' + (i + 1) + '</div>' +
              '<div class="lbm">' +
                '<div class="lbname">' + esc(r.name) + '</div>' +
                '<div class="lbsub">경기 ' + r.played + ' · ' + r.wins + '승 ' + r.losses + '패 · 평균 ' + r.avg.toFixed(1) + ' · 득실 ' + (r.diff > 0 ? '+' : '') + r.diff + '</div>' +
              '</div>' +
              '<div class="rate"><b>' + Math.round(r.rate * 100) + '%</b><span>승률</span></div>' +
            '</div>';
          }).join('') + '</div><div class="mini-actions end mt10"><button data-act="goto-add">＋ 선생님 추가 · 명단 관리</button></div></div>';
      }
    } else {
      renderChem(st, filtered, roster);
    }

    // 날짜별 기록
    var byDate = {};
    all.forEach(function(m){ (byDate[m.date] = byDate[m.date] || []).push(m); });
    var dates = Object.keys(byDate).sort().reverse();
    $('#histCount').textContent = dates.length ? dates.length + '일' : '';
    if(!dates.length){
      $('#histList').innerHTML = '<div class="hintline mt2">아직 기록이 없어요.</div>';
    } else {
      $('#histList').innerHTML = dates.map(function(d){
        var list = byDate[d];
        var ids = {};
        list.forEach(function(m){ (m.a || []).concat(m.b || []).forEach(function(id){ ids[id] = true; }); });
        return '<button class="hrow" data-act="goto-date" data-date="' + d + '">' +
          '<span class="hdate">' + fmtDate(d) + '<em>' + DOW[parseISO(d).getDay()] + '</em></span>' +
          '<span class="hmeta">' + list.length + '경기 · ' + Object.keys(ids).length + '명</span>' +
          '<span class="arr">›</span>' +
        '</button>';
      }).join('');
    }
  }

  function renderChem(st, matches, roster){
    var box = $('#chemView');
    if(!st.active.length){
      box.innerHTML = '<div class="card"><div class="empty"><div class="bubble">파트너 궁합도 경기를 쌓으면 보여요</div><div class="sub">복식 경기를 저장하면 함께 뛴 선생님별 승률을 계산합니다.</div></div></div>';
      return;
    }
    var activeIds = st.active.map(function(r){ return r.id; });
    if(!S.chem || activeIds.indexOf(S.chem) < 0) S.chem = activeIds[0];

    var pick = '<div class="chem-pick">' + activeIds.map(function(id){
      var p = null;
      for(var i = 0; i < roster.length; i++){ if(roster[i].id === id){ p = roster[i]; break; } }
      return '<button class="pill ' + (id === S.chem ? 'on' : '') + '" data-act="chem" data-id="' + id + '">' + esc(p ? p.name : '선생님') + '</button>';
    }).join('') + '</div>';

    box.innerHTML = '<div class="card">' + pick + playerDetailHTML(S.chem, st, roster, matches) + '</div>';
    applyBarWidths(box);
  }

  // .bar > i[data-w] 의 너비를 CSSOM 으로 넣는다 (CSP style-src 'self' 는 인라인 style 속성을 막지만 style 속성 대입은 허용)
  function applyBarWidths(root){
    if(!root) return;
    var els = root.querySelectorAll('.bar > i[data-w]');
    for(var i = 0; i < els.length; i++){
      els[i].style.width = els[i].getAttribute('data-w') + '%';
    }
  }

  function playerDetailHTML(playerId, st, roster, matches){
    var me = null;
    for(var i = 0; i < st.rows.length; i++){ if(st.rows[i].id === playerId){ me = st.rows[i]; break; } }
    if(!me) return '<div class="hintline">기록이 없습니다.</div>';

    var partners = partnerRowsOf(playerId, st, roster);
    var recent = matchesOfPlayer(playerId, matches).slice(0, 6);
    var map = playerMap();

    var partnerHTML = '';
    if(!partners.length){
      partnerHTML = '<div class="hintline">같이 뛴 파트너 기록이 아직 없어요. (복식 경기부터 쌓입니다)</div>';
    } else {
      partnerHTML = partners.map(function(p){
        var rate = p.games ? Math.round(p.wins / p.games * 100) : 0;
        return '<div class="prow">' +
          '<div>' +
            '<div class="prow-name">' + esc(p.name) + '</div>' +
            '<div class="prow-sub">' + p.games + '경기 · ' + p.wins + '승 ' + p.losses + '패</div>' +
            '<div class="bar"><i data-w="' + rate + '"></i></div>' +
          '</div>' +
          '<div class="prow-rate">' + rate + '%</div>' +
        '</div>';
      }).join('');
    }

    var recentHTML = '';
    if(recent.length){
      recentHTML = recent.map(function(m){
        var inA = (m.a || []).indexOf(playerId) >= 0;
        var mine = inA ? Number(m.sa) : Number(m.sb);
        var theirs = inA ? Number(m.sb) : Number(m.sa);
        var won = mine > theirs;
        var myTeam = inA ? m.a : m.b;
        var other = inA ? m.b : m.a;
        var label = (m.mode === 'doubles' || m.mode === 'triples')
          ? namesOf(myTeam.filter(function(id){ return id !== playerId; }), map) + ' 팀'
          : '단식';
        return '<div class="rrow">' +
          '<span class="rdate">' + fmtShort(m.date) + '</span>' +
          '<span class="rtxt">' + label + ' · ' + (inA ? 'A' : 'B') + ' vs ' + namesOf(other, map) + '</span>' +
          '<span class="rres ' + (won ? 'w' : 'l') + '">' + mine + ':' + theirs + ' ' + (won ? '승' : '패') + '</span>' +
        '</div>';
      }).join('');
    } else {
      recentHTML = '<div class="hintline">최근 경기가 없어요.</div>';
    }

    return '<div class="pcard">' +
      '<div class="pcard-top">' +
        '<div class="pcard-name">' + esc(me.name) + '</div>' +
        '<div class="pcard-rec"><b>' + me.played + '경기 ' + me.wins + '승 ' + me.losses + '패</b><br>승률 ' + Math.round(me.rate * 100) + '% · 평균 ' + me.avg.toFixed(1) + ' · 득실 ' + (me.diff > 0 ? '+' : '') + me.diff + '</div>' +
      '</div>' +
      '<div class="sec-head tight"><div class="card-title small-title">파트너 궁합</div></div>' +
      partnerHTML +
    '</div>' +
    '<div class="pcard">' +
      '<div class="sec-head tight2"><div class="card-title small-title">최근 경기</div></div>' +
      recentHTML +
    '</div>';
  }

  /* =====================================================
     렌더 — 선생님
     ===================================================== */
  function renderRoster(){
    var roster = loadRoster();
    var st = computeStats(loadMatches(), roster);
    var map = {};
    st.rows.forEach(function(r){ map[r.id] = r; });

    $('#rosterCount').textContent = roster.length ? roster.length + '명' : '';
    if(!roster.length){
      $('#rosterList').innerHTML = '<div class="hintline m0">명단이 비어 있어요. 위에서 선생님을 추가해 주세요.</div>';
      return;
    }
    $('#rosterList').innerHTML = roster.map(function(p){
      var r = map[p.id];
      var sub = r && r.played ? r.played + '경기 · ' + r.wins + '승 ' + r.losses + '패 · 승률 ' + Math.round(r.rate * 100) + '%' : '아직 기록 없음';
      var initial = String(p.name).slice(0, 1);
      return '<li class="ritem">' +
        '<div class="avatar">' + esc(initial) + '</div>' +
        '<button class="rnamebtn" data-act="open-player" data-id="' + p.id + '">' +
          '<div class="rname">' + esc(p.name) + '</div>' +
          '<div class="rsub">' + sub + '</div>' +
        '</button>' +
        '<div class="ritems">' +
          '<button data-act="rename-player" data-id="' + p.id + '" aria-label="이름 변경">✏️</button>' +
          '<button class="del" data-act="delete-player" data-id="' + p.id + '" aria-label="삭제">✕</button>' +
        '</div>' +
      '</li>';
    }).join('');
  }

  /* =====================================================
     렌더 — 자동 매치표 시트
     ===================================================== */
  function renderPlanSheet(){
    var roster = loadRoster();
    var d = S.planDraft;
    if(!d){
      S.planDraft = d = { players: roster.map(function(p){ return p.id; }), mode: S.mode, perGame: null };
    }
    // 명단이 바뀐 경우 정리
    var validIds = roster.map(function(p){ return p.id; });
    d.players = d.players.filter(function(id){ return validIds.indexOf(id) >= 0; });

    var n = d.players.length;
    var opts = perGameOptions(d.mode, n);
    if(!d.perGame || opts.indexOf(d.perGame) < 0){
      d.perGame = defaultPerGame(d.mode, n);
    }

    $('#planSub').textContent = fmtDate(S.date) + ' (' + DOW[parseISO(S.date).getDay()] + ')';

    var per = PER[d.mode];
    var g = d.perGame;
    var totalMatches = opts.length ? Math.round(g * n / per) : 0;

    var html = '';

    html += '<div class="field">' +
      '<label>참석 선생님 <span>' + n + '명 선택</span></label>' +
      '<div class="chips">' + roster.map(function(p){
        var on = d.players.indexOf(p.id) >= 0;
        return '<button class="chip ' + (on ? 'sel' : '') + '" data-act="plan-toggle" data-id="' + p.id + '">' + esc(p.name) + '</button>';
      }).join('') + '</div>' +
      '<div class="mini-actions"><button data-act="plan-all">전원 선택</button><button data-act="plan-none">전체 해제</button><button data-act="goto-add">＋ 선생님 추가</button></div>' +
    '</div>';

    html += '<div class="field">' +
      '<label>경기 방식</label>' +
      '<div class="seg">' +
        '<button data-act="plan-mode" data-mode="doubles" class="' + (d.mode === 'doubles' ? 'on' : '') + '">복식 (2:2)</button>' +
        '<button data-act="plan-mode" data-mode="singles" class="' + (d.mode === 'singles' ? 'on' : '') + '">단식 (1:1)</button>' +
        '<button data-act="plan-mode" data-mode="triples" class="' + (d.mode === 'triples' ? 'on' : '') + '">3:3</button>' +
      '</div>' +
    '</div>';

    html += '<div class="field">' +
      '<label>1인당 경기 수 <span>' + (opts.length ? '총 ' + totalMatches + '경기' : '') + '</span></label>' +
      '<div class="chips">' + (opts.length ? opts.map(function(g2){
        return '<button class="pill ' + (g2 === g ? 'on' : '') + '" data-act="plan-pergame" data-g="' + g2 + '">' + g2 + '경기</button>';
      }).join('') : '<span class="hintline">선택한 인원으로는 대진표를 만들 수 없어요.</span>') + '</div>' +
      (opts.length ? '<div class="hintline">참석 선생님 <b>' + n + '명</b>이 모두 같은 경기 수로 뛰고, 파트너와 상대가 최대한 겹치지 않게 짭니다.</div>' : '') +
    '</div>';

    var enough = n >= per && totalMatches >= 2;
    html += '<button class="btn primary" data-act="plan-generate"' + (enough ? '' : ' disabled') + '>대진표 만들기</button>';

    var plan = loadPlan(S.date);
    if(plan && plan.matches && plan.matches.length){
      var done = 0;
      plan.matches.forEach(function(m){
        if(isValidScore(m.sa, m.sb)) done++;
      });
      html += '<div class="field mt18">' +
        '<label>' + modeLabel(plan.mode) + ' ' + plan.matches.length + '경기 <span>' + done + '경기 입력됨</span></label>' +
        '<div class="roundlist">' + planMatchesHTML(plan, 'sheet') + '</div>' +
        '<div class="mini-actions mt10">' +
          '<button data-act="plan-save-all">입력한 점수 모두 저장</button>' +
          '<button data-act="clear-plan">대진표 지우기</button>' +
        '</div>' +
      '</div>';
    }

    $('#planBody').innerHTML = html;
  }

  /* =====================================================
     렌더 — 전체
     ===================================================== */
  function render(){
    renderHero();
    renderDateBar();
    renderEntry();
    renderPlanCard();
    renderDayMatches();
    if(S.tab === 'stats') renderStats();
    if(S.tab === 'roster') renderRoster();
    renderTabBar();
    saveUI();
  }

  /* =====================================================
     동작
     ===================================================== */
  function setTab(tab){
    S.tab = tab;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setDate(date){
    S.date = date;
    S.entry.editId = null;
    S.focus = null;
    render();
  }

  function setMode(mode){
    S.mode = mode;
    var per = teamSize(mode);
    while(S.entry.a.length < 3) S.entry.a.push(null);
    while(S.entry.b.length < 3) S.entry.b.push(null);
    for(var i = per; i < 3; i++){
      S.entry.a[i] = null;
      S.entry.b[i] = null;
    }
    render();
  }

  function pickPlayer(id){
    var per = teamSize(S.mode);
    var inA = S.entry.a.indexOf(id);
    var inB = S.entry.b.indexOf(id);
    if(inA >= 0 && inA < per){ S.entry.a[inA] = null; S.focus = null; render(); return; }
    if(inB >= 0 && inB < per){ S.entry.b[inB] = null; S.focus = null; render(); return; }

    var slot = assignSlotKey();
    if(!slot){ toast('팀이 이미 가득 찼어요. 한 명을 빼고 넣어 주세요.'); return; }
    var team = slot.slice(0, 1), idx = Number(slot.slice(1));
    if(team === 'a') S.entry.a[idx] = id; else S.entry.b[idx] = id;
    S.focus = null;
    render();
  }

  function bumpScore(team, delta){
    var cur = parseInt(team === 'a' ? S.entry.sa : S.entry.sb, 10);
    if(!isFinite(cur)) cur = 0;
    var next = cur + delta;
    if(next < 0) next = 0;
    if(next > 99) next = 99;
    if(team === 'a') S.entry.sa = String(next); else S.entry.sb = String(next);
    var input = document.querySelector('.sc-val[data-team="' + team + '"]');
    if(input) input.value = String(next);
    syncSaveButton();
  }

  function saveEntry(){
    if(!canSaveEntry()){
      if(!S.entry.editId) toast('팀 ' + (teamSize(S.mode) * 2) + '명과 점수를 먼저 채워 주세요.');
      return;
    }
    var per = teamSize(S.mode);
    var existing = null;
    if(S.entry.editId){
      var list = loadMatches();
      for(var i = 0; i < list.length; i++){ if(list[i].id === S.entry.editId){ existing = list[i]; break; } }
    }
    var match = {
      id: existing ? existing.id : newId(),
      date: S.date,
      mode: S.mode,
      a: S.entry.a.slice(0, per),
      b: S.entry.b.slice(0, per),
      sa: Number(S.entry.sa),
      sb: Number(S.entry.sb),
      ts: existing ? existing.ts : Date.now()
    };
    if(existing && existing.src) match.src = existing.src;
    saveMatchRecord(match);

    S.entry = { a: [null, null, null], b: [null, null, null], sa: '', sb: '', editId: null };
    S.focus = null;
    render();
    toast(existing ? '경기를 수정했어요.' : '경기를 저장했어요. 다음 경기도 화이팅!');
  }

  function editMatch(id){
    var m = null;
    var list = loadMatches();
    for(var i = 0; i < list.length; i++){ if(list[i].id === id){ m = list[i]; break; } }
    if(!m) return;
    S.mode = m.mode;
    S.entry = {
      a: [m.a[0] || null, m.a[1] || null, m.a[2] || null],
      b: [m.b[0] || null, m.b[1] || null, m.b[2] || null],
      sa: String(m.sa),
      sb: String(m.sb),
      editId: m.id
    };
    S.focus = null;
    render();
    var card = $('#entryCard');
    if(card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function cancelEdit(){
    S.entry.editId = null;
    S.entry.sa = '';
    S.entry.sb = '';
    render();
  }

  function deleteMatch(id){
    openDialog({
      title: '이 경기를 지울까요?',
      msg: '지운 기록은 되돌릴 수 없어요. 누적 전적에서도 빠집니다.',
      ok: '삭제',
      onOk: function(){
        removeMatchRecord(id);
        if(S.entry.editId === id) S.entry.editId = null;
        render();
        toast('경기를 지웠어요.');
      }
    });
  }

  /* ---- 자동 매치표 ---- */
  function openPlan(){
    var roster = loadRoster();
    var plan = loadPlan(S.date);
    if(plan && plan.playerIds && plan.playerIds.length){
      var ids = plan.playerIds.filter(function(id){
        return roster.some(function(p){ return p.id === id; });
      });
      S.planDraft = { players: ids, mode: plan.mode || S.mode, perGame: plan.perGame || null };
    } else {
      S.planDraft = { players: roster.map(function(p){ return p.id; }), mode: S.mode, perGame: null };
    }
    renderPlanSheet();
    $('#planOverlay').hidden = false;
  }
  function closePlan(){ $('#planOverlay').hidden = true; }

  function generatePlan(){
    var d = S.planDraft;
    if(!d) return;
    var roster = loadRoster();
    var map = {};
    roster.forEach(function(p){ map[p.id] = p; });
    var ids = d.players.filter(function(id){ return !!map[id]; });
    var n = ids.length;
    var per = PER[d.mode];
    if(n < per){ toast('참석 선생님이 부족해요.'); return; }

    var g = d.perGame || defaultPerGame(d.mode, n);
    var total = g * n / per;
    if(Math.floor(total) !== total || total < 2){ toast('이 인원으로는 대진표를 만들 수 없어요.'); return; }

    var sched = generateSchedule(d.mode, n, total, Math.floor(Math.random() * 997));

    var plan = {
      date: S.date,
      mode: d.mode,
      playerIds: ids.slice(),
      perGame: g,
      src: 'pl' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36),
      ts: Date.now(),
      matches: sched.map(function(s){
        return {
          a: s.t1.map(function(i){ return ids[i]; }),
          b: s.t2.map(function(i){ return ids[i]; }),
          sa: '',
          sb: ''
        };
      })
    };
    savePlan(plan);
    renderPlanSheet();
    renderPlanCard();
    toast(total + '경기 대진표를 만들었어요. 점수를 바로 넣어 보세요.');
    var body = $('#planBody');
    if(body) body.scrollTop = body.scrollHeight;
  }

  function planSetScore(i, team, value){
    var plan = loadPlan(S.date);
    if(!plan || !plan.matches[i]) return;
    var clean = String(value).replace(/[^0-9]/g, '').slice(0, 2);
    if(team === 'a') plan.matches[i].sa = clean; else plan.matches[i].sb = clean;
    savePlan(plan);
    var el = document.querySelector('[data-plan-score="' + team + '"][data-i="' + i + '"][data-scope="sheet"]');
    if(el && el.value !== clean) el.value = clean;
  }

  function savePlanMatch(i, quiet){
    var plan = loadPlan(S.date);
    if(!plan || !plan.matches[i]) return false;
    var item = plan.matches[i];
    if(!isValidScore(item.sa, item.sb)){
      if(!quiet) toast('두 팀 점수를 넣어 주세요. (동점은 안 됩니다)');
      return false;
    }
    var src = plan.src + ':' + i;
    var existing = null;
    var list = loadMatches();
    for(var k = 0; k < list.length; k++){ if(list[k].src === src){ existing = list[k]; break; } }

    var match = {
      id: existing ? existing.id : newId(),
      date: plan.date,
      mode: plan.mode,
      a: item.a.slice(),
      b: item.b.slice(),
      sa: Number(item.sa),
      sb: Number(item.sb),
      ts: existing ? existing.ts : Date.now(),
      src: src
    };
    saveMatchRecord(match);
    if(!quiet){
      toast(existing ? '결과를 수정했어요.' : '결과를 저장했어요.');
      render();
      renderPlanSheet();
    }
    return true;
  }

  function saveAllPlan(){
    var plan = loadPlan(S.date);
    if(!plan) return;
    var saved = 0;
    plan.matches.forEach(function(m, i){
      if(isValidScore(m.sa, m.sb)){
        if(savePlanMatch(i, true)) saved++;
      }
    });
    render();
    renderPlanSheet();
    toast(saved ? saved + '경기를 저장했어요.' : '입력된 점수가 없어요.');
  }

  function clearPlanDialog(){
    openDialog({
      title: '대진표를 지울까요?',
      msg: '이미 저장한 경기 결과는 남고, 대진표만 사라져요.',
      ok: '지우기',
      onOk: function(){
        clearPlan(S.date);
        render();
        renderPlanSheet();
        toast('대진표를 지웠어요.');
      }
    });
  }

  /* ---- 통계 / 선생님 ---- */
  function openPlayer(id){
    S.playerSheet = id;
    var st = computeStats(filterMatches(loadMatches()), loadRoster());
    var roster = loadRoster();
    var me = null;
    for(var i = 0; i < roster.length; i++){ if(roster[i].id === id){ me = roster[i]; break; } }
    $('#playerName').textContent = me ? me.name : '선생님';
    $('#playerBody').innerHTML = playerDetailHTML(id, st, roster, filterMatches(loadMatches()));
    applyBarWidths($('#playerBody'));
    $('#playerOverlay').hidden = false;
  }
  function closePlayer(){ $('#playerOverlay').hidden = true; }

  function addPlayer(){
    var input = $('#newName');
    var name = (input.value || '').trim();
    if(!name){ input.focus(); toast('성함을 입력해 주세요.'); return; }
    var roster = loadRoster();
    for(var i = 0; i < roster.length; i++){
      if(roster[i].name === name){ toast('이미 명단에 있는 이름이에요.'); return; }
    }
    var maxOrder = 0;
    roster.forEach(function(p){ if((p.order || 0) > maxOrder) maxOrder = p.order || 0; });
    savePlayer({ id: 'u' + Date.now().toString(36), name: name, order: maxOrder + 1, ts: Date.now() });
    input.value = '';
    render();
    if(!$('#planOverlay').hidden) renderPlanSheet();
    toast(name + ' 선생님을 추가했어요.');
  }

  function renamePlayer(id){
    var roster = loadRoster();
    var me = null;
    for(var i = 0; i < roster.length; i++){ if(roster[i].id === id){ me = roster[i]; break; } }
    if(!me) return;
    openDialog({
      title: '이름 바꾸기',
      msg: '명단과 지난 기록에 함께 반영됩니다.',
      input: me.name,
      ok: '저장',
      onOk: function(value){
        var v = String(value || '').trim();
        if(!v) return;
        me.name = v;
        savePlayer(me);
        render();
        if(!$('#planOverlay').hidden) renderPlanSheet();
      }
    });
  }

  function deletePlayer(id){
    var roster = loadRoster();
    var me = null;
    for(var i = 0; i < roster.length; i++){ if(roster[i].id === id){ me = roster[i]; break; } }
    if(!me) return;
    var used = loadMatches().filter(function(m){
      return (m.a || []).indexOf(id) >= 0 || (m.b || []).indexOf(id) >= 0;
    }).length;
    if(used){
      openDialog({
        title: '삭제할 수 없어요',
        msg: me.name + ' 선생님은 ' + used + '경기 기록이 있어요. 기록이 남아 있는 동안에는 명단에서 지울 수 없습니다.',
        ok: '확인',
        info: true
      });
      return;
    }
    openDialog({
      title: me.name + ' 선생님을 지울까요?',
      msg: '명단에서만 사라지고 저장된 경기 기록은 없습니다.',
      ok: '삭제',
      onOk: function(){
        removePlayerRecord(id);
        render();
        if(!$('#planOverlay').hidden) renderPlanSheet();
        toast('명단에서 지웠어요.');
      }
    });
  }

  /* =====================================================
     이벤트
     ===================================================== */
  document.addEventListener('click', function(ev){
    var el = ev.target.closest ? ev.target.closest('[data-act]') : null;
    if(!el) return;
    var act = el.getAttribute('data-act');

    switch(act){
      case 'tab': setTab(el.getAttribute('data-tab')); break;
      case 'date-prev': setDate(shiftDate(S.date, -1)); break;
      case 'date-next': setDate(shiftDate(S.date, 1)); break;
      case 'date-today': setDate(todayISO()); break;
      case 'open-date': {
        var input = $('#dateInput');
        if(input){
          try { if(input.showPicker){ input.showPicker(); } else { input.focus(); input.click(); } }
          catch(err){ input.focus(); }
        }
        break;
      }
      case 'set-date': setDate(el.getAttribute('data-date')); break;
      case 'mode': setMode(el.getAttribute('data-mode')); break;
      case 'pick': pickPlayer(el.getAttribute('data-id')); break;
      case 'slot': {
        var team = el.getAttribute('data-team');
        var idx = Number(el.getAttribute('data-i'));
        var arr = team === 'a' ? S.entry.a : S.entry.b;
        if(arr[idx]){ arr[idx] = null; S.focus = null; render(); }
        else { S.focus = team + idx; render(); }
        break;
      }
      case 'score-minus': bumpScore(el.getAttribute('data-team'), -1); break;
      case 'score-plus': bumpScore(el.getAttribute('data-team'), 1); break;
      case 'save-match': saveEntry(); break;
      case 'cancel-edit': cancelEdit(); break;
      case 'edit-match': editMatch(el.getAttribute('data-id')); break;
      case 'del-match': deleteMatch(el.getAttribute('data-id')); break;
      case 'open-plan': openPlan(); break;
      case 'close-plan': closePlan(); break;
      case 'plan-toggle': {
        var pid = el.getAttribute('data-id');
        var list = S.planDraft.players;
        var at = list.indexOf(pid);
        if(at >= 0) list.splice(at, 1); else list.push(pid);
        renderPlanSheet();
        break;
      }
      case 'plan-all': S.planDraft.players = loadRoster().map(function(p){ return p.id; }); renderPlanSheet(); break;
      case 'plan-none': S.planDraft.players = []; renderPlanSheet(); break;
      case 'plan-mode': S.planDraft.mode = el.getAttribute('data-mode'); S.planDraft.perGame = null; renderPlanSheet(); break;
      case 'plan-pergame': S.planDraft.perGame = Number(el.getAttribute('data-g')); renderPlanSheet(); break;
      case 'plan-generate': generatePlan(); break;
      case 'plan-save': savePlanMatch(Number(el.getAttribute('data-i')), false); break;
      case 'plan-save-all': saveAllPlan(); break;
      case 'clear-plan': clearPlanDialog(); break;
      case 'period':
        if(el.getAttribute('data-type') === 'all'){ S.period = { type: 'all', month: null }; }
        else { S.period = { type: 'month', month: todayISO().slice(0, 7) }; }
        renderStats();
        break;
      case 'stat-view': S.statView = el.getAttribute('data-view'); renderStats(); break;
      case 'chem': S.chem = el.getAttribute('data-id'); renderStats(); break;
      case 'open-player': openPlayer(el.getAttribute('data-id')); break;
      case 'close-player': closePlayer(); break;
      case 'goto-date':
        S.date = el.getAttribute('data-date');
        S.entry.editId = null;
        setTab('record');
        break;
      case 'add-player': addPlayer(); break;
      case 'goto-add':
        closePlan();
        setTab('roster');
        setTimeout(function(){ var inp = $('#newName'); if(inp) inp.focus(); }, 260);
        break;
      case 'rename-player': renamePlayer(el.getAttribute('data-id')); break;
      case 'delete-player': deletePlayer(el.getAttribute('data-id')); break;
      case 'dlg-cancel': closeDialog(); break;
      case 'dlg-ok': {
        var state = dlgState;
        if(!state) break;
        var value = $('#dlgInput').hidden ? null : $('#dlgInput').value;
        closeDialog();
        if(state.onOk) state.onOk(value);
        break;
      }
    }
  });

  document.addEventListener('input', function(ev){
    var t = ev.target;
    if(!t || !t.getAttribute) return;

    if(t.classList && t.classList.contains('sc-val')){
      var team = t.getAttribute('data-team');
      var clean = String(t.value).replace(/[^0-9]/g, '').slice(0, 2);
      if(t.value !== clean) t.value = clean;
      if(team === 'a') S.entry.sa = clean; else S.entry.sb = clean;
      syncSaveButton();
      return;
    }

    if(t.getAttribute('data-plan-score')){
      var side = t.getAttribute('data-plan-score');
      var idx = Number(t.getAttribute('data-i'));
      planSetScore(idx, side, t.value);
    }
  });

  document.addEventListener('change', function(ev){
    var t = ev.target;
    if(!t || !t.getAttribute) return;
    if(t.id === 'dateInput' && t.value){
      setDate(t.value);
    }
    if(t.id === 'monthSelect'){
      S.period = t.value ? { type: 'month', month: t.value } : { type: 'all', month: null };
      renderStats();
    }
  });

  document.addEventListener('keydown', function(ev){
    if(ev.key === 'Enter'){
      var t = ev.target;
      if(t && t.id === 'newName'){ ev.preventDefault(); addPlayer(); }
      if(t && t.id === 'dlgInput'){ ev.preventDefault(); $('#dlgOk').click(); }
    }
    if(ev.key === 'Escape'){
      if(!$('#dlgOverlay').hidden){ closeDialog(); return; }
      if(!$('#playerOverlay').hidden){ closePlayer(); return; }
      if(!$('#planOverlay').hidden){ closePlan(); }
    }
  });

  document.querySelectorAll('.overlay').forEach(function(ov){
    ov.addEventListener('click', function(ev){
      if(ev.target !== ov) return;
      if(ov.id === 'planOverlay') closePlan();
      if(ov.id === 'playerOverlay') closePlayer();
      if(ov.id === 'dlgOverlay') closeDialog();
    });
  });

  function applyWide(){
    var wide = window.innerWidth >= 760;
    if(wide) document.documentElement.setAttribute('data-wide', '');
    else document.documentElement.removeAttribute('data-wide');
  }
  window.addEventListener('resize', applyWide);
  window.addEventListener('orientationchange', applyWide);

  /* =====================================================
     공유 동기화 — 다른 선생님이 넣은 기록을 10초마다 읽어 온다
     ===================================================== */
  function snapshot(){
    return JSON.stringify([DB.players, DB.matches, DB.plans]);
  }

  function uiBusy(){
    if(document.hidden) return true;
    var a = document.activeElement;
    if(a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')) return true;
    var ids = ['dlgOverlay', 'planOverlay', 'playerOverlay'];
    for(var i = 0; i < ids.length; i++){
      var el = document.getElementById(ids[i]);
      if(el && !el.hidden) return true;
    }
    return false;
  }

  function refreshData(force){
    if(!DATA_READY) return Promise.resolve();
    if(PENDING_WRITES > 0 && !force) return Promise.resolve();
    if(!force && uiBusy()) return Promise.resolve();
    return data.loadAll().then(function(payload){
      var before = snapshot();
      applyBootstrap(payload);
      if(snapshot() !== before){
        render();
        if(!$('#planOverlay').hidden) renderPlanSheet();
      }
    }).catch(function(){});
  }

  var refreshTimer = null;
  function scheduleAutoRefresh(){
    if(refreshTimer) clearInterval(refreshTimer);
    refreshTimer = setInterval(function(){ refreshData(false); }, 10000);
    document.addEventListener('visibilitychange', function(){
      if(!document.hidden) refreshData(false);
    });
    window.addEventListener('online', function(){ refreshData(true); });
  }

  /* =====================================================
     시작 — Supabase 에서 처음 기록을 읽어 오는 동안 대기 화면을 보여 준다
     ===================================================== */
  var bootTimer = null, bootAttempt = 0, bootStart = 0, bootFinished = false;

  function bootTick(){
    var sec = Math.floor((Date.now() - bootStart) / 1000);
    var el = $('#bootElapsed');
    if(el) el.textContent = sec >= 2 ? sec + '초 경과' : '';
    var bar = $('#bootBar');
    if(bar) bar.style.width = Math.min(92, 4 + (sec / 4) * 88).toFixed(1) + '%';
  }
  function bootSay(msg){
    var el = $('#bootMsg');
    if(el && msg) el.textContent = msg;
  }

  function bootFetch(){
    var timer = null;
    var timeout = new Promise(function(_, reject){
      timer = setTimeout(function(){ reject(new Error('timeout')); }, 20000);
    });
    return Promise.race([data.loadAll(), timeout]).then(function(payload){
      if(timer) clearTimeout(timer);
      return payload;
    }, function(err){
      if(timer) clearTimeout(timer);
      throw err;
    });
  }

  function finishBoot(){
    bootFinished = true;
    if(bootTimer) clearInterval(bootTimer);
    render();
    scheduleAutoRefresh();
    var el = $('#boot');
    if(el){
      el.classList.add('done');
      setTimeout(function(){ if(el.parentNode) el.parentNode.removeChild(el); }, 420);
    }
  }

  function bootFail(){
    if(bootTimer) clearInterval(bootTimer);
    bootSay('기록을 불러오지 못했어요.');
    var btn = $('#bootRetry');
    if(btn) btn.hidden = false;
    var el = $('#bootElapsed');
    if(el) el.textContent = '잠시 뒤 다시 시도해 주세요.';
  }

  function bootTry(){
    if(bootFinished) return;
    bootAttempt++;
    var btn = $('#bootRetry');
    if(btn) btn.hidden = bootAttempt < 2;
    bootSay(bootAttempt === 1 ? '화면을 준비하는 중입니다…' : '다시 연결하는 중입니다… (' + bootAttempt + '번째 시도)');
    bootFetch().then(function(payload){
      if(bootFinished) return;
      applyBootstrap(payload);
      DATA_READY = true;
      finishBoot();
    }).catch(function(){
      if(bootFinished) return;
      if(bootAttempt >= 5){ bootFail(); return; }
      bootSay('응답을 기다리고 있어요… (' + bootAttempt + '번째 시도)');
      setTimeout(bootTry, 2000);
    });
  }

  function boot(){
    bootStart = Date.now();
    if(bootTimer) clearInterval(bootTimer);
    bootTimer = setInterval(bootTick, 400);
    bootTick();
    var btn = $('#bootRetry');
    if(btn){
      btn.addEventListener('click', function(){
        if(bootFinished) return;
        bootAttempt = 0;
        btn.hidden = true;
        bootStart = Date.now();
        if(!bootTimer) bootTimer = setInterval(bootTick, 400);
        bootTry();
      });
    }
    bootTry();
  }

  restoreUI();
  applyWide();
  boot();
})();
