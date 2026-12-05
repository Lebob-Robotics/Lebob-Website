// Lebob Alliances views. Data, model and simulation are in core.js.
"use strict";
let D = null, MODEL = null, SIM = null, SIM_RUNNING = false;
const P = { usBalls: 27, cong: 0, dfn: 0, noisy: true, N: 300, seed: 7 };
const app = $('#app');
const name = n => (MODEL.T[n] && MODEL.T[n].name) || String(n);
const tchip = n => `<a class="chip" href="#team/${n}"><b>${n}</b>${esc(name(n))}</a>`;
const pairChips = key => `<span class="pair">${key.split('+').map(Number).map(tchip).join('')}</span>`;
const zonesBar = z => `<span class="zones" title="dead-on ${pct(z.dead)}, angled ${pct(z.angled)}, wide ${pct(z.wide)}, mid-field ${pct(z.mid)}"><i class="zd" style="width:${100 * z.dead}%"></i><i class="za" style="width:${100 * z.angled}%"></i><i class="zw" style="width:${100 * z.wide}%"></i><i class="zm" style="width:${100 * z.mid}%"></i></span>`;
const ZONE_LEGEND = `<div class="legend"><span style="--c:var(--bad)">Dead-on (easy to defend)</span><span style="--c:var(--warn)">Angled</span><span style="--c:var(--ok)">Wide</span><span style="--c:var(--muted)">Mid-field</span></div>`;
const bar = v => `<span class="bar" aria-hidden="true"><i style="width:${Math.min(100, 100 * v)}%"></i></span>`;
const topKey = obj => Object.entries(obj || {}).sort((a, b) => b[1] - a[1])[0];

function sortable(table){
  const ths = [...table.tHead.rows[0].cells];
  ths.forEach((th, i) => { if (!th.classList.contains('s')) return; th.tabIndex = 0; const go = () => {
    const asc = th.getAttribute('aria-sort') === 'descending';
    ths.forEach(x => x.removeAttribute('aria-sort'));
    th.setAttribute('aria-sort', asc ? 'ascending' : 'descending');
    const rows = [...table.tBodies[0].rows];
    rows.sort((a, b) => { const x = a.cells[i].dataset.v ?? a.cells[i].innerText, y = b.cells[i].dataset.v ?? b.cells[i].innerText; const nx = parseFloat(x), ny = parseFloat(y); const c = !isNaN(nx) && !isNaN(ny) ? nx - ny : x.localeCompare(y); return asc ? c : -c; });
    rows.forEach(r => table.tBodies[0].appendChild(r));
  }; th.onclick = go; th.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }; });
}
function rowLinks(root){ root.querySelectorAll('tr[data-href]').forEach(tr => { tr.classList.add('click'); tr.onclick = e => { if (!e.target.closest('a')) location.hash = tr.dataset.href; }; }); }

// ---------- simulation state ----------
let simTimer = null;
function resim(delay = 300){
  clearTimeout(simTimer);
  SIM_RUNNING = true; paintRunning();
  simTimer = setTimeout(() => runSim(D, MODEL, P, out => { SIM = out; SIM_RUNNING = false; route(); }), delay);
}
function paintRunning(){ const el = $('#simState'); if (el) el.innerHTML = SIM_RUNNING ? '<span class="running">Simulating…</span>' : ''; }
function partnerRows(){
  if (!SIM || SIM.error) return [];
  return Object.entries(SIM.partners).map(([p, s]) => ({ p: +p, ...s, pWin: s.possible ? s.win / s.possible : 0, pFin: s.possible ? s.fin / s.possible : 0, pAll: s.win / SIM.N, pPossible: s.possible / SIM.N }))
    .filter(r => r.possible >= SIM.N * 0.03).sort((a, b) => b.pWin - a.pWin || b.pAll - a.pAll);
}

