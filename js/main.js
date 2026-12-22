import * as THREE from 'three';
import { buildWorld, frame, at, lim, laneD, cuAt, secAt, bankY, Dots, clamp, lerp, smooth, START, GOAL, LEN, SEC, SIGNALS, RAIL, CAMS, COPS, TURNS, CHECKS } from './world.js';
import { TYPES, makeCar, makeOwnCar, dent, repair } from './cars.js';
import { Crash } from './crash.js';
import { RULE, speeding, penalty, assess } from './rules.js';
import { sound } from './sound.js';
import { openCard, setupCard } from './card.js';

const $ = id => document.getElementById(id), rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0], yen = n => '¥' + Math.round(n).toLocaleString('ja-JP');
// 選べる車。len・kg・yen は選択画面に出す
const GARAGE = [
  { k: 'kei', name: '軽ワゴン', len: '3.40', kg: 850, yen: 148, col: '#d3d6d9', top: 43, boost: 51, acc: 1, br: 27, st: 1, pit: 1.1 },
  { k: 'alph', name: '高級ミニバン', len: '5.00', kg: 2180, yen: 690, col: '#101114', top: 45, boost: 53, acc: .95, br: 24, st: .88, pit: .85, loan: { m: 84100, n: 60, rest: 3105000 } },
  { k: 'lvan', name: '営業用ライトバン', len: '4.24', kg: 1120, yen: 168, col: '#eceded', top: 43.5, boost: 51.5, acc: 1, br: 26, st: .97, pit: 1 },
  { k: 'coupe', name: '旧型クーペ', len: '4.20', kg: 940, yen: 156, col: '#ecebe6', top: 47.5, boost: 56, acc: 1.25, br: 30, st: 1.15, pit: 1.2 },
  { k: 'suika', name: '軽トラック', len: '3.40', kg: 780, yen: 102, col: '', top: 41, boost: 48.5, acc: .88, br: 25, st: 1.02, pit: 1.15 },
  { k: 'truck', name: '大型トラック', len: '8.20', kg: 7900, yen: 1480, col: '#2b405c', top: 38.5, boost: 45, acc: .7, br: 19, st: .74, pit: .55, big: 1 },
  { k: 'bus', name: '路線バス', len: '11.00', kg: 9800, yen: 2600, col: '#2f5550', top: 38, boost: 44, acc: .65, br: 18, st: .7, pit: .5, big: 1 },
  { k: 'police', name: 'パトカー', len: '4.70', kg: 1560, yen: 410, col: '', top: 46.5, boost: 55, acc: 1.15, br: 29, st: 1.06, pit: .95, police: 1 },
];
let CAR = GARAGE[0], ext = 0, tall = 0;
const BOOST = 51, T0 = 70, ADD = [48, 46, 34, 36];

// ---- 描画の準備 ----
const R = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: true, powerPreference: 'high-performance' });
R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .25, 1700), gx = $('glass').getContext('2d');
let W, glow, smoke, streak, blob, debMesh, dpr = Math.min(devicePixelRatio, 2);
const v = new THREE.Vector3(), v2 = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), m4 = new THREE.Matrix4(), sc = new THREE.Vector3(), col = new THREE.Color();
let cracks = [];
function resize() {
  const w = innerWidth, h = innerHeight; R.setPixelRatio(dpr); R.setSize(w, h, false); cam.aspect = w / h; const d = Math.min(devicePixelRatio, 2); $('glass').width = w * d; $('glass').height = h * d; gx.setTransform(d, 0, 0, d, 0, 0); cracks.forEach(drawCrack); if (glow) glow.mat.uniforms.k.value = smoke.mat.uniforms.k.value = h * dpr * .8;
}
addEventListener('resize', resize);

// ---- 状態 ----
const G = { mode: 'title', t: 0, time: T0, cars: [], opp: [], rivals: [], cross: [], park: [], cop: null, viol: new Map(), bill: [], total: 0, pts: 0 };
const P = { s: START, d: -1.9, v: 0, yaw: 0, L: 3.4, W: 1.48 };
const input = { steer: 0, brake: false, keys: {}, ptr: new Map(), last: {}, auto: new URLSearchParams(location.search).has('auto') };
let player;

// ---- 違反の記録 ----
const legal = S => CAR.police ? Math.max(80, S.limit) : S.limit;
function record(rule, note) { const [n, p, f0, fb] = rule, f = CAR.big && fb ? fb : f0; const o = G.viol.get(n) || { n: 0, p: 0, f: 0 }; o.n++; o.p += p; o.f += f; G.viol.set(n, o); G.pts += p; if (rule === RULE.hitrun) G.hitrun = 1; const li = document.createElement('li'); li.textContent = note || n; $('log').prepend(li); while ($('log').children.length > 3) $('log').lastChild.remove(); li.t = 4; sound.beep(); }

