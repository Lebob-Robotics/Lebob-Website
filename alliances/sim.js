// Monte Carlo of the rest of qualification, alliance selection and the 8-alliance double-elimination playoff.
// Runs in a Web Worker. Team strength = scouted balls scored per match (shrunk towards the field mean).
"use strict";
const BRACKET8 = [["M1",1,8],["M2",4,5],["M3",2,7],["M4",3,6],["M5",["L","M1"],["L","M2"]],["M6",["L","M3"],["L","M4"]],
  ["M7",["W","M1"],["W","M2"]],["M8",["W","M3"],["W","M4"]],["M9",["L","M7"],["W","M6"]],["M10",["L","M8"],["W","M5"]],
  ["M11",["W","M7"],["W","M8"]],["M12",["W","M10"],["W","M9"]],["M13",["L","M11"],["W","M12"]],["F",["W","M11"],["W","M13"]]];
const BRACKET4 = [["M1",1,4],["M2",2,3],["M3",["L","M1"],["L","M2"]],["M4",["W","M1"],["W","M2"]],["M5",["L","M4"],["W","M3"]],["F",["W","M4"],["W","M5"]]];
const BRACKET2 = [["F",1,2]];
const R1_8 = {1:8,8:1,2:7,7:2,3:6,6:3,4:5,5:4};