// ---------- controls ----------
function controlsHtml(){
  const pr = MODEL.presets, sup = MODEL.T[D.us].suppression;
  return `<div class="card"><h3>Your assumptions</h3><div class="controls">
    <div class="ctl"><label for="cBalls">Our balls scored per match <output id="oBalls">${f1(P.usBalls)}</output></label>
      <input id="cBalls" type="range" min="5" max="50" step="0.5" value="${P.usBalls}">
      <div class="presets"><button class="btn" data-b="${pr.best}">Best healthy match (${f1(pr.best)})</button><button class="btn" data-b="${pr.healthyAvg}">Healthy average (${f1(pr.healthyAvg)})</button><button class="btn" data-b="${pr.scouted}">All scouted (${f1(pr.scouted)})</button></div>
      <div class="hint">Field average ${f1(MODEL.fieldMean)}. Each ball is worth about ${f1(MODEL.k)} points.</div></div>
    <div class="ctl"><label for="cCong">Our congestion: balls each opponent loses <output id="oCong">${f1(P.cong)}</output></label>
      <input id="cCong" type="range" min="0" max="10" step="0.1" value="${P.cong}">
      <div class="presets"><button class="btn" data-c="0">None</button>${sup ? `<button class="btn" data-c="${Math.max(0, -sup.mean)}">Scouted (${f1(Math.max(0, -sup.mean))}, ${sup.n} samples)</button>` : ''}</div>
      <div class="hint">How many fewer balls each robot facing us scores. Applied in quals and playoffs.</div></div>
    <div class="ctl"><label for="cDef">Playoff defence on dead-on shooters <output id="oDef">${pct(P.dfn)}</output></label>
      <input id="cDef" type="range" min="0" max="0.6" step="0.05" value="${P.dfn}">
      <div class="hint">Share of a robot's dead-on balls lost to defence in playoffs. Robots that shoot from angles lose less.</div></div>
    <div class="ctl"><label for="cPick">How other captains pick</label>
      <select id="cPick"><option value="1"${P.noisy ? ' selected' : ''}>Realistic: usually the best, sometimes 2nd or 3rd</option><option value="0"${!P.noisy ? ' selected' : ''}>Strict: always the best robot left</option></select>
      <label for="cN" style="margin-top:10px">Simulated events <output>${P.N}</output></label>
      <select id="cN"><option>150</option><option>300</option><option>600</option><option>1000</option></select></div>
  </div></div>`;
}
function wireControls(){
  const set = (id, key, out, fmt) => { const el = $(id); el.oninput = () => { P[key] = +el.value; $(out).textContent = fmt(P[key]); resim(); }; };
  set('#cBalls', 'usBalls', '#oBalls', f1); set('#cCong', 'cong', '#oCong', f1); set('#cDef', 'dfn', '#oDef', pct);
  app.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { P.usBalls = +(+b.dataset.b).toFixed(1); $('#cBalls').value = P.usBalls; $('#oBalls').textContent = f1(P.usBalls); resim(0); });
  app.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { P.cong = +(+b.dataset.c).toFixed(1); $('#cCong').value = P.cong; $('#oCong').textContent = f1(P.cong); resim(0); });
  $('#cPick').onchange = e => { P.noisy = e.target.value === '1'; resim(0); };
  $('#cN').value = String(P.N); $('#cN').onchange = e => { P.N = +e.target.value; resim(0); };
}

