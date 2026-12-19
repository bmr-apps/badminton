// 별무리 배드민턴 — 순수 계산 로직 (저장소·화면과 무관).
// 예전 웹앱(frontend/index.html)의 __CORE_START__ ~ __CORE_END__ 블록을 그대로 옮겼다.
//   · 경기 방식(단식·복식·3:3)별 인원과 자동 대진표 생성
//   · 개인 전적·승률·파트너 궁합 계산

export const PER = { singles: 2, doubles: 4, triples: 6 };
function teamSize(mode){ return mode === 'triples' ? 3 : (mode === 'doubles' ? 2 : 1); }
function modeLabel(mode){ return mode === 'triples' ? '3:3' : (mode === 'doubles' ? '복식' : '단식'); }

function makeRng(seed){
  var s = (seed >>> 0) || 1;
  return function(){
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function shuffleInPlace(arr, rnd){
  for(var i = arr.length - 1; i > 0; i--){
    var j = Math.floor(rnd() * (i + 1));
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
}

function perGameOptions(mode, n){
  var per = PER[mode];
  var out = [];
  if(!(n >= per)) return out;
  for(var g = 2; g <= 6; g++){
    var total = g * n;
    if(total % per !== 0) continue;
    var m = total / per;
    if(m >= 2 && m <= 18) out.push(g);
  }
  if(!out.length){
    for(var k = 2; k <= 12; k++){
      if((k * n) % per === 0){ out.push(k); break; }
    }
  }
  return out;
}

function defaultPerGame(mode, n){
  var opts = perGameOptions(mode, n);
  if(!opts.length) return 2;
  var want = (mode === 'doubles' || mode === 'triples') ? 3 : 2;
  if(opts.indexOf(want) >= 0) return want;
  var mid = opts[Math.floor(opts.length / 2)];
  return mid;
}

function splitTriples(picked, partner, opponent, rnd){
  var p0 = picked[0];
  var best = null, bestCost = Infinity;
  for(var i = 1; i < 6; i++){
    for(var j = i + 1; j < 6; j++){
      var t1 = [p0, picked[i], picked[j]];
      var t2 = [];
      for(var k = 1; k < 6; k++){
        if(k !== i && k !== j) t2.push(picked[k]);
      }
      var partnerCost = 0;
      for(var a = 0; a < 3; a++){
        for(var b = a + 1; b < 3; b++){
          partnerCost += partner[t1[a]][t1[b]] * 100 + partner[t2[a]][t2[b]] * 100;
        }
      }
      var oppCost = 0;
      for(var u = 0; u < 3; u++){
        for(var v = 0; v < 3; v++){
          oppCost += opponent[t1[u]][t2[v]];
        }
      }
      var cost = partnerCost + oppCost * 5 + rnd() * 0.5;
      if(cost < bestCost){ bestCost = cost; best = [t1, t2]; }
    }
  }
  return best;
}

function splitDoubles(picked, partner, opponent, rnd){
  var p0 = picked[0], p1 = picked[1], p2 = picked[2], p3 = picked[3];
  var parts = [
    [[p0, p1], [p2, p3]],
    [[p0, p2], [p1, p3]],
    [[p0, p3], [p1, p2]]
  ];
  var best = parts[0], bestCost = Infinity;
  for(var i = 0; i < parts.length; i++){
    var t1 = parts[i][0], t2 = parts[i][1];
    var partnerCost = partner[t1[0]][t1[1]] * 100 + partner[t2[0]][t2[1]] * 100;
    var oppCost = opponent[t1[0]][t2[0]] + opponent[t1[0]][t2[1]] +
                  opponent[t1[1]][t2[0]] + opponent[t1[1]][t2[1]];
    var cost = partnerCost + oppCost * 5 + rnd() * 0.5;
    if(cost < bestCost){ bestCost = cost; best = [t1, t2]; }
  }
  return [[best[0][0], best[0][1]], [best[1][0], best[1][1]]];
}

function reduceRepeatedPartners(schedule, n){
  var counts = [];
  for(var i = 0; i < n; i++){ counts.push(new Array(n).fill(0)); }
  schedule.forEach(function(match){
    [match.t1, match.t2].forEach(function(team){
      counts[team[0]][team[1]] += 1;
      counts[team[1]][team[0]] += 1;
    });
  });

  function cost(c){ return c * (c - 1); }

  for(var pass = 0; pass < 24; pass++){
    var changed = false;
    for(var i2 = 0; i2 < schedule.length; i2++){
      for(var j2 = i2 + 1; j2 < schedule.length; j2++){
        var mi = schedule[i2], mj = schedule[j2];
        var playersI = mi.t1.concat(mi.t2);
        var playersJ = mj.t1.concat(mj.t2);
        for(var ki = 0; ki < 2; ki++){
          var teamI = ki === 0 ? mi.t1 : mi.t2;
          for(var pi = 0; pi < 2; pi++){
            var p = teamI[pi], r = teamI[1 - pi];
            for(var kj = 0; kj < 2; kj++){
              var teamJ = kj === 0 ? mj.t1 : mj.t2;
              for(var pj = 0; pj < 2; pj++){
                var q = teamJ[pj], s = teamJ[1 - pj];
                if(p === q || playersJ.indexOf(p) >= 0 || playersI.indexOf(q) >= 0) continue;
                if(p === s || q === r) continue;
                var pr = counts[p][r], qs = counts[q][s], ps = counts[p][s], qr = counts[q][r];
                var oldCost = cost(pr) + cost(qs) + cost(ps) + cost(qr);
                var newCost = cost(pr - 1) + cost(qs - 1) + cost(ps + 1) + cost(qr + 1);
                if(newCost >= oldCost) continue;
                teamI[pi] = q; teamJ[pj] = p;
                counts[p][r] -= 1; counts[r][p] -= 1;
                counts[q][s] -= 1; counts[s][q] -= 1;
                counts[p][s] += 1; counts[s][p] += 1;
                counts[q][r] += 1; counts[r][q] += 1;
                playersI = mi.t1.concat(mi.t2);
                playersJ = mj.t1.concat(mj.t2);
                changed = true;
              }
            }
          }
        }
      }
    }
    if(!changed) break;
  }
}

function generateSchedule(mode, n, m, seedOffset){
  var per = PER[mode];
  if(n < per) throw new Error('참석 인원이 부족합니다');
  if(m < 1) throw new Error('경기 수가 올바르지 않습니다');
  var offset = seedOffset || 0;

  var totalSlots = m * per;
  var base = Math.floor(totalSlots / n);
  var extra = totalSlots % n;
  var target = [];
  for(var i = 0; i < n; i++){ target.push(base + (i < extra ? 1 : 0)); }

  var best = null, bestCost = Infinity;
  var trials = 140;

  for(var t = 0; t < trials; t++){
    var rnd = makeRng((t + 1 + offset * 97) * 2654435761);
    var played = new Array(n).fill(0);
    var lastPlayed = new Array(n).fill(-10);
    var partner = [], opponent = [];
    for(var a = 0; a < n; a++){
      partner.push(new Array(n).fill(0));
      opponent.push(new Array(n).fill(0));
    }
    var sched = [];

    for(var r = 0; r < m; r++){
      var cands = [];
      for(var c = 0; c < n; c++){ cands.push(c); }
      shuffleInPlace(cands, rnd);
      cands.sort(function(x, y){
        var needX = target[x] - played[x], needY = target[y] - played[y];
        if(needY !== needX) return needY - needX;
        return (r - lastPlayed[y]) - (r - lastPlayed[x]);
      });
      var picked = cands.slice(0, per);
      var t1, t2;
      if(mode === 'singles'){
        t1 = [picked[0]];
        t2 = [picked[1]];
      } else if(mode === 'triples'){
        var split3 = splitTriples(picked, partner, opponent, rnd);
        t1 = split3[0].slice().sort(function(x, y){ return x - y; });
        t2 = split3[1].slice().sort(function(x, y){ return x - y; });
      } else {
        var split = splitDoubles(picked, partner, opponent, rnd);
        t1 = split[0].slice().sort(function(x, y){ return x - y; });
        t2 = split[1].slice().sort(function(x, y){ return x - y; });
      }
      picked.forEach(function(p){ played[p] += 1; lastPlayed[p] = r; });
      if(mode === 'doubles' || mode === 'triples'){
        [t1, t2].forEach(function(team){
          for(var ti = 0; ti < team.length; ti++){
            for(var tj = ti + 1; tj < team.length; tj++){
              partner[team[ti]][team[tj]] += 1;
              partner[team[tj]][team[ti]] += 1;
            }
          }
        });
      }
      for(var oi = 0; oi < t1.length; oi++){
        for(var oj = 0; oj < t2.length; oj++){
          opponent[t1[oi]][t2[oj]] += 1;
          opponent[t2[oj]][t1[oi]] += 1;
        }
      }
      sched.push({ t1: t1, t2: t2 });
    }

    var maxPartner = 0, partnerSpread = 0;
    if(mode === 'doubles' || mode === 'triples'){
      var pvals = [];
      for(var pi2 = 0; pi2 < n; pi2++){
        for(var pj2 = pi2 + 1; pj2 < n; pj2++){ pvals.push(partner[pi2][pj2]); }
      }
      maxPartner = Math.max.apply(null, pvals);
      partnerSpread = maxPartner - Math.min.apply(null, pvals);
    }
    var ovals = [];
    for(var oi2 = 0; oi2 < n; oi2++){
      for(var oj2 = oi2 + 1; oj2 < n; oj2++){ ovals.push(opponent[oi2][oj2]); }
    }
    var oppSpread = Math.max.apply(null, ovals) - Math.min.apply(null, ovals);
    var gameDiff = Math.max.apply(null, played) - Math.min.apply(null, played);
    var cost = gameDiff * 10000 + partnerSpread * 200 + maxPartner * 20 + oppSpread * 5;

    if(cost < bestCost){
      bestCost = cost;
      best = sched;
      if(gameDiff === 0 && partnerSpread <= 1 && oppSpread <= 1) break;
    }
  }

  if(mode === 'doubles') reduceRepeatedPartners(best, n);
  return best;
}

function isValidScore(a, b){
  if(a === null || a === undefined || b === null || b === undefined) return false;
  var sa = String(a).trim(), sb = String(b).trim();
  if(!/^\d{1,2}$/.test(sa) || !/^\d{1,2}$/.test(sb)) return false;
  return Number(sa) !== Number(sb);
}

function computeStats(matches, roster){
  var byId = {};
  roster.forEach(function(p){
    byId[p.id] = { id: p.id, name: p.name, played: 0, wins: 0, losses: 0, pf: 0, pa: 0 };
  });
  var pairs = {};
  var valid = [];

  matches.forEach(function(m){
    if(!isValidScore(m.sa, m.sb)) return;
    valid.push(m);
    var sa = Number(m.sa), sb = Number(m.sb);
    var aWin = sa > sb;

    function apply(ids, mine, theirs, won){
      (ids || []).forEach(function(id){
        var s = byId[id];
        if(!s){ s = byId[id] = { id: id, name: '(알 수 없음)', played: 0, wins: 0, losses: 0, pf: 0, pa: 0 }; }
        s.played += 1; s.pf += mine; s.pa += theirs;
        if(won) s.wins += 1; else s.losses += 1;
      });
    }
    apply(m.a, sa, sb, aWin);
    apply(m.b, sb, sa, !aWin);

    if((m.mode === 'doubles' || m.mode === 'triples') && (m.a || []).length >= 2 && (m.b || []).length >= 2){
      var addTeamPairs = function(ids, won){
        for(var pi = 0; pi < ids.length; pi++){
          for(var pj = pi + 1; pj < ids.length; pj++){
            var sorted = [ids[pi], ids[pj]].sort();
            var key = sorted.join('|');
            var rec = pairs[key];
            if(!rec){ rec = pairs[key] = { a: sorted[0], b: sorted[1], games: 0, wins: 0, losses: 0 }; }
            rec.games += 1;
            if(won) rec.wins += 1; else rec.losses += 1;
          }
        }
      };
      addTeamPairs(m.a, aWin);
      addTeamPairs(m.b, !aWin);
    }
  });

  var rows = Object.keys(byId).map(function(k){ return byId[k]; });
  rows.forEach(function(r){
    r.rate = r.played ? r.wins / r.played : 0;
    r.avg = r.played ? r.pf / r.played : 0;
    r.diff = r.pf - r.pa;
  });
  rows.sort(function(x, y){
    if(y.wins !== x.wins) return y.wins - x.wins;
    if(y.rate !== x.rate) return y.rate - x.rate;
    if(y.diff !== x.diff) return y.diff - x.diff;
    if(y.played !== x.played) return y.played - x.played;
    return String(x.name).localeCompare(String(y.name), 'ko');
  });

  var active = rows.filter(function(r){ return r.played > 0; });
  return { rows: rows, active: active, pairs: pairs, valid: valid };
}

function partnerRowsOf(playerId, stats, roster){
  var out = [];
  Object.keys(stats.pairs).forEach(function(key){
    var rec = stats.pairs[key];
    if(rec.a !== playerId && rec.b !== playerId) return;
    var otherId = rec.a === playerId ? rec.b : rec.a;
    var other = null;
    for(var i = 0; i < roster.length; i++){ if(roster[i].id === otherId){ other = roster[i]; break; } }
    if(!other) return;
    out.push({ id: otherId, name: other.name, games: rec.games, wins: rec.wins, losses: rec.losses });
  });
  out.sort(function(x, y){
    if(y.games !== x.games) return y.games - x.games;
    return (y.wins / y.games) - (x.wins / x.games);
  });
  return out;
}

function matchesOfPlayer(playerId, matches){
  return matches.filter(function(m){
    return (m.a || []).indexOf(playerId) >= 0 || (m.b || []).indexOf(playerId) >= 0;
  }).sort(function(x, y){
    if(x.date !== y.date) return x.date < y.date ? 1 : -1;
    return (y.ts || 0) - (x.ts || 0);
  });
}

function dayOptionsFromMatches(matches){
  var seen = {};
  matches.forEach(function(m){ seen[m.date.slice(0, 7)] = true; });
  return Object.keys(seen).sort().reverse();
}

export {
  teamSize, modeLabel, makeRng, shuffleInPlace, perGameOptions, defaultPerGame, splitTriples, splitDoubles, reduceRepeatedPartners, generateSchedule, isValidScore, computeStats, partnerRowsOf, matchesOfPlayer, dayOptionsFromMatches,
};