// ---- 車 ----
function put(list, type, s, d, vel, color) { const mesh = makeCar(type, color); scene.add(mesh); const T = TYPES[type], c = { type, s, d, vel, vd: 0, lane: 0, mesh, L: T.L, W: T.W, ls: T.L, ld: T.W, v0: Math.abs(vel), yaw: vel < 0 ? Math.PI : 0, sign: 0 }; if (list) list.push(c); return c; }
const drop = (list, c) => { scene.remove(c.mesh); list.splice(list.indexOf(c), 1); };
const MIX = { danchi: ['kei', 'kei', 'van', 'sedan', 'suika'], ekimae: ['sedan', 'sedan', 'taxi', 'taxi', 'van', 'bus', 'kei', 'alph', 'lvan', 'paper', 'tram'], guard: ['kei', 'taxi', 'suika', 'van'], teibo: ['kei', 'suika', 'sedan', 'van', 'tuna'], kojo: ['move', 'tuna', 'paper', 'paper', 'suika', 'sedan', 'van'], bypass: ['sedan', 'alph', 'lvan', 'van', 'taxi', 'move', 'tuna', 'paper', 'bus', 'kei'], port: ['tuna', 'paper', 'move', 'suika'] };
let nextS = 0, nextO = 0, train = null;
const all = () => { const a = [...G.cars, ...G.opp, ...G.rivals, ...G.cross, ...G.park]; if (G.cop) a.push(G.cop); return a; };
// 曲がり角の手前で落とすべき速度
function vCurve(s, dir = 1, k = 1) { let m = 99; for (let x = 0; x <= 85; x += 5) { const c = Math.abs(cuAt(s + x * dir)); if (c > .004) m = Math.min(m, Math.sqrt(8.2 / c * k + 2 * 10 * x)); } return m; }
const closed = () => train && train.t > 3 && !train.gone;
function spawn() {
  const far = P.s + 380;
  while (nextS < far) {
    const S = secAt(nextS); nextS += rnd(...S.gap); if (nextS > GOAL - 20) { nextS = 1e9; break; } const Q = secAt(nextS); let ty = pick(MIX[Q.id]); if (ty === 'tram' && nextS > 1200) ty = 'taxi';
    const lane = ty === 'tram' ? 1 : pick([0, 1]), d = laneD(nextS, lane, 1); if (Math.abs(nextS - RAIL) < 14 || G.cars.some(c => Math.abs(c.s - nextS) < 15 && Math.abs(c.d - d) < 2)) continue;
    const c = put(G.cars, ty, nextS, d, Q.v * rnd(.88, 1.12)); c.lane = lane; c.k = c.v0 / Q.v; if (ty === 'tram') c.k = .62;
  }
  while (nextO < far) {
    const S = secAt(nextO); nextO += rnd(...S.ogap); if (nextO > LEN - 60) { nextO = 1e9; break; } const Q = secAt(nextO); let ty = pick(MIX[Q.id]); if (ty === 'tram' && nextO > 1260) ty = 'sedan'; const lane = ty === 'tram' ? 1 : pick([0, 1]), d = laneD(nextO, lane, -1);
    if (Math.abs(nextO - RAIL) < 14 || G.opp.some(c => Math.abs(c.s - nextO) < 15 && Math.abs(c.d - d) < 2)) continue; const c = put(G.opp, ty, nextO, d, -Q.v * rnd(.9, 1.12)); c.lane = lane; c.k = c.v0 / Q.v; if (ty === 'tram') c.k = .62;
  }
}
function flow(list, dir, dt) {
  for (const c of [...list]) {
    const S = secAt(c.s); let tv = Math.min(S.v * c.k, vCurve(c.s, dir, .7)); const see = (os, ov, ol) => { const g = (os - c.s) * dir; if (g > 0 && g < (ol + c.L) / 2 + 3 + Math.max(0, Math.abs(c.vel) - Math.max(0, ov * dir)) * 1.7 + Math.abs(c.vel) * .5) tv = Math.min(tv, Math.max(0, ov * dir - .4)); };
    for (const o of list) if (o !== c && Math.abs(o.d - c.d) < 1.9) see(o.s, o.vel, o.L);
    if (G.mode !== 'count' && Math.abs(P.d - c.d) < 1.75 && (dir > 0 || P.v < 3)) see(P.s, dir > 0 ? P.v : 0, P.L);
    const yl = CAR.police && dir > 0 && c.type !== 'tram' && G.mode === 'race' && c.s > P.s && c.s - P.s < 60; if (yl) { tv *= .7; c.lane = 0; c.blink = 0; }
    for (const g of W.sig) if (g.state && Math.abs(g.s - c.s) < 70) see(g.s - dir * 10.5, 0, 0); if (closed()) see(RAIL - dir * 7.5, 0, 0); if (c.type === 'tram' && dir > 0) see(1296, 0, 0);
    let sp = Math.abs(c.vel); sp += clamp(tv - sp, -9 * dt, 3.4 * dt); c.vel = Math.max(0, sp) * dir; c.s += c.vel * dt;
    if (dir > 0 && c.type !== 'tram' && laneD(c.s, 0, 1) !== laneD(c.s, 1, 1)) {
      if (c.blink) { c.blink -= dt; if (c.blink <= 0) { c.blink = 0; c.lane = c.next; } }
      else if (Math.random() < dt * .05 && sp > 5) { const n = 1 - c.lane, nd = laneD(c.s, n, 1); if (![...list, P, ...G.rivals].some(o => o !== c && Math.abs(o.d - nd) < 2 && o.s - c.s < 14 && c.s - o.s < (o === P ? 24 : 12))) { c.next = n; c.blink = 1.1; c.bd = Math.sign(nd - c.d); } }
    }
    const dd = clamp(laneD(c.s, c.lane, dir) - (yl ? .8 : 0) - c.d, -2.3 * dt, 2.3 * dt); c.d += dd; c.yaw = dir > 0 ? dd / dt / Math.max(8, sp) : Math.PI;
    if (c.s < P.s - 75 || c.s > P.s + 460 || c.s > LEN - 30) drop(list, c);
  }
}
// 交差点を横切る車
function crossing(dt) {
  for (const g of W.sig) { if (Math.abs(g.s - P.s) > 280) continue; g.next = (g.next ?? 0) - dt; if (g.state === 2 && g.next < 0) { g.next = rnd(1, 2.2); const k = pick([-1, 1]), c = put(G.cross, pick(['sedan', 'taxi', 'van', 'kei', 'paper']), g.s + k * 2.7, -k * 58, 0); c.vd = k * rnd(11, 14); c.ls = c.W; c.ld = c.L; c.yaw = k * Math.PI / 2; } }
  if (!train && P.s > RAIL - 335 && P.s < RAIL) { train = { t: 0, at: rnd(6.6, 9.4), dir: pick([-1, 1]), gone: false }; W.closing = true; for (let i = 0; i < 6; i++) { const c = put(G.cross, i ? 'wagon' : 'loco', RAIL, 0, 0); c.vd = train.dir * 17; c.d = -train.dir * (train.at * 17 + 7 + i * 15.6); c.ls = c.W; c.ld = c.L; c.yaw = train.dir * Math.PI / 2; c.train = 1; c.last = i === 5; } }
  if (train) { train.t += dt; }
  for (const c of [...G.cross]) { c.d += c.vd * dt; if (c.last && c.d * train.dir > 17 && !train.gone) { train.gone = true; W.closing = false; } if (Math.abs(c.d) > (c.train ? 240 : 60) && c.d * c.vd > 0) drop(G.cross, c); }
}
// 走る場所を選ぶ（ライバル、パトカー、自動運転で共用）
function plan(r, sp, obs) {
  const x = r.s + 14, S = secAt(x), ds = [...new Set([laneD(x, 0, 1), laneD(x, 1, 1)])]; const mid = []; if (S.id !== 'bypass') { ds.push(laneD(x, 1, -1)); mid.push(0); } if (laneD(x, 0, 1) !== laneD(x, 1, 1)) mid.push((laneD(x, 0, 1) + laneD(x, 1, 1)) / 2); let best = -1e9, D = r.d, T = 9, lead = null;
  for (const d of [...ds, ...mid]) { const mg = mid.includes(d) ? .14 : .28; let t = 7, l = null; for (const o of obs) { if (o === r || o.s < r.s - (o.L ?? 3.4) / 2 - 3 || o.s > r.s + 170 || Math.abs(o.d - d) > (o.ld ?? 1.5) / 2 + r.W / 2 + mg) continue; const gap = o.s - r.s - (o.ls ?? 3.4) / 2 - r.L / 2, cl = sp - (o === P ? P.v : o.vel), tt = gap <= .3 ? 0 : cl > 0 ? gap / cl : 7; if (tt < t) { t = tt; l = o; } } const s = Math.min(t, 5) - Math.abs(d - r.d) * .14 - (d > .4 ? .9 : mid.includes(d) ? .5 : 0); if (s > best) { best = s; D = d; T = t; lead = l; } }
  return { D, T, lead };
}
function racers(dt, obs) {
  for (const r of G.rivals) {
    const gap = r.s - P.s, want = r.base + (CAR.top - 43) * .85 + clamp(-gap * .07, -9, 7); r.think -= dt; if (r.think <= 0) { r.think = .22; r.p = plan(r, Math.max(12, r.vel), obs); }
    let tv = Math.min(want, vCurve(r.s, 1, 1.25)); if (r.p.T < 1.5 && r.p.lead) tv = Math.min(tv, Math.max(0, (r.p.lead === P ? P.v : r.p.lead.vel)) + r.p.T * 3); if (closed() && r.s < RAIL - 6) tv = Math.min(tv, Math.sqrt(Math.max(0, (RAIL - 8 - r.s) * 20))); if (G.mode === 'count') tv = 0; if (G.mode === 'crash') tv = Math.min(tv, 24);
    r.vel = Math.max(0, r.vel + clamp(tv - r.vel, -20 * dt, (r.vel < 30 ? 17 : 10) * dt)); r.s += r.vel * dt; const dd = clamp(r.p.D - r.d, -5.5 * dt, 5.5 * dt) * Math.min(1, r.vel / 6); r.d += dd; r.yaw = dd / dt / Math.max(12, r.vel); if (r.s > GOAL && !r.done) r.done = ++G.fin; if (r.s > LEN - 80) { r.vel = 0; }
  }
}

// ---- パトカー ----
const CALL = [['p1', 'p1b'], ['p2', 'p2b'], ['p3', 'p3b']];
function chase(s, d) { if (G.cop) return; const c = put(null, 'police', s, d, 14); G.cop = c; c.t = 0; c.say = 1.2; c.n = 0; c.lost = 0; c.think = 0; c.p = { D: d, T: 9 }; G.chases++; $('cop').hidden = false; }
function endChase(t) { if (!G.cop) return; const c = G.cop; G.cop = null; c.vel = 0; c.off = 1; G.park.push(c); sound.siren(0); $('cop').hidden = true; $('red').style.opacity = 0; if (t) note(t); }
function police(dt, obs) {
  const c = G.cop; if (!c) return; c.t += dt; const lv = c.t < 8 ? 0 : c.t < 17 ? 1 : 2, block = lv === 2 && c.t % 9 < 4, far = 10 + ext / 2, target = P.s + (lv === 0 ? -3.5 : block ? far : 2.5), gap = P.s - c.s; c.think -= dt; if (c.think <= 0) { c.think = .2; c.p = plan(c, Math.max(12, c.vel), obs.filter(o => o !== P || Math.abs(gap) > 14)); }
  let tv = clamp((block && gap < -6 - ext / 2 ? P.v * .8 : P.v) + (target - c.s) * .55, 0, 53); $('red').style.opacity = clamp(1 - Math.abs(gap) / 60, 0, 1) * (G.t * 4 % 2 < 1 ? .8 : .15); tv = Math.min(tv, vCurve(c.s, 1, 1.5)); if (c.p.T < 1 && c.p.lead) tv = Math.min(tv, Math.max(0, c.p.lead === P ? P.v : c.p.lead.vel) + 2); if (closed() && c.s < RAIL - 6) tv = Math.min(tv, Math.sqrt(Math.max(0, (RAIL - 8 - c.s) * 20)));
  c.vel = Math.max(0, c.vel + clamp(tv - c.vel, -22 * dt, 14 * dt)); c.s += c.vel * dt; const [cl, cr] = lim(c.s), sd = P.d - 2.2 - P.W / 2 > cl + .9 ? -2.2 - P.W / 2 : 2.2 + P.W / 2, D = Math.abs(gap) < 24 + ext && c.p.T > .8 ? clamp(block && gap < -7 - ext / 2 ? P.d : P.d + sd, cl + 1, cr - 1) : c.p.D, dd = clamp(D - c.d, -5 * dt, 5 * dt) * Math.min(1, c.vel / 6); c.d += dd; c.yaw = dd / dt / Math.max(12, c.vel);
  const near = clamp(1 - Math.abs(gap) / 190, 0, 1); sound.siren(G.mode === 'race' ? near : near * .3, G.t); c.say -= dt; if (c.say < 0 && G.mode === 'race' && gap < 130) { const k = CALL[lv][c.n++ % 2]; c.say = 5.4 + rnd(0, 2) - lv * .8; sound.voice(k, .35 + near * .75); $('copT').textContent = { p1: '前の車、左に寄せて止まりなさい', p1b: 'そこの車、止まりなさい', p2: '止まりなさい。速度を落としなさい', p2b: '前の車、聞こえていますか。停止しなさい', p3: 'ただちに停止しなさい', p3b: 'これ以上、逃げるのはやめなさい' }[k]; }
  if (G.mode !== 'race') return; const S = secAt(P.s), over = P.v * 3.6 - legal(S); if (gap < 70 && over > 12) { c.top = Math.max(c.top || 0, over); c.sec ??= S.id; if (c.sec !== S.id) { ticket(c.top, c.sec); c.top = over; c.sec = S.id; } }
  c.lost = gap > 150 ? c.lost + dt : 0; if (c.lost > 3.5) { if (c.top) ticket(c.top, c.sec); endChase('追跡が打ち切られた'); }
  if (P.v < .6 && Math.abs(gap) < 45) { c.hold = (c.hold || 0) + dt; if (c.hold > .8) { if (c.top) ticket(c.top, c.sec); G.mode = 'held'; G.held = 5.2; sound.voice('pstop', 1); $('copT').textContent = 'エンジンを切って、そのまま待ちなさい'; note('検挙された'); if (G.need) aid(true); } } else c.hold = 0;
}
function ticket(over, sec) { if (G.sp.has(sec)) return; G.sp.add(sec); const r = speeding(over); record(r, `${Math.round(over)}km/h 速度超過`); }

