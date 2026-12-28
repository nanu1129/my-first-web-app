// アルゴリズムトレース: 擬似言語のコードを1行ずつ実行し、変数の値を予測する練習。題材は traceset.js
const Trace = (() => {
  const $view = () => document.getElementById('view-practice');
  const LIST = TraceSet.LIST;
  const PASS = 0.8; // 8割以上の正解で「済み」(教材の確認テストと同じ)
  const LEVELS = ['やさしい', 'ふつう', '本番レベル'];

  // steps: 実行の記録 / pos: いま見ている歩 / answers: 歩ごとの答え { v: 入力した値, ok }
  let ex = null, steps = [], pos = 0, answers = {}, over = true;

  function esc(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  // ---------- 済みの記録と、次に解く題材 ----------
  const stateOf = (id) => Store.caseState(`trace-${id}`);
  const isDone = (id) => { const s = stateOf(id); return !!(s && s.cleared); };
  const doneCount = () => LIST.filter((e) => isDone(e.id)).length;
  // まだの題材を、やさしい順に。すべて終えたら、いちばん前にやった題材をもう一度
  function next(exceptId) {
    const list = LIST.filter((e) => e.id !== exceptId);
    const todo = list.filter((e) => !isDone(e.id)).sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
    return todo[0] || list.sort((a, b) => stateOf(a.id).at - stateOf(b.id).at)[0];
  }
  const questionsOf = (e) => TraceSet.steps(e).filter((s) => TraceSet.answerOf(e, s) !== null).length;

  // ---------- 一覧 ----------
  const LEGEND = [
    ['x ← 5', '変数 x に 5 を入れる(前の値は消える)'],
    ['A[3]', '配列 A の3番目。番号は、ふつう1から数える'],
    ['for (i を 1 から 5 まで 1 ずつ増やす)\n  …\nendfor', 'i を 1、2、…、5 と変えながら、間の行を繰り返す'],
    ['while (条件)\n  …\nendwhile', '条件が正しい間、間の行を繰り返す。はじめから正しくなければ、1回も実行しない'],
    ['if (条件1)\n  …\nelseif (条件2)\n  …\nelse\n  …\nendif', '条件1が正しければ最初の部分、違って条件2が正しければ次の部分、どちらも違えば else の部分だけを実行する'],
    ['a ÷ b の商 / a mod b', '割り算の商(小数は切捨て)/ 割り算の余り。13 ÷ 2 の商は 6、13 mod 2 は 1'],
    ['return x', 'x を答えとして返し、そこで終わる'],
  ];

  function renderMenu() {
    Nav.at('practice/trace', 'アルゴリズムトレース');
    const nx = next(), all = doneCount() === LIST.length;
    const row = (e) => {
      const s = stateOf(e.id);
      return `<button class="pick-row ${isDone(e.id) ? 'is-done' : ''}" data-ex="${e.id}">
        <span class="pick-main"><b>${esc(e.title)}</b><small>${esc(e.sub)}</small></span>
        <span class="pick-tag">${esc(e.level)}</span>
        <span class="pick-state">${isDone(e.id) ? '✓ 済み' : s ? `あと少し(${s.best}%)` : ''}</span>
      </button>`;
    };
    $view().innerHTML = `
      <div class="crumb"><button data-back>実践トレーニング</button> › アルゴリズムトレース</div>
      <h2 class="view-title">アルゴリズムトレース</h2>
      <p class="view-lead">コードを1行ずつ実行して、変数の値がどう変わるかを答えます。「変化を正確に追う力」は、科目Bのアルゴリズム問題の土台です。書き方は、試験の擬似言語にそろえてあります。</p>
      <button class="next-up" data-ex="${nx.id}">
        <span class="nu-label">${all ? 'すべて済み。もう一度やるなら' : '次の1題'}</span>
        <b>${esc(nx.title)}</b>
        <span class="nu-sub">${esc(nx.sub)}</span>
        <span class="nu-sub">${esc(nx.level)} ・ ${questionsOf(nx)}問</span>
        <span class="nu-cta">始める →</span>
      </button>
      <details class="trace-legend"><summary>擬似言語の読み方(はじめての人へ)</summary>
        <dl>${LEGEND.map(([c, d]) => `<dt>${esc(c)}</dt><dd>${esc(d)}</dd>`).join('')}</dl>
      </details>
      <p class="pick-total"><span>済み <b>${doneCount()}</b> / ${LIST.length}題</span><small>8割以上の正解で「済み」</small></p>
      ${TraceSet.GROUPS.map((g) => {
        const list = LIST.filter((e) => e.group === g.id);
        return `<section class="pick-group"><h3>${esc(g.name)}<small>${esc(g.desc)}</small></h3><div class="pick-list">${list.map(row).join('')}</div></section>`;
      }).join('')}`;
    $view().querySelector('[data-back]').addEventListener('click', Practice.renderMenu);
    $view().querySelectorAll('[data-ex]').forEach((b) => {
      b.addEventListener('click', () => { start(b.dataset.ex); window.scrollTo(0, 0); });
    });
  }

  // ---------- 1題を解く ----------
  function start(id) {
    const found = TraceSet.find(id);
    if (!found) return false;
    ex = found;
    steps = TraceSet.steps(ex);
    pos = 0; answers = {}; over = false;
    Nav.at(`practice/trace/${id}`, `トレース ${ex.title}`);
    paint();
    return true;
  }
  // 教材を見てから「戻る」で戻ったときは、途中の歩から続ける
  function reopen(id) {
    if (over || !ex || ex.id !== id) return start(id);
    Nav.at(`practice/trace/${id}`, `トレース ${ex.title}`);
    paint();
    return true;
  }

  const answerAt = (i) => TraceSet.answerOf(ex, steps[i]);
  const waiting = () => answerAt(pos) !== null && !answers[pos]; // まだ答えていない質問がある
  const fromOf = (name) => (ex.from && name in ex.from ? ex.from[name] : 1);
  const show = (v) => (typeof v === 'number' && v < 0 ? `−${-v}` : String(v));
  const score = () => { const l = Object.values(answers); return [l.filter((a) => a.ok).length, l.length]; };

  // 変数の欄。質問している間は、配列は「実行する前」のまま見せ、聞いている変数は「前の値 → ?」にする
  function varsHtml() {
    const cur = steps[pos], prev = steps[pos - 1], ask = waiting();
    const old = prev ? prev.vars : {};
    const now = ask && !cur.ask ? old : cur.vars; // 変数にない値を聞くときは、すべて実行する前のまま
    const names = Object.keys(cur.vars).filter((k) => !(ex.hide || []).includes(k));
    const target = ask ? cur.ask : null;
    const scalar = (k) => {
      const isAsk = target === k, fresh = !isAsk && prev && now[k] !== old[k];
      const val = isAsk ? `${prev ? `<small>${esc(show(old[k]))} →</small> ` : ''}?` : esc(show(now[k]));
      return `<div class="trace-var ${isAsk ? 'is-ask' : fresh ? 'is-new' : ''}"><span class="tv-name">${esc(k)}</span><span class="tv-val">${val}</span></div>`;
    };
    const strip = (k) => {
      const list = (ex.list || []).includes(k);
      const vals = ask && prev ? old[k] : cur.vars[k];
      const ptr = list || !ex.ptr || !ex.ptr[k] ? null : ex.ptr[k];
      const cells = vals.map((v, i) => {
        const no = fromOf(k) + i, isAsk = target === `${k}[${no}]`;
        const fresh = !ask && prev && (list ? i >= old[k].length : old[k][i] !== v);
        const marks = ptr ? ptr.filter((p) => p !== target && now[p] === no) : [];
        return `<span class="trace-cell ${isAsk ? 'is-ask' : fresh ? 'is-new' : ''}">${list ? '' : `<i>${no}</i>`}<b>${isAsk ? '?' : esc(show(v))}</b>${ptr ? `<em>${marks.map(esc).join(' ')}</em>` : ''}</span>`;
      }).join('');
      return `<div class="trace-arr ${list ? 'is-list' : ''}"><span class="tv-name">${esc(k)}</span><div class="trace-cells">${cells || '<span class="trace-empty">空</span>'}</div></div>`;
    };
    const isList = (k) => (ex.list || []).includes(k), isArr = (k) => Array.isArray(cur.vars[k]) && !isList(k);
    return `${ex.fig ? `<div class="trace-fig">${FIG[ex.fig]((ask && prev ? prev : cur).vars, ex)}</div>` : ''}
      <div class="trace-vars">${names.filter((k) => !isArr(k)).map((k) => (isList(k) ? strip(k) : scalar(k))).join('')}</div>
      ${names.filter(isArr).map(strip).join('')}`;
  }

  function talkHtml() {
    const cur = steps[pos], a = answers[pos];
    if (waiting()) {
      return `<div class="trace-ask">
        <label for="trace-input">${cur.q ? esc(cur.q) : `${cur.lines.length > 1 ? `${cur.lines[0]}〜${cur.lines[cur.lines.length - 1]}行目` : `${cur.lines[0]}行目`}を実行したあと、<b>${esc(cur.ask)}</b> の値は?`}</label>
        <div class="trace-ask-row">
          <input id="trace-input" class="drill-input" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" placeholder="値を入力">
          <button class="btn btn-primary" id="trace-check">答える</button>
        </div></div>`;
    }
    if (a) {
      return `<div class="feedback ${a.ok ? 'ok' : 'ng'}">
        <p class="feedback-head">${a.ok ? '正解!' : `不正解… 正解は ${esc(cur.ask ? `${cur.ask} = ` : '')}${esc(show(answerAt(pos)))}`}</p>
        <p class="feedback-exp">${esc(cur.note)}</p></div>`;
    }
    return cur.note ? `<p class="trace-note">${esc(cur.note)}</p>` : '';
  }

  function paint() {
    const cur = steps[pos], last = pos === steps.length - 1, ask = waiting(), [ok, n] = score();
    const lines = ex.code.map((ln, i) => {
      const indent = ln.match(/^ */)[0].length;
      return `<div class="trace-line ${cur.lines.includes(i + 1) ? 'is-current' : ''}"><span class="tl-no">${i + 1}</span><span class="tl-code" style="--in:${indent}">${esc(ln.trim())}</span></div>`;
    }).join('');
    $view().innerHTML = `
      <div class="crumb"><button data-back>アルゴリズムトレース</button> › ${esc(ex.title)}</div>
      <div class="q-card trace-card">
        <p class="q-source">ステップ ${pos + 1} / ${steps.length}${n ? ` ・ 正解 ${ok} / ${n}` : ''}</p>
        ${pos === 0 ? `<p class="trace-desc">${esc(ex.desc)}</p>` : `<details class="trace-desc"><summary>${esc(ex.title)}の説明</summary><p>${esc(ex.desc)}</p></details>`}
        <div class="trace-layout">
          <div class="trace-code" aria-label="プログラム">${lines}</div>
          <div class="trace-side">
            ${varsHtml()}
            <div id="trace-feedback" aria-live="polite">${talkHtml()}</div>
          </div>
        </div>
        <div class="quiz-next ${ask ? '' : 'is-next'} trace-nav">
          <button class="btn btn-ghost" id="trace-prev" ${pos === 0 ? 'disabled' : ''}>◀ 前へ</button>
          ${ask ? '' : last ? '<button class="btn btn-primary" id="trace-done">結果を見る</button>' : '<button class="btn btn-primary" id="trace-next">次へ ▶</button>'}
        </div>
      </div>`;

    $view().querySelector('[data-back]').addEventListener('click', renderMenu);
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); return el; };
    on('trace-prev', () => { pos -= 1; paint(); });
    const go = on('trace-next', () => { pos += 1; paint(); }) || on('trace-done', finish);
    if (pos > 0) keepInView();
    if (go) { go.focus({ preventScroll: true }); return; }
    const input = document.getElementById('trace-input');
    on('trace-check', check);
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault(); // 答えると「次へ」が選ばれるので、同じEnterでそれまで押してしまい、解説を読めなくなるのを防ぐ
      check();
    });
    // スマホでは、変数を見る前にキーボードで隠れないように、入力欄を選ぶのは利用者にまかせる
    if (!window.matchMedia('(pointer: coarse)').matches) input.focus({ preventScroll: true });
  }

  // 質問や解説が画面の外にあれば、見えるところまで送る。ただし、いま実行している行は隠さない
  function keepInView() {
    const box = (el) => el.getBoundingClientRect();
    const tabs = box(document.getElementById('main-nav')), nav = $view().querySelector('.trace-nav.is-next');
    const top = box(document.querySelector('.site-header .header-inner')).bottom + 10;
    const bottom = (tabs.top > window.innerHeight / 2 ? tabs.top : window.innerHeight) - (nav ? nav.offsetHeight : 10);
    const line = box($view().querySelector('.trace-line.is-current')).top - top;
    const talk = box(document.getElementById('trace-feedback')).bottom - bottom;
    const d = line < 0 ? line : Math.min(line, Math.max(0, talk));
    if (d) window.scrollBy(0, d);
  }

  function check() {
    const input = document.getElementById('trace-input');
    const v = Drill.normalize(input.value);
    if (!/\d/.test(v)) { input.focus(); return; }
    const ok = Number(v) === Number(answerAt(pos));
    answers[pos] = { v, ok };
    Store.recordAnswer('basics', ok);
    Store.studyTick();
    paint();
  }

  function finish() {
    const [ok, n] = score(), rate = ok / n, pass = rate >= PASS, nx = next(ex.id);
    over = true;
    Store.logAct('trace');
    Store.setCaseResult(`trace-${ex.id}`, Math.round(rate * 100), pass);
    Store.addHistory({ kind: 'トレース', label: ex.title, score: ok, total: n, pass });
    const missed = Object.keys(answers).map(Number).filter((i) => !answers[i].ok);
    $view().innerHTML = `
      <div class="crumb"><button data-back>アルゴリズムトレース</button> › ${esc(ex.title)}</div>
      <div class="quiz-shell"><div class="quiz-result">
        <p class="result-verdict ${pass ? 'pass' : 'fail'}">${pass ? '最後まで追えました!' : 'もう一歩!'}</p>
        <p class="score-big">${ok}<small> / ${n} 問正解</small></p>
        <p class="result-sub">${pass ? '変数の動きを正確に追えています。' : '8割以上の正解で「済み」になります。色の付いた行だけを見て、値を1つずつ紙に書き出すのがコツです。'}</p>
        ${missed.length ? `<div class="trace-missed"><p>間違えたところ</p><ul>${missed.map((i) => `<li><b>${esc(steps[i].ask ? `${steps[i].ask} = ${show(answerAt(i))}` : `答えは ${show(answerAt(i))}`)}</b>(あなたの答え ${esc(answers[i].v)})<span>${esc(steps[i].note)}</span></li>`).join('')}</ul></div>` : ''}
        <div class="btn-row" style="justify-content:center">
          ${pass ? `<button class="btn btn-primary" id="trace-other">次の題材: ${esc(nx.title)} →</button><button class="btn btn-ghost" id="trace-retry">もう一度</button>`
            : '<button class="btn btn-primary" id="trace-retry">もう一度</button>'}
          ${ex.unit ? '<button class="btn btn-ghost" id="trace-lesson">教材で確認</button>' : ''}
          <button class="btn btn-ghost" id="trace-menu">一覧へ戻る</button>
        </div>
        ${NextUp.html()}
      </div></div>`;
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    $view().querySelector('[data-back]').addEventListener('click', renderMenu);
    on('trace-menu', renderMenu);
    on('trace-retry', () => start(ex.id));
    on('trace-other', () => { Nav.replace(); start(nx.id); });
    on('trace-lesson', () => Course.openLesson(ex.unit, ex.sec));
    window.scrollTo(0, 0);
  }

  // ---------- 図 ----------
  const node = (x, y, label, cls, sub) => `<g class="tf-node ${cls}"><circle cx="${x}" cy="${y}" r="17"/><text x="${x}" y="${y + 5}">${esc(String(label))}</text>${sub ? `<text class="tf-sub" x="${x}" y="${y + 33}">${esc(sub)}</text>` : ''}</g>`;
  const edge = ([x1, y1], [x2, y2]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  const key = (list) => `<p class="tf-key">${list.map(([cls, t]) => `<span class="${cls}">${esc(t)}</span>`).join('')}</p>`;
  const FIG = {
    // 言葉 P を、文章 T の下に、いま比べている位置にずらして置く
    match(v) {
      const cell = (c, cls) => `<b class="${cls || ''}">${esc(c)}</b>`;
      const blank = '<b class="is-blank"></b>';
      return `<div class="tf-match">
        <div class="is-no"><span></span>${v.T.map((_, i) => `<b class="is-blank">${i + 1}</b>`).join('')}</div>
        <div><span>T</span>${v.T.map((c) => cell(c)).join('')}</div>
        <div><span>P</span>${blank.repeat(v.i - 1)}${v.P.map((c, k) => cell(c, k + 1 < v.j ? 'is-ok' : k + 1 === v.j ? 'is-now' : '')).join('')}${blank.repeat(Math.max(0, v.T.length - v.P.length - v.i + 1))}</div>
      </div>${key([['is-now', 'これから比べる文字'], ['is-ok', '一致した文字']])}`;
    },
    // 連結リスト: 1番の箱から順にたどる。まだつながっていない新しい箱は下に出す
    chain(v) {
      const box = (i) => `<b class="${i === v.p ? 'is-now' : ''}">${v.V[i - 1]}<small>${i}番</small></b>`;
      const walk = (i) => { const out = []; for (let x = i; x && out.length < 5; x = v.N[x - 1]) out.push(x); return out; };
      const main = walk(1), free = !main.includes(v.new);
      const row = (list) => list.map(box).join('<i>→</i>');
      return `<div class="tf-chain">${row(main)}</div>${free ? `<div class="tf-chain is-free">${row(walk(v.new))}<span>${v.N[v.new - 1] ? '← まだ、どこからもつながっていない' : '新しい箱(まだつながっていない)'}</span></div>` : ''}`;
    },
    graph(v, e) {
      const at = { 1: [34, 62], 2: [112, 26], 3: [112, 98], 4: [190, 62], 5: [268, 62] };
      const lines = Object.entries(e.graph).flatMap(([a, l]) => l.filter((b) => b > a).map((b) => edge(at[a], at[b]))).join('');
      return `<svg viewBox="0 0 302 136" role="img" aria-label="頂点1は2と3に、2と3は4に、4は5につながっている">${lines}
        ${Object.keys(at).map((n) => { const d = v.D[n - 1]; return node(...at[n], n, Number(n) === v.v ? 'is-now' : v.Q.includes(Number(n)) ? 'is-wait' : d >= 0 ? 'is-ok' : '', d >= 0 ? `距離 ${d}` : ''); }).join('')}</svg>
        ${key([['is-now', '取り出した頂点'], ['is-wait', '行列で待っている'], ['is-ok', '訪れた']])}`;
    },
    tree(v, e) {
      const at = { 1: [170, 24], 2: [96, 72], 3: [244, 72], 4: [52, 122], 5: [140, 122] };
      const { L, R } = e.tree;
      const lines = [1, 2, 3, 4, 5].flatMap((n) => [L[n], R[n]].filter(Boolean).map((c) => edge(at[n], at[c]))).join('');
      return `<svg viewBox="0 0 302 146" role="img" aria-label="1の左の子が2、右の子が3。2の左の子が4、右の子が5">${lines}
        ${[1, 2, 3, 4, 5].map((n) => node(...at[n], n, n === v.v ? 'is-now' : v['待っている v'].includes(n) ? 'is-wait' : v.出力.includes(n) ? 'is-ok' : '')).join('')}</svg>
        ${key([['is-now', 'いまの v'], ['is-wait', '待っている'], ['is-ok', '出力した']])}`;
    },
  };

  // 教材の節に出す、その内容のトレースへの入口
  function linksFor(unitId, sec) {
    const list = LIST.filter((e) => e.unit === unitId && e.sec === sec);
    if (!list.length) return '';
    return `<p class="trace-links"><span>プログラムを1行ずつ追ってみる</span>${list.map((e) => `<button class="btn-mini" data-trace="${e.id}">${isDone(e.id) ? '✓ ' : ''}${esc(e.title)}</button>`).join('')}</p>`;
  }

  return { renderMenu, start, reopen, next, doneCount, linksFor, total: LIST.length, answer: () => (ex && !over ? answerAt(pos) : null) };
})();
