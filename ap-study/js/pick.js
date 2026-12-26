// 条件を選んで解く: 科目Aの問題(教材の一問一答と、本番レベルの問題)を、分野・種類・これまでの結果・出やすさでしぼって解く。
// 選んだ条件は端末間で同期し、次に開いたときも残る
const Pick = (() => {
  const $view = () => document.getElementById('view-practice');
  const EMPTY = { parts: [], kind: '', past: '', freq: false, done: false, n: 20 };
  const KINDS = [['', 'すべて'], ['calc', '計算問題'], ['word', '計算以外']];
  const PAST = [['', 'すべて'], ['new', 'まだ解いていない'], ['wrong', '間違えたまま'], ['weak', '定着が浅い']];
  const SIZES = [10, 20, 40];
  const FREQ = 4; // 直近8回で、この数以上出た論点を「よく出る」とする
  const PRESETS = [
    ['まだの問題を進める', { past: 'new', done: true }],
    ['間違いをつぶす', { past: 'wrong' }],
    ['計算だけ集中', { kind: 'calc', done: true, n: 10 }],
    ['よく出る論点だけ', { freq: true }],
  ];
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // 計算問題: 選択肢の大半が数値か式で、解説に計算が出てくるもの(ポート番号や規格の番号を選ぶ問題は除く)
  const NUM = (c) => /\d/.test(c) && c.replace(/[\d.,\s%:×÷+−\-/()=^²³ⁿA-Za-z約]/g, '').length <= 4 && !/ISO|JIS|IEEE|正規形|^\d+(\.\d+){3}$/.test(c);
  // 選択肢の書き方からは見分けられない計算問題(IPアドレスの計算、ページ置換えの回数、工数と期間など)
  const CALC_MORE = new Set(('network-31 network-251 computer-141 computer-215 management-165 management-336 basics-138 basics-200 chk-basics-2-2 chk-computer-2-12 '
    + 'chk-computer-3-13 chk-computer-3-15 chk-network-2-9 chk-trend-net-9 chk-strategy-4-15 chk-trend-os-0').split(' '));
  const isCalc = (q) => CALC_MORE.has(q.qid) || q.choices.filter(NUM).length >= 3 && /\d/.test(q.q) && /[=×÷√]|\d ?[−+] ?\d|→/.test(q.exp || '');

  // 論点が直近8回に何問出たか。全問を一度に調べると重いので、画面を出したあとに少しずつ調べておく
  const seen = new Map();
  let warming = false;
  const seenOf = (q) => {
    if (!seen.has(q.qid)) { const r = Relate.find(q); seen.set(q.qid, r && r.sec ? Order.tagsOf(r.sec).length : 0); }
    return seen.get(q.qid);
  };
  const ready = () => seen.size >= AP.allQuestions.length;
  function warmUp(done) {
    if (ready()) { done(); return; }
    if (warming) return;
    warming = true;
    const step = () => {
      const until = performance.now() + 12;
      for (const q of AP.allQuestions) { if (!seen.has(q.qid)) seenOf(q); if (performance.now() > until) break; }
      if (ready()) { warming = false; done(); } else setTimeout(step, 0);
    };
    setTimeout(step, 0);
  }

  // 条件 ⇔ 短い文字列(途中でやめた問題を、同じ条件の続きとして見分けるために使う)
  const encode = (f) => [f.parts.join(','), f.kind, f.past, f.freq ? 'f' : '', f.done ? 'd' : '', f.n].join('|');
  function decode(s) {
    const [parts, kind, past, freq, done, n] = String(s || '').split('|');
    return clean({ parts: (parts || '').split(','), kind, past, freq: !!freq, done: !!done, n: Number(n) });
  }
  // 知らない値(古い記録など)は、既定に戻す
  function clean(f) {
    const has = (list, v) => (list.some(([id]) => id === v) ? v : '');
    const o = f || {};
    return {
      parts: (Array.isArray(o.parts) ? o.parts : []).filter((id) => Field.name(id)), kind: has(KINDS, o.kind), past: has(PAST, o.past),
      freq: !!o.freq, done: !!o.done, n: SIZES.includes(o.n) ? o.n : EMPTY.n,
    };
  }
  function describe(f) {
    const out = [f.parts.map(Field.name).join('・'), f.kind && KINDS.find(([id]) => id === f.kind)[1], f.past && PAST.find(([id]) => id === f.past)[1],
      f.freq && 'よく出る論点', f.done && '学習したところ'].filter(Boolean);
    return out.join(' / ') || 'すべての問題';
  }

  function matches(f) {
    const wrong = new Set(Store.wrongIds());
    const done = f.done ? new Set(AP.parts.flatMap((p) => Coach.studiedQuestions(p.id)).map((q) => q.qid)) : null;
    const fresh = (q) => !Store.lastSeen(q.qid) && !Store.srsState(q.qid);
    const past = {
      new: fresh,
      wrong: (q) => wrong.has(q.qid),
      weak: (q) => { const s = Store.srsState(q.qid); return !!s && s.reps <= 1; },
    }[f.past];
    const inPart = (q) => f.parts.includes(q.partId) || (f.parts.includes('trend') && q.qid.startsWith('chk-') && Order.isTrend(Coach.unitOfQid(q.qid)));
    return AP.allQuestions.filter((q) => (!f.parts.length || inPart(q)) && (!f.kind || isCalc(q) === (f.kind === 'calc'))
      && (!past || past(q)) && (!done || done.has(q.qid)) && (!f.freq || seenOf(q) >= FREQ));
  }

  Quiz.register('pick', (arg, questions) => {
    const f = decode(arg);
    // 長く解いていない問題から選び、順番は混ぜる
    const choose = () => Quiz.shuffle(Quiz.shuffle(matches(f)).sort((a, b) => Store.lastSeen(a.qid) - Store.lastSeen(b.qid)).slice(0, f.n));
    return {
      title: `条件を選んで解く: ${describe(f)}`,
      questions: questions || choose(),
      resume: { kind: 'pick', arg },
      mode: 'practice',
      passRate: 0.6,
      backLabel: '条件を選ぶ画面へ',
      onBack: open,
      resultNote: (r) => (r.pass ? 'この調子です。間違えた問題は、忘れかけた頃に「今日の復習」にも出てきます。' : '間違えた問題の解説を読んでから、教材の該当する節に戻ると定着しやすくなります。'),
      nextActions: () => (matches(f).length ? [{ label: '同じ条件で、続けて解く', fn: () => Quiz.open('pick', arg) }] : []),
      onFinish: (r) => Store.addHistory({ kind: '条件ドリル', label: `${describe(f)} ${r.total}問`, score: r.score, total: r.total, pass: r.pass }),
    };
  });

  // ---------- 画面 ----------
  const current = () => clean(Store.pref('pick', null));
  function open() { App.navigate('practice'); render(); }
  function render() {
    Nav.at('practice/pick', '条件を選んで解く');
    $view().innerHTML = `
      <div class="crumb"><button data-back>実践トレーニング</button> › <span>条件を選んで解く</span></div>
      <h2 class="view-title">条件を選んで解く</h2>
      <p class="view-lead">科目Aの${AP.allQuestions.length.toLocaleString()}問から、条件に合う問題だけを出します。選んだ条件は、次に開いたときも残ります。</p>
      <div class="pk" id="pick"></div>`;
    $view().querySelector('[data-back]').addEventListener('click', () => App.navigate('practice'));
    paint();
    warmUp(() => { if (document.getElementById('pick')) paint(); });
  }
  function paint() {
    const f = current();
    const wait = f.freq && !ready();
    const found = wait ? [] : matches(f);
    const n = Math.min(f.n, found.length);
    const by = [...AP.parts].map((p) => [p, found.filter((q) => q.partId === p.id).length]).filter((x) => x[1]);
    const chip = (key, v, on, html) => `<button type="button" class="chip ${on ? 'is-active' : ''}" data-k="${key}" data-v="${esc(v)}" aria-pressed="${on}">${html}</button>`;
    const row = (title, note, html) => `<div class="pk-row"><p class="pk-h">${title}${note ? `<small>${note}</small>` : ''}</p><div class="pk-chips" role="group" aria-label="${title}">${html}</div></div>`;
    const box = document.getElementById('pick');
    const held = document.activeElement && box.contains(document.activeElement) ? [document.activeElement.dataset.k, document.activeElement.dataset.v] : null;
    box.innerHTML = `
      <div class="panel pk-panel">
        ${row('おすすめ', '', PRESETS.map(([name, p], i) => chip('preset', i, encode(f) === encode(Object.assign({}, EMPTY, p)), name)).join(''))}
        ${row('分野', 'いくつでも選べます', chip('part', '', !f.parts.length, 'すべて') + [...AP.parts.map((p) => p.id), ...(Order.trendUnits().length ? ['trend'] : [])].map((id) => chip('part', id, f.parts.includes(id), Field.label(id))).join(''))}
        ${row('種類', '', KINDS.map(([v, name]) => chip('kind', v, f.kind === v, name)).join(''))}
        ${row('これまでの結果', '', PAST.map(([v, name]) => chip('past', v, f.past === v, name)).join(''))}
        ${row('しぼり込み', '', chip('freq', '1', f.freq, `よく出る論点だけ<small>直近8回で${FREQ}問以上</small>`) + chip('done', '1', f.done, '学習したところだけ'))}
        ${row('1回の問題数', '', SIZES.map((v) => chip('n', v, f.n === v, `${v}問`)).join(''))}
      </div>
      <div class="pk-go">
        <p role="status">${wait ? '問題を調べています…' : found.length ? `<span class="nb">当てはまる問題</span> <b class="nb">${found.length.toLocaleString()}問</b>` : '当てはまる問題がありません。条件を1つ外してみましょう。'}</p>
        ${by.length > 1 ? `<ul class="pk-by">${by.map(([p, c]) => `<li><span>${Field.label(p.id)}</span><b>${c}</b></li>`).join('')}</ul>` : ''}
        <button class="btn btn-primary" id="pick-start" ${n ? '' : 'disabled'}>${n ? `${n}問を解く →` : '解く'}</button>
      </div>`;
    box.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => { change(b.dataset.k, b.dataset.v); paint(); }));
    document.getElementById('pick-start').addEventListener('click', () => Quiz.open('pick', encode(f)));
    if (held) { const again = box.querySelector(`[data-k="${held[0]}"][data-v="${held[1]}"]`); if (again) again.focus({ preventScroll: true }); }
  }
  function change(key, v) {
    let f = current();
    if (key === 'preset') f = Object.assign({}, EMPTY, PRESETS[v][1]);
    else if (key === 'part') f.parts = !v ? [] : f.parts.includes(v) ? f.parts.filter((x) => x !== v) : f.parts.concat(v);
    else if (key === 'n') f.n = Number(v);
    else if (key === 'freq' || key === 'done') f[key] = !f[key];
    else f[key] = v;
    Store.setPref('pick', f);
  }
  // 実践タブのカードに出す一言
  const summary = () => { const p = Store.pref('pick', null); return p ? `前回の条件: ${describe(clean(p))} →` : '条件を選ぶ →'; };

  return { open, render, summary, isCalc, matches, clean, describe, CALC_MORE };
})();
