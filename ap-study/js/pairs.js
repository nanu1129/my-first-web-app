// くらべる: 取り違えやすい用語を並べて見分ける(暗記タブの4つ目)。「どっち?」は、短い文に当てはまる用語を選ぶ確かめ問題。
// 記録は「見分けられる」の印だけ。成績の正答率や間隔反復には入れない
const Pairs = (() => {
  const ROUND = 10;  // 「どっち?」1回の文の数
  const OK = 2;      // 続けて正解した数がこれ以上になった組を「見分けられる」とする
  const HUES = ['basics', 'computer', 'database', 'strategy']; // 組の中の用語を見分ける色
  let filter = 'all';
  let opened = '';   // 開いておく組(ほかの画面から来たとき)
  let run = null;    // 「どっち?」の途中: { list: [{ g, q }], at, picked, wrong: [組] }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const get = (id) => AP.pairs.find((g) => g.id === id);
  const level = (id) => (Store.pref('pairs', null) || {})[id] || 0;
  const isOk = (g) => level(g.id) >= OK;
  const titleOf = (g) => g.words.map((w) => `<span class="nb">${esc(w.t)}</span>`).join(' / ');
  const shuffle = (a) => Quiz.shuffle(a);

  // 用語の名前。「フラグメンテーション(断片化)」は、分けた名前でも同じものとみなす
  const norm = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[\s・]/g, '').replace(/(方式|攻撃|契約|システム)$/, '');
  const names = (t) => [t, ...String(t).split(/[/(()]/)].map(norm).filter((x) => x.length >= 2);
  const indexOf = (g, text) => { const n = names(text); return g.words.findIndex((w) => names(w.t).some((x) => n.includes(x))); };
  // 用語 a を含む組 / 用語 a と b の両方を含む組
  const of = (a) => AP.pairs.find((g) => indexOf(g, a) >= 0) || null;
  function between(a, b) {
    for (const g of AP.pairs) { const i = indexOf(g, a), j = indexOf(g, b); if (i >= 0 && j >= 0 && i !== j) return { g, i, j }; }
    return null;
  }
  // 教材の節。組の用語がいちばん多く出てくる節にする
  function lessonOf(g) {
    const hit = new Map();
    g.words.forEach((w) => { const r = TermLink.find(w.t, g.partId); if (r) { const k = `${r.unit.id}:${r.idx}`; hit.set(k, { r, n: (hit.get(k) || { n: 0 }).n + 1 }); } });
    const best = [...hit.values()].sort((x, y) => y.n - x.n)[0];
    return best ? best.r : null;
  }

  // 並べて比べる表。only を渡すと、その番号の用語だけを出す
  const table = (g, only) => `<div class="cmp" data-n="${only ? only.length : g.words.length}">${g.words.map((w, i) => (only && !only.includes(i) ? '' : `
    <div class="cmp-w" data-f="${HUES[i]}"><p class="cmp-t">${esc(w.t)}</p><p class="cmp-d">${rich(w.d)}</p></div>`)).join('')}</div>`;
  // 不正解のとき: 選んだ用語と正解の用語が同じ組にあれば、違いを並べて見せる
  function hint(right, picked) {
    const m = between(right, picked);
    return m ? `<div class="cmp-hint"><p class="cmp-h">2つの違い</p>${table(m.g, [m.i, m.j].sort())}<p class="cmp-tip">${esc(m.g.tip)}</p></div>` : '';
  }

  const head = (g) => `<summary>${Field.dot(g.partId)}<span class="pr-name">${titleOf(g)}</span>${isOk(g) ? '<span class="pr-ok">見分けられる</span>' : ''}</summary>`;
  // 教材の終わりに、そのユニットで習った、取り違えやすい用語を出す。節を探すのに少しかかるので、教材を見せてから入れる
  function fill(box, unitId) {
    setTimeout(() => {
      const list = AP.pairs.filter((g) => { const r = lessonOf(g); return r && r.unit.id === unitId; });
      if (!list.length || !document.contains(box)) return;
      box.innerHTML = `
        <p class="lp-h">取り違えやすい用語</p>
        <div class="pr-list">${list.map((g) => `<details class="pr-item">${head(g)}<div class="pr-body">${table(g)}<p class="cmp-tip">${esc(g.tip)}</p></div></details>`).join('')}</div>`;
    }, 80);
  }

  // ---------- 一覧 ----------
  const shown = () => AP.pairs.filter((g) => filter === 'all' || g.partId === filter);
  function html() {
    if (run) return run.at < run.list.length ? askHtml() : doneHtml();
    const list = shown(), ok = AP.pairs.filter(isOk).length;
    const chips = [`<button class="chip ${filter === 'all' ? 'is-active' : ''}" data-pf="all">すべての分野</button>`]
      .concat(AP.parts.filter((p) => AP.pairs.some((g) => g.partId === p.id)).map((p) => `<button class="chip ${filter === p.id ? 'is-active' : ''}" data-pf="${p.id}">${Field.label(p.id)}</button>`)).join('');
    return `
      <p class="view-lead">名前や意味が似ていて、取り違えやすい用語を並べました。違いを見てから、「どっち?」で確かめましょう。</p>
      <div class="chip-row">${chips}</div>
      <div class="pr-top">
        <p><b>どっち?</b>短い文を読んで、当てはまる用語を選びます。<span class="pr-count">見分けられる <b>${ok}</b> / ${AP.pairs.length}組</span></p>
        <button class="btn btn-primary" id="pair-start">${Math.min(ROUND, list.reduce((n, g) => n + g.quiz.length, 0))}問に挑戦 →</button>
      </div>
      <div class="pr-list">${list.map((g) => `
        <details class="pr-item" data-pair="${g.id}" ${opened === g.id ? 'open' : ''}>
          ${head(g)}
          <div class="pr-body">
            ${table(g)}
            <p class="cmp-tip">${esc(g.tip)}</p>
            <p class="pr-act">
              <button class="btn-mini" data-pq="${g.id}">この組で「どっち?」</button>
              ${lessonOf(g) ? `<button class="btn-mini ghost" data-pl="${g.id}">教材で読む →</button>` : ''}
            </p>
          </div>
        </details>`).join('')}
      </div>`;
  }

  // ---------- どっち? ----------
  // まだ見分けられていない組から、1組1文ずつ出す。組が足りなければ、同じ組から別の文も出す
  function start(ids) {
    const groups = shuffle(ids ? ids.map(get) : shown()).sort((a, b) => level(a.id) - level(b.id));
    const left = groups.map((g) => ({ g, qs: shuffle(g.quiz) }));
    const size = ids && ids.length === 1 ? groups[0].quiz.length : ROUND;
    const list = [];
    while (list.length < size && left.some((x) => x.qs.length)) left.forEach((x) => { if (list.length < size && x.qs.length) list.push({ g: x.g, q: x.qs.pop() }); });
    run = { list: ids ? list : shuffle(list), at: 0, picked: null, wrong: [] };
  }
  function askHtml() {
    const { g, q } = run.list[run.at], done = run.picked !== null, right = run.picked === q.a;
    return `
      <div class="crumb"><button data-pair-quit>くらべる</button> › <span>どっち? ${run.at + 1} / ${run.list.length}</span></div>
      <div class="pr-ask">
        <p class="pr-s">${esc(q.s)}</p>
        <div class="pr-pick" data-n="${g.words.length}">${g.words.map((w, i) => `
          <button class="pr-w ${done ? (i === q.a ? 'is-right' : i === run.picked ? 'is-wrong' : 'is-rest') : ''}" data-pick="${i}" data-f="${HUES[i]}" ${done ? 'disabled' : ''}>${esc(w.t)}</button>`).join('')}
        </div>
        ${done ? `
        <div class="feedback ${right ? 'ok' : 'ng'}">
          <p class="feedback-head">${right ? '正解!' : `残念、正解は「${esc(g.words[q.a].t)}」`}</p>
          ${table(g)}
          <p class="cmp-tip">${esc(g.tip)}</p>
        </div>` : ''}
        <div class="quiz-next ${done ? 'is-next' : ''}">${done ? `<button class="btn btn-primary" id="pair-next">${run.at + 1 < run.list.length ? '次へ' : '結果を見る'}</button>` : ''}</div>
      </div>
      <p class="card-keys">キーボード: 数字の 1〜${g.words.length} で選ぶ ・ Enter で次へ</p>`;
  }
  function doneHtml() {
    const n = run.list.length, ok = n - run.wrong.length, wrong = [...new Set(run.wrong)];
    return `
      <div class="crumb"><button data-pair-quit>くらべる</button> › <span>結果</span></div>
      <div class="pr-done">
        <p class="pr-score"><b>${ok}</b> / ${n}問 正解</p>
        <p>${wrong.length ? '取り違えた組を、もう一度見ておきましょう。' : 'すべて見分けられました!'}</p>
        <p class="pr-act">
          ${wrong.length ? '<button class="btn btn-primary" id="pair-again">取り違えた組だけ、もう一度</button>' : ''}
          <button class="btn ${wrong.length ? 'btn-ghost' : 'btn-primary'}" id="pair-more">次の${ROUND}問へ</button>
        </p>
      </div>
      <div class="pr-list">${wrong.map((id) => { const g = get(id); return `
        <div class="pr-item is-open"><p class="pr-head">${Field.dot(g.partId)}<span class="pr-name">${titleOf(g)}</span></p><div class="pr-body">${table(g)}<p class="cmp-tip">${esc(g.tip)}</p></div></div>`; }).join('')}
      </div>`;
  }
  function answer(i) {
    if (!run || run.at >= run.list.length || run.picked !== null) return false;
    const { g, q } = run.list[run.at];
    if (!g.words[i]) return false;
    run.picked = i;
    const right = i === q.a;
    if (!right) run.wrong.push(g.id);
    Store.setPref('pairs', Object.assign({}, Store.pref('pairs', null) || {}, { [g.id]: right ? Math.min(OK, level(g.id) + 1) : 0 }));
    return true;
  }
  function next() { run.at += 1; run.picked = null; }

  // paint: 描き直す関数(暗記タブが渡す)
  let repaint = () => {};
  function bind(root, paint) {
    repaint = paint;
    const on = (sel, fn) => root.querySelectorAll(sel).forEach((b) => b.addEventListener('click', () => fn(b)));
    const go = (fn) => () => { fn(); paint(); window.scrollTo(0, 0); };
    on('[data-pf]', (b) => { filter = b.dataset.pf; paint(); });
    on('#pair-start, #pair-more', go(() => start()));
    on('#pair-again', go(() => start([...new Set(run.wrong)])));
    on('[data-pair-quit]', go(() => { run = null; }));
    on('[data-pq]', (b) => { opened = b.dataset.pq; go(() => start([b.dataset.pq]))(); });
    on('[data-pl]', (b) => { const r = lessonOf(get(b.dataset.pl)); opened = b.dataset.pl; Course.openLesson(r.unit.id, r.idx); });
    on('[data-pick]', (b) => pick(Number(b.dataset.pick)));
    on('#pair-next', go(next));
  }
  function pick(i) {
    if (!answer(i)) return;
    repaint();
    const btn = document.getElementById('pair-next');
    if (btn) btn.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', (e) => {
    if (!run || run.at >= run.list.length || e.ctrlKey || e.metaKey || e.altKey || !document.querySelector('#view-cards:not([hidden]) .pr-ask')) return;
    if (/^[1-4]$/.test(e.key)) pick(Number(e.key) - 1);
  });

  // ほかの画面から: 一覧に戻して、指定した組を開いて見せる
  function show(id) {
    run = null;
    if (!get(id)) return;
    filter = 'all';
    opened = id;
  }
  const scrollToOpened = () => { const el = opened && document.querySelector(`[data-pair="${opened}"]`); if (el) el.scrollIntoView({ block: 'center' }); };

  return { html, bind, show, scrollToOpened, asking: () => !!run, of, between, hint, fill, lessonOf, OK };
})();