// ---- ナビ ----
let nav = [], navT = 0;
const NAVT = { start: '実際の交通規制に従って走行してください', r300: '300メートル先、右方向です', l300: '300メートル先、左方向です', r: 'まもなく、右方向です', l: 'まもなく、左方向です', narrow: 'この先、道幅が狭くなります', cross: 'この先、踏切があります', cam: 'この先、速度取締りポイントです', bypass: 'この先、バイパスに入ります', signal: 'この先、信号があります', km1: '目的地まで、あと1キロメートルです', goal: '目的地周辺です。案内を終了します', acc: '衝撃を検知しました', curve: 'この先、カーブが続きます' };
function route() { nav = [[START + 14, 'start'], [150, 'curve'], [770, 'signal'], [1560, 'narrow'], [2330, 'curve'], [RAIL - 300, 'cross'], [4080, 'bypass'], [GOAL - 1000, 'km1'], [GOAL - 130, 'goal'], ...CAMS.map(s => [s - 330, 'cam'])]; for (const [c, k] of TURNS) nav.push([c - 320, k > 0 ? 'r300' : 'l300'], [c - 95, k > 0 ? 'r' : 'l']); nav.sort((a, b) => a[0] - b[0]); }
function guide(k) { sound.voice(k, .9, 1); $('navT').textContent = NAVT[k]; navT = 3.6; }
function navi(dt) {
  while (nav.length && P.s > nav[0][0]) { const [s, k] = nav.shift(); if (P.s - s < 60) guide(k); } if (navT > 0 && (navT -= dt) <= 0) $('navT').textContent = '';
  const t = TURNS.find(([c]) => c + 22 > P.s), to = t && t[0] - 24 < GOAL ? t : null, dist = Math.max(0, (to ? to[0] - 24 : GOAL) - P.s); $('arrow').dataset.k = !to ? 'goal' : dist > 420 ? 'go' : to[1] > 0 ? 'right' : 'left'; set('navD', dist >= 1000 ? (dist / 1000).toFixed(1) + 'km' : Math.round(dist / 10) * 10 + 'm');
  G.sig = to && dist < 75 ? to[1] : 0; if (G.sig) { G.sigT = (G.sigT || 0) - dt; if (G.sigT <= 0) { G.sigT = .36; G.sigO = !G.sigO; sound.click(G.sigO); } } else G.sigO = 0;
}
function note(t, hold = 2.2) { $('note').textContent = t; G.noteT = hold; }

// ---- 自車 ----
function auto(obs) { const p = plan({ s: P.s, d: P.d, L: P.L, W: P.W }, Math.max(12, P.v), obs.filter(o => o !== P)); input.steer = clamp((p.D - P.d) * .7 + cuAt(P.s + 6) * P.v * 1.1, -1, 1); input.brake = P.v > vCurve(P.s, 1, 1.15 * CAR.st) || (p.T < .75 && P.v > 14) || (closed() && P.s < RAIL - 6 && P.v > Math.sqrt(Math.max(0, (RAIL - 8.3 - P.L / 2 - P.s) * CAR.br * .8))); }
function drive(dt, obs) {
  if (input.auto) auto(obs); else { const k = input.keys, t = (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA ? 1 : 0); if (t || !input.ptr.size) input.steer += clamp(t - input.steer, -dt * 7, dt * 7); }
  const br = input.brake || input.keys.ArrowDown || input.keys.KeyS || input.keys.Space || input.ptr.size > 1, S = secAt(P.s), cu = cuAt(P.s), off = S.edge === 'grass' && Math.abs(P.d) > 3.5;
  let top = P.boost > 0 ? CAR.boost : CAR.top; if (off) top = 21; if (br) P.v = Math.max(0, P.v - CAR.br * dt); else if (P.v < top) P.v = Math.min(top, P.v + (P.boost > 0 ? 17 : lerp(15, 3.4, Math.min(1, P.v / CAR.top))) * CAR.acc * dt); else P.v -= (off ? 22 : 4) * dt; P.brake = br; P.off = off;
  P.boost = Math.max(0, P.boost - dt); const mx = .25 * CAR.st * smooth(0, 13, P.v); P.yaw += (input.steer * mx + P.pull * smooth(4, 20, P.v) - P.yaw) * Math.min(1, dt * 7.5);
  P.bump *= Math.exp(-dt * 5); P.lat = P.v * Math.sin(P.yaw) - cu * P.v * P.v * .3 + P.bump; P.d += P.lat * dt; P.s += P.v * dt; P.inv -= dt; P.scrapeT -= dt;
  const [l, r] = lim(P.s), hw = P.W / 2, wall = P.d < l + hw ? -1 : P.d > r - hw ? 1 : 0;
  if (wall) {
    if (S.edge === 'grass') { if (Math.abs(P.d) > 6.1) return crash(null, clamp(P.v, 12, 30), wall); }
    else {
      P.d = wall < 0 ? l + hw : r - hw; const hit = P.lat * wall; if (hit > 7.4 && P.v > 17 && P.inv < 0) return crash(null, clamp(P.v * .7, 14, 34), wall);
      if (hit > 1.2 && P.scrapeT < 0) { P.scrapeT = .28; sound.scrape(); if (hit > 3.5) { sound.bump(); owe('物損', S.edge === 'shop' ? '店先の破損' : '道路設備の補修', 1, 'か所', rnd(38200, 126000)); dent(player, wall * P.W * .52, .7, rnd(-1.4, 1.2), -wall, 0, 0, .1, .8); P.shake = .25; } }
      if (hit > 1) for (let i = 0; i < 3; i++) spark(rnd(-1.5, 1.5), wall * .8, rnd(.3, .9), rnd(-8, 2), -wall * rnd(1, 5), rnd(1, 5)); P.bump = -wall * Math.min(3, hit * .5); P.yaw *= .5; P.v -= 6 * dt;
    }
  }
  for (const c of obs) {
    if (c === P || c.off === 2) continue; const ds = c.s - P.s, dd = c.d - P.d, ol = (c.ls + P.L) / 2 - .1, ow = (c.ld + P.W) / 2 - .06, sg = Math.sign(ds);
    if (Math.abs(ds) < ol && Math.abs(dd) < ow && P.inv < 0) {
      const dv = Math.hypot(P.v - c.vel, (P.lat - c.vd) * (c.vd ? 1 : .3)), pl = ol - Math.abs(ds), pw = ow - Math.abs(dd); if (c === G.cop && dv < 24) { if (!(c.hitT > G.t)) record(RULE.cop); }
      else if (c.vd ? dv > 6 : dv > 11 && (pl < pw * 3.2 || c.vel < 0) && !(ds < 0 && c.vel > P.v)) return crash(c, dv, 0);
      const sd = Math.sign(dd) || 1; if (pl < pw) { const t = P.v; P.v = ds > 0 ? Math.max(0, c.vel - 1) : P.v + 1; if (c.vel >= 0) c.vel = ds > 0 ? t : Math.max(0, c.vel - 3); c.s += sg * pl; } else { P.d -= sd * pw; P.bump = -sd * 5; }
      if (!(c.hitT > G.t)) { c.hitT = G.t + .9; c.touched = 1; sound.bump(); P.shake = .3; owe('物損', TYPES[c.type].name + '（接触・修理費）', 1, '台', rnd(64000, 380000)); dent(player, sd * P.W * .46, .7, pl < pw ? (.1 - P.L / 2) * sg : 0, -sd * .6, 0, 0, .14, .9); for (let i = 0; i < 8; i++) spark(rnd(-1, 1), sd * .8, .7, rnd(-8, 4), rnd(-3, 3), rnd(1, 6)); }
    }
    if (c.sign > 0 && sg < 0 && !c.touched && !c.vd && P.v - c.vel > 8) { const g = Math.abs(dd) - (c.W + P.W) / 2; if (g < 1.05) { P.boost = Math.min(3, Math.max(P.boost, 0) + (g < .45 ? 1.5 : 1.1)); sound.whoosh(); pop(`間隔 ${Math.max(1, Math.round(g * 100))}cm　加速`); G.near++; } } c.sign = sg;
  }
  // 違反
  for (const g of W.sig) if (!G.done.has(g.s) && P.s > g.s - 9) { G.done.add(g.s); if (g.state === 2 && !CAR.police) record(RULE.signal); }
  if (!G.done.has('rail') && P.s + P.L / 2 > RAIL - 3.7) { G.done.add('rail'); if (closed()) { record(RULE.rail); owe('物損', '踏切遮断機', 1, '基', rnd(420000, 980000)); sound.bump(); P.shake = .3; } }
  if (!CAR.police && S.id !== 'bypass' && P.d > .9 && P.v > 5) { P.wrong += dt; if (P.wrong > 1.6 && G.t > P.wrongT) { P.wrongT = G.t + 12; record(RULE.wrong); } } else P.wrong = 0;
  for (const c of W.cams) if (!G.done.has(c) && P.s > c.s - 16) { G.done.add(c); const o = P.v * 3.6 - legal(S); if (o > 5) { c.flash = .25; sound.shutter(); ticket(o, S.id); } }
  for (const s of COPS) if (!G.done.has('c' + s) && P.s > s - 6) { G.done.add('c' + s); const c = G.park.find(x => x.home === s); if (c && P.v * 3.6 - legal(S) > 22) { drop(G.park, c); chase(c.s, c.d); } }
  if (G.flee >= 2 && !G.cop && G.chases < 4 && G.t > G.fleeT) { G.flee = 0; chase(Math.max(4, P.s - 95), laneD(P.s - 95, 1, 1)); }
}
const spark = (s, d, h, vs, vd, vh) => sparks.push([P.s + s, P.d + d, h, vs, vd, vh, G.t, P.v]);
function owe(g, name, n, unit, y) { y = Math.round(y); const o = G.bill.find(b => b.name === name && b.g === g); if (o) { o.n += n; o.yen += y; } else G.bill.push({ g, name, n, unit, yen: y }); G.total += y; }

