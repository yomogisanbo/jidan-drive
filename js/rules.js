// 交通違反の点数・反則金と、賠償額の計算。
// 点数・反則金：警視庁「交通違反の点数一覧表」「反則行為の種別及び反則金一覧表」（2026年4月1日更新、普通車）
// 人損：国土交通省「自賠責保険の支払基準」。物損の道路設備：自動車メディアの記事による目安。そのほかはゲーム上の想定額。
import { secAt, SIGNALS } from './world.js';
const rnd = (a, b) => a + Math.random() * (b - a), ri = (a, b) => Math.round(rnd(a, b)), pick = a => a[Math.random() * a.length | 0];

export const RULE = {
  signal: ['信号無視', 2, 9000, 12000], rail: ['遮断踏切立入り', 2, 12000, 15000], wrong: ['通行区分違反', 2, 9000, 12000], unsafe: ['安全運転義務違反', 2, 9000, 12000], cop: ['緊急車妨害', 1, 6000, 7000],
  hitrun: ['救護義務違反（ひき逃げ）', 35, 0], leave: ['危険防止措置義務違反（あて逃げ）', 5, 0],
};
// 超過速度 → [名前, 点数, 反則金]。30km/h以上は反則金の対象外（表に記載なし）
export function speeding(over) {
  const b = over < 15 ? [1, 9000, 12000] : over < 20 ? [1, 12000, 15000] : over < 25 ? [2, 15000, 20000] : over < 30 ? [3, 18000, 25000] : over < 50 ? [6, 0] : [12, 0];
  const n = over < 20 ? '20km/h未満' : over < 25 ? '20km/h以上' : over < 30 ? '25km/h以上' : over < 50 ? '30km/h以上' : '50km/h以上';
  return ['速度超過（' + n + '）', ...b];
}
// 処分（前歴なし）
export function penalty(p, hitrun) {
  if (hitrun && p >= 35) return `免許取消（欠格期間 ${p >= 70 ? 10 : 3 + Math.floor((p - 35) / 5)}年）`;
  if (p >= 15) return `免許取消（欠格期間 ${p >= 45 ? 5 : p >= 40 ? 4 : p >= 35 ? 3 : p >= 25 ? 2 : 1}年）`;
  if (p >= 6) return `免許停止 ${p >= 12 ? 90 : p >= 9 ? 60 : 30}日`; return p ? '処分なし（累積のみ）' : '違反なし';
}

const CREW = { alph: [1, 5], sedan: [1, 3], van: [1, 4], taxi: [1, 3], police: [2, 2], bus: [6, 18], tram: [8, 22], wagon: [0, 0] };
const AFTER = [['14級', 750000], ['12級', 2240000], ['9級', 6160000], ['7級', 10510000], ['4級', 18890000]];
const COM = { lvan: 9000, taxi: 22000, bus: 46000, move: 28000, tuna: 31000, paper: 27000, suika: 12000, tram: 180000 };

