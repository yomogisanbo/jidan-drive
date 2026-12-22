// 事故の物理。衝突した瞬間に数秒先まで計算して記録し、生映像とリプレイの両方をその記録から描く。
import * as THREE from 'three';
import { frame, at, lim, bankY, secAt, clamp } from './world.js';
import { TYPES } from './cars.js';

const H = 1 / 60, STEPS = 230, G = 13;
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), r1 = new THREE.Vector3(), r2 = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3();
const rnd = (x, y) => x + Math.random() * (y - x);

class Body {
  constructor(o) {
    Object.assign(this, o); const T = TYPES[o.type]; this.L = T.L; this.W = T.W; this.H = T.H; this.m = T.m; this.I = T.m * (T.L * T.L * .55 + T.W * T.W) / 9;
    this.p = new THREE.Vector3(o.d, T.H / 2, -o.s); this.v = new THREE.Vector3(o.vd || 0, 0, -o.vel); this.w = new THREE.Vector3(); this.q = new THREE.Quaternion().setFromAxisAngle(UP, o.yaw || 0);
    this.live = false; this.rail = 0; this.rec = new Float32Array((STEPS + 1) * 7);
    const k = Math.max(2, Math.round(T.L / T.W)); this.sph = []; for (let i = 0; i < k; i++) this.sph.push((i / (k - 1) - .5) * (T.L - T.W)); this.r = T.W / 2 + .06;
  }
  save(i) { const r = this.rec, k = i * 7; r[k] = this.p.x; r[k + 1] = this.p.y; r[k + 2] = this.p.z; r[k + 3] = this.q.x; r[k + 4] = this.q.y; r[k + 5] = this.q.z; r[k + 6] = this.q.w; }
  at(r, o) { return o.copy(this.w).cross(r).add(this.v); }
  hit(r, nn, j) { this.v.addScaledVector(nn, j / this.m); c.copy(r).cross(nn).multiplyScalar(j / this.I); this.w.add(c); }
  // 面との接触
  plane(r, nn, pen, e, mu) {
    this.at(r, a); const vn = a.dot(nn); this.p.addScaledVector(nn, pen * .45); if (vn >= 0) return 0;
    const k = 1 / this.m + b.copy(r).cross(nn).lengthSq() / this.I, j = -(1 + (vn < -1.5 ? e : 0)) * vn / k; this.hit(r, nn, j);
    a.addScaledVector(nn, -vn); const t = a.length(); if (t > .01) { a.multiplyScalar(-1 / t); const kt = 1 / this.m + b.copy(r).cross(a).lengthSq() / this.I; const f = a.clone(); this.hit(r, f, Math.min(mu * j, t / kt)); }
    return -vn;
  }
  step() {
    if (!this.live) { if (this.brake) this.v.z = Math.min(0, this.v.z + 7 * H); this.p.addScaledVector(this.v, H); return; }
    this.v.y -= G * H; this.w.multiplyScalar(.994); this.w.clampLength(0, 13); this.p.addScaledVector(this.v, H);
    const l = this.w.length(); if (l > 1e-4) this.q.premultiply(q.setFromAxisAngle(c.copy(this.w).multiplyScalar(1 / l), l * H)).normalize();
    for (let i = 0; i < 8; i++) {
      r1.set((i & 1 ? .5 : -.5) * this.W, (i & 2 ? .5 : -.5) * this.H, (i & 4 ? .5 : -.5) * this.L).applyQuaternion(this.q);
      const gy = bankY(-this.p.z - r1.z, this.p.x + r1.x), y = this.p.y + r1.y - gy; if (y < 0) { const g = this.plane(r1, n.set(0, 1, 0), -y, .32, .42); if (g > 5) this.C.marks.push([this.C.i, this.p.x + r1.x, .1, this.p.z + r1.z, g]); }
      if (this.vd || this.m > 30 || secAt(-this.p.z).edge === 'grass') continue; const by = secAt(-this.p.z).id === 'bypass', [l0, r0] = lim(-this.p.z), left = by && this.d > 2 ? 2.1 : l0, right = by && this.d > 2 ? 9.5 : r0, x = this.p.x + r1.x;
      if (x < left) { if (this.plane(r1, n.set(1, 0, 0), left - x, .35, .3) > 3) { this.rail++; this.C.marks.push([this.C.i, left + .1, Math.max(.2, this.p.y + r1.y), this.p.z + r1.z, 9]); } }
      else if (x > right) { if (this.plane(r1, n.set(-1, 0, 0), x - right, .35, .3) > 3) { this.rail++; this.C.marks.push([this.C.i, right - .1, Math.max(.2, this.p.y + r1.y), this.p.z + r1.z, 9]); } }
    }
  }
}

