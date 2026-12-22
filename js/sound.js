// 音はすべてその場で合成する
const VOICES = ['p1', 'p1b', 'p2', 'p2b', 'p3', 'p3b', 'pstop', 'pcrash', 'start', 'r300', 'l300', 'r', 'l', 'narrow', 'cross', 'cam', 'bypass', 'signal', 'km1', 'goal', 'acc', 'curve'], MV = .3, bank = {};
let rd, rb, si, navSrc, polSrc, joint = 0, clk = 0;
let A, master, music, sfx, eng, wind, noiseBuf, timer, step = 0, next = 0, muted = false;
const now = () => A.currentTime;
export const sound = {
  get muted() { return muted; },
  init() {
    if (A) { A.resume(); return; }
    const K = window.AudioContext || window.webkitAudioContext; if (!K) return; A = new K();
    master = A.createGain(); master.gain.value = muted ? 0 : .8; const cp = A.createDynamicsCompressor(); master.connect(cp).connect(A.destination);
    music = A.createGain(); music.gain.value = MV; music.connect(master); sfx = A.createGain(); sfx.connect(master);
    noiseBuf = A.createBuffer(1, A.sampleRate * 2, A.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // エンジン
    const g = A.createGain(), f = A.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 700; f.connect(g).connect(sfx);
    const o = ['sawtooth', 'square', 'sawtooth'].map((t, i) => { const x = A.createOscillator(), v = A.createGain(); x.type = t; v.gain.value = [.5, .3, .22][i]; x.connect(v).connect(f); x.start(); return x; }); eng = { g, f, o };
    const n = A.createBufferSource(), nf = A.createBiquadFilter(), ng = A.createGain(); n.buffer = noiseBuf; n.loop = true; nf.type = 'bandpass'; nf.frequency.value = 600; nf.Q.value = .5; ng.gain.value = 0; n.connect(nf).connect(ng).connect(sfx); n.start(); wind = { f: nf, g: ng };
    const loop = (type, f, q) => { const n = A.createBufferSource(), b = A.createBiquadFilter(), g = A.createGain(); n.buffer = noiseBuf; n.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; n.connect(b).connect(g).connect(sfx); n.start(); return { f: b, g }; };
    rd = loop('lowpass', 420, .6); rb = loop('lowpass', 130, 1).g; const sg = A.createGain(), sf = A.createBiquadFilter(); sg.gain.value = 0; sf.type = 'lowpass'; sf.frequency.value = 2400; sf.connect(sg).connect(sfx); si = { g: sg, o: ['sawtooth', 'triangle'].map(y => { const o = A.createOscillator(); o.type = y; o.frequency.value = 420; o.connect(sf); o.start(); return o; }) };
    for (const k of VOICES) fetch(`voice/${k}.wav`).then(r => r.arrayBuffer()).then(b => A.decodeAudioData(b)).then(b => { bank[k] = b; }).catch(() => { });
  },
  mute(v) { muted = v; if (A) master.gain.setTargetAtTime(v ? 0 : .8, now(), .02); },
  engine(v, on = 1) {
    if (!A) return; const top = [9, 18, 28, 39, 60], i = top.findIndex(t => v < t), lo = i ? top[i - 1] : 0, r = .38 + .62 * (v - lo) / (top[i] - lo), hz = (34 + r * 92) * (this.pit || 1), t = now();
    eng.o[0].frequency.setTargetAtTime(hz, t, .04); eng.o[1].frequency.setTargetAtTime(hz * .5, t, .04); eng.o[2].frequency.setTargetAtTime(hz * 2.01, t, .04); eng.f.frequency.setTargetAtTime(320 + r * 900, t, .05);
    eng.g.gain.setTargetAtTime(on * .16, t, .06); wind.f.frequency.setTargetAtTime(300 + v * 32, t, .1); wind.g.gain.setTargetAtTime(on * Math.min(.42, v * v / 5200), t, .1);
  },
  noise(dur, freq, vol, type = 'lowpass', to, at = 0, q = .7) {
    if (!A) return; const t = now() + at, s = A.createBufferSource(), f = A.createBiquadFilter(), g = A.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(f).connect(g).connect(sfx); s.start(t, Math.random()); s.stop(t + dur);
  },
  tone(hz, dur, vol, type = 'square', to, at = 0, bus) {
    if (!A) return; const t = now() + at, o = A.createOscillator(), g = A.createGain(); o.type = type; o.frequency.setValueAtTime(hz, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(bus || sfx); o.start(t); o.stop(t + dur);
  },
  // 衝突 → 途切れる → 相手側の映像（急ブレーキと衝突） → 印字
  crash(o) {
    if (!A) return; const t = now(); this.engine(0, 0); this.road(0, 0); music.gain.cancelScheduledValues(t); music.gain.setValueAtTime(0, t); music.gain.setTargetAtTime(MV, t + o.end, .6); if (navSrc) try { navSrc.stop(); } catch { }
    this.noise(.2, 5200, 1.1, 'lowpass', 400); this.tone(95, .2, 1, 'sine', 40); this.noise(1.0, 420, .1, 'bandpass', 380, .22, .8);
    this.noise(.55, 2300, .32, 'bandpass', 1700, .66, 14); this.tone(1240, .5, .07, 'sawtooth', 980, .68); this.noise(.75, 4600, 1.2, 'lowpass', 120, 1.2); this.tone(88, .8, 1, 'sine', 24, 1.2); this.noise(.25, 2800, .7, 'highpass', 0, 1.2);
    for (let i = 0; i < 14; i++) this.noise(.05, 4200 + Math.random() * 3000, .15, 'bandpass', 0, 1.25 + Math.random() * .5, 8); this.noise(.05, 2400, .5, 'bandpass', 0, o.at, 3); this.tone(392, 1.1, .1, 'sawtooth', 388, o.end + .1); this.tone(494, 1.1, .08, 'sawtooth', 490, o.end + .1);
  },
  bump() { this.noise(.18, 1600, .6, 'lowpass', 200); this.tone(160, .16, .5, 'triangle', 50); },
  scrape() { this.noise(.12, 3600, .25, 'bandpass', 2400, 0, 3); },
  whoosh() { this.noise(.36, 380, .75, 'bandpass', 1900); this.noise(.3, 120, .5, 'lowpass', 60); },
  horn() { for (const f of [392, 494]) this.tone(f, .75, .16, 'sawtooth', f * .8); },
  cone() { this.noise(.1, 900, .45, 'lowpass', 200); this.tone(240, .08, .3, 'triangle', 110); },
  count(go) { this.tone(go ? 62 : 74, go ? .5 : .3, .8, 'sine', 40); },
  check() { this.tone(660, 1.2, .1, 'sine'); this.tone(990, 1.5, .06, 'sine', 0, .1); }, msg() { this.tone(1318, .22, .07, 'sine'); this.tone(1047, .34, .07, 'sine', 0, .13); },
  pause(h) { if (A) h ? A.suspend() : A.resume(); },
  beep() { this.tone(1760, .07, .09, 'square'); this.tone(1760, .07, .09, 'square', 0, .11); }, click(o) { this.noise(.018, o ? 2600 : 1900, .5, 'bandpass', 0, 0, 5); }, shutter() { this.noise(.05, 6000, .6, 'highpass'); this.noise(.06, 3000, .5, 'bandpass', 0, .09, 3); },
  ding(vol, k) { this.tone(k ? 742 : 698, .3, .26 * vol, 'triangle'); this.tone(k ? 1484 : 1396, .16, .08 * vol, 'sine'); },
  chime() { this.tone(1174.7, .5, .2, 'sine'); this.tone(1568, .6, .2, 'sine', 0, .11); },
  // 路面の音：0 街, 1 高架（継ぎ目）, 2 草地
  road(sp, kind, s) { if (!A) return; const t = now(); rd.g.gain.setTargetAtTime(Math.min(.5, sp / 46 * (kind === 2 ? .9 : .3)), t, .1); rd.f.frequency.setTargetAtTime(kind === 2 ? 240 : 420 + sp * 8, t, .1); if (kind === 1 && Math.floor(s / 17) !== joint) { joint = Math.floor(s / 17); this.noise(.06, 190, .5, 'lowpass'); this.noise(.06, 170, .45, 'lowpass', 0, .075); } },
  siren(vol, time = 0) { if (!A) return; const t = now(), k = (time % 5) / 5, f = k < .5 ? 420 + 460 * Math.min(1, k * 2.4) : 880 - 460 * Math.min(1, (k - .5) * 2.2); si.g.gain.setTargetAtTime(vol * .13, t, .08); si.o.forEach((o, i) => o.frequency.setTargetAtTime(f * (1 + i * .004), t, .05)); },
  rumble(vol) { if (!A) return; rb.gain.setTargetAtTime(vol * .9, now(), .1); if (vol > .1 && now() > clk) { clk = now() + .46; this.noise(.05, 900, .5 * vol, 'bandpass'); this.noise(.05, 800, .45 * vol, 'bandpass', 0, .09); } },
  // 声。ナビは先に「ポン」を鳴らし、重なったら新しい方を優先する
  voice(k, vol = 1, isNav) {
    const b = bank[k]; if (!A || !b) return; const s = A.createBufferSource(), g = A.createGain(); s.buffer = b; g.gain.value = vol * (isNav ? .85 : 1); s.connect(g).connect(sfx); if (isNav) { if (navSrc) try { navSrc.stop(); } catch { } navSrc = s; this.chime(); s.start(now() + .5); } else { if (polSrc) try { polSrc.stop(); } catch { } polSrc = s; s.start(); }
    const t = now(); music.gain.setTargetAtTime(MV * .45, t, .1); music.gain.setTargetAtTime(MV, t + b.duration + .6, .4);
  },
  tick() { this.noise(.035, 3000, .22, 'bandpass', 0, 0, 4); }, 
  thunder() { this.noise(2.4, 700, .75, 'lowpass', 50, .25); }, low() { this.tone(56, .16, .9, 'sine', 36); this.tone(52, .14, .6, 'sine', 34, .22); },
  goal() { [220, 330, 440, 523].forEach((f, i) => this.tone(f, 3.6, .1, 'sine', 0, i * .4)); }, over() { this.tone(110, 4, .3, 'sine', 104); this.tone(165, 4, .1, 'triangle', 155, .2); this.noise(4.5, 240, .5, 'lowpass', 900, .3); },
  // 低い持続音と心音、ときどきピアノ
  play() {
    if (!A) return; this.stop(); music.gain.cancelScheduledValues(now()); music.gain.setValueAtTime(0, now()); music.gain.linearRampToValueAtTime(MV, now() + 2); step = 0; next = now() + .05; const S = 60 / 104 / 2, m = n => 440 * Math.pow(2, (n - 69) / 12), roots = [38, 38, 34, 37], notes = [[74, 0, 0, 77, 0, 0, 69, 0], [0, 0, 74, 0, 0, 0, 0, 0], [70, 0, 0, 74, 0, 0, 77, 0], [0, 0, 73, 0, 0, 69, 0, 0]];
    timer = setInterval(() => { if (next < now() - .3) next = now() + .05; while (next < now() + .2) {
      const i = step % 8, bar = (step >> 3) % 8, rt = roots[bar >> 1], d = Math.max(0, next - now());
      if (i === 0) for (const [n, v, k] of [[rt, .3, 'sawtooth'], [rt + .07, .26, 'sawtooth'], [rt + 7, .1, 'triangle']]) pad(m(n), S * 9, v, k, d);
      if (i === 0 || i === 1 || i === 4 || i === 5) this.tone(i % 4 ? 62 : 74, .2, i % 4 ? .45 : .8, 'sine', 36, d, music); this.tone(m(rt + 12), S * .7, .07, 'sawtooth', 0, d, music);
      const n = step > 31 && notes[bar >> 1][i]; if (n && bar % 2 === 0) { this.tone(m(n), 2.4, .16, 'sine', 0, d, music); this.tone(m(n) * 2, 1, .05, 'sine', 0, d, music); } next += S; step++; } }, 60);
  },
  stop() { clearInterval(timer); },
};
function pad(f, dur, v, type, at) { const t = now() + at, o = A.createOscillator(), l = A.createBiquadFilter(), g = A.createGain(); o.type = type; o.frequency.value = f; l.type = 'lowpass'; l.frequency.setValueAtTime(180, t); l.frequency.linearRampToValueAtTime(520, t + dur * .5); l.frequency.linearRampToValueAtTime(160, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .5); g.gain.setValueAtTime(v, t + dur - .5); g.gain.linearRampToValueAtTime(0, t + dur); o.connect(l).connect(g).connect(music); o.start(t); o.stop(t + dur); }