// 事故1件の損害を計算する。hits: [{type, spilt, first}]
export function assess({ hits, dv, wall, s, TYPES, rails, own }) {
  const items = [], add = (g, name, n, unit, yen) => { items.push({ g, name, n, unit, yen: Math.round(yen) }); }, S = secAt(s); let hurt = 0, dead = 0, worst = 0;
  const O = TYPES[own.k]; if (own.k === 'bus') for (let i = ri(3, 9); i > 0; i--) { const x = dv * rnd(.3, .75); if (x < 6) continue; hurt++; const d = x > 22 ? ri(15, 40) : ri(4, 14); worst = Math.max(worst, d >= 30 ? 9 : d >= 15 ? 6 : 3); add('人損', '自車の乗客　治療費', 1, '名', d * rnd(6200, 14800)); add('人損', '自車の乗客　慰謝料', d, '日', d * 4300); }
  if (O.cargo && dv > 14) { const n = ri(...O.cargo.n); add('物損', '自車の' + O.cargo.name, n, O.cargo.unit, n * O.cargo.yen); }
  for (const h of hits) {
    const T = TYPES[h.type], heavy = T.m > 4, x0 = dv * (O.m > 4 ? 1.25 : 1) * (h.first ? 1 : .62) / (heavy ? 1.7 : 1), train = h.type === 'loco' || h.type === 'wagon';
    const [a, b] = CREW[h.type] || [1, 1]; let people = train ? 0 : ri(a, b);
    for (let i = 0; i < people; i++) {
      const x = x0 * rnd(.7, 1.2); if (heavy && Math.random() < .5) continue; if (x < 7) continue;
      if (x > 46 && dead < 2 && Math.random() < .5) {
        dead++; worst = Math.max(worst, 20); add('人損', '葬儀費', 1, '名', 1000000); add('人損', '死亡慰謝料（本人・遺族）', 1, '名', 4000000 + pick([5500000, 6500000, 7500000]) + (Math.random() < .5 ? 2000000 : 0)); add('人損', '死亡逸失利益', 1, '名', ri(9800000, 15400000)); continue;
      }
      hurt++; const d = x > 30 ? ri(32, 160) : x > 18 ? ri(15, 29) : ri(5, 14), off = Math.ceil(d * rnd(.3, .7)), af = d >= 90 && Math.random() < .55;
      worst = Math.max(worst, d >= 90 || af ? 13 : d >= 30 ? 9 : d >= 15 ? 6 : 3); add('人損', '治療費', 1, '名', d * rnd(6200, 14800)); add('人損', '休業損害', off, '日', off * 6100); add('人損', '入通院慰謝料', d, '日', d * 4300); if (af) { const [g, y] = pick(AFTER); add('人損', `後遺障害 ${g}`, 1, '名', y); }
    }
    if (train) { if (h.first) { add('物損', '鉄道車両・線路の復旧', 1, '件', ri(62000000, 113470000)); add('物損', '運休・振替輸送', 1, '件', ri(3800000, 12600000)); hurt++; worst = Math.max(worst, 6); add('人損', '治療費', 1, '名', ri(120000, 480000)); } continue; }
    const p = rnd(...T.price), total = x0 > 22; add('物損', `${T.name}（${total ? '全損・時価額' : '修理費'}）`, 1, '台', total ? p : p * rnd(.14, .42)); add('物損', 'レッカー・保管料', 1, '台', ri(28600, heavy ? 286000 : 74800));
    const days = ri(14, 38); if (COM[h.type]) add('物損', '休車損', days, '日', days * COM[h.type]); else add('物損', '代車料', days, '日', days * 7700);
    if (T.cargo && h.spilt) { const n = ri(...T.cargo.n); add('物損', T.cargo.name, n, T.cargo.unit, n * T.cargo.yen); }
  }
  let build = false; const nearSig = SIGNALS.some(i => Math.abs(i - s) < 16);
  if (wall || rails) {
    const e = S.edge; if (e === 'rail') { add('物損', 'ガードレールの交換工事', Math.max(1, Math.min(4, rails)), 'か所', Math.max(1, Math.min(4, rails)) * ri(204000, 268000)); if (wall && Math.random() < .35) add('物損', '電柱の交換', 1, '本', ri(300000, 600000)); }
    if (e === 'conc') add('物損', '高欄の補修', 1, 'か所', ri(380000, 940000)); if (e === 'shop' && wall) { build = true; add('物損', '店舗の修理', 1, '軒', ri(2400000, 8600000)); add('物損', '店舗の休業損害', ri(20, 60), '日', ri(900000, 4200000)); }
    if (e === 'cont' && wall) add('物損', 'コンテナと中の貨物', 1, '本', ri(1800000, 9400000)); if (e === 'grass' && wall) add('物損', '堤防の復旧', 1, 'か所', ri(620000, 1480000)); if (nearSig && wall) add('物損', '信号機と制御機', 1, '基', ri(500000, 2900000));
  }
  add('物損', '道路の清掃・規制', 1, '回', ri(86000, 312000));
  return { items, hurt, dead, worst: worst || (build ? 3 : 0), sum: items.reduce((t, i) => t + i.yen, 0), build };
}