export class Crash {
  // cars[0] が自車。{type,s,d,vel,yaw,ref}
  constructor(cars, dv, wall) {
    this.marks = []; this.i = 0; this.dv = dv; this.s = cars[0].s; this.d = cars[0].d;
    this.bodies = cars.map(o => { const x = new Body(o); x.C = this; return x; });
    const P = this.bodies[0]; P.live = true;
    const side = wall ? -wall : Math.sign(P.p.x - (this.bodies[1]?.p.x ?? 0)) || 1;
    const hv = clamp(dv / 26, .35, 1.5) / Math.max(1, Math.pow(P.m, .55)); P.v.y += 1.2 + 2.5 * hv; P.v.x += side * rnd(1, 3); P.w.set(-rnd(.6, 2) * hv, side * -rnd(1.6, 3.6), side * rnd(1.2, 4) * hv);
    if (wall) P.v.z *= .72; if (secAt(this.s).edge === 'grass' && wall) { P.v.x = wall * 9; P.v.y = 3; P.w.set(-.6, -wall, -wall * 3); }
    this.bodies.slice(1).forEach(x => { x.brake = x.s < P.s && x.vel > 0 && !x.vd; });
    this.first = !wall && this.bodies[1]; if (this.first) { this.first.live = true; }
    // 破片
    this.deb = []; const put = (kind, col, x, y, z, vx, vy, vz, s) => this.deb.push({ kind, col, x, y, z, vx, vy, vz, s, r: rnd(-9, 9), rr: rnd(-9, 9), rec: new Float32Array((STEPS + 1) * 3), t0: 0 });
    this.put = put; this.shatter(P, 34, ['#cfd8e0', '#b9bcc0', '#22252c', '#e6e8ea']);
    if (TYPES[P.type].cargo) this.spill(P); if (this.first) this.spill(this.first);
    for (let i = 0; i <= STEPS; i++) { this.i = i; this.step(); }
    this.touched = this.bodies.filter(x => x.live).slice(1); this.rails = Math.min(9, this.bodies.reduce((t, x) => t + (x.live ? Math.ceil(x.rail / 6) : 0), 0));
  }
  shatter(B, k, cols) { for (let i = 0; i < k; i++) this.put('box', cols[i % cols.length], B.p.x + rnd(-.8, .8), rnd(.4, 1.6), B.p.z + rnd(-1.6, .6), rnd(-5, 5), rnd(1, 6), B.v.z * rnd(.4, 1.1), [rnd(.03, .2), rnd(.02, .08), rnd(.03, .26)]); }
  spill(B) {
    B.spilt = 1; this.shatter(B, 14, ['#8c1a16', '#aeb6be', '#30343c']); const k = TYPES[B.type].cargo?.kind; if (!k) return;
    const N = k === 'box' ? 16 : k === 'tuna' ? 20 : 46;
    for (let i = 0; i < N; i++) {
      const col = { suika: i % 3 ? '#1f7a34' : '#145225', tuna: i % 2 ? '#5d6f86' : '#32425a', paper: '#ffffff', box: ['#8b6f4c', '#76603f', '#9a8260'][i % 3] }[k];
      const s = { suika: [.42, .42, .42], tuna: [.5, .55, 1.9], paper: [.3, .3, .3], box: [.55, .42, .65] }[k];
      this.put(k === 'box' || k === 'paper' ? 'box' : 'ball', col, B.p.x + rnd(-.9, .9), rnd(1, B.H), B.p.z + rnd(-1, B.L / 2), rnd(-6, 6), rnd(1.5, 6), B.v.z * rnd(.5, 1.05), s);
    }
  }
  step() {
    const { bodies: Bs, i } = this;
    for (const x of Bs) { x.save(i); x.step(); }
    for (let p = 0; p < Bs.length; p++) for (let o = p + 1; o < Bs.length; o++) {
      const A = Bs[p], B = Bs[o]; if (!A.live && !B.live) continue; if (A.p.distanceTo(B.p) > (A.L + B.L) / 2 + 1.5) continue;
      for (const x of A.sph) for (const y of B.sph) {
        r1.set(0, 0, x).applyQuaternion(A.q); r2.set(0, 0, y).applyQuaternion(B.q);
        n.copy(B.p).add(r2).sub(A.p).sub(r1); const ds = n.length(), pen = A.r + B.r - ds; if (pen <= 0 || ds < .01) continue; n.multiplyScalar(1 / ds);
        r1.addScaledVector(n, A.r); r2.addScaledVector(n, -B.r);
        A.at(r1, a); B.at(r2, b); const vn = b.sub(a).dot(n), im = 1 / (A.m + B.m);
        A.p.addScaledVector(n, -pen * .4 * B.m * im); B.p.addScaledVector(n, pen * .4 * A.m * im); if (vn >= 0) continue;
        const k = 1 / A.m + 1 / B.m + b.copy(r1).cross(n).lengthSq() / A.I + a.copy(r2).cross(n).lengthSq() / B.I, j = -1.35 * vn / k;
        if (vn < -4) { this.marks.push([i, A.p.x + r1.x, A.p.y + r1.y, A.p.z + r1.z, -vn]); if (!B.live) { B.v.y += rnd(1, 3); B.w.y += rnd(-3, 3); } }
        A.live = B.live = true; const nn = n.clone(); A.hit(r1, nn, -j); B.hit(r2, nn, j);
        if (!B.spilt && vn < -5 && B !== Bs[0]) { const st = this.deb.length; this.spill(B); for (let z = st; z < this.deb.length; z++) this.deb[z].t0 = i; }
      }
    }
    for (const x of this.deb) {
      if (x.t0 <= i) { x.vy -= G * H; x.x += x.vx * H; x.y += x.vy * H; x.z += x.vz * H; const f = x.s[1] / 2 + bankY(-x.z, x.x); if (x.y < f) { x.y = f; x.vy = Math.abs(x.vy) * .42; x.vx *= .82; x.vz *= .82; x.r *= .8; }  }
      x.rec[i * 3] = x.x; x.rec[i * 3 + 1] = x.y; x.rec[i * 3 + 2] = x.z;
    }
  }
  pos(k, t, out) { const B = this.bodies[k], i = clamp(Math.round(t / H), 0, STEPS) * 7; return at(-B.rec[i + 2], B.rec[i], B.rec[i + 1], out); }
  // k番目の車体の中心と向き（t<0 は衝突前）
  pose(k, t, p, o) {
    const B = this.bodies[k], f = clamp(t / H, 0, STEPS - .001), i = f | 0, u = f - i, r = B.rec, j = i * 7, L = z => r[j + z] + (r[j + 7 + z] - r[j + z]) * u, pre = Math.min(0, t), s = -(L(2) - pre * B.vel);
    at(s, L(0) + pre * (B.vd || 0), L(1), p); q.set(r[j + 3], r[j + 4], r[j + 5], r[j + 6]); qy.set(r[j + 10], r[j + 11], r[j + 12], r[j + 13]); q.slerp(qy, u); o.setFromAxisAngle(UP, -frame(s).th).multiply(q);
  }
  render(t, meshes, smoke, glow) {
    const f = clamp(t / H, 0, STEPS - .001), i = f | 0, u = f - i, pre = Math.min(0, t);
    this.bodies.forEach(B => {
      const r = B.rec, k = i * 7, o = B.ref.mesh, L = z => r[k + z] + (r[k + 7 + z] - r[k + z]) * u;
      const s = -(L(2) + pre * -B.vel * 1); q.set(r[k + 3], r[k + 4], r[k + 5], r[k + 6]); qy.set(r[k + 10], r[k + 11], r[k + 12], r[k + 13]); q.slerp(qy, u);
      a.set(0, -B.H / 2, 0).applyQuaternion(q); at(s, L(0) + pre * (B.vd || 0) + a.x, L(1) + a.y, o.position); o.position.addScaledVector(b.set(-Math.sin(frame(s).th), 0, Math.cos(frame(s).th)), a.z);
      o.quaternion.setFromAxisAngle(UP, -frame(s).th).multiply(q);
    });
    // 破片
    const cnt = { box: 0, ball: 0 };
    for (const x of this.deb) {
      if (t < 0 || x.t0 > i) continue; const im = meshes[x.kind]; if (cnt[x.kind] >= im.instanceMatrix.count) continue; const k = i * 3, tt = t - x.t0 * H;
      at(-x.rec[k + 2], x.rec[k], x.rec[k + 1], a); q.setFromEuler(new THREE.Euler(tt * x.r, tt * x.rr, 0)); m4.compose(a, q, sc.set(...x.s)); im.setMatrixAt(cnt[x.kind], m4); im.setColorAt(cnt[x.kind]++, x.C ??= new THREE.Color(x.col));
    }
    for (const k in cnt) { meshes[k].count = cnt[k]; meshes[k].instanceMatrix.needsUpdate = true; if (meshes[k].instanceColor) meshes[k].instanceColor.needsUpdate = true; }
    // 火花・煙・炎
    let nn = 0; for (const [mi, x, y, z, g] of this.marks) {
      const tt = t - mi * H; if (tt < 0 || tt > 1.6 || nn++ > 60) continue;
      if (tt < .5) for (let j = 0; j < 5; j++) { const h1 = Math.sin(mi * 7.1 + j * 3.3), h2 = Math.cos(mi * 3.7 + j * 5.1); at(-z + h2 * 7 * tt + 9 * tt, x + h1 * 6 * tt, Math.max(.05, y + (3 + j) * tt - 8 * tt * tt), a); glow.add(a.x, a.y, a.z, .55, 1, .62, .2, 1 - tt * 2); }
      if (g > 8 && nn % 3 === 0) { at(-z + 4 * tt, x, y + 1.6 * tt, a); smoke.add(a.x, a.y, a.z, 1.4 + tt * 3.4, .32, .31, .34, .4 * (1 - tt / 1.6)); }
    }
    if (this.dv > 30 && t > 0 && t < 2.6) for (let j = 0; j < 16; j++) {
      const tt = t - j * .035; if (tt < 0) continue; const h1 = Math.sin(j * 12.9), h2 = Math.cos(j * 7.7), k = Math.min(1, tt * 3);
      at(this.s + 2 + h2 * 3 * k + tt * 5, this.d + h1 * 2.6 * k, .8 + tt * (2.2 + h1), a); smoke.add(a.x, a.y, a.z, 2 + tt * 5, .1, .09, .1, .42 * Math.max(0, 1 - tt / 2.4));
      if (tt < .9) { const u = 1 - tt / .9; smoke.add(a.x, a.y, a.z, 2.2 + tt * 4.5, 1, .16 + .42 * u, .03 + .12 * u, .8 * u); if (tt < .4) smoke.add(a.x, a.y + .2, a.z, 1.5 + tt * 3, 1, .93, .55, .9 * (1 - tt / .4)); }
      if (j === 0) glow.add(a.x, a.y, a.z, 11 * Math.max(0, 1 - tt), 1, .5, .15, .7);
    }
  }
}
