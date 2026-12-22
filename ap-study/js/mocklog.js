// 模擬試験の記録: 受けた模試の問題・答え・時間・見直しの印を1回ごとに残し、
// 点数の推移・分野別の正答率・あとからの見直しに使う(模試タブに表示する)
const MockLog = (() => {
  const PASS = 60; // 合格ライン(%)
  const TREND_MAX = 12; // グラフに出す回数
  const PART_MOCKS = 5; // 分野別の正答率に使う回数(新しい方から)
  const PART_MIN = 5; // 弱点を言うのに必要な問題数。これより少ない分野は、たまたま外しただけかもしれない
  const LIST_OPEN = 4; // 一覧で最初から見せる件数

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const day = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const minutes = (sec) => `${Math.max(1, Math.round(sec / 60))}分`;
  const sum = (list) => list.reduce((a, b) => a + b, 0);

  // ---------- 保存 ----------
  // r: 採点の結果。d: { questions, answers, times(ミリ秒), flags }。
  // 選んだ選択肢は、教材のデータでの番号(シャッフル前)で残す。並び(o)も残すので、受けたときと同じ記号で見直せる
  function save(r, d, plan) {
    const rec = {
      at: Date.now(), n: r.total, s: r.score, m: plan.minutes,
      q: d.questions.map((q) => q.qid),
      o: d.questions.map((q) => (q._order || []).join('')),
      p: d.questions.map((q, i) => { const a = d.answers[i]; return !a ? '-' : q._order ? q._order[a.picked] : a.picked; }).join(''),
      t: d.times.map((ms) => Math.round(ms / 1000)),
      f: d.flags.slice().sort((a, b) => a - b),
    };
    if (r.timeUp) rec.over = 1;
    Store.addMock(rec);
    return rec.at;
  }

  // ---------- 読み出し ----------
  // 記録から、受けたときの問題と答えを組み立てる。教材からなくなった問題は除く
  function detail(r) {
    if (!r.q) return null;
    const byId = new Map(AP.allQuestions.map((q) => [q.qid, q]));
    const keep = r.q.map((id, i) => i).filter((i) => byId.has(r.q[i]));
    const questions = keep.map((i) => {
      const base = byId.get(r.q[i]);
      const o = [...(r.o[i] || '')].map(Number);
      const same = o.length === base.choices.length && base.choices.every((_, k) => o.includes(k));
      return same ? Object.assign({}, base, { choices: o.map((k) => base.choices[k]), answer: o.indexOf(base.answer), _order: o }) : base;
    });
    const answers = keep.map((i, j) => {
      if (!/\d/.test(r.p[i] || '')) return undefined;
      const picked = questions[j]._order ? questions[j]._order.indexOf(Number(r.p[i])) : Number(r.p[i]);
      return { picked, correct: picked === questions[j].answer };
    });
    return { questions, answers, times: keep.map((i) => (r.t[i] || 0) * 1000), flags: (r.f || []).map((i) => keep.indexOf(i)).filter((i) => i >= 0) };
  }
  // 点数(%)。1問ごとの記録があるものは、いまの正解で採点し直す(見直しの画面と、いつも同じ点になるように)
  function entries() {
    return Store.mocks().map((r) => {
      const d = detail(r);
      const n = d ? d.questions.length : r.n;
      const s = d ? d.answers.filter((a) => a && a.correct).length : r.s;
      return { r, d, n, s, pct: n ? Math.round((s / n) * 100) : 0 };
    });
  }

  // 記録した模試の結果を開く(1問ごとの記録があるものだけ)
  function open(at) {
    const r = Store.mock(at);
    const d = r && detail(r);
    if (!d || !d.questions.length) return false;
    const total = d.questions.length;
    const score = d.answers.filter((a) => a && a.correct).length;
    const plan = { count: total, minutes: r.m };
    const result = {
      score, total, answered: d.answers.filter(Boolean).length,
      percent: Math.round((score / total) * 100), pass: score / total >= PASS / 100, timeUp: !!r.over,
    };
    Nav.at(`exam/${at}`, '模試の結果');
    Quiz.showRecord(Object.assign(Exam.config(plan, d.questions), {
      record: true,
      resultNote: () => `${Exam.fmtWhen(at)} に受けた模試(${total}問 / ${r.m}分)の記録です。`,
      onRemove: () => {
        if (!confirm('この回の記録(点数・答え・見直しの印)を消します。元に戻せません。よろしいですか?\n間違えた問題は、復習リストに残ります。')) return;
        Store.removeMock(at);
        Nav.replace();
        App.navigate('exam');
      },
    }), at, Object.assign(d, { result }));
    return true;
  }

  // ---------- 点数の推移 ----------
  // list: 古い順。横は受けた順に等間隔、縦は0〜100%
  function trend(list) {
    const n = list.length;
    const x = (i) => ((i + 0.5) / n) * 100;
    const step = Math.ceil(n / 4); // 日付は、重ならないように最大4つまで(最新の回には必ず付ける)
    const last = list[n - 1];
    return `
      <div class="mt" role="group" aria-label="点数の推移(古い順)">
        <div class="mt-plot" id="mt-plot">
          ${[0, 20, 40, 80, 100].map((v) => `<span class="mt-grid" style="bottom:${v}%"><i>${v}</i></span>`).join('')}
          <span class="mt-grid is-pass" style="bottom:${PASS}%"><i>合格<br>${PASS}%</i></span>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${list.map((m, i) => `${x(i).toFixed(2)},${100 - m.pct}`).join(' ')}" vector-effect="non-scaling-stroke"/></svg>
          ${list.map((m, i) => `
            <span class="mt-col" tabindex="0" role="img" style="left:${(i / n) * 100}%;width:${100 / n}%" aria-label="${Exam.fmtWhen(m.r.at)} ${m.pct}%(${m.n}問中${m.s}問正解)">
              <span class="mt-in">
                <i class="mt-dot" style="bottom:${m.pct}%"></i>
                <span class="mt-tip ${x(i) < 33 ? 'to-right' : x(i) > 67 ? 'to-left' : ''}" style="${m.pct > 55 ? `top:calc(${100 - m.pct}% + 14px)` : `bottom:calc(${m.pct}% + 14px)`}"><b>${m.pct}%</b> ${m.s} / ${m.n}問<br>${Exam.fmtWhen(m.r.at)}</span>
              </span>
            </span>`).join('')}
          <b class="mt-last" style="bottom:${last.pct}%;left:calc(${x(n - 1)}% + 10px)">${last.pct}%</b>
        </div>
        <div class="mt-days" aria-hidden="true">${list.map((m, i) => `<span>${(n - 1 - i) % step ? '' : day(m.r.at)}</span>`).join('')}</div>
      </div>`;
  }

  const pctOf = (e) => sum(e.map((m) => m.s)) / sum(e.map((m) => m.n)) * 100;
  function comment(recent) {
    const avg = Math.round(pctOf(recent));
    if (avg < PASS) return `合格ラインまで、あと${PASS - avg}%です。正答率の低い分野から取り戻しましょう。`;
    if (avg < 70) return '合格ラインの前後です。問題の当たり外れで落ちないように、70%を超えるまで続けましょう。';
    if (!recent.some((m) => m.n >= 80)) return '合格ラインに余裕があります。本番と同じ80問・150分でも、最後まで集中が続くかを確かめましょう。';
    return '合格ラインに余裕があります。この調子で、間違えた問題の見直しを続けましょう。';
  }

  // ---------- 分野別の正答率 ----------
  function partStats(list) {
    const by = {};
    list.forEach(({ d }) => d.questions.forEach((q, i) => {
      const b = by[q.partId] || (by[q.partId] = { correct: 0, total: 0 });
      b.total += 1;
      if (d.answers[i] && d.answers[i].correct) b.correct += 1;
    }));
    return by;
  }
  function weakest(by) {
    return AP.parts.map((part) => ({ part, a: by[part.id] }))
      .filter((x) => x.a && x.a.total >= PART_MIN)
      .map((x) => Object.assign(x, { rate: x.a.correct / x.a.total }))
      .sort((x, y) => x.rate - y.rate)
      .filter((x) => x.rate < 0.8)[0] || null;
  }

  // ---------- 表示 ----------
  function row({ r, d, n, s, pct }) {
    const need = Math.ceil(n * PASS / 100) - s;
    const state = need <= 0 ? '合格ライン以上' : `合格まであと${need}問`;
    const sub = d
      ? `${Exam.fmtWhen(r.at)} ・ ${r.over ? '時間切れ' : `${minutes(sum(r.t))} / ${r.m}分`}`
      : `${Exam.fmtWhen(r.at)} ・ 1問ごとの記録はありません`;
    const body = `<span class="pick-main"><b>${pct}%(${s} / ${n}問)</b><small>${sub}</small></span><span class="pick-state">${state}</span>`;
    const cls = `pick-row ${need <= 0 ? 'is-done' : ''}`;
    return d
      ? `<button class="${cls}" data-mock="${r.at}">${body}</button>`
      : `<div class="${cls} is-plain">${body}</div>`;
  }

  function html() {
    const all = entries();
    if (!all.length) return '';
    const recent = all.slice(0, 3);
    const best = Math.max(...all.map((m) => m.pct));
    const detailed = all.filter((m) => m.d).slice(0, PART_MOCKS);
    const by = partStats(detailed);
    const weak = weakest(by);
    const shown = all.slice(0, TREND_MAX).reverse();
    return `
      <section class="mock-log" id="mock-log">
        <h3>これまでの模試</h3>
        <p class="pick-total"><span>${recent.length > 1 ? `直近${recent.length}回` : '最新'}の正答率 <b>${Math.round(pctOf(recent))}%</b></span><small>自己ベスト ${best}% ・ 受けた回数 ${all.length}回</small></p>
        <p class="ml-comment">${comment(recent)}</p>
        <div class="ml-grid">
          <div class="ml-box">
            <h4>点数の推移</h4>
            ${shown.length > 1 ? trend(shown) : '<p class="chart-empty">2回受けると、点数の推移がグラフで出ます。</p>'}
            ${shown.length > 1 && shown.some((m) => m.n <= 20) ? '<p class="ml-note">20問の模試は、1問で5%動きます。1回ごとの上下よりも、何回かの流れで見ましょう。</p>' : ''}
          </div>
          <div class="ml-box">
            <h4>分野別の正答率${detailed.length ? `<small>直近${detailed.length}回の合計</small>` : ''}</h4>
            ${detailed.length ? Stats.accuracyBars(by, '出題なし') : '<p class="chart-empty">次に模試を受けると、分野ごとの正答率が出ます。</p>'}
            ${weak ? `
              <div class="weak-callout">
                <span><span class="pill pill-ng">弱点</span> 模試では <b>${esc(weak.part.name)}</b> がいちばん低めです(${Math.round(weak.rate * 100)}%)。</span>
                <button class="btn btn-primary" id="ml-weak" data-part="${weak.part.id}">${Coach.studiedQuestions(weak.part.id).length ? '弱点ドリル(10問)' : '教材から復習する'}</button>
              </div>` : ''}
          </div>
        </div>
        <h4 class="ml-list-title">1回ごとの記録<small>選ぶと、間違えた問題や印を付けた問題を見直せます</small></h4>
        <div class="pick-list">${all.slice(0, LIST_OPEN).map(row).join('')}</div>
        ${all.length > LIST_OPEN ? `<details class="ml-more"><summary>前の記録も見る(${all.length - LIST_OPEN}回)</summary><div class="pick-list">${all.slice(LIST_OPEN).map(row).join('')}</div></details>` : ''}
      </section>`;
  }

  function mount() {
    const root = document.getElementById('mock-log');
    if (!root) return;
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mock]');
      if (b) open(Number(b.dataset.mock));
    });
    const weak = document.getElementById('ml-weak');
    if (weak) weak.addEventListener('click', () => Coach.drillOrStudy(weak.dataset.part, () => App.navigate('exam')));
    // 点数の吹き出し: 指でもマウスでもキーボードでも、列のどこかに触れれば出る
    const plot = document.getElementById('mt-plot');
    if (!plot) return;
    const show = (col) => plot.querySelectorAll('.mt-col').forEach((c) => c.classList.toggle('is-on', c === col));
    plot.addEventListener('pointerover', (e) => show(e.target.closest('.mt-col')));
    plot.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') show(null); });
    plot.addEventListener('focusin', (e) => show(e.target.closest('.mt-col')));
    plot.addEventListener('focusout', () => show(null));
  }

  return { save, open, html, mount };
})();
