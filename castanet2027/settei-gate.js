// 2027版：はじめの設定がまだの先生（学校の設定のリンクがない・学年と組を選んでいない）には、
// 学年だより・授業時数算出シート自動入力のページの中身を隠して、「先に『はじめの設定』をしてください」だけを出す。
// 週案・連絡帳のページは settei-status.js が同じことをする。build_oshigoto.mjs で2027版にだけ入れる（今の版には入れない）
(function () {
  var read = function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  var school = read('castanet:school'), s = read('castanet:settei');
  if (school && school.id && s && s.grade && s.myClass) return;   // すんでいる
  var main = document.querySelector('main');
  if (!main) return;
  var me = document.currentScript, href = new URL('settei.html', me ? me.src : location.href).href;
  var what = document.title.indexOf('学年だより') >= 0 ? '学年だより' : '授業時数算出シート自動入力';
  var box = document.createElement('section');
  box.setAttribute('style', 'max-width:720px;margin:32px auto;padding:22px 26px;background:#fff;border:1px solid #ddd5c4;border-radius:14px;' +
    'font-family:"Yu Gothic UI","Hiragino Sans","Meiryo",system-ui,sans-serif;color:#1d2430;line-height:1.7');
  box.innerHTML = '<h2 style="margin:0 0 8px;font-size:20px;font-family:\'Yu Mincho\',\'YuMincho\',\'Hiragino Mincho ProN\',serif">先に「はじめの設定」をしてください</h2>' +
    '<p style="margin:0 0 6px;color:#c4502f;font-weight:700">はじめの設定がまだです</p>' +
    '<p style="margin:0 0 14px">' + (school && school.id
      ? '<b>はじめの設定</b>のページで、学年と組を選んでください。そのあと、' + what + 'が使えます。'
      : '教務から届いたリンク（メールなど）を押して<b>はじめの設定</b>のページを開き、学年と組を選んでください。そのあと、' + what + 'が使えます。') + '</p>' +
    '<p style="margin:0"><a href="' + href + '" style="display:inline-block;padding:9px 18px;border-radius:8px;background:#1f3a5f;color:#fff;text-decoration:none;font-weight:700">はじめの設定のページへ</a></p>';
  main.parentNode.insertBefore(box, main);
  // 中身（学年だよりは上の「Wordで保存」などの帯も）を隠す。カスタネットのタブの帯は残す
  [main].concat(Array.prototype.slice.call(document.querySelectorAll('header.topbar'))).forEach(function (el) { el.hidden = true; el.style.display = 'none'; });
})();
