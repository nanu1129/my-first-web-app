// よく出る順: 教材の節を、直近8回の過去問に出た数の多い順に並べ、4つの段に分けて見直す(暗記タブの「要点まとめ」の中)。
// 見直した節には印が付き、次は、まだ見直していない節から始められる(印は端末間でも同期する)
const Rank = (() => {
  const STAGES = [{ name: '5問以上', min: 5 }, { name: '3〜4問', min: 3 }, { name: '2問', min: 2 }, { name: '1問', min: 1 }];
  const PER_DAY = 8;   // 今日のメニューで案内する、1日の節の数
  let stage = null;    // 開いている段。null なら、見直していない節が残っている最初の段
  function esc(s) {
    const div = document.createElement('div');
    div.textContent = s == null ? '' : s;
    return div.innerHTML.replace(/"/g, '&quot;');
  }

  // 節の記号。見出しから作るので、節が増えたり並びが変わったりしても、印がずれない
  const keyOf = (x) => `${x.unit.id}:${Notes.pointId(x.sec.h)}`;
  const isDone = (x) => !!Store.secReviewed(keyOf(x));
  const leftOf = (s) => s.items.filter((x) => !isDone(x)).length;

  // 段ごとの節(出た数の多い順。同じ数なら学習の順)。upTo: その段までで、8回分の問題の何%になるか
  let list = null;
  function stages() {
    if (!list) {
      const all = Order.seenSections().slice().sort((a, b) => b.tags.length - a.tags.length);
      let sum = 0;
      list = STAGES.map((s, i) => {
        const items = all.filter((x) => x.tags.length >= s.min && (!i || x.tags.length < STAGES[i - 1].min));
        sum += items.reduce((n, x) => n + x.tags.length, 0);
        return { name: s.name, items, upTo: Math.round((sum / (80 * Order.EXAMS)) * 100) };
      });
    }
    return list;
  }
  // 計画用: 見直した節の数と、次に見直す節
  function status() {
    const all = stages().flatMap((s) => s.items);
    const done = all.filter(isDone).length;
    return { total: all.length, done, left: all.length - done, next: all.find((x) => !isDone(x)) || null };
  }

  function card(x, o) {
    const points = Notes.sectionPoints(x.unit, x.sec, o.quiz, o.keep);
    if (!points) return '';
    const at = Store.secReviewed(keyOf(x)), d = new Date(at);
    const miss = x.tags.filter((t) => o.wrong.has(t)).length;
    const part = x.trend ? '新しいテーマ' : AP.parts.find((p) => p.id === x.partId).name;
    const note = o.why ? o.why.get(x) : miss ? `過去問で ${miss}問 間違えた論点` : '';
    return `
      <div class="pt-unit rk-card ${at ? 'is-done' : ''}" data-key="${keyOf(x)}">
        <div class="pt-unit-head">
          <span class="pt-unit-title">${x.tags.length ? `<b class="rk-n">${x.tags.length}問</b>` : ''}<span>${esc(x.sec.h)}<small>${esc(part)} › ${esc(x.unit.title)}</small></span></span>
          <button class="btn-mini pt-open" data-unit="${x.unit.id}" data-sec="${x.i}">教材 →</button>
        </div>
        ${points}
        <div class="rk-foot">
          ${note ? `<span class="rk-miss">${note}</span>` : ''}
          ${at ? `<span class="rk-at">${d.getMonth() + 1}/${d.getDate()} に見直し</span>` : ''}
          <button class="rk-check" type="button" aria-pressed="${!!at}">見直した</button>
        </div>
      </div>`;
  }

  // quiz: 隠して思い出す / keep: 絞り込みに合う要点だけを出す / searching: 絞り込み中(すべての段から探す)
  function html(o) {
    const all = stages();
    if (stage === null) stage = Math.max(0, all.findIndex(leftOf));
    const opt = Object.assign({ wrong: PastNote.wrongTags() }, o);
    const cards = (items) => items.map((x) => card(x, opt)).join('');
    const tabs = `<div class="rk-stages" role="group" aria-label="直近8回に出た数">${all.map((s, i) => `
      <button class="rk-stage ${i === stage && !o.searching ? 'is-active' : ''}" data-stage="${i}" aria-pressed="${i === stage && !o.searching}"><b>${s.name}</b><small>${s.items.length - leftOf(s)}/${s.items.length}節</small></button>`).join('')}</div>`;
    if (o.searching) {
      const found = all.map((s) => [s, cards(s.items)]).filter(([, h]) => h);
      return `${tabs}${found.map(([s, h]) => `<h3 class="fg-title">${s.name}</h3><div class="rk-grid">${h}</div>`).join('')
        || '<p class="chart-empty">見つかりませんでした。別の言葉で絞り込んでみよう。</p>'}`;
    }
    const s = all[stage], next = all[stage + 1], old = s.items.filter(isDone);
    return `${tabs}
      <p class="rk-note">直近8回で<b>${s.name}</b>出た論点は${s.items.length}節。この段まで見直すと、8回分の問題の<b>${s.upTo}%</b>に当たる論点を確かめられます。</p>
      <div class="rk-bar" role="img" aria-label="この段の進み具合"><span></span></div>
      <div class="rk-grid">${cards(s.items.filter((x) => !isDone(x)))}</div>
      <div class="rk-end">
        <p>この段は、すべて見直しました。</p>
        <div class="btn-row">
          ${next ? `<button class="btn btn-primary" data-stage="${stage + 1}">次の段(${next.name})へ →</button>` : ''}
          <button class="btn btn-ghost" id="rk-again">印を外して、もう一度見直す</button>
        </div>
      </div>
      ${old.length ? `<details class="rk-old"><summary>見直した節(${old.length})</summary><div class="rk-grid">${cards(old)}</div></details>` : ''}`;
  }

  // つまずいた順: 間違えた論点の要点を、本番で点につながりやすい順に並べる(js/stumble.js)。多すぎると見直しきれないので、上から WEAK_MAX 節
  const WEAK_MAX = 30;
  function weakHtml(o) {
    const list = Stumble.list().slice(0, WEAK_MAX);
    const opt = Object.assign({ wrong: new Set(), why: new Map(list.map((r) => [r.x, Stumble.missText(r)])) }, o);
    const cards = list.map((r) => card(r.x, opt)).join('');
    if (cards) return `<div class="rk-grid is-weak">${cards}</div>`;
    return list.length ? '' : '<p class="chart-empty">つまずいた論点は、まだありません。一問一答や模試で間違えた問題があると、その論点がここに並びます。</p>';
  }

  // 進み具合の数字と帯、段を終えたときの案内だけを描き直す(読んでいる場所が動かないように、並びは変えない)
  function paint(root) {
    const all = stages(), s = all[stage], left = leftOf(s);
    root.querySelectorAll('.rk-stage').forEach((b) => {
      const t = all[Number(b.dataset.stage)];
      b.querySelector('small').textContent = `${t.items.length - leftOf(t)}/${t.items.length}節`;
    });
    const bar = root.querySelector('.rk-bar span'), end = root.querySelector('.rk-end');
    if (bar) bar.style.width = `${Math.round(((s.items.length - left) / s.items.length) * 100)}%`;
    if (end) end.hidden = left > 0;
  }

  function bind(root, rerender) {
    if (!root.querySelector('.rk-stages, .is-weak')) return;
    if (root.querySelector('.rk-stages')) paint(root);
    const go = (i) => { stage = i; rerender(); const top = document.querySelector('.rk-stages'); if (top && top.getBoundingClientRect().top < 0) window.scrollTo(0, top.getBoundingClientRect().top + window.scrollY - 76); };
    root.querySelectorAll('[data-stage]').forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.stage))));
    root.querySelectorAll('.rk-check').forEach((b) => b.addEventListener('click', () => {
      const el = b.closest('.rk-card'), on = b.getAttribute('aria-pressed') !== 'true';
      const added = Store.setSecReviewed(el.dataset.key, on);
      if (added) Store.logAct('points', added);
      b.setAttribute('aria-pressed', String(on));
      el.classList.toggle('is-done', on);
      if (root.querySelector('.rk-stages')) paint(root);
      // 今日の分を見直し終えたら、その場に「次の課題」を出す
      if (added && Store.actsToday().points >= PER_DAY && !root.querySelector('.menu-next')) el.insertAdjacentHTML('afterend', NextUp.html());
    }));
    const again = root.querySelector('#rk-again');
    if (again) again.addEventListener('click', () => { Store.setSecReviewed(stages()[stage].items.map(keyOf), false); go(stage); });
  }

  // 開き直すときは、見直していない節が残っている最初の段から
  const reset = () => { stage = null; };

  return { PER_DAY, stages, status, html, weakHtml, bind, reset };
})();
