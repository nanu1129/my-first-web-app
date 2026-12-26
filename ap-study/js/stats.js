// 学習記録・弱点分析
const Stats = (() => {
  const $view = () => document.getElementById('view-stats');

  // ---- 合格予測モデル(科目A・旧午前のシミュレーション) ----
  // 教材が各分野の問題をカバーする割合 = 直近8回の問題のうち、基礎の教材で教えている論点の割合。
  // 「新しいテーマ」のユニットを終えると増える。増える分 = その論点が出た割合 × 同じ論点がまた出る見込み(半分)
  const REPEAT = 0.5;
  const coverage = (p) => Math.min(0.9, Order.baseShare(p.id) + REPEAT * Order.trendShare(p.id));

  // 分野ごとの期待正解数を計算して合計スコア(100点満点)を返す
  function forecast(answers) {
    const parts = AP.parts.map((p) => {
      const n = Math.round((AP.examWeights[p.id] || 0) * 80); // 本試験での出題数
      const a = answers[p.id] || { correct: 0, total: 0 };
      // 実測正答率。データが少ない分野は「勘(25%)」寄りに控えめに見積もる
      const acc = (a.correct + 1) / (a.total + 4);
      const cov = coverage(p);
      // 未収録論点は 勘25% + 実力に応じた上積み
      const unc = 0.25 + 0.125 * acc;
      const expected = n * (cov * acc + (1 - cov) * unc);
      return { part: p, n, expected, acc, samples: a.total };
    });
    const totalExpected = parts.reduce((s, x) => s + x.expected, 0);
    const score = Math.round((totalExpected / 80) * 100);
    return { parts, score };
  }

  function forecastComment(score, totalAnswers) {
    if (totalAnswers < 20) return 'まだ解答データが少ないので、精度は低めの参考値です。学習を進めるほど正確になります。';
    if (score >= 70) return '安全圏が見えてきました。模試で時間配分も仕上げていこう。';
    if (score >= 60) return '合格ライン前後です。復習リストの取りこぼしを減らして安全圏へ。';
    if (score >= 50) return 'あと少しで合格圏。正答率の低い分野を教材から復習してみよう。';
    return 'まだ伸びしろたっぷり。学習マップを順番に進めていこう。';
  }

  // 本物の過去問の記録: 直近3回の平均など
  function pastSummary() {
    const recs = Store.pastExams();
    if (!recs.length) return null;
    const recent = recs.slice(-3);
    const avg = Math.round(recent.reduce((n, r) => n + r.score / r.total, 0) / recent.length * 100);
    return { recs, recent, avg };
  }
  const examName = (id) => ((AP.pastExamList || []).find((e) => e.id === id) || { name: id }).name;

  function pastPanel() {
    const sum = pastSummary();
    const done = new Set(Store.pastExams().map((r) => r.id));
    const firstTodo = (AP.pastExamList || []).find((e) => !done.has(e.id));
    const verdict = !sum ? '' : sum.avg >= 70 ? '合格ラインを余裕をもって超えています。この調子で本番まで維持しよう。'
      : sum.avg >= 60 ? '合格ライン(60%)を超えています。間違えた問題の解説を見直して、安定させよう。'
        : `合格ラインまであと${Math.ceil(0.6 * 80 - sum.avg * 0.8)}問ほど。間違えた問題の分野を、弱点ドリルと教材で補強しよう。`;
    // 間違い直しノート: 解き直しの残りと、印を付けた回をまとめた分野別の正答率
    const ns = PastNote.summary();
    const redoOf = new Map((AP.pastExamList || []).map((e) => [e.id, Store.pastNote(e.id).wrong.length]));
    const noteBox = `
        <div class="past-note">
          <div class="past-note-main">
            <b>間違い直しノート</b>
            <span>${ns.redo.left ? `解き直しが <b>${ns.redo.left}問</b> 残っています(${ns.redo.exams}回分)。` : '間違えた問題の番号に印を付けると、得点と分野別の内訳が分かり、解き直しリストができます。'}</span>
          </div>
          <button class="btn btn-ghost" id="past-note-open">${ns.redo.left ? '解き直す' : 'ノートを開く'} →</button>
        </div>`;
    const top = PastNote.topics().slice(0, 3);
    const topicBox = !top.length ? '' : `
        <div class="past-areas" id="past-topics">
          <p class="past-areas-h">先に読み直す教材<small>間違えた論点のうち、間違いの多いもの・よく出るもの</small></p>
          ${PastNote.topicList(top)}
        </div>`;
    const areaBox = !ns.times ? '' : `
        <div class="past-areas">
          <p class="past-areas-h">分野別の正答率<small>ノートを付けた${ns.times}回分</small></p>
          <div class="acc-bars">${ns.areas.map((a) => `
            <div class="acc-row">
              <span class="acc-name">${a.name}</span>
              <span class="acc-bar"><span class="acc-fill ${a.pct >= 60 ? 'is-good' : 'is-weak'}" style="width:${a.pct}%"></span><span class="acc-pass"></span></span>
              <span class="acc-val"><b>${a.pct}%</b> <small>${a.ok}/${a.n}</small></span>
            </div>`).join('')}</div>
          <div class="pn-fields">${ns.fields.map((f) => `<span class="pn-field ${f.pct < 60 ? 'is-weak' : ''}">${f.name} <b>${f.pct}%</b></span>`).join('')}</div>
          <p class="pn-foot">テクノロジ系の内訳は、問題番号から分けた目安です。${ns.weak ? `いちばん落としているのは「${ns.weak.name}」です。` : ''}</p>
        </div>`;
    // 広い画面では、記録(左)と、分野別の正答率・読み直す教材(右)を並べる
    const side = (sum ? areaBox : '') + topicBox;
    return `
      <div class="panel ${side ? 'is-wide' : ''}" id="past-panel">
        <h3>本物の過去問(IPA)の得点</h3>
        <p class="panel-note">IPAが公開している科目A(旧午前)の過去問題を、本番と同じ150分で解いた結果を記録します。本物の過去問の得点は、実力のいちばん確かな目安です。
          <a href="${Plan.PAST_URL}" target="_blank" rel="noopener">IPAの過去問題</a></p>
        <div class="${side ? 'past-cols' : ''}"><div>
        <form class="past-form" id="past-form">
          <select id="past-id" aria-label="過去問の回">
            ${(AP.pastExamList || []).map((e) => `<option value="${e.id}" ${firstTodo && firstTodo.id === e.id ? 'selected' : ''}>${esc(e.name)}${done.has(e.id) ? '(記録済み)' : ''}</option>`).join('')}
          </select>
          <label class="past-score"><input type="number" id="past-score" min="0" max="80" inputmode="numeric" placeholder="正解数" required> / 80問</label>
          <button class="btn btn-primary" type="submit">記録する</button>
        </form>
        ${noteBox}
        ${sum ? `
          <div class="acc-bars past-bars">${sum.recs.map((r) => {
            const pct = Math.round((r.score / r.total) * 100);
            return `
            <div class="acc-row past-row">
              <button class="acc-name past-name" data-note="${r.id}" aria-label="${esc(examName(r.id))}の間違い直しノートを開く">${esc(examName(r.id))}${redoOf.get(r.id) ? `<small>解き直し 残り${redoOf.get(r.id)}問</small>` : ''}</button>
              <span class="acc-bar"><span class="acc-fill ${pct >= 60 ? 'is-good' : 'is-weak'}" style="width:${pct}%"></span><span class="acc-pass"></span></span>
              <span class="acc-val"><b>${pct}%</b> <small>${r.score}/${r.total}</small></span>
              <button class="past-del" data-del="${r.id}" aria-label="${esc(examName(r.id))}の記録を削除">×</button>
            </div>`;
          }).join('')}</div>
          <p class="past-summary">直近${sum.recent.length}回の平均 <b class="${sum.avg >= 60 ? 'ok' : 'ng'}">${sum.avg}%</b>(合格ライン60%)<br><span>${verdict}</span></p>`
          : '<p class="chart-empty">まだ記録がありません。12月ごろから、1回分(80問)ずつ解いて記録していきましょう。</p>'}
        </div>${side ? `<div class="past-side">${side}</div>` : ''}</div>
      </div>`;
  }

  // 科目B(午後)の本番の長さの問題: 科目Bの長文(このサイト)と、IPAの過去問の、分野別の平均。解くところは「実践 › 午後演習」。
  // 解く分野を決めるか、1問でも解くと表示する(基礎固めの時期に、まだ使わない欄を増やさない)
  function pmPanel() {
    const noOf = (id) => (AP.pmFields || []).find((f) => f.id === id).no;
    const papers = AP.papers.map((x) => ({ no: noOf(x.fieldId), st: Store.caseState(x.id) })).filter((x) => x.st).map((x) => ({ no: x.no, score: x.st.best }));
    const recs = papers.concat(Store.pmExams().map((r) => ({ no: Number(r.id.split('-')[1]), score: r.score })));
    const chosen = Plan.pmChosen();
    if (!recs.length && !chosen.length) return '';
    const ofField = (f) => recs.filter((r) => r.no === f.no);
    const fields = (AP.pmFields || []).filter((f) => f.required || chosen.includes(f.id) || ofField(f).length);
    const avgOf = (list) => Math.round(list.reduce((n, r) => n + r.score, 0) / list.length);
    const rows = fields.map((f) => {
      const mine = ofField(f);
      const avg = mine.length ? avgOf(mine) : null;
      return `
        <div class="acc-row">
          <span class="acc-name">問${f.no} ${esc(f.name)}</span>
          <span class="acc-bar"><span class="acc-fill ${avg === null ? '' : (avg >= 60 ? 'is-good' : 'is-weak')}" style="width:${avg || 0}%"></span><span class="acc-pass" title="目安60%"></span></span>
          <span class="acc-val">${avg === null ? '<span class="acc-none">まだ</span>' : `<b>${avg}%</b> <small>${mine.length}問</small>`}</span>
        </div>`;
    }).join('');
    const all = recs.length ? avgOf(recs) : null;
    const weakest = fields.map((f) => ({ f, m: ofField(f) })).filter((x) => x.m.length).map((x) => ({ f: x.f, avg: avgOf(x.m) })).sort((a, b) => a.avg - b.avg)[0];
    const verdict = all === null ? '演習期に入ったら、週に1問ずつ解いていきましょう。はじめは、採点と解説の付く「科目Bの長文」がおすすめです。'
      : all >= 60 ? `平均は目安の60%を超えています。${weakest && weakest.avg < 60 ? `「${weakest.f.name}」が弱めなので、重点的に。` : 'この調子で、記述の書き方を固めていきましょう。'}`
        : `目安の60%まであと${60 - all}ポイント。${weakest ? `まずは「${weakest.f.name}」から、解答例の書き方をまねて書き直してみましょう。` : ''}`;
    return `
      <div class="panel is-wide" id="pm-panel">
        <h3>科目B(午後)の長文と過去問</h3>
        <p class="panel-note">このサイトの「科目Bの長文」と、IPAの午後の過去問の得点率を、分野別に平均しています(問1と、選んだ分野)。${chosen.length ? '' : '解く分野がまだ決まっていません。'}</p>
        <div class="acc-bars pm-bars">${rows}</div>
        <p class="past-summary">${all === null ? '' : `全体の平均 <b class="${all >= 60 ? 'ok' : 'ng'}">${all}%</b>(${recs.length}問)<br>`}<span>${verdict}</span></p>
        <div class="btn-row"><button class="btn btn-ghost" id="pm-open">${chosen.length ? '科目Bの長文・過去問を解く' : '解く分野を決める'} →</button></div>
      </div>`;
  }

  function esc(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  // 間違えたままの問題を解き直す。unitId を渡すと、そのユニットの一問一答だけ
  Quiz.register('wrong', (unitId, questions) => {
    const wrong = new Set(Store.wrongIds());
    const unit = unitId && AP.lessons.flatMap((l) => l.units).find((u) => u.id === unitId);
    const pool = unit ? unit.checks : (AP.allQuestions || AP.questions);
    return {
      title: unit ? `解き直し: ${unit.title}` : '復習: 間違えた問題',
      questions: questions || Quiz.shuffle(pool.filter((q) => wrong.has(q.qid))),
      resume: { kind: 'wrong', arg: unitId },
      mode: 'practice',
      passRate: 0.6,
      backLabel: '成績へ戻る',
      onBack: () => App.navigate('stats', 'review'),
      resultNote: (r) => (r.pass
        ? '正解できた問題は復習リストから消えました。'
        : unit ? '教材の該当する節を読み直してから、もう一度解いてみましょう。' : 'まだ苦手が残っています。解説を読んでもう一周しましょう。'),
      onFinish: (r) => Store.addHistory({ kind: '復習', label: unit ? `${unit.title} ${r.total}問` : `間違えた問題 ${r.total}問`, score: r.score, total: r.total, pass: r.pass }),
    };
  });

  // ---------- 画面: 4つのタブに分けて、見たいものへすぐ着けるようにする ----------
  const TABS = [['power', '実力'], ['past', '過去問'], ['review', '復習'], ['log', '記録']];
  let tab = 'power';

  // 間違えたままの問題
  function wrongQuestions() {
    const wrong = new Set(Store.wrongIds());
    return (AP.allQuestions || AP.questions).filter((q) => wrong.has(q.qid));
  }

  // name を省くと、いま開いているタブを描き直す(同期で記録が変わったときなど)
  function render(name) {
    if (name) tab = TABS.some(([id]) => id === name) ? name : 'power';
    const label = TABS.find(([id]) => id === tab)[1];
    Nav.at(tab === 'power' ? 'stats' : `stats/${tab}`, tab === 'power' ? '成績' : `成績: ${label}`);
    const badge = { past: PastNote.summary().redo.left, review: wrongQuestions().length };
    const [html, bind] = { power, past, review, log }[tab]();
    $view().innerHTML = `
      <h2 class="view-title">成績</h2>
      <div class="memo-tabs st-tabs" role="tablist" aria-label="成績の種類">${TABS.map(([id, text]) => `
        <button class="memo-tab ${id === tab ? 'is-active' : ''}" role="tab" data-tab="${id}" aria-selected="${id === tab}">${text}${badge[id] ? `<small aria-label="残り${badge[id]}問">${badge[id]}</small>` : ''}</button>`).join('')}
      </div>
      ${html}`;
    $view().querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
      render(b.dataset.tab);
      $view().querySelector('[data-tab].is-active').focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }));
    bind();
  }

  // 実力: 集計・合格予測・分野別の正答率・ユニットごとの定着度
  function power() {
    const answers = Store.answerStats();
    const totals = Object.values(answers).reduce(
      (acc, a) => ({ c: acc.c + a.correct, t: acc.t + a.total }), { c: 0, t: 0 });
    const doneOf = (list) => list.filter((u) => Store.isUnitCleared(u.id)).length;
    const clearedOf = (list) => list.filter((c) => (Store.caseState(c.id) || {}).cleared).length;
    const units = Order.units(), trends = Order.trendUnits();
    const rate = totals.t ? Math.round((totals.c / totals.t) * 100) : 0;

    // 弱点: 5問以上解いて正答率が最も低い分野(60%未満)
    const weak = AP.parts
      .map((p) => {
        const a = answers[p.id];
        return a && a.total >= 5 ? { part: p, rate: a.correct / a.total } : null;
      })
      .filter((x) => x && x.rate < 0.6)
      .sort((a, b) => a.rate - b.rate)[0];

    const fc = forecast(answers);
    return [`
      <div class="st-col">
      <div class="stat-tiles">
        <div class="stat-tile"><p class="st-label">総解答数</p><p class="st-value">${totals.t}<small> 問</small></p></div>
        <div class="stat-tile"><p class="st-label">総合正答率</p><p class="st-value">${totals.t ? rate + '%' : '—'}</p></div>
        <div class="stat-tile"><p class="st-label">完了ユニット</p><p class="st-value">${doneOf(units)}<small> / ${units.length}</small></p>${trends.length ? `<p class="st-sub">新しいテーマ ${doneOf(trends)}/${trends.length}</p>` : ''}</div>
        <div class="stat-tile"><p class="st-label">午後演習のクリア</p><p class="st-value">${clearedOf(AP.cases)}<small> / ${AP.cases.length}題</small></p><p class="st-sub">科目Bの長文 ${clearedOf(AP.papers)}/${AP.papers.length}</p></div>
      </div>

      <div class="panel">
        <h3>合格予測(科目A)</h3>
        <p class="panel-note">これまでの分野別正答率と、本サイトの出題カバー範囲をもとにした「いま本番の科目Aを受けたら」の推定です。学習の目安としてどうぞ。${trends.length ? '「新しいテーマ」を終えると、カバー範囲が広がった分だけ上がります。' : ''}</p>
        <div class="forecast-row">
          <p class="forecast-score">${fc.score}<small> 点 / 100</small></p>
          <div class="forecast-main">
            <div class="meter">
              <div class="meter-fill ${fc.score >= 60 ? 'is-pass' : ''}" style="width:${Math.min(100, fc.score)}%"></div>
              <div class="meter-mark" style="left:60%"><span>合格ライン 60</span></div>
            </div>
            <p class="forecast-comment">${pastSummary() ? 'この点数は、サイトで解いた問題の正答率からの推定です。「過去問」タブの結果のほうを優先して判断しよう。' : forecastComment(fc.score, totals.t)}</p>
          </div>
        </div>
        ${(() => {
          const ps = pastSummary();
          return ps ? `<p class="forecast-real"><span class="pill ${ps.avg >= 60 ? 'pill-ok' : 'pill-ng'}">本物の過去問</span>
            直近${ps.recent.length}回の平均 <b>${ps.avg}点</b>。こちらのほうが実力に近い目安です。</p>` : '';
        })()}
      </div>
      </div>

      <div class="panel">
        <h3>分野別の正答率</h3>
        <p class="panel-note">一問一答・演習・模試など、すべての解答の累積です。「予想」は、いま本番を受けたら、その分野で何問正解できそうかの目安です(まだ少ししか解いていない分野は、低めに見積もります)。</p>
        ${totals.t ? accuracyBars(answers, '未学習', fc) : '<p class="chart-empty">まだ解答がありません。ホームの学習マップから始めましょう。</p>'}
        ${weak ? `
          <div class="weak-callout">
            <span><span class="pill pill-ng">弱点</span> <b>${esc(weak.part.name)}</b> が苦手みたい(正答率 ${Math.round(weak.rate * 100)}%)。間違えた問題や定着が浅い問題を集中的に解こう。</span>
            <button class="btn btn-primary" id="weak-review" data-part="${weak.part.id}">${Coach.studiedQuestions(weak.part.id).length ? '弱点ドリル(10問)' : '教材から復習する'}</button>
          </div>` : ''}
      </div>

      ${Mastery.panel()}`, () => {
    const weakBtn = document.getElementById('weak-review');
    if (weakBtn) {
      weakBtn.addEventListener('click', () => {
        const partId = weakBtn.dataset.part;
        Coach.drillOrStudy(partId, () => App.navigate('stats'));
      });
    }
      Mastery.bind($view());
    }];
  }

  // 過去問: 科目A(80問)の記録と間違い直し、科目Bの分野別の平均
  function past() {
    return [`${pastPanel()}${pmPanel()}`, () => {
    const pmOpen = document.getElementById('pm-open');
    if (pmOpen) pmOpen.addEventListener('click', () => {
      App.navigate('practice');
      Afternoon.renderMenu({ focus: Plan.pmChosen().length ? 'pm-papers' : 'pm-fields' });
    });
    const pastForm = document.getElementById('past-form');
    if (pastForm) pastForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const n = Number(document.getElementById('past-score').value);
      if (!Number.isFinite(n) || n < 0 || n > 80) return;
      Store.setPastExam(document.getElementById('past-id').value, Math.round(n), 80);
      render();
      const el = document.getElementById('past-panel');
      if (el) el.scrollIntoView({ block: 'start' });
    });
    $view().querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      if (confirm(`${examName(b.dataset.del)} の記録を削除しますか?`)) { Store.removePastExam(b.dataset.del); render(); }
    }));
    // 間違い直しノート(回の名前を押すと、その回のノートを開く)
    const noteOpen = document.getElementById('past-note-open');
    PastNote.bindLessons($view());
    if (noteOpen) noteOpen.addEventListener('click', () => PastNote.open());
    $view().querySelectorAll('[data-note]').forEach((b) => b.addEventListener('click', () => PastNote.open(b.dataset.note)));
    }];
  }

  // 復習: 期限の来た問題・間違えたままの問題・間違え方の傾向
  function review() {
    const wrongQs = wrongQuestions();
    const wrongSet = new Set(wrongQs.map((q) => q.qid));
    // 間違えたままの一問一答が多いユニット(教材に戻って見直す目安)
    const weakUnits = AP.lessons.flatMap((l) => l.units)
      .map((u) => ({ u, w: u.checks.filter((c) => wrongSet.has(c.qid)) }))
      .filter((x) => x.w.length)
      .sort((a, b) => b.w.length - a.w.length || b.w.length / b.u.checks.length - a.w.length / a.u.checks.length)
      .slice(0, 5);
    const due = Plan.compute().review.due;
    const reasons = reasonPanel();
    return [`
      ${due ? `<div class="panel is-wide st-due">
        <p><b>今日の復習</b>忘れかけの問題が <b class="st-num">${due}問</b> あります。1日の分をまとめて出します。</p>
        <button class="btn btn-primary" id="due-start">今日の復習を始める</button>
      </div>` : ''}
      <div class="panel ${reasons ? '' : 'is-wide'}">
        <h3>間違えた問題の復習</h3>
        <p class="panel-note">一問一答・本番レベル演習・模擬試験で間違えた問題は自動でここに溜まります。正解し直すとリストから消えます。</p>
        ${wrongQs.length ? `
          <div class="weak-callout" style="background:var(--accent-soft)">
            <span><span class="pill pill-accent">復習</span> 復習待ちの問題が <b style="color:var(--accent)">${wrongQs.length}問</b> あります。</span>
            <button class="btn btn-primary" id="review-start">復習を始める</button>
          </div>
          ${weakUnits.length ? `
          <div class="weak-units">
            <p class="wu-title">間違えたままの問題が多いユニット</p>
            ${weakUnits.map(({ u, w }) => `
              <div class="wu-row">
                <span class="wu-name">${esc(u.title)}<small>一問一答 ${w.length} / ${u.checks.length}問</small></span>
                <button class="btn-mini ghost" data-wu-lesson="${u.id}">教材</button>
                <button class="btn-mini" data-wu-retry="${u.id}">解き直す</button>
              </div>`).join('')}
          </div>` : ''}` : '<p class="chart-empty">復習待ちの問題はありません。間違えた問題があるとここに表示されます。</p>'}
      </div>
      ${reasons}`, () => {
      const dueBtn = document.getElementById('due-start');
      if (dueBtn) dueBtn.addEventListener('click', () => Coach.startReview(() => App.navigate('stats', 'review')));
    const reviewBtn = document.getElementById('review-start');
    if (reviewBtn) reviewBtn.addEventListener('click', () => Quiz.open('wrong'));
    // ユニットごとの見直し: 教材へ / そのユニットの間違えた問題だけを解き直す
    $view().querySelectorAll('[data-wu-lesson]').forEach((b) => b.addEventListener('click', () => Course.openLesson(b.dataset.wuLesson)));
    $view().querySelectorAll('[data-wu-retry]').forEach((b) => b.addEventListener('click', () => Quiz.open('wrong', b.dataset.wuRetry)));
    }];
  }
  function reasonPanel() {
    const rc = Store.reasonCounts();
    const total = (rc.careless || 0) + (rc.knowledge || 0) + (rc.guess || 0);
    if (!total) return '';
    const labels = { careless: 'ケアレスミス', knowledge: '知識不足', guess: 'あてずっぽう' };
    const advice = {
      careless: '問題文を落ち着いて読み直す習慣を。特に「正しくないものはどれか」に注意。',
      knowledge: '該当分野の教材に戻るのが近道。あわせて間隔反復で定着を。',
      guess: '消去法で選択肢を2つまで絞る練習を。用語カードも効果的。',
    };
    const top = ['careless', 'knowledge', 'guess'].sort((a, b) => (rc[b] || 0) - (rc[a] || 0))[0];
    return `
      <div class="panel">
        <h3>間違いの内訳</h3>
        <p class="panel-note">一問一答・本番レベル演習で「なぜ間違えたか」を記録した集計です。傾向に合った対策を。</p>
        <div class="reason-stats">
          ${['careless', 'knowledge', 'guess'].map((k) => {
            const pct = Math.round(((rc[k] || 0) / total) * 100);
            return `<div class="rs-row">
              <span class="rs-name">${labels[k]}</span>
              <span class="rs-bar"><span class="rs-fill" style="width:${pct}%"></span></span>
              <span class="rs-num">${rc[k] || 0}件 (${pct}%)</span>
            </div>`;
          }).join('')}
        </div>
        <p class="rs-advice"><span class="pill pill-accent">アドバイス</span> ${advice[top]}</p>
      </div>`;
  }

  // 記録: カレンダー・履歴・バックアップ・リセット
  function log() {
    const history = Store.history();
    return [`
      ${calendarPanel()}
      <div class="panel">
        <h3>学習履歴</h3>
        <p class="panel-note">直近${Math.min(history.length, 10)}件</p>
        ${history.length ? `
          <div class="history-list">
            ${history.slice(0, 10).map((h) => `
              <${Store.mock(h.at) ? `button data-mock="${h.at}"` : 'div'} class="history-item">
                <span class="hi-kind">${esc(h.kind)}</span>
                <span class="hi-label">${esc(h.label)}</span>
                <span class="hi-score ${h.pass ? 'pass' : 'fail'}">${h.score}/${h.total}</span>
                <span class="hi-date">${fmtDate(h.at)}${Store.mock(h.at) ? ' 見直す →' : ''}</span>
              </${Store.mock(h.at) ? 'button' : 'div'}>`).join('')}
          </div>` : '<p class="chart-empty">まだ履歴がありません。</p>'}
      </div>
      <div class="panel is-wide">
        <h3>データのバックアップ</h3>
        <p class="panel-note">学習データをファイルに書き出して保管したり、別の端末で読み込んだりできます。
          読み込みは今のデータを消さずに<b>統合</b>します(クリア状況や解答数は二重に数えられません)。</p>
        <div class="btn-row">
          <button class="btn btn-ghost" id="backup-export">ファイルに書き出す</button>
          <button class="btn btn-ghost" id="backup-import">ファイルから読み込む</button>
          <input type="file" id="backup-file" accept="application/json,.json,text/plain,.txt" hidden>
        </div>
        <p class="backup-msg" id="backup-msg" role="status"></p>
      </div>
      <div class="danger-zone">
        <button id="reset-all">学習データをすべてリセットする</button>
      </div>`, () => {
    $view().querySelectorAll('[data-mock]').forEach((b) => b.addEventListener('click', () => MockLog.open(Number(b.dataset.mock))));
    document.getElementById('backup-export').addEventListener('click', exportBackup);
    const fileInput = document.getElementById('backup-file');
    document.getElementById('backup-import').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      if (f) importBackup(f);
    });
    document.getElementById('reset-all').addEventListener('click', () => {
      const synced = typeof Sync !== 'undefined' && Sync.status() === 'on';
      const msg = synced
        ? '学習の進捗・成績・カードの記録をすべて削除します。\n同期中なので、クラウドと、同期しているほかの端末の記録も消えます。元に戻せません。よろしいですか?'
        : '学習の進捗・成績・カードの記録をすべて削除します。元に戻せません。よろしいですか?';
      if (!confirm(msg)) return;
      // 中断した模試と、途中でやめた問題(この端末だけに保存)も消す
      Quiz.discardMock();
      Quiz.partials().forEach((x) => Quiz.dropPartial(x.id));
      Afternoon.partials().forEach((x) => Afternoon.drop(x.id));
      Paper.clear();
      if (synced) Sync.resetEverywhere().then(() => { if (!$view().hidden) render(); });
      else Store.resetAll();
      render();
    });
    }];
  }

  function fmtDate(ts) {
    const d = new Date(ts);
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  const expect = (x) => `<span class="acc-expect">予想 ${x.expected.toFixed(1)} / ${x.n}問</span>`;
  // 分野別正答率の横棒(HTML。スマホでも文字が小さくならない)
  // none: まだ解いていない分野に出す言葉 / fc: 合格予測。渡すと「予想 7.7 / 18問」も出す
  function accuracyBars(answers, none = '未学習', fc) {
    return `<div class="acc-bars" role="list">${AP.parts.map((p) => {
      const a = answers[p.id];
      const pct = a && a.total ? Math.round((a.correct / a.total) * 100) : null;
      const cls = pct === null ? '' : pct >= 80 ? 'is-good' : pct >= 60 ? '' : 'is-weak';
      return `
        <div class="acc-row" role="listitem">
          <span class="acc-name">${Field.label(p.id)}</span>
          <span class="acc-bar"><span class="acc-fill ${cls}" style="width:${pct || 0}%"></span><span class="acc-pass" title="合格ライン60%"></span></span>
          <span class="acc-val">${pct === null ? `<span class="acc-none">${none}</span>` : `<b>${pct}%</b> <small>${a.correct}/${a.total}</small>`}</span>
          ${fc ? expect(fc.parts.find((x) => x.part.id === p.id)) : ''}
        </div>`;
    }).join('')}</div>`;
  }

  function backupMsg(text, ok) {
    const el = document.getElementById('backup-msg');
    if (el) { el.textContent = text; el.className = `backup-msg ${ok ? 'ok' : 'ng'}`; }
  }

  function exportBackup() {
    backupMsg(`「${Backup.download()}」を書き出しました。`, true);
  }

  function importBackup(file) {
    Backup.read(file).then(() => {
      render('log');
      backupMsg('読み込みました。今のデータと統合しています。', true);
    }).catch((e) => backupMsg(`読み込めませんでした: ${e.message}`, false));
  }

  // ---------- 学習カレンダー(直近12週) ----------
  function calendarPanel() {
    const days = Store.dayCounts();
    const DAY = 86400000;
    const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const dow = (today.getDay() + 6) % 7; // 月曜=0
    const start = today.getTime() - (dow + 7 * 11) * DAY; // 11週前の月曜
    const level = (n) => (n === 0 ? 0 : n < 10 ? 1 : n < 20 ? 2 : n < 40 ? 3 : 4);
    let cells = '', studied = 0, total = 0;
    for (let i = 0; i < 84; i++) {
      const t = start + i * DAY;
      if (t > today.getTime()) { cells += '<span class="cal-cell future"></span>'; continue; }
      const key = ymd(t);
      const n = days[key] || 0;
      if (n) { studied += 1; total += n; }
      cells += `<span class="cal-cell l${level(n)}${key === ymd(today.getTime()) ? ' today' : ''}" title="${key}: ${n}問"></span>`;
    }
    return `
      <div class="panel">
        <h3>学習カレンダー(直近12週)</h3>
        <p class="panel-note">色が濃いほど、その日にたくさん解いています。毎日少しずつでも色をつなげていこう。</p>
        <div class="cal-wrap">
          <div class="cal-days"><span>月</span><span></span><span>水</span><span></span><span>金</span><span></span><span>日</span></div>
          <div class="cal-grid">${cells}</div>
        </div>
        <div class="cal-foot">
          <span>学習した日 <b>${studied}日</b> / 合計 <b>${total}問</b></span>
          <span class="cal-legend">少 <i class="cal-cell l0"></i><i class="cal-cell l1"></i><i class="cal-cell l2"></i><i class="cal-cell l3"></i><i class="cal-cell l4"></i> 多</span>
        </div>
      </div>`;
  }

  return { render, accuracyBars };
})();
