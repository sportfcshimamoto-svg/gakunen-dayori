// 週案に入れるプログラム（shuan-menu.gs.txt）を読み込んで、教務用ページのボタンでコピーできるようにする（原本に貼りなおすとき）
(async () => {
  const btn = document.getElementById('copy-shuan'), msg = document.getElementById('msg-shuan');
  if (!btn) return;
  let code = '';
  try {
    const r = await fetch('shuan-menu.gs.txt', { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    code = await r.text();
    btn.disabled = false; btn.textContent = '週案のプログラムをコピー';
  } catch {
    btn.textContent = '読み込めませんでした'; msg.textContent = 'ページを読み込みなおしてください';
  }
  btn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(code); msg.textContent = 'コピーしました。週案の原本の Apps Script に貼ってください'; }
    catch { msg.textContent = 'コピーできませんでした。もう一度押してください'; }
  });
})();
