// ユニットごとの定着度: 一問一答の1問ずつが「どれだけ忘れにくくなったか」を、間隔反復の記録から求めて平均したもの。
//   ・1回正解すると40%。日をあけてもう一度正解するたびに、65% → 85% → 100% と上がる
//   ・間違えた問題・自信がなかった問題は0%に戻る。復習の予定を過ぎると、忘れたぶんだけ下がる
// 学習マップの行と、成績の「定着マップ」に出す
const Mastery = (() => {
  const DAY = 86400000;
  const BY_REPS = [0, 0.4, 0.65, 0.85, 1];
  // 段階(下限%・名前)。0%でも、1問でも解いていれば「始めたところ」
  const STEPS = [[0, 'まだ'], [0, '始めたところ'], [30, '覚えかけ'], [55, 'あと少し'], [80, 'しっかり']];
  const QUIZ_MAX = 10;

  function strength(qid, now) {
    const s = Store.srsState(qid);
    if (!s || !s.reps) return 0;
    const span = (s.interval || 1) * DAY;
    const late = (now - (s.due - span)) / span; // 前に解いてからの日数が、予定の間隔の何倍たったか
    return BY_REPS[Math.min(s.reps, BY_REPS.length - 1)] * (late <= 1 ? 1 : Math.max(0.5, 1 - 0.2 * (late - 1)));
  }

  function unit(u) {
    const now = Date.now();
    const list = u.checks.map((c) => strength(c.qid, now));
    const seen = u.checks.filter((c) => Store.lastSeen(c.qid) || Store.srsState(c.qid)).length;
    const pct = Math.round(list.reduce((n, x) => n + x, 0) / list.length * 100);
    let step = seen ? 1 : 0;
    STEPS.forEach(([min], i) => { if (i > 1 && pct >= min) step = i; });
    return { pct, step, name: STEPS[step][1], seen, total: list.length, due: Store.srsDue(u.checks.map((c) => c.qid)).length };
  }

  // 学習マップの行に出す、小さな横棒と%
  function mini(u) {
    const m = unit(u);
    if (!m.seen) return '復習する'; // 1問ずつの記録がない(0%ではなく、分からない)
    return `<span class="ms-mini" title="定着度 ${m.pct}%(${m.name})"><i data-step="${m.step}"><b style="width:${m.pct}%"></b></i>定着 ${m.pct}%</span>`;
  }

  // 定着の浅い問題から順に解き直す
  Quiz.register('firm', (unitId, questions) => {
    const u = AP.lessons.flatMap((l) => l.units).find((x) => x.id === unitId);
    const now = Date.now();
    const pick = () => Quiz.shuffle(u.checks.slice()).map((c) => [strength(c.qid, now), c]).sort((a, b) => a[0] - b[0]).slice(0, QUIZ_MAX).map((x) => x[1]);
    return {
      title: `定着させる: ${u.title}`,
      questions: questions || pick(),
      resume: { kind: 'firm', arg: unitId },
      mode: 'practice',
      passRate: AP.PASS_RATE,
      backLabel: '成績へ戻る',
      onBack: () => App.navigate('stats'),
      resultNote: () => `このユニットの定着度は ${unit(u).pct}% になりました。日をあけてもう一度正解すると、さらに上がります(同じ日に続けて解いても上がりません)。`,
      onFinish: (r) => Store.addHistory({ kind: '復習', label: `${u.title} ${r.total}問`, score: r.score, total: r.total, pass: r.pass }),
    };
  });

  // ---------- 成績の「定着マップ」 ----------
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function groups() {
    const list = AP.parts.map((p) => ({ id: p.id, name: p.name, units: Order.unitsOfPart(p.id) }));
    const trend = [...Order.trendUnits(), ...Order.freshUnits()];
    return trend.length ? list.concat({ id: 'trend', name: '新しいテーマ', units: trend }) : list;
  }
  // はじめに詳しく出すユニット: 始めたものの中で、いちばん定着の浅いもの。まだなら、最初のユニット
  function weakest() {
    const all = groups().flatMap((g) => g.units).map((u) => ({ u, m: unit(u) }));
    return (all.filter((x) => x.m.step > 0).sort((a, b) => a.m.pct - b.m.pct)[0] || all[0]).u;
  }
  function detail(u) {
    const m = unit(u);
    const text = !m.seen ? '一問一答は、まだ解いていません。まず教材を読みましょう。'
      : `一問一答 ${m.total}問のうち、${m.seen}問を解きました。${m.due ? `復習の時期が来た問題が <b>${m.due}問</b> あります。` : 'いま復習の時期が来ている問題はありません。'}`;
    return `
      <p class="ms-name">${Field.tag(Order.partIdOf(u.id))}<b>${esc(u.title)}</b><span>定着 ${m.pct}%(${m.name})</span></p>
      <p class="ms-sub">${text}</p>
      <div class="btn-row">
        <button class="btn btn-ghost" data-ms-lesson="${u.id}">教材を読む</button>
        ${m.seen ? `<button class="btn btn-primary" data-ms-quiz="${u.id}">浅い順に${Math.min(QUIZ_MAX, m.total)}問解く</button>` : ''}
      </div>`;
  }
  function panel() {
    const first = weakest();
    return `
      <div class="panel is-wide" id="mastery-panel">
        <h3>定着マップ</h3>
        <p class="panel-note">数字は、ユニットごとの定着度(%)です。一問一答を、日をあけて3回続けて正解すると「しっかり」になり、復習の予定を過ぎると下がります。押すと、そのユニットを復習できます。</p>
        <p class="ms-legend" aria-hidden="true">${STEPS.map(([, name], i) => `<span><i class="ms-cell" data-step="${i}"></i>${name}</span>`).join('')}</p>
        <div class="ms-cols">
          <div class="ms-map">${groups().map((g) => `
            <div class="ms-row" data-f="${g.id}">
              <span class="ms-part">${Field.label(g.id)}</span>
              <span class="ms-cells">${g.units.map((u) => { const m = unit(u); return `<button class="ms-cell" data-step="${m.step}" data-ms="${u.id}" aria-pressed="${u.id === first.id}" title="${esc(u.title)}" aria-label="${esc(u.title)} 定着${m.pct}% ${m.name}">${m.step ? m.pct : '–'}</button>`; }).join('')}</span>
            </div>`).join('')}</div>
          <div class="ms-detail" id="ms-detail" aria-live="polite">${detail(first)}</div>
        </div>
      </div>`;
  }
  function bind(root) {
    const box = root.querySelector('#mastery-panel');
    if (!box) return;
    box.addEventListener('click', (e) => {
      const cell = e.target.closest('[data-ms]'), lesson = e.target.closest('[data-ms-lesson]'), quiz = e.target.closest('[data-ms-quiz]');
      if (lesson) Course.openLesson(lesson.dataset.msLesson);
      else if (quiz) Quiz.open('firm', quiz.dataset.msQuiz);
      else if (cell) {
        box.querySelectorAll('[data-ms]').forEach((b) => b.setAttribute('aria-pressed', String(b === cell)));
        box.querySelector('#ms-detail').innerHTML = detail(AP.lessons.flatMap((l) => l.units).find((u) => u.id === cell.dataset.ms));
      }
    });
  }
  return { unit, mini, panel, bind };
})();
