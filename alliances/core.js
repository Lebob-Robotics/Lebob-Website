// Lebob Alliances: login, data model and simulation runner. Views are in app.js.
"use strict";
const $ = s => document.querySelector(s);
const esc = v => v == null ? '' : String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f0 = v => v == null || Number.isNaN(v) ? '–' : String(Math.round(v));
const f1 = v => v == null || Number.isNaN(v) ? '–' : (Math.round(v * 10) / 10).toFixed(1);
const pct = v => v == null || Number.isNaN(v) ? '–' : `${Math.round(100 * v)}%`;
const avg = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const KEY_STORE = 'lba:key';

// ---------- login: the data file is AES-GCM encrypted with a key derived from the password ----------
const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64e = b => btoa(String.fromCharCode(...new Uint8Array(b)));
let ENC = null;
async function encFile(){ if (!ENC) { const r = await fetch('data.enc.json', { cache: 'no-store' }); if (!r.ok) throw new Error(`data file: HTTP ${r.status}`); ENC = await r.json(); } return ENC; }
async function deriveKey(password, enc){
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b64d(enc.salt), iterations: enc.iterations }, base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
}
async function openWith(key, enc){
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(enc.iv) }, key, b64d(enc.data));
  return JSON.parse(new TextDecoder().decode(plain));
}
async function tryStoredKey(){
  const s = sessionStorage.getItem(KEY_STORE);
  if (!s) return null;
  try {
    const { salt, raw } = JSON.parse(s);
    const enc = await encFile();
    if (salt !== enc.salt) { sessionStorage.removeItem(KEY_STORE); return null; }  // data re-encrypted since
    const key = await crypto.subtle.importKey('raw', b64d(raw), 'AES-GCM', false, ['decrypt']);
    return await openWith(key, enc);
  } catch { sessionStorage.removeItem(KEY_STORE); return null; }
}
function initLogin(onOpen){
  const form = $('#login'), msg = $('#pwMsg'), pw = $('#pw'), go = $('#pwGo');
  $('#pwShow').onclick = e => { const show = pw.type === 'password'; pw.type = show ? 'text' : 'password'; e.target.textContent = show ? 'Hide' : 'Show'; e.target.setAttribute('aria-pressed', String(show)); pw.focus(); };
  form.onsubmit = async e => {
    e.preventDefault();
    msg.className = 'msg'; msg.textContent = 'Unlocking…'; go.disabled = true;
    try {
      const enc = await encFile();
      const key = await deriveKey(pw.value, enc);
      let data;
      try { data = await openWith(key, enc); } catch { throw new Error('Wrong password.'); }
      if ($('#keep').checked) sessionStorage.setItem(KEY_STORE, JSON.stringify({ salt: enc.salt, raw: b64e(await crypto.subtle.exportKey('raw', key)) }));
      pw.value = '';
      onOpen(data);
    } catch (err) { msg.className = 'msg bad'; msg.textContent = err.message; pw.select(); }
    finally { go.disabled = false; }
  };
}

// ---------- theme (same storage key as /scout and /strategy) ----------
function initTheme(){
  const btn = $('#thBtn');
  const cur = () => document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  const icon = () => btn.textContent = cur() === 'light' ? '☾' : '☀';
  btn.onclick = () => { const nx = cur() === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = nx; localStorage.setItem('lbs:theme', JSON.stringify(nx)); icon(); };
  icon();
}

// ---------- model ----------
// Squares are mirrored to red's side by the data build: C (rows 1 and 6) is straight in front of a Cell.
const zoneOf = sq => '16'.includes(sq.slice(1)) ? ({ C: 'dead', B: 'angled' }[sq[0]] || 'wide') : 'mid';
const TAILORED_AUTOS = { 23636: 'Bees Synergy (no park)', 11148: 'Greybacks Synergy' };

