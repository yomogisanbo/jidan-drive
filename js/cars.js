// 車のモデル。前は -Z、原点は車体中央の接地面。
import * as THREE from 'three';
import { canvasTex } from './world.js';

export const paintMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .34, metalness: .18 });
export const glassMat = new THREE.MeshStandardMaterial({ color: '#10161f', roughness: .06, metalness: .75 });
export const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

// price は [下限, 上限] 円
export const TYPES = {
  alph: { L: 5, W: 1.85, H: 1.95, m: 2.1, name: '高級ミニバン', price: [4800000, 8900000] },
  lvan: { L: 4.24, W: 1.69, H: 1.52, m: 1.1, name: '営業用ライトバン', price: [900000, 1700000], cargo: { name: '積荷（納品物）', unit: '箱', n: [8, 24], yen: 9400, kind: 'box' } },
  coupe: { L: 4.2, W: 1.63, H: 1.33, m: .95, name: '旧型クーペ', price: [2400000, 5200000] },
  truck: { L: 8.2, W: 2.35, H: 3.3, m: 6, name: '大型トラック', price: [5200000, 9800000], cargo: { name: '積荷（建築資材）', unit: '点', n: [30, 90], yen: 16500, kind: 'box' } },
  kei: { L: 3.4, W: 1.48, H: 1.62, m: .85, name: '軽自動車', price: [900000, 1500000] },
  sport: { L: 4.3, W: 1.8, H: 1.26, m: 1.3, name: 'スポーツカー', price: [4200000, 9800000] },
  sedan: { L: 4.6, W: 1.76, H: 1.44, m: 1.4, name: '乗用車', price: [1200000, 3900000] },
  taxi: { L: 4.6, W: 1.76, H: 1.6, m: 1.5, name: 'タクシー', price: [2800000, 4100000] },
  van: { L: 4.7, W: 1.74, H: 1.92, m: 1.8, name: 'ミニバン', price: [2200000, 5200000] },
  suika: { L: 3.4, W: 1.48, H: 1.8, m: 1.1, name: '軽トラック', price: [780000, 1280000], cargo: { name: '積荷（農産物）', unit: '箱', n: [18, 40], yen: 6200, kind: 'box' } },
  move: { L: 8.2, W: 2.35, H: 3.3, m: 6, name: '引っ越しトラック', price: [5200000, 8400000], cargo: { name: '積荷（家財一式）', unit: '件', n: [1, 1], yen: 4380000, kind: 'box' } },
  tuna: { L: 8.2, W: 2.35, H: 3.3, m: 6, name: '冷凍トラック', price: [6800000, 9900000], cargo: { name: '積荷（冷凍水産物）', unit: '箱', n: [60, 180], yen: 38400, kind: 'box' } },
  paper: { L: 8.2, W: 2.35, H: 3.3, m: 5, name: '運送トラック', price: [4800000, 7600000], cargo: { name: '積荷（日用品）', unit: '箱', n: [120, 340], yen: 7800, kind: 'box' } },
  bus: { L: 11, W: 2.5, H: 3.25, m: 9, name: '路線バス', price: [18000000, 34000000] },
  police: { L: 4.7, W: 1.78, H: 1.62, m: 1.6, name: 'パトカー', price: [3200000, 5600000] },
  tram: { L: 12.4, W: 2.3, H: 3.5, m: 16, name: '路面電車', price: [42000000, 96000000] },
  loco: { L: 15, W: 2.8, H: 3.9, m: 70, name: '貨物列車（機関車）', price: [61000000, 98000000] },
  wagon: { L: 15, W: 2.6, H: 3.7, m: 50, name: '貨物列車（貨車）', price: [9000000, 16000000] },
};