// ---- 事故 ----
let C = null, ct = 0, A = null, view = null, shot = false; const sparks = [];
function crash(c, dv, wall) {
  if (G.need) flee(); G.mode = 'crash'; ct = 0; shot = false; G.crashes++; const near = [...G.cars, ...G.opp].filter(o => o !== c && !(o.type === 'tram') && o.s > P.s - 45 && o.s < P.s + 55 && Math.abs(o.d - P.d) < 9).sort((a, b) => Math.abs(a.s - P.s) - Math.abs(b.s - P.s)).slice(0, 8);
  const toB = o => ({ type: o.type, s: o.s, d: o.d, vel: o.vel, vd: o.vd, yaw: -(o.yaw || 0), ref: o }); C = new Crash([{ type: CAR.k, s: P.s, d: P.d, vel: P.v, yaw: -P.yaw, ref: { mesh: player } }, ...(c ? [toB(c)] : []), ...near.map(toB)], dv, wall); C.kmh = Math.round(P.v * 3.6);
  A = assess({ hits: C.touched.map(b => ({ type: b.type, spilt: b.spilt, first: b === C.first })), dv, wall, s: P.s, TYPES, rails: C.rails, own: CAR }); A.big = dv > 30 || A.dead || C.touched.length > 2; A.items.forEach(i => owe(i.g, i.name, i.n, i.unit, i.yen)); G.hurt += A.hurt; G.dead += A.dead; A.at = 1.68 + (A.big ? .2 : 0); A.end = A.at + (A.big ? 1.55 : 1.15);
  record(RULE.unsafe, A.dead ? '死亡事故' : A.hurt ? '人身事故' : '物損事故'); if (A.worst) record([A.dead ? '人身事故の付加点数（死亡）' : A.hurt ? '人身事故の付加点数' : '建造物損壊の付加点数', A.worst, 0], ' '); $('log').firstChild?.textContent === ' ' && $('log').firstChild.remove();
  A.side = c ? Math.sign(c.d - P.d) || 1 : wall; A.dent = c ? clamp((c.d - P.d) * .5, -.7, .7) : wall * .7; A.dv = dv; P.shake = 1; crack(A.side); sound.crash(A); $('pop').classList.remove('on'); sound.siren(0);
  // 相手側のカメラ：相手の車から自車を見る。相手がいなければ防犯カメラ
  view = { name: '防犯カメラ' }; if (c) { view.car = 1; view.name = { loco: '列車前方カメラ', wagon: '踏切監視カメラ', bus: '路線バス 車載カメラ', tram: '路面電車 車載カメラ', police: 'パトカー 車載カメラ' }[c.type] || TYPES[c.type].name + '　ドライブレコーダー'; C.pose(1, -.7, v, q); C.pose(0, -.7, v2, new THREE.Quaternion()); view.dir = v2.sub(v).applyQuaternion(q.invert()).setY(0).normalize().clone(); if (c.type === 'wagon') view.car = 0; }
  if (!view.car) { const [l, r] = lim(P.s + 15); view.p = at(P.s + 15, P.d > (l + r) / 2 ? l + .5 : r - .5, 3.6, new THREE.Vector3()); view.l = at(P.s - 3, P.d, .8, new THREE.Vector3()); }
}
function crashStep(dt) {
  ct += dt; const inv = new Set(C.bodies.map(b => b.ref)); for (const o of [...G.cars, ...G.opp]) if (!inv.has(o)) o.s += o.vel * dt;
  if (ct > .2 && !document.body.classList.contains('cam') && ct < A.at) { document.body.classList.add('cam'); $('camN').textContent = view.name; $('camS').textContent = `2027/10/08 ${clock()}`; }
  if (ct > 1.2 && A.dent !== null) { dent(player, A.dent, .7, .1 - P.L / 2, -A.dent * .3, .1, 1, clamp(A.dv * .016, .2, .6), 1.7); dent(player, rnd(-.7, .7), TYPES[CAR.k].H - .12, rnd(-.3, .3) * P.L, 0, -1, 0, .2, 1.1); A.dent = null; }
  if (shot) { const k = ct - A.at, li = $('doc').querySelectorAll('dl div'); li.forEach((x, i) => { const on = k > .12 + i * .1; if (on && !x.classList.contains('on')) { x.classList.add('on'); sound.tick(); } }); }
  if (ct >= A.end) {
    document.body.classList.remove('cam', 'docu'); const gone = new Set(C.touched.map(b => b.ref)); for (const L of [G.cars, G.opp, G.cross]) for (const c of [...L]) if (!c.train && (gone.has(c) || (c.s > P.s - 30 && c.s < P.s + 60))) drop(L, c); for (const r of G.rivals) if (gone.has(r) || (Math.abs(r.s - P.s) < 6)) { r.s = P.s + rnd(8, 26); r.vel = 18; } if (gone.has(G.cop)) endChase('パトカーが追跡不能になった');
    if (C.first && C.first.ref.train) { for (const c of [...G.cross]) if (c.train) drop(G.cross, c); train.gone = true; W.closing = false; P.s = RAIL + 12; }
    if (nextS < P.s + 80) nextS = P.s + 80; P.s += 7; P.d = laneD(P.s, 1, 1); P.v = 9; P.yaw = P.bump = 0; P.inv = .8; P.boost = 0; P.camD = P.d; P.pull = clamp(P.pull + rnd(-.013, .013), -.022, .022); if (G.crashes === 1) P.lampL = false; else if (G.crashes === 3) P.lampR = false; player.quaternion.identity(); debMesh.box.count = debMesh.ball.count = 0; C = null; G.mode = 'race';
    G.need = { t: 7, s: P.s, hold: 0, people: A.hurt + A.dead, dead: A.dead }; $('need').hidden = false; $('needT').textContent = A.dead ? '死傷者がいます' : A.hurt ? '負傷者がいます' : '事故を起こしました'; $('needB').style.width = 0; if (G.cop && P.s - G.cop.s < 150) sound.voice('pcrash', .8); else guide('acc');
  }
}
// 止まって救護するか、走り去るか
function flee() { const n = G.need; G.need = null; $('need').hidden = true; record(n.people ? RULE.hitrun : RULE.leave, n.people ? '救護せずに立ち去った' : '届け出ずに立ち去った'); G.flee++; G.fleeT = G.t + 5; }
function aid(quiet) { G.need = null; $('need').hidden = true; G.aided++; if (!quiet) { G.mode = 'aid'; G.held = 3; note('救護と通報をした', 3); sound.siren(0); } }
function needStep(dt) { const n = G.need; if (!n) return; n.t -= dt; if (P.v < .6) { n.hold += dt; n.t += dt; } else n.hold = Math.max(0, n.hold - dt * 2); $('needB').style.width = Math.min(100, n.hold / 1.1 * 100) + '%'; if (n.hold > 1.1) return aid(); if (n.t < 0 || P.s - n.s > 140) flee(); }

// ---- ひび割れ（レースが終わるまで残る） ----
function crack(side) {
  const sd = side || 1, c = { x: sd < 0 ? rnd(.04, .16) : rnd(.84, .96), y: rnd(.2, .72), seed: [], n: 13 }; for (let i = 0; i < c.n; i++) { const p = []; let r = 0, a = (i + rnd(-.3, .3)) / c.n * 6.283; const len = rnd(.3, .62); while (r < len) { p.push([Math.cos(a) * r, Math.sin(a) * r]); r += rnd(.03, .1); a += rnd(-.08, .08); } c.seed.push(p); } c.links = Array.from({ length: c.n * 3 }, () => Math.random()); cracks.push(c); drawCrack(c);
}
function drawCrack(c) {
  const w = innerWidth, h = innerHeight, M = Math.min(Math.hypot(w, h) * .8, w * 1.4), X = c.x * w, Y = c.y * h, ok = (x, y) => ((x - w / 2) / (w * .23)) ** 2 + ((y - h * .56) / (h * .2)) ** 2 > 1; gx.lineCap = 'round';
  const line = (pts, lw, al) => { for (const [o, k] of [[1.4, `rgba(0,0,0,${al * .5})`], [0, `rgba(235,244,255,${al})`]]) { gx.strokeStyle = k; gx.lineWidth = lw; gx.beginPath(); let pen = false; for (const [x, y] of pts) { if (!ok(x, y)) { pen = false; break; } pen ? gx.lineTo(x + o, y + o) : gx.moveTo(x + o, y + o); pen = true; } gx.stroke(); } };
  const S = c.seed.map(p => p.map(([x, y]) => [X + x * M, Y + y * M])); S.forEach((p, i) => line(p, i % 3 ? 1.1 : 2.1, .75)); for (let k = 1; k < 4; k++) for (let i = 0; i < c.n; i++) { const a = S[i][k], b = S[(i + 1) % c.n][k]; if (a && b && c.links[(k - 1) * c.n + i] < .88 - k * .14) line([a, [(a[0] + b[0]) / 2 + (i % 3 - 1) * 4, (a[1] + b[1]) / 2 + (i % 2 ? 4 : -4)], b], 1.1, .6); }
  gx.fillStyle = 'rgba(255,255,255,.4)'; for (let i = 0; i < 22; i++) { const a = i * 1.7, r = (i * 7 % 26); gx.beginPath(); gx.moveTo(X + Math.cos(a) * r, Y + Math.sin(a) * r); gx.lineTo(X + Math.cos(a) * r + (i % 5 - 2) * 4, Y + Math.sin(a) * r + (i % 3 - 1) * 5); gx.lineTo(X + Math.cos(a) * r + (i % 3 - 1) * 5, Y + Math.sin(a) * r + (i % 4 - 1.5) * 4); gx.fill(); }
}