// ---------- Partners ----------
function viewPartners(){
  const rows = partnerRows();
  const seeds = SIM && !SIM.error ? SIM.ourSeeds : {};
  const top = (k) => Object.entries(seeds).reduce((a, [s, c]) => a + (+s <= k ? c : 0), 0) / ((SIM && SIM.N) || 1);
  const med = (() => { let acc = 0; for (const s of Object.keys(seeds).map(Number).sort((a, b) => a - b)) { acc += seeds[s]; if (acc >= (SIM.N / 2)) return s; } return null; })();
  const best = rows[0];
  app.innerHTML = `<h1>Who should we partner with?</h1>
  <p class="lead">Every number comes from our own scouting at ${esc(D.event.name)}: balls each robot scored, where it shot from, and how it parked. Change an assumption and the whole event (the rest of qualifying, alliance selection and the playoff bracket) is simulated again.</p>
  ${controlsHtml()}
  <div id="simState"></div>
  ${SIM && SIM.error ? `<p class="note warn">${esc(SIM.error)}</p>` : SIM ? `<div class="stats">
    <div class="stat hl"><div class="k">Best partner</div><div class="v">${best ? esc(name(best.p)) : '–'}</div><div class="s">${best ? `${pct(best.pWin)} to win the event if we pair up` : ''}</div></div>
    <div class="stat"><div class="k">Our projected seed</div><div class="v">${med ?? '–'}</div><div class="s">median of ${SIM.N} simulated events</div></div>
    <div class="stat"><div class="k">We captain (top ${SIM.nAll})</div><div class="v">${pct(top(SIM.nAll))}</div><div class="s">top 4: ${pct(top(4))}</div></div>
    <div class="stat"><div class="k">Our alliance with them</div><div class="v">${best ? f0(MODEL.T[best.p].pts + P.usBalls * MODEL.k + MODEL.T[D.us].swarm) : '–'}</div><div class="s">expected points per match</div></div>
  </div>
  <h2>Every partner, best first</h2>
  <p class="small muted">"Win if paired" is our chance to win the event when this alliance forms. "Can pair" is how often both of us are still free when one of us picks; it does not mean they will choose us. Tap a row for the matchups.</p>
  ${ZONE_LEGEND}
  <div class="tablewrap"><table id="pt"><thead><tr><th class="s">Partner</th><th class="s n">Win if paired</th><th class="s n">Reach final</th><th class="s n">Can pair</th><th class="s n hide-m">Their balls/match</th><th class="hide-m">Where they shoot</th><th class="s n hide-m">Alliance pts</th><th>Likeliest final opponent</th></tr></thead><tbody>
  ${rows.map((r, i) => { const t = MODEL.T[r.p]; const fo = topKey(r.finOpp); return `<tr data-href="#matchup/${r.p}" class="${i === 0 ? 'best' : ''}">
    <td data-v="${esc(t.name)}"><b class="num">${r.p}</b> ${esc(t.name)}${TAILORED_AUTOS[r.p] ? '<span class="badge y">our auto</span>' : ''}${t.n < 2 ? '<span class="badge w">' + t.n + ' scouted</span>' : ''}</td>
    <td class="n" data-v="${r.pWin}">${pct(r.pWin)}${bar(r.pWin)}</td><td class="n" data-v="${r.pFin}">${pct(r.pFin)}</td><td class="n" data-v="${r.pPossible}">${pct(r.pPossible)}</td>
    <td class="n hide-m" data-v="${t.ballsRaw ?? 0}">${f1(t.ballsRaw)}</td><td class="hide-m" data-v="${t.zone.dead}">${zonesBar(t.zone)}</td>
    <td class="n hide-m" data-v="${t.pts}">${f0(t.pts + P.usBalls * MODEL.k + MODEL.T[D.us].swarm)}</td><td>${fo ? pairChips(fo[0]) : '–'}</td></tr>`; }).join('')}
  </tbody></table></div><p class="small muted">Simulated in ${SIM.ms} ms.</p>` : ''}`;
  wireControls(); paintRunning();
  const t = $('#pt'); if (t) { sortable(t); rowLinks(t); }
}

