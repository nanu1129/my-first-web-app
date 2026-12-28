// 開きっぱなしの画面を、いつも最新にする(ホーム画面に置いたアプリや、PCのタブは、何日も開いたままになる)
// ・日付が変わったとき、同じ端末の別のタブで学習したとき: 一覧の画面を描き直す
// ・マナビットが新しくなったとき: 一覧の画面にいれば、自動で読み込み直す。
//   問題を解いているとき・教材を読んでいるときは何もせず、一覧の画面に戻ったときに行う
const Fresh = (() => {
  const LOOK_EVERY = 10 * 60000; // 新しい版がないかを確かめる間隔
  const SETTLE = 2 * 60000;      // 反映された直後は、古いファイルが混ざることがあるので、少し待つ
  const RETRY = 30 * 60000;      // 読み込み直しても変わらなかった版を、もう一度試すまでの時間
  const KEY = 'ap-fresh';        // 読み込み直して取り込もうとした版(このタブだけ)。何度も読み込み直さないように
  let day = '', seen = 0;        // 画面に出している日付と、取り込んだ別のタブの書き込みの回数
  let lookedAt = 0, looking = null;
  let next = '';                 // 見つけた新しい版。空なら、いまの版が最新

  // 読み込んでいるファイルとその版(?v=)の並び。どれか1つでも変われば、新しい版が出ている
  const own = () => [...document.querySelectorAll('script[src*="?v="], link[href*="?v="]')]
    .map((e) => e.getAttribute('src') || e.getAttribute('href')).sort().join(' ');
  const listOf = (html) => [...html.matchAll(/(?:src|href)="([^"]*\?v=[^"]*)"/g)].map((m) => m[1]).sort().join(' ');

  const recall = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  // 覚えられない環境では false(読み込み直しをくり返すおそれがあるので、自動では行わない)
  function remember(v) {
    try { sessionStorage.setItem(KEY, JSON.stringify(v)); return recall().v === v.v; } catch (e) { return false; }
  }

  function redraw() {
    if (document.hidden) return;
    const d = Store.today(), n = Store.outside();
    if (d === day && n === seen) return;
    day = d;
    seen = n;
    App.refresh();
  }

  async function lookNow() {
    lookedAt = Date.now();
    try {
      const res = await fetch(location.pathname, { cache: 'reload' });
      if (!res.ok) return;
      const list = listOf(await res.text());
      if (!list.includes('js/app.js?v=') || list === own()) return; // 別のページが返ってきた(公衆無線LANの案内など)か、変わっていない
      const at = (h) => Date.parse(res.headers.get(h) || '');
      if ((at('date') || Date.now()) - at('last-modified') < SETTLE) { lookedAt += SETTLE - LOOK_EVERY; return; }
      next = list;
    } catch (e) { /* 通信できないときは、次の機会に確かめる */ }
  }
  // force: 間隔をあけずに、すぐ確かめる
  function look(force) {
    if (next || document.hidden || (!force && Date.now() - lookedAt < LOOK_EVERY)) return Promise.resolve();
    if (!looking) looking = lookNow().finally(() => { looking = null; });
    return looking;
  }

  // 読み込み直しても、していたことが途切れない画面(ホームと、実践・模試・成績の一覧)。位置は、読み込み直したあとに Nav が戻す
  function idle() {
    const on = document.activeElement;
    return /^(|practice|exam|stats(\/(power|past|review|log))?)$/.test(Nav.path() || '') && !Paper.isOpen()
      && !(on && /^(INPUT|TEXTAREA|SELECT)$/.test(on.tagName));
  }
  function take() {
    if (!next || document.hidden || !idle()) return;
    const last = recall();
    if (last.v === next && Date.now() - last.at < RETRY) return;
    if (remember({ v: next, at: Date.now() })) location.reload();
  }
  // 画面を移ったとき(app.js)。画面を開き終えてから確かめる
  const arrive = () => { if (next) setTimeout(take, 0); };
  // すぐに確かめて、あれば取り込む(ほかの端末が、新しい版で記録を書いているとき)
  const update = () => look(true).then(take);

  function tell(text) {
    const p = document.createElement('p');
    p.className = 'fresh-note';
    p.setAttribute('role', 'status');
    p.textContent = text;
    document.body.append(p);
    setTimeout(() => p.remove(), 5000);
  }

  function start() {
    day = Store.today();
    seen = Store.outside();
    lookedAt = Date.now(); // 開いた直後は最新
    if (recall().v === own()) {
      try { sessionStorage.removeItem(KEY); } catch (e) { /* noop */ }
      tell('マナビットを新しい版に更新しました');
    }
    const back = () => { if (!document.hidden) { redraw(); look().then(take); } };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    window.addEventListener('pageshow', back);
    window.addEventListener('storage', redraw);
    setInterval(() => { redraw(); look(); }, 60000);
  }

  return { start, arrive, update };
})();
