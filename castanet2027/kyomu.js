// 教務用（設定）：学校の設定のスプレッドシートを確かめて、先生に送るリンクを作る。
// リンクはこのブラウザに覚える（castanet:school。はじめの設定のページと同じ場所）。
import { sheetIdOf, fetchSchool, classCount } from './school.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SCHOOL_KEY = 'castanet:school';
const md = (iso) => iso ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : '—';
let id = '';

function saved() { try { return JSON.parse(localStorage.getItem(SCHOOL_KEY)) || {}; } catch { return {}; } }
const editUrl = (sid) => `https://docs.google.com/spreadsheets/d/${sid}/edit`;
// ①の「学校の設定のスプレッドシートを開く」ボタン
function showOpen(sid) { $('open-school').href = editUrl(sid); $('open-row').hidden = false; $('open-after').hidden = false; $('open-none').hidden = true; }
if (saved().id) { $('url').value = editUrl(saved().id); showOpen(saved().id); }

async function check() {
  id = sheetIdOf($('url').value);
  if (!id) { $('msg').innerHTML = '<span class="ng">Googleスプレッドシートのリンク（https://docs.google.com/spreadsheets/d/…）を貼ってください</span>'; return; }
  $('msg').textContent = '読んでいます…'; $('sum').innerHTML = '';
  let s;
  try { s = await fetchSchool(id); }
  catch (e) { $('msg').innerHTML = `<span class="ng">${esc(e.message)}。共有が「リンクを知っている全員」になっているか、インターネットにつながっているか確かめてください</span>`; return; }
  try { localStorage.setItem(SCHOOL_KEY, JSON.stringify({ ...saved(), id })); } catch { /* なし */ }
  showOpen(id);
  $('msg').innerHTML = '<span class="ok">読めました。中身を確かめてください</span>';
  $('ok-school').textContent = '確かめずみ ✓';
  const grades = [1, 2, 3, 4, 5, 6];
  const tt = s.periods.map((p) => (!p.from && !p.classes.length) ? `<li><b>${esc(p.name)}</b>：まだ入っていません（「学校」タブにリンクと期間を入れると使われます）</li>`
    : `<li><b>${esc(p.name)}</b>（${md(p.from)}〜${md(p.to)}）：${grades.map((g) => classCount({ periods: [p] }, g)).map((n, i) => n ? `${i + 1}年${n}クラス` : '').filter(Boolean).join('・') || '<span class="ng">クラスがありません</span>'}</li>`).join('');
  $('sum').innerHTML = `<table class="school-sum">
    <tr><th>学校名</th><td>${esc(s.name) || '<span class="ng">まだです</span>'}</td></tr>
    <tr><th>年間行事予定</th><td>${s.eventsUrl ? (sheetIdOf(s.eventsUrl) ? 'リンクあり ✓' : '<span class="ng">Googleスプレッドシートのリンクではないようです</span>') : '<span class="ng">まだです</span>'}</td></tr>
    <tr><th>下校時刻（全学年）</th><td>${Object.keys(s.geko).map((k) => `${k}時間目まで ${esc(s.geko[k])}`).join('　') || '<span class="ng">まだです</span>'}</td></tr>
    <tr><th>長い休み</th><td>${s.holidays.map((h) => `${esc(h.name)} ${md(h.from)}〜${md(h.to)}`).join('　') || '<span class="ng">まだです</span>'}</td></tr>
    <tr><th>時間割</th><td><ul style="margin:0;padding-left:1.2em">${tt || '<li class="ng">まだです</li>'}</ul></td></tr>
    <tr><th>連絡帳の決まり</th><td>${grades.map((g) => `${g}年 ${s.grades[g] ? '✓' : '—'}`).join('　')}</td></tr>
    <tr><th>カリキュラム</th><td>${grades.map((g) => `${g}年 ${s.curricula[g] ? '✓' : '—'}`).join('　')}<br><span class="help">「—」の学年は、まだ貼っていません（「○年カリキュラム」のタブの A1 に貼ります）</span></td></tr>
    <tr><th>道徳</th><td>${grades.map((g) => `${g}年 ${s.morals[g] ? `✓（${s.morals[g].count}時間）` : '—'}`).join('　')}<br><span class="help">「—」の学年は、まだ貼っていません（「○年道徳」のタブの A1 に貼ります）</span></td></tr>
  </table>` + s.warnings.map((w) => `<p class="ng">${esc(w)}</p>`).join('');
  const link = new URL('settei.html', location.href); link.hash = 'school=' + id;
  $('send').value = link.href;
  $('s4').classList.remove('off'); $('s5').classList.remove('off');
}
$('check').addEventListener('click', check);
$('url').addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });

async function copy(text, msgId, ok) {
  try { await navigator.clipboard.writeText(text); $(msgId).innerHTML = `<span class="ok">${ok}</span>`; }
  catch { $(msgId).innerHTML = '<span class="ng">コピーできませんでした。もう一度押してください</span>'; }
}
$('copy-send').addEventListener('click', () => copy($('send').value, 'send-msg', 'コピーしました'));
$('copy-mail').addEventListener('click', () => copy(
  `カスタネット2027の「はじめの設定」です。\n下のリンクを押して、自分の学年と組を選んでください（1回だけ）。\n${$('send').value}\n\n週案・連絡帳は、カスタネットの「週案自動入力」「連絡帳自動入力」のページの「原本をもらう」からコピーしてください。時間割は自動で入ります。`,
  'send-msg', 'メールの文をコピーしました'));
$('copy-url').addEventListener('click', () => copy(`https://docs.google.com/spreadsheets/d/${id}/edit`, 'url-msg', 'コピーしました。原本のメニューで貼ってください'));
