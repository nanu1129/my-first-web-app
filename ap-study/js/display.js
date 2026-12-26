// 表示の設定: 画面の明るさ(自動・ライト・ダーク)と、文字の大きさ。端末ごとの設定で、同期はしない
// (スマホと PC で、ちょうどよい大きさは違うため)。最初の表示の前に付けるのは、index.html の先頭のスクリプト
const Display = (() => {
  const root = document.documentElement;
  const THEMES = [['', '自動'], ['light', 'ライト'], ['dark', 'ダーク']];
  const SIZES = [['s', '小'], ['', '標準'], ['l', '大'], ['xl', '特大']];
  const $btn = () => document.getElementById('theme-toggle');
  const $panel = () => document.getElementById('disp-panel');

  // 「自動」と「標準」は、設定そのものを消す
  function put(key, attr, v) {
    if (v) root.dataset[attr] = v; else delete root.dataset[attr];
    try { if (v) localStorage.setItem(key, v); else localStorage.removeItem(key); } catch (e) { /* 保存できないときは、この画面の間だけ */ }
  }
  // スマホの画面の上端(時刻が出る帯)の色も、画面の色に合わせる
  function paintBar() {
    document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
  }
  function setTheme(v) { put('ap-theme', 'theme', v); paintBar(); }
  // 文字の大きさを変えると、行の折り返しも変わる。読んでいたところが動かないように、画面の上のほうにある段落の位置を合わせ直す
  function setSize(v) {
    const y = document.querySelector('.site-header').getBoundingClientRect().bottom + 30;
    const at = [...document.querySelectorAll('main .view:not([hidden]) :is(p, li, h2, h3, h4, button, tr, summary)')].find((el) => el.getBoundingClientRect().bottom > y);
    const before = at && at.getBoundingClientRect().top;
    put('ap-size', 'size', v);
    if (at) window.scrollBy(0, at.getBoundingClientRect().top - before);
    window.dispatchEvent(new Event('ap-size')); // 模試は、選択肢が画面に収まるかを決め直す
  }

  function row(kind, title, list, now) {
    return `<p class="dp-label" id="dp-${kind}">${title}</p>
      <div class="dp-seg" role="group" aria-labelledby="dp-${kind}">${list.map(([v, label]) =>
        `<button type="button" class="dp-opt${kind === 'size' && v ? ` is-${v}` : ''}" data-kind="${kind}" data-v="${v}" aria-pressed="${now === v}">${label}</button>`).join('')}</div>`;
  }
  function paint() {
    $panel().innerHTML = `
      <p class="sync-title">表示の設定</p>
      ${row('theme', '画面の明るさ', THEMES, root.dataset.theme || '')}
      ${row('size', '文字の大きさ', SIZES, root.dataset.size || '')}
      <p class="dp-note">「自動」は、端末の設定に合わせます。この設定は、いま使っている端末だけに効きます。</p>`;
  }
  function toggle(open) {
    $panel().hidden = !open;
    $btn().setAttribute('aria-expanded', String(open));
    if (open) paint();
  }

  // ホーム画面に追加した iPad アプリを、ウィンドウや2画面で使うと、左上に閉じる・しまうボタンが重なって出る。
  // 画面いっぱいではない(幅が、端末の縦とも横とも違う)ときは、サイト名を右にずらす
  function checkWindow() {
    const { width, height } = window.screen;
    const isPad = navigator.standalone === true && Math.min(width, height) >= 700;
    root.classList.toggle('in-window', isPad && ![width, height].includes(window.innerWidth));
  }

  function init() {
    $btn().addEventListener('click', () => toggle($panel().hidden));
    $panel().addEventListener('click', (e) => {
      const b = e.target.closest('.dp-opt');
      if (!b) return;
      (b.dataset.kind === 'theme' ? setTheme : setSize)(b.dataset.v);
      b.parentNode.querySelectorAll('.dp-opt').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    });
    document.addEventListener('click', (e) => { if (!$panel().hidden && !e.target.closest('.disp-wrap')) toggle(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$panel().hidden) { toggle(false); $btn().focus(); } });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paintBar);
    paintBar();
    checkWindow();
    window.addEventListener('resize', checkWindow);
  }
  return { init };
})();
