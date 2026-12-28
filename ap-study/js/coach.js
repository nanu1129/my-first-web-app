// 学習コーチ: 弱点の判定と、弱点ドリル・今日の復習の出題
const Coach = (() => {
  const partOf = (id) => AP.parts.find((p) => p.id === id);
  const unitsOf = (partId) => AP.lessons.filter((l) => l.partId === partId).flatMap((l) => l.units);

  // 一問一答の問題IDからユニットIDを取り出す(chk-<unitId>-<番号>)
  function unitOfQid(qid) {
    if (!qid || !qid.startsWith('chk-')) return null;
    return qid.slice(4, qid.lastIndexOf('-'));
  }

  // 学習済みの範囲の問題: 完了したユニットの一問一答 + 1ユニット以上学んだパートの本番レベル問題
  // (本番レベル問題は基礎の範囲から出るので、「新しいテーマ」だけを終えた分野では出さない)
  function studiedQuestions(partId) {
    const clearedUnits = new Set(unitsOf(partId).filter((u) => Store.isUnitCleared(u.id)).map((u) => u.id));
    const base = [...clearedUnits].some((id) => !Order.isTrend(id));
    return (AP.allQuestions || []).filter((q) => q.partId === partId
      && (q.qid.startsWith('chk-') ? clearedUnits.has(unitOfQid(q.qid)) : base));
  }

  // ---- 分野ごとの「いま本番を受けたら」の見込み(弱点の判定と、成績の合格予測に使う) ----
  // 教材が各分野の問題をカバーする割合 = 直近8回の問題のうち、基礎の教材で教えている論点の割合。
  // 「新しいテーマ」のユニットを終えると増える。増える分 = その論点が出た割合 × 同じ論点がまた出る見込み(半分)
  const REPEAT = 0.5;
  const coverage = (partId) => Math.min(0.9, Order.baseShare(partId) + REPEAT * Order.trendShare(partId));
  // 正答率は、最近2週間(先週と今週)の結果を中心に見る。始めた頃からの平均だけで見ると、伸びても落ちても数字に出にくいため。
  // 最近解いた数が少ない分野は、これまでの正答率に寄せる(10問ぶんの重みで混ぜる)
  const RECENT_WEEKS = 2, BLEND = 10;
  function outlook() {
    const all = Store.answerStats(), late = Store.recentAnswers(RECENT_WEEKS), none = { correct: 0, total: 0 };
    return AP.parts.map((part) => {
      const a = all[part.id] || none, r = late[part.id] || none;
      const base = (a.correct + 1) / (a.total + 4); // データが少ない分野は「勘(25%)」寄りに、控えめに見積もる
      const acc = (r.correct + BLEND * base) / (r.total + BLEND);
      const n = Math.round((AP.examWeights[part.id] || 0) * 80); // 本試験での出題数
      const cov = coverage(part.id);
      // 教材にない論点は、勘25% + 実力に応じた上積み
      const expected = n * (cov * acc + (1 - cov) * (0.25 + 0.125 * acc));
      // 画面に出す正答率: 最近10問以上解いていれば、最近の分だけの正答率
      const recent = r.total >= 10, seen = recent ? r : a;
      return { part, n, acc, expected, samples: a.total, rate: seen.total ? seen.correct / seen.total : null, recent };
    });
  }
  const rateText = (x) => `${x.recent ? '最近の' : ''}正答率 ${Math.round(x.rate * 100)}%`;

  // 弱点の分野: 5問以上解いて正答率が80%未満の分野のうち、いま本番を受けたら、落とす問題がいちばん多くなりそうな分野。
  // 前にその分野のドリルをしてから日がたつほど優先し、同じ分野ばかりが続かないようにする(rest: false なら考えに入れない)。
  // データが少ないうちは、学び始めたのにあまり解いていない分野を選ぶ
  const REST_DAYS = 7;
  function weakestPart(opt) {
    const o = Object.assign({ rest: true, under: 0.8 }, opt);
    const studied = AP.parts.filter((p) => unitsOf(p.id).some((u) => Store.isUnitCleared(u.id)));
    const all = outlook().filter((x) => studied.includes(x.part));
    const done = o.rest ? Store.lastActDays('weak:') : {};
    const rest = (id) => (done[id] ? Math.min(REST_DAYS, Math.max(0.5, Math.round((new Date().setHours(0, 0, 0, 0) - new Date(`${done[id]}T00:00:00`)) / 86400000))) : REST_DAYS);
    const score = (x) => (x.n - x.expected) * (o.rest ? rest(x.part.id) : 1);
    const weak = all.filter((x) => x.samples >= 5 && x.acc < o.under).sort((x, y) => score(y) - score(x))[0];
    if (weak) return { part: weak.part, rate: weak.rate, n: weak.n, reason: `${rateText(weak)}。本番で${weak.n}問ほど出る分野` };
    const few = all.find((x) => x.samples < 5);
    return few && o.rest ? { part: few.part, rate: null, n: few.n, reason: 'まだ解いた数が少ない分野を固める' } : null;
  }

  // 弱点ドリルの出題: 間違えたまま → まだ解いていない → 定着が浅い順に n 問。同じ段階の中では、本番によく出る論点を優先する
  function weakQuestions(partId, n) {
    const wrong = new Set(Store.wrongIds());
    const rank = (q) => {
      if (wrong.has(q.qid)) return 0;
      const s = Store.srsState(q.qid);
      return s ? 2 + (s.reps || 0) : 1;
    };
    const pool = studiedQuestions(partId).map((q) => [rank(q) - Math.min(0.9, (0.1 + Order.valueOf(q.qid)) * Math.random()), q]);
    return Quiz.shuffle(pool.sort((x, y) => x[0] - y[0]).slice(0, n || 10).map((x) => x[1]));
  }

  const startWeakDrill = (partId, onBack) => Quiz.open('weak', partId, onBack ? { backLabel: '戻る', onBack } : null);
  // 弱点の分野を復習する: 弱点ドリルを始める。まだ何も学んでいない分野なら、ホームの学習マップでその分野を開く
  function drillOrStudy(partId, onBack) {
    if (startWeakDrill(partId, onBack)) return;
    App.goHome();
    requestAnimationFrame(() => {
      const el = document.getElementById(`part-${partId}`);
      if (el) { el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    });
  }
  Quiz.register('weak', (partId, questions) => {
    const part = partOf(partId);
    return {
      title: `弱点ドリル: ${part.name}`,
      questions: questions || weakQuestions(partId, 10),
      resume: { kind: 'weak', arg: partId },
      mode: 'practice',
      passRate: 0.8,
      backLabel: '学習マップへ',
      onBack: App.goHome,
      resultNote: (r) => (r.pass
        ? '弱点が少しずつ得意に変わっています。間違えた問題は間隔反復で自動的に出題されます。'
        : '間違えた問題は解説を読み、必要なら教材に戻りましょう。「間違えた問題だけ解き直す」も効果的です。'),
      onFinish: (r) => {
        Store.logAct('weak');
        Store.logAct(`weak:${partId}`); // 分野ごとの、最後にドリルをした日(次に選ぶ分野を決めるのに使う)
        Store.addHistory({ kind: '弱点ドリル', label: part.name, score: r.score, total: r.total, pass: r.pass });
      },
    };
  });

  // 今日の復習: 本番によく出る論点と、忘れかけている問題を優先して「今日の分」の残りを選び、分野を混ぜて出題する。
  // 今日の分を終えたあとに開いたときは、もう1回分を続ける
  function startReview(onBack) {
    const { left, limit } = Plan.compute().review;
    const pool = Plan.reviewPool();
    const ids = new Set(Store.reviewQueue(pool.map((q) => q.qid), left || limit, Order.valueOf));
    const qs = Quiz.shuffle(pool.filter((q) => ids.has(q.qid)));
    if (!qs.length) return false;
    Quiz.start({
      title: '今日の復習(間隔反復)',
      questions: qs,
      mode: 'practice',
      passRate: 0.6,
      backLabel: '学習マップへ',
      onBack: onBack || App.goHome,
      resultNote: (r) => (r.pass
        ? '今日の復習は、ここまでで終わりです。正解した問題は、次の出題がぐっと先になります。'
        : '今日の復習は、ここまでで終わりです。間違えた問題は明日また出てきます。'),
      nextActions: () => {
        const { due, left, limit: max } = Plan.compute().review;
        return due ? [{ label: `続けて復習する(次の${Math.min(due, left || max)}問)`, fn: () => startReview(onBack) }] : [];
      },
      onAnswer: () => Store.logAct('review'), // 途中でやめても、解いた分は今日の復習に数える
      onFinish: (r) => {
        Store.addHistory({ kind: '間隔反復の復習', label: `今日の復習 ${r.total}問`, score: r.score, total: r.total, pass: r.pass });
      },
    });
    return true;
  }

  return { outlook, rateText, weakestPart, weakQuestions, startWeakDrill, drillOrStudy, startReview, unitOfQid, studiedQuestions };
})();
