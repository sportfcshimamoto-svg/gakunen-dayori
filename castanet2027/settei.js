// はじめの設定のページ。入れた内容はこのブラウザに覚える（インターネットには送らない）。
//  1 学年・クラス、2 時間割、5 連絡帳の設定 … castanet:settei（週案・連絡帳へは「設定コード」で渡す）
//  3 行事予定のリンク … 学年だよりと同じ場所（gakunen-dayori:v1:sheet）に覚える
//  4 カリキュラム … 学年だよりと同じ場所（gakunen-dayori:curriculum の学年ごと）に覚える
//  ★ 学校の設定（教務のスプレッドシート）… 教務が送るリンク（settei.html#school=ID）で開くと、ID を castanet:school に覚えて、開くたびに読みなおす。
//     学年を選ぶと、クラスの数・時間割（今の期間）・行事予定・カリキュラム・連絡帳の決まりを学校の設定から入れる（手で入れる欄は閉じる）
import { extractCurriculumHtml } from '../lib/curriculum-paste.js';
import { sheetIdOf, fetchSchool, classCount, gridToTsv, currentPeriod } from './school.js';

const S = window.Settei;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const DAYS = ['月', '火', '水', '木', '金'];
const SLOTS = ['朝', '1', '2', '3', '4', '5', '6'];
const DAYORI_KEY = 'gakunen-dayori:v1', SHEET_KEY = DAYORI_KEY + ':sheet', CUR_KEY = 'gakunen-dayori:curriculum';
const SCHOOL_KEY = 'castanet:school';
const md = (iso) => iso ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : '';
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let s = S.load();
let school = null;   // 読んだ学校の設定（なければ null）
let detailOpen = false;   // 学校の設定から入った中身（2〜5）を開いているか
// 週案・連絡帳の原本（コピーのリンク。週案自動入力・連絡帳自動入力のページと同じ）
const SHUAN_COPY = 'https://docs.google.com/spreadsheets/d/1XfJo83STM8VIpnBJ2wmzNmyU6_0LnXc8r50TiFJxEWw/copy';
const RENRAKU_COPY = 'https://docs.google.com/spreadsheets/d/1S67vte3REjmx7pnh8IEH-NaT71IJefxD4h2E4eMco08/copy';

function store() {
  try { S.save(s); } catch { alert('ブラウザに保存できませんでした。'); }
  marks();
}
function marks() {
  const st = S.status(s);
  const put = (id, ok) => { $(id).textContent = ok ? '設定ずみ ✓' : ''; };
  put('ok-basic', st.basic); put('ok-tt', st.tt); put('ok-events', st.events); put('ok-cur', st.curriculum); put('ok-renraku', st.renraku);
  $('ok-school').textContent = school ? '読みこみずみ ✓' : '';
}

// ---------- 1 学年・クラス ----------
$('grade').value = s.grade || '';
$('classes').value = s.classes || '';
$('grade').addEventListener('change', () => {
  s.grade = Number($('grade').value) || 0; s.myClass = 0; store(); syncDayoriGrade(); applySchool(); drawAll();
});
$('classes').addEventListener('change', () => { s.classes = Number($('classes').value) || 0; store(); drawTt(); });
$('myclass').addEventListener('change', () => { s.myClass = Number($('myclass').value) || 0; store(); drawAll(); });
/** 学年だよりの学年をそろえる（学年だよりを一度も開いていなければ、なにもしない） */
function syncDayoriGrade() {
  if (!s.grade) return;
  try {
    const d = JSON.parse(localStorage.getItem(DAYORI_KEY));
    if (d && d.data && d.data.grade !== s.grade) { d.data.grade = s.grade; localStorage.setItem(DAYORI_KEY, JSON.stringify(d)); }
  } catch { /* そろえられなくても、学年だよりで選べばよい */ }
}