class Kit {
  constructor() { this.b = { paint: [], glass: [], lamp: [] }; }
  add(g, col, k = 'paint') {
    g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, c = new Float32Array(n * 3), q = new THREE.Color(col);
    for (let i = 0; i < n; i++) c.set([q.r, q.g, q.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); this.b[k].push(g); return this;
  }
  box(w, h, l, x, y, z, col, k) { const g = new THREE.BoxGeometry(w, h, l); g.translate(x, y, z); return this.add(g, col, k); }
  // 側面の輪郭 [前後(前＋), 高さ] を幅 w で押し出す。上に行くほど tp 倍に絞る
  prof(pts, w, col, k, tp = 1, bevel = .05) {
    const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(...p)));
    let g = new THREE.ExtrudeGeometry(sh, { depth: w - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel * .8, bevelThickness: bevel, bevelSegments: 1, steps: 2 });
    g.translate(0, 0, -(w - bevel * 2) / 2); g.rotateY(Math.PI / 2);
    const ys = pts.map(p => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), p = g.attributes.position;
    if (tp !== 1) for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 + (tp - 1) * Math.max(0, (p.getY(i) - y0) / (y1 - y0))));
    g = g.index ? g.toNonIndexed() : g; g.computeVertexNormals(); return this.add(g, col, k);
  }
  wheels(w, zs, r, t = .2) {
    for (const z of zs) for (const x of [-1, 1]) {
      const a = new THREE.CylinderGeometry(r, r, t, 14); a.rotateZ(Math.PI / 2); a.translate(x * (w / 2 - t / 2 + .02), r, z); this.add(a, '#15151a');
      const b = new THREE.CylinderGeometry(r * .58, r * .58, t + .04, 8); b.rotateZ(Math.PI / 2); b.translate(x * (w / 2 - t / 2 + .02), r, z); this.add(b, '#b9bec8');
    } return this;
  }
  lights(w, zf, zr, yf, yr, s = .3, h = .16) {
    for (const x of [-1, 1]) { this.box(s, h, .06, x * (w / 2 - s / 2 - .08), yf, -zf, '#fff3d2', 'lamp'); this.box(s, h, .06, x * (w / 2 - s / 2 - .08), yr, zr, '#ff1d18', 'lamp'); }
    return this;
  }
  done() {
    const o = {};
    for (const k in this.b) {
      let n = 0; this.b[k].forEach(g => n += g.attributes.position.count); if (!n) continue;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), Cc = new Float32Array(n * 3); let i = 0;
      for (const g of this.b[k]) { P.set(g.attributes.position.array, i); N.set(g.attributes.normal.array, i); Cc.set(g.attributes.color.array, i); i += g.attributes.position.count * 3; }
      const g = o[k] = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
    } return o;
  }
}
const plate = (k, z, y, yellow) => k.box(.34, .17, .03, 0, y, z, yellow ? '#ffd426' : '#f4f4f0');