function buildModel(D){
  const sdW = D.spread.within, sdB = D.spread.between, shrink = (sdW * sdW) / (sdB * sdB);
  const T = {};
  for (const t of D.teams) {
    const ms = t.matches;
    const balls = ms.map(m => m.auto + m.tele);
    const zones = { dead: 0, angled: 0, wide: 0, mid: 0 };
    const shots = {}, intakes = {};
    for (const m of ms) {
      for (const [sq, n] of Object.entries(m.shots)) { zones[zoneOf(sq)] += n; shots[sq] = (shots[sq] || 0) + n / ms.length; }
      for (const [sq, n] of Object.entries(m.intakes)) intakes[sq] = (intakes[sq] || 0) + n / ms.length;
    }
    const zt = Object.values(zones).reduce((a, b) => a + b, 0) || 1;
    const tv = ms.reduce((a, m) => a + m.volleys, 0);
    T[t.team] = {
      ...t, n: ms.length, ballsRaw: avg(balls), best: balls.length ? Math.max(...balls) : null,
      auto: avg(ms.map(m => m.auto)), tele: avg(ms.map(m => m.tele)), volleys: avg(ms.map(m => m.volleys)),
      perVolley: tv ? ms.reduce((a, m) => a + m.tele, 0) / tv : null,
      zone: { dead: zones.dead / zt, angled: zones.angled / zt, wide: zones.wide / zt, mid: zones.mid / zt },
      swarm: ms.length ? 3 * avg(ms.map(m => m.leave)) + 5 * avg(ms.map(m => m.autoPark)) + 5 * avg(ms.map(m => m.teleopPark)) : 8,
      park: avg(ms.map(m => m.teleopPark)), broke: ms.filter(m => m.brokeDown).length,
      skill: avg(ms.filter(m => m.skill).map(m => m.skill)), speed: avg(ms.filter(m => m.speed).map(m => m.speed)),
      starts: ms.map(m => m.start).filter(Boolean), shots, intakes,
      pit: D.pits.filter(p => p.teamNumber === t.team), breaks: D.breakages.filter(b => b.teamNumber === t.team),
    };
  }
  const scouted = Object.values(T).filter(t => t.n);
  const fieldMean = avg(scouted.map(t => t.ballsRaw));
  for (const t of Object.values(T)) t.balls = t.n ? (t.n * t.ballsRaw + shrink * fieldMean) / (t.n + shrink) : fieldMean;
  const k = D.calibration.pointsPerBall;
  for (const t of Object.values(T)) t.pts = t.balls * k + t.swarm;
  const us = T[D.us];
  const healthy = us.matches.filter(m => !m.brokeDown).map(m => m.auto + m.tele);
  return { T, fieldMean, k, us: D.us, presets: {
    best: healthy.length ? Math.max(...healthy) : us.ballsRaw,
    healthyAvg: healthy.length ? avg(healthy) : us.ballsRaw,
    scouted: us.ballsRaw,
  } };
}

// ---------- simulation (Web Worker) ----------
let worker = null, runId = 0;
function runSim(D, MODEL, params, cb){
  if (worker) worker.terminate();
  worker = new Worker('sim.js');
  const id = ++runId;
  const M = {};
  for (const [n, t] of Object.entries(MODEL.T)) M[n] = { balls: +n === D.us ? params.usBalls : t.balls, dead: t.zone.dead, swarm: t.swarm };
  const rankings = {};
  for (const t of D.teams) rankings[t.team] = { rs: t.rs, avgPts: t.avgPts, played: t.played };
  worker.onmessage = e => { if (id === runId) cb(e.data); };
  worker.onerror = e => { if (id === runId) cb({ error: e.message || 'simulation failed' }); };
  worker.postMessage({ M, us: D.us, k: D.calibration.pointsPerBall, kTips: D.calibration.tipsPerBall, sd: D.spread.within,
    rankings, remaining: D.schedule.filter(m => !m.played), params });
}
