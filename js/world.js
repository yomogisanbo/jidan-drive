// コースと街並み。座標は「s＝道なりの距離, d＝横位置（中央線が0、右が＋）, h＝路面からの高さ」。左側通行。
import * as THREE from 'three';

export const START = 60, GOAL = 6000, LEN = 6560, DS = 2;
// own/opp：[外側の車線, 内側の車線]（1車線なら同じ値）。l/r：走れる範囲。limit：制限速度
export const SEC = [
  { id: 'danchi', name: '緑ヶ丘団地', s0: 0, s1: 700, l: -4.4, r: 4.4, own: [-1.9, -1.9], opp: [1.9, 1.9], limit: 40, v: 13, gap: [80, 140], ogap: [80, 150], edge: 'rail' },
  { id: 'ekimae', name: '汐見駅前', s0: 700, s1: 1700, l: -7.4, r: 7.4, own: [-5.3, -1.9], opp: [5.3, 1.9], limit: 50, v: 15, gap: [36, 66], ogap: [36, 70], edge: 'rail' },
  { id: 'guard', name: '汐見ガード下', s0: 1700, s1: 2250, l: -3.8, r: 3.8, own: [-1.8, -1.8], opp: [1.8, 1.8], limit: 30, v: 12, gap: [80, 130], ogap: [85, 150], edge: 'shop' },
  { id: 'teibo', name: '汐見川堤防', s0: 2250, s1: 3250, l: -6.2, r: 6.2, own: [-1.8, -1.8], opp: [1.8, 1.8], limit: 40, v: 17, gap: [80, 140], ogap: [80, 150], edge: 'grass' },
  { id: 'kojo', name: '臨海工業地帯', s0: 3250, s1: 4250, l: -7.4, r: 7.4, own: [-5.3, -1.9], opp: [5.3, 1.9], limit: 50, v: 16, gap: [44, 78], ogap: [44, 80], edge: 'rail' },
  { id: 'bypass', name: '臨海バイパス', s0: 4250, s1: 5100, l: -8.2, r: .1, own: [-5.5, -1.9], opp: [7.7, 4.1], limit: 80, v: 22, gap: [28, 48], ogap: [28, 55], edge: 'conc' },
  { id: 'port', name: '第三コンテナ埠頭', s0: 5100, s1: LEN, l: -7, r: 7, own: [-2.6, -2.6], opp: [2.6, 2.6], limit: 30, v: 13, gap: [90, 150], ogap: [90, 160], edge: 'cont' },
];
export const secAt = s => SEC.find(x => s < x.s1) || SEC[6];
export const SIGNALS = [950, 1180], RAIL = 3560, CAMS = [2920, 4720, 5560], COPS = [1080, 3930, 4440];
export const TURNS = [[1340, 1], [2230, -1], [3770, 1], [5380, -1], [5720, 1]];
export const CHECKS = [[1700, 'ガード下'], [3250, '工業地帯'], [4250, 'バイパス'], [5100, '埠頭']];

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// [長さ, 曲率, 勾配]
const K = Math.PI / 80, SEG = [
  [120, 0, -.02], [140, .006, -.06], [140, -.007, -.07], [120, 0, -.05], [180, .003, -.025],
  [620, 0, 0], [40, K, 0], [340, 0, 0],
  [300, 0, 0], [80, .004, 0], [130, 0, 0], [40, -K, 0],
  [70, 0, .085], [180, -.0035, 0], [200, .0045, 0], [180, -.005, 0], [180, .004, 0], [120, 0, 0], [70, 0, -.085],
  [500, 0, 0], [40, K, 0], [460, 0, 0],
  [100, 0, .09], [250, -.0022, 0], [250, .003, 0], [150, 0, 0], [100, 0, -.09],
  [260, 0, 0], [40, -K, 0], [300, 0, 0], [40, K, 0], [820, 0, 0],
];
const N = Math.ceil(LEN / DS) + 2, F32 = () => new Float32Array(N);
const X = F32(), Y = F32(), Z = F32(), TH = F32(), SL = F32(), CU = F32(), LL = F32(), RR = F32(), OW = [F32(), F32()], OP = [F32(), F32()];
{
  const rc = [], rs = []; for (const [l, c, g] of SEG) for (let i = 0; i < l / DS; i++) { rc.push(c); rs.push(g); }
  while (rc.length < N) { rc.push(0); rs.push(0); }
  const blur = (f, i, r) => { let t = 0; for (let k = -r; k <= r; k++) t += f(clamp(i + k, 0, N - 1)); return t / (2 * r + 1); };
  const S = Array.from({ length: N }, (_, k) => secAt(k * DS)); let x = 0, y = 0, z = 0, th = 0;
  for (let i = 0; i < N; i++) {
    CU[i] = blur(k => rc[k], i, 5); SL[i] = blur(k => rs[k], i, 14);
    LL[i] = blur(k => S[k].l, i, 9); RR[i] = blur(k => S[k].r, i, 9); for (const q of [0, 1]) { OW[q][i] = blur(k => S[k].own[q], i, 9); OP[q][i] = blur(k => S[k].opp[q], i, 9); }
    X[i] = x; Y[i] = y; Z[i] = z; TH[i] = th; x += Math.sin(th) * DS; z -= Math.cos(th) * DS; y += SL[i] * DS; th += CU[i] * DS;
  }
  const y0 = Y[1000 / DS]; for (let i = 0; i < N; i++) Y[i] -= y0;
  for (let i = 0; i < N; i++) if (i * DS > 720 && Math.abs(Y[i]) < .3) Y[i] = 0;
}
const F = { x: 0, y: 0, z: 0, th: 0, sl: 0, cu: 0 };
export function frame(s) {
  const f = clamp(s / DS, 0, N - 2), i = f | 0, t = f - i;
  F.x = lerp(X[i], X[i + 1], t); F.y = lerp(Y[i], Y[i + 1], t); F.z = lerp(Z[i], Z[i + 1], t); F.th = lerp(TH[i], TH[i + 1], t); F.sl = SL[i]; F.cu = CU[i]; return F;
}
export function at(s, d, h, v) { const f = frame(s); return v.set(f.x + Math.cos(f.th) * d, f.y + h, f.z + Math.sin(f.th) * d); }
const ix = s => clamp(Math.round(s / DS), 0, N - 1);
export const lim = s => [LL[ix(s)], RR[ix(s)]];
export const laneD = (s, k, dir) => (dir > 0 ? OW : OP)[k][ix(s)];
export const cuAt = s => CU[ix(s)];
export const bankY = (s, d) => { if (secAt(s).edge !== 'grass') return 0; const o = Math.abs(d) - 6.4; return o > 0 ? -Math.min(o * .45, Math.max(0, Y[ix(s)])) : 0; };

