// 計算ドリル: 出すたびに数値が変わる問題に、数を入力して答える。問題は drillgens.js が作る。
// 「おまかせ」は、教材を終えた種類から、苦手な種類とまだ解いていない種類を多めに出す
const Drill = (() => {
  const $view = () => document.getElementById('view-practice');
  const GENS = DrillGens.GENS;
  const genOf = (id) => GENS.find((g) => g.id === id);
  const DAILY = 10; // 今日のメニュー「計算ドリル」の問題数

  let filter = 'mix';   // 'mix'(おまかせ)/ 'all'(すべての種類)/ 種類のID
  let session = null;   // { asked, correct, streak, kinds: 出した種類, texts: 出した問題文, again: もう一度出す種類 }
  let current = null;   // いま出している問題。答えたあとは typed(入力した答え)と ok が入る

  function esc(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  // ---------- 種類ごとの身につき具合 ----------
  // ok: 直近3問が続けて正解、または直近5問のうち4問以上正解 / ng: 直近の正答率が6割未満 / mid: その間 / new: まだ解いていない
  function levelOf(id) {
    const s = Store.drillState(id);
    if (!s || !s.r) return 'new';
    const hit = s.r.split('1').length - 1;
    if (s.r.endsWith('111') || hit >= 4) return 'ok';
    return hit / s.r.length < 0.6 ? 'ng' : 'mid';
  }
  const LEVEL = { ok: 'できる', mid: 'もう少し', ng: '苦手', new: 'まだ' };
  const masteredCount = () => GENS.filter((g) => levelOf(g.id) === 'ok').length;

  // おまかせで出す種類。教材を終えたユニットの種類だけにする(5種類に満たないうちは、すべての種類から出す)
  function mixPool() {
    const done = GENS.filter((g) => Store.isUnitCleared(g.unit));
    return done.length >= 5 ? done : GENS;
  }

  function nextKind() {
    if (genOf(filter)) return filter;
    // 間違えた種類は、ほかの問題を2問はさんでから、数値を変えてもう一度出す
    const due = session.again.find((x) => x.at <= session.asked);
    if (due) { session.again = session.again.filter((x) => x !== due); return due.id; }
    const pool = filter === 'all' ? GENS : mixPool();
    const recent = session.kinds.slice(-Math.min(4, pool.length - 1));
    const W = { new: 3, ng: 4, mid: 2, ok: 0.7 };
    const list = pool.filter((g) => !recent.includes(g.id)).map((g) => [g.id, W[levelOf(g.id)]]);
    let x = Math.random() * list.reduce((n, [, w]) => n + w, 0);
    return (list.find(([, w]) => (x -= w) < 0) || list[list.length - 1])[0];
  }

  const titleOf = () => (genOf(filter) ? genOf(filter).name : filter === 'all' ? 'すべての種類' : 'おまかせ');
  const place = () => (filter === 'mix' ? 'practice/drill' : `practice/drill/${filter}`);
  const known = (type) => (type === 'all' || genOf(type) ? type : 'mix');

  function render(type) {
    filter = known(type); // 公式集などから、種類を指定して開くこともある
    Nav.at(place(), '計算ドリル');
    session = { asked: 0, correct: 0, streak: 0, kinds: [], texts: [], again: [] };
    next(true);
  }
  // 教材を見てから「戻る」で戻ったときは、さっきの問題の続きを出す
  function reopen(type) {
    if (!current || !session || known(type) !== filter) return render(type);
    Nav.at(place(), '計算ドリル');
    return paint();
  }

  function next(first) {
    const id = nextKind();
    let x = DrillGens.make(id);
    for (let i = 0; i < 20 && session.texts.includes(x.q); i++) x = DrillGens.make(id); // 同じ数値の問題を続けて出さない
    session.kinds.push(id);
    session.texts = session.texts.concat(x.q).slice(-30);
    current = x;
    paint(first);
    // 解説まで読み進めたあとは、次の問題の先頭が見えるところまで戻す
    const top = $view().querySelector('.drill-card').getBoundingClientRect().top;
    const head = document.querySelector('.site-header').offsetHeight;
    if (!first && top < head) window.scrollTo(0, window.scrollY + top - head - 12);
  }

  // ---------- 答え合わせ ----------
  // 全角の数字や、カンマ・単位が付いていても受け付ける
  const normalize = (s) => String(s).normalize('NFKC').replace(/[−ー‐‑–—―]/g, '-').replace(/[^0-9.\-]/g, '').replace(/(?!^)-/g, '');
  const show = (ans) => (/^-?\d+(\.\d+)?$/.test(ans) && !/2進/.test(current.unit)
    ? ans.replace('-', '−').replace(/^(−?)(\d+)/, (m, sign, d) => sign + d.replace(/\B(?=(\d{3})+$)/g, ',')) : ans);

  // 惜しい間違いは、どこを見直せばよいかを伝える
  function nearMiss(given, ans) {
    if (/2進|x\.x/.test(current.unit)) return '';
    const g = parseFloat(given), a = parseFloat(ans);
    if (!g || !a) return '';
    if (Math.abs(g + a) < 1e-9) return 'プラスとマイナスが逆です。どちらからどちらを引くかを確かめましょう。';
    const r = g / a;
    if ([8, 1 / 8].some((x) => Math.abs(r / x - 1) < 1e-6)) return '8倍ずれています。ビットとバイトの換算を確かめましょう。';
    if ([60, 1 / 60].some((x) => Math.abs(r / x - 1) < 1e-6)) return '60倍ずれています。時間・分・秒の単位を確かめましょう。';
    if ([-6, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6].some((k) => Math.abs(r / 10 ** k - 1) < 1e-6)) return '数字の並びは合っています。けた(0の数)か単位を確かめましょう。';
    return '';
  }

  function check() {
    const input = document.getElementById('drill-input');
    const given = normalize(input.value);
    if (!/\d/.test(given)) { input.focus(); return; }
    const g = parseFloat(given), a = parseFloat(current.ans);
    const plain = /^-?\d*\.?\d+\.?$/.test(given) && /^-?[\d.]+$/.test(current.ans) && (current.ans.match(/\./g) || []).length < 2;
    let ok = given === current.ans || (plain && Math.abs(g - a) < 1e-9);
    current.note = '';
    if (!ok && plain && current.unit === '%' && Math.abs(g * 100 - a) < 1e-9) { // 72% を 0.72 と答えた
      ok = true;
      current.note = `単位は%なので、${given} は ${show(current.ans)}% と答えます。`;
    }
    if (!ok) current.note = nearMiss(given, current.ans);
    current.typed = input.value;
    current.ok = ok;
    session.asked += 1;
    if (ok) { session.correct += 1; session.streak += 1; } else {
      session.streak = 0;
      if (!genOf(filter)) session.again.push({ id: current.genId, at: session.asked + 2 });
    }
    Store.recordAnswer(genOf(current.genId).partId, ok);
    Store.drillResult(current.genId, ok);
    Store.studyTick();
    Store.logAct('drill');
    paint();
  }

  // ---------- 画面 ----------
  function hintHtml(g) {
    const f = g.formula && Notes.FORMULAS.find((x) => x.name === g.formula);
    return `<pre class="fc-formula">${esc(f ? f.f : g.hint)}</pre>${f ? `<p class="fc-note">${esc(f.note)}</p>` : ''}`;
  }

  function feedbackHtml(g) {
    const { ok, note, ans, unit, exp } = current;
    return `
      <div class="feedback ${ok ? 'ok' : 'ng'}">
        <p class="feedback-head">${ok ? '正解!' : `残念、不正解… 正解は「${esc(show(ans))}${esc(/^\(/.test(unit) ? '' : unit)}」`}</p>
        ${note ? `<p class="drill-note">${Wrap.keep(esc(note))}</p>` : ''}
        <p class="feedback-exp">${Wrap.keep(esc(exp))}</p>
        ${ok ? '' : `<div class="drill-formula">${hintHtml(g)}</div>`}
        <button class="btn-mini drill-lesson" id="drill-lesson">${ok ? '教材を見る' : '教材で確認'} →</button>
      </div>
      <div class="quiz-next"><button class="btn btn-primary" id="drill-next">次の問題へ</button></div>`;
  }

  function kindsHtml() {
    const wide = window.matchMedia('(min-width: 1000px)').matches;
    const pool = mixPool();
    const chip = (id, label, small, cls) => `<button class="chip dk-chip ${cls || ''} ${filter === id ? 'is-active' : ''}" data-f="${id}" aria-pressed="${filter === id}">${esc(label)}${small ? `<small>${small}</small>` : ''}</button>`;
    return `
      <details class="drill-kinds" ${wide || current.kindsOpen ? 'open' : ''}>
        <summary><span class="dk-label">出題</span><b>${esc(titleOf())}</b><span class="dk-sum">できる <b>${masteredCount()}</b> / ${GENS.length}種類</span></summary>
        <div class="dk-body">
          <div class="dk-row">${chip('mix', 'おまかせ')}${chip('all', 'すべての種類')}</div>
          <p class="dk-note">おまかせは、${pool.length < GENS.length ? `教材を終えた${pool.length}種類から、` : ''}苦手な種類と、まだ解いていない種類を多めに出します。続けて3問正解すると「できる」になります。</p>
          ${AP.parts.filter((x) => GENS.some((g) => g.partId === x.id)).map((x) => `
            <p class="dk-part">${esc(x.name)}</p>
            <div class="dk-row">${GENS.filter((g) => g.partId === x.id).map((g) => { const lv = levelOf(g.id); return chip(g.id, g.name, LEVEL[lv], `is-${lv}`); }).join('')}</div>`).join('')}
        </div>
      </details>`;
  }

  function paint(first) {
    const g = genOf(current.genId), done = current.typed !== undefined;
    const today = Store.actsToday().drill || 0;
    $view().innerHTML = `
      <div class="crumb"><button data-back>実践トレーニング</button> › 計算ドリル</div>
      <h2 class="view-title">計算ドリル</h2>
      <p class="view-lead">出すたびに数値が変わります。本番(CBT)では画面の電卓を使えるので、ここでも「電卓」を開いて解けます。けた数の少ない計算は、手で計算するほうが速く済みます。</p>
      <div class="drill-layout">
        <div class="drill-main">
          <div class="q-card drill-card">
            <div class="q-line"><p class="q-source">${esc(g.name)}</p>${Tools.buttons(['calc'])}</div>
            <p class="q-text">${esc(current.q)}</p>
            ${done ? '' : `<details class="drill-hint"><summary>公式を見る</summary>${hintHtml(g)}</details>`}
            <div class="drill-input-row">
              <input id="drill-input" class="drill-input" type="text" inputmode="decimal" autocomplete="off" enterkeyhint="done"
                aria-label="答え" placeholder="答えを入力" ${done ? 'disabled' : ''}>
              ${g.neg && !done ? '<button class="btn btn-ghost drill-sign" id="drill-sign" aria-label="プラスとマイナスを切り替える">±</button>' : ''}
              <span class="drill-unit">${esc(current.unit)}</span>
              ${done ? '' : '<button class="btn btn-primary" id="drill-check">答え合わせ</button>'}
            </div>
            <div id="drill-feedback" aria-live="polite">${done ? feedbackHtml(g) : ''}</div>
          </div>
          <div id="drill-hands"></div>
          <p class="card-counter">今回 ${session.correct} / ${session.asked}問 正解${session.streak > 1 ? ` ・ ${session.streak}問連続` : ''} ・ 今日 ${today}問${today >= DAILY ? '(目安の10問を達成!)' : ` / 目安 ${DAILY}問`}</p>
          ${done && today >= DAILY ? NextUp.html() : ''}
        </div>
        ${kindsHtml()}
      </div>`;
    bind(g, done, first);
  }

  function bind(g, done, first) {
    const $ = (id) => document.getElementById(id);
    $view().querySelector('[data-back]').addEventListener('click', Practice.renderMenu);
    $view().querySelectorAll('[data-f]').forEach((c) => c.addEventListener('click', () => {
      if (c.dataset.f === filter) return;
      Nav.replace(); // 種類を選び直しても、「戻る」では実践タブに戻る
      render(c.dataset.f);
    }));
    const kinds = $view().querySelector('.drill-kinds');
    kinds.addEventListener('toggle', () => { current.kindsOpen = kinds.open; });

    const input = $('drill-input');
    if (done) {
      input.value = current.typed;
      $('drill-lesson').addEventListener('click', () => {
        const unit = AP.lessons.flatMap((l) => l.units).find((u) => u.id === g.unit);
        Course.openLesson(g.unit, unit.sections.findIndex((s) => s.h === g.sec));
      });
      $('drill-next').addEventListener('click', () => next());
      Hands.show($('drill-hands'), current.hands, $('drill-next').parentNode);
      $('drill-next').focus();
      return;
    }
    $('drill-check').addEventListener('click', check);
    if ($('drill-sign')) {
      $('drill-sign').addEventListener('click', () => {
        input.value = /^\s*[-−ー－]/.test(input.value) ? input.value.replace(/^\s*[-−ー－]/, '') : `−${input.value}`;
        input.focus();
      });
    }
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault(); // 答え合わせで「次の問題へ」が選ばれるので、同じEnterでそれまで押してしまい、解説を読めなくなるのを防ぐ
      check();
    });
    // スマホで開いた直後は、キーボードで問題文が隠れないように、入力欄を選ぶのは利用者にまかせる
    if (!first || !window.matchMedia('(pointer: coarse)').matches) input.focus();
  }

  return { render, reopen, masteredCount, normalize, answer: () => current && current.ans };
})();
