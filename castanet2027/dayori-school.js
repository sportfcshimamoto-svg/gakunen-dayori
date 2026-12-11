// 2027版の学年だより（dayori.html）を開いたとき、先に教務の「学校の設定」を読みなおして、
// カリキュラム・行事予定のリンクを新しくしてから、学年だより（app.js）を動かす。
// 教務がカリキュラムを貼り替えても、担任は「はじめの設定」を開きなおさなくてよい。
// 学校の設定がない・読めない・時間がかかるときは、そのまま学年だよりを動かす（前に覚えた内容を使う）。
import { fetchSchool, applyCurriculum, sheetIdOf } from './school.js';
import { subjectsOf } from '../lib/subjects.js';

const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
// 今作る月号：10日からは次の月号、1日〜9日は今月号（下の「月号の切りかえ」と同じ決め方）
const target = () => { const n = new Date(), Y = n.getFullYear(), M = n.getMonth() + 1, next = n.getDate() >= 10; return { tY: next && M === 12 ? Y + 1 : Y, tM: next ? M % 12 + 1 : M }; };
// 月号の年（学年だよりと同じ決め方：発行日から）
const yearOf = (d, Y) => { const [iy, im] = String(d.issueDate || '').split('-').map(Number); return !iy ? Y : d.month < im - 6 ? iy + 1 : d.month > im + 6 ? iy - 1 : iy; };

// 学年だよりをはじめて開くとき：学年だよりは「次の月号」で始めるので、先に今の月号・学年の教科で作っておく（12/2 2日なのに1月号になった）
try {
  const grade = read('castanet:settei')?.grade;
  if (grade && !read('gakunen-dayori:v1')) {
    localStorage.setItem('gakunen-dayori:v1', JSON.stringify({ version: 1,
      data: { school: read('castanet:school')?.name || '', grade: Number(grade), month: target().tM, issueDate: todayIso(), greeting: [], learning: subjectsOf(grade).map((label) => ({ label, lines: [] })), sections: [] },
      eventDays: [], eventsFor: null, xlsxName: '' }));
    localStorage.setItem('castanet:dayoriGrade', String(grade));
  }
} catch { /* なし */ }

// 学年がちがう学年だよりが残っていたら（同じパソコンで前に別の学年で作った・試した）、その学年の中身を消す。
// 最初の文章・学習予定・お知らせ・行事予定は学年ごとにちがうので、残すと前の学年の文章や教科がまざる（12/2 2年で試して5年の11月号の文章が出た）。
// 学校の設定が読めなくても、「はじめの設定」の学年で消す
let regraded = 0;
const regrade = (grade) => {
  const v = read('gakunen-dayori:v1'), d = v && v.data;
  if (!grade) return;
  // 中身がどの学年のものかは「castanet:dayoriGrade」に覚える。学年の数字（d.grade）だけでは足りない
  // （前の版が学年の数字だけ2年にして、5年の文章を残していた。12/2）。覚えがない前の中身は、5年で試したものとみなす
  const mark = Number(localStorage.getItem('castanet:dayoriGrade')) || 5;
  localStorage.setItem('castanet:dayoriGrade', String(grade));
  if (!d || (mark === Number(grade) && Number(d.grade) === Number(grade))) return;
  d.grade = Number(grade);
  d.month = target().tM; d.issueDate = todayIso();   // 前の学年の月号も使わない
  d.greeting = []; d.greetingMemo = '';
  d.sections = [];
  d.learning = subjectsOf(grade).map((label) => ({ label, lines: [] }));
  v.eventDays = []; v.eventsFor = null;
  localStorage.setItem('gakunen-dayori:v1', JSON.stringify(v));
  localStorage.removeItem('castanet:learnAuto');
  regraded = Number(grade);
};
try { regrade(read('castanet:settei')?.grade); } catch { /* 消せなくても、学年だよりはそのまま使える */ }
// 行事の決まり（どの行事がどの学年か）を直したら、前に読んだ行事予定を一度だけ読みなおす（12/2 クラブ・委員会を4〜6年に）
const EV_RULES = '2';
try {
  if (localStorage.getItem('castanet:evRules') !== EV_RULES) {
    const v = read('gakunen-dayori:v1');
    if (v && v.eventsFor) { v.eventsFor = null; localStorage.setItem('gakunen-dayori:v1', JSON.stringify(v)); }
    localStorage.setItem('castanet:evRules', EV_RULES);
  }
} catch { /* なし */ }

// 前の版で、10日より前なのに次の月号で始まっていたら、一度だけ今の月号にもどす（12/2）。学習予定・行事予定はその月の分を入れなおす
try {
  if (localStorage.getItem('castanet:monthFix') !== '1') {
    const v = read('gakunen-dayori:v1'), d = v && v.data;
    if (d && d.month) {
      const { tY, tM } = target(), Y = new Date().getFullYear();
      if (yearOf(d, Y) * 12 + d.month > tY * 12 + tM) {
        d.month = tM; d.issueDate = todayIso();
        d.learning = (d.learning || []).map((it) => ({ ...it, lines: [] }));
        v.eventDays = []; v.eventsFor = null;
        localStorage.setItem('gakunen-dayori:v1', JSON.stringify(v));
        localStorage.removeItem('castanet:learnAuto');
      }
    }
    localStorage.setItem('castanet:monthFix', '1');
  }
} catch { /* なし */ }