export function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// prof(s) は [横位置, 高さ, u] の並びを返す
function ribbon(s0, s1, prof, vLen = 20, step = 4) {
  const n = Math.max(1, Math.ceil((s1 - s0) / step)), pos = [], uv = [], idx = [], v = new THREE.Vector3(); let m = 0;
  for (let i = 0; i <= n; i++) { const s = lerp(s0, s1, i / n), p = prof(s); m = p.length; p.forEach(([d, h, u]) => { at(s, d, h, v); pos.push(v.x, v.y, v.z); uv.push(u ?? 0, s / vLen); }); }
  for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + 1, c = a + m, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// 動かない小物を、色つきの箱や筒としてまとめる
class Batch {
  constructor(mat) { this.mat = mat; this.c = new Map(); this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.p = new THREE.Vector3(); this.k = new THREE.Color(); this.nm = new THREE.Matrix3(); }
  geo(g, s, pos, yaw, col, rz, sc) {
    const key = Math.floor(s / 260); if (!this.c.has(key)) this.c.set(key, [[], [], []]); const [P, NN, Cc] = this.c.get(key);
    this.m.compose(pos, this.q.setFromEuler(this.e.set(0, yaw, rz)), sc); this.nm.getNormalMatrix(this.m); this.k.set(col); const a = g.attributes.position, b = g.attributes.normal, v = this.p;
    for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(this.m); P.push(v.x, v.y, v.z); v.fromBufferAttribute(b, i).applyMatrix3(this.nm).normalize(); NN.push(v.x, v.y, v.z); Cc.push(this.k.r, this.k.g, this.k.b); }
  }
  flush(scene) { for (const [P, NN, Cc] of this.c.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(NN, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); scene.add(new THREE.Mesh(g, this.mat)); } this.c.clear(); }
}

// 光の粒と煙をまとめて描く
export class Dots {
  constructor(max, blending) {
    this.max = max; this.n = 0;
    this.p = new Float32Array(max * 3); this.c = new Float32Array(max * 4); this.z = new Float32Array(max);
    const g = this.g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('col', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.z, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending, uniforms: { k: { value: 600 } },
      vertexShader: 'attribute vec4 col;attribute float size;uniform float k;varying vec4 c;void main(){c=col;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(size*k/max(.5,-m.z),420.);}',
      fragmentShader: blending === THREE.AdditiveBlending
        ? 'varying vec4 c;void main(){float r=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-r),2.4)+.9*smoothstep(.24,.08,r);gl_FragColor=vec4(c.rgb*a*c.a,1.);}'
        : 'varying vec4 c;void main(){float r=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,.15,r);gl_FragColor=vec4(c.rgb,a*c.a);}',
    });
    this.mesh = new THREE.Points(g, this.mat); this.mesh.frustumCulled = false;
  }
  begin() { this.n = 0; }
  add(x, y, z, size, r, g, b, a = 1) {
    if (this.n >= this.max) return; const i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.z[i] = size;
    this.c[i * 4] = r; this.c[i * 4 + 1] = g; this.c[i * 4 + 2] = b; this.c[i * 4 + 3] = a;
  }
  end() { this.g.setDrawRange(0, this.n); for (const k of ['position', 'col', 'size']) this.g.attributes[k].needsUpdate = true; }
}

const C = h => new THREE.Color(h);
const DAY = { top: C('#35618f'), mid: C('#94abb9'), hor: C('#e3c79a'), sun: C('#ffe0b0'), amb: 1.35, dir: 2.5, gnd: C('#5a5d58') };
const DUSK = { top: C('#1d2a40'), mid: C('#5a5a6c'), hor: C('#c07d4c'), sun: C('#e0935a'), amb: 1.0, dir: 1.7, gnd: C('#32333a') };
const NIGHT = { top: C('#04070d'), mid: C('#10161f'), hor: C('#2f2a2c'), sun: C('#8f9cff'), amb: .75, dir: .55, gnd: C('#15181f') };
const JP = '"BIZ UDPGothic","Yu Gothic",sans-serif';

