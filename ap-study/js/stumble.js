// つまずき: 間違えた問題の記録から、「教材のどの節を読み直せばよいか」を決める(1ユニットは読むのに10〜40分、1つの節なら数分)。
// ・ユニットの中: 確認テストで残った問題と、その節だけを読む(js/course.js)
// ・教材全体: 「読み直すとよい論点」の一覧(成績の「復習」・模試の結果・要点まとめ・本番ガイド)
const Stumble = (() => {
  const QUIZ_MAX = 10;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const allUnits = () => AP.lessons.flatMap((l) => l.units);
  const sectionOf = (key) => { const [id, i] = key.split('/'); return Order.sections().find((x) => x.unit.id === id && x.i === Number(i)); };
  const keyOf = (x) => `${x.unit.id}/${x.i}`;

  // まだ解けていない問題: 最後に間違えたままの問題と、正解したが「自信がなかった」問題
  function isLeft(qid) {
    const s = Store.srsState(qid);
    return Store.isWrong(qid) || !!(s && !s.reps);
  }

  // 節を読む時間の目安(分): ユニットの読了目安を、節ごとの文章・表・例題・図の量で分ける
  const share = new Map();
  function mins(list) {
    const size = (sec) => JSON.stringify(sec, (k, v) => (k === 'seen' ? undefined : v)).length + 200 * ([].concat(sec.art || []).length + (sec.widget ? 1 : 0));
    const of = ({ unit, i }) => {
      if (!share.has(unit)) {
        const s = unit.sections.map(size), sum = s.reduce((a, b) => a + b, 0);
        share.set(unit, s.map((n) => (n / sum) * unit.minutes));
      }
      return share.get(unit)[i];
    };
    return Math.max(1, Math.round(list.reduce((n, x) => n + of(x), 0)));
  }

  // ---------- 1つのユニット ----------
  // left: 確認テストの、まだ解けていない問題 / secs: その問題の節(番号) / mins: その節を読む時間
  // rest: 全問を1度は解いていて、あと left だけが残っている(その節だけを読んで解き直せばよい)
  function unit(u) {
    const left = u.checks.filter((c) => isLeft(c.qid));
    const secs = [...new Set(left.map((c) => (Order.sectionOfQ(c.qid) || { i: 0 }).i))].sort((a, b) => a - b);
    const rest = left.length > 0 && u.checks.every((c) => Store.lastSeen(c.qid));
    return { left, secs, rest, mins: secs.length ? mins(secs.map((i) => ({ unit: u, i }))) : 0 };
  }

  // 確認テストの全問を、最後には正解できているユニットは完了にする。
  // 解き直しや、今日の復習で正解した分も数える(1回で80%に届かなくても、はじめから全問を解き直さなくてよいように)。
  // 完了した時刻は、最後の1問を正解したとき。list: 確かめるユニット(省けば全部)。戻り値: 今回、完了にしたユニット
  function settle(list) {
    return (list || allUnits()).filter((u) => !Store.isUnitCleared(u.id) && u.checks.every((c) => Store.lastSeen(c.qid) && !isLeft(c.qid)))
      .map((u) => {
        Store.setUnitResult(u.id, u.checks.length, u.checks.length, true, Math.max(...u.checks.map((c) => Store.lastSeen(c.qid))));
        return u;
      });
  }
  // クイズを終えたとき(quiz.js): その問題のユニットだけを確かめる
  const settleBy = (questions) => settle(allUnits().filter((u) => questions.some((q) => q.unitId === u.id)));

  // ---------- 教材全体 ----------
  // 節ごとに、つまずいた問題を数える。now: 間違えたまま / past: 過去問ノートで間違いの印のある問題 / old: 前に間違えて、解き直してまだ日の浅い問題。
  // 並びは「いま本番を受けたら、その論点で落としそうな問題の数」の多い順(出た数 × 間違える割合)
  function list() {
    const map = new Map();
    const at = (x) => { if (!map.has(x)) map.set(x, { x, seen: 0, now: 0, past: 0, old: 0, fade: 0 }); return map.get(x); };
    AP.allQuestions.forEach((q) => {
      const x = Store.lastSeen(q.qid) && Order.sectionOfQ(q.qid);
      if (!x) return;
      const r = at(x), s = Store.srsState(q.qid);
      r.seen += 1;
      if (isLeft(q.qid)) r.now += 1;
      else if (Store.wasWrong(q.qid) && (!s || s.reps < 3)) { r.old += 1; r.fade += s ? 0.5 ** s.reps : 0.25; }
    });
    PastNote.wrongTags().forEach((t) => { const x = Order.sectionAt(t); if (x) { const r = at(x); r.past += 1; r.seen += 1; } });
    const risk = (r) => (r.x.tags.length + 0.5) * (r.now + r.past + r.fade + 0.3) / (r.seen + 1);
    return [...map.values()].filter((r) => r.now + r.past + r.old > 0).map((r) => Object.assign(r, { risk: risk(r) })).sort((a, b) => b.risk - a.risk);
  }
  // 1回分の問題(模試など)から、間違えた論点を同じ形でまとめる。出た数 × 間違えた数の多い順
  function from(wrong) {
    const map = new Map();
    wrong.forEach((q) => { const x = q.qid && Order.sectionOfQ(q.qid); if (x) map.set(x, (map.get(x) || 0) + 1); });
    return [...map].map(([x, n]) => ({ x, miss: n })).sort((a, b) => (b.x.tags.length + 0.5) * b.miss - (a.x.tags.length + 0.5) * a.miss);
  }

  const join = (list, by) => list.filter(Boolean).map((t) => `<span class="nb">${t}</span>`).join(by);
  // どうつまずいたか(要点まとめの「つまずいた順」にも出す)
  const missText = (r) => (r.miss ? `間違い ${r.miss}問` : join([r.now ? `まだ解けていない ${r.now}問` : '', r.past ? `過去問で間違い ${r.past}問` : ''], ' ・ ')
    || `前に間違えた ${r.old}問`);

  // 一覧の行。top: はじめに見せる数(残りは折りたたむ) / quiz: 「解く」も付ける
  function rows(items, { top = 6, quiz = true } = {}) {
    const row = (r) => `
      <div class="wu-row">
        <span class="wu-name">${esc(r.x.sec.h)}<small>${Field.tag(r.x.trend ? 'trend' : r.x.partId)}${join([missText(r), r.x.tags.length ? `直近8回で ${r.x.tags.length}問` : ''], ' ')}</small></span>
        <button class="btn-mini ghost" data-st-read="${keyOf(r.x)}">読む<small>約${mins([r.x])}分</small></button>
        ${quiz ? `<button class="btn-mini" data-st-quiz="${keyOf(r.x)}">解く</button>` : ''}
      </div>`;
    const more = items.slice(top);
    return `<div class="weak-units">${items.slice(0, top).map(row).join('')}${more.length
      ? `<details class="wu-more"><summary>ほかの論点も見る(${more.length})</summary>${more.map(row).join('')}</details>` : ''}</div>`;
  }

  // その論点の問題だけを解く: まだ解けていない問題 → まだ解いていない問題 → 定着の浅い問題 の順に選ぶ
  Quiz.register('sec', (key, questions) => {
    const x = sectionOf(key);
    if (!x) return null;
    const rank = (q) => { const s = Store.srsState(q.qid); return isLeft(q.qid) ? 0 : s ? 2 + s.reps : 1; };
    const pick = () => Quiz.shuffle(AP.allQuestions.filter((q) => Order.sectionOfQ(q.qid) === x)).sort((a, b) => rank(a) - rank(b)).slice(0, QUIZ_MAX);
    return {
      title: `論点: ${x.sec.h}`,
      questions: questions || pick(),
      resume: { kind: 'sec', arg: key },
      mode: 'practice',
      passRate: AP.PASS_RATE,
      backLabel: '成績へ戻る',
      onBack: () => App.navigate('stats', 'review'),
      resultNote: (r) => (r.pass ? 'この論点は、つかめてきました。日をあけてもう一度正解すると、忘れにくくなります。' : '教材のこの節を読んでから、もう一度解いてみましょう。'),
      nextActions: (r) => (r.pass ? [] : [{ label: `この節を読む(約${mins([x])}分)`, primary: true, fn: () => Course.openLesson(x.unit.id, x.i) }]),
      onFinish: (r) => Store.addHistory({ kind: '復習', label: `${x.sec.h} ${r.total}問`, score: r.score, total: r.total, pass: r.pass }),
    };
  });

  document.addEventListener('click', (e) => {
    const read = e.target.closest('[data-st-read]'), quiz = e.target.closest('[data-st-quiz]');
    if (read) { const x = sectionOf(read.dataset.stRead); Course.openLesson(x.unit.id, x.i); }
    if (quiz) Quiz.open('sec', quiz.dataset.stQuiz);
  });

  return { isLeft, mins, unit, settle, settleBy, list, from, rows, missText };
})();
