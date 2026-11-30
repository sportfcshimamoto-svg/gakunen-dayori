// 2027版の学年だより（dayori.html）を開いたとき、先に教務の「学校の設定」を読みなおして、
// カリキュラム・行事予定のリンクを新しくしてから、学年だより（app.js）を動かす。
// 教務がカリキュラムを貼り替えても、担任は「はじめの設定」を開きなおさなくてよい。
// 学校の設定がない・読めない・時間がかかるときは、そのまま学年だよりを動かす（前に覚えた内容を使う）。
import { fetchSchool, applyCurriculum, sheetIdOf } from './school.js';

const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

let updated = false;
try {
  const id = read('castanet:school')?.id, grade = read('castanet:settei')?.grade;
  if (id && grade) {
    const school = await Promise.race([fetchSchool(id), new Promise((_, ng) => setTimeout(() => ng(new Error('時間切れ')), 5000))]);
    updated = applyCurriculum(school, grade, todayIso());
    if (school.eventsUrl && sheetIdOf(school.eventsUrl)) localStorage.setItem('gakunen-dayori:v1:sheet', school.eventsUrl);
    const d = read('gakunen-dayori:v1');   // 学校名・学年をそろえる（学年だよりを一度も開いていなければ、なにもしない）
    if (d && d.data && (d.data.school !== (school.name || d.data.school) || d.data.grade !== grade)) {
      if (school.name) d.data.school = school.name;
      d.data.grade = grade;
      localStorage.setItem('gakunen-dayori:v1', JSON.stringify(d));
    }
  }
} catch { /* 読めなくても、学年だよりはそのまま使える */ }

await import('../app.js');