// ---------- Matchups ----------
function viewMatchup(partner){
  const rows = partnerRows();
  partner = partner || (rows[0] && rows[0].p);
  const r = rows.find(x => x.p === +partner) || (SIM && SIM.partners[partner] ? { p: +partner, ...SIM.partners[partner] } : null);
  const us = MODEL.T[D.us], t = MODEL.T[partner];
  const opts = Object.values(MODEL.T).filter(x => x.team !== D.us).sort((a, b) => b.balls - a.balls);
  let body = '';
  if (t && r && r.possible) {
    const opp = Object.entries(r.opp).map(([k, o]) => ({ k, met: o.met / r.possible, won: o.met ? o.won / o.met : 0, p: o.p })).sort((a, b) => b.met - a.met);
    const conflict = us.starts.length && t.starts.some(s => us.starts.includes(s));
    const ourPts = P.usBalls * MODEL.k + us.swarm;
    body = `<div class="stats">
      <div class="stat hl"><div class="k">Win the event</div><div class="v">${pct(r.win / r.possible)}</div><div class="s">when this alliance forms</div></div>
      <div class="stat"><div class="k">Reach the final</div><div class="v">${pct(r.fin / r.possible)}</div></div>
      <div class="stat"><div class="k">Alliance points</div><div class="v">${f0(ourPts + t.pts)}</div><div class="s">us ${f0(ourPts)} + them ${f0(t.pts)}</div></div>
      <div class="stat"><div class="k">Usual alliance seed</div><div class="v">${(topKey(r.seeds) || ['–'])[0]}</div></div></div>
    <div class="grid2"><div class="card"><h3>How they play</h3>
      <ul class="plain"><li>${f1(t.ballsRaw)} balls a match (${f1(t.auto)} auto, ${f1(t.tele)} teleop) over ${t.n} scouted match${t.n === 1 ? '' : 'es'}, best ${f0(t.best)}.</li>
      <li>${f1(t.volleys)} teleop volleys, ${f1(t.perVolley)} balls each.</li>
      <li>Shoots dead-on ${pct(t.zone.dead)}, angled ${pct(t.zone.angled)}, wide ${pct(t.zone.wide)}. ${t.zone.dead > 0.6 ? 'Mostly straight in front of the Cell: easy for defence to sit on.' : 'Spreads its shots: harder to defend.'}</li>
      <li>Parks ${pct(t.park)} of matches. ${t.broke ? `Broke down in ${t.broke}.` : 'No breakdowns scouted.'}</li></ul>
      <a class="btn" href="#team/${t.team}">Heatmap and notes</a></div>
    <div class="card"><h3>Autos together</h3><ul class="plain">
      <li>${TAILORED_AUTOS[t.team] ? `We have an auto written for them: <b>${esc(TAILORED_AUTOS[t.team])}</b>.` : 'We have no auto written for them: run a solo auto and agree start sides.'}</li>
      <li>Their start squares: ${t.starts.length ? t.starts.map(esc).join(', ') : 'not scouted'}. Ours: ${us.starts.map(esc).join(', ') || 'not scouted'}.</li>
      <li>${conflict ? '<b>Start squares overlap</b>: agree who takes which side before the match.' : 'No shared start squares in what was scouted.'}</li>
      <li>Their auto: ${f1(t.auto)} balls a match. Ours: ${f1(us.auto)}.</li></ul></div></div>
    <h2>Who we would face</h2>
    <p class="small muted">Alliances we meet in the playoffs with this partner, most frequent first. "Per event" is how often we play them; "we win" is how often we beat them when we do.</p>
    <div class="tablewrap"><table id="ot"><thead><tr><th>Opponent alliance</th><th class="s n">Per event</th><th class="s n">We win</th><th class="s n hide-m">Their pts</th><th class="hide-m">Where they shoot</th></tr></thead><tbody>
    ${opp.slice(0, 12).map(o => { const ts = o.k.split('+').map(Number); const pts = ts.reduce((a, x) => a + MODEL.T[x].pts, 0);
      const z = { dead: avg(ts.map(x => MODEL.T[x].zone.dead)), angled: avg(ts.map(x => MODEL.T[x].zone.angled)), wide: avg(ts.map(x => MODEL.T[x].zone.wide)), mid: avg(ts.map(x => MODEL.T[x].zone.mid)) };
      return `<tr><td>${pairChips(o.k)}</td><td class="n" data-v="${o.met}">${f1(o.met)}</td><td class="n" data-v="${o.won}">${pct(o.won)}${bar(o.won)}</td><td class="n hide-m" data-v="${pts}">${f0(pts)}</td><td class="hide-m">${zonesBar(z)}</td></tr>`; }).join('')}
    </tbody></table></div>`;
  } else if (t) body = `<p class="note warn">In these simulations ${esc(t.name)} and Lebob never end up on one alliance: both are taken before either picks.</p>`;
  app.innerHTML = `<h1>Matchups</h1><p class="lead">Pick a partner to see what our alliance does and which alliances we would most likely play. Uses the assumptions on the Partners tab.</p>
    <div class="controls" style="margin-bottom:12px"><div class="ctl"><label for="mPick">Partner</label><select id="mPick">${opts.map(x => `<option value="${x.team}"${x.team === +partner ? ' selected' : ''}>${x.team} ${esc(x.name)} · ${f1(x.ballsRaw)} balls</option>`).join('')}</select></div></div>
    <div id="simState"></div>${SIM ? body : ''}`;
  $('#mPick').onchange = e => location.hash = `#matchup/${e.target.value}`;
  paintRunning();
  const ot = $('#ot'); if (ot) sortable(ot);
}

