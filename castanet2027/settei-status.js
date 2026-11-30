// はじめの設定（settei.html）で入れた内容を読む部品。週案・連絡帳のページと設定のページで使う。
// 設定はこのブラウザに覚える（インターネットには送らない）。
// 週案・連絡帳（Googleスプレッドシート）へは「設定コード」をコピーして、メニュー「はじめの設定を貼る」で貼る。
(function () {
  var KEY = 'castanet:settei';
  var DEFAULT_RENRAKU = {   // 連絡帳の決まり（はじめは5年生の形。連絡帳のプログラムと同じ）
    normal: { 月: 6, 火: 6, 水: 5, 木: 6, 金: 6 },
    geko: { 3: '11：35', 4: '13：15', 5: '14：20' },
    mondaySet: '月曜セット',
    items: [{ subject: '体育', item: '体そう服' }],
  };
  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { s = null; }
    s = s && typeof s === 'object' ? s : {};
    if (!s.tt) s.tt = {};
    if (!s.renraku) s.renraku = JSON.parse(JSON.stringify(DEFAULT_RENRAKU));
    return s;
  }
  function save(s) {
    s.savedAt = new Date().toISOString();
    localStorage.setItem(KEY, JSON.stringify(s));
  }
  function classNames(s) { var n = []; for (var i = 1; i <= (s.classes || 0); i++) n.push(i + '組'); return n; }
  /** 週案・連絡帳に貼る文字。1行で、いちばん前に「カスタネット設定:」 */
  function code(s) {
    var tt = {};
    classNames(s).forEach(function (c) { if (s.tt[c] && s.tt[c].trim()) tt[c] = s.tt[c]; });
    return 'カスタネット設定:' + JSON.stringify({ v: 1, grade: s.grade || 0, classes: s.classes || 0, tt: tt, renraku: s.renraku });
  }
  /** できているもの・まだのもの（ページの「設定ずみ ✓」に使う） */
  function status(s) {
    var cl = classNames(s);
    var ttDone = cl.filter(function (c) { return s.tt[c] && s.tt[c].trim(); });
    var cur = null;
    try { cur = (JSON.parse(localStorage.getItem('gakunen-dayori:curriculum')) || {})[s.grade]; } catch (e) { cur = null; }
    var sheet = '';
    try { sheet = localStorage.getItem('gakunen-dayori:v1:sheet') || ''; } catch (e) { sheet = ''; }
    return {
      basic: !!(s.grade && s.classes),
      tt: cl.length > 0 && ttDone.length === cl.length,
      ttCount: ttDone.length,
      events: !!sheet,
      curriculum: !!(cur && cur.subjects && cur.subjects.length),
      renraku: !!s.renrakuSaved,
    };
  }
  window.Settei = { KEY: KEY, DEFAULT_RENRAKU: DEFAULT_RENRAKU, load: load, save: save, classNames: classNames, code: code, status: status };

  // 週案・連絡帳のページ：<section id="settei-box" data-for="週案"> があれば、設定ずみかどうかとコピーのボタンを出す
  var box = document.getElementById('settei-box');
  if (!box) return;
  var forWhat = box.getAttribute('data-for');
  var s = load(), st = status(s);
  var school = null;
  try { school = JSON.parse(localStorage.getItem('castanet:school')); } catch (e) { school = null; }
  if (school && school.id && s.grade && s.myClass) {   // はじめの設定がすんだ先生：原本をコピーするだけ（設定コードはいらない）
    box.innerHTML = '<h2><span class="num">★</span>はじめの設定</h2>' +
      '<p class="settei-state done">学校の設定：' + (school.name ? String(school.name).replace(/</g, '&lt;') + ' ' : '') + '読みこみずみ ✓</p>' +
      (forWhat === '週案'
        ? '<p>上の原本をコピーするだけで、時間割は学校の設定から入ります。メニュー「<b>週案</b>」→「<b>週のタブを作る</b>」のパネルで、はじめに<b>学年</b>を選びます（1回だけ）。</p>'
        : '<p>上の原本をコピーして、下の1「<b>週案をつなぐ</b>」をするだけです。連絡帳の決まりは、学校の設定の、週案で選んだ学年のものが入ります。</p>');
    return;
  }
  // 2027版は学校の設定が前提（設定コードは使わない。11/30）。はじめの設定がまだの先生には、先にはじめの設定へ案内するだけ
  // （いちばん上に出して、原本のコピーや使い方は隠す。11/30 先生「まず、はじめの設定をしないといけなくない？」）
  box.innerHTML = '<h2><span class="num">★</span>先に「はじめの設定」をしてください</h2>' +
    '<p class="settei-state todo">はじめの設定がまだです</p>' +
    (school && school.id
      ? '<p><b>はじめの設定</b>のページで、学年と組を選んでください。そこで' + forWhat + 'の原本ももらえます。</p>'
      : '<p>教務から届いたリンク（メールなど）を押して<b>はじめの設定</b>のページを開き、学年と組を選んでください。そこで' + forWhat + 'の原本ももらえます。</p>') +
    '<p><a class="btn primary" href="settei.html">はじめの設定のページへ</a></p>';
  var main = box.parentNode;
  main.insertBefore(box, main.firstElementChild);
  Array.prototype.forEach.call(main.children, function (el) { if (el !== box) el.hidden = true; });
  return;
  var need = forWhat === '週案' ? st.basic && st.tt : st.basic && st.renraku;
  var mark = function (ok, label) { return '<li class="' + (ok ? 'ok' : 'ng') + '">' + (ok ? '✓ ' : '✕ ') + label + '</li>'; };
  var list = forWhat === '週案'
    ? mark(st.basic, '学年・クラス' + (st.basic ? '（' + s.grade + '年・' + s.classes + 'クラス）' : '')) + mark(st.tt, '時間割' + (st.basic ? '（' + st.ttCount + '／' + s.classes + 'クラス）' : ''))
    : mark(st.basic, '学年・クラス' + (st.basic ? '（' + s.grade + '年・' + s.classes + 'クラス）' : '')) + mark(st.renraku, '連絡帳の設定（時間数・下校時刻・持ち物）');
  var menu = forWhat === '週案' ? '週案' : '連絡帳';
  box.innerHTML = '<h2><span class="num">★</span>はじめの設定を入れる</h2>' +
    '<p class="settei-state ' + (need ? 'done' : 'todo') + '">' + (need ? 'はじめの設定：設定ずみ ✓' : 'はじめの設定がまだです') + '</p>' +
    '<ul class="settei-list">' + list + '</ul>' +
    (need
      ? '<div class="row"><button id="settei-copy" class="primary">設定コードをコピー</button><span id="settei-msg" class="help"></span></div>' +
        '<ol><li>' + menu + 'を開き、上のメニュー「<b>' + menu + '</b>」→「<b>はじめの設定を貼る</b>」</li><li><b>Ctrl + V</b> で貼って「OK」</li></ol>' +
        '<p class="help">設定を直したら、もう一度コピーして貼ります。設定は <a href="settei.html">はじめの設定</a> のページで直せます。</p>'
      : '<p><a class="btn primary" href="settei.html">はじめの設定のページへ</a></p>');
  var btn = document.getElementById('settei-copy');
  if (btn) btn.addEventListener('click', function () {
    var msg = document.getElementById('settei-msg');
    navigator.clipboard.writeText(code(s)).then(function () { msg.textContent = 'コピーしました。' + menu + 'のメニューから貼ってください'; },
      function () { msg.textContent = 'コピーできませんでした。もう一度押してください'; });
  });
})();