function rng(seed){ let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function gauss(r){ let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const erf = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
const allianceCount = n => n <= 10 ? 2 : n <= 20 ? 4 : n <= 40 ? 6 : 8;

function simulate(inp){
  const { M, us, k, kTips, sd, rankings, remaining, params } = inp;
  const { cong, dfn, noisy, N, seed } = params;
  const teams = Object.keys(M).map(Number);
  const r = rng(seed || 1);
  const nAll = allianceCount(teams.length);
  const br = nAll === 2 ? BRACKET2 : nAll === 4 ? BRACKET4 : BRACKET8;
  const facing = (al, opp) => opp.includes(us) && !al.includes(us);
  const ballsAdj = (t, b, al, opp, playoff) => { if (facing(al, opp)) b = Math.max(0, b - cong); if (playoff) b -= dfn * M[t].dead * b; return b; };
  const meanScore = (al, opp) => al.reduce((s, t) => s + ballsAdj(t, M[t].balls, al, opp, true) * k + M[t].swarm, 0);
  const pairCache = new Map();
  const pBeats = (a, b) => {
    const key = a.join() + '|' + b.join();
    let p = pairCache.get(key);
    if (p === undefined) { const z = (meanScore(a, b) - meanScore(b, a)) / (k * sd * 2); p = 0.5 * (1 + erf(z / Math.SQRT2)); pairCache.set(key, p); }
    return p;
  };
  function seeding(){
    const rp = {}, pts = {}, n = {};
    for (const t of teams) { const q = rankings[t] || {}; n[t] = q.played || 0; rp[t] = (q.rs || 0) * n[t]; pts[t] = (q.avgPts || 0) * n[t]; }
    for (const m of remaining) {
      const sides = [[m.red, m.blue], [m.blue, m.red]].map(([al, opp]) => {
        let b = 0, w = 0;
        for (const t of al) { if (!M[t]) continue; b += ballsAdj(t, Math.max(0, M[t].balls + sd * gauss(r)), al, opp, false); w += M[t].swarm; }
        return { al, b, w, tot: b * k + w };
      });
      for (const [s, o] of [[sides[0], sides[1]], [sides[1], sides[0]]]) {
        const got = (s.tot > o.tot ? 3 : s.tot === o.tot ? 1 : 0) + (s.w >= 16) + (s.b * kTips >= 4) + (s.b * kTips >= 7);
        for (const t of s.al) if (t in rp) { rp[t] += got; pts[t] += s.tot; n[t] += 1; }
      }
    }
    return teams.slice().sort((a, b) => (rp[b] / Math.max(1, n[b]) - rp[a] / Math.max(1, n[a])) || (pts[b] / Math.max(1, n[b]) - pts[a] / Math.max(1, n[a])));
  }
  function select(order, forced){
    const pool = order.slice(), als = [];
    while (als.length < nAll && pool.length) {
      const cap = pool.shift();
      let pick;
      if (forced[cap] && pool.includes(forced[cap])) pick = forced[cap];
      else {
        const ch = pool.filter(t => t !== us || forced[cap] === us).sort((a, b) => M[b].balls - M[a].balls);
        const list = ch.length ? ch : pool.slice();
        if (!list.length) { als.push([cap]); break; }
        if (noisy) { const w = [0.6, 0.25, 0.15].slice(0, Math.min(3, list.length)); let x = r() * w.reduce((a, b) => a + b, 0), i = 0; while (x > w[i] && i < w.length - 1) { x -= w[i]; i++; } pick = list[i]; }
        else pick = list[0];
      }
      pool.splice(pool.indexOf(pick), 1);
      als.push([cap, pick].sort((a, b) => a - b));
    }
    return als;
  }
  function bracket(als, idx, log){
    const res = {};
    const src = x => typeof x === 'number' ? (x - 1 < als.length ? x - 1 : null) : (res[x[1]] ? res[x[1]][x[0] === 'W' ? 0 : 1] : null);
    for (const [mid, a, b] of br) {
      const A = src(a), B = src(b);
      if (A == null || B == null) { res[mid] = [A == null ? B : A, null]; continue; }
      let win;
      if (mid === 'F') { let wa = 0, wb = 0; while (wa < 2 && wb < 2) { if (r() < pBeats(als[A], als[B])) wa++; else wb++; } win = wa === 2 ? A : B; }
      else win = r() < pBeats(als[A], als[B]) ? A : B;
      res[mid] = [win, win === A ? B : A];
      if (A === idx || B === idx) log.push({ opp: A === idx ? B : A, won: win === idx, final: mid === 'F' });
    }
    return res.F;
  }
  const partners = {};
  for (const p of teams) if (p !== us) partners[p] = { possible: 0, win: 0, fin: 0, seeds: {}, opp: {}, r1: {}, finOpp: {} };
  const ourSeeds = {};
  for (let s = 0; s < N; s++) {
    const order = seeding();
    const pos = {}; order.forEach((t, i) => pos[t] = i + 1);
    ourSeeds[pos[us]] = (ourSeeds[pos[us]] || 0) + 1;
    for (const p in partners) {
      const pn = +p;
      const [cap, other] = pos[us] < pos[pn] ? [us, pn] : [pn, us];
      if (pos[cap] > nAll) continue;
      const als = select(order, { [cap]: other });
      const idx = als.findIndex(a => a.includes(us) && a.includes(pn));
      if (idx < 0) continue;
      const st = partners[p];
      st.possible++; st.seeds[idx + 1] = (st.seeds[idx + 1] || 0) + 1;
      if (nAll === 8) { const o = als[R1_8[idx + 1] - 1]; if (o) { const key = o.join('+'); st.r1[key] = (st.r1[key] || 0) + 1; } }
      const reps = 8;
      for (let b = 0; b < reps; b++) {
        const log = [];
        const F = bracket(als, idx, log);
        if (F[0] === idx) st.win += 1 / reps;
        if (F[0] === idx || F[1] === idx) {
          st.fin += 1 / reps;
          const fo = F[0] === idx ? F[1] : F[0];
          if (fo != null) { const key = als[fo].join('+'); st.finOpp[key] = (st.finOpp[key] || 0) + 1 / reps; }
        }
        for (const g of log) { const key = als[g.opp].join('+'); const o = st.opp[key] || (st.opp[key] = { met: 0, won: 0, p: pBeats(als[idx], als[g.opp]) }); o.met += 1 / reps; o.won += g.won / reps; }
      }
    }
  }
  return { N, nAll, ourSeeds, partners };
}

self.onmessage = e => { const t0 = performance.now(); const out = simulate(e.data); out.ms = Math.round(performance.now() - t0); self.postMessage(out); };
