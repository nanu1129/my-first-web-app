// ハンズオン: 問題を解いたあとに、その問題をさわって確かめる部品を出す。正解でも不正解でも出す。
// どの問題にどの部品を出すかは data/hands.js(計算ドリルは、出た数値に合わせて drillgens.js が作る)。部品そのものは widgets.js
const Hands = (() => {
  function esc(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  // 問題のIDで引く。計算ドリルのように、その場で作った { w, set, t } を渡してもよい
  const of = (x) => (typeof x === 'string' ? AP.hands[x] : x) || null;

  // box の中に、部品を開いた状態で出す。画面の下に固定した「次へ」の帯(bar)があれば、そこにカードへ移るボタンを付ける
  function show(box, x, bar) {
    const h = of(x);
    if (!box || !h) return false;
    const el = document.createElement('section');
    el.className = 'widget hands';
    el.dataset.hands = h.w;
    el.setAttribute('aria-label', 'ハンズオン');
    el.innerHTML = `<span class="widget-tag">ハンズオン</span><p class="hands-hint">${esc(h.t)}</p><div class="widget-body"></div>`;
    box.appendChild(el);
    Widgets.mount(el.lastElementChild, h.w, h.set);
    if (bar) addJump(bar, el);
    return true;
  }

  // 解説が長いとカードが画面の外になり、あることに気づけない。カードが見えていない間だけ「ハンズオン ↓」を出す
  function addJump(bar, el) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hands-jump';
    b.innerHTML = 'ハンズオン <span aria-hidden="true">↓</span>';
    b.addEventListener('click', () => {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const head = document.querySelector('.site-header').getBoundingClientRect().bottom;
      el.tabIndex = -1;
      el.focus({ preventScroll: true }); // キーボードで、そのまま部品のボタンへ進めるように
      window.scrollBy({ top: el.getBoundingClientRect().top - head - 22, behavior: calm ? 'auto' : 'smooth' });
    });
    bar.prepend(b);
    new IntersectionObserver(([e]) => { b.hidden = e.isIntersecting; }, { rootMargin: '0px 0px -170px 0px' }).observe(el);
  }

  // ---------- 見直しの一覧 ----------
  // 問題の数だけ開いておくと長くなるので、ボタンだけを置いて、押したらその場に出す
  const label = (open) => (open ? 'ハンズオンを閉じる' : 'ハンズオンで確かめる');
  const slot = (id) => (AP.hands[id]
    ? `<div class="hands-slot" data-of="${id}"><button type="button" class="btn-mini hands-open" aria-expanded="false">${label(false)}</button></div>` : '');
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.hands-open');
    if (!b) return;
    const box = b.parentNode, was = box.querySelector('.hands');
    if (was) was.remove(); else show(box, box.dataset.of);
    b.textContent = label(!was);
    b.setAttribute('aria-expanded', String(!was));
  });
  // 一覧を描き直しても(採点・絞り込み)、開いているハンズオンは、操作の途中のまま残す
  function keep(root, paint) {
    const opened = [...root.querySelectorAll('.hands-slot')].filter((s) => s.querySelector('.hands'));
    paint();
    opened.forEach((s) => {
      const now = root.querySelector(`.hands-slot[data-of="${s.dataset.of}"]`);
      if (now) now.replaceWith(s);
    });
  }

  return { of, show, slot, keep };
})();
