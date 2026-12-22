// 結果を1枚の画像と、Xへの投稿文にまとめる。文には人名・地名・会社名を入れない。
const M = '"Shippori Mincho B1","Yu Mincho",serif', B = '"BIZ UDPGothic","Yu Gothic",Meiryo,sans-serif', $ = id => document.getElementById(id);
// 公開したら、ここにゲームのURLを入れる。投稿文と画像の両方に付く
export const GAME_URL = 'https://yomogisanbo.github.io/jidan-drive/';
const TAG = '#示談ドライブ', KIND = '公道レースゲーム';
let blob = null, text = '', url = '', dl = null;

const man = n => n >= 1e8 ? `${Math.floor(n / 1e8)}億${Math.floor(n % 1e8 / 1e4).toLocaleString('ja-JP')}万円` : n >= 1e4 ? `${Math.floor(n / 1e4).toLocaleString('ja-JP')}万円` : `${Math.round(n).toLocaleString('ja-JP')}円`;
// 「免許取消（欠格期間 10年）」→「免許取消10年」
const short = s => s.replace(/（欠格期間 (\d+)年）/, '$1年').replace('免許停止 ', '免許停止');
export function postText(d) {
  const a = []; a.push(d.yen ? `損害賠償${man(d.yen)}。` : '損害賠償0円。'); if (/^免許/.test(d.license)) a.push(short(d.license) + '。'); else if (!d.pts) a.push('違反なし。');
  if (d.dead) a.push(`死者${d.dead}名。`); if (d.loan) a.push(d.loan + '。'); else a.push(d.crashes ? `${d.car}で事故${d.crashes}件。` : `${d.car}で無事故。`);
  return a.join('\n') + `\n\n${KIND} ${TAG}`;
}

export async function drawCard(d) {
  const W = 1080, H = 1350, X = 64, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), lic = short(d.license);
  const rows = [['車', d.car], ['結果', d.result], ['事故', `${d.crashes}件`], ['死者 / 負傷者', `${d.dead}名 / ${d.hurt}名`], ['違反点数', `${d.pts}点`]];
  const all = rows.flat().join('') + lic + d.sum + (d.loan || '') + TAG + KIND + '損害賠償額ゲーム画面';
  try { await Promise.race([Promise.all([`800 60px ${M}`, `700 40px ${B}`, `400 40px ${B}`].map(f => document.fonts.load(f, all))), new Promise(r => setTimeout(r, 2500))]); } catch { }
  const put = (t, x, y, size, w, fam, col, al, max = 2000) => { g.textAlign = al; g.fillStyle = col; do g.font = `${w} ${size}px ${fam}`; while (g.measureText(t).width > max && --size > 20); g.fillText(t, x, y); };
  g.fillStyle = '#f1efe9'; g.fillRect(0, 0, W, H);
  const ph = 608, k = Math.max(W / d.photo.width, ph / d.photo.height); g.save(); g.beginPath(); g.rect(0, 0, W, ph); g.clip(); g.drawImage(d.photo, (W - d.photo.width * k) / 2, (ph - d.photo.height * k) / 2, d.photo.width * k, d.photo.height * k); g.restore();
  g.fillStyle = 'rgba(10,11,14,.78)'; g.fillRect(0, ph - 52, 196, 52); put('ゲーム画面', 24, ph - 16, 29, 700, B, '#fff', 'left');
  put('損害賠償額', X, 678, 36, 700, B, '#191a1e', 'left'); put(d.sum, X - 4, 800, 132, 800, M, '#a5140e', 'left', W - X * 2);
  put(lic, X, 890, 58, 800, M, '#191a1e', 'left', 560); if (d.loan) put(d.loan, W - X, 888, 36, 700, B, '#191a1e', 'right', 420);
  g.fillStyle = '#191a1e'; g.fillRect(X, 922, W - X * 2, 3); let y = 984; for (const [a, b] of rows) { put(a, X, y, 34, 400, B, '#55565b', 'left'); put(b, W - X, y, 37, 700, B, '#191a1e', 'right', 640); y += 56; }
  g.fillStyle = '#191a1e'; g.fillRect(0, H - 88, W, 88); put(`${KIND}　${TAG}`, X, H - 32, 34, 700, B, '#fff', 'left'); if (GAME_URL) put(GAME_URL.replace(/^https?:\/\/|\/$/g, ''), W - X, H - 32, 28, 400, B, '#d9d6cf', 'right', 430);
  return c;
}
const say = t => { $('shareT').textContent = t; };
const file = () => new File([blob], 'result.png', { type: 'image/png' });
export async function openCard(d) {
  text = postText(d); $('shareM').textContent = text + (GAME_URL ? '\n' + GAME_URL : ''); say('画像を作っています'); $('postX').href = 'https://x.com/intent/post?text=' + encodeURIComponent(text) + (GAME_URL ? '&url=' + encodeURIComponent(GAME_URL) : '');
  $('share').hidden = false; $('shareI').removeAttribute('src'); $('saveI').disabled = true; const c = await drawCard(d); blob = await new Promise(r => c.toBlob(r, 'image/png')); if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); $('shareI').src = url; $('saveI').disabled = false;
  let ok = false; try { ok = self === top && matchMedia('(pointer:coarse)').matches && !!navigator.canShare?.({ files: [file()] }); } catch { } $('sendI').hidden = !ok; say(ok ? '「画像つきで投稿」を押して、Xを選んでください' : '画像を保存してからXを開き、投稿に画像を付けてください');
}
export function setupCard() {
  // 埋め込みページでは専用の保存機能を使い、ふつうのブラウザではそのまま保存する
  window.claude?.use?.('downloads').then(x => { dl = x; }).catch(() => { });
  $('saveI').onclick = async () => {
    try { if (dl) await dl.save({ filename: 'result.png', data: blob }); else if (self === top) { const a = document.createElement('a'); a.href = url; a.download = 'result.png'; a.click(); } else return say('画像を長押しして保存してください'); say('保存しました。次に「Xを開く」を押してください'); }
    catch { say('保存されませんでした。画像の長押しでも保存できます'); }
  };
  $('sendI').onclick = async () => { try { await navigator.share({ files: [file()], text: text + (GAME_URL ? '\n' + GAME_URL : '') }); } catch { } };
  $('closeI').onclick = () => { $('share').hidden = true; };
}
