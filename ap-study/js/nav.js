// 画面の履歴: ブラウザの「戻る」「進む」や再読み込みで、見ていた画面と読んでいた位置に戻れるようにする。
// 画面を開く側は Nav.at(場所, タイトル) を呼ぶ。場所は URL の # のあとに入る(例: #lesson/basics-1)。
// 戻ったとき・読み込み直したときは、app.js の open(場所) で画面を開き直す
const Nav = (() => {
  const SITE = 'マナビット';
  const HOME_TITLE = document.title;
  const KEY = 'ap-nav';    // スクロール位置の控え(このタブだけ。sessionStorage)
  let open = null;         // 場所から画面を開く関数
  let path = null;         // いま表示している場所
  let data = null;         // 場所に添える情報(どのクイズか など)
  let key = 0, seq = 0;    // 履歴1つごとの番号と、最後に使った番号
  let ys = {};             // 番号 → スクロール位置
  let restoring = false;   // 履歴から画面を開き直している最中
  let swap = false;        // 次に開く画面は、いまの履歴と入れ替える
  let sameTurn = false;    // 1回の操作の中で、もう履歴を積んだ

  const urlOf = (p) => (p ? `#${encodeURI(p)}` : location.pathname + location.search);
  // 短い間に何度も書き換えると、ブラウザに断られることがある。そのときも画面はそのまま使えるようにする
  function write(method, url) {
    try { history[method]({ key, data }, '', url); } catch (e) { /* noop */ }
  }
  function here() {
    try { return decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e) { return ''; }
  }

  // 画面を開いたことを知らせる。同じ場所の描き直しでは履歴を増やさない。
  // 1回の操作で続けて呼ばれたとき(実践タブを開いてから計算ドリルを開く など)は、最後の画面だけを履歴に残す
  function at(p, title, d) {
    document.title = title ? `${title} | ${SITE}` : HOME_TITLE;
    const same = p === path, nextData = d === undefined ? null : d;
    if (restoring || (same && nextData === data)) { path = p; data = nextData; swap = false; return; }
    path = p;
    data = nextData;
    if (same || swap || sameTurn) write('replaceState', urlOf(p));
    else { key = seq += 1; write('pushState', urlOf(p)); }
    if (!same) ys[key] = 0;
    swap = false;
    sameTurn = true;
    setTimeout(() => { sameTurn = false; }, 0);
  }
  // 次に開く画面を、いまの画面と入れ替える(終えたクイズの画面などを、戻る先に残さない)
  function replace() {
    swap = true;
    setTimeout(() => { swap = false; }, 0);
  }

  function restore(p, d) {
    const y = ys[key] || 0;
    restoring = true;
    path = null;
    try { open(p, d); } finally { restoring = false; }
    if (path !== p) write('replaceState', urlOf(path)); // その場所を開けず、別の画面になった
    window.scrollTo(0, path === p ? y : 0);
  }

  // 読み込み直した直後は、フォントが届くたびに行の高さが少し変わる。利用者が触るまでは、届くたびに元の位置へ合わせ直す
  function keepUntilTouched(y) {
    if (!y || !document.fonts || !document.fonts.addEventListener) return;
    const at0 = key;
    const again = () => { if (key === at0) window.scrollTo(0, y); };
    const stop = () => document.fonts.removeEventListener('loadingdone', again);
    document.fonts.addEventListener('loadingdone', again);
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach((t) => window.addEventListener(t, stop, { once: true, passive: true }));
    setTimeout(stop, 5000);
  }

  function start(opener) {
    open = opener;
    try {
      const s = JSON.parse(sessionStorage.getItem(KEY) || '{}');
      ys = s.ys || {};
      seq = s.seq || 0;
    } catch (e) { /* 使えない環境では、位置だけ先頭に戻る */ }
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    const st = history.state;
    if (st && Number.isInteger(st.key)) key = st.key;
    else { key = seq += 1; write('replaceState', location.href); }
    seq = Math.max(seq, key);
    window.addEventListener('popstate', (e) => {
      const s = e.state, from = key, p = here();
      if (s && Number.isInteger(s.key)) key = s.key;
      else { key = seq += 1; data = null; write('replaceState', location.href); } // # を直接書き換えたとき
      // クイズを終えて元の画面に入れ替わったあとは、同じ画面が2つ続く。「戻る」で同じ画面を2度見せない
      if (key < from && p === path && p !== 'quiz') { history.back(); return; }
      restore(p, s ? s.data : null);
    });
    window.addEventListener('scroll', () => { ys[key] = Math.round(window.scrollY); }, { passive: true });
    window.addEventListener('pagehide', () => {
      try { sessionStorage.setItem(KEY, JSON.stringify({ seq, ys })); } catch (e) { /* noop */ }
    });
    const y = ys[key];
    restore(here(), st ? st.data : null);
    if (Math.round(window.scrollY) === y) keepUntilTouched(y);
  }

  return { at, replace, start, path: () => path };
})();