// ---------- 2 時間割 ----------
/** スプレッドシートからコピーした文字（タブ区切り）を表にする */
function parseTsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const t = String(text).replace(/\r\n?/g, '\n');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"' && cell === '') q = true;
    else if (ch === '\t') { row.push(cell); cell = ''; } else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const norm = (v) => String(v ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
/** 週案のプログラムと同じ読み方：「月 火 水 木 金」の見出しの下の「1」〜「6」の行を校時、1校時より前の行を朝学 */
function parseTimetable(text) {
  const t = parseTsv(text).map((r) => r.map(norm));
  let h = -1, dayCols = null;
  for (let i = 0; i < t.length && h < 0; i++) {
    const cols = DAYS.map((d) => t[i].indexOf(d));
    if (cols.every((c, k) => c >= 0 && (k === 0 || c > cols[k - 1]))) { h = i; dayCols = cols; }
  }
  if (h < 0) return { ok: false, reason: '「月 火 水 木 金」の見出しが見つかりません。見出しの行もいっしょにコピーしてください' };
  const grid = {}; DAYS.forEach((d) => { grid[d] = {}; SLOTS.forEach((x) => { grid[d][x] = ''; }); });
  const found = {};
  for (let j = h + 1; j < t.length; j++) {
    const r = t[j];
    const others = r.filter((_, c) => !dayCols.includes(c));
    const vals = dayCols.map((c) => r[c] || '');
    if (!vals.some(Boolean)) continue;
    let slot = null;
    others.forEach((v) => { const m = /^([1-6])(校時|時間目)?$/.exec(v); if (m && !slot) slot = m[1]; });
    if (!slot && !Object.keys(found).length && isMorningRow(others, vals)) slot = '朝';
    if (!slot || found[slot]) continue;
    found[slot] = true;
    DAYS.forEach((d, k) => { grid[d][slot] = vals[k]; });
  }
  const missing = ['1', '2', '3', '4', '5', '6'].filter((x) => !found[x]);
  if (missing.length === 6) return { ok: false, reason: '1〜6校時の行が見つかりません。左の「1」「2」…の列もいっしょにコピーしてください' };
  return { ok: true, grid, warnings: missing.length ? [missing.join('・') + '校時の行が見つかりませんでした'] : [] };
}
/** 朝学とみてよい行か。日付の行（「1月4日」「1/4」）や、左に「児童」「教員」「日程」など朝学でない名前がある行はのぞく */
function isMorningRow(others, vals) {
  const label = others.filter(Boolean)[0] || '';
  if (label && !/朝|モジュール/.test(label)) return false;
  return !vals.filter(Boolean).every((v) => /^(\d{4}[\/\-年])?\d{1,2}[\/\-月]\d{1,2}日?(\(.\))?$/.test(v) || /^\d{1,2}日$/.test(v));
}
function ttView(text) {
  if (!text.trim()) return '';
  const p = parseTimetable(text);
  if (!p.ok) return `<p class="ng">${esc(p.reason)}</p>`;
  let h = '<table class="tt"><tr><th></th>' + DAYS.map((d) => `<th>${d}</th>`).join('') + '</tr>';
  SLOTS.forEach((x) => { h += `<tr><th>${x}</th>` + DAYS.map((d) => `<td>${esc(p.grid[d][x])}</td>`).join('') + '</tr>'; });
  return h + '</table>' + p.warnings.map((w) => `<p class="ng">${esc(w)}</p>`).join('');
}
function drawTt() {
  const cl = S.classNames(s);
  if (!cl.length) { $('tt-area').innerHTML = '<p class="help">先に1でクラスの数を選んでください。</p>'; return; }
  $('tt-area').innerHTML = cl.map((c) => `<div><h3>${c}</h3><textarea data-cls="${c}" placeholder="${c}の時間割をここに貼る">${esc(s.tt[c] || '')}</textarea><div id="tt-view-${c}">${ttView(s.tt[c] || '')}</div></div>`).join('');
  $('tt-area').querySelectorAll('textarea').forEach((ta) => ta.addEventListener('input', () => {
    const c = ta.dataset.cls;
    s.tt[c] = ta.value; store();
    $('tt-view-' + c).innerHTML = ttView(ta.value);
  }));
}

// ---------- 3 年間行事予定（Googleスプレッドシートのリンク） ----------
try { $('sheet').value = localStorage.getItem(SHEET_KEY) || ''; } catch { /* なし */ }
$('sheet-check').addEventListener('click', async () => {
  const url = $('sheet').value.trim();
  const m = /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/.exec(url);
  if (!m) { $('sheet-msg').innerHTML = '<span class="ng">Googleスプレッドシートのリンク（https://docs.google.com/spreadsheets/d/…）を貼ってください</span>'; return; }
  $('sheet-msg').textContent = '確かめています…';
  try {
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${m[1]}/export?format=xlsx`, { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const b = new Uint8Array(await r.arrayBuffer());
    if (b[0] !== 0x50 || b[1] !== 0x4b) throw new Error('not xlsx');
  } catch {
    $('sheet-msg').innerHTML = '<span class="ng">読み込めませんでした。共有の設定が「リンクを知っている全員」になっているか、インターネットにつながっているかを確かめてください（リンクは覚えていません）</span>';
    return;
  }
  try { localStorage.setItem(SHEET_KEY, url); } catch { /* なし */ }
  $('sheet-msg').innerHTML = '<span class="ok">読み込めました。リンクを覚えました（学年だよりの「② 行事予定」の「スプレッドシートから読み込む」で使います）</span>';
  marks();
});

// ---------- 4 教科カリキュラム（表を貼り付ける） ----------
function loadCur() { try { return JSON.parse(localStorage.getItem(CUR_KEY)) || {}; } catch { return {}; } }
function showCurriculum() {
  const c = s.grade ? loadCur()[s.grade] : null;
  $('cur-msg').innerHTML = !s.grade ? '先に1で学年を選んでください。'
    : c ? `<span class="ok">${s.grade}年生のカリキュラム：${c.subjects.length}教科（${esc(c.subjects.map((x) => x.label).join('・'))}）</span>${c.sample ? ' <span class="ng">サンプル（仮のデータ）です</span>' : ''}`
      : `${s.grade}年生のカリキュラムは、まだ入っていません。`;
  marks();
}
const zone = $('cur-paste');
zone.addEventListener('paste', (e) => {
  e.preventDefault();
  if (!s.grade) { alert('先に1で学年を選んでください。'); return; }
  const html = e.clipboardData.getData('text/html');
  if (!html || !/<table/i.test(html)) {
    $('cur-msg').innerHTML = '<span class="ng">表が見つかりませんでした。Wordで表の全体をなぞって選び、Ctrl＋C でコピーし直してください。</span>';
    return;
  }
  let r;
  try { r = extractCurriculumHtml(html); } catch (err) { r = { subjects: [], warnings: [err.message || String(err)] }; }
  if (!r.subjects.length) {
    $('cur-msg').innerHTML = `<span class="ng">${esc(r.warnings[0] || '表はありましたが、カリキュラムとして読み込めませんでした。「４月、５月…」の見出しの行もいっしょに選んでいるか、確かめてください。')}</span>`;
    return;
  }
  const all = loadCur();
  if (all[s.grade] && !confirm(`${s.grade}年生のカリキュラムを、貼り付けた表に置きかえます。よろしいですか？\n（学年だよりの⑥で直した内容は消えます）`)) return;
  const sample = r.subjects.some((x) => Object.values(x.months).flat().some((l) => l.includes('サンプル')));
  const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  all[s.grade] = { name: '貼り付けた表', sample, importedAt: today, warnings: r.warnings,
    subjects: r.subjects.map((x) => ({ label: x.label, months: structuredClone(x.months), orig: structuredClone(x.months) })) };
  try { localStorage.setItem(CUR_KEY, JSON.stringify(all)); } catch { alert('カリキュラムをブラウザに保存できませんでした。'); return; }
  showCurriculum();
});
// 欄に文字を打ちこめないようにする（貼り付けだけ）
zone.addEventListener('beforeinput', (e) => { if (e.inputType !== 'insertFromPaste') e.preventDefault(); });
zone.addEventListener('drop', (e) => e.preventDefault());

// ---------- 5 連絡帳の設定（連絡帳のメニュー「設定」と同じ中身） ----------
function drawRenraku() {
  const R = s.renraku;
  const hm = (t) => { const m = /(\d{1,2})[:：](\d{2})/.exec(t || ''); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
  $('normal').innerHTML = DAYS.map((d) => `<label>${d} <input type="number" min="1" max="6" id="n${d}" value="${esc(R.normal[d])}"></label>`).join('');
  $('geko').innerHTML = [1, 2, 3, 4, 5].map((n) => `<tr><td>${n}時間目までの日</td><td><input type="time" id="g${n}" value="${hm(R.geko[n])}"></td></tr>`).join('');
  const it = R.items.slice(); while (it.length < 5) it.push({ subject: '', item: '' });
  $('items').innerHTML = '<tr><th>教科</th><th>持ち物</th></tr>' + it.map((x, i) => `<tr><td><input type="text" id="s${i}" value="${esc(x.subject)}" placeholder="例：体育"></td><td><input type="text" id="i${i}" value="${esc(x.item)}" placeholder="例：体そう服"></td></tr>`).join('');
  $('items').dataset.n = it.length;
  $('mondaySet').value = R.mondaySet;
}
$('renraku-save').addEventListener('click', () => {
  const R = { normal: {}, geko: {}, mondaySet: $('mondaySet').value.trim(), items: [] };
  for (const d of DAYS) {
    const n = parseInt($('n' + d).value, 10);
    if (!(n >= 1 && n <= 6)) { $('renraku-msg').innerHTML = `<span class="ng">${d}曜のふだんの時間数を、1〜6で入れてください</span>`; return; }
    R.normal[d] = n;
  }
  [1, 2, 3, 4, 5].forEach((n) => { const v = $('g' + n).value; if (v) R.geko[n] = v.replace(':', '：'); });
  for (let i = 0; i < Number($('items').dataset.n); i++) {
    const sub = $('s' + i).value.trim(), item = $('i' + i).value.trim();
    if (sub && item) R.items.push({ subject: sub, item });
  }
  s.renraku = R; s.renrakuSaved = true; s.renrakuFrom = ''; store();
  $('renraku-msg').innerHTML = '<span class="ok">保存しました</span>';
});

// ---------- 設定コード ----------
$('code-copy').addEventListener('click', async () => {
  const st = S.status(s);
  const lack = [!st.basic && '学年・クラス', !st.tt && '時間割', !st.renraku && '連絡帳の設定'].filter(Boolean);
  if (lack.length && !confirm(`まだ入っていないものがあります：${lack.join('・')}\nこのままコピーしますか？（入っているものだけが週案・連絡帳に入ります）`)) return;
  try { await navigator.clipboard.writeText(S.code(s)); $('code-msg').innerHTML = '<span class="ok">コピーしました。週案・連絡帳のメニューから貼ってください</span>'; }
  catch { $('code-msg').innerHTML = '<span class="ng">コピーできませんでした。もう一度押してください</span>'; }
});

// ---------- ★ 学校の設定 ----------
function schoolSaved() { try { return JSON.parse(localStorage.getItem(SCHOOL_KEY)) || {}; } catch { return {}; } }
function saveSchoolId(id, extra) { try { localStorage.setItem(SCHOOL_KEY, JSON.stringify({ ...schoolSaved(), id, ...extra })); } catch { /* なし */ } }
{ // 教務が送ったリンク（#school=ID）で開いたとき
  const m = /school=([A-Za-z0-9_-]{20,})/.exec(location.hash);
  if (m) { saveSchoolId(m[1]); history.replaceState(null, '', location.pathname + location.search); }
}
async function readSchool() {
  const id = schoolSaved().id;
  if (!id) {
    $('school-state').innerHTML = '<p class="school-state-ng">学校の設定がまだです。</p><p class="help">教務から届いたリンク（メールなど）を押して、このページを開きなおしてください。下に、そのリンクか学校の設定のリンクを貼っても入ります。</p>';
    $('school-paste').open = true; drawAll(); return;
  }
  $('school-url').value = `https://docs.google.com/spreadsheets/d/${id}/edit`;
  try { school = await fetchSchool(id); }
  catch (e) {
    school = null;
    $('school-state').innerHTML = `<p class="school-state-ng">学校の設定を読めませんでした。</p><p class="help">${esc(e.message)}。インターネットにつながっているか確かめて、ページを開きなおしてください（前に入れた内容は、このパソコンに残っています）。</p>`;
    drawAll(); return;
  }
  saveSchoolId(id, { name: school.name, readAt: new Date().toISOString() });
  $('school-paste').open = false;
  applySchool(); drawAll();
}
$('school-read').addEventListener('click', () => {
  const v = $('school-url').value, m = /school=([A-Za-z0-9_-]{20,})/.exec(v), id = m ? m[1] : sheetIdOf(v);
  if (!id) { alert('教務から届いたリンクか、学校の設定のGoogleスプレッドシートのリンクを貼ってください。'); return; }
  saveSchoolId(id); $('school-state').innerHTML = '<p class="help">読んでいます…</p>'; readSchool();
});

/** 学校の設定から、選んだ学年の分を入れる（開くたび・学年を選ぶたび。教務が直した内容になる） */
function applySchool() {
  if (!school) return;
  const g = s.grade;
  if (g) {
    const n = classCount(school, g);
    if (n) s.classes = n;
    const p = currentPeriod(school, todayIso());
    const mine = p ? p.classes.filter((c) => c.grade === g) : [];
    if (mine.length) { s.tt = {}; mine.forEach((c) => { s.tt[c.cls + '組'] = gridToTsv(c.grid); }); s.ttFrom = p.name; }
    else s.ttFrom = '';
    if (school.grades[g]) { s.renraku = structuredClone(school.grades[g]); s.renrakuSaved = true; s.renrakuFrom = 'school'; }
    else if (s.renrakuFrom === 'school') { s.renrakuFrom = ''; }
    const c = school.curricula[g];
    if (c) {
      const all = loadCur(), old = all[g];
      // 学校の設定のカリキュラムを優先（前の年のもの・先生が自分で貼ったものは置きかえる）。
      // ただし、今年度に学校の設定から入れて、学年だよりの⑥で直したものはそのまま
      const fy = (iso) => { const [y, m] = String(iso || '').split('-').map(Number); return m >= 4 ? y : y - 1; };
      const edited = old && old.name === '学校の設定' && fy(old.importedAt) === fy(todayIso())
        && JSON.stringify(old.subjects.map((x) => x.months)) !== JSON.stringify(old.subjects.map((x) => x.orig));
      if (!edited) {
        all[g] = { name: '学校の設定', sample: false, importedAt: todayIso(), warnings: c.warnings,
          subjects: c.subjects.map((x) => ({ label: x.label, months: structuredClone(x.months), orig: structuredClone(x.months) })) };
        try { localStorage.setItem(CUR_KEY, JSON.stringify(all)); } catch { /* なし */ }
      }
    }
  }
  if (school.eventsUrl && sheetIdOf(school.eventsUrl)) { try { localStorage.setItem(SHEET_KEY, school.eventsUrl); } catch { /* なし */ } }
  if (school.name) { // 学年だよりの学校名（学年だよりを一度も開いていなければ、なにもしない）
    try {
      const d = JSON.parse(localStorage.getItem(DAYORI_KEY));
      if (d && d.data && d.data.school !== school.name) { d.data.school = school.name; localStorage.setItem(DAYORI_KEY, JSON.stringify(d)); }
    } catch { /* なし */ }
  }
  store();
}

/** 学校の設定から入ったものは「入りました」と出し、手で入れる欄は閉じる */
function drawAll() {
  const g = s.grade, sc = school;
  if (sc) {
    $('school-state').innerHTML = `<p class="school-state-ok">${esc(sc.name || '学校の設定')} の設定を読みました</p>` +
      `<p class="help">時間割：${sc.periods.map((x) => `${esc(x.name)}（${md(x.from)}〜${md(x.to)}）`).join('・') || 'まだ'}　休み：${sc.holidays.map((h) => `${esc(h.name)} ${md(h.from)}〜${md(h.to)}`).join('・') || 'まだ'}</p>` +
      '<p class="help">教務が学校の設定を直すと、このページを開いたときに新しくなります。</p>';
  }
  // 1 学年・組
  $('grade').value = g || '';
  const n = sc && g ? classCount(sc, g) : 0;
  $('classes-wrap').hidden = !!n; $('my-wrap').hidden = !n;
  if (n) {
    const p = currentPeriod(sc, todayIso());
    const who = (k) => { const c = p && p.classes.find((x) => x.grade === g && x.cls === k); return c && c.teacher ? `（${c.teacher}）` : ''; };
    $('myclass').innerHTML = '<option value="">選ぶ</option>' + Array.from({ length: n }, (_, i) => `<option value="${i + 1}">${i + 1}${esc(who(i + 1))}</option>`).join('');
    $('myclass').value = s.myClass || '';
    $('basic-help').textContent = `${g}年は${n}クラスです（学校の設定から）。学年だよりの学年も、この学年にそろえます。`;
  } else {
    $('classes').value = s.classes || '';
    $('basic-help').textContent = sc && g ? `学校の設定の時間割に${g}年のクラスがありません。クラスの数を選んでください。` : '学年だよりの学年も、この学年にそろえます。';
  }
  // 2 時間割
  const ttAuto = !!(sc && g && s.ttFrom && n);
  $('auto-tt').innerHTML = ttAuto ? `<p class="ok">学校の設定の「${esc(s.ttFrom)}」の時間割が入りました</p><p class="help">週案は、学校の設定から期間ごとの時間割を自動で使います（プール・後期なども）。</p><div class="two">${S.classNames(s).map((c) => `<div><h3>${c}</h3>${ttView(s.tt[c] || '')}</div>`).join('')}</div>` : '';
  $('man-tt').hidden = ttAuto;
  drawTt();
  // 3 行事予定
  const evAuto = !!(sc && sc.eventsUrl && sheetIdOf(sc.eventsUrl));
  $('auto-events').innerHTML = evAuto ? '<p class="ok">学校の設定から入りました</p><p class="help">学年だよりの「② 行事予定」で、ボタンを押すだけで読み込めます。</p>' : '';
  $('man-events').hidden = evAuto;
  try { $('sheet').value = localStorage.getItem(SHEET_KEY) || ''; } catch { /* なし */ }
  // 4 カリキュラム
  const cur = g ? loadCur()[g] : null, curAuto = !!(cur && cur.name === '学校の設定');
  $('auto-cur').innerHTML = curAuto ? `<p class="ok">学校の設定の「${g}年カリキュラム」から入りました</p>` : '';
  $('man-cur').open = !cur;
  showCurriculum();
  // 5 連絡帳の決まり
  const R = s.renraku, rAuto = s.renrakuFrom === 'school' && !!(sc && g && sc.grades[g]);
  $('auto-renraku').innerHTML = rAuto ? `<p class="ok">学校の設定の「${g}年」から入りました</p><table class="school-sum">
    <tr><th>ふだんの時間数</th><td>${DAYS.map((d) => `${d}${R.normal[d]}`).join('　')}</td></tr>
    <tr><th>下校時刻</th><td>${Object.keys(R.geko).map((k) => `${k}時間目まで ${esc(R.geko[k])}`).join('　') || '（なし）'}</td></tr>
    <tr><th>持ち物</th><td>${R.items.map((x) => `${esc(x.subject)}→${esc(x.item)}`).join('　') || '（なし）'}${R.mondaySet ? `　次の週→${esc(R.mondaySet)}` : ''}</td></tr></table>
    <p class="help">ちがうときは教務（学校の設定）に伝えてください。</p>` : '';
  $('man-renraku').hidden = rAuto;
  drawRenraku();
  // 7 週案・連絡帳
  $('genpon-title').textContent = sc ? '週案と連絡帳をもらう' : '週案・連絡帳';
  $('code-man').hidden = !!sc;   // 設定コードは、学校の設定がないときだけ
  $('code-auto').innerHTML = sc
    ? `<p class="genpon-line"><a class="btn primary" href="${SHUAN_COPY}" target="_blank" rel="noopener">週案の原本をコピーする</a> 開いたら、メニュー「<b>週案</b>」→「<b>週のタブを作る</b>」で学年と期間を選ぶ</p>` +
      `<p class="genpon-line"><a class="btn primary" href="${RENRAKU_COPY}" target="_blank" rel="noopener">連絡帳の原本をコピーする</a> 開いたら、メニュー「<b>連絡帳</b>」→「<b>はじめに：週案をつなぐ</b>」で週案のリンク（上のアドレス）を貼る</p>` +
      '<p class="help">時間割と連絡帳の決まりは自動で入ります。はじめて動かすときは「許可」を聞かれるので、許可してからもう一度メニューを押します。</p>'
    : '<p>学校の設定を読むと、週案・連絡帳は原本をコピーするだけになります。</p>';

  // 学校の設定から入ったら、担任がすることだけ見せる（入った中身は「中身を見る」で開く）
  const compact = !!(sc && g && n && s.myClass);
  const got = [['時間割', ttAuto], ['行事予定', evAuto], ['カリキュラム', curAuto], ['連絡帳の決まり', rAuto]];
  document.querySelectorAll('[data-detail]').forEach((el) => { el.hidden = compact && !detailOpen; });
  $('auto-sum').hidden = !compact;
  if (compact) {
    $('auto-sum').innerHTML = '<h2>学校の設定から入ったもの</h2>' +
      `<p>${got.map(([k, ok]) => ok ? `<span class="ok">✓ ${k}</span>` : `<span class="help">${k}：教務がまだ入れていません（入ると、このページを開いたときに入ります）</span>`).join('　')}</p>` +
      '<p class="help">ここはすることはありません。教務が直すと、このページを開いたときに新しくなります。</p>' +
      `<button id="detail-toggle">${detailOpen ? '中身を閉じる' : '中身を見る'}</button>`;
    $('detail-toggle').onclick = () => { detailOpen = !detailOpen; drawAll(); };
    $('school-state').innerHTML = `<p class="school-state-ok">${esc(sc.name || '学校の設定')} の設定を読みました</p>`;
  }
  // 見えている番号を 1, 2, 3… にそろえる
  let k = 1;
  document.querySelectorAll('#settei > section.step:not([hidden]) > h2 > .num').forEach((el) => { if (el.textContent !== '★') el.textContent = k++; });
  marks();
}

drawAll(); readSchool();