// ---------- Teams ----------
let teamSearch = '';
function viewTeams(){
  const ts = Object.values(MODEL.T).sort((a, b) => b.balls - a.balls);
  app.innerHTML = `<h1>Teams</h1><p class="lead">Everything our scouts recorded at ${esc(D.event.name)}, ${D.observations} reports. Tap a team for its heatmap.</p>
  <div class="controls" style="margin-bottom:10px"><input type="search" id="tq" placeholder="Search number or name" value="${esc(teamSearch)}" aria-label="Search teams"></div>${ZONE_LEGEND}
  <div class="tablewrap"><table id="tt"><thead><tr><th class="s">Team</th><th class="s n">Rank</th><th class="s n">Balls/match</th><th class="s n hide-m">Auto</th><th class="s n hide-m">Best</th><th class="s n hide-m">Balls/volley</th><th>Where they shoot</th><th class="s n hide-m">Park</th><th class="s n hide-m">Driver</th><th class="s n">Scouted</th></tr></thead><tbody>
  ${ts.map(t => `<tr data-href="#team/${t.team}" class="${t.team === D.us ? 'me' : ''}" data-q="${t.team} ${esc(t.name.toLowerCase())}">
    <td data-v="${esc(t.name)}"><b class="num">${t.team}</b> ${esc(t.name)}${t.broke ? '<span class="badge w">broke</span>' : ''}</td>
    <td class="n" data-v="${t.rank ?? 99}">${t.rank ?? '–'}</td><td class="n" data-v="${t.ballsRaw ?? -1}">${f1(t.ballsRaw)}</td>
    <td class="n hide-m" data-v="${t.auto ?? -1}">${f1(t.auto)}</td><td class="n hide-m" data-v="${t.best ?? -1}">${f0(t.best)}</td><td class="n hide-m" data-v="${t.perVolley ?? -1}">${f1(t.perVolley)}</td>
    <td data-v="${t.zone.dead}">${t.n ? zonesBar(t.zone) : '–'}</td><td class="n hide-m" data-v="${t.park ?? -1}">${pct(t.park)}</td><td class="n hide-m" data-v="${t.skill ?? -1}">${f1(t.skill)}</td><td class="n" data-v="${t.n}">${t.n}</td></tr>`).join('')}
  </tbody></table></div>`;
  const tt = $('#tt'); sortable(tt); rowLinks(tt);
  const filter = () => { const q = teamSearch.trim().toLowerCase(); tt.tBodies[0].querySelectorAll('tr').forEach(tr => tr.hidden = !!q && !tr.dataset.q.includes(q)); };
  $('#tq').oninput = e => { teamSearch = e.target.value; filter(); }; filter();
}

