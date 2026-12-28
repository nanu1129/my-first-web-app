// コースマップ(ホーム)・教材表示・ユニット完了/本番レベル演習の解放ロジック
const Course = (() => {
  const $home = () => document.getElementById('view-home');
  const $lesson = () => document.getElementById('view-lesson');

  // ストロークアイコン(マナビットDS: 絵文字の代わりに線画SVG)
  const IC = {
    check: '<svg class="ic" viewBox="0 0 24 24"><path d="M5 13l4 4 10-11"/></svg>',
    lock: '<svg class="ic" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    search: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
  };

  function esc(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  function partOf(partId) {
    return AP.parts.find((p) => p.id === partId);
  }
  function lessonsOf(partId) {
    const l = AP.lessons.find((x) => x.partId === partId && !x.trend);
    return l ? l.units : [];
  }
  function questionsOf(partId) {
    return AP.questions.filter((q) => q.partId === partId);
  }
  function partProgress(partId) {
    const units = lessonsOf(partId);
    const done = units.filter((u) => Store.isUnitCleared(u.id)).length;
    return { done, total: units.length, unlocked: done === units.length && units.length > 0 };
  }

  // ---------- ホーム: 今日のメニュー → 学習マップ ----------
  const openParts = new Set(); // 利用者が開いたパート(画面を作り直しても開いたままにする)
  let udemyOpen = false;       // Udemy講座の進み具合を開いているか
  let planOpen = false;        // 学習計画と試験日の設定を開いているか(描き直しても開いたままにする)
  let weeksOpen = false;       // 週ごとの予定を開いているか
  let replanMsg = '';          // 計画を立て直した直後の知らせ

  function renderHome() {
    saveReading();
    const p = Plan.compute();
    const allUnits = AP.parts.reduce((n, x) => n + lessonsOf(x.id).length, 0);
    const doneUnits = AP.parts.reduce((n, x) => n + partProgress(x.id).done, 0);
    const clearedExams = AP.parts.filter((x) => {
      const s = Store.partExamState(x.id);
      return s && s.cleared;
    }).length;
    const answered = Object.values(Store.answerStats()).reduce((n, a) => n + a.total, 0);
    const isNew = doneUnits === 0 && answered === 0;
    const trends = Order.trendUnits(), doneTrends = trends.filter((u) => Store.isUnitCleared(u.id)).length;
    const activePart = p.nextUnit && !Order.isTrend(p.nextUnit.id) ? AP.lessons.find((l) => l.units.some((u) => u.id === p.nextUnit.id)).partId : null;

    // 広い画面(PC)では、今日のメニュー(左)と学習マップ(右)を並べる。狭い画面では上から順に積む
    $home().innerHTML = `
      ${isNew ? renderIntro() : ''}
      <div class="home-grid">
      <div class="home-main">
      ${renderResume()}
      ${renderToday(p)}
      ${renderDailyStrip()}
      </div>
      <div class="home-side">
      <div class="search-box">
        <button class="search-input search-open" id="home-search">${IC.search}<span>教材・用語・公式・問題を検索</span></button>
      </div>
      <div class="map-head">
        <h2 class="map-title">学習マップ</h2>
        <span class="map-progress"><span class="nb">ユニット <b>${doneUnits}/${allUnits}</b></span> ・ <span class="nb">本番レベル演習 <b>${clearedExams}/${AP.parts.length}</b></span>${trends.length ? ` ・ <span class="nb">新しいテーマ <b>${doneTrends}/${trends.length}</b></span>` : ''}</span>
        ${AP.udemy ? `<label class="order-select"><span>並び順</span>
          <select id="order-mode" aria-label="学習の並び順">
            ${Object.entries(Order.MODES).map(([k, v]) => `<option value="${k}" ${Order.mode() === k ? 'selected' : ''}>${v}</option>`).join('')}
          </select></label>` : ''}
      </div>
      ${Order.active() ? renderUdemyCard() : ''}
      ${Order.parts().map((x) => renderPartCard(x, p.nextUnit, x.id === activePart || openParts.has(x.id))).join('')}
      ${renderTrendCard(p)}
      </div>
      </div>`;

    // イベント
    $home().querySelectorAll('[data-resume]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.resume;
      if (b.dataset.kind === 'quiz') { if (!Quiz.resumePartial(id)) renderHome(); return; }
      if (b.dataset.kind === 'paper') { runTask(id === 'mock' ? 'mockb' : 'paper', id); return; }
      App.navigate('practice');
      Afternoon.start(id);
    }));
    $home().querySelectorAll('[data-resume-drop]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.resumeDrop === 'mock' && !confirm('途中の科目Bの模試を消します。解答した内容は採点されません。よろしいですか?')) return;
      ({ quiz: Quiz.dropPartial, case: Afternoon.drop, paper: Paper.drop })[b.dataset.kind](b.dataset.resumeDrop);
      renderHome();
    }));
    $home().querySelectorAll('.uc-unit').forEach((b) => {
      b.addEventListener('click', () => openLesson(b.dataset.unit));
    });
    $home().querySelectorAll('.unit-row').forEach((row) => {
      row.addEventListener('click', () => openLesson(row.dataset.unit));
    });
    $home().querySelectorAll('.part-exam-row.is-unlocked, .part-exam-row.is-cleared').forEach((row) => {
      row.addEventListener('click', () => startPartExam(row.dataset.part));
    });
    $home().querySelectorAll('details.part-card').forEach((d) => {
      d.addEventListener('toggle', () => {
        if (d.open) openParts.add(d.dataset.part); else openParts.delete(d.dataset.part);
      });
    });
    const orderSel = document.getElementById('order-mode');
    if (orderSel) orderSel.addEventListener('change', () => { Order.setMode(orderSel.value); renderHome(); });
    const uc = document.getElementById('udemy-progress');
    if (uc) {
      uc.addEventListener('toggle', () => { udemyOpen = uc.open; });
      uc.querySelectorAll('input[data-past]').forEach((inp) => {
        inp.addEventListener('change', () => {
          udemyOpen = true;
          const v = inp.value.trim();
          if (v === '') Store.removePastExam(inp.dataset.past);
          else if (Number(v) >= 0 && Number(v) <= 80) Store.setPastExam(inp.dataset.past, Math.round(Number(v)), 80);
          renderHome();
        });
      });
      uc.querySelectorAll('input[data-sec]').forEach((cb) => {
        cb.addEventListener('change', () => { udemyOpen = true; Order.setWatched(Number(cb.dataset.sec), cb.checked); renderHome(); });
      });
      uc.querySelectorAll('[data-note]').forEach((b) => b.addEventListener('click', () => { udemyOpen = true; PastNote.open(b.dataset.note); }));
    }
    const goalSel = document.getElementById('daily-goal');
    if (goalSel) goalSel.addEventListener('change', () => {
      Store.setGoal(Number(goalSel.value));
      renderHome();
    });
    const examInput = document.getElementById('exam-date');
    if (examInput) examInput.addEventListener('change', () => {
      if (examInput.value) { Plan.setExamDate(examInput.value); renderHome(); }
    });
    const examBInput = document.getElementById('exam-b-date');
    if (examBInput) examBInput.addEventListener('change', () => {
      if (examBInput.value) { Plan.setExamBDate(examBInput.value); renderHome(); }
    });
    const applyBtn = document.getElementById('apply-done');
    if (applyBtn) applyBtn.addEventListener('click', () => {
      Plan.markApplied(applyBtn.dataset.key, applyBtn.dataset.v === '1');
      renderHome();
    });
    const applyPace = document.getElementById('apply-pace');
    if (applyPace) applyPace.addEventListener('click', () => {
      Store.setGoal(Number(applyPace.dataset.n));
      renderHome();
    });
    const planDetail = document.querySelector('.plan-detail');
    if (planDetail) planDetail.addEventListener('toggle', () => { planOpen = planDetail.open; });
    const weekPlan = document.querySelector('.week-plan');
    if (weekPlan) weekPlan.addEventListener('toggle', () => { weeksOpen = weekPlan.open; });
    Study.bindSuggest($home(), renderHome);
    // 教材を、よく出る順に進めるか、教材の順番のまま進めるか
    $home().querySelectorAll('[data-unit-pick]').forEach((b) => b.addEventListener('click', () => { Plan.setPickMode(b.dataset.unitPick); renderHome(); }));
    const planMode = document.getElementById('plan-mode');
    if (planMode) planMode.addEventListener('change', () => { Order.setMode(planMode.value); planOpen = true; renderHome(); });
    // 計画の立て直し: 各期の日付を決め直し、週ごとの予定を開いて見せる
    $home().querySelectorAll('#replan, [data-replan]').forEach((b) => b.addEventListener('click', () => {
      if (!Plan.replan()) { replanMsg = '科目Aまで日がないため、立て直しはしませんでした。今日のメニューと復習を続けましょう。'; renderHome(); return; }
      const q = Plan.compute();
      replanMsg = `${q.jp(new Date())}から立て直しました: 基礎固め 〜${q.jp(q.phases[0].end)}、演習期 〜${q.jp(q.phases[1].end)}、仕上げ 〜科目A(${q.jp(q.exam)})`;
      planOpen = true;
      weeksOpen = true;
      renderHome();
      const el = document.querySelector('.week-plan');
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 80);
    }));
    $home().querySelectorAll('[data-budget]').forEach((sel) => sel.addEventListener('change', () => {
      Plan.setBudget(sel.dataset.budget, Number(sel.value));
      planOpen = true;
      renderHome();
    }));
    const todayMins = document.getElementById('today-mins');
    if (todayMins) todayMins.addEventListener('change', () => { Plan.setTodayOnly(todayMins.value); renderHome(); });
    // 「時間を設定する」: 設定欄を開いて、その場所まで移動する
    $home().querySelectorAll('[data-open-plan]').forEach((b) => b.addEventListener('click', () => {
      planOpen = true;
      renderHome();
      const el = document.getElementById('plan-budget');
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90);
    }));
    const calBtn = document.getElementById('cal-ics');
    if (calBtn) calBtn.addEventListener('click', () => Cal.download());
    const studyTime = document.getElementById('study-time');
    if (studyTime) studyTime.addEventListener('change', () => { Cal.setStudyTime(studyTime.value); renderHome(); });
    const startBtn = document.getElementById('today-start');
    if (startBtn) startBtn.addEventListener('click', () => runTask(startBtn.dataset.act, startBtn.dataset.id));
    document.getElementById('home-search').addEventListener('click', () => Search.open('', true));
    $home().querySelectorAll('.task-row').forEach((row) => {
      row.addEventListener('click', () => runTask(row.dataset.act, row.dataset.id));
    });
  }

  // 途中でやめた問題(一問一答・演習・午後演習・科目Bの長文)。1問でも答えて離れると、ここから続きを始められる
  function renderResume() {
    const when = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
    const items = Quiz.partials().map((x) => ({ kind: 'quiz', id: x.id, at: x.at, title: x.title, sub: `${x.total}問中 ${x.answered}問まで解答` }))
      .concat(Afternoon.partials().map((x) => ({ kind: 'case', id: x.id, at: x.at, title: x.title, sub: x.sub })))
      .concat(Paper.partials().map((x) => ({ kind: 'paper', id: x.id, at: x.at, title: x.title, sub: x.sub })))
      .sort((a, b) => b.at - a.at).slice(0, 3);
    if (!items.length) return '';
    return `
      <section class="resume-box" id="resume-box">
        <h2 class="resume-title">途中でやめた問題</h2>
        ${items.map((x) => `
          <div class="resume-row">
            <span class="resume-main"><b>${esc(x.title)}</b><small>${x.sub} ・ ${when(x.at)}</small></span>
            <button class="btn-mini" data-resume="${esc(x.id)}" data-kind="${x.kind}">続きから</button>
            <button class="resume-drop" data-resume-drop="${esc(x.id)}" data-kind="${x.kind}" aria-label="${esc(x.title)}を一覧から消す">×</button>
          </div>`).join('')}
      </section>`;
  }

  // はじめての人向けの使い方(学習を始めると表示しない)
  function renderIntro() {
    if (Order.active()) {
      return `
      <div class="intro-card">
        <h2>Udemy講座と一緒に進める方法</h2>
        <ol class="intro-steps">
          <li><b>Udemyの講義</b>を見る<span>今日のメニューに、見るセクションが出ます</span></li>
          <li><b>要点まとめ</b>と例題を確認<span>教材は流し読みでOK(図解とハンズオンは役立ちます)</span></li>
          <li><b>一問一答</b>で確かめる<span>80%以上でユニット完了</span></li>
          <li><b>復習</b>は自動で出題<span>忘れかけた頃に出るので、記憶に残る</span></li>
        </ol>
        <p class="intro-note">ユニットの順序は「${esc(AP.udemy.title)}」に合わせています(学習マップの「並び順」でサイト標準にも戻せます)。後半は、本物の過去問を解いてからUdemyの過去問解説を見ます。</p>
      </div>`;
    }
    return `
      <div class="intro-card">
        <h2>マナビットの進め方</h2>
        <ol class="intro-steps">
          <li><b>教材</b>を読む<span>図解とハンズオンで、しくみから理解</span></li>
          <li><b>一問一答</b>で確かめる<span>80%以上でユニット完了</span></li>
          <li><b>復習</b>は自動で出題<span>忘れかけた頃に出るので、記憶に残る</span></li>
          <li><b>本番レベル演習・模試</b>で仕上げる<span>パートを終えると解放</span></li>
        </ol>
        <p class="intro-note">毎日「今日のメニュー」を上から順にこなすだけで、試験日から逆算した計画どおりに進みます。</p>
      </div>`;
  }

  // ---------- Udemy講座の進み具合(セクションの視聴チェックと、サイトのユニットとの対応) ----------
  function renderUdemyCard() {
    const w = Order.watched();
    const secs = AP.udemy.sections;
    const watchedN = secs.filter((s) => w[s.no]).length;
    const rows = secs.map((s) => {
      let meta = '';
      if (s.units && s.units.length) {
        const us = s.units.map((id) => findUnit(id)).filter(Boolean).map((f) => f.unit);
        const done = us.filter((u) => Store.isUnitCleared(u.id)).length;
        meta = `<span class="uc-units">${us.map((u) => `<button class="uc-unit ${Store.isUnitCleared(u.id) ? 'is-done' : ''}" data-unit="${u.id}">${esc(u.title)}</button>`).join('')}</span>
          <span class="uc-prog ${done === us.length ? 'is-done' : ''}">一問一答 ${done}/${us.length}</span>`;
      } else if (s.kind === 'past') {
        const rec = Store.pastExams().find((r) => r.id === s.pastId);
        const left = Store.pastNote(s.pastId).wrong.length;
        meta = `<label class="uc-score">得点 <input type="number" min="0" max="80" inputmode="numeric" data-past="${s.pastId}" value="${rec ? rec.score : ''}" aria-label="${esc(s.exam)}の得点"> /80</label>
          <span class="uc-hint">過去問を解いたら <button class="uc-link" data-note="${s.pastId}" aria-label="${esc(s.exam)}の間違い直しノートを開く">間違い直しノート</button> に印を付ける(得点も記録されます)→ 解説を見たらチェック${
            left ? ` <b class="uc-left">解き直し 残り${left}問</b>` : ''}</span>`;
      } else if (s.kind === 'pm') {
        meta = '<span class="uc-hint">科目B(旧午後)の記述対策</span>';
      }
      return `
        <li class="uc-item ${w[s.no] ? 'is-watched' : ''}">
          <label class="uc-check"><input type="checkbox" data-sec="${s.no}" ${w[s.no] ? 'checked' : ''}>
            <span class="uc-name"><b>§${s.no}</b> ${esc(s.title)}</span></label>
          ${meta}
        </li>`;
    }).join('');
    return `
      <details class="udemy-card" id="udemy-progress" ${udemyOpen ? 'open' : ''}>
        <summary>
          <span class="uc-title">Udemy講座の進み具合</span>
          <span class="uc-count">視聴 ${watchedN}/${secs.length}セクション</span>
        </summary>
        <p class="uc-note">「${esc(AP.udemy.title)}」(全${secs.length}セクション・${esc(AP.udemy.length)})と、このサイトのユニットの対応です。
          見終えたセクションにチェックしましょう。過去問解説(§14〜23)は、<a href="${Plan.PAST_URL}" target="_blank" rel="noopener">IPAの過去問題</a>を本番と同じ150分で解いてから見ると効果的です。</p>
        <ol class="uc-list">${rows}</ol>
      </details>`;
  }

  // ---------- 今日のメニューと学習計画(試験日から逆算) ----------
  const hours = (m) => (m >= 120 ? `${m / 60}時間` : `${m}分`);
  function renderToday(p) {
    if (p.passed) {
      const sc = Plan.scheduleOf(p.examStr);
      return `
      <section class="today-card">
        <p class="plan-phase"><span class="pill pill-accent">試験日を過ぎました</span> 設定していた科目Bの試験日(${p.jp(p.examB)})を過ぎています。おつかれさまでした!</p>
        ${sc ? `<p class="plan-track">合否は、申込みで使ったマイページで確かめます${sc.last ? '(2027年5月の予定)' : ''}。</p>` : ''}
        ${sc && sc.last ? `<p class="last-exam">いまの応用情報技術者試験は、この回で終わりました。新しい試験については、<a href="${LAST_URL}" target="_blank" rel="noopener">経済産業省の発表</a>に載っています。</p>` : ''}
        <p class="plan-note">受験日が違っているときは、下の「学習計画と試験日の設定」で直すと、計画を作り直します。学習の記録と教材は、このまま使えます。</p>
        ${renderPlanDetail(p, true)}
      </section>`;
    }
    const trackText = {
      ahead: `予定より ${p.diff}ユニット 先行しています。この調子!`,
      ontrack: '計画どおりのペースです。',
      behind: p.pace && p.pace.over ? `予定より ${-p.diff}ユニット 遅れています。下の「ペースの目安」で、進め方を見直しましょう。` : `予定より ${-p.diff}ユニット 遅れ気味。教材を少し多めに進めよう。`,
    }[p.onTrack];
    const examDay = p.daysLeft === 0;
    const targetName = p.stage === 'B' ? '科目B' : '科目A';
    // 使える時間を設定している日は、その時間に収まる分だけを「今日やること」として数える
    const tasks = p.tasks.filter((t) => !t.optional);
    const extras = p.tasks.filter((t) => t.optional);
    const doneN = tasks.filter((t) => t.done).length;
    const mins = tasks.filter((t) => !t.done).reduce((n, t) => n + (t.mins || 0), 0);
    const extraMins = extras.filter((t) => !t.done).reduce((n, t) => n + (t.mins || 0), 0);
    const nt = p.nextTask;
    const row = (t) => `
      <button class="task-row ${t.done ? 'is-done' : ''} ${t === nt ? 'is-next' : ''} ${t.optional ? 'is-extra' : ''}" data-act="${t.act}" ${t.id ? `data-id="${t.id}"` : ''}>
        <span class="tr-check">${t.done ? IC.check : ''}</span>
        <span class="tr-main"><span class="tr-label">${esc(t.label)}</span><br>
          <span class="tr-sub">${esc(t.sub)}</span></span>
        <span class="tr-mins">${t.done ? '完了' : `約${t.mins}分`}</span>
      </button>`;
    const rows = tasks.map(row).join('');
    const extraRows = extras.length ? `
          <p class="tm-extra-head">時間があれば<span>${extraMins ? `約${extraMins}分` : ''}</span></p>
          <div class="task-list">${extras.map(row).join('')}</div>` : '';
    const over = p.budget != null && mins > p.budget + 10, spent = Study.today();
    // 今日使える時間: いつもの設定(平日・土日)のほかに、今日だけ変えられる
    const only = Plan.todayOnly(), usual = Plan.budgets()[p.holiday ? 'holiday' : 'weekday'];
    const budgetNote = p.daysLeft > 1 ? `
          <div class="tm-budget">
            <label class="tm-today"><span>今日使える時間</span>
              <select id="today-mins" aria-label="今日使える時間(今日だけ変える)">
                <option value="0">${usual ? `いつもどおり(${hours(usual)})` : '指定なし'}</option>
                ${[30, 45, 60, 90, 120, 180, 240, 300].map((m) => `<option value="${m}" ${only === m ? 'selected' : ''}>${hours(m)}</option>`).join('')}
              </select></label>
            <p>${p.budget == null ? '選ぶと、今日のメニューが、その時間に収まる量になります。' : `${spent >= 60 ? `<b>${Study.text(spent)}</b> 学習しました。` : ''}${over
        ? '今日やることがこの時間を超えています。復習を先に済ませ、残りは明日に回しても大丈夫です。'
        : only != null ? `今日だけの時間です。明日は、いつもの設定${usual ? '' : '(指定なし)'}に戻ります。` : 'この時間に収まる分を「今日やること」にしています。'}`}
              <button class="btn-text" data-open-plan>平日・土日の設定</button></p>
          </div>` : '';
    return `
      <section class="today-card">
        <div class="today-head">
          <div class="countdown">
            <span class="cd-label">${examDay ? '今日は' : `${targetName}まで`}</span>
            <span class="cd-num">${examDay ? `${targetName}` : `${p.daysLeft}<small>日</small>`}</span>
            <span class="cd-date">${p.jp(p.target)}${examDay ? ' がんばれ!' : ''}</span>
          </div>
          <div class="today-head-main">
            <p class="plan-phase"><span class="pill pill-accent">いま ${esc(p.phase.name)}</span> ${esc(examDay ? '新しいことには手を付けず、要点だけを見て出かけましょう'
              : p.daysLeft === 1 ? '新しい範囲には手を付けず、いつもの復習だけで早めに終えましょう'
                : p.phaseIdx === 0 && !p.unitsRemaining && p.unitsTotal ? `全ユニットを一周しました。${p.trend.left ? '新しいテーマと' : ''}本番レベル演習に進みましょう` : p.phase.desc)}</p>
            ${p.stage === 'A' && p.phaseIdx === 0 && !p.late && p.daysLeft > 1 ? `<p class="plan-track ${p.onTrack}">${esc(trackText)}</p>` : ''}
          </div>
        </div>
        ${p.daysLeft <= 3 ? Guide.nearHtml(p) : ''}
        <div class="today-menu">
          <div class="tm-head">
            <h2 class="tm-title">今日のメニュー</h2>
            <span class="tm-count">${doneN}/${tasks.length} 完了${mins ? ` ・ 残り 約${mins}分` : ''}</span>
          </div>
          ${nt ? `<button class="btn btn-primary tm-start" id="today-start" data-act="${nt.act}" ${nt.id ? `data-id="${nt.id}"` : ''}>
                    ${doneN ? '続きから' : 'はじめる'}: ${esc(nt.label)} →</button>`
            : `<p class="tm-done">${tasks.length ? `今日のメニューはすべて完了!この積み重ねが合格につながります。${extras.some((t) => !t.done) ? '余裕があれば、下の「時間があれば」もどうぞ。' : ''}` : '今日やることはありません。'}</p>`}
          <div class="task-list">${rows}</div>
          ${extraRows}
          ${budgetNote}
        </div>
        ${p.daysLeft > 1 ? renderPace(p) : ''}
        ${renderWeeks(p)}
        ${renderApply(p)}
        ${p.daysLeft > 3 ? Guide.nearHtml(p) : ''}
        ${renderPlanDetail(p, false)}
      </section>`;
  }

  // ---------- 週ごとの予定(今週から科目Bまで) ----------
  function renderWeeks(p) {
    if (!p.weeks || !p.weeks.length) return '';
    const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
    const PH = ['基礎固め', '演習期', '仕上げ', '科目B'];
    const now = p.weeks.find((w) => w.current) || p.weeks[0];
    const first = now.items.find((it) => it.kind !== 'apply') || now.items[0];
    const rows = p.weeks.map((w) => `
      <li class="wk ${w.current ? 'is-now' : ''} ${w.to < new Date(new Date().setHours(0, 0, 0, 0)) ? 'is-past' : ''}">
        <div class="wk-head"><b>${md(w.from)}〜${md(w.to)}</b>${w.current ? '<span class="wk-now">今週</span>' : ''}
          <span class="wk-tags">${w.phases.map((i) => `<span class="wk-tag ph-${i}">${PH[i]}</span>`).join('')}</span></div>
        <ul class="wk-items">${w.items.map((it) => `
          <li class="wk-it is-${it.kind}">${esc(it.text)}${it.detail ? `<span class="wk-detail">${it.detail.map(esc).join('<br>')}</span>` : ''}</li>`).join('')}</ul>
      </li>`).join('');
    return `
      <details class="week-plan" ${weeksOpen ? 'open' : ''}>
        <summary><span class="wp-title">週ごとの予定(科目Bまで)</span>${first ? `<span class="wp-now">今週: ${esc(first.text)}</span>` : ''}</summary>
        <p class="plan-note">いまの進み具合と、1日に使える時間から組んだ予定です。毎日の量は、上の「今日のメニュー」がこの予定に合わせて出します。遅れたり進んだりしたら、下の「学習計画と試験日の設定」から立て直せます。</p>
        <ol class="wk-list">${rows}</ol>
      </details>`;
  }

  // ---------- ペースの目安: 今日までにどこまで進んでいるべきか、これからのペース ----------
  // 帯(いまの位置と、今日の目安)と、3つの数字で見せる。文で書くのは、時間の設定と、遅れているときの進め方だけ
  function renderPace(p) {
    const k = p.pace;
    if (!k) return '';
    const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
    const sec = (x) => `Udemy §${x.no}「${esc(x.title)}」`;
    const pct = (a, b) => (b ? Math.min(100, Math.round((a / b) * 100)) : 0);
    const num = (n, unit) => `${n}<small> ${unit}</small>`;
    const mins = `約${k.dailyMins}分`;
    // 1日の目安。使える時間いっぱいまでのときは、平日と土日の時間をそのまま出す
    const daily = ['1日の目安', ...(k.capped && k.haveW !== k.haveH ? [`平日 ${num(k.haveW, '分')}`, `土日は ${k.haveH}分`] : [mins, '復習と用語カードを含めて'])];
    let status, bar = null, items, note = '';
    const pickBtn = (m) => `<button class="btn-mini" data-unit-pick="${m}">${m === 'freq' ? 'よく出る順に進める' : '教材の順番に戻す'}</button>`;
    // 過去問(Udemyの解説とセット)か、本番レベル演習の進み具合
    const pastBar = () => ({ done: pct(k.pastDone, k.pastTotal), mark: pct(k.pastExp, k.pastTotal), exp: `今日の目安 ${k.pastExp}`,
      now: `過去問 <b>${k.pastDone}</b> / ${k.pastTotal}回`, goal: `科目Aまで あと${k.daysToExam}日` });
    const practice = () => (!k.pastTotal ? ['本番レベル<wbr>演習', num(`${p.partsDone} / ${AP.parts.length}`, 'パート'), '60%以上でクリア']
      : !k.pastLeft ? ['過去問', '仕上げ', '']
        : k.pastLeft <= k.longDays ? ['過去問', num(`${k.pastEvery}日に 1`, '回'), `残り${k.pastLeft}回を、試験の3日前までに`]
          : k.longDays ? ['過去問', `あと ${num(k.longDays, '回')}`, `残り${k.pastLeft}回のうち、時間の取れる日の分`]
            : ['過去問', '解き直し', '新しい回より、間違えた問題を先に']);
    if (p.late) {
      // 全部は終わらないとき: 終えられる分だけを、よく出る順に
      const n = p.late.picks.length, all = n >= p.late.left;
      status = ['ontrack', 'よく出る順に進行中'];
      if (k.pastTotal && p.phaseIdx >= 1) bar = pastBar();
      items = [['進める教材', num(n, 'ユニット'), all ? '残りのすべて' : `残り${p.late.left}ユニットのうち`], practice(), daily];
      note = `${all ? '' : `残りの教材を、試験までに全部終える時間はありません。短い時間で点につながる${n}ユニットを選びました。残りの教材から出た問題の、<b>約${p.late.share}%</b> にあたります。`}${pickBtn('order')}`;
    } else if (p.stage === 'A' && p.phaseIdx === 0) {
      // 基礎固め: 教材(ユニット)の進み具合
      const diff = p.unitsDone - k.expUnits, whole = !p.unitsRemaining, late = !!k.finish && k.finish > k.aEnd;
      status = diff > 0 ? ['ahead', `予定より ${diff}ユニット 先行`] : (diff >= -2 ? ['ontrack', '計画どおり'] : ['behind', `予定より ${-diff}ユニット 遅れ`]);
      bar = { done: pct(p.unitsDone, p.unitsTotal), mark: pct(k.expUnits, p.unitsTotal), exp: `今日の目安 ${k.expUnits}`,
        now: `教材 <b>${p.unitsDone}</b> / ${p.unitsTotal}ユニット`, goal: `${md(k.aEnd)}までに一周`,
        udemy: k.expSec ? `今日の目安: ${sec(k.expSec)}まで${k.nowSec ? `<br>次に進むところ: ${sec(k.nowSec)}` : ''}` : '' };
      items = [
        ['今週の目標', k.weekNeed > 0 ? `あと ${num(k.weekNeed, 'ユニット')}` : '達成', whole ? '' : `${md(k.sunday)}(日)まで`],
        k.over ? daily : ['1日の目安', whole ? mins : `約 ${num(Math.round(k.perDay * 10) / 10, 'ユニット')}`, whole ? '復習と用語カード' : mins],
        ['一周の見込み', whole ? '一周完了' : !k.finish ? '未定' : k.finish > p.exam ? '試験のあと' : num(md(k.finish), 'ごろ'),
          whole ? '' : k.finish ? 'いまのペースで' : p.elapsed >= 7 ? '最近2週間は、進んだユニットがありません' : '進み始めると分かります', late],
      ];
      if (k.suggest) note = `このままでは、試験までに教材を一周できない見込みです。よく出るユニットから進めると、短い時間で点につながります。${pickBtn('freq')}`;
      else if (k.over) note = `残りの日数では、${md(k.aEnd)}までに一周できません。計画を立て直すと、演習の時間も残して組み直します。`;
      else if (status[0] === 'behind' || late) note = '早く進めるには、教材の「先に解く」から始めて、間違えた節だけを読みます。';
    } else if (p.stage === 'A') {
      // 演習期・仕上げ: 教材の残り・新しいテーマ・過去問(本番レベル演習)
      const pastBehind = k.pastExp - k.pastDone, t = p.trend;
      status = p.unitsRemaining ? ['behind', `教材が残り ${p.unitsRemaining}ユニット`]
        : (k.pastTotal && pastBehind > 1 ? ['behind', `過去問が ${pastBehind}回 遅れ`] : ['ontrack', '計画どおり']);
      if (k.pastTotal) bar = pastBar();
      items = [
        p.unitsRemaining ? ['教材の残り', num(p.unitsRemaining, 'ユニット'), p.tooMuch ? '全部は終わらない見込みです' : `${md(k.inputDone)}ごろまでに`]
          : ['新しいテーマ', t.left ? `あと ${num(t.left, 'ユニット')}` : '完了', !t.left ? '' : t.left > t.days
            ? `1日${Math.ceil(t.left / t.days)}ユニットずつ` : `1日1つで、${md(new Date(Date.now() + (t.left - 1) * 86400000))}に終わります`],
        practice(),
        daily,
      ];
      if (p.tooMuch) note = `時間が足りないときは、よく出るユニットから進めると、短い時間で点につながります。${pickBtn('freq')}`;
      else if (p.phaseIdx === 2) note = '仕上げの時期です。間違えた問題の復習と、時間配分の練習を優先しましょう。';
    } else {
      // 科目B対策: 1日に解く数は、使える時間で決まる(平日と土日で違うことがある)
      const [wd, we] = k.bigs, even = wd.n === we.n && wd.mins === we.mins;
      status = ['ontrack', '科目B 対策'];
      items = [
        ['科目Bまで', num(p.daysLeft, '日'), md(p.examB)],
        ['1日に解く数', even ? `毎日 ${num(wd.n, '問')}` : `平日 ${num(wd.n, '問')}`, `${even ? '' : `土日は ${we.n}問<br>`}${k.lastDays ? 'できなかった設問の解き直しを先に'
          : p.papersLeft ? `科目Bの長文(あと${p.papersLeft}問)→ IPAの過去問` : 'IPAの過去問を、新しい回から'}`],
        ['1日の目安', `${even ? '' : '平日 '}約${num(wd.mins, '分')}`, even ? '1問30分 + 見直し・午後演習' : `土日は 約${we.mins}分`],
      ];
      if (!p.mockBDone) note = '試験の前に1回は、模試タブの「科目Bの模試」(5問・150分)で時間配分を確かめます。';
    }
    // 遅れているとき・教材が残ったまま演習期に入ったとき: 今の進み具合で計画を立て直せるようにする
    const replan = p.stage === 'A' && (status[0] === 'behind' || (k.over && !k.suggest && !p.late)) ? '<button class="btn-mini replan-btn" data-replan>今の進み具合で計画を立て直す</button>' : '';
    // 1日に使える時間を設定しているとき: その時間で間に合うか。未設定なら、設定を案内する
    const bp = k.budgetPlan;
    let budgetLine = '';
    if (p.stage === 'A' && p.phaseIdx === 0 && p.unitsRemaining) {
      const short = bp ? Math.ceil((bp.needWeekMins - bp.haveWeekMins) / 10) * 10 : 0;
      budgetLine = !bp ? '1日に使える時間を設定すると、今日のメニューの量がその時間に合います。'
        : `平日${k.w}分・土日${k.h}分で進めると、${bp.finishBy ? `一周は <b>${md(bp.finishBy)}ごろ</b>です。${bp.enough ? '目標に間に合います。' : k.over ? '' : short > 0 ? `間に合わせるには、<b>週にあと約${short}分</b> 必要です。` : '目標とほぼ同じです。'}`
          : '復習と用語カードで時間がいっぱいです。教材を進める時間を足しましょう。'}`;
    } else if (p.stage === 'A' && k.pastLeft && k.w && k.longLimited && k.longDays) {
      budgetLine = `過去問(1回 約150分)は、時間の取れる日に入れています。試験の2日前までにあと <b>${k.longDays}日</b>です。${k.longDays < k.pastLeft ? '足りない分は、40問ずつ2日に分けて進めましょう。' : ''}`;
    }
    const fit = p.stage === 'A' ? Study.suggestHtml() : '';
    const budgetHtml = budgetLine
      ? `<p class="pace-note pace-budget">${budgetLine} <button class="btn-text" data-open-plan>${k.w ? '時間を変更' : '時間を設定する'}</button></p>` : '';
    const steps = p.phases.map((ph, i) => {
      const from = i === 0 ? null : p.phases[i - 1].end;
      const what = (p.udemy
        ? ['教材を一周(Udemyの講義 + 一問一答)', '過去問を3日に1回 + 解説、新しいテーマ、弱点・計算ドリル。科目Bは分野を決めて、長文を週1問', '残りの過去問・模試で時間配分、要点をよく出る順に見直し、復習をゼロに', '選んだ分野の長文を毎日1問(科目Bの長文 → IPAの過去問)。試験の前に、科目Bの模試']
        : ['教材を読んで一問一答(全ユニットを一周)', '新しいテーマを1日1ユニット、本番レベル演習、週1回の模試(40問)。科目Bは分野を決めて、長文を週1問', '模試(80問・150分)で時間配分、要点をよく出る順に見直し、復習をゼロに', '選んだ分野の長文(科目Bの長文 → IPAの過去問)と午後演習を毎日1問。試験の前に、科目Bの模試'])[i];
      return `<li class="${i < p.phaseIdx ? 'is-done' : (i === p.phaseIdx ? 'is-now' : '')}">
          <b>${from ? `${md(new Date(from.getTime() + 86400000))}〜` : '〜'}${md(ph.end)} ${esc(ph.name)}</b><span>${what}</span></li>`;
    }).join('');
    return `
      <div class="pace-box" id="pace-box">
        <div class="pace-head">
          <h3 class="pace-title">ペースの目安</h3>
          <span class="pace-status ${status[0]}">${esc(status[1])}</span>
        </div>
        ${bar ? `<div class="pace-bar" role="img" aria-label="${bar.now.replace(/<[^>]+>/g, '')}(${bar.exp})">
          <span class="pace-fill" style="width:${bar.done}%"></span>
          <span class="pace-mark ${bar.mark > 80 ? 'at-end' : (bar.mark < 20 ? 'at-start' : '')}" style="left:${bar.mark}%"><i>${bar.exp}</i></span>
        </div>
        <p class="pace-now"><span>${bar.now}</span><span>${bar.goal}</span></p>
        ${bar.udemy ? `<p class="pace-note">${bar.udemy}</p>` : ''}` : ''}
        <div class="pace-grid">${items.map(([label, val, sub, late]) => `
          <div class="pace-item ${late ? 'is-late' : ''}"><p class="pi-label">${label}</p><p class="pi-val"><span class="nb">${val}</span>${sub ? `<span class="pi-sub">${sub}</span>` : ''}</p></div>`).join('')}
        </div>
        ${note || replan ? `<p class="pace-note">${note} ${replan}</p>` : ''}
        ${budgetHtml}${fit}
        <details class="pace-plan">
          <summary>試験日までの道のり</summary>
          <ol class="pace-steps">${steps}</ol>
        </details>
      </div>`;
  }

  // 申込みの案内(申込開始の3週間前から締切まで)
  function renderApply(p) {
    const a = p.apply;
    if (!a || !a.soon) return '';
    return `
      <div class="apply-line ${a.open && !a.done ? 'is-open' : ''}">
        <span class="pill ${a.done ? 'pill-ok' : 'pill-accent'}">${a.done ? '申込み済み' : '申込み'}</span>
        <span class="al-text">${esc(a.name)}の申込受付は <b>${p.jp(a.from)}〜${p.jp(a.to)}</b>。CBT方式なので、科目A(${p.jp(a.aRange[0])}〜${p.jp(a.aRange[1])})・科目B(${p.jp(a.bRange[0])}〜${p.jp(a.bRange[1])})の期間から、受けたい日の3日前までに会場と日時を予約します。</span>
        <span class="al-actions">
          <button class="btn-text" data-guide>流れと持ち物</button>
          <a class="plan-ipa" href="${Plan.IPA_URL}" target="_blank" rel="noopener">IPAで確認</a>
          <button class="btn-mini" id="apply-done" data-key="${esc(a.key)}" data-v="${a.done ? '0' : '1'}">${a.done ? '取り消す' : '申込み済みにする'}</button>
        </span>
        ${a.done ? '' : lastExamNote(p)}
      </div>`;
  }

  // この回が、いまの応用情報技術者試験の最後の回(経済産業省が 2026-12-22 に発表)
  const LAST_URL = 'https://www.meti.go.jp/press/2026/12/20261222001.html';
  function lastExamNote(p) {
    const sc = p.stage === 'done' ? null : Plan.scheduleOf(p.examStr);
    return sc && sc.last ? `<p class="last-exam"><b>いまの応用情報技術者試験は、${esc(sc.name)}が最後の回です。</b>2026年度で終わり、新しい試験に変わると発表されました(<a href="${LAST_URL}" target="_blank" rel="noopener">経済産業省の発表</a>)。「次の回」はないので、早めに申し込みましょう。</p>` : '';
  }

  // 計画の詳細(フェーズ・ペース・試験日の設定)。普段は閉じておく
  function renderPlanDetail(p, open) {
    const t0 = new Date(p.exam.getTime() - p.totalDays * 86400000).getTime();
    const t1 = p.examB.getTime();
    const pctNow = Math.max(0, Math.min(100, ((Date.now() - t0) / (t1 - t0)) * 100));
    const segs = p.phases.map((ph, i) => `
      <div class="phase-seg ${i === p.phaseIdx ? 'is-now' : ''} ${i < p.phaseIdx ? 'is-past' : ''}">
        <span class="ps-name">${i + 1}. ${esc(ph.name)}</span>
        <span class="ps-date">〜${p.jp(ph.end)}</span>
      </div>`).join('');
    return `
      <details class="plan-detail" ${open || planOpen ? 'open' : ''}>
        <summary>学習計画と試験日の設定</summary>
        <div class="plan-dates">
          <label class="plan-date"><span>科目A(旧午前)の受験日</span><input type="date" id="exam-date" value="${p.examStr}"></label>
          <label class="plan-date"><span>科目B(旧午後)の受験日</span><input type="date" id="exam-b-date" value="${p.examBStr}"></label>
        </div>
        <p class="plan-note">令和8年度からCBT方式です。科目Aと科目Bは別の期間に実施され、それぞれ期間内の空いている日時を予約して受験します。予約した日に合わせて設定してください。
          <a class="plan-ipa" href="${Plan.IPA_URL}" target="_blank" rel="noopener">試験日程を確認(IPA)</a></p>
        ${lastExamNote(p)}
        ${AP.udemy ? `<div class="plan-cal" id="plan-mode-box">
          <p class="pcal-title">学び方</p>
          <label class="pcal-time"><select id="plan-mode" aria-label="学び方">
            ${Object.entries(Order.MODES).map(([k, v]) => `<option value="${k}" ${Order.mode() === k ? 'selected' : ''}>${v}</option>`).join('')}
          </select></label>
          <p class="plan-note">${Order.active()
            ? 'Udemy講座の順に教材を並べ、演習期は本物の過去問を解いてから講座の解説で見直します。'
            : '教材(図解・例題つき)→ 一問一答 → 本番レベル演習 → 模擬試験の順に、このサイトだけで仕上げます。'}</p>
        </div>` : ''}
        <div class="plan-cal" id="plan-replan">
          <p class="pcal-title">計画の立て直し</p>
          <p class="plan-note">いまの進み具合(残り ${p.unitsRemaining}ユニット)と1日に使える時間から、基礎固め・演習期・仕上げの期間を決め直します。予定より遅れたり進んだりしたときに使ってください。${p.custom ? `いまの計画は ${p.jp(p.customFrom)} に立て直したものです。` : ''}</p>
          ${replanMsg ? `<p class="plan-msg" role="status">${esc(replanMsg)}</p>` : ''}
          <div class="pcal-row"><button class="btn btn-ghost" id="replan">今日から計画を立て直す</button></div>
        </div>
        <div class="phase-bar">${segs}
          <div class="phase-now" style="left:${pctNow}%"><span>今日</span></div>
        </div>
        <div class="plan-pace">
          <span class="pill">目標ペース</span> ${esc(p.paceLabel)} ・ 1日 約${p.recommended}問
          <button class="btn-mini" id="apply-pace" data-n="${nearestGoal(p.recommended)}">1日の目標に設定</button>
        </div>
        <div class="plan-cal" id="plan-budget">
          <p class="pcal-title">1日に使える時間</p>
          <p class="plan-note">設定すると、今日のメニューをその時間に収まる量にします(復習と用語カードは必ず入ります)。過去問や模試のような長い課題は、120分以上取れる日に回します。${p.speed.n
    ? `教材にかかる時間は、最近終えた${p.speed.n}ユニットの記録から、<b>標準の${p.speed.rate}倍</b>で見積もっています。` : ''}</p>
          <div class="pcal-row">
            ${[['weekday', '平日', [30, 45, 60, 90, 120, 180]], ['holiday', '土日', [60, 90, 120, 180, 240, 300]]].map(([kind, label, opts]) => {
              const cur = Plan.budgets()[kind];
              return `<label class="pcal-time">${label}
                <select data-budget="${kind}" aria-label="${label}に使える時間">
                  <option value="0" ${cur ? '' : 'selected'}>指定なし</option>
                  ${opts.map((m) => `<option value="${m}" ${cur === m ? 'selected' : ''}>${hours(m)}</option>`).join('')}
                </select></label>`;
            }).join('')}
          </div>
        </div>
        <div class="plan-cal">
          <p class="pcal-title">カレンダーに登録</p>
          <p class="plan-note">受験日・申込期間と、毎日の学習の時刻(通知つき)をスマホやPCのカレンダーに入れておくと、申込みの締切や毎日の学習を忘れません。受験日を予約したら、日付を設定してから登録してください。</p>
          <div class="pcal-row">
            <label class="pcal-time">毎日の学習 <input type="time" id="study-time" value="${esc(Cal.studyTime())}"></label>
            <button class="btn btn-ghost" id="cal-ics">カレンダーに追加(.ics)</button>
          </div>
          <p class="pcal-links">Googleカレンダーに追加: ${Cal.googleLinks().map((l) => `<a href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join(' ・ ')}</p>
        </div>
      </details>`;
  }

  // 目標セレクタ(10/20/30/50)のうち推奨値に最も近いもの
  function nearestGoal(n) {
    return [10, 20, 30, 50].reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
  }

  function runTask(act, id) {
    if (act === 'review') return Coach.startReview();
    if (act === 'unit' || act === 'trend') return openLesson(id);
    if (act === 'part') return id ? startPartExam(id) : App.navigate('practice');
    if (act === 'weak') return id ? Coach.startWeakDrill(id) : App.navigate('practice');
    if (act === 'drill') { App.navigate('practice'); return Drill.render(); }
    if (act === 'trace') { App.navigate('practice'); return Trace.start(id) || Trace.renderMenu(); }
    if (act === 'mock') return App.navigate('exam');
    if (act === 'pastredo') return PastNote.open(id, { focus: 'redo' });
    if (act === 'case') { App.navigate('practice'); return id ? Afternoon.start(id) : Afternoon.renderMenu(); }
    if (act === 'paper') { App.navigate('practice'); return Paper.start(id) || Afternoon.renderMenu({ focus: 'pm-papers' }); }
    if (act === 'redo') { App.navigate('practice'); return Redo.start(id); }
    if (act === 'mockb') return Paper.toMock(true);
    if (act === 'pmfields') { App.navigate('practice'); return Afternoon.renderMenu({ focus: 'pm-fields' }); }
    if (act === 'pmpast') { App.navigate('practice'); return Afternoon.renderMenu({ focus: 'pm-past', key: id }); }
    if (act === 'cards') return Cards.openToday();
    if (act === 'points') { Cards.open('points', 'rank', true); return App.show('cards'); }
    if (act === 'apply') return window.open(Plan.IPA_URL, '_blank', 'noopener');
    if (act === 'guide') return Guide.open();
    if (act === 'udemy') {
      udemyOpen = true;
      renderHome();
      const el = document.getElementById('udemy-progress');
      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior: 'smooth' });
    }
  }

  // ---------- 毎日の記録(連続学習・今日の解答数) ----------
  function renderDailyStrip() {
    const s = Store.streakInfo();
    const goalPct = Math.min(100, Math.round((s.todayCount / s.goal) * 100));
    const goalDone = s.todayCount >= s.goal;
    const time = Study.today();
    const goalOptions = [10, 20, 30, 50]
      .map((n) => `<option value="${n}" ${n === s.goal ? 'selected' : ''}>${n}問</option>`).join('');

    return `
      <div class="daily-strip">
        <div class="daily-card streak">
          <span class="daily-num">${s.current}<small>日</small></span>
          <span class="daily-label">連続学習${s.longest > s.current ? ` ・ 最長${s.longest}日` : ''}</span>
        </div>
        <div class="daily-card goal">
          <div class="daily-goal-head">
            <span class="daily-label">今日解いた問題</span>
            <select id="daily-goal" class="daily-goal-select" aria-label="1日の目標問題数">${goalOptions}</select>
          </div>
          <div class="daily-goal-bar"><div class="daily-goal-fill ${goalDone ? 'done' : ''}" style="width:${goalPct}%"></div></div>
          <span class="daily-goal-count"><span>${s.todayCount} / ${s.goal} 問${goalDone ? ' ・ 目標達成!' : ''}</span>${time >= 60 ? `<span id="daily-time">学習 ${Study.text(time)}</span>` : ''}</span>
        </div>
      </div>`;
  }

  // ユニット1つの行(パートのカードと「新しいテーマ」のカードで使う)。tag: 題名の下の説明の先頭に付ける札
  function unitRow(u, no, isNext, tag) {
    const cleared = Store.isUnitCleared(u.id);
    const st = Store.unitState(u.id);
    const pos = cleared ? null : Store.readPos(u.id);
    const test = cleared ? null : Stumble.unit(u); // 確認テストで、残っている問題
    return `
        <button class="unit-row ${cleared ? 'is-done' : ''} ${isNext ? 'is-next' : ''}" data-unit="${u.id}">
          <span class="unit-badge">${cleared ? IC.check : no}</span>
          <span class="unit-row-main">
            <span class="unit-row-title">${esc(u.title)}</span>${pos === null ? '' : ` <span class="read-tag">${pos < u.sections.length ? '読みかけ' : '読了・テスト前'}</span>`}<br>
            <span class="unit-row-sub">${tag || ''}<span class="nb">教材 約${u.minutes}分</span> + <span class="nb">一問一答${u.checks.length}問</span>${
              st && !cleared && !test.rest ? ` ・ 前回 ${st.best}/${st.total}` : ''}<span class="asked"><i> ・ </i>${u.fresh ? 'まだ出ていない論点' : `直近8回で<b>${Order.seenOf(u)}問</b>`}</span></span>
          </span>
          <span class="unit-row-cta">${cleared ? Mastery.mini(u) : test && test.rest ? `残り${test.left.length}問 →` : pos !== null ? '続きから →' : isNext ? '学習する →' : ''}</span>
        </button>`;
  }

  // 「新しいテーマ」のカード: 直近の試験に出て、基礎の教材になかった論点。基礎を一周したら開いておく
  function renderTrendCard(p) {
    const units = Order.trendUnits();
    if (!units.length) return '';
    const done = units.filter((u) => Store.isUnitCleared(u.id)).length;
    const next = p.late ? (Order.isTrend(p.nextUnit.id) ? p.nextUnit : null) : p.trend.now ? p.trend.next : null;
    const asked = units.reduce((n, u) => n + Order.seenOf(u), 0);
    const status = done === units.length ? '完了' : (next || done ? '学習中' : '');
    const list = (us) => us.map((u, i) => unitRow(u, i + 1, next && next.id === u.id, Field.tag(Order.partIdOf(u.id)))).join('');
    const fresh = Order.freshUnits();
    return `
      <details class="part-card trend-card" id="part-trend" data-part="trend" data-f="trend" ${next || openParts.has('trend') ? 'open' : ''}>
        <summary class="part-head">
          <span class="part-icon">新</span>
          <span class="part-head-main">
            <span class="part-name">新しいテーマ</span><br>
            <span class="part-desc">直近の試験に出て、基礎の教材にない論点</span>
          </span>
          <span class="part-meter">
            <span class="part-meter-label">${status ? `<span class="part-status">${status}</span> ` : ''}${done}/${units.length} ユニット</span>
            <span class="part-meter-bar"><span class="part-meter-fill" style="width:${Math.round((done / units.length) * 100)}%"></span></span>
          </span>
          <span class="part-chevron" aria-hidden="true"></span>
        </summary>
        <p class="trend-note">令和4〜7年度の8回(640問)を調べて、上の${Order.units().length}ユニットで扱っていなかった論点や、説明の足りなかった論点を集めました。合わせて${asked}問、1回の試験で約${Math.round(asked / 8)}問がここから出ています。基礎を一周したあとに、1日1ユニットを目安に進めましょう(先に読んでも構いません)。</p>
        <div class="unit-list">${list(units)}</div>
        ${fresh.length ? `<h4 class="trend-sub">2025〜2026年の新しい論点</h4>
        <p class="trend-note">最近始まった制度と、広まってきた技術です。直近8回の試験には出ていないので、上の${units.length}ユニットを終えたあと、時間のある日に読みましょう。</p>
        <div class="unit-list">${list(fresh)}</div>` : ''}
      </details>`;
  }

  // パートのカード(折りたたみ)。いま学習中のパートだけ最初から開く
  function renderPartCard(part, globalNext, open) {
    const units = Order.unitsOfPart(part.id);
    const prog = partProgress(part.id);
    const pct = prog.total ? Math.round((prog.done / prog.total) * 100) : 0;
    const nextUnit = globalNext && units.some((u) => u.id === globalNext.id) ? globalNext : null;

    const unitRows = units.map((u, i) => {
      const sec = Order.active() ? Order.sectionOf(u.id) : null;
      return unitRow(u, i + 1, nextUnit && nextUnit.id === u.id, sec ? `<span class="udemy-tag">Udemy §${sec.no}</span>` : '');
    }).join('');

    const qs = questionsOf(part.id);
    const examState = Store.partExamState(part.id);
    // 一度クリア済みなら、ユニット追加でロックに戻さない
    const accessible = prog.unlocked || !!examState;
    let examRow;
    if (!accessible) {
      const remain = prog.total - prog.done;
      examRow = `
        <div class="part-exam-row">
          <span class="unit-badge">${IC.lock}</span>
          <span class="part-exam-main">
            <span class="part-exam-title">本番レベル演習(${qs.length}問)</span><br>
            <span class="part-exam-sub">あと${remain}ユニットで解放されます</span>
          </span>
        </div>`;
    } else if (examState && examState.cleared) {
      examRow = `
        <button class="part-exam-row is-cleared" data-part="${part.id}">
          <span class="unit-badge">${IC.check}</span>
          <span class="part-exam-main">
            <span class="part-exam-title">本番レベル演習クリア済み!(ベスト ${examState.best}%)</span><br>
            <span class="part-exam-sub">もう一度挑戦して記録を更新しよう</span>
          </span>
        </button>`;
    } else {
      examRow = `
        <button class="part-exam-row is-unlocked" data-part="${part.id}">
          <span class="unit-badge">!</span>
          <span class="part-exam-main">
            <span class="part-exam-title">本番レベル演習が解放されました(${qs.length}問)</span><br>
            <span class="part-exam-sub">正答率60%以上でパートクリア${examState ? ` ・ 前回 ${examState.best}%` : ''}</span>
          </span>
        </button>`;
    }

    const status = prog.done === prog.total
      ? (examState && examState.cleared ? 'パートクリア' : '演習が解放')
      : (prog.done ? '学習中' : '');
    return `
      <details class="part-card" id="part-${part.id}" data-part="${part.id}" data-f="${part.id}" ${open ? 'open' : ''}>
        <summary class="part-head">
          <span class="part-icon">${part.icon}</span>
          <span class="part-head-main">
            <span class="part-name">${esc(part.name)}</span><br>
            <span class="part-desc">${esc(part.desc)}(本番で約${AP.examRange[part.id][1] - AP.examRange[part.id][0] + 1}問)</span>
          </span>
          <span class="part-meter">
            <span class="part-meter-label">${status ? `<span class="part-status">${status}</span> ` : ''}${prog.done}/${prog.total} ユニット</span>
            <span class="part-meter-bar"><span class="part-meter-fill" style="width:${pct}%"></span></span>
          </span>
          <span class="part-chevron" aria-hidden="true"></span>
        </summary>
        <div class="unit-list">${unitRows}${examRow}</div>
      </details>`;
  }

  // ---------- 教材(学習パート) ----------
  function findUnit(unitId) {
    for (const l of AP.lessons) {
      const u = l.units.find((x) => x.id === unitId);
      if (u) return { unit: u, part: partOf(l.partId) };
    }
    return null;
  }

  // secIdx を渡すと、その節まで移動して少しの間ハイライトする(検索結果や「教材で確認」から開いたとき)
  // ---------- 読みかけの位置 ----------
  // 教材から離れるとき(別の画面へ・アプリを閉じる)に、読んでいた節を記録し、次に開いたときに続きから読めるようにする
  // { id, sec: 記録する節(まだ読み進めていなければ null), at: いま画面の上のほうにある節, last: 最後のボタンが見えている }
  const READ_END = 999; // 最後まで読んだ印。節の数にはしない(あとから節が増えても、読み終えたままにする)
  let reading = null;
  let readTimer = null;
  function saveReading() {
    if (reading && reading.sec !== null) Store.setReadPos(reading.id, reading.sec);
  }
  function leaveLesson() {
    saveReading();
    reading = null;
    clearTimeout(readTimer);
    document.getElementById('read-bar').hidden = true;
  }
  // その節に少しとどまったら「読んでいる」とみなす(流し見で通り過ぎただけの節は数えない)
  function readingAt(change) {
    clearTimeout(readTimer);
    if (!reading) return;
    Object.assign(reading, change);
    const pos = reading.last ? READ_END : reading.at;
    if (pos === 0 || reading.sec === READ_END) return;
    readTimer = setTimeout(() => { if (reading) reading.sec = pos; }, 1200);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveReading(); });
  window.addEventListener('pagehide', saveReading);
  // 画面の上の細い帯: 教材全体のうち、いまどのあたりか
  let barTick = false;
  window.addEventListener('scroll', () => {
    const bar = document.getElementById('read-bar');
    if (bar.hidden || barTick) return;
    barTick = true;
    requestAnimationFrame(() => { barTick = false; paintReadBar(bar); });
  }, { passive: true });
  function paintReadBar(bar) {
    const paper = $lesson().querySelector('.lesson-paper');
    if (!paper) return;
    const r = paper.getBoundingClientRect(), room = r.height - window.innerHeight;
    bar.firstElementChild.style.width = `${room > 0 ? Math.min(100, Math.max(0, (-r.top / room) * 100)) : 0}%`;
  }

  // 節へ移動して、しばらく目印を付ける
  function jumpTo(i) {
    const sec = $lesson().querySelector(`#sec-${i}`);
    if (!sec) return;
    sec.classList.add('is-found');
    window.scrollTo(0, sec.getBoundingClientRect().top + window.scrollY - 80);
    setTimeout(() => sec.classList.remove('is-found'), 2400);
  }

  // 前回の続きへの案内(教材の先頭に出す)。st: 確認テストで残っている問題(js/stumble.js)
  function renderContinue(unit, half, cleared, st) {
    const pos = Store.readPos(unit.id), n = unit.sections.length;
    if (!half && st.rest) {
      return `<div class="read-box is-plan"><span>確認テストのうち、まだ解けていない問題が<b>${st.left.length}問</b>あります。${st.secs.length < n ? `<b>${st.secs.length}節(約${st.mins}分)</b>だけ読んで、` : '教材を読んで、'}解き直しましょう。${cleared ? '' : '全部正解できれば、ユニット完了です。'}</span>
        <span class="rb-btns">${st.secs.length < n ? '<button class="btn-mini" data-only>その節だけ読む →</button>' : ''}<button class="btn-mini" data-left>${st.left.length}問を解き直す</button></span></div>`;
    }
    if (pos === null && !half && !cleared) {
      return `<div class="read-box is-plan"><span><b>先に解く</b>こともできます。一問一答(${unit.checks.length}問)から始めて、間違えた節だけを読む方法です。知っている内容が多いときの近道になります。</span>
        <span class="rb-btns"><button class="btn-mini" data-check>先に解く →</button></span></div>`;
    }
    if (half) return `<div class="read-box"><span>確認テストを ${half.answered}問目まで解いています</span><button class="btn-mini" data-check>続き(${half.answered + 1}問目)へ →</button></div>`;
    if (pos === null || (pos >= n && cleared)) return '';
    if (pos >= n) return '<div class="read-box"><span>前回、最後まで読みました</span><button class="btn-mini" data-check>確認テストへ →</button></div>';
    return `<div class="read-box"><span>前回は「${esc(unit.sections[pos].h)}」まで読みました</span><button class="btn-mini" id="read-resume" data-pos="${pos}">続きから読む →</button></div>`;
  }

  // 前後のユニット(学習する順)
  function renderPager(unit) {
    const all = Order.isTrend(unit.id) ? [...Order.trendUnits(), ...Order.freshUnits()] : Order.units(), i = all.findIndex((u) => u.id === unit.id);
    const link = (u, cls, label) => (u ? `<button class="${cls}" data-unit="${u.id}"><small>${label}</small><span>${esc(u.title)}</span></button>` : '<span></span>');
    return `<nav class="lesson-pager" aria-label="前後のユニット">${link(all[i - 1], 'lp-prev', '← 前のユニット')}${link(all[i + 1], 'lp-next', '次のユニット →')}</nav>`;
  }

  // where: 節の番号なら、その節から見せる(検索結果や「教材で確認」から)。'left' なら、確認テストで残った問題の節だけを出す
  function openLesson(unitId, where) {
    const found = findUnit(unitId);
    if (!found) return;
    leaveLesson(); // 別のユニットを読んでいたら、その位置を記録しておく
    const secIdx = Number.isInteger(where) ? where : null;
    if (secIdx !== null) setTimeout(() => jumpTo(secIdx), 0);
    const { unit, part } = found;
    const st = Stumble.unit(unit);
    const only = where === 'left' && st.secs.length && st.secs.length < unit.sections.length ? st.secs : null; // どの節にも残っていれば、いつもの教材を出す
    const shown = unit.sections.map((sec, i) => ({ sec, i })).filter((x) => !only || only.includes(x.i));
    const cleared = Store.isUnitCleared(unit.id);
    const trend = Order.isTrend(unit.id);
    const place = trend ? `新しいテーマ(${part.name})` : part.name;
    const half = Quiz.partials().find((x) => x.id === `check:${unit.id}` && x.answered < x.total); // 途中の確認テスト
    Nav.at(`lesson/${unit.id}${only ? '/left' : ''}`, unit.title);
    const mark = KeyTerm.marker(unit); // 段落の中の大事な言葉に印を付ける
    // 本文を読み終えたあとのボタン。残っている問題があれば、まずそれだけを解き直す
    const goTest = half ? `確認テストの続き(${half.answered + 1}問目)へ →` : '確認テストへ →';
    const goLeft = `残りの${st.left.length}問を解き直す →`;
    // 目次。一部の節だけを出すときも、番号は教材のままにする
    const toc = `<ol>${shown.map((x, k) => `<li${only ? skip(shown, k, 'toc') : ''}><button data-sec="${x.i}">${esc(x.sec.h)}</button></li>`).join('')}</ol>`;

    // 広い画面(PC)では、左に目次(読んでいる節に印が付く)、右に本文を並べる。狭い画面では目次は本文の中にだけ出す
    $lesson().innerHTML = `
      <div class="crumb"><button data-home>学習マップ</button> › ${esc(place)}<span class="crumb-here"> › ${esc(unit.title)}</span></div>
      <div class="lesson-layout" data-f="${part.id}">
      <aside class="lesson-side" aria-label="このユニットの目次">
        <p class="ls-part">${esc(place)}</p>
        <p class="ls-title">${esc(unit.title)}</p>
        ${toc.replace('<ol>', '<ol class="ls-toc">')}
        ${st.rest && !half ? `<button class="btn btn-primary ls-check" data-left>${goLeft}</button>` : `<button class="btn btn-primary ls-check" data-check>${goTest.replace('確認テストの続き', 'テストの続き')}</button>`}
        <p class="ls-meta">読了目安 約${unit.minutes}分 ・ ${unit.checks.length}問</p>
      </aside>
      <article class="lesson-paper">
        <span class="lesson-part-tag">${esc(place)}</span>
        <h2 class="lesson-title">${esc(unit.title)}</h2>
        <p class="lesson-meta">${[`読了目安 約${unit.minutes}分`, `確認テスト ${unit.checks.length}問(80%で合格)`, unit.fresh ? '直近8回には出ていない、新しい論点' : `直近8回の試験で${Order.seenOf(unit)}問`]
          .concat(cleared ? '完了済み' : []).map((x) => `<span class="nb">${x}</span>`).join(' ・ ')}</p>
        ${only ? `<div class="read-box is-plan"><span>まだ解けていない${st.left.length}問の節だけを出しています(${unit.sections.length}節のうち${only.length}節・約${st.mins}分)。</span>
          <span class="rb-btns"><button class="btn-mini" data-whole>すべての節を出す</button></span></div>` : secIdx === null ? renderContinue(unit, half, cleared, st) : ''}
        ${unit.story && !only ? `<div class="story-box"><p class="sb-label">たとえると…</p><p>${esc(unit.story)}</p></div>` : ''}
        ${!only && Order.active() && Order.sectionOf(unit.id) ? `
        <div class="udemy-banner">
          <span class="udemy-tag">Udemy §${Order.sectionOf(unit.id).no}</span>
          <span>講座のセクション${Order.sectionOf(unit.id).no}「${esc(Order.sectionOf(unit.id).title)}」に対応しています。講義を見たあとなら、ここは<b>図解・例題・要点まとめ</b>を確認して、一問一答へ進めばOKです。</span>
        </div>` : ''}
        <nav class="lesson-toc" aria-label="このユニットの目次">
          <p class="toc-label">${only ? '読む節' : 'このユニットで学ぶこと'}</p>
          ${toc}
        </nav>
        ${shown.map((x, k) => renderSection(x.sec, x.i, unit.id, mark, only && { step: skip(shown, k, 'sec'), left: st.left.filter((c) => (Order.sectionOfQ(c.qid) || { i: 0 }).i === x.i) })).join('')}
        ${only ? '' : `${renderSummary(unit)}
        <div class="lesson-pairs" id="lesson-pairs"></div>`}
        <div class="lesson-cta">
          ${st.rest && !half ? `<p>読み終えたら、残りの問題を解き直しましょう。${cleared ? '' : '<br>全部正解できれば、ユニット完了です。'}</p>
          <div class="btn-row"><button class="btn btn-primary" id="lesson-to-check" data-left>${goLeft}</button><button class="btn btn-ghost" data-check>確認テスト(${unit.checks.length}問)をはじめから</button></div>`
    : `<p>読み終えたら、一問一答で理解をチェックしましょう。<br>${Math.ceil(unit.checks.length * (AP.PASS_RATE))}問以上の正解でユニット完了です。</p>
          <button class="btn btn-primary" id="lesson-to-check" data-check>${goTest}</button>`}
        </div>
        ${renderPager(unit)}
      </article>
      </div>`;

    $lesson().querySelector('[data-home]').addEventListener('click', App.goHome);
    $lesson().querySelectorAll('.lesson-toc [data-sec], .lesson-side [data-sec]').forEach((b) => {
      b.addEventListener('click', () => {
        const el = document.getElementById(`sec-${b.dataset.sec}`);
        if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 80, behavior: 'smooth' });
      });
    });
    $lesson().querySelectorAll('[data-check]').forEach((b) => b.addEventListener('click', () => startCheck(unit)));
    $lesson().querySelectorAll('[data-left]').forEach((b) => b.addEventListener('click', () => { endReading(unit); Quiz.open('left', unit.id); }));
    $lesson().querySelectorAll('[data-only]').forEach((b) => b.addEventListener('click', () => openLesson(unit.id, 'left')));
    $lesson().querySelectorAll('[data-whole]').forEach((b) => b.addEventListener('click', () => openLesson(unit.id)));
    $lesson().querySelectorAll('[data-trace]').forEach((b) => b.addEventListener('click', () => { App.navigate('practice'); Trace.start(b.dataset.trace); window.scrollTo(0, 0); }));
    const resume = document.getElementById('read-resume');
    if (resume) resume.addEventListener('click', () => jumpTo(Number(resume.dataset.pos)));
    $lesson().querySelectorAll('.lesson-pager [data-unit]').forEach((b) => b.addEventListener('click', () => openLesson(b.dataset.unit)));
    bindSummary(unit);
    ArtPlayer.init($lesson());
    Widgets.init($lesson());
    if (!only) Pairs.fill(document.getElementById('lesson-pairs'), unit.id);
    App.show('lesson');
    window.scrollTo(0, 0);
    markWideTables($lesson());
    // 検索や「教材で確認」から節を指定して開いたとき・一部の節だけを読むときは、読みかけの位置は変えない
    if (secIdx === null && !only) reading = { id: unit.id, sec: null, at: 0, last: false };
    const bar = document.getElementById('read-bar');
    bar.dataset.f = part.id;
    bar.hidden = false;
    paintReadBar(bar);
    watchSections();
  }

  // いま読んでいる節(画面の上のほうに来た節)に、横の目次で印を付け、読みかけの位置として覚える
  let sectionSpy = null, endSpy = null;
  function watchSections() {
    if (sectionSpy) sectionSpy.disconnect();
    sectionSpy = null;
    const links = [...$lesson().querySelectorAll('.lesson-side [data-sec]')];
    const mark = (i) => links.forEach((b) => {
      const on = b.dataset.sec === String(i);
      b.classList.toggle('is-current', on);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    const at = (i) => { mark(i); readingAt({ at: i }); };
    mark(0);
    if (!links.length || !('IntersectionObserver' in window)) return;
    sectionSpy = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) at(Number(e.target.id.replace('sec-', ''))); });
    }, { rootMargin: '-90px 0px -60% 0px' });
    $lesson().querySelectorAll('.lesson-section').forEach((s) => sectionSpy.observe(s));
    // 最後(確認テストへのボタン)まで来たら、読み終えたとみなす
    if (endSpy) endSpy.disconnect();
    endSpy = new IntersectionObserver((entries) => readingAt({ last: entries[entries.length - 1].isIntersecting }));
    endSpy.observe($lesson().querySelector('.lesson-cta'));
  }

  // 短い言葉のマスは、スマホでも途中で折り返さない(nw)
  const isShort = (c) => [...String(c)].length <= 8 && !String(c).includes('\n');
  // 文章の多い表は、スマホの幅では1行に数文字しか入らないので、1行ずつのカードに並べ替える。
  // 必要な幅(全角の文字数)は、長いマスを3行に折り返すものとして見積もる。数字や記号を見比べる表は、そのままにする
  const PHONE_CHARS = 23.4;
  function needsStack(t) {
    if (t.stack || !t.head[0]) return !!t.stack;
    const width = (line) => [...line].reduce((n, c) => n + (c < '\x7f' ? 0.55 : 1), 0);
    const cell = (c) => Math.max(...String(c).split('\n').map((l) => (isShort(l) ? width(l) : Math.max(6, width(l) / 3))));
    const need = t.head.reduce((sum, h, i) => sum + 1.25 + Math.max(...[h, ...t.rows.map((r) => r[i] || '')].map(cell)), 0);
    const rest = t.rows.flatMap((r) => r.slice(1));
    return need > PHONE_CHARS && rest.filter((c) => !isShort(c)).length >= rest.length / 3;
  }

  function renderTable(t) {
    const nw = (c) => (isShort(c) ? ' class="nw"' : '');
    return `${t.cap ? `<p class="lesson-table-cap">${esc(t.cap)}</p>` : ''}
      <div class="lesson-table-wrap"><table class="lesson-table ${needsStack(t) ? 'is-stack' : ''}">
        <thead><tr>${t.head.map((h) => `<th${nw(h)}>${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${t.rows.map((r) => `<tr>${r.map((c, i) => `<td${nw(c)} data-label="${esc(t.head[i] || '')}">${c === '' ? '' : `<span>${esc(c).replace(/\n/g, '<br>')}</span>`}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>`;
  }

  // 画面の幅に収まらない表には、横にずらせることを添える
  function markWideTables(root) {
    root.querySelectorAll('.lesson-table-wrap').forEach((w) => {
      if (w.scrollWidth > w.clientWidth + 4) w.insertAdjacentHTML('afterend', '<p class="table-pan" aria-hidden="true">← 横にずらして見られます →</p>');
    });
  }

  // 例題: 問題だけを見せ、考えてから答えを開く
  function renderExample(ex) {
    return `<div class="example-box">
        <p class="example-label">例題</p>
        <p class="example-q">${Wrap.keep(esc(ex.q))}</p>
        <details>
          <summary>考えてから、解き方と答えを見る</summary>
          ${ex.steps ? `<ol class="example-steps">${ex.steps.map((s) => `<li>${Wrap.keep(esc(s))}</li>`).join('')}</ol>` : ''}
          <p class="example-a"><span>答え</span>${Wrap.keep(esc(ex.a))}</p>
        </details>
      </div>`;
  }

  // 要点のまとめ(確認テストの直前に、POINTだけを見直す)
  function renderSummary(unit) {
    const pts = unit.sections.flatMap((sec) => sec.points || []);
    if (!pts.length) return '';
    return `
      <details class="lesson-summary">
        <summary>このユニットの要点をまとめて見直す(${pts.length}個)</summary>
        <div class="ls-tools"><button class="btn-mini" id="ls-quiz" aria-pressed="false">隠して思い出す</button><span id="ls-note"></span></div>
        <div id="ls-points">${Notes.unitPoints(unit)}</div>
      </details>`;
  }
  function bindSummary(unit) {
    const btn = document.getElementById('ls-quiz'), box = document.getElementById('ls-points');
    if (!btn) return;
    Notes.bindPoints(box);
    btn.addEventListener('click', () => {
      const on = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(on));
      btn.textContent = on ? '答えをすべて表示' : '隠して思い出す';
      document.getElementById('ls-note').textContent = on ? '思い出してから押すと、答えが見えます。☆ を付けた要点は、暗記タブの「要点まとめ」でまとめて見直せます。' : '';
      box.innerHTML = Notes.unitPoints(unit, on);
    });
  }

  // 本文の描画。1行が1段落。「・」で始まる行が続くところは箇条書き、①②…で始まる行が続くところは手順の並びにする。
  // 箇条書きの「用語: 説明」は用語を太字にする(本文の文字列は検索や関連づけにもそのまま使うので、記号は増やさない)
  const STEP_RE = /^[\u2460-\u2473]/; // ①〜⑳
  function listItem(text) {
    const m = text.match(/^([^:：。]{1,32})(: |：)/);
    return Wrap.keep(m ? `<b>${esc(m[1])}</b>${m[2]}${esc(text.slice(m[0].length))}` : esc(text));
  }
  function renderBody(body, mark) {
    let html = '', open = null;
    const close = () => { if (open) html += `</${open}>`; open = null; };
    body.split('\n').filter(Boolean).forEach((line) => {
      const kind = line.startsWith('・') ? 'ul' : STEP_RE.test(line) ? 'ol' : null;
      if (kind !== open) {
        close();
        if (kind) html += kind === 'ul' ? '<ul class="lesson-list">' : '<ol class="lesson-list lesson-steps">';
        open = kind;
      }
      if (kind === 'ul') html += `<li>${listItem(line.slice(1).trim())}</li>`;
      else if (kind === 'ol') html += `<li><span class="step-no">${line[0]}</span><span>${listItem(line.slice(1).trim())}</span></li>`;
      else html += `<p>${Wrap.keep(mark(line))}</p>`;
    });
    close();
    return html;
  }

  // その節の論点が出た回。見出しのすぐ下では数だけを見せ、押すと回の一覧が開く(リンクが何行も並んで、本文の邪魔をしないように)。
  // 回を押すと、過去問道場(応用情報技術者試験ドットコム)の、その問題と解説のページを開く
  function renderSeen(sec) {
    const tags = Order.tagsOf(sec);
    if (!tags.length) return '';
    const links = tags.map((x) => {
      const [id, no] = x.split('-');
      const name = `${{ r: '令和', h: '平成' }[id[0]]}${Number(id.slice(1, 3))}年${{ a: '秋', s: '春', o: '10月' }[id[3]]} 問${no}`;
      return `<a href="${PastNote.qUrl(id, no)}" target="_blank" rel="noopener">${name}</a>`;
    });
    return `<details class="sec-seen"><summary>直近8回で<b>${tags.length}問</b>出た</summary><p>${links.join('')}</p></details>`;
  }

  // 一部の節だけを出すとき、飛ばした節の分だけ番号を進める(教材の番号のままにする)
  const skip = (list, k, counter) => ` style="counter-increment: ${counter} ${list[k].i - (k ? list[k - 1].i : -1)}"`;
  // some: 確認テストで残った問題の節だけを読むとき。{ step: 番号の進め方, left: この節で、まだ解けていない問題 }
  function renderSection(sec, i, unitId, mark, some) {
    const paras = renderBody(sec.body, mark);
    const code = sec.code ? `<pre class="lesson-code">${esc(sec.code)}</pre>` : '';
    const tables = (sec.tables || (sec.table ? [sec.table] : [])).map(renderTable).join('');
    const example = sec.example ? renderExample(sec.example) : '';
    const points = sec.points
      ? `<div class="points-box"><p class="points-label">POINT</p>
           <ul>${sec.points.map((p) => `<li>${Wrap.keep(esc(p))}</li>`).join('')}</ul></div>`
      : '';
    const art = [].concat(sec.art || []).map((id) => ArtPlayer.figureHtml(id)).join(''); // 図は1つの節に複数でもよい
    const widget = sec.widget ? Widgets.html(sec.widget) : '';
    // どの問いに答えられればよいかを、先に見せる(答えを探しながら読めるように)
    const aim = some && some.left.length ? `<div class="sec-aim"><p>読んだあとに、答えられるようにする問題</p><ul>${some.left.map((q) => `<li>${esc(q.q)}</li>`).join('')}</ul></div>` : '';
    return `<section class="lesson-section" id="sec-${i}"${some ? some.step : ''}><h3>${esc(sec.h)}</h3>${renderSeen(sec)}${aim}${paras}${code}${art}${widget}${Trace.linksFor(unitId, i)}${tables}${example}${points}</section>`;
  }

  // ---------- ユニット確認テスト ----------
  // 途中で離れていたら、続きの問題から始める
  function startCheck(unit) {
    endReading(unit);
    Quiz.open('check', unit.id);
  }
  // テストへ進んだら、読みかけの案内は要らない(残った問題があれば、その節だけを案内する)
  function endReading(unit) {
    reading = null;
    if (Store.readPos(unit.id) !== null) Store.setReadPos(unit.id, null);
  }
  // 次のユニットへのボタン。同じまとまり(基礎 / 新しいテーマ)の残りを先に。基礎が終わったら「新しいテーマ」へ。まだ出ていない新しい論点は最後。
  // よく出る順に進めているときは、その順の次
  function toNext(unit) {
    const { late } = Plan.compute();
    const left = (list) => list.find((u) => !Store.isUnitCleared(u.id));
    const [a, b] = Order.isTrend(unit.id) ? [Order.trendUnits(), Order.units()] : [Order.units(), Order.trendUnits()];
    const next = (late && late.picks.find((u) => u.id !== unit.id)) || (unit.fresh && left(Order.freshUnits())) || left(a) || left(b) || left(Order.freshUnits());
    if (!next) return [];
    const now = Order.active() ? Order.sectionOf(unit.id) : null;
    const sec = Order.active() && !late ? Order.sectionOf(next.id) : null;
    // 講座の次のセクションに進む場合は、先に講義を見るよう案内する
    const label = sec && (!now || sec.no !== now.no)
      ? `次へ: Udemy §${sec.no}「${sec.title}」→ ${next.title}`
      : `次のユニットへ: ${next.title} →`;
    return [{ label, primary: true, fn: () => openLesson(next.id) }];
  }
  // 残った問題の節だけを読むボタン。どの節にも残っていれば、教材をはじめから
  function toRead(unit) {
    const st = Stumble.unit(unit), part = st.secs.length < unit.sections.length;
    return [{ label: part ? `間違えた節だけ読む(${st.secs.length}節・約${st.mins}分)` : '教材を読む', primary: true, fn: () => openLesson(unit.id, part ? 'left' : undefined) }];
  }
  Quiz.register('check', (unitId, questions) => {
    const { unit, part } = findUnit(unitId);
    return {
      title: `一問一答: ${unit.title}`,
      questions: questions || unit.checks.map((c) => Object.assign({ partId: part.id }, c)),
      resume: { kind: 'check', arg: unit.id },
      mode: 'check',
      passRate: AP.PASS_RATE,
      passLabel: (r) => (r.pass ? 'CLEAR!' : `あと ${Stumble.unit(unit).left.length}問`),
      backLabel: '学習マップへ',
      onBack: App.goHome,
      unitId: unit.id,
      retryWrong: () => Quiz.open('left', unit.id),
      resultNote: (r) => (r.pass
        ? 'ユニット完了です。ここで解いた問題は、忘れかけた頃に「今日の復習」で出題されます。'
        : `1回で合格するラインは${Math.round(AP.PASS_RATE * 100)}%です。間違えた節だけを読んで、その問題を解き直しましょう。すべて正解できれば、ユニット完了です。`),
      nextActions: (r) => (r.pass ? toNext(unit) : toRead(unit)),
      onFinish: (r) => {
        Store.setUnitResult(unit.id, r.score, r.total, r.pass);
        Store.addHistory({ kind: '一問一答', label: unit.title, score: r.score, total: r.total, pass: r.pass });
      },
    };
  });
  // 確認テストで残った問題だけを解き直す。すべて正解できれば、ユニットは完了になる(js/stumble.js の settle)
  Quiz.register('left', (unitId, questions) => {
    const { unit } = findUnit(unitId);
    const n = () => Stumble.unit(unit).left.length;
    const before = Store.isUnitCleared(unit.id); // もう完了しているユニットの、残りの問題
    return {
      title: `解き直し: ${unit.title}`,
      questions: questions || Quiz.shuffle(Stumble.unit(unit).left),
      resume: { kind: 'left', arg: unit.id },
      mode: 'check',
      passRate: 1,
      passLabel: (r) => (r.pass ? 'CLEAR!' : `あと ${n()}問`),
      backLabel: '学習マップへ',
      onBack: App.goHome,
      unitId: unit.id,
      retryWrong: () => Quiz.open('left', unit.id),
      resultNote: (r) => (r.pass
        ? `${before ? '残っていた問題を、すべて解けました。' : 'ユニット完了です。'}解き直した問題は、日をあけて「今日の復習」でもう一度出題されます。`
        : `あと${n()}問です。その節をもう一度読んでから、解き直しましょう。`),
      nextActions: (r) => (r.pass ? toNext(unit) : toRead(unit)),
      onFinish: (r) => Store.addHistory({ kind: '復習', label: `${unit.title} 残り${r.total}問`, score: r.score, total: r.total, pass: r.pass }),
    };
  });

  // ---------- パート別 本番レベル演習 ----------
  // 本番レベル演習: 最近解いていない問題から最大20問(何度挑戦しても、同じ問題ばかりにならない)
  const PART_EXAM_MAX = 20;
  const startPartExam = (partId) => Quiz.open('part', partId);
  Quiz.register('part', (partId, questions) => {
    const part = partOf(partId);
    const pool = Quiz.shuffle(questionsOf(partId)).sort((a, b) => Store.lastSeen(a.qid) - Store.lastSeen(b.qid));
    return {
      title: `本番レベル演習: ${part.name}`,
      questions: questions || Quiz.shuffle(pool.slice(0, PART_EXAM_MAX)),
      resume: { kind: 'part', arg: partId },
      mode: 'practice',
      passRate: 0.6,
      reshuffleOnRetry: true,
      backLabel: '学習マップへ',
      onBack: App.goHome,
      resultNote: (r) => (r.pass
        ? `${part.name}パート クリア!本試験の合格ライン(60%)を超えました。`
        : '合格ラインは本試験と同じ60%です。見直して再挑戦しましょう。'),
      onFinish: (r) => {
        Store.setPartExamResult(partId, r.percent, r.pass);
        Store.logAct('part');
        Store.addHistory({ kind: '本番レベル演習', label: part.name, score: r.score, total: r.total, pass: r.pass });
      },
    };
  });

  return { renderHome, openLesson, leaveLesson, has: (unitId) => !!findUnit(unitId), runTask };
})();