// ---- 進行 ----
const clock = () => { const s = 16 * 3600 + 40 * 60 + Math.round(G.race * 38); return `${s / 3600 | 0}:${String(s / 60 % 60 | 0).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
function pop(t) { const p = $('pop'); p.textContent = t; p.classList.remove('on'); void p.offsetWidth; p.classList.add('on'); }
function big(t, hold = 0) { $('big').textContent = t; G.bigT = hold; }
function reset() {
  for (const L of [G.cars, G.opp, G.rivals, G.cross, G.park]) while (L.length) drop(L, L[0]); if (G.cop) { scene.remove(G.cop.mesh); G.cop = null; }
  Object.assign(G, { t: 0, time: T0 + (CAR.big ? 12 : 0), crashes: 0, total: 0, pts: 0, near: 0, fin: 0, ck: 0, race: 0, hurt: 0, dead: 0, hitrun: 0, end: 0, need: null, flee: 0, fleeT: 0, aided: 0, chases: 0, held: 0, noteT: 0, bigT: 0, sig: 0, sigO: 0, done: new Set(), sp: new Set(), bill: [], shot: null, shotY: 0 }); G.viol.clear(); Object.assign(P, { s: START, d: -1.9, v: 0, yaw: 0, boost: 0, shake: 0, inv: 0, camD: -1.9, bump: 0, lat: 0, wrong: 0, wrongT: 0, scrapeT: 0, pull: 0, lampL: true, lampR: true, off: false });
  C = null; train = null; W.closing = false; cracks = []; sparks.length = 0; gx.clearRect(0, 0, innerWidth, innerHeight); repair(player); player.quaternion.identity(); document.body.classList.remove('cam', 'docu'); $('log').innerHTML = ''; for (const i of ['need', 'cop']) $(i).hidden = true; $('red').style.opacity = 0; $('note').textContent = $('navT').textContent = ''; nextS = START + 90; nextO = START + 60; route(); debMesh.box.count = debMesh.ball.count = 0; sound.siren(0);
  [['#7d1a1a', START + 9, 1.9, 42.4], ['#23344f', START + 17, -1.9, 41.6], ['#b9bdc2', START + 26, 1.9, 40.8]].forEach(([c, s, d, b]) => { const r = put(G.rivals, 'sport', s, d, 0, c); r.base = b; r.think = 0; r.p = { D: d, T: 9 }; });
  for (const s of COPS) { const c = put(G.park, 'police', s, s > 4250 && s < 5100 ? -7.35 : lim(s)[0] - 1.3, 0); c.home = s; }
}
function setCar(i) {
  CAR = GARAGE[(i + GARAGE.length) % GARAGE.length]; const T = TYPES[CAR.k]; if (player) { scene.remove(player); player.children.forEach(m => m.userData.rest && m.geometry.dispose()); } player = makeOwnCar(CAR.k, CAR.col); scene.add(player); Object.assign(P, { L: T.L, W: T.W, ls: T.L, ld: T.W }); Object.assign(PL, { type: CAR.k, W: T.W, L: T.L }); ext = T.L - 3.4; tall = Math.max(0, T.H - 1.62); sound.pit = CAR.pit;
  carRec(); $('carN').textContent = CAR.name; $('carI').textContent = `${GARAGE.indexOf(CAR) + 1} / ${GARAGE.length}`; $('carL').textContent = CAR.len + 'm'; $('carW').textContent = CAR.kg.toLocaleString() + 'kg'; const Z = CAR.loan; $('carYt').textContent = Z ? '残クレ' : '新車価格'; $('carY').textContent = Z ? `月々${Z.m.toLocaleString()}円 × ${Z.n}回` : CAR.yen.toLocaleString() + '万円'; $('carZ').textContent = Z ? `${Z.n}回目に ${(Z.rest / 1e4).toLocaleString()}万円の支払いが残ります` : ''; try { localStorage.jidan3_car = CAR.k; } catch { }
}
function pickCar() { sound.init(); reset(); G.mode = 'pick'; $('title').hidden = $('result').hidden = $('share').hidden = $('hud').hidden = true; $('mute').hidden = $('pick').hidden = false; }
const turn = n => { setCar(GARAGE.indexOf(CAR) + n); sound.click(1); };
function howto() { $('pick').hidden = true; if (G.seen) return begin(); G.seen = 1; G.mode = 'how'; input.steer = 0; $('howto').hidden = false; }
function tryOut(dt) {
  const k = input.keys, t = (k.ArrowRight || k.KeyD ? 1 : 0) - (k.ArrowLeft || k.KeyA ? 1 : 0); if (t || !input.ptr.size) input.steer += clamp(t - input.steer, -dt * 7, dt * 7);
  $('wheel').style.transform = `rotate(${input.steer * 95}deg)`; $('opS').classList.toggle('on', Math.abs(input.steer) > .15); $('opB').classList.toggle('on', !!(k.ArrowDown || k.KeyS || k.Space || input.ptr.size > 1));
}
function begin() { sound.init(); reset(); G.mode = 'count'; G.c = 3.4; G.ci = 4; $('title').hidden = $('result').hidden = $('howto').hidden = $('pick').hidden = true; $('hud').hidden = $('mute').hidden = false; big(''); }
function finish(ok) { G.mode = 'end'; if (G.need) flee(); $('pop').classList.remove('on'); G.end = 0; G.ok = ok; G.rank = ok ? 1 + G.rivals.filter(r => r.done).length : 4; sound.stop(); sound.siren(0); $('cop').hidden = true; $('red').style.opacity = 0; big(ok ? `${G.rank}着` : '時間切れ'); ok ? sound.goal() : sound.over(); }
let printing = 0;
function result() {
  G.mode = 'result'; P.v = 0; sound.engine(0, 0); $('hud').hidden = $('mute').hidden = true; $('result').hidden = false; const b = $('receipt'), L = []; b.innerHTML = ''; const row = (a, c, k = 'r') => L.push(`<div class="${k}"><span>${a}</span><span>${c}</span></div>`), t = G.race, tm = x => `${x / 60 | 0}分${String(Math.floor(x % 60)).padStart(2, '0')}秒${String(Math.floor(x * 100 % 100)).padStart(2, '0')}`;
  if (G.crashes) { owe('物損', '自車のフロントガラス交換', 1, '枚', 98000); owe('物損', `自車の修理費（${CAR.name}）`, 1, '台', Math.min(CAR.yen * 1e4, G.crashes * CAR.yen * rnd(1700, 3100))); }
  L.push('<h3>交通事故・違反 精算書</h3>', '<div class="c">2027年10月8日</div>', '<hr>'); row('車', CAR.name); row('順位', G.ok ? `${G.rank}着 / 4台` : `完走できず（残り${Math.max(.1, (GOAL - P.s) / 1000).toFixed(1)}km）`); row('走行時間', tm(t)); row('事故', `${G.crashes}件`); if (G.crashes) row('救護・届出をした事故', `${G.aided}件`); row('死者 / 負傷者', `${G.dead}名 / ${G.hurt}名`);
  L.push('<h4>交通違反</h4>'); if (!G.viol.size) L.push('<div class="c">違反はありません</div>'); let fine = 0; [...G.viol].sort((a, b) => b[1].p - a[1].p).forEach(([k, o]) => { fine += o.f; row(`${k}${o.n > 1 ? `<small>${o.n}回</small>` : ''}`, `${o.p}点`); }); L.push('<hr>'); row('違反点数の合計', G.pts + '点', 'r t'); row('反則金', yen(fine)); row('免許の処分', penalty(G.pts, G.hitrun), 'r p');
  let sum = 0; for (const g of ['人損', '物損']) { const I = G.bill.filter(i => i.g === g).sort((a, b) => b.yen - a.yen); if (!I.length) continue; const s = I.reduce((t, i) => t + i.yen, 0); sum += s; L.push(`<h4>${g}</h4>`); I.forEach(i => row(`${i.name}<small>${i.n.toLocaleString()}${i.unit}</small>`, yen(i.yen))); row('小計', yen(s), 'r s'); }
  const Z = CAR.loan; if (Z) { L.push('<h4>残クレ</h4>'); row(`残りの支払い<small>${Z.n - 1}回</small>`, yen(Z.m * (Z.n - 1))); row('最終回の据置額', yen(Z.rest)); if (G.crashes) row('事故歴による査定の不足分', yen(Math.min(Z.rest, G.crashes * 684000))); row('車の所有者', '信販会社'); }
  L.push('<hr>'); row('損害賠償額', yen(sum), 'r t'); const m = sum / 2e5; if (m > 1) L.push(`<div class="c">月20万円の返済で、完済まで${m < 12 ? Math.ceil(m) + 'か月' : Math.ceil(m / 12) + '年'}${Z ? `<br>これとは別に、残クレが月${Z.m.toLocaleString()}円` : ''}</div>`);
  // 車ごとの記録。賠償額は完走しなくても残す
  const rec = recs(), o = rec[CAR.k] || (rec[CAR.k] = {}), up = {}; if (G.ok && !(o.time <= t)) { o.time = t; up.time = 1; } if (G.ok && !(o.pts <= G.pts)) { o.pts = G.pts; up.pts = 1; } if (sum > 0 && !(o.yen >= sum)) { o.yen = sum; up.yen = 1; } try { localStorage.jidan3_rec = JSON.stringify(rec); } catch { } best(); carRec();
  L.push(`<h4>${CAR.name}の記録</h4>`); const mk = k => up[k] ? '<small>更新</small>' : ''; row('最速' + mk('time'), o.time ? tm(o.time) : '完走なし'); row('最少違反点数' + mk('pts'), o.pts !== undefined ? o.pts + '点' : '完走なし'); row('最高賠償額' + mk('yen'), yen(o.yen || 0));
  G.card = { title: '交通事故・違反 精算書', car: CAR.name, result: G.ok ? `${G.rank}着　${tm(t)}` : '完走できず', crashes: G.crashes, dead: G.dead, hurt: G.hurt, pts: G.pts, license: penalty(G.pts, G.hitrun), sum: yen(sum), yen: sum, runs: G.viol.get(RULE.hitrun[0])?.n || 0, loan: Z ? `残クレはあと${Z.n - 1}回` : '' };
  clearInterval(printing); let i = 0; const box = b.parentElement, add = () => { if (i >= L.length) { clearInterval(printing); printing = 0; return; } b.insertAdjacentHTML('beforeend', L[i++]); box.scrollTop = 1e5; sound.tick(); }; printing = setInterval(add, 120); box.onclick = () => { while (printing) add(); };
}
const recs = () => { try { return JSON.parse(localStorage.jidan3_rec || '{}'); } catch { return {}; } }, ms = x => `${x / 60 | 0}分${String(Math.floor(x % 60)).padStart(2, '0')}秒`;
function best() { const r = recs(), c = GARAGE.filter(c => r[c.k]?.time).sort((a, b) => r[a.k].time - r[b.k].time)[0]; $('best').textContent = c ? `最速 ${ms(r[c.k].time)}（${c.name}）` : ''; }
function carRec() { const o = recs()[CAR.k]; $('carR').textContent = o ? [o.time && `最速 ${ms(o.time)}`, o.pts !== undefined && `最少違反 ${o.pts}点`, o.yen && `最高賠償 ${yen(o.yen)}`].filter(Boolean).join('　') : 'この車の記録はまだありません'; }

function update(dt) {
  G.t += dt; if (G.bigT > 0 && (G.bigT -= dt) <= 0) big(''); if (G.noteT > 0 && (G.noteT -= dt) <= 0) $('note').textContent = ''; for (const li of [...$('log').children]) if ((li.t -= dt) < 0) li.remove();
  if (G.mode === 'pick') { P.s = 5474; return; }
  if (G.mode === 'title' || G.mode === 'how') { P.s = 800 + (G.t * 10) % 400; if (G.mode === 'how') tryOut(dt); return; }
  if (G.mode === 'count') { G.c -= dt; const n = Math.ceil(G.c); if (n !== G.ci && n < 4) { G.ci = n; big(n > 0 ? n : ''); sound.count(n <= 0); if (n <= 0) { sound.play(); G.mode = 'race'; } } sound.engine(3 + Math.abs(Math.sin(G.t * 5)) * 5); spawn(); flow(G.cars, 1, dt); flow(G.opp, -1, dt); return; }
  if (G.mode !== 'end' && G.mode !== 'result') { const o = Math.ceil(G.time); if (G.time > 0) G.race += dt; G.time -= dt; if (Math.ceil(G.time) !== o && G.time < 10 && G.time > 0) sound.low(); }
  const obs = [...all(), P]; crossing(dt); racers(dt, obs); if (CAR.police && !G.cop) sound.siren(G.mode === 'race' ? .4 : 0, G.t); if (G.mode !== 'crash') { spawn(); flow(G.cars, 1, dt); flow(G.opp, -1, dt); } police(dt, obs);
  if (G.mode === 'race') {
    drive(dt, obs); if (G.mode === 'race') { sound.engine(P.v); sound.road(P.v, P.off ? 2 : secAt(P.s).id === 'bypass' ? 1 : 0, P.s); needStep(dt); navi(dt); }
    if (G.ck < CHECKS.length && P.s > CHECKS[G.ck][0]) { G.time += ADD[G.ck]; big(`＋${ADD[G.ck]}秒`, 1.4); G.ck++; sound.check(); }
    if (G.mode !== 'race') return; if (P.s >= GOAL) return finish(true); if (G.time <= 0) { G.time = 0; return finish(false); }
  } else if (G.mode === 'crash') { crashStep(dt); if (G.time <= 0) { G.time = 0; if (G.mode === 'race') finish(false); } }
  else if (G.mode === 'aid' || G.mode === 'held') { P.v = 0; sound.engine(1, .6); if ((G.held -= dt) < 0) { if (G.mode === 'held') { endChase('取締りが終わった'); G.park.forEach(c => { if (c.off) c.off = 2; }); } G.mode = 'race'; } if (G.time <= 0) { G.time = 0; finish(false); } }
  else if (G.mode === 'end') { G.end += dt; P.v = Math.max(0, P.v - (G.ok ? 14 : 20) * dt); P.s += P.v * dt; P.yaw *= .9; sound.engine(P.v, P.v > 1 ? 1 : 0); if (G.end > 3.4) result(); }
  if (W.closing && Math.abs(P.s - RAIL) < 330) { G.ding = (G.ding || 0) - dt; if (G.ding < 0) { G.ding = .27; G.dk = !G.dk; sound.ding((1 - Math.abs(P.s - RAIL) / 330) * (G.mode === 'crash' ? .3 : 1), G.dk); } }
  const tr = G.cross.find(c => c.type === 'wagon'); sound.rumble(Math.max(W.over, tr && Math.abs(P.s - RAIL) < 160 ? clamp(1 - (Math.abs(tr.d) + Math.abs(P.s - RAIL)) / 190, 0, 1) : 0));
}

// ---- 描画 ----
const HY = { van: 1.12, kei: .98, sport: .68, suika: .5, bus: .95, tram: 1.1, loco: 1.8 };
function light(c, front, back, brake) {
  if (Math.abs(c.s - P.s) > 300) return; const n = .3 + W.nightK * .7, w = c.W / 2 - .25, hy = HY[c.type] || .76, cy = Math.cos(c.yaw || 0), sy = Math.sin(c.yaw || 0), pt = (f, x, y) => at(c.s + f * cy - x * sy, c.d + f * sy + x * cy, y, v);
  for (const k of [-1, 1]) { const x = k * w; if (back) { pt(-c.L / 2 - .1, x, hy); glow.add(v.x, v.y, v.z, brake ? 2.3 : 1.2, 1, .1, .06, n); } if (front && !(c === PL && !(k < 0 ? P.lampL : P.lampR))) { pt(c.L / 2 + .15, x, .75); const f = cy < 0 || c.vd ? 1 : .5; glow.add(v.x, v.y, v.z, f > .6 ? 2.7 : 1.2, 1, .93, .78, n * f); } }
  if (c.bd && c.blink && (G.t * 3 % 1) < .55) { pt(-c.L / 2, c.bd * (w + .1), .85); glow.add(v.x, v.y, v.z, 2, 1, .55, .05, 1); }
  if (c.type === 'police' && (c === G.cop || c === PL)) { const k = G.t * 5 % 2 | 0; pt(.1, k ? .5 : -.5, 1.65); glow.add(v.x, v.y, v.z, 7, 1, .08, .05, 1); }
  if (c.vd) return; const f = cy < 0 ? -1 : 1; flat(streak, c.s - f * (c.L / 2 + 2.4), c.d, c.W * 1.25, 5.4, col.setRGB(1, .08, .05).multiplyScalar((brake ? .45 : .14) * n)); flat(streak, c.s + f * (c.L / 2 + 5), c.d, c.W * 1.5, 11, col.setRGB(1, .9, .7).multiplyScalar(.3 * W.nightK));
}
function flat(im, s, d, w, l, c) { if (im.count >= im.max) return; const f = frame(s); e.set(Math.atan(f.sl), -f.th, 0); m4.compose(at(s, d, im.h, v), q.setFromEuler(e), sc.set(w, 1, l)); im.setMatrixAt(im.count, m4); im.setColorAt(im.count++, c); }
const place = (o, s, d, yaw, roll = 0, pitch = 0) => { at(s, d, bankY(s, d), o.position); const f = frame(s); o.rotation.set(Math.atan(f.sl) * Math.cos(yaw) + pitch, -f.th - yaw, roll); };
const camP = new THREE.Vector3(), camL = new THREE.Vector3(), PL = { type: 'kei', W: 1.48, L: 3.4 };
Object.assign(HY, { alph: 1.2, lvan: .86, coupe: .67 }); let fov = 62, tags = [], tagT = {};
function draw(dt) {
  const cr = G.mode === 'crash', vic = cr && ct > .2; if (cr && shot) return; glow.begin(); smoke.begin(); streak.count = blob.count = 0; const pk = G.mode === 'pick', ti = pk || G.mode === 'title' || G.mode === 'how', por = cam.aspect < 1; cam.up.set(0, 1, 0);
  if (pk) place(player, P.s, 0, G.t * .45); else if (!cr) place(player, P.s, ti ? -1.9 : P.d, P.yaw * 1.2, -P.yaw * .35, (P.brake ? -.025 : 0) + (P.off ? rnd(-.012, .012) : 0));
  for (const c of all()) { place(c.mesh, c.s, c.d, c.yaw || 0); if (!cr) { if (c.type !== 'wagon') light(c, 1, 1, c.blink || false); if (Math.abs(c.s - P.s) < 160 && !c.vd) flat(blob, c.s, c.d, c.W * 1.35, c.L * 1.18, col.setRGB(1, 1, 1)); } }
  const rt = vic ? ct - 1.2 : ct * .4; if (cr) C.render(rt, debMesh, smoke, glow); else { Object.assign(PL, { s: P.s, d: pk ? 0 : ti ? -1.9 : P.d, yaw: pk ? G.t * .45 : P.yaw, bd: G.sigO ? G.sig : 0, blink: G.sigO ? 1 : 0 }); light(PL, ti, 1, P.brake); if (G.sigO) { at(P.s - P.L / 2, P.d + G.sig * (P.W / 2 - .1), 1, v); glow.add(v.x, v.y, v.z, 1.9, 1, .55, .05, 1); } const n = (P.lampL ? .5 : 0) + (P.lampR ? .5 : 0); flat(streak, P.s + 13 + ext / 2, P.d + P.yaw * 9, 5, 22, col.setRGB(1, .92, .74).multiplyScalar((.05 + W.nightK * .42) * n)); if (!pk) flat(blob, P.s, ti ? -1.9 : P.d, P.W * 1.35, P.L * 1.18, col.setRGB(1, 1, 1)); }
  for (let i = sparks.length; i--;) { const [s, d, h, vs, vd, vh, t0, sv] = sparks[i], t = G.t - t0; if (t > .45) { sparks.splice(i, 1); continue; } at(s + (sv * .7 + vs) * t, d + vd * t, Math.max(.05, h + vh * t - 9 * t * t), v); glow.add(v.x, v.y, v.z, .42, 1, .65, .25, 1 - t * 2.1); }
  G.rivals.forEach((r, i) => { const m = tags[i], g = r.s - P.s; m.visible = !cr && !ti && g > 4 && g < 170; if (m.visible) { at(r.s, r.d, 2.5 + g * .02, m.position); m.scale.set(1.6 + g * .036, .8 + g * .018, 1); m.material.map = tagT[1 + G.rivals.filter(o => o.s > r.s).length]; } });
  // カメラ
  let want = 62;
  if (pk) { const r = P.L * .95 + (por ? 5.4 : 3.6); at(P.s + r, -1.6, 1.5 + tall * .6, camP); at(P.s, 0, por ? .2 : .55 + tall * .35, camL); want = por ? 62 : 48; }
  else if (ti) { const a = G.t * .08; at(P.s + 8 + ext + Math.sin(a) * 2, -5.6, 1.25, camP); at(P.s, por ? -1.9 : -.6, por ? -.4 : 1.3, camL); want = por ? 66 : 50; }
  else if (vic) {
    if (view.car) { const B = C.bodies[1]; C.pose(1, rt, v, q); v2.copy(view.dir).multiplyScalar(Math.abs(view.dir.x) > .7 ? B.W * .5 : B.L * (view.dir.z < 0 ? .3 : .4)).setY(B.H * (B.L > 9 ? .2 : .42)).applyQuaternion(q); camP.copy(v).add(v2); v2.copy(view.dir).setY(-.04).applyQuaternion(q); camL.copy(camP).add(v2); cam.up.set(0, 1, 0).applyQuaternion(q); fov = want = por ? 76 : 70; }
    else { camP.copy(view.p); C.pose(0, Math.max(-.5, rt), v, q); camL.copy(view.l).lerp(v, .35); fov = want = 58; }
  } else if (cr) { at(P.s - 7 - ext * .7, P.camD * .9 + P.d * .1, 2.7 + tall * 1.1, camP); at(P.s + 8, P.d, .9, camL); }
  else { P.camD += (P.d - P.camD) * Math.min(1, dt * 7); const bk = lerp(6.9, 6.1, P.v / BOOST) + (P.boost > 0 ? .5 : 0) + (por ? 1.4 : 0), low = secAt(P.s).id === 'guard'; at(Math.max(0, P.s - bk - ext * .75), P.camD * .96, Math.min(low ? 4.5 : 9, (por ? 3 : 2.5) + tall * 1.35), camP); at(P.s + 12, P.camD * .92 + P.yaw * 7, low ? 1.2 : .95, camL); want = 58 + 22 * Math.pow(P.v / BOOST, 2) + (P.boost > 0 ? 7 : 0); }
  fov += (want - fov) * Math.min(1, dt * 5); P.shake = Math.max(0, P.shake - dt * 1.9); const sh = (vic ? .02 : P.shake * P.shake * .45) + (cr || ti ? 0 : P.v / BOOST * .012 + (P.boost > 0 ? .014 : 0) + (P.off ? .06 : 0) + G.crashes * .003 * P.v / 40); cam.position.copy(camP).add(v.set(rnd(-sh, sh), rnd(-sh, sh), rnd(-sh, sh))); cam.lookAt(camL); if (!cr && !ti) cam.rotateZ(-P.yaw * .16);
  cam.fov = por && !vic ? Math.min(98, fov * 1.24) : fov; cam.updateProjectionMatrix(); W.update(dt, G.t, P.s, pk ? .4 : ti ? .2 : clamp(P.s / GOAL, 0, 1), cam, glow, smoke);
  glow.end(); smoke.end(); for (const m of [streak, blob]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } R.render(scene, cam);
  // 映像を静止させ、記録の写真にする
  // 記録写真：衝突直前の1枚を控えに撮り、衝突後に自車がよく写ったコマがあれば差し替える
  if (vic && A.photo !== 2) {
    v.copy(player.position); v.y += TYPES[CAR.k].H * .5; const f = v.distanceTo(cam.position) - P.L / 2; v.project(cam); const seen = v.z < 1 && Math.abs(v.x) < .6 && v.y < .6 && v.y > -.3;
    if (ct < 1.18 ? !A.photo && ((seen && f < 8) || ct > 1.1) : seen && ct > 1.3 && f > 2.5 && f < 13) { A.photo = ct < 1.18 ? 1 : 2; photo(); }
  }
  if (cr && ct >= A.at) {
    shot = true; if (!A.photo) photo(); if (!G.shot || A.sum > G.shotY) shareShot(); document.body.classList.remove('cam'); document.body.classList.add('docu');
    const I = A.items, mx = g => I.filter(i => i.g === g).reduce((t, i) => t + i.yen, 0); $('doc').querySelector('dl').innerHTML = [['発生日時', `2027年10月8日 ${clock().slice(0, 5)}`], ['発生場所', secAt(P.s).name], ['衝突時速度', `${C.kmh}km/h（制限${legal(secAt(P.s))}km/h）`], ['死者 / 負傷者', `${A.dead}名 / ${A.hurt}名`], ['人損', yen(mx('人損'))], ['物損', yen(mx('物損'))], ['損害額', yen(A.sum)]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(''); $('docN').textContent = `第${G.crashes}号`;
  }
}
// 投稿用の1枚。いちばん派手な瞬間を、道ばたの低い位置から撮り直す（書類が画面を覆っている間に描く）
function shareShot() {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), o = new THREE.Vector3(), Q = new THREE.Quaternion(), T = TYPES[CAR.k], y0 = frame(P.s).y, train = C.first && TYPES[C.first.type].m > 30; let best = -1e9, S = null;
  for (const t of [.12, .22, .34, .48, .64]) {
    C.pose(0, t, b, Q); const lift = clamp(b.y - y0 - T.H / 2, 0, 3); a.set(0, 1, 0).applyQuaternion(Q); const tilt = 1 - a.y, f = frame(P.s), rx = b.x - f.x, rz = b.z - f.z, s = P.s + rx * Math.sin(f.th) - rz * Math.cos(f.th), d = rx * Math.cos(f.th) + rz * Math.sin(f.th);
    for (const ds of [4.5, 7, 9.5, -6]) for (const side of [-1, 1]) for (const h of [.55, 1.5]) {
      const [l, r] = lim(s + ds), D = clamp(d + side * (3 + T.L * .35), l + .4, (secAt(s).id === 'bypass' ? .1 : r) - .4); at(s + ds, D, h, a); const dist = a.distanceTo(b), want = T.L * 1.05 + 2.6; let sc = lift * 5 + tilt * 9 - Math.abs(dist - want) * 3.2 + Math.random() * 2 + (ds > 0 ? 3 : 0) + (Math.abs(D - d) > 2 ? 3 : 0); const n = o.copy(b).sub(a).normalize().clone();
      for (let i = 1; i < C.bodies.length; i++) { C.pose(i, t, o, Q); const L = TYPES[C.bodies[i].type]; o.sub(a); const al = o.dot(n), off = o.addScaledVector(n, -al).length(); if (al > -L.L / 2 && al < dist - .5 && off < L.L * .34 + .9) sc -= 16; } if (sc > best) { best = sc; S = { t, p: a.clone(), l: b.clone() }; }
    }
  }
  const w = 1080, h = 608, ex = R.toneMappingExposure; R.setPixelRatio(1); R.setSize(w, h, false); R.toneMappingExposure = lerp(1.12, 1.9, W.nightK); glow.mat.uniforms.k.value = smoke.mat.uniforms.k.value = h * .8; glow.begin(); smoke.begin(); C.render(S.t, debMesh, smoke, glow);
  cam.up.set(0, 1, 0); cam.aspect = w / h; cam.fov = 46; cam.position.copy(S.p); cam.lookAt(S.l); cam.rotateZ(train ? 0 : .07); cam.updateProjectionMatrix(); W.update(0, G.t, P.s, clamp(P.s / GOAL, 0, 1), cam, glow, smoke); glow.end(); smoke.end(); streak.count = blob.count = 0; R.render(scene, cam);
  const c = G.shot = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(R.domElement, 0, 0); G.shotY = A.sum; R.toneMappingExposure = ex; resize();
}
function photo() { const p = $('photo'), w = R.domElement.width, h = R.domElement.height, k = Math.max(p.width / w, p.height / h); p.getContext('2d').drawImage(R.domElement, (p.width - w * k) / 2, (p.height - h * k) / 2, w * k, h * k); }
const set = (id, t) => { const o = $(id); if (o.textContent !== t) o.textContent = t; };
function hud() {
  if ($('hud').hidden) return; const t = Math.max(0, Math.ceil(G.time)); set('time', String(t)); $('time').className = t <= 10 ? 'low' : ''; set('rank', String(G.mode === 'end' && G.ok ? G.rank : 1 + G.rivals.filter(r => r.s > P.s).length)); if (G.mode === 'crash') return;
  set('bill', yen(G.total)); set('pts', G.pts + '点'); set('speed', String(Math.round(P.v * 3.6))); const L = legal(secAt(P.s)); set('limit', String(L)); $('limit').className = P.v * 3.6 > L + 1 ? 'over' : '';
}
function setup() {
  W = buildWorld(scene); glow = new Dots(1500, THREE.AdditiveBlending); smoke = new Dots(320, THREE.NormalBlending); scene.add(glow.mesh, smoke.mesh); glow.mesh.renderOrder = 5; smoke.mesh.renderOrder = 4;
  const soft = fn => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; fn(c.getContext('2d')); return new THREE.CanvasTexture(c); }, pl = new THREE.PlaneGeometry(1, 1); pl.rotateX(-Math.PI / 2);
  const mk = (tex, blending, h, max) => { const m = new THREE.InstancedMesh(pl, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }), max); m.max = max; m.h = h; m.count = 0; m.frustumCulled = false; scene.add(m); return m; }, rad = g => { const d = g.createRadialGradient(32, 32, 2, 32, 32, 32); g.setTransform(1, 0, 0, 2, 0, 0); return d; };
  streak = mk(soft(g => { const d = rad(g); g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64); d.addColorStop(0, '#fff'); d.addColorStop(.5, '#555'); d.addColorStop(1, '#000'); g.fillStyle = d; g.fillRect(0, 0, 64, 64); }), THREE.AdditiveBlending, .06, 130); blob = mk(soft(g => { const d = rad(g); d.addColorStop(0, 'rgba(0,0,0,.8)'); d.addColorStop(.6, 'rgba(0,0,0,.6)'); d.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = d; g.fillRect(0, 0, 64, 64); }), THREE.NormalBlending, .045, 60); blob.material.color.set('#000');
  const dm = new THREE.MeshStandardMaterial({ roughness: .5 }); debMesh = { box: new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), dm, 200), ball: new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.5, 1), dm, 20) }; for (const k in debMesh) { debMesh[k].count = 0; debMesh[k].frustumCulled = false; debMesh[k].castShadow = true; scene.add(debMesh[k]); }
  let sv = 'kei'; try { sv = localStorage.jidan3_car || sv; } catch { } setCar(Math.max(0, GARAGE.findIndex(c => c.k === sv)));
  for (const k of [1, 2, 3, 4]) { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d'); g.font = '700 34px "BIZ UDPGothic",sans-serif'; g.textAlign = 'center'; g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,.8)'; g.fillStyle = '#fff'; g.strokeText(k + '位', 64, 38); g.fillText(k + '位', 64, 38); g.beginPath(); g.moveTo(52, 46); g.lineTo(76, 46); g.lineTo(64, 60); g.fill(); tagT[k] = new THREE.CanvasTexture(c); tagT[k].colorSpace = THREE.SRGBColorSpace; }
  tags = [0, 1, 2].map(() => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagT[1], depthTest: false, fog: false, toneMapped: false })); s.visible = false; s.renderOrder = 9; scene.add(s); return s; });
  resize(); reset(); G.mode = 'title'; W.update(0, 0, 900, .25, cam, glow, smoke); const es = new THREE.Scene(), par = W.sky.parent; es.add(W.sky); W.sky.position.set(0, 0, 0); const pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(es, 0, .1, 3000).texture; par.add(W.sky);
}

// ---- 操作 ----
addEventListener('keydown', k => { input.keys[k.code] = true; if (/Arrow|Space/.test(k.code) && G.mode !== 'title' && G.mode !== 'result') k.preventDefault(); if (k.code === 'Escape') $('share').hidden = true; if (k.code === 'Enter' && $('share').hidden && !k.repeat && document.activeElement === document.body && !$('start').disabled) ({ title: pickCar, pick: howto, how: begin, result: begin })[G.mode]?.(); if (G.mode === 'pick' && /^Arrow(Left|Right)$/.test(k.code)) turn(k.code === 'ArrowRight' ? 1 : -1); }); addEventListener('keyup', k => { input.keys[k.code] = false; }); addEventListener('blur', () => { input.keys = {}; input.ptr.clear(); input.steer = 0; });
$('gl').addEventListener('pointerdown', p => { input.last[p.pointerId] = p.clientX; input.ptr.set(p.pointerId, p.clientX); if (input.ptr.size === 1) input.id = p.pointerId; });
addEventListener('pointermove', p => { if (input.ptr.has(p.pointerId)) input.last[p.pointerId] = p.clientX; if (p.pointerId !== input.id || !input.ptr.has(p.pointerId)) return; const R0 = clamp(innerWidth * .15, 48, 90); let a = input.ptr.get(p.pointerId), dx = p.clientX - a; if (Math.abs(dx) > R0) { a = p.clientX - Math.sign(dx) * R0; input.ptr.set(p.pointerId, a); dx = p.clientX - a; } input.steer = clamp(dx / R0, -1, 1); });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, p => { if (!input.ptr.delete(p.pointerId)) return; if (p.pointerId === input.id) { input.steer = 0; input.id = input.ptr.keys().next().value; if (input.id !== undefined) input.ptr.set(input.id, input.last[input.id]); } });
$('start').onclick = $('swap').onclick = b => { b.currentTarget.blur(); pickCar(); }; $('shareB').onclick = b => { b.currentTarget.blur(); while (printing) document.querySelector('.paper').click(); if (!G.shot) draw(0); openCard({ ...G.card, photo: G.shot || R.domElement }); }; $('take').onclick = b => { b.currentTarget.blur(); howto(); }; $('prev').onclick = b => { b.currentTarget.blur(); turn(-1); }; $('next').onclick = b => { b.currentTarget.blur(); turn(1); }; $('go').onclick = $('again').onclick = b => { b.currentTarget.blur(); begin(); }; $('mute').onclick = b => { sound.mute(!sound.muted); b.currentTarget.textContent = sound.muted ? '音 切' : '音 入'; b.currentTarget.blur(); }; document.addEventListener('visibilitychange', () => sound.pause(document.hidden)); document.addEventListener('contextmenu', c => { if (c.target.id !== 'shareI') c.preventDefault(); });

// ---- ループ ----
let last = 0, fc = 0, ft = 0; const step = dt => { update(dt); hud(); };
function loop(t) {
  requestAnimationFrame(loop); const raw = (t - last) / 1000; last = t; if (raw > .5) return; const dt = Math.min(raw, .1), n = Math.max(1, Math.round(dt * 60)); for (let i = 0; i < n; i++) step(dt / n); draw(dt);
  if (G.mode === 'title' || G.mode === 'how' || G.mode === 'pick') return; fc++; ft += raw; if (ft > 2) { const f = fc / ft; G.fps = f; if (G.trial) { if (f < G.trial.f * 1.12) { dpr = G.trial.d; G.lock = 1; resize(); } G.trial = 0; } else if (!G.lock && f < 48 && dpr > .8) { G.trial = { f, d: dpr }; dpr = Math.max(.8, dpr * .75); resize(); } else if (!G.lock && f < 40 && R.shadowMap.enabled) { R.shadowMap.enabled = false; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); } fc = ft = 0; }
}
(async () => {
  try { await Promise.race([Promise.all(['700 40px "BIZ UDPGothic"', '800 40px "Shippori Mincho B1"', '600 40px "Saira Condensed"'].map(f => document.fonts.load(f, '示談ドライブ汐見駅源スナック美波立飲角丸福千代餃子一番星夜間飛行純喫茶質大黒屋薬時計眼鏡歯科麻雀白樺学習塾不動産銀行書店食堂携帯買取占焼肉牛若寿司浜千鳥整体第三埠頭出口制限速度落自動取締機設置路線通過点工業地帯湾岸冷蔵北都引越東運輸位123'))), new Promise(r => setTimeout(r, 4000))]); } catch { }
  setup(); best(); setupCard(); $('start').disabled = false; $('start').textContent = '出発する'; requestAnimationFrame(t => { last = t; loop(t); });
  window.__g = { setCar, GARAGE, G, P, R, W, input, begin, step, draw, chase, get ct() { return ct; }, get C() { return C; }, get A() { return A; }, get train() { return train; }, hit(type = 'sedan', dv = 22, head) { const c = put(head ? G.opp : G.cars, type, P.s + (TYPES[type].L + P.L) / 2, P.d, P.v - dv); if (head) c.yaw = Math.PI; crash(c, dv, 0); } };
})();