function heatmap(values, title){
  const C = 'ABCDEF', S = 48, pad = 18, max = Math.max(1, ...Object.values(values));
  let g = '';
  for (let r = 1; r <= 6; r++) for (let c = 0; c < 6; c++) {
    const sq = C[c] + r, v = values[sq] || 0, x = pad + c * S, y = pad + (r - 1) * S;
    g += `<rect x="${x}" y="${y}" width="${S - 2}" height="${S - 2}" rx="4" style="fill:rgba(var(--heat),${(0.08 + 0.85 * v / max).toFixed(2)})"><title>${sq}: ${f1(v)}</title></rect>`;
    if (v >= 0.5) g += `<text class="v" x="${x + S / 2 - 1}" y="${y + S / 2 + 3}" text-anchor="middle">${f1(v).replace(/\.0$/, '')}</text>`;
  }
  for (let c = 0; c < 6; c++) g += `<text x="${pad + c * S + S / 2 - 1}" y="${pad + 6 * S + 22}" text-anchor="middle">${C[c]}</text>`;
  for (let r = 1; r <= 6; r++) g += `<text x="6" y="${pad + (r - 1) * S + S / 2 + 3}" text-anchor="middle">${r}</text>`;
  const cx = pad + 3 * S - 1 - 30;
  g += `<rect x="${cx}" y="${pad - 12}" width="60" height="9" rx="2" fill="var(--fg-dark)"/><rect x="${cx}" y="${pad + 6 * S + 1}" width="60" height="9" rx="2" fill="var(--fg-dark)"/>`;
  return `<figure style="margin:0"><figcaption class="small muted" style="margin-bottom:4px">${esc(title)}</figcaption><svg class="heat" viewBox="0 0 ${pad * 2 + 6 * S} ${pad * 2 + 6 * S + 12}" role="img" aria-label="${esc(title)}">${g}</svg></figure>`;
}

