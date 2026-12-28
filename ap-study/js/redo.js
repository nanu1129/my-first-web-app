// 科目Bの解き直し: 午後演習と長文で、できなかった設問(×と△)だけを、日をあけてもう一度解く。
// 解き終えたときに残した印(Store.setMiss)から、どの問題を・いつ出すかを決める。
// 解き直してできた設問は印が消え、全部できたら一覧からなくなる
const Redo = (() => {
  const DAY = 86400000, WAIT = 3; // 解いた日から何日あけるか
  const MARK = '~redo';           // 解き直しの画面の番号 = 問題の番号 + この印(続きの控えと、URLに使う)
  const SHOW = 4;                 // 一覧に、はじめから出しておく数
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const day = (t) => new Date(t).setHours(0, 0, 0, 0);
  const md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}月${d.getDate()}日`; };

  const is = (key) => String(key).endsWith(MARK);
  const idOf = (key) => (is(key) ? key.slice(0, -MARK.length) : key);
  const keyOf = (id) => id + MARK;
  const caseOf = (id) => AP.cases.find((c) => c.id === id);
  const paperOf = (id) => AP.papers.find((p) => p.id === id);

  // その問題で、まだできていない設問の番号(午後演習は設問の番号、長文は解答欄の番号)。問題の順に並べる
  function keysOf(id) {
    const c = caseOf(id), p = paperOf(id), k = (Store.missOf(id) || {}).k || {};
    return (c ? c.questions.map((_, i) => String(i)) : p ? Paper.slots(p).map((x) => x.key) : []).filter((x) => x in k);
  }
  const minsOf = (id, n) => (caseOf(id) ? 3 : 6) + n * 2; // 本文を読み直す時間 + 1か所2分

  // 設問が残っている問題(早く出すものから)。now: もう出す日になった / mine: 本番で解く分野(問1 + 選んだ分野)
  function list() {
    const today = day(Date.now()), last = day(`${Plan.examBDate()}T00:00:00`) - 2 * DAY; // 科目Bの2日前までには、もう一度出す
    const mine = Plan.pmChosen().length ? Plan.pmTargets().map((f) => f.id) : null;
    return Store.missIds().map((id) => {
      const src = caseOf(id) || paperOf(id), n = keysOf(id).length;
      if (!n) return null;
      const from = day(Store.missOf(id).at), due = Math.max(from + DAY, Math.min(from + WAIT * DAY, last));
      return { id, key: keyOf(id), src, n, due, now: due <= today, mine: !mine || mine.includes(src.fieldId), mins: minsOf(id, n) };
    }).filter(Boolean).sort((a, b) => a.due - b.due || b.n - a.n);
  }
  // 今日の計画に出すもの
  const due = () => list().filter((x) => x.now && x.mine);

  // 採点した画面に出す、「次はいつ」の案内
  function note(id) {
    const x = list().find((y) => y.id === id);
    if (!x || Plan.compute().passed) return '';
    return x.mine ? `できなかった${x.n}問は、${md(x.due)}の「今日やること」に、もう一度出ます。`
      : `できなかった${x.n}問は、午後演習のページの「解き直し」に残してあります。`;
  }

  // ---------- 午後演習のページに置く一覧 ----------
  function panel() {
    const xs = list();
    if (!xs.length) return '';
    const today = day(Date.now()), half = new Set(Afternoon.partials().concat(Paper.partials()).map((x) => x.id));
    const state = (x) => (half.has(x.key) ? '途中' : x.now ? '今日' : `あと${Math.round((x.due - today) / DAY)}日`);
    const field = (x) => { const f = (AP.pmFields || []).find((y) => y.id === x.src.fieldId); return f ? `問${f.no} ${esc(f.name)}` : esc(x.src.field || ''); };
    const row = (x) => `
          <button class="pick-row" data-redo="${x.key}">
            <span class="pick-main"><b>${esc(x.src.title)}</b><small>${field(x)} ・ <span class="nb">${caseOf(x.id) ? '短い演習' : '長文'}の${x.n}問</span></small></span>
            <span class="pick-state">${state(x)}</span>
          </button>`;
    const rest = xs.slice(SHOW);
    return `
      <section class="pm-panel" id="pm-redo">
        <div class="pm-head"><h3>解き直し(できなかった設問だけ)</h3><span class="pm-count">残り ${xs.reduce((n, x) => n + x.n, 0)}問</span></div>
        <p class="pm-note">×と△だった設問だけを、${WAIT}日あけてもう一度解きます。日が来たら「今日やること」にも出ます。できた設問は、ここから消えます。</p>
        <div class="pick-list">${xs.slice(0, SHOW).map(row).join('')}</div>
        ${rest.length ? `<details class="case-others"><summary>ほかの${rest.length}題</summary><div class="pick-list">${rest.map(row).join('')}</div></details>` : ''}
      </section>`;
  }
  function start(key) {
    if (caseOf(idOf(key)) ? Afternoon.start(key) : Paper.start(key)) return;
    Afternoon.renderMenu({ focus: 'pm-redo' }); // ほかの端末で、先に終えていた
  }

  return { is, idOf, keyOf, keysOf, minsOf, list, due, note, panel, start };
})();
