// 「学校の設定」（教務が作るGoogleスプレッドシート）を読む部品。教務用の設定のページと、はじめの設定のページで使う。
// 形は教務の「学校の設定」のGoogleスプレッドシート（使い方／学校／時間割（○○）／1年〜6年）と同じ。週案・連絡帳のプログラムにも同じ読み方がある。
// スプレッドシートは export?format=xlsx で読む（共有は「リンクを知っている全員」）。読んだ中身はインターネットのほかの場所には送らない。
import { readXlsx, colIndex } from '../lib/xlsx-reader.js';
import { extractCurriculumHtml } from '../lib/curriculum-paste.js';

export const DAYS = ['月', '火', '水', '木', '金'];
export const SLOT_COLS = [['月', 6], ['火', 6], ['水', 5], ['木', 6], ['金', 6]];   // 一覧表と同じ29マス（C列から）
const norm = (v) => String(v ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
const pad = (n) => String(n).padStart(2, '0');

/** リンクやIDから、スプレッドシートのIDを取り出す */
export function sheetIdOf(text) {
  const t = String(text || '').trim();
  const m = /\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/.exec(t) || /^([A-Za-z0-9_-]{25,})$/.exec(t);
  return m ? m[1] : '';
}

/** 日付のマス → "2027-07-21"。Excelの日付の数（46589）でも「2027/7/21」の文字でも */
export function isoOf(v) {
  const s = norm(v);
  if (!s) return '';
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Math.floor(Number(s));
    if (n < 20000 || n > 80000) return '';
    const d = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const m = /^(\d{4})[\/\-.年](\d{1,2})[\/\-.月](\d{1,2})/.exec(s);
  return m ? `${m[1]}-${pad(m[2])}-${pad(m[3])}` : '';
}
/** 時刻のマス → "13：15"（Googleでは時刻が 0.55… の数になる） */
export function timeOf(v) {
  const s = norm(v);
  if (!s) return '';
  if (/^0?\.\d+$/.test(s) || /^0$/.test(s)) {
    const min = Math.round(Number(s) * 24 * 60);
    return `${Math.floor(min / 60)}：${pad(min % 60)}`;
  }
  const m = /(\d{1,2})\s*[:：時]\s*(\d{1,2})/.exec(s);
  return m ? `${Number(m[1])}：${pad(m[2])}` : '';
}
/** 「5-1」「５－１」「5年1組」→ {grade:5, cls:1} */
export function classOf(v) {
  const s = norm(v).replace(/[‐－−―ー—]/g, '-');
  const m = /^(\d)\s*(?:-|年)\s*(\d{1,2})/.exec(s);
  return m ? { grade: Number(m[1]), cls: Number(m[2]) } : null;
}

const letters = (n) => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
const cell = (sh, r, c) => norm(sh.rows.get(r)?.get(typeof c === 'number' ? letters(c) : c));
const tabName = (n) => norm(n).replace(/\s/g, '');

/** xlsx のバイト列 → 学校の設定 */
export async function parseSchool(bytes) {
  const { sheets } = await readXlsx(bytes);
  const find = (name) => sheets.find((s) => tabName(s.name) === name);
  const out = { name: '', eventsUrl: '', holidays: [], geko: {}, periods: [], grades: {}, curricula: {}, morals: {}, warnings: [] };

  // 学校
  const sc = find('学校');
  if (!sc) out.warnings.push('「学校」のタブが見つかりません');
  else {
    for (const r of sc.rows.keys()) {
      const a = cell(sc, r, 'A');
      if (a === '学校名') out.name = cell(sc, r, 'B');
      else if (/行事予定/.test(a)) out.eventsUrl = cell(sc, r, 'B');
      else if (/^([1-6])時間目まで/.test(cell(sc, r, 'B')) && timeOf(sc.rows.get(r)?.get('C'))) out.geko[/^([1-6])/.exec(cell(sc, r, 'B'))[1]] = timeOf(sc.rows.get(r)?.get('C'));   // 下校時刻（全学年同じ）
      else if (/休み$/.test(a)) {
        const from = isoOf(sc.rows.get(r)?.get('B')), to = isoOf(sc.rows.get(r)?.get('C'));
        if (from && to) out.holidays.push({ name: a, from, to });
      }
    }
  }

  // 時間割（前期）・時間割（プール）…
  for (const sh of sheets) {
    const m = /^時間割[(（](.+)[)）]$/.exec(tabName(sh.name));
    if (!m) continue;
    const p = { name: m[1], from: isoOf(sh.rows.get(1)?.get('B')), to: isoOf(sh.rows.get(1)?.get('C')), classes: [] };
    for (const r of [...sh.rows.keys()].sort((a, b) => a - b)) {
      if (r < 3) continue;
      const k = classOf(cell(sh, r, 'A'));
      if (!k) continue;
      const grid = {}; let col = 3, any = false;
      DAYS.forEach((d) => { grid[d] = { 朝: '', 1: '', 2: '', 3: '', 4: '', 5: '', 6: '' }; });
      for (const [d, n] of SLOT_COLS) for (let i = 1; i <= n; i++, col++) { const v = cell(sh, r, col); grid[d][i] = v; if (v) any = true; }
      if (any) p.classes.push({ ...k, label: cell(sh, r, 'A'), teacher: cell(sh, r, 'B'), grid });
    }
    if (!p.from && p.classes.length) out.warnings.push(`「${sh.name}」の期間（B1）がまだです`);   // 期間も時間割もないタブは、これから使うタブなので知らせない
    out.periods.push(p);
  }
  out.periods.sort((a, b) => (a.from || '9999').localeCompare(b.from || '9999'));
  if (!out.periods.length) out.warnings.push('「時間割（前期）」のような時間割のタブが見つかりません');

  // 1年〜6年：連絡帳の決まり
  for (let g = 1; g <= 6; g++) {
    const sh = find(`${g}年`);
    if (!sh) continue;
    const R = { normal: {}, geko: {}, items: [], mondaySet: '' };
    let inItems = false;
    for (const r of [...sh.rows.keys()].sort((a, b) => a - b)) {
      const a = cell(sh, r, 'A'), b = cell(sh, r, 'B'), c = cell(sh, r, 'C');
      if (a === 'ふだんの時間数') DAYS.forEach((d, k) => { const n = parseInt(cell(sh, r, 2 + k), 10); if (n >= 1 && n <= 6) R.normal[d] = n; });
      const gm = /^([1-6])時間目まで/.exec(b);
      if (gm && timeOf(sh.rows.get(r)?.get('C'))) R.geko[gm[1]] = timeOf(sh.rows.get(r)?.get('C'));
      if (a === '持ち物') { inItems = true; continue; }
      if (/次の日が次の週/.test(b)) { R.mondaySet = c; inItems = false; continue; }
      if (a && a !== '持ち物') inItems = false;
      if (inItems && b && c) R.items.push({ subject: b, item: c });
    }
    if (!Object.keys(R.geko).length) R.geko = { ...out.geko };   // 学年のタブに下校時刻がなければ、学校タブの（全学年同じ）
    if (Object.keys(R.normal).length === 5) out.grades[g] = R;
  }

  // 5年カリキュラム など：表をHTMLの表にして、学年だよりと同じ読み方で読む
  for (const sh of sheets) {
    const m = /^([1-6])年カリキュラム$/.exec(tabName(sh.name));
    if (!m || !sh.rows.size) continue;
    let maxC = 0; const rowsNo = [...sh.rows.keys()].sort((a, b) => a - b);
    for (const r of rowsNo) for (const k of sh.rows.get(r).keys()) maxC = Math.max(maxC, colIndex(k));
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    // Wordの表をそのまま貼ると、月の見出しのない列（結合の名残り）に文字が入ることがある → となりの空いた月の列へ動かす
    const g2 = rowsNo.map((r) => Array.from({ length: maxC }, (_, i) => sh.rows.get(r).get(letters(i + 1)) ?? ''));
    const isMonth = (v) => /^[0-9０-９]{1,2}\s*月$/.test(norm(v));
    const hi = g2.findIndex((row) => row.filter(isMonth).length >= 6);
    if (hi >= 0) {
      const head = g2[hi], first = head.findIndex(isMonth), last = head.length - 1 - [...head].reverse().findIndex(isMonth);
      for (let ci = first + 1; ci < last; ci++) {
        if (norm(head[ci])) continue;
        for (let ri = hi + 1; ri < g2.length; ri++) {
          const row = g2[ri];
          if (!norm(row[ci])) continue;
          const to = isMonth(head[ci + 1]) && !norm(row[ci + 1]) ? ci + 1 : isMonth(head[ci - 1]) && !norm(row[ci - 1]) ? ci - 1 : -1;
          if (to >= 0) { row[to] = row[ci]; row[ci] = ''; }
        }
      }
    }
    const html = '<table>' + g2.map((row) => '<tr>' + row.map((v) => `<td>${esc(v).replace(/\n/g, '<br>')}</td>`).join('') + '</tr>').join('') + '</table>';
    try {
      const res = extractCurriculumHtml(html);
      if (res.subjects.length) out.curricula[m[1]] = res;
      else out.warnings.push(`「${sh.name}」をカリキュラムとして読めませんでした`);
    } catch { out.warnings.push(`「${sh.name}」をカリキュラムとして読めませんでした`); }
  }
  // 5年道徳 など：道徳教育年間指導計画の表（月・主題名・教材名…）。見出しの行の下を、月ごとの教材名にする
  for (const sh of sheets) {
    const m = /^([1-6])年道徳$/.exec(tabName(sh.name));
    if (!m || !sh.rows.size) continue;
    const res = parseMoral(sh);
    if (res) out.morals[m[1]] = res;
    else out.warnings.push(`「${sh.name}」を道徳の予定として読めませんでした（「月」「教材名」の見出しの行もいっしょに貼ってください）`);
  }
  return out;
}

/** 道徳の予定のタブ → { months: { 4: [{ theme, material }], … } }。読めなければ null */
export function parseMoral(sh) {
  const rowsNo = [...sh.rows.keys()].sort((a, b) => a - b);
  let maxC = 0;
  for (const r of rowsNo) for (const k of sh.rows.get(r).keys()) maxC = Math.max(maxC, colIndex(k));
  const flat = (r, c) => cell(sh, r, c).replace(/\s/g, '');
  let head = -1, cMonth = 0, cTheme = 0, cMat = 0;
  for (const r of rowsNo) {
    for (let c = 1; c <= maxC; c++) {
      const v = flat(r, c);
      if (v === '月') cMonth = c;
      else if (/^主題名/.test(v)) cTheme = c;
      else if (/^教材名/.test(v)) cMat = c;
    }
    if (cMonth && (cMat || cTheme)) { head = r; break; }
    cMonth = cTheme = cMat = 0;
  }
  if (head < 0) return null;
  const months = {};
  let mo = 0, count = 0;
  for (const r of rowsNo) {
    if (r <= head) continue;
    const mv = norm(cell(sh, r, cMonth)).replace(/月$/, '');
    if (/^\d{1,2}$/.test(mv) && Number(mv) >= 1 && Number(mv) <= 12) mo = Number(mv);   // 月のマスは結合されていて、最初の行だけに入る
    const raw = (c) => c ? String(sh.rows.get(r)?.get(letters(c)) ?? '').replace(/\s+/g, ' ').trim() : '';   // 文字は原文のまま（全角の？！もそのまま）
    const theme = raw(cTheme), material = raw(cMat);
    if (!mo || (!theme && !material)) continue;
    (months[mo] = months[mo] || []).push({ theme, material });
    count++;
  }
  return count ? { months, count } : null;
}

/** 道徳の1時間 → 学年だよりの学習予定の1行（教材名を「」で。教材名がなければ主題名） */
export function moralLine(x) {
  const t = String(x.material || x.theme || '').trim();
  return !t || /[「『]/.test(t) ? t : `「${t}」`;
}

/** スプレッドシートを読む（IDから） */
export async function fetchSchool(id) {
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`, { cache: 'no-store' });
  if (!r.ok) throw new Error('読み込めませんでした（' + r.status + '）');
  const b = new Uint8Array(await r.arrayBuffer());
  if (b[0] !== 0x50 || b[1] !== 0x4b) throw new Error('読み込めませんでした。共有が「リンクを知っている全員」になっているか確かめてください');
  return parseSchool(b);
}

/** その学年のクラスの数（どの時間割のタブでも、いちばん大きい組の数） */
export function classCount(school, grade) {
  return Math.max(0, ...school.periods.flatMap((p) => p.classes.filter((c) => c.grade === grade).map((c) => c.cls)));
}

/** 時間割のマス → はじめの設定の「時間割」の欄と同じタブ区切りの文字（週案のプログラムが読める形） */
export function gridToTsv(grid) {
  const lines = ['\t' + DAYS.join('\t')];
  ['1', '2', '3', '4', '5', '6'].forEach((x) => lines.push(x + '\t' + DAYS.map((d) => grid[d][x] || '').join('\t')));
  return lines.join('\n');
}

/** 今日つかう時間割（今日をふくむ期間。なければ、いちばん近く始まった期間、それもなければ最初） */
export function currentPeriod(school, todayIso) {
  const ps = school.periods.filter((p) => p.from);
  return ps.filter((p) => p.from <= todayIso && (!p.to || todayIso <= p.to)).pop()
    || ps.filter((p) => p.from <= todayIso).pop() || school.periods[0] || null;
}

/** 学校の設定のカリキュラムを、学年だよりの覚え場所（gakunen-dayori:curriculum の学年ごと）に入れる。入れかえたら true。
 *  はじめの設定のページと、学年だよりを開いたとき（2027版）の両方で使う。
 *  学校の設定のものを優先（前の年のもの・先生が自分で貼ったものも置きかえる）。
 *  ただし、今年度に学校の設定から入れて、学年だよりの⑥で直したものはそのまま */
export function applyCurriculum(school, grade, todayIso) {
  const c0 = school && school.curricula && school.curricula[grade];
  const mo = school && school.morals && school.morals[grade];
  if (!c0 && !mo) return false;
  // 道徳の予定（○年道徳のタブ）があれば、カリキュラムの「道徳」の行として足す（カリキュラムに道徳の行があれば、道徳のタブを優先）
  const c = { warnings: (c0 && c0.warnings) || [], subjects: [...((c0 && c0.subjects) || [])] };
  if (mo) {
    const months = {};
    for (const k of Object.keys(mo.months)) months[k] = mo.months[k].map(moralLine).filter(Boolean);
    const isMoral = (x) => /道徳/.test(String(x.label).replace(/\s/g, ''));
    const i = c.subjects.findIndex(isMoral);
    if (i >= 0) c.subjects[i] = { label: c.subjects[i].label, months };
    else c.subjects.push({ label: '道徳', months });
  }
  const KEY = 'gakunen-dayori:curriculum';
  let all; try { all = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { all = {}; }
  const old = all[grade];
  const fy = (iso) => { const [y, m] = String(iso || '').split('-').map(Number); return m >= 4 ? y : y - 1; };
  const fromSchool = old && old.name === '学校の設定';
  const edited = fromSchool && fy(old.importedAt) === fy(todayIso)
    && JSON.stringify(old.subjects.map((x) => x.months)) !== JSON.stringify(old.subjects.map((x) => x.orig));
  if (edited) return false;
  const subjects = c.subjects.map((x) => ({ label: x.label, months: structuredClone(x.months), orig: structuredClone(x.months) }));
  const sig = (list) => JSON.stringify(list.map((x) => [x.label, x.orig]));
  if (fromSchool && fy(old.importedAt) === fy(todayIso) && sig(old.subjects) === sig(subjects)) return false;   // 同じ（教務は貼り替えていない）
  all[grade] = { name: '学校の設定', sample: false, importedAt: todayIso, warnings: c.warnings, subjects };
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { return false; }
  return true;
}