function viewTeam(n){
  const t = MODEL.T[n];
  if (!t) { app.innerHTML = '<p>Unknown team.</p>'; return; }
  const notes = t.matches.flatMap(m => m.notes.map(x => ({ m: m.match, x })));
  app.innerHTML = `<p><a class="btn" href="#teams">← All teams</a></p>
  <h1>${t.team} ${esc(t.name)}</h1><p class="muted">${esc([t.city, t.state].filter(Boolean).join(', '))} · rank ${t.rank ?? '–'} · ${t.wins ?? 0}-${t.losses ?? 0}-${t.ties ?? 0}</p>
  <div class="stats"><div class="stat hl"><div class="k">Balls per match</div><div class="v">${f1(t.ballsRaw)}</div><div class="s">${t.n} scouted, best ${f0(t.best)}</div></div>
  <div class="stat"><div class="k">Shot points</div><div class="v">${f0(t.ballsRaw == null ? null : t.ballsRaw * MODEL.k)}</div><div class="s">per match</div></div>
  <div class="stat"><div class="k">Auto balls</div><div class="v">${f1(t.auto)}</div></div>
  <div class="stat"><div class="k">Teleop volleys</div><div class="v">${f1(t.volleys)}</div><div class="s">${f1(t.perVolley)} balls each</div></div></div>
  ${t.n ? `<h2>Where they shoot</h2>${zonesBar(t.zone)} ${ZONE_LEGEND}
  <div class="grid2"><div class="card">${heatmap(t.shots, 'Balls scored from each square, per match')}</div><div class="card">${heatmap(t.intakes, 'Intakes in each square, per match')}</div></div>
  <p class="small muted">Squares as our scouts tapped them, with blue robots mirrored onto red's side so every team reads the same way. Bars mark the two Cells. Dead-on is column C in rows 1 and 6.</p>` : '<p class="note warn">Not scouted yet.</p>'}
  <h2>Matches</h2><div class="tablewrap"><table><thead><tr><th>Match</th><th class="n">Auto</th><th class="n">Teleop</th><th class="n">Volleys</th><th>Start</th><th class="n">Park</th><th>Broke</th></tr></thead><tbody>
  ${t.matches.map(m => `<tr><td>Q${m.match} <span class="badge" style="border-color:var(--${m.alliance})">${m.alliance}</span></td><td class="n">${f1(m.auto)}</td><td class="n">${f1(m.tele)}</td><td class="n">${f1(m.volleys)}</td><td>${esc(m.start || '–')}</td><td class="n">${pct(m.teleopPark)}</td><td>${m.brokeDown ? 'yes' : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">None</td></tr>'}</tbody></table></div>
  ${notes.length ? `<h2>Scout notes</h2><ul class="plain notes">${notes.map(o => `<li><b class="num">Q${o.m}</b> ${esc(o.x)}</li>`).join('')}</ul>` : ''}
  ${t.pit.length ? `<h2>Pit</h2><ul class="plain">${t.pit.map(p => `<li>${esc([p.archetype, p.drivetrain].filter(Boolean).join(', '))}${p.notes ? ': ' + esc(p.notes) : ''}</li>`).join('')}</ul>` : ''}
  ${t.breaks.length ? `<h2>Breakages</h2><ul class="plain">${t.breaks.map(b => `<li>${esc(b.matchKey)}: ${esc(b.mechanism)} ${esc(b.failureType)}</li>`).join('')}</ul>` : ''}
  ${t.team !== D.us ? `<p><a class="btn primary" href="#matchup/${t.team}">See us with ${esc(t.name)}</a></p>` : ''}`;
}

// ---------- How it works ----------
function viewHow(){
  const c = D.calibration, us = MODEL.T[D.us];
  app.innerHTML = `<h1>How it works</h1>
  <ul class="plain">
  <li><b>Strength comes from scouting, not OPR.</b> Each robot's strength is the balls our scouts saw it score per match. Teams with few scouted matches are pulled slightly towards the field average (${f1(MODEL.fieldMean)}).</li>
  <li><b>Scouting matches the official scores.</b> Over ${c.alliances} alliances where both robots were scouted, scouted balls track FIRST's Hive points with a correlation of ${c.corr.toFixed(2)}. One ball is worth ${f1(c.pointsPerBall)} points; about ${f1(1 / c.tipsPerBall)} balls earn one tip.</li>
  <li><b>Match to match, a robot varies by about ${f1(D.spread.within)} balls.</b> The simulation draws each robot's balls from that spread.</li>
  <li><b>Lebob is set by you.</b> Our own number is the slider on Partners. Our scouted average (${f1(us.ballsRaw)}) includes the breakdown match.</li>
  <li><b>Congestion.</b> Robots facing us scored ${us.suppression ? f1(-us.suppression.mean) : '–'} fewer teleop balls than in their other matches (${us.suppression ? us.suppression.n : 0} samples, a small sample). The slider sets how much to believe it.</li>
  <li><b>Defence on dead-on shooters.</b> Optional. Takes a share of each robot's dead-on balls away in the playoffs, so robots that shoot from angles hold up better.</li>
  <li><b>The event.</b> Remaining qualification matches are played out (win, SWARM and POLLINATOR ranking points), teams are ranked, captains pick, then the ${'8'}-alliance double-elimination bracket with a best-of-3 final is played.</li>
  <li><b>Not modelled:</b> friendships between teams, robots breaking during playoffs, and pick declines.</li></ul>
  <p class="small muted">Data built ${esc(D.builtAt)} from Lebob Scout reports in Foundry and the FIRST Tech Challenge Events API.</p>`;
}

// ---------- routing ----------
function route(){
  if (!D) return;
  const [r, arg] = (location.hash.slice(1) || 'partners').split('/');
  document.querySelectorAll('#tabs a').forEach(a => a.setAttribute('aria-current', a.dataset.r === (r === 'team' ? 'teams' : r) ? 'page' : 'false'));
  const y = window.scrollY, same = route.last === location.hash;
  if (r === 'matchup') viewMatchup(arg ? +arg : null);
  else if (r === 'teams') viewTeams();
  else if (r === 'team') viewTeam(+arg);
  else if (r === 'how') viewHow();
  else viewPartners();
  if (same) window.scrollTo(0, y); else window.scrollTo(0, 0);
  route.last = location.hash;
}

function open(data){
  D = data; MODEL = buildModel(D);
  P.usBalls = +MODEL.presets.best.toFixed(1);
  const sup = MODEL.T[D.us].suppression; P.cong = sup ? +Math.max(0, -sup.mean).toFixed(1) : 0;
  $('#tabs').hidden = false; $('#outBtn').hidden = false;
  $('#hdrMeta').textContent = `${D.event.code} · data ${D.builtAt.slice(0, 16).replace('T', ' ')} UTC`;
  addEventListener('hashchange', route);
  route(); resim(0);
}
initTheme();
$('#outBtn').onclick = () => { sessionStorage.removeItem('lba:key'); location.hash = ''; location.reload(); };
tryStoredKey().then(d => d ? open(d) : initLogin(open));