export function buildWorld(scene) {
  const R = rng(20271008), W = { lamps: [], sig: [], cams: [], boards: [], stacks: [], bell: [], gates: [], ltrain: [], over: 0 };
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), m4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3();
  const skyU = { top: { value: C(0) }, mid: { value: C(0) }, hor: { value: C(0) }, sun: { value: C(0) }, dir: { value: new THREE.Vector3(-.35, .09, -1).normalize() }, cloud: { value: 0 }, t: { value: 0 }, flash: { value: 0 }, night: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform vec3 top,mid,hor,sun,dir;uniform float cloud,t,flash,night;varying vec3 p;
      float h(vec2 a){return fract(sin(dot(a,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 a){vec2 i=floor(a),f=fract(a);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      float fb(vec2 a){float s=0.,k=.5;for(int i=0;i<4;i++){s+=k*n(a);a=a*2.03+7.1;k*=.5;}return s;}
      void main(){vec3 d=normalize(p);float y=max(d.y,0.);
        vec3 c=mix(hor,mid,smoothstep(0.,.17,y));c=mix(c,top,smoothstep(.12,.6,y));
        float s=max(dot(d,dir),0.);float clr=1.-cloud*.95;
        c+=sun*(pow(s,900.)*7.+pow(s,24.)*.55+pow(s,5.)*.22)*clr*(1.-night*.9);
        vec2 u=d.xz/(d.y+.12)*1.3+vec2(t*.006,t*.002);float f=fb(u);
        float a=smoothstep(mix(.52,.22,cloud),mix(.82,.62,cloud),f)*smoothstep(0.,.12,d.y);
        vec3 cc=mix(mix(mid*1.15+sun*.25*clr,top*.75,smoothstep(.45,.8,f)),mid*.62,cloud*.7);
        c=mix(c,cc,a*mix(.75,.95,cloud));
        c+=step(.9975,h(floor(d.xz/(d.y+.3)*170.)))*night*(1.-a)*(1.-cloud)*smoothstep(.1,.4,y);
        c+=flash*vec3(.75,.8,1.)*(.35+f);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
  scene.fog = new THREE.Fog(0xffffff, 60, 720);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1), sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.002; sun.shadow.normalBias = .05; Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 46, bottom: -22, near: 1, far: 140 }); scene.add(hemi, sun, sun.target);

  const lam = o => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, ...o });
  const solid = new Batch(new THREE.MeshLambertMaterial({ vertexColors: true })), lit = new Batch(new THREE.MeshBasicMaterial({ vertexColors: true }));
  const BX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), CY = new THREE.CylinderGeometry(.5, .5, 1, 10).toNonIndexed(), CN = new THREE.ConeGeometry(.5, 1, 6).toNonIndexed(), SP = new THREE.IcosahedronGeometry(.5, 1);
  // 道に沿って置く：w=横, h=高さ, l=奥行き。y は底の高さ
  const box = (s, d, y, w, h, l, col, B = solid, rz = 0) => B.geo(BX, s, at(s, d, y + h / 2, v), -frame(s).th, col, rz, sc.set(w, h, l));
  const shape = (G, s, d, y, w, h, l, col, B = solid) => B.geo(G, s, at(s, d, y + h / 2, v), 0, col, 0, sc.set(w, h, l));
  const add = (g, m, sh) => { const o = new THREE.Mesh(g, m); o.receiveShadow = !!sh; scene.add(o); return o; };
  const lamp = (s, d, h, size, r, g, b) => { at(s, d, h, v); W.lamps.push([s, v.x, v.y, v.z, size, r, g, b]); };
  const roadY = s => frame(s).y;
  // 道路に重ならない場所か
  const pts = []; for (let s = 0; s < LEN; s += 9) { const f = frame(s), S = secAt(s), r = S.id === 'bypass' ? 10 : S.r, m = (S.l + r) / 2; pts.push(f.x + Math.cos(f.th) * m, f.z + Math.sin(f.th) * m, r - m); }
  const clear = (x, z, r) => { for (let i = 0; i < pts.length; i += 3) { const dx = pts[i] - x, dz = pts[i + 1] - z, k = r + pts[i + 2] + 1.6; if (dx * dx + dz * dz < k * k) return false; } return true; };

  // ---- 路面 ----
  const roadTex = (S, base, lines) => canvasTex(512, 1024, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < 8000; i++) { const k = 40 + R() * 60 | 0; g.fillStyle = `rgba(${k},${k},${k + 5},.3)`; g.fillRect(R() * w, R() * h, 2, 2 + R() * 5); } for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(25,25,30,.24)'; g.fillRect(R() * w, R() * h, 30 + R() * 90, 60 + R() * 200); }
    const px = d => (d - S.l) / (S.r - S.l) * w; for (const x of new Set([...S.own, ...S.opp])) if (x > S.l && x < S.r) { g.fillStyle = 'rgba(18,18,24,.25)'; for (const o of [-.75, .75]) g.fillRect(px(x + o) - 8, 0, 16, h); }
    for (const [d, col, wd, dash] of lines) { g.fillStyle = col; const k = Math.max(4, wd / (S.r - S.l) * w); if (dash) for (let y = 0; y < h; y += h / 2) g.fillRect(px(d) - k / 2, y, k, h / 2 * dash); else g.fillRect(px(d) - k / 2, 0, k, h); }
  }, true);
  const Wh = '#dcdad2', Ye = '#d9a514', L = {
    danchi: ['#5a5a5c', [[0, Wh, .14, .5], [-3.6, Wh, .14], [3.6, Wh, .14]]], ekimae: ['#4c4d52', [[0, Ye, .16], [-3.6, Wh, .14, .5], [3.6, Wh, .14, .5], [-7, Wh, .14], [7, Wh, .14]]],
    guard: ['#3e3d40', [[0, Ye, .14], [-3.4, Wh, .12], [3.4, Wh, .12]]], teibo: ['#606062', [[0, Ye, .14], [-3.5, Wh, .14], [3.5, Wh, .14]]],
    kojo: ['#525153', [[0, Ye, .16], [-3.6, Wh, .14, .5], [3.6, Wh, .14, .5], [-7, Wh, .14], [7, Wh, .14]]], bypass: ['#48494e', [[-7.3, Wh, .18], [-3.7, Wh, .16, .4], [-.3, Wh, .18]]], port: ['#77756f', [[-5, Ye, .16], [5, Ye, .16], [0, Wh, .14, .5]]],
  };
  for (const S of SEC) {
    const m = lam({ map: roadTex(S, ...L[S.id]) }), T = S.id === 'teibo' ? 3.75 : 0;
    for (let s = S.s0; s < S.s1; s += 130) add(ribbon(s, Math.min(S.s1, s + 130), x => { const [l, r] = lim(x); if (!T) return [[l, 0, 0], [r, 0, 1]]; const a = Math.max(l, -T), c = Math.min(r, T); return [[a, 0, (a - S.l) / (S.r - S.l)], [c, 0, (c - S.l) / (S.r - S.l)]]; }), m, 1);
  }
  const walk = lam({ color: '#8d8a85' }), grass = lam({ color: '#59683c' }), conc = lam({ color: '#938f88' }), steel = lam({ color: '#b9bdc0' }), dark = lam({ color: '#454850' });
  const strip = (a, b, prof, m, step, sh) => { for (let s = a; s < b; s += 130) add(ribbon(s, Math.min(b, s + 130), prof, 20, step), m, sh); };
  const SX = Object.fromEntries(SEC.map(x => [x.id, x]));
  // 歩道とガードレール
  for (const [id, w] of [['danchi', 2.4], ['ekimae', 4.4], ['guard', 1], ['kojo', 2.6]]) for (const k of [0, 1]) { const n = k ? 1 : -1; strip(SX[id].s0, SX[id].s1, s => { const d = lim(s)[k]; return [[d, 0], [d, .17], [d + n * w, .17]]; }, walk, 4, 1); }
  const inX = s => SIGNALS.some(i => Math.abs(s - i) < 13) || Math.abs(s - RAIL) < 8;
  for (const id of ['danchi', 'ekimae', 'kojo']) for (let s = SX[id].s0; s < SX[id].s1 - 4; s += 4) for (const k of [0, 1]) { if (inX(s + 2) || (id === 'danchi' && (s / 4 | 0) % 9 > 6)) continue; const d = lim(s + 2)[k] + (k ? .25 : -.25), col = id === 'ekimae' ? '#7d5a3c' : '#c4c7c9'; box(s + 2, d, .5, .08, .34, 4.05, col); box(s, d, .1, .12, .75, .12, col); }
  // ---- 地面と水面 ----
  const ground = add(new THREE.PlaneGeometry(5000, 5000), new THREE.MeshLambertMaterial({ color: '#5a5a58' })); ground.rotation.x = -Math.PI / 2;
  for (const n of [-1, 1]) {
    strip(0, 740, s => { const y = Math.max(0, roadY(s)); return [[n * (72 + y * 1.6), -y - .2], [n * 72, -.12], [n * 6.6, .02]]; }, grass, 10);
    strip(2250, 3250, s => { const y = Math.max(0, roadY(s)); return [[n * 3.7, .01], [n * 6.3, .05], [n * (6.3 + y / .45), -y]]; }, grass, 6, 1);
  }
  const water = new THREE.MeshStandardMaterial({ color: '#1c2c36', roughness: .12, metalness: .55, side: THREE.DoubleSide });
  strip(2330, 3190, s => { const y = roadY(s); return [[24, -y + .06], [150, -y + .06]]; }, water, 14);
  { const f = frame(GOAL + 70), g = new THREE.PlaneGeometry(1800, 1500); g.rotateX(-Math.PI / 2); g.translate(0, 0, -750); const o = add(g, water); o.position.set(f.x, .02, f.z); o.rotation.y = -f.th; }
  strip(GOAL + 40, LEN - 10, s => [[-24, -1], [-24, .05], [-7, .05]], conc, 40); strip(GOAL + 40, LEN - 10, s => [[7, .05], [24, .05], [24, -1]], conc, 40);

  // ---- 建物（窓の明かり付き） ----
  const winTex = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (R() < .5) { g.fillStyle = ['#ffd58a', '#ffe9bd', '#cfe0ff', '#ffb765'][R() * 4 | 0]; g.globalAlpha = .35 + R() * .65; g.fillRect(x * 16 + 3, y * 16 + 4, 10, 8); } }, true);
  const wallTex = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#c3beb8'; g.fillRect(0, 0, w, h); for (let y = 0; y < 8; y++) { g.fillStyle = 'rgba(60,60,66,.25)'; g.fillRect(0, y * 16 + 14, w, 2); for (let x = 0; x < 8; x++) { g.fillStyle = '#4d5563'; g.fillRect(x * 16 + 3, y * 16 + 4, 10, 8); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(x * 16 + 3, y * 16 + 4, 10, 2); } } }, true);
  const slabTex = canvasTex(256, 160, (g, w, h) => { g.fillStyle = '#cfc8b8'; g.fillRect(0, 0, w, h); for (let y = 0; y < 5; y++) for (let x = 0; x < 8; x++) { g.fillStyle = '#5b5f66'; g.fillRect(x * 32 + 3, y * 32 + 5, 26, 14); g.fillStyle = '#e6e0d2'; g.fillRect(x * 32 + 1, y * 32 + 19, 30, 9); if (R() < .3) { g.fillStyle = ['#8fa3b8', '#b88f8f', '#e9e9e9'][R() * 3 | 0]; g.fillRect(x * 32 + 6, y * 32 + 9, 14, 9); } } }, true);
  const slabWin = canvasTex(256, 160, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (let y = 0; y < 5; y++) for (let x = 0; x < 8; x++) if (R() < .45) { g.fillStyle = R() < .7 ? '#ffd694' : '#dfe8ff'; g.fillRect(x * 32 + 4, y * 32 + 6, 24, 12); } }, true);
  W.bmat = new THREE.MeshLambertMaterial({ map: wallTex, emissiveMap: winTex, emissive: '#ffffff', emissiveIntensity: .3 }); W.smat = new THREE.MeshLambertMaterial({ map: slabTex, emissiveMap: slabWin, emissive: '#ffffff', emissiveIntensity: .3 });
  const variants = [];
  const variant = (w, h, d, mat, uw, uh) => { const g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv, nn = g.attributes.normal; for (let i = 0; i < u.count; i++) { const top = Math.abs(nn.getY(i)) > .5, side = Math.abs(nn.getX(i)) > .5 ? d : w; if (top) u.setXY(i, .004, .996); else u.setXY(i, u.getX(i) * Math.max(1, Math.round(side / uw * 8)) / 8, u.getY(i) * Math.max(1, Math.round(h / uh * 8)) / 8); } variants.push({ g, mat, w, h, d, list: [] }); return variants.length - 1; };
  const CITY = [[11, 15, 12], [14, 24, 13], [10, 32, 12], [17, 20, 14], [13, 44, 14], [20, 30, 16]].map(a => variant(...a, W.bmat, 24, 24)), FARB = [[24, 50, 22], [20, 84, 20], [34, 34, 26], [18, 110, 18]].map(a => variant(...a, W.bmat, 24, 24)), SLAB = variant(56, 15, 10, W.smat, 28, 15);
  const tint = () => ['#d9d2c8', '#aab0b8', '#c2ac9c', '#8e939d', '#d8d6cc', '#b7a68f'][R() * 6 | 0];
  const bld = (k, s, d, yaw, r) => { const V = variants[k]; at(s, d, 0, v); if (!clear(v.x, v.z, r ?? Math.min(V.w, V.d) / 2)) return; V.list.push([v.x, v.y + V.h / 2 - .4, v.z, -frame(s).th - yaw, tint()]); };
  const far = (k, s, d, r) => { const V = variants[k]; at(s, d, 0, v); if (clear(v.x, v.z, r)) V.list.push([v.x, V.h / 2 - .4, v.z, R() * 3, tint()]); };
  for (let i = 0, s = 40; s < 660; s += 62, i++) for (const k of [-1, 1]) { bld(SLAB, s + (k > 0 ? 26 : 0), k * (20 + R() * 7), Math.PI / 2 + (R() - .5) * .16); bld(SLAB, s + 14, k * (44 + R() * 6), Math.PI / 2 + .1); }
  for (const [a, b] of [[700, 1326], [1378, 1698]]) for (const k of [-1, 1]) for (let s = a; s < b;) { const c = CITY[R() * 6 | 0], V = variants[c]; if (SIGNALS.some(i => s + V.w > i - 9 && s < i + 9)) { s += 2; continue; } bld(c, s + V.w / 2, k * (12.2 + V.d / 2), Math.PI / 2); s += V.w + .6 + R() * 2; }
  for (let i = 0; i < 340; i++) { const s = 650 + R() * 1900, k = R() < .5 ? -1 : 1; far(R() < .72 ? CITY[R() * 6 | 0] : FARB[R() * 4 | 0], s, k * (36 + R() * 210), 22); }
  for (let i = 0; i < 150; i++) { const s = 2300 + R() * 900, k = R() < .55 ? -1 : 1; far(R() < .8 ? CITY[R() * 4 | 0] : FARB[R() * 4 | 0], s, k > 0 ? 180 + R() * 200 : -48 - R() * 240, 26); }
  for (let i = 0; i < 90; i++) { const s = 4150 + R() * 1000, k = R() < .5 ? -1 : 1; far(FARB[R() * 4 | 0], s, k * (50 + R() * 260), 26); }
  for (const V of variants) { if (!V.list.length) continue; const im = new THREE.InstancedMesh(V.g, V.mat, V.list.length); V.list.forEach(([x, y, z, yaw, t], i) => { m4.compose(v.set(x, y, z), q.setFromEuler(e.set(0, yaw, 0)), one); im.setMatrixAt(i, m4); im.setColorAt(i, C(t)); }); im.frustumCulled = false; scene.add(im); }

  // ---- 看板（1枚の画像にまとめる） ----
  const NAMES = ['やきとん 源', 'スナック 美波', '立ち飲み 角', 'ラーメン 丸福', 'おでん 千代', '酒場 汐見', '餃子 一番星', 'カラオケ 夜間飛行', '純喫茶 ルビー', '質 大黒屋', '薬', '時計 眼鏡', '歯科', '麻雀 白樺', '学習塾', '不動産', '銀行', '書店', '食堂', '携帯買取', '占い', '焼肉 牛若', '寿司 浜千鳥', '整体'];
  const COLS = [['#b3221c', '#fff'], ['#f4efe2', '#8a1712'], ['#15306b', '#fff'], ['#f2b705', '#201400'], ['#12372a', '#f3e6b8'], ['#5b1a4a', '#ffd9ee'], ['#e9e9e9', '#143a78'], ['#1a1a1c', '#ff8a2a']];
  const atlas = canvasTex(2046, 1536, g => NAMES.forEach((n, i) => {
    const [bg, fg] = COLS[i % 8], x = i % 6 * 341, y = (i / 6 | 0) * 384, c = [...n.replace(' ', '')], z = Math.min(118, 350 / c.length); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = bg; g.fillRect(x, y, 170, 384); g.fillRect(x + 172, y, 168, 384); g.fillStyle = fg; g.font = `700 ${z}px ${JP}`; c.forEach((k, j) => g.fillText(k === 'ー' ? '｜' : k, x + 85, y + 192 + (j - (c.length - 1) / 2) * z));
    g.save(); g.translate(x + 256, y + 192); g.rotate(-Math.PI / 2); g.font = `700 84px ${JP}`; g.fillText(n, 0, 0, 360); g.restore();
  }));
  const sg = { p: [], u: [], i: [] }; const signMat = new THREE.MeshBasicMaterial({ map: atlas, side: THREE.DoubleSide });
  const quad = (yaw, w, h, uv) => { const b = sg.p.length / 3, cx = Math.cos(yaw), sx = -Math.sin(yaw); for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) sg.p.push(v.x + cx * a * w / 2, v.y + c * h / 2, v.z + sx * a * w / 2); sg.u.push(...uv); sg.i.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  // 縦看板（進行方向に正対）と横看板（店の正面）
  const vsign = (s, d, y, w, h, i = R() * 24 | 0) => { const x = i % 6 / 6, x1 = x + 170 / 2046, t = 1 - (i / 6 | 0) * .25, b = t - .25; at(s, d, y + h / 2, v); quad(-frame(s).th, w, h, [x, b, x1, b, x1, t, x, t]); box(s + .1, d, y - .05, w + .1, h + .1, .14, '#2a2a2e'); };
  const hsign = (s, side, d, y, w, h, i = R() * 24 | 0) => { const x = (i % 6 * 341 + 172) / 2046, x1 = x + 168 / 2046, t = 1 - (i / 6 | 0) * .25, b = t - .25; at(s, d, y + h / 2, v); quad(-frame(s).th - side * Math.PI / 2, w, h, [x1, b, x1, t, x, t, x, b]); };

  // ---- 電柱・電線・木 ----
  const tree = (s, d, k) => { at(s, d, 0, v); if (!clear(v.x, v.z, .4)) return; shape(CY, s, d, 0, .3 * k, 2.4 * k, .3 * k, '#4d3a2c'); shape(SP, s, d, 1.6 * k, 3.4 * k, 3.6 * k, 3.4 * k, ['#4c6335', '#3f552e', '#5c6e3a'][R() * 3 | 0]); shape(SP, s + .8, d + .6, 2.8 * k, 2.4 * k, 2.6 * k, 2.4 * k, '#536a38'); };
  const pole = (s, d, h) => { const n = d < 0 ? 1 : -1; shape(CY, s, d, 0, .3, h, .3, '#8d8a84'); box(s, d, h - 1, 1.9, .1, .12, '#5b5b5b'); box(s, d, h - 1.7, 1.5, .1, .12, '#5b5b5b'); shape(CY, s, d + .45, h - 3.2, .55, .9, .55, '#7c7f82'); box(s, d + n * .9, h - 2.6, 1.6, .08, .2, '#6a6a6a'); lamp(s, d + n * 1.7, h - 2.75, 2.7, 1, .82, .56); };
  for (let s = 20; s < 690; s += 15) for (const k of [-1, 1]) if (R() < .75) tree(s + R() * 6, k * (8.2 + R() * 2), .8 + R() * .5);
  for (let s = 30; s < 680; s += 34) pole(s, -6.2, 8); for (let s = 1390; s < 1690; s += 30) pole(s, 11.4, 8.5); for (let s = 2262; s < 3240; s += 44) pole(s, -6.1, 8); for (let s = 3270; s < 4240; s += 40) if (Math.abs(s - RAIL) > 14 && Math.abs(s - 3770) > 34) pole(s, -9, 9);
  { const w = [], wire = (a, b, d, h, st) => { for (let s = a; s + st < b; s += st) for (const o of [-.8, 0, .8]) for (let i = 0; i < 4; i++) for (const t of [i / 4, (i + 1) / 4]) { at(s + st * t, d + o, h - .9 - Math.sin(t * Math.PI) * .7, v); w.push(v.x, v.y, v.z); } }; wire(30, 680, -6.2, 8, 34); wire(1390, 1690, 11.4, 8.5, 30); wire(2262, 3240, -6.1, 8, 44); wire(3270, 3540, -9, 9, 40); wire(715, 1310, 0, 7.4, 30); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(w, 3)); const o = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#1b1c20' })); o.frustumCulled = false; scene.add(o); }

  // ---- 駅前 ----
  for (const x of [-2.63, -1.2, 1.2, 2.63]) strip(705, 1322, () => [[x - .05, .012], [x + .05, .012]], steel, 20);
  for (let s = 715; s < 1310; s += 30) { if (inX(s)) continue; for (const k of [-1, 1]) { shape(CY, s, k * 7.9, 0, .22, 7.6, .22, '#3f5a4c'); lamp(s, k * 6.9, 7.3, 3, 1, .88, .66); box(s, k * 7.3, 7.35, 1.6, .1, .2, '#3f5a4c'); } box(s, 0, 7.25, 15.6, .05, .05, '#33363a'); }
  for (const [a, b] of [[705, 1322], [1384, 1690]]) for (const k of [-1, 1]) for (let s = a; s < b; s += 6 + R() * 5) { if (SIGNALS.some(i => Math.abs(s - i) < 18)) continue; if (R() < .75) vsign(s, k * (10.6 + R() * .4), 3.6 + R() * 2, 1.1, 2.4 + R() * 3); hsign(s + 2, k, k * 12.1, 2.9, 5, 1.1); box(s + 2, k * 11.6, 2.5, 1.5, .1, 5, ['#8c2f27', '#2f4a63', '#d8d2c2', '#3c5b45'][R() * 4 | 0]); box(s + 2, k * 12.12, .2, .1, 2.3, 4.6, '#f3dfae', lit); if (R() < .5) lamp(s, k * 9.6, 3.2, 2.2, 1, .75, .45); }
  for (const I of SIGNALS) {
    const f = frame(I), g = new THREE.PlaneGeometry(130, 13); g.rotateX(-Math.PI / 2); const o = add(g, lam({ color: '#4b4c51' }), 1); o.position.set(f.x, .008, f.z); o.rotation.y = -f.th;
    for (const k of [-9.4, 9.4]) for (let x = -6.6; x < 7; x += 1.2) box(I + k, x, .01, .62, .012, 3.2, '#dcdad2'); for (const k of [-1, 1]) for (let x = -5.4; x < 6; x += 1.2) box(I + x, k * 9.6, .01, 3, .012, .62, '#dcdad2');
    box(I - 12.2, -3.7, .01, 6.8, .012, .45, '#dcdad2'); W.sig.push({ s: I, off: R() * 13, state: 0, pts: [[I + 9.5, -4.4], [I - 10.5, -6.2]] });
    for (const [s, d] of [[I + 9.5, -8.1], [I - 10.5, -8.1], [I - 9.5, 8.1], [I + 10.5, 8.1]]) shape(CY, s, d, 0, .24, 6.4, .24, '#7a7d80');
    for (const [s, d] of [[I + 9.5, -4.4], [I - 10.5, -6.2]]) { box(s, (d - 8.1) / 2, 5.9, 8.1 + d, .12, .12, '#7a7d80'); box(s, d, 5.55, 1.7, .56, .3, '#2f3236'); }
  }
  const board = (s, d, y, w, h, map) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map })); at(s - .1, d, y + h / 2, o.position); o.rotation.y = -frame(s).th; scene.add(o); W.boards.push(o.material); box(s + .05, d, y - .05, w + .1, h + .1, .16, '#55595e'); return o; };
  const text = (w, h, bg, fg, rows, frameCol) => canvasTex(w, h, g => { g.fillStyle = bg; g.fillRect(0, 0, w, h); if (frameCol) { g.strokeStyle = frameCol; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28); } g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [t, y, z] of rows) { g.font = `700 ${z}px ${JP}`; g.fillText(t, w / 2, h * y, w - 70); } });
  { const tex = text(1024, 256, '#e8e2d4', '#fff', []), g = tex.image.getContext('2d'); g.fillStyle = '#2f4a63'; g.fillRect(0, 26, 1024, 84); g.fillStyle = '#fff'; g.font = `700 62px ${JP}`; g.fillText('汐 見 駅', 512, 70); g.fillStyle = '#ffdf9e'; for (let x = 20; x < 1024; x += 84) g.fillRect(x, 128, 66, 116); const f = frame(1322), m = new THREE.MeshBasicMaterial({ map: tex }), o = new THREE.Mesh(new THREE.BoxGeometry(60, 14, 12), m); o.position.set(f.x + Math.sin(f.th) * 52, 7, f.z - Math.cos(f.th) * 52); o.rotation.y = -f.th; scene.add(o); W.boards.push(m); }
  // 曲がり角の矢羽根
  const chev = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#b3221c'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; for (const x of [20, 100, 180]) { g.beginPath(); g.moveTo(x, 12); g.lineTo(x + 26, 12); g.lineTo(x + 60, 64); g.lineTo(x + 26, 116); g.lineTo(x, 116); g.lineTo(x + 34, 64); g.fill(); } }), chM = new THREE.MeshBasicMaterial({ map: chev, side: THREE.DoubleSide });
  for (const [c, k] of TURNS) for (let i = -3; i < 6; i++) { const s = c + i * 6, d = k > 0 ? lim(s)[0] - .5 : lim(s)[1] + .5, o = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1), chM); at(s, d, 1.4, o.position); o.rotation.y = -frame(s).th - k * .75; o.scale.x = k; scene.add(o); lamp(s, d, 1.9, .9, 1, .35, .1); }

  // ---- ガード下 ----
  { const a = 1712, b = 2200, beam = lam({ color: '#4a4d50' }), under = lam({ color: '#3a3b3d' });
    strip(a, b, () => [[-9.5, 6.3], [-9.5, 5.6], [9.5, 5.6], [9.5, 6.3]], under, 6); strip(a, b, () => [[-9.5, 6.3], [-9.5, 7.6]], beam, 6); strip(a, b, () => [[9.5, 6.3], [9.5, 7.6]], beam, 6); strip(a, b, () => [[-9.5, 6.4], [9.5, 6.4]], dark, 8);
    for (let s = a; s < b; s += 12) { for (const k of [-1, 1]) box(s, k * 4.35, 0, .75, 5.7, 1.1, '#6d6a64'); box(s, 0, 5.0, 9.6, .7, .8, '#55585a'); lamp(s + 6, 0, 5.3, 2.4, 1, .78, .5); box(s + 6, 0, 5.42, .3, .1, 1.6, '#fff1cf', lit); }
    for (let s = a + 2; s < b; s += 5.6) for (const k of [-1, 1]) {
      box(s, k * 7.4, .1, 4.4, 4.9, 5.4, ['#5a3b28', '#3b2d26', '#6e2a22', '#2c3b46', '#4b4a3a'][R() * 5 | 0]); box(s, k * 5.17, .3, .06, 2, 3.6, ['#ffca7a', '#ffb45e', '#ffe0a8'][R() * 3 | 0], lit); hsign(s, k, k * 5.1, 2.7, 4.6, 1, R() * 10 | 0); if (R() < .8) vsign(s - 2.4, k * 4.6, 2.5, .62, 1.9, R() * 10 | 0);
      for (const o of [-1.4, 0, 1.4]) if (R() < .75) { shape(SP, s + o, k * 4.85, 2.05, .36, .46, .36, '#ff4a22', lit); if (o === 0) lamp(s, k * 4.7, 2.3, 1.9, 1, .32, .12); } if (R() < .4) box(s + 1.5, k * 4.55, .17, .5, .5, .5, '#b99a3a');
    } }
  { const a = new THREE.MeshLambertMaterial({ color: '#b9bec2' }), b = new THREE.MeshBasicMaterial({ color: '#ffe9bf' }); for (let i = 0; i < 6; i++) { const g = new THREE.Group(), m = new THREE.Mesh(BX, a), l = new THREE.Mesh(BX, b); m.scale.set(2.8, 2.9, 18.6); m.position.y = 1.6; l.scale.set(2.86, .9, 16.4); l.position.y = 2.1; g.add(m, l); g.visible = false; scene.add(g); W.ltrain.push(g); } }

  // ---- 堤防 ----
  for (let s = 2300; s < 3200; s += 3) { const k = R() < .5 ? -1 : 1; shape(CN, s, k * (4.6 + R() * 1.6), -.05, .5, .5 + R() * .6, .5, ['#6b7a42', '#8a8650', '#566636'][R() * 3 | 0]); }
  for (let s = 2320; s < 3200; s += 11) for (const k of [-1, 1]) { box(s, k * 6.35, 0, .1, .75, .1, '#e4e2da'); lamp(s, k * 6.35, .7, .5, 1, .6, .15); }
  for (const s of [2480, 2760, 3060]) for (const d of [-70, 210]) { const y = -roadY(s); for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) box(s + a, d + b, y, .4, 40, .4, '#8f9496'); for (const h of [26, 32, 38]) box(s, d, y + h, 18, .5, .5, '#8f9496'); lamp(s, d, y + 41, 5, 1, .12, .08); }
  { const s = 2706, y = -roadY(s); for (let i = 0; i < 9; i++) box(s, 34 + i * 15, y, 1.6, 8, 1.6, '#7f7c76'); box(s, 92, y + 8, 132, 1.4, 7, '#7d8a90'); for (let i = 0; i < 12; i++) lamp(s, 32 + i * 11, y + 12, 2.6, 1, .8, .5); }

  // ---- 工業地帯 ----
  for (const [a, b] of [[3265, 3745], [3800, 4240]]) for (const k of [-1, 1]) for (let s = a; s < b; s += 34 + R() * 14) {
    const d = k * (26 + R() * 6); at(s, d, 0, v); if (Math.abs(s - RAIL) < 26 || !clear(v.x, v.z, 13)) continue; const t = R();
    if (t < .45) { const h = 8 + R() * 7; box(s, d, 0, 24, h, 28, ['#7f868a', '#8b7a66', '#5e6c74', '#9a978e'][R() * 4 | 0]); box(s, d, h, 25, .5, 29, '#54585c'); for (let i = -10; i < 12; i += 5) box(s + i, d - k * 12.05, h * .62, .1, 1.2, 2.6, '#ffdca0', lit); box(s, d - k * 12.05, 0, .1, 4.6, 6, '#3b3f44'); }
    else if (t < .75) for (const [x, z] of [[-7, 0], [7, 2]]) { shape(CY, s + x, d + z, 0, 12, 11, 12, '#a9aca9'); shape(CY, s + x, d + z, 11, 12.4, .5, 12.4, '#7f8384'); lamp(s + x, d - k * 5, 11.8, 2, 1, .85, .6); }
    else { const h = 34 + R() * 22; shape(CY, s, d, 0, 3, h, 3, '#b7b2aa'); for (let i = 0; i < 3; i++) shape(CY, s, d, h - 3 - i * 6, 3.1, 3, 3.1, '#a03a30'); lamp(s, d, h + .6, 5, 1, .1, .06); W.stacks.push([s, d, h]); box(s + 9, d, 0, 10, 14, 8, '#6d7376'); box(s + 9, d, 14, 2, 6, 2, '#8b9194'); }
  }
  for (const s of [3330, 3450, 3680, 3880, 4040, 4160]) { for (const k of [-1, 1]) box(s, k * 10.4, 0, .7, 7.6, .7, '#777d80'); for (const [y, r, c] of [[6.3, .7, '#9aa0a2'], [7.1, .5, '#a5773a'], [6.9, .4, '#6d8790']]) box(s + (y - 6.7), 0, y, 21.5, r, r, c); box(s, 0, 5.9, 21.5, .3, 1.6, '#5e6467'); for (const k of [-6, 0, 6]) lamp(s, k, 5.8, 1.8, 1, .9, .7); }
  { const th = frame(RAIL).th, lay = (o, w, h, l, m, y) => { const g = add(new THREE.BoxGeometry(w, h, l), m, 1); at(RAIL + o, 0, y, g.position); g.rotation.y = -th; }; lay(0, 260, .06, 4.4, lam({ color: '#5d564d' }), -.02); lay(0, 15.4, .05, 4.2, lam({ color: '#6b645a' }), .0); for (const o of [-.72, .72]) lay(o, 260, .08, .09, steel, .02);
    for (const [s, d, k] of [[RAIL - 5.2, -8, 1], [RAIL + 5.2, 8, -1]]) { shape(CY, s, d, 0, .3, 3.6, .3, '#d9b11c'); box(s, d, 3.2, 1.3, .22, .1, '#d9b11c', solid, .7); box(s, d, 3.2, 1.3, .22, .1, '#1c1c1e', solid, -.7); box(s, d, 2.3, 1.2, .5, .2, '#1c1c1e'); const g = new THREE.Group(); at(s, d, 1, g.position); g.rotation.order = 'YXZ'; g.rotation.y = -th; for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(BX, new THREE.MeshLambertMaterial({ color: i % 2 ? '#1c1c1e' : '#e8c21c' })); b.scale.set(.84, .12, .1); b.position.x = k * (.6 + i * .84); g.add(b); } scene.add(g); W.gates.push({ g, k }); W.bell.push([s, d]); } }

  // ---- バイパス ----
  strip(4262, 5094, s => { const l = lim(s)[0]; return [[l, 0], [l, .95], [l - .35, .95], [l - .35, -Math.max(1.4, roadY(s))]]; }, conc, 6, 1); strip(4290, 5070, () => [[.1, 0], [.3, .85], [1.9, .85], [2.1, 0]], conc, 6, 1); strip(4270, 5090, () => [[2.1, 0], [9.6, 0]], dark, 6); strip(4270, 5090, s => [[9.6, 0], [9.6, .95], [9.95, .95], [9.95, -Math.max(1.4, roadY(s))]], conc, 6);
  for (let s = 4340; s < 5040; s += 34) { box(s, .8, -roadY(s), 3, Math.max(.1, roadY(s) - 1.2), 2.2, '#8a8780'); box(s, .8, -1.5, 17, 1.1, 2.4, '#8a8780'); shape(CY, s, 1.1, .8, .2, 8.4, .2, '#8b9094'); for (const k of [-1, 1]) { box(s, 1.1 + k * 1.3, 9.1, 2.4, .12, .24, '#8b9094'); lamp(s, 1.1 + k * 2.4, 9, 3.4, 1, .78, .5); } }
  for (let s = 4280; s < 5080; s += 12) lamp(s, lim(s)[0] + .05, .8, .5, 1, .5, .1);
  const gantry = (s, tx, w, h) => { board(s, -4.1, 5.6, w, h, tx); for (const d of [-8.8, .9]) box(s + .3, d, 0, .3, 7.6, .3, '#8b9094'); box(s + .3, -4, 7.5, 10, .3, .3, '#8b9094'); };
  gantry(4400, text(1024, 320, '#134a9c', '#fff', [['第三埠頭  1.2km', .38, 112], ['Container Terminal 3', .74, 60]], '#fff'), 8, 2.5); gantry(4640, text(1024, 220, '#0c0c0e', '#ffae2b', [['速度落とせ', .54, 120]]), 8, 1.7); gantry(4960, text(1024, 320, '#134a9c', '#fff', [['出口  第三埠頭', .38, 112], ['この先 制限速度30', .74, 60]], '#fff'), 8, 2.5);
  // ---- 速度取締り機・制限速度の標識 ----
  const camT = text(512, 256, '#f3f1ea', '#1d3f8f', [['自動速度取締機', .36, 62], ['設置路線', .7, 62]]);
  for (const s of CAMS) { const d = lim(s)[0] - .7, dd = lim(s - 120)[0] - 1.1; shape(CY, s, d, 0, .26, 6, .26, '#8b9094'); box(s, d + 1.4, 5.8, 3, .14, .14, '#8b9094'); box(s, d + 2.6, 5.35, .8, .55, .9, '#d8d8d4'); box(s - .5, d + 2.6, 5.45, .5, .3, .1, '#b01810', lit); board(s - 120, dd, 1.6, 2.6, 1.3, camT); box(s - 119.9, dd, 0, .14, 1.7, .1, '#8b9094'); W.cams.push({ s, flash: 0, p: at(s - .8, d + 2.6, 5.6, new THREE.Vector3()) }); }
  for (const S of SEC) { const t = canvasTex(256, 256, g => { g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); g.strokeStyle = '#c21d17'; g.lineWidth = 28; g.beginPath(); g.arc(128, 128, 108, 0, 7); g.stroke(); g.fillStyle = '#1b3f94'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 122px ${JP}`; g.fillText(S.limit, 128, 136); }), m = new THREE.MeshBasicMaterial({ map: t }); W.boards.push(m); for (const s of [S.s0 + 46, (S.s0 + Math.min(S.s1, GOAL)) / 2 + 30]) { const d = lim(s)[0] - .7, o = new THREE.Mesh(new THREE.CircleGeometry(.62, 24), m); at(s, d, 2.7, o.position); o.rotation.y = -frame(s).th; scene.add(o); shape(CY, s + .1, d, 0, .09, 2.8, .09, '#9a9da0'); } }

  // ---- 埠頭 ----
  { const ct = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 8) { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, 0, 3, h); } g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4); }), cols = ['#8c3b2c', '#2c5a78', '#6e7a3a', '#b0702a', '#7c7f84', '#3d4a5c', '#a53a30', '#2f6b5c'], list = [];
    for (let s = 5140; s < GOAL + 30; s += 12.9) for (const k of [-1, 1]) for (let r = 0; r < 3; r++) { at(s, k * (9.4 + r * 2.7), 0, v); if (!clear(v.x, v.z, .4) || (r === 0 && R() < .1)) continue; const n = 1 + (R() * 4 | 0) + (r ? 1 : 0); for (let h = 0; h < n; h++) list.push([v.x, 1.3 + h * 2.6, v.z, -frame(s).th, cols[R() * 8 | 0]]); }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(2.44, 2.58, 12.2), new THREE.MeshLambertMaterial({ map: ct }), list.length); list.forEach(([x, y, z, yaw, c], i) => { m4.compose(v.set(x, y, z), q.setFromEuler(e.set(0, yaw, 0)), one); im.setMatrixAt(i, m4); im.setColorAt(i, C(c)); }); im.frustumCulled = false; scene.add(im); }
  for (let s = 5150; s < GOAL + 60; s += 52) for (const k of [-1, 1]) { shape(CY, s, k * 7.6, 0, .3, 15, .3, '#9a9da0'); box(s, k * 6.6, 15, 2.4, .3, .9, '#c9ccce'); lamp(s, k * 6.2, 14.8, 6, 1, .92, .75); }
  for (const [s, d] of [[GOAL + 130, -60], [GOAL + 150, 62], [GOAL + 330, -58], [GOAL + 340, 66]]) { const c = '#a8432f'; for (const [a, b] of [[-9, -10], [9, -10], [-9, 10], [9, 10]]) box(s + a, d + b, 0, 1.6, 42, 1.6, c); box(s, d, 40, 22, 2, 20, c); box(s, d + Math.sign(d) * 22, 42, 78, 2, 3, c); box(s, d, 42, 3, 18, 3, c); lamp(s, d, 61, 6, 1, .12, .06); for (const x of [-20, 0, 20]) lamp(s, d + x, 41, 4, 1, .9, .7); }
  { const s = GOAL + 260, d = 118; box(s, d, -.5, 26, 11, 190, '#22303c'); box(s, d, 10, 24, 8, 120, '#7a4a34'); box(s - 70, d, 10, 22, 22, 14, '#d9d7d0'); for (let i = -60; i < 80; i += 20) lamp(s + i, d - 13, 12, 3, 1, .85, .6); }
  // 通過点とゴールの門
  const gate = (s, bg, t, y, col) => { const [l, r] = lim(s), a = l - .6, b = r + .6; for (const d of [a, b]) box(s + .3, d, 0, .4, y + 1.7, .4, col); board(s, (a + b) / 2, y, b - a, 1.4, text(1024, 128, bg, '#fff', [[t, .54, 82]])); };
  for (const [s, n] of CHECKS) gate(s === 1700 ? 1690 : s - 12, '#1b2430', '通過点　' + n, 5.2, '#59606a'); gate(GOAL, '#b3221c', 'GOAL　第三埠頭', 6, '#8c1a16');

  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(sg.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(sg.u, 2)); g.setIndex(sg.i); const o = new THREE.Mesh(g, signMat); o.frustumCulled = false; scene.add(o); }
  solid.flush(scene); lit.flush(scene); W.lamps.sort((a, b) => a[0] - b[0]);

  const cur = { top: C(0), mid: C(0), hor: C(0), sun: C(0), gnd: C(0) }, WHT = C('#ffffff'), ORG = C('#ff9a55'); W.nightK = 0; W.gateK = 0;
  W.update = (dt, time, s, p, cam, glow, smoke) => {
    const a = smooth(.05, .45, p), n = smooth(.42, .85, p), tk = smooth(1705, 1725, s) * (1 - smooth(2185, 2205, s));
    for (const k of ['top', 'mid', 'hor', 'sun', 'gnd']) cur[k].copy(DAY[k]).lerp(DUSK[k], a).lerp(NIGHT[k], n);
    W.nightK = Math.max(a * .45, n, tk * .8); skyU.top.value.copy(cur.top); skyU.mid.value.copy(cur.mid); skyU.hor.value.copy(cur.hor); skyU.sun.value.copy(cur.sun); skyU.cloud.value = .22; skyU.t.value = time; skyU.night.value = n; sky.position.copy(cam.position);
    scene.fog.color.copy(cur.hor).lerp(cur.mid, .45);
    hemi.color.copy(cur.mid).lerp(WHT, .5); hemi.groundColor.copy(cur.gnd); hemi.intensity = lerp(lerp(DAY.amb, DUSK.amb, a), NIGHT.amb, n) * 1.75 * (1 - tk * .05); if (tk) hemi.color.lerp(ORG, tk * .5);
    sun.color.copy(cur.sun); sun.intensity = lerp(lerp(DAY.dir, DUSK.dir, a), NIGHT.dir, n) * (1 - tk) + .05; at(s + 8, 0, 0, sun.target.position); sun.position.copy(sun.target.position).add(v.set(-26, 46, 22));
    scene.environmentIntensity = lerp(1, .3, W.nightK); ground.position.set(cam.position.x, -.12, cam.position.z); ground.material.color.copy(cur.gnd);
    W.bmat.emissiveIntensity = W.smat.emissiveIntensity = lerp(.12, 1.4, Math.max(a * .5, n)); signMat.color.setScalar(lerp(.8, 1, W.nightK)); W.boards.forEach(m => m.color.setScalar(lerp(.92, .7, n)));
    const L = W.lamps, on = lerp(.12, 1, W.nightK); for (let i = 0; i < L.length; i++) { const l = L[i]; if (l[0] < s - 60) continue; if (l[0] > s + 380) break; glow.add(l[1], l[2], l[3], l[4] * lerp(.5, 1, on), l[5], l[6], l[7], on); }
    for (const g of W.sig) { const t = (time + g.off) % 13; g.state = t < 7 ? 0 : t < 8.5 ? 1 : 2; if (Math.abs(g.s - s) < 300) for (const [ss, d] of g.pts) { at(ss - .25, d + [-.5, 0, .5][g.state], 5.83, v); glow.add(v.x, v.y, v.z, 2.6, ...[[.1, 1, .75], [1, .75, .1], [1, .1, .06]][g.state]); } }
    W.gateK += clamp((W.closing ? 1 : 0) - W.gateK, -dt * .7, dt * .7); for (const { g, k } of W.gates) g.rotation.z = k * (1 - W.gateK) * 1.42;
    if (W.closing && Math.abs(RAIL - s) < 420) for (const [bs, d] of W.bell) { const k = time * 2.4 % 2 | 0; at(bs - .2, d + (k ? .4 : -.4), 2.55, v); glow.add(v.x, v.y, v.z, 2.4, 1, .08, .05); }
    for (const c of W.cams) if (c.flash > 0) { c.flash -= dt; glow.add(c.p.x, c.p.y, c.p.z, 26 * Math.max(0, c.flash) / .25, 1, .25, .2); }
    if (s > 1500 && s < 2260) { const h = 2320 - (time * 21 % 900); W.ltrain.forEach((g, i) => { const ts = h + i * 19.2; g.visible = ts > 1700 && ts < 2196; if (g.visible) { at(ts, 3.2, 6.4, g.position); g.rotation.y = -frame(ts).th; } }); W.over = Math.max(0, 1 - Math.abs(h + 48 - s) / 90); } else { W.over = 0; W.ltrain.forEach(g => { g.visible = false; }); }
    if (s > 2900 && s < 4500) for (const [ss, d, h] of W.stacks) for (let i = 0; i < 5; i++) { const t = (time * .22 + i / 5 + ss * .13) % 1; at(ss, d, h, v); smoke.add(v.x + t * 26, v.y + 2 + t * 15, v.z + t * 8, 5 + t * 18, .3, .3, .32, .26 * (1 - t)); }
  };
  W.sky = sky; return W;
}