let updated = false;
try {
  const id = read('castanet:school')?.id, grade = read('castanet:settei')?.grade;
  if (id && grade) {
    const school = await Promise.race([fetchSchool(id), new Promise((_, ng) => setTimeout(() => ng(new Error('時間切れ')), 5000))]);
    updated = applyCurriculum(school, grade, todayIso());
    if (school.eventsUrl && sheetIdOf(school.eventsUrl)) localStorage.setItem('gakunen-dayori:v1:sheet', school.eventsUrl);
    const d = read('gakunen-dayori:v1');   // 学校名・学年をそろえる（学年だよりを一度も開いていなければ、なにもしない）
    if (d && d.data && d.data.school !== (school.name || d.data.school)) {
      d.data.school = school.name;
      localStorage.setItem('gakunen-dayori:v1', JSON.stringify(d));
    }
  }
} catch { /* 読めなくても、学年だよりはそのまま使える */ }

// 月号の切りかえ：10日からは次の月号、1日〜9日は今月号。前に作っていた月号より先のときだけ進める（もどさない）。
// 進めたら発行日を今日に、学習予定は空にする（あとで自動でその月の分が入る）。最初の文章・お知らせも消す
let rolled = 0;
try {
  const v = read('gakunen-dayori:v1'), d = v && v.data;
  if (d && d.month) {
    const now = new Date(), Y = now.getFullYear(), M = now.getMonth() + 1;
    const tM = now.getDate() >= 10 ? M % 12 + 1 : M, tY = now.getDate() >= 10 && M === 12 ? Y + 1 : Y;
    const [iy, im] = String(d.issueDate || '').split('-').map(Number);   // 前の月号の年（学年だよりと同じ決め方：発行日から）
    const sY = !iy ? Y : d.month < im - 6 ? iy + 1 : d.month > im + 6 ? iy - 1 : iy;
    if (sY * 12 + d.month < tY * 12 + tM) {
      d.month = tM;
      d.issueDate = `${Y}-${String(M).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      d.learning = (d.learning || []).map((it) => ({ ...it, lines: [] }));
      // 前の月の最初の文章と、お知らせやお願いなど（2ページ目の記事）も消す（12/2 先生「前の月は消してほしい」）。
      // 記事の写真は、学年だよりの「毎月の写真の自動削除」で、次の月になったときにブラウザから消える
      d.greeting = []; d.greetingMemo = '';
      d.sections = [];
      localStorage.setItem('gakunen-dayori:v1', JSON.stringify(v));
      rolled = tM;
    }
  }
} catch { /* 切りかえられなくても、学年だよりはそのまま使える */ }

await import('../app.js?v=20261212');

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
// ⑥ カリキュラム：学校の設定につながっていれば出さない（カリキュラムは教務が学校の設定に入れる。入っていなければ、まだ学校にない）
// ③ 学習予定の説明も、⑥ではなく学校の設定の言葉に
const tidyCurriculum = () => {
  if (!linked) return;
  const tabs = document.getElementById('tabs'), t6 = tabs && tabs.querySelector('[data-tab="curriculum"]');
  show(t6, false);
  if (t6 && t6.classList.contains('on')) tabs.querySelector('[data-tab="learning"]')?.click();
  const fromBtn = document.getElementById('btn-from-cur');
  if (fromBtn) setText(fromBtn.nextElementSibling, '学校の設定のカリキュラムから、その月の項目を原文のまま入れなおします（カリキュラムにない教科の行は、そのまま残します）');
  const none = [...document.querySelectorAll('#panel p.help')].find((p) => p.textContent.startsWith('⑥カリキュラムを読み込むと'));
  setText(none, '教務が学校の設定にカリキュラムを入れると、ここにその月の項目が自動で入ります。');
};
// タブの順番と名前（2027版）：①基本 ②最初の文章 ③行事予定 ④学習予定 ⑤お知らせやお願いなど（⑥カリキュラムは学校の設定があれば出さない）
const TAB_ORDER = [['basic', '① 基本'], ['greeting', '② 最初の文章'], ['events', '③ 行事予定'], ['learning', '④ 学習予定'], ['page2', '⑤ お知らせやお願いなど'], ['curriculum', '⑥ カリキュラム']];
const tidyTabs = () => {
  const tabs = document.getElementById('tabs');
  if (!tabs) return;
  const btns = TAB_ORDER.map(([k]) => tabs.querySelector(`[data-tab="${k}"]`));
  TAB_ORDER.forEach(([, label], i) => setText(btns[i], label));
  const now = [...tabs.children], want = btns.filter(Boolean);
  if (want.some((b, i) => now[i] !== b)) want.forEach((b) => tabs.appendChild(b));   // 順番がちがうときだけ並べかえる
  // 中の見出しと、確かめの画面の番号
  const h2 = document.querySelector('#panel h2');
  if (h2 && h2.textContent === 'はじめのあいさつ') h2.textContent = '最初の文章';
  if (h2 && h2.textContent === '2ページ目の記事') h2.textContent = 'お知らせやお願いなど（2ページ目）';
  document.querySelectorAll('#precheck-list .detail').forEach((el) => { if (el.textContent.includes('③で教科ごと')) el.textContent = el.textContent.replace('③で教科ごと', '④で教科ごと'); });
};
const tidy = () => { tidyTabs(); tidyBasic(); tidyEvents(); tidyCurriculum(); };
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
// ③ 学習予定：その月のカリキュラムを自動で入れる。学習予定が空か、前に自動で入れたまま（手で直していない）ときだけ。
// 手で書いた・直したあとは入れない（入れなおしは③のボタン）。教務がカリキュラムを貼り替えたときも、直していなければ入れなおす
const LEARN_KEY = 'castanet:learnAuto';   // { key: '5-12', snap: 自動で入れたときの学習予定 }
const triedL = new Set();
let refill = updated;
const autoLearning = () => {
  if (!linked) return;
  const v = read('gakunen-dayori:v1'), d = v && v.data;
  if (!d || !(read('gakunen-dayori:curriculum') || {})[d.grade]) return;
  const key = d.grade + '-' + d.month, la = read(LEARN_KEY) || {};
  const now = JSON.stringify(d.learning || []), empty = (d.learning || []).every((it) => !(it.lines || []).length);
  if (la.key === key && !refill && !empty) return;   // この月はもう入れた（空なら入れる）
  if (!empty && now !== la.snap) return;          // 手で書いた・直した → さわらない
  if (triedL.has(key + (refill ? '+' : ''))) return;
  triedL.add(key + (refill ? '+' : '')); refill = false;
  const tabs = document.getElementById('tabs'), t3 = tabs && tabs.querySelector('[data-tab="learning"]');
  if (!t3) return;
  const back = tabs.querySelector('button.on')?.dataset.tab;
  if (back !== 'learning') t3.click();
  const btn = document.getElementById('btn-from-cur');
  if (btn) {
    const oc = window.confirm; window.confirm = () => true;   // 「置きかえますか」は聞かない（直していないことを確かめてある）
    btn.click();
    setTimeout(() => { window.confirm = oc; }, 300);
  }
  if (back && back !== 'learning') tabs.querySelector(`[data-tab="${back}"]`)?.click();
  setTimeout(() => {   // 自動で入れた形を覚える（学年だよりの保存を待つ）
    const v2 = read('gakunen-dayori:v1');
    try { localStorage.setItem(LEARN_KEY, JSON.stringify({ key, snap: JSON.stringify(v2.data.learning || []) })); } catch { /* なし */ }
  }, 700);
};
const later = () => { clearTimeout(evTimer); evTimer = setTimeout(() => { autoEvents(); autoLearning(); }, 800); };   // 学年だよりの保存（少しおくれる）を待つ
new MutationObserver(() => { tidy(); later(); }).observe(document.body, { childList: true, subtree: true });
later();
tidy();

if (regraded) {
  const n = document.createElement('div');
  n.textContent = `${regraded}年生の学年だよりにしました（前の学年の文章・学習予定・お知らせは消しました）`;
  n.style.cssText = 'position:fixed;left:50%;bottom:116px;transform:translateX(-50%);background:#1f3a5f;color:#fff;padding:10px 18px;border-radius:8px;font-size:14px;z-index:9999;box-shadow:0 2px 8px rgba(0,0,0,.2)';
  document.body.appendChild(n);
  setTimeout(() => n.remove(), 7000);
}
if (rolled) {
  const n = document.createElement('div');
  n.textContent = `${rolled}月号にしました（行事予定と学習予定は、${rolled}月の分が自動で入ります。前の月の文章とお知らせは消しました）`;
  n.style.cssText = 'position:fixed;left:50%;bottom:70px;transform:translateX(-50%);background:#1f3a5f;color:#fff;padding:10px 18px;border-radius:8px;font-size:14px;z-index:9999;box-shadow:0 2px 8px rgba(0,0,0,.2)';
  document.body.appendChild(n);
  setTimeout(() => n.remove(), 7000);
}
if (updated) {
  const n = document.createElement('div');
  n.textContent = '教務の新しいカリキュラムを入れました';
  n.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#1f3a5f;color:#fff;padding:10px 18px;border-radius:8px;font-size:14px;z-index:9999;box-shadow:0 2px 8px rgba(0,0,0,.2)';
  document.body.appendChild(n);
  setTimeout(() => n.remove(), 6000);
}