const BUILD = {
  // 大きな銀の格子と、後ろへ跳ね上がる窓枠
  alph(c) {
    const k = new Kit(), ch = '#c6ccd3';
    k.prof([[-2.42, .3], [2.38, .3], [2.48, .55], [2.44, 1.0], [1.95, 1.12], [-2.42, 1.14], [-2.5, .7]], 1.85, c).prof([[-2.38, 1.09], [1.92, 1.07], [1.05, 1.8], [-2.2, 1.85]], 1.8, '#0c1118', 'glass', .88, .03).prof([[-2.28, 1.79], [1.12, 1.77], [.92, 1.89], [-2.08, 1.95]], 1.58, c, 'paint', .97, .04);
    k.box(1.26, .6, .06, 0, .74, -2.48, ch); for (let i = 0; i < 6; i++) k.box(1.14, .045, .04, 0, .5 + i * .096, -2.51, '#121418'); k.box(1.7, .12, .1, 0, .34, -2.44, '#15171b').box(1.7, .07, .05, 0, 1.03, -2.46, ch).box(1.7, .16, .1, 0, .4, 2.46, '#15171b');
    for (const x of [-1, 1]) { k.box(.05, .74, .1, x * .85, 1.44, -.35, '#0c0d10').box(.05, .74, .42, x * .85, 1.44, 1.05, c).box(.05, .74, .14, x * .85, 1.44, 2.18, c).box(.03, .05, 4.3, x * .93, 1.1, 0, ch).box(.03, .05, 3, x * .935, .42, 0, ch).box(.2, .16, .14, x * 1.0, 1.16, -1.25, c); k.box(.34, .1, .06, x * .74, .94, -2.45, '#fff6e2', 'lamp').box(.12, .26, .06, x * .82, .62, -2.46, '#fff6e2', 'lamp').box(.13, .56, .06, x * .8, 1.2, 2.47, '#ff1d18', 'lamp'); }
    k.box(1.5, .07, .06, 0, 1.3, 2.47, '#ff1d18', 'lamp').box(1.2, .06, .05, 0, 1.12, 2.49, ch); plate(k, -2.55, .4); plate(k, 2.52, .82); return k.wheels(1.86, [-1.5, 1.5], .36, .24).done();
  },
  // 黒い樹脂のバンパーと、まっすぐ立った荷室
  lvan(c) {
    const k = new Kit(), b = '#2a2c30';
    k.prof([[-2.05, .3], [1.98, .3], [2.06, .5], [2.02, .76], [1.12, .92], [-2.05, .94], [-2.1, .6]], 1.69, c).prof([[-2.03, .9], [1.08, .89], [.5, 1.4], [-1.95, 1.43]], 1.64, '#10161f', 'glass', .9, .03).prof([[-2.0, 1.37], [.58, 1.36], [.44, 1.47], [-1.9, 1.5]], 1.45, c, 'paint', .98, .04);
    k.box(1.7, .26, .16, 0, .42, -2.06, b).box(1.7, .26, .16, 0, .42, 2.08, b).box(.9, .13, .04, 0, .68, -2.06, b); for (const x of [-1, 1]) { k.box(.05, .5, .1, x * .78, 1.16, .05, c).box(.05, .5, .1, x * .78, 1.16, 1.0, c).box(.05, .5, .16, x * .78, 1.16, 1.92, c).box(.03, .1, 3.4, x * .86, .6, 0, b).box(.16, .12, .1, x * .9, .98, -.8, b); k.box(.34, .17, .06, x * .62, .69, -2.05, '#fff3d2', 'lamp').box(.13, .44, .06, x * .75, .86, 2.09, '#ff1d18', 'lamp'); }
    plate(k, -2.16, .46); plate(k, 2.18, .46); return k.wheels(1.69, [-1.25, 1.27], .3, .18).done();
  },
  // 白と黒の塗り分け、起き上がる前照灯
  coupe(c) {
    const k = new Kit(), b = '#141518';
    k.prof([[-2.02, .2], [1.98, .2], [2.08, .34], [2.08, .5], [-2.1, .5], [-2.1, .34]], 1.63, b).prof([[-2.1, .47], [2.08, .47], [2.03, .64], [.95, .8], [-1.72, .87], [-2.08, .84]], 1.62, c).prof([[-1.82, .84], [.92, .78], [.26, 1.22], [-.74, 1.25]], 1.42, '#10161f', 'glass', .82, .03).prof([[-.86, 1.2], [.34, 1.18], [.2, 1.29], [-.7, 1.32]], 1.17, c, 'paint', 1, .03);
    k.box(1.4, .07, .22, 0, .96, 2.0, b); for (const x of [-1, 1]) { k.box(.3, .17, .2, x * .54, .82, -1.72, c).box(.25, .13, .05, x * .54, .82, -1.83, '#fff3d2', 'lamp').box(.24, .08, .05, x * .56, .56, -2.08, '#ffb04a', 'lamp').box(.46, .15, .05, x * .5, .67, 2.09, '#ff1d18', 'lamp').box(.05, .36, .1, x * .64, 1.03, .28, c).box(.14, .1, .1, x * .82, .9, -.5, b); }
    plate(k, -2.12, .38); plate(k, 2.13, .4); return k.wheels(1.65, [-1.25, 1.25], .3, .2).done();
  },
  kei(c) {
    const k = new Kit();
    k.prof([[-1.68, .28], [1.62, .28], [1.7, .5], [1.66, .78], [1.12, .95], [-1.66, .97], [-1.7, .6]], 1.46, c)
      .prof([[-1.62, .93], [1.08, .93], [.52, 1.54], [-1.5, 1.56]], 1.42, '#10161f', 'glass', .86, .03)
      .prof([[-1.55, 1.5], [.58, 1.5], [.44, 1.6], [-1.42, 1.62]], 1.24, c, 'paint', .96, .04);
    for (const x of [-1, 1]) { k.box(.05, .56, .1, x * .66, 1.24, .12, c); k.box(.05, .56, .12, x * .66, 1.24, 1.36, c); k.box(.16, .12, .1, x * .8, 1.02, -.82, c); }
    k.box(1.4, .16, .1, 0, .36, 1.68, '#2a2c33').box(1.4, .16, .1, 0, .36, -1.68, '#2a2c33').box(.5, .1, .04, 0, .62, -1.7, '#1b1d24');
    for (const x of [-1, 1]) k.box(.14, .46, .06, x * .62, .98, 1.67, '#ff1d18', 'lamp').box(.3, .2, .06, x * .52, .7, -1.68, '#fff3d2', 'lamp');
    plate(k, 1.72, .6, 1); plate(k, -1.74, .4, 1);
    return k.wheels(1.46, [-1.14, 1.14], .29, .18).done();
  },
  sport(c) {
    const k = new Kit();
    k.prof([[-2.1, .25], [2.05, .22], [2.12, .42], [1.3, .72], [-1.6, .86], [-2.12, .82]], 1.8, c)
      .prof([[-1.5, .82], [.9, .72], [.12, 1.18], [-.7, 1.2]], 1.5, '#10161f', 'glass', .78, .03)
      .prof([[-.78, 1.15], [.2, 1.13], [.06, 1.22], [-.66, 1.24]], 1.18, c, 'paint', 1, .03)
      .box(1.7, .06, .34, 0, 1.08, 1.94, c).box(.08, .24, .2, -.6, .95, 1.94, '#22242b').box(.08, .24, .2, .6, .95, 1.94, '#22242b')
      .lights(1.8, 2.02, 2.14, .52, .68, .42, .12);
    plate(k, 2.16, .5); return k.wheels(1.82, [-1.3, 1.32], .33, .26).done();
  },
  sedan(c, taxi) {
    const k = new Kit();
    k.prof([[-2.26, .28], [2.2, .28], [2.28, .5], [2.2, .74], [1.2, .9], [-1.7, .93], [-2.26, .9], [-2.3, .55]], 1.76, c)
      .prof([[-1.75, .89], [1.15, .88], [.42, 1.38], [-1.05, 1.4]], 1.6, '#10161f', 'glass', .82, .03)
      .prof([[-1.14, 1.34], [.5, 1.32], [.34, 1.42], [-1, 1.44]], 1.32, c, 'paint', .97, .04);
    for (const x of [-1, 1]) k.box(.05, .46, .1, x * .73, 1.12, .12, c).box(.16, .11, .1, x * .92, .98, -.7, c);
    k.box(1.66, .14, .08, 0, .38, 2.28, '#2a2c33').box(1.66, .14, .08, 0, .38, -2.26, '#2a2c33').box(.8, .16, .04, 0, .62, -2.27, '#1b1d24').lights(1.76, 2.26, 2.3, .66, .76, .4, .16);
    if (taxi) k.box(.6, .18, .26, 0, 1.53, -.1, '#fff2a8', 'lamp').box(1.79, .13, 3.6, 0, .6, 0, '#e8362b');
    plate(k, 2.33, .56); return k.wheels(1.76, [-1.36, 1.36], .32).done();
  },
  taxi(c) { return BUILD.sedan(c, 1); },
  van(c) {
    const k = new Kit();
    k.prof([[-2.3, .3], [2.28, .3], [2.34, .6], [2.05, .92], [-2.3, 1.02], [-2.34, .6]], 1.74, c)
      .prof([[-2.24, .98], [1.95, .9], [1.0, 1.8], [-2.08, 1.84]], 1.68, '#10161f', 'glass', .88, .03)
      .prof([[-2.14, 1.78], [1.08, 1.76], [.92, 1.88], [-2, 1.92]], 1.48, c, 'paint', .97, .04);
    for (const x of [-1, 1]) for (const z of [-.2, .95, 2.05]) k.box(.05, .84, .12, x * .78, 1.38, z, c);
    k.box(1.66, .16, .08, 0, .4, 2.32, '#2a2c33');
    for (const x of [-1, 1]) k.box(.14, .6, .06, x * .74, 1.12, 2.31, '#ff1d18', 'lamp').box(.42, .16, .06, x * .6, .72, -2.3, '#fff3d2', 'lamp');
    plate(k, 2.36, .66); return k.wheels(1.74, [-1.42, 1.42], .33).done();
  },
  suika() {
    const k = new Kit(), c = '#f3f4f2';
    k.prof([[.55, .34], [1.66, .34], [1.7, .8], [1.55, 1.0], [.55, 1.0]], 1.46, c).prof([[.6, .98], [1.52, .98], [1.2, 1.66], [.6, 1.68]], 1.4, '#10161f', 'glass', .92, .03).prof([[.52, 1.62], [1.24, 1.62], [1.14, 1.76], [.52, 1.78]], 1.32, c)
      .box(1.46, .12, 2.24, 0, .62, .58, c).box(1.46, .3, .06, 0, .82, 1.68, c).box(.06, .3, 2.2, -.7, .82, .58, c).box(.06, .3, 2.2, .7, .82, .58, c).box(1.1, .22, 3, 0, .42, 0, '#2a2c33').lights(1.46, 1.7, 1.7, .72, .5, .26, .14);
    for (let i = 0; i < 9; i++) k.box(.42, .32, .6, -.46 + (i % 3) * .46, .85, -.16 + (i / 3 | 0) * .68, i % 2 ? '#8b6f4c' : '#76603f');
    plate(k, 1.72, .5, 1); return k.wheels(1.46, [-1.1, 1.05], .28, .16).done();
  },
  truck(c, box = '#cfd3d6') {
    const k = new Kit();
    k.prof([[2.3, .5], [4.0, .5], [4.08, 1.2], [3.94, 1.62], [2.3, 1.62]], 2.2, c).prof([[2.34, 1.58], [3.92, 1.58], [3.6, 2.5], [2.34, 2.54]], 2.14, '#10161f', 'glass', .94, .03).prof([[2.28, 2.46], [3.66, 2.46], [3.3, 2.86], [2.28, 2.9]], 2.05, c)
      .box(2.35, 2.5, 6.1, 0, 2.04, 1.02, box).box(1.2, .4, 7.8, 0, .62, 0, '#24262d').box(2.3, .14, .1, 0, .52, 4.04, '#c9a21e').box(2.2, .3, .08, 0, .5, -4.02, '#2a2c33');
    for (const x of [-1, 1]) k.box(.36, .2, .06, x * .85, .72, 4.08, '#ff1d18', 'lamp').box(.36, .22, .06, x * .82, .86, -4.08, '#fff3d2', 'lamp').box(.12, .5, .2, x * 1.24, 1.9, -3.7, '#1b1d24');
    plate(k, 4.1, .52); return k.wheels(2.3, [-3.0, 1.9, 2.9], .46, .3).done();
  },
  move() { return BUILD.truck('#8a4a1c', '#d9d6ce'); },
  tuna() { return BUILD.truck('#223f66', '#cfd6dc'); },
  paper() { return BUILD.truck('#33584a', '#cdd1cc'); },
  police() {
    const k = new Kit(), g = BUILD.sedan('#eceded'); for (const n in g) k.b[n].push(g[n]);
    k.box(1.8, .36, 4.3, 0, .46, 0, '#17181b').box(1.3, .12, .3, 0, 1.46, -.1, '#22242a'); for (const x of [-.42, .42]) k.box(.44, .16, .28, x, 1.54, -.1, '#ff2a20', 'lamp'); return k.done();
  },
  tram() {
    const k = new Kit(), c = '#2f5b4a'; k.prof([[-6, .45], [6, .45], [6.15, 1.4], [6.05, 1.7], [-6.05, 1.7], [-6.15, 1.4]], 2.3, c).prof([[-6, 1.66], [6, 1.66], [5.85, 2.75], [-5.85, 2.75]], 2.26, '#10161f', 'glass', .98, .03).prof([[-6, 2.7], [6, 2.7], [5.7, 3.2], [-5.7, 3.2]], 2.28, '#e8dfc6')
      .box(2.33, .2, 11.8, 0, 1.36, 0, '#e8dfc6').box(1.3, .32, .06, 0, 2.92, -6, '#fff2c4', 'lamp').box(.12, 1, 1.6, 0, 3.7, 0, '#33363a').box(2, .3, 9, 0, .3, 0, '#1c1d20');
    for (const z of [-4.4, -2.2, 0, 2.2, 4.4]) for (const x of [-1, 1]) k.box(.05, 1.1, .2, x * 1.12, 2.2, z, '#e8dfc6'); k.box(.4, .3, .06, 0, 1.1, -6.16, '#fff3d2', 'lamp'); for (const x of [-.8, .8]) k.box(.22, .2, .06, x, 1.1, 6.16, '#ff1d18', 'lamp'); return k.done();
  },
  loco() {
    const k = new Kit(), c = '#7c2f26'; k.box(2.8, 2.6, 14.4, 0, 2.2, 0, c).box(2.84, .24, 14.5, 0, 1.4, 0, '#d9d4c6').box(2.3, .9, .1, 0, 2.95, -7.2, '#10161f', 'glass').box(2.3, .9, .1, 0, 2.95, 7.2, '#10161f', 'glass').box(2.5, .5, 12, 0, 3.7, 0, '#4a4d50').box(2.4, .8, 13, 0, .55, 0, '#1c1d20');
    for (const z of [-7.25, 7.25]) for (const x of [-.95, .95]) k.box(.4, .3, .06, x, 1.8, z, '#fff3d2', 'lamp'); return k.done();
  },
  wagon(c) { const k = new Kit(); k.box(2.5, .3, 14.6, 0, 1, 0, '#3a3c40').box(2.2, .7, 12, 0, .5, 0, '#1c1d20'); for (const z of [-3.65, 3.65]) { k.box(2.5, 2.5, 7, 0, 2.42, z, c); for (let i = -3; i < 3.4; i += .8) k.box(2.54, 2.3, .1, 0, 2.42, z + i, '#2a2c30'); } return k.done(); },
  bus(c) {
    const k = new Kit();
    k.prof([[-5.4, .4], [5.4, .4], [5.5, 1.3], [5.42, 1.62], [-5.46, 1.62]], 2.5, c).prof([[-5.38, 1.58], [5.4, 1.58], [5.1, 2.78], [-5.3, 2.8]], 2.48, '#10161f', 'glass', .97, .03).prof([[-5.42, 2.74], [5.16, 2.74], [4.98, 3.2], [-5.36, 3.22]], 2.44, c)
      .box(2.53, .22, 10, 0, 1.12, 0, '#ffffff').box(1.5, .3, .05, 0, 2.95, 5.44, '#ffcf5a', 'lamp').box(2.3, .9, .05, 0, 1.0, 5.48, c);
    for (const z of [-3.4, -1.7, 0, 1.7, 3.4]) for (const x of [-1, 1]) k.box(.05, 1.2, .14, x * 1.23, 2.2, z, c);
    k.lights(2.5, 5.48, 5.52, .8, .95, .4, .26); plate(k, 5.54, .62); return k.wheels(2.5, [-3.7, 3.1], .5, .3).done();
  },
};
const COLORS = {
  alph: ['#101114', '#101114', '#e6e6e8'], lvan: ['#eceded', '#eceded', '#a9adb0'], coupe: ['#ecebe6'], truck: ['#2b405c'],
  sedan: ['#e9eaec', '#22252c', '#8d97a5', '#7c1620', '#1f3b78'], van: ['#f0f0ee', '#30343c', '#7b8794', '#5a2f6b'], taxi: ['#f2c21a', '#1c1f26'],
  bus: ['#3a4a6b', '#6b2a30', '#2f5550'], kei: ['#6f8a86', '#8d8078', '#c9c7c0'], sport: ['#d81e1e'], suika: [''], move: [''], tuna: [''], paper: [''], police: [''], tram: [''], loco: [''], wagon: ['#8c3b2c', '#2c5a78', '#6e7a3a', '#7c7f84'],
};
const LABEL = {
  move: ['北都引越', 'HOKUTO MOVING', '#7a3b12', '#d9d6ce'], tuna: ['湾岸冷蔵', 'WANGAN COLD STORAGE', '#1d3557', '#cfd6dc'], paper: ['東浜運輸', 'HIGASHIHAMA LOGISTICS', '#26483a', '#cdd1cc'],
};
const cache = new Map(), labels = {};
function label(t) {
  if (labels[t]) return labels[t];
  const [a, b, fg, bg] = LABEL[t], tex = canvasTex(1024, 440, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.fillRect(0, h - 40, w, 24); g.textAlign = 'center'; g.font = `700 190px "BIZ UDPGothic","Yu Gothic",sans-serif`; g.fillText(a, w / 2, 220, w - 60); g.font = `700 62px "BIZ UDPGothic","Yu Gothic",sans-serif`; g.fillText(b, w / 2, 345, w - 60); });
  const mk = (w, h, x, y, z, r) => { const g = new THREE.PlaneGeometry(w, h); g.rotateY(r); g.translate(x, y, z); return g; };
  const gs = [mk(5.7, 2.3, 1.185, 2.06, 1, Math.PI / 2), mk(5.7, 2.3, -1.185, 2.06, 1, -Math.PI / 2), mk(2.2, 1.9, 0, 2.2, 4.08, 0)];
  return labels[t] = { gs, mat: new THREE.MeshStandardMaterial({ map: tex, roughness: .6 }) };
}
export function makeCar(type, color) {
  const cs = COLORS[type]; color ??= cs[Math.random() * cs.length | 0];
  const key = type + color; let g = cache.get(key); if (!g) cache.set(key, g = BUILD[type](color));
  const o = new THREE.Group(); o.rotation.order = 'YXZ';
  for (const [k, m] of [['paint', paintMat], ['glass', glassMat], ['lamp', lampMat]]) if (g[k]) { const x = new THREE.Mesh(g[k], m); x.castShadow = k === 'paint'; o.add(x); }
  if (LABEL[type]) { const l = label(type); l.gs.forEach(q => o.add(new THREE.Mesh(q, l.mat))); }
  o.userData = { type, color };
  return o;
}
// へこみ用に、形を自分専用に持つ車を作る
export function makeOwnCar(type, color) {
  const o = makeCar(type, color); o.children.forEach(m => { m.geometry = m.geometry.clone(); m.userData.rest = m.geometry.attributes.position.array.slice(); }); return o;
}
const hash = (x, y, z) => { const s = Math.sin(Math.round(x * 20) * 12.9 + Math.round(y * 20) * 78.2 + Math.round(z * 20) * 37.7) * 43758.5; return s - Math.floor(s) - .5; };
export function dent(car, px, py, pz, dx, dy, dz, amt, rad = 1.5) {
  car.children.forEach(m => {
    const p = m.geometry.attributes.position; if (!m.userData.rest) return; const r = m.userData.rest;
    for (let i = 0; i < p.count; i++) {
      const x = r[i * 3], y = r[i * 3 + 1], z = r[i * 3 + 2], k = Math.max(0, 1 - Math.hypot(x - px, y - py, z - pz) / rad), a = amt * k * k * (3 - 2 * k), n = hash(x, y, z) * amt * .55 * Math.min(1, k * 2);
      p.setXYZ(i, p.getX(i) + dx * a + n, Math.max(.05, p.getY(i) + dy * a + n * .7), p.getZ(i) + dz * a + n);
    } p.needsUpdate = true; m.geometry.computeVertexNormals();
  });
}
export function repair(car) { car.children.forEach(m => { m.geometry.attributes.position.array.set(m.userData.rest); m.geometry.attributes.position.needsUpdate = true; m.geometry.computeVertexNormals(); }); }
