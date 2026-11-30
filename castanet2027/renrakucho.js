// 連絡帳に入れるプログラム（renrakucho.gs.txt）を読み込んで、教務用ページのボタンでコピーできるようにする（原本に貼りなおすとき）
(async () => {
  const btn = document.getElementById('copy-renraku'), msg = document.getElementById('msg-renraku');
  if (!btn) return;
  let code = '';
  try {
    const r = await fetch('renrakucho.gs.txt', { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    code = await r.text();
    btn.disabled = false; btn.textContent = '連絡帳のプログラムをコピー';
  } catch {
    btn.textContent = '読み込めませんでした'; msg.textContent = 'ページを読み込みなおしてください';
  }
  btn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(code); msg.textContent = 'コピーしました。連絡帳の原本の Apps Script に貼ってください'; }
    catch { msg.textContent = 'コピーできませんでした。もう一度押してください'; }
  });
})();