// ⑥ カリキュラム：学校の設定から入っているときは、貼り付けの欄と「このカリキュラムを消す」を隠す（担任は貼らなくてよい）。
// 教科の項目を直すところはそのまま。教務がまだ入れていない学年は、今までどおり貼れる
const fromSchool = () => {
  const g = read('gakunen-dayori:v1')?.data?.grade || read('castanet:settei')?.grade;   // 学年だよりをまだ保存していなければ、はじめの設定の学年（同じ学年にそろえている）
  return (read('gakunen-dayori:curriculum') || {})[g]?.name === '学校の設定';
};
const linked = !!read('castanet:school')?.id;
const setText = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };   // 同じなら書かない（見はりがくり返さないように）
const show = (el, on) => { if (el && el.style.display !== (on ? '' : 'none')) el.style.display = on ? '' : 'none'; };
const noteAfter = (el, id, text) => {
  let n = document.getElementById(id);
  if (!n && el) { n = document.createElement('p'); n.id = id; n.className = 'help'; n.textContent = text; el.after(n); }
  return n;
};
// ① 基本：学校名と学年は、学校の設定・はじめの設定から入るので出さない
const tidyBasic = () => {
  const school = document.getElementById('f-school'), grade = document.getElementById('f-grade');
  if (!school || !grade || !linked) return;
  const myGrade = read('castanet:settei')?.grade, myName = read('castanet:school')?.name;
  // まだ入っていなければ、学年だよりの欄に入れる（学年だよりがふつうに保存する）
  if (myName && school.value !== myName) { school.value = myName; school.dispatchEvent(new Event('input', { bubbles: true })); school.dispatchEvent(new Event('change', { bubbles: true })); }
  if (myGrade && Number(grade.value) !== myGrade) { grade.value = String(myGrade); grade.dispatchEvent(new Event('change', { bubbles: true })); return; }   // 学年を変えると描きなおされるので、次の見はりで隠す
  const auto = !!school.value && myGrade && Number(grade.value) === myGrade;
  show(school.closest('.field'), !auto);
  show(grade.closest('.field'), !auto);
  const n = noteAfter(grade.closest('.field'), 'basic-school-note', `${school.value}　${grade.value}年生（学校名と学年は、教務の学校の設定と「はじめの設定」から入ります）`);
  if (n) { setText(n, `${school.value}　${grade.value}年生（学校名と学年は、教務の学校の設定と「はじめの設定」から入ります）`); show(n, auto); }
};
// ② 行事予定：Excelを選ぶ欄と、リンクを貼る欄は出さない（リンクは学校の設定から入っている）。ボタンだけ
const tidyEvents = () => {
  const btn = document.getElementById('btn-sheet'), url = document.getElementById('f-sheet');
  if (!btn || !url) return;
  const auto = linked && !!url.value;
  const xlsx = document.getElementById('f-xlsx');
  show(xlsx && xlsx.closest('.adder'), !auto);
  show(url, !auto);
  const card = btn.closest('.sheet-card');
  const head = card && card.querySelector('.card-head b'), help = card && card.querySelector(':scope > p.help');
  show(help, !auto);
  setText(head, auto ? '年間行事予定（教務の学校の設定から）' : 'Googleスプレッドシートから読み込む');
  setText(btn, auto ? '最新の行事予定を読み込む' : 'スプレッドシートから読み込む');
};
const tidy = () => {
  tidyBasic(); tidyEvents();
  const paste = document.getElementById('f-curpaste');
  if (!paste) return;
  const card = paste.closest('.sheet-card'), del = document.getElementById('btn-cur-del');
  const hide = fromSchool();
  if (card) card.style.display = hide ? 'none' : '';
  if (del && del.parentElement) del.parentElement.style.display = hide ? 'none' : '';
  let note = document.getElementById('cur-school-note');
  if (hide && !note && card) {
    note = document.createElement('p');
    note.id = 'cur-school-note'; note.className = 'help';
    note.textContent = 'カリキュラムは、教務の「学校の設定」から自動で入ります（貼らなくてよい）。教務が貼り替えると、次に学年だよりを開いたときに新しくなります。';
    card.after(note);
  }
  if (note) note.style.display = hide ? '' : 'none';
};
// 行事予定：その学年・月の行事をまだ読み込んでいなければ、自動で「最新の行事予定を読み込む」を押す
// （学年だよりを開いたとき・何月号を変えたとき。もう読み込んであれば、②で直したところを消さないよう何もしない）
const tried = new Set();
let evTimer = null;
const autoEvents = () => {
  if (!linked) return;
  const v = read('gakunen-dayori:v1'), d = v && v.data;
  if (!d || !localStorage.getItem('gakunen-dayori:v1:sheet')) return;
  const ef = v.eventsFor, key = d.grade + '-' + d.month;
  if ((ef && ef.grade === d.grade && ef.month === d.month) || tried.has(key)) return;
  const tabs = document.getElementById('tabs'), evTab = tabs && tabs.querySelector('[data-tab="events"]');
  if (!evTab) return;
  tried.add(key);
  const back = tabs.querySelector('button.on')?.dataset.tab;   // タブのボタンは描きなおされるので、名前で覚える
  if (back !== 'events') evTab.click();   // ②を開いてボタンを押し、もとのタブにもどる
  const btn = document.getElementById('btn-sheet');
  if (btn) btn.click();
  if (back && back !== 'events') tabs.querySelector(`[data-tab="${back}"]`)?.click();
};
const later = () => { clearTimeout(evTimer); evTimer = setTimeout(autoEvents, 800); };   // 学年だよりの保存（少しおくれる）を待つ
new MutationObserver(() => { tidy(); later(); }).observe(document.body, { childList: true, subtree: true });
later();
tidy();

if (updated) {
  const n = document.createElement('div');
  n.textContent = '教務の新しいカリキュラムを入れました（⑥ カリキュラム）';
  n.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#1f3a5f;color:#fff;padding:10px 18px;border-radius:8px;font-size:14px;z-index:9999;box-shadow:0 2px 8px rgba(0,0,0,.2)';
  document.body.appendChild(n);
  setTimeout(() => n.remove(), 6000);
}
