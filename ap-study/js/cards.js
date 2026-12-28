// 用語カード(間隔反復): 忘れかけたカードと、1日10枚までの新しいカードを出題する
const Cards = (() => {
  const $view = () => document.getElementById('view-cards');
  const NEW_PER_DAY = 10;   // 1日に新しく覚えるカードの上限
  const REVIEW_LIMIT = 30;  // 1日の復習カードの上限
  let extra = 0, extraDay = ''; // 今日の分を終えたあと「続けて復習する」で足した枚数と、その日
  const newKeys = new Set(); // いま新しく覚えているカード(復習の枚数には数えない)
  let mode = 'today';       // 'today'(今日のカード) | 'all'(すべてを順に)
  let filter = 'all';       // 'all' | partId
  let deck = [];
  let flipped = false;
  let doneInSession = 0;
  let last = null;          // 直前に答えたカード(「1枚戻す」で使う)
  let hold = false;         // 教材を見に行っているあいだ、カードの並びをそのまま残す
  let leaving = false;      // スワイプしたカードが画面の外へ出ていくところ
  let section = 'cards';    // 'cards'(用語カード) | 'pairs'(くらべる) | 'formulas'(公式集) | 'points'(要点まとめ)

  function esc(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }
  // 学習記録のキー。用語の表記を直したときは、t.key に元の名前を残して記録を引き継ぐ
  const keyOf = (t) => `${t.partId}:${t.key || t.term}`;
  // 出題の向き: 'term'(用語を見て意味を思い出す) | 'def'(意味を見て用語を思い出す。本番の「〜はどれか」に近い)
  const dir = () => (Store.pref('cardDir', 'term') === 'def' ? 'def' : 'term');
  // 「意味 → 用語」では、説明文の中に出てくる用語そのものを伏せる(答えが見えてしまわないように)
  function maskDef(t) {
    const words = t.term.split(/\s*\/\s*|[()()]/).map((x) => x.trim()).filter((x) => x.length >= 2).sort((a, b) => b.length - a.length);
    return words.reduce((def, w) => def.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '〇〇'), t.def);
  }
  const DAY = 86400000;

  // 「すべての分野」で出す分野。科目Aのあとの「今日のカード」は、科目Bで解く分野だけにする(分野を選んだときは、その分野)
  function inScope(part) {
    const only = part === 'all' ? Plan.focusParts() : [part];
    return (t) => !only || only.includes(t.partId);
  }
  // 期限が来た復習カード。忘れかけている順(「まだ」のカードが先。次に、予定の間隔の何倍たったかが大きい順)
  function dueCards(part) {
    const now = Date.now();
    const late = (t) => {
      const s = Store.cardState(keyOf(t));
      return s.box ? (now - (s.at || 0)) / (Store.CARD_STEPS[Math.min(s.box, Store.CARD_STEPS.length) - 1] * DAY) : Infinity;
    };
    return AP.terms.filter(inScope(part))
      .filter((t) => { const s = Store.cardState(keyOf(t)); return s && s.due <= now; })
      .map((t) => ({ t, late: late(t) })).sort((a, b) => (a.late === b.late ? 0 : b.late - a.late)).map((x) => x.t);
  }
  // 今日のカード: 復習カード(1日の上限から、今日すでに復習した枚数を引いた残り) + 新しいカード(1日の上限まで)
  function todayDeck(part, more) {
    const acts = Store.actsToday();
    const due = dueCards(part).slice(0, Math.max(0, REVIEW_LIMIT + (more || 0) - (acts.cardRev || 0)));
    const newLeft = Math.max(0, NEW_PER_DAY - (acts.cardNew || 0));
    const rank = (t) => (!t.unit ? 1 : Store.isUnitCleared(t.unit) ? 0 : 2); // t.unit: 「新しいテーマ」のユニットで出てきた用語
    const fresh = AP.terms.filter(inScope(part)).filter((t) => !Store.cardState(keyOf(t)))
      .sort((a, b) => rank(a) - rank(b)).slice(0, newLeft);
    return Quiz.shuffle(due).concat(fresh);
  }
  function todayCount() { return todayDeck('all').length; }

  function buildDeck() {
    if (extraDay !== new Date().toDateString()) extra = 0; // 日付が変わったら、もとの上限に戻す
    deck = mode === 'today'
      ? todayDeck(filter, extra)
      : Quiz.shuffle(AP.terms.filter((t) => filter === 'all' || t.partId === filter));
    flipped = false;
    doneInSession = 0;
    last = null;
  }

  // 場所の名前。公式集・要点まとめを見ていたら、読み込み直してもそこへ戻る
  const place = () => (section === 'cards' ? 'cards' : `cards/${section}${section === 'points' && Notes.orderBy() ? `/${Notes.orderBy()}` : ''}`);
  function render() {
    Nav.at(place(), '暗記');
    if (!hold || !deck.length) buildDeck();
    if (section === 'cards') hold = false;
    leaving = false;
    paint();
  }
  // sub: 要点まとめの 'rank'(よく出る順)・'weak'(つまずいた順)、くらべるの組のID / quiz: 要点を隠して思い出す
  function open(sec, sub, quiz) {
    section = ['pairs', 'formulas', 'points'].includes(sec) ? sec : 'cards';
    if (section === 'pairs' && sub) { Pairs.show(sub); render(); Pairs.scrollToOpened(); return; }
    if (section === 'points') Notes.openBy(sub, quiz);
    render();
  }

  // 今日のメニューから開く: 前に見ていた場所や絞り込みによらず、今日のカードを出す
  function openToday() {
    mode = 'today';
    filter = 'all';
    hold = false;
    open('cards');
    App.show('cards');
  }

  function statusOf(t) {
    const s = Store.cardState(keyOf(t));
    if (!s) return { cls: 'new', label: '未学習' };
    if (s.box === 0) return { cls: 'learning', label: '学習中' };
    const d = new Date(s.due);
    return { cls: s.box >= 3 ? 'solid' : 'known', label: s.due <= Date.now() ? '復習の時期' : `次回 ${d.getMonth() + 1}/${d.getDate()}` };
  }

  // 暗記タブの切り替え(用語カード / くらべる / 公式集 / 要点まとめ)
  function sectionTabs() {
    const tabs = [['cards', '用語カード'], ['pairs', 'くらべる'], ['formulas', '公式集'], ['points', '要点まとめ']];
    return `<div class="memo-tabs" role="tablist">${tabs.map(([k, v]) => `
      <button class="memo-tab ${section === k ? 'is-active' : ''}" data-section="${k}" role="tab" aria-selected="${section === k}">${v}</button>`).join('')}</div>`;
  }
  function bindTabs() {
    $view().querySelectorAll('[data-section]').forEach((b) => b.addEventListener('click', () => {
      section = b.dataset.section;
      Nav.replace(); // 同じタブの中の切り替えなので、戻る先は増やさない
      Nav.at(place(), '暗記');
      paint();
      window.scrollTo(0, 0);
    }));
  }
  function paintNotes() {
    Nav.replace(); // 分野やよく出る順の切り替えでは、戻る先を増やさない
    Nav.at(place(), '暗記');
    $view().innerHTML = `
      ${section === 'pairs' && Pairs.asking() ? '' : `<h2 class="view-title">暗記</h2>${sectionTabs()}`}
      ${section === 'pairs' ? Pairs.html() : section === 'formulas' ? Notes.formulasHtml() : Notes.pointsHtml()}`;
    bindTabs();
    if (section === 'pairs') Pairs.bind($view(), paintNotes);
    else Notes.bind($view(), paintNotes);
  }

  function paint() {
    if (section !== 'cards') { paintNotes(); return; }
    const known = AP.terms.filter((t) => Store.isCardKnown(keyOf(t))).length;
    const solid = AP.terms.filter((t) => { const s = Store.cardState(keyOf(t)); return s && s.box >= 3; }).length;
    const chips = [
      `<button class="chip ${filter === 'all' ? 'is-active' : ''}" data-filter="all">${mode === 'today' && Plan.focusParts() ? '科目Bで解く分野' : 'すべての分野'}</button>`,
      ...AP.parts.map((p) => `<button class="chip ${filter === p.id ? 'is-active' : ''}" data-filter="${p.id}">${Field.label(p.id)}</button>`),
    ].join('');

    const t = deck[0];
    const reverse = dir() === 'def';
    const partName = t ? (AP.parts.find((p) => p.id === t.partId) || {}).name : '';
    const st = t ? Store.cardState(keyOf(t)) : null;
    const nextDays = Store.CARD_STEPS[Math.min((st ? st.box : 0) + 1, Store.CARD_STEPS.length) - 1];
    const restDue = t ? 0 : dueCards(filter).length;
    const cardHtml = t
      ? `
      <button class="flashcard ${flipped ? 'is-flipped' : ''}" id="flashcard" data-f="${t.partId}" aria-label="カードをめくる">
        <span class="sw-tag is-yes">覚えた</span><span class="sw-tag is-no">まだ</span>
        <span class="flashcard-inner">
          <span class="card-face front">
            <span class="cf-label">${st ? (st.box === 0 ? '学習中' : '復習') : '新しい用語'}</span>
            ${reverse
              ? `<span class="cf-def cf-quiz">${esc(maskDef(t))}</span>`
              : `<span class="cf-term">${esc(t.term)}</span>`}
            <span class="cf-part">${esc(partName)}</span>
            <span class="cf-hint">${reverse ? '当てはまる用語を思い出してから、タップしてめくろう' : '意味を思い出してから、タップしてめくろう'}</span>
          </span>
          <span class="card-face back">
            <span class="cf-label">${reverse ? '用語' : '意味'}</span>
            <span class="cf-term is-${reverse ? 'ans' : 'sub'}">${esc(t.term)}</span>
            <span class="cf-def">${esc(t.def)}</span>
          </span>
        </span>
      </button>
      <div class="card-controls">
        <button class="btn btn-dontknow" id="card-no">まだ<small>もう一度出す</small></button>
        <button class="btn btn-know" id="card-yes">覚えた<small>次は${nextDays}日後</small></button>
      </div>
      <div class="card-more">${undoHtml()}<span class="card-links" id="card-links" ${flipped ? '' : 'hidden'}>${Pairs.of(t.term) ? '<button type="button" class="btn-mini" id="card-pair">似た用語とくらべる →</button>' : ''}<button type="button" class="btn-mini" id="card-lesson">教材で読む →</button></span></div>
      <p class="card-counter">残り ${deck.length} 枚 ・ 覚えた用語 ${known} / ${AP.terms.length}(しっかり定着 ${solid})</p>
      <p class="card-keys">キーボード: Space でめくる ・ ← まだ ・ → 覚えた ・ Backspace で1枚戻す</p>
      <p class="card-keys is-touch">カードを右へ払うと「覚えた」、左へ払うと「まだ」</p>`
      : `<div class="cards-empty">
           <p class="ce-title">${mode === 'today' ? (doneInSession || Store.actsToday().cards ? '今日のカードは完了!' : '今日のカードはありません') : 'すべてのカードを確認しました'}</p>
           <p>${mode === 'today'
             ? '覚えたカードは、忘れかけた頃(1日後 → 3日後 → 7日後 …)にまた出てきます。新しいカードは1日10枚ずつ増えます。'
             : 'おつかれさま。「今日のカード」に戻ると、忘れかけたカードから復習できます。'}</p>
           ${mode === 'today' ? NextUp.html() : ''}
           ${mode === 'today' && restDue ? `<button class="btn btn-primary" id="cards-more">続けて復習する(次の${Math.min(restDue, REVIEW_LIMIT)}枚)</button>` : ''}
           ${mode === 'today' ? '<button class="btn btn-ghost" id="cards-all">すべてのカードを順に見る</button>' : '<button class="btn btn-ghost" id="cards-today">今日のカードに戻る</button>'}
           ${last ? `<p>${undoHtml()}</p>` : ''}
         </div>`;

    const listTerms = AP.terms.filter((x) => filter === 'all' || x.partId === filter);
    const list = `
      <details class="term-details">
        <summary>用語一覧を開く(${listTerms.length}語)</summary>
        <div class="term-list">
          ${listTerms.map((x) => {
            const s = statusOf(x);
            return `
            <div class="term-item">
              <span class="ti-term">${esc(x.term)}</span>
              <span class="ti-def">${esc(x.def)}</span>
              <span class="ti-badge is-${s.cls}">${s.label}</span>
            </div>`;
          }).join('')}
        </div>
      </details>`;

    $view().innerHTML = `
      <h2 class="view-title">暗記</h2>
      ${sectionTabs()}
      <p class="view-lead">${reverse
        ? '意味(説明)を見て、当てはまる用語を思い出してから、めくって確認します。本番の「〜はどれか」という問われ方に近い練習です。'
        : '用語を見て意味を思い出してから、めくって確認します。'}「覚えた」カードは忘れかけた頃に、「まだ」のカードはすぐにもう一度出てきます。</p>
      <div class="seg-tabs" role="tablist">
        <button class="seg-tab ${mode === 'today' ? 'is-active' : ''}" data-mode="today" role="tab" aria-selected="${mode === 'today'}">今日のカード(${todayDeck(filter, extra).length}枚)</button>
        <button class="seg-tab ${mode === 'all' ? 'is-active' : ''}" data-mode="all" role="tab" aria-selected="${mode === 'all'}">すべてを順に見る</button>
      </div>
      <div class="dir-row" role="group" aria-label="出題の向き">
        <span class="dir-label">出題の向き</span>
        <button class="chip ${reverse ? '' : 'is-active'}" data-dir="term" aria-pressed="${!reverse}">用語 → 意味</button>
        <button class="chip ${reverse ? 'is-active' : ''}" data-dir="def" aria-pressed="${reverse}">意味 → 用語</button>
      </div>
      <div class="chip-row">${chips}</div>
      <div class="flashcard-zone">${cardHtml}</div>
      ${list}`;

    bindTabs();
    $view().querySelectorAll('[data-filter]').forEach((c) => {
      c.addEventListener('click', () => { filter = c.dataset.filter; render(); });
    });
    $view().querySelectorAll('[data-dir]').forEach((c) => {
      c.addEventListener('click', () => { Store.setPref('cardDir', c.dataset.dir); flipped = false; paint(); });
    });
    $view().querySelectorAll('[data-mode]').forEach((c) => {
      c.addEventListener('click', () => { mode = c.dataset.mode; render(); });
    });
    const moreBtn = document.getElementById('cards-more');
    if (moreBtn) moreBtn.addEventListener('click', () => {
      extra = Math.max(REVIEW_LIMIT, Store.actsToday().cardRev || 0);
      extraDay = new Date().toDateString();
      render();
    });
    const allBtn = document.getElementById('cards-all');
    if (allBtn) allBtn.addEventListener('click', () => { mode = 'all'; render(); });
    const todayBtn = document.getElementById('cards-today');
    if (todayBtn) todayBtn.addEventListener('click', () => { mode = 'today'; render(); });
    const undoBtn = document.getElementById('card-undo');
    if (undoBtn) undoBtn.addEventListener('click', undo);
    const card = document.getElementById('flashcard');
    if (card) {
      bindSwipe(card);
      document.getElementById('card-yes').addEventListener('click', () => mark(true));
      document.getElementById('card-no').addEventListener('click', () => mark(false));
      document.getElementById('card-lesson').addEventListener('click', () => {
        const at = TermLink.find(deck[0].term, deck[0].partId, deck[0].unit);
        if (!at) return;
        hold = true;
        Course.openLesson(at.unit.id, at.idx);
      });
      const pairBtn = document.getElementById('card-pair');
      if (pairBtn) pairBtn.addEventListener('click', () => { const id = Pairs.of(deck[0].term).id; hold = true; open('pairs', id); });
    }
  }
  const undoHtml = () => (last ? '<button type="button" class="btn-mini card-undo" id="card-undo">↩ 1枚戻す</button>' : '<span></span>');

  // スワイプ: 右へ払うと「覚えた」、左へ払うと「まだ」。縦に動かしたときは、ふつうに画面を送る
  const SWIPE = 84; // この幅(px)より大きく動かして離すと、答えたことにする
  function bindSwipe(card) {
    let from = null, dx = 0, moved = false;
    const move = (x) => { dx = x; card.style.setProperty('--dx', `${x}px`); card.dataset.swipe = Math.abs(x) < 24 ? '' : x > 0 ? 'yes' : 'no'; card.classList.toggle('is-far', Math.abs(x) >= SWIPE); };
    const back = () => { from = null; card.classList.remove('is-dragging'); move(0); };
    card.addEventListener('click', () => { if (!moved) flip(); });
    card.addEventListener('pointerdown', (e) => {
      if (leaving || !e.isPrimary || e.button) return;
      moved = false;
      from = { x: e.clientX, y: e.clientY };
    });
    card.addEventListener('pointermove', (e) => {
      if (!from || !e.isPrimary) return;
      const x = e.clientX - from.x;
      if (!moved) {
        if (Math.abs(x) < 10 || Math.abs(x) < Math.abs(e.clientY - from.y)) return;
        moved = true;
        card.setPointerCapture(e.pointerId);
        card.classList.add('is-dragging');
      }
      move(x);
    });
    card.addEventListener('pointercancel', back);
    card.addEventListener('pointerup', () => {
      if (!from) return;
      const known = dx > 0;
      if (Math.abs(dx) < SWIPE) { back(); return; }
      from = null;
      leaving = true;
      card.classList.remove('is-dragging');
      move((known ? 1 : -1) * window.innerWidth);
      setTimeout(() => { leaving = false; if (document.contains(card)) mark(known); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 170);
    });
  }

  function flip() {
    const card = document.getElementById('flashcard');
    if (!card) return;
    flipped = !flipped;
    card.classList.toggle('is-flipped', flipped);
    document.getElementById('card-links').hidden = !flipped; // 答えを見るまでは、ヒントにならないように出さない
  }

  function mark(known) {
    const t = deck[0];
    if (!t || leaving) return;
    const prev = Store.cardState(keyOf(t));
    const isNew = !prev, isRev = !isNew && known && !newKeys.has(keyOf(t));
    last = { t, known, isRev, prev: prev && { box: prev.box, due: prev.due } };
    Store.cardReview(keyOf(t), known);
    if (isNew) { Store.logAct('cardNew'); newKeys.add(keyOf(t)); }
    else if (isRev) Store.logAct('cardRev'); // 今日の復習の枚数(「まだ」は、覚えたときに数える)
    Store.logAct('cards');
    deck.shift();
    if (!known) deck.push(t); // 「まだ」は、ほかのカードのあとでもう一度
    doneInSession += 1;
    flipped = false;
    paint();
  }

  // 1枚戻す: 押しまちがえたカードを、答える前に戻してもう一度見せる。
  // 新しい用語の枚数は減らさない(もう一度答えたときに、二重には数えない)
  function undo() {
    if (!last || leaving) return;
    const { t, known, isRev, prev } = last;
    Store.cardRestore(keyOf(t), prev);
    if (isRev) Store.logAct('cardRev', -1);
    Store.logAct('cards', -1);
    if (!known) deck.pop();
    deck.unshift(t);
    doneInSession -= 1;
    last = null;
    flipped = false;
    paint();
  }

  // キーボード操作(用語カードの画面を表示しているときだけ)
  document.addEventListener('keydown', (e) => {
    const v = $view();
    if (!v || v.hidden || e.target.closest('input, select, textarea')) return;
    if (e.key === 'Backspace' && last && document.getElementById('card-undo')) { e.preventDefault(); undo(); return; }
    if (!document.getElementById('flashcard')) return;
    if (e.key === ' ') { e.preventDefault(); flip(); } else if (e.key === 'ArrowLeft') mark(false); else if (e.key === 'ArrowRight') mark(true);
  });

  return { render, open, openToday, todayCount, maskDef };
})();
