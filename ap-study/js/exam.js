// 模擬試験モード: 本試験の配分比でランダム出題 + 制限時間
const Exam = (() => {
  const $view = () => document.getElementById('view-exam');

  // 本試験は80問150分 ≒ 1問あたり112.5秒
  const PLANS = [
    { count: 20, minutes: 38, desc: 'すきま時間でサクッと実力チェック' },
    { count: 40, minutes: 75, desc: 'ハーフ模試。じっくり弱点を洗い出す' },
    { count: 80, minutes: 150, desc: '本試験と同じボリュームの完全模試' },
  ];

  const fmtWhen = (t) => {
    const d = new Date(t);
    return `${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  function render() {
    Nav.at('exam', '模擬試験');
    const total = AP.allQuestions.filter(ready).length;
    // 中断した模試(この端末に保存)。教材の更新で問題が合わなくなったものは、再開できないので片づける
    const saved = Quiz.loadMock();
    const stale = !saved && Quiz.hasSavedMock();
    if (stale) Quiz.discardMock();
    const resumeBox = saved ? `
      <div class="exam-resume" id="exam-resume">
        <div class="er-main">
          <b>中断した模試があります</b>
          <span>${saved.total}問 / ${saved.plan.minutes}分 ・ 解答 ${saved.answered}/${saved.total}問 ・ 残り時間 約${Math.ceil(saved.remainSec / 60)}分<br>${fmtWhen(saved.savedAt)} に中断(この端末に保存しています)</span>
        </div>
        <div class="btn-row">
          <button class="btn btn-primary" id="exam-resume-btn">続きから再開する</button>
          <button class="btn-text" id="exam-discard-btn">破棄する</button>
        </div>
      </div>` : stale ? '<p class="exam-stale" role="status">問題が更新されたため、中断していた模試は再開できなくなりました。お手数ですが、新しく始めてください。</p>' : '';
    $view().innerHTML = `
      <h2 class="view-title">模擬試験</h2>
      <p class="view-lead">科目A(旧午前)の本番は80問・150分です。本番と同じ80問の模試と、短い20問・40問の版を受けられます。本番の分野配分に合わせて、最近解いていない問題から出題します。制限時間つき・採点は最後にまとめて行います(合格ライン60%)。</p>
      <p class="exam-cbt"><span class="pill pill-accent">本番と同じ操作</span> 前後の問題への移動、「後で見直す」の印、問題一覧、答えの変更、画面の電卓とメモを使えます。終了後は、1問ごとにかかった時間も分かります。結果はすべて記録され、あとから何度でも見直せます。</p>
      ${resumeBox}
      <button class="guide-link" data-guide><span><b>本番ガイド</b><small>申込み・持ち物・当日の流れ・画面の操作・時間の使い方</small></span><i aria-hidden="true">→</i></button>
      <div class="exam-options">
        ${PLANS.map((p, i) => `
          <button class="exam-option" data-plan="${i}">
            <span class="eo-count">${p.count}問<small> / ${p.minutes}分</small></span>
            <p class="eo-desc">${p.desc}</p>
          </button>`).join('')}
      </div>
      <p class="exam-note">本番はCBT方式で、パソコンの画面で解答します。この模試も画面で解くので、そのまま本番の練習になります。<br>出題するのは、本番レベルの問題と一問一答の計${total}問(科目A・旧午前の頻出テーマをもとに作成した演習問題)です。「新しいテーマ」の問題は、終えたユニットの分だけが、本番に近い割合で加わります。途中で中断しても、この端末で続きから再開できます(時計は止まります)。
        本物の過去問題は <a href="https://www.ipa.go.jp/shiken/" target="_blank" rel="noopener">IPA 公式サイト</a> で公開されています。仕上げに解いておきましょう。</p>
      ${MockLog.html()}
      ${pmBox()}`;
    MockLog.mount();
    Paper.bindMock(document.getElementById('exam-b-mock'));
    const pmOpen = document.getElementById('exam-b-open');
    pmOpen.addEventListener('click', () => {
      App.navigate('practice');
      Afternoon.renderMenu({ focus: Plan.pmChosen().length ? 'pm-past' : 'pm-fields' });
    });

    $view().querySelectorAll('.exam-option').forEach((btn) => {
      btn.addEventListener('click', () => start(PLANS[Number(btn.dataset.plan)]));
    });
    const resumeBtn = document.getElementById('exam-resume-btn');
    if (resumeBtn) resumeBtn.addEventListener('click', resume);
    const discardBtn = document.getElementById('exam-discard-btn');
    if (discardBtn) discardBtn.addEventListener('click', () => {
      if (confirm('中断した模試を破棄します。解答した内容は採点されません。よろしいですか?')) { Quiz.discardMock(); render(); }
    });
  }

  // 科目B(旧午後)の模試: このサイトの本番サイズの問題5問(問1 + 選んだ4問)を150分で解く(js/paper.js)。
  // もう1つは、IPAの過去問1回分。通しで解くのに向くのは、選んだ問題をまだ1つも記録していない回(新しい回から)
  function pmBox() {
    const chosen = Plan.pmChosen();
    const targets = Plan.pmTargets();
    const recs = new Set(Store.pmExams().map((r) => r.id));
    const fresh = (AP.pastExamList || []).find((e) => targets.every((f) => !recs.has(Plan.pmKey(e.id, f.no))));
    const nos = targets.map((f) => `問${f.no}`).join('・');
    const status = !chosen.length
      ? 'まず「実践 › 午後演習」で、本番に解く4分野を選びましょう。'
      : fresh
        ? `通しで解くのにおすすめの回: <b>${esc(fresh.name)}</b>(${nos})${chosen.length > 4 ? '<br>予備を含めて5分野を選んでいるので、本番と同じように、その回で解く4問を最初に決めてください。' : ''}`
        : '選んだ分野の問題を、すべての回で記録しました。点の低い回から解き直しましょう。';
    return `
      <section class="exam-b" id="exam-b">
        <h3>科目B(旧午後)の模試</h3>
        <p>本番と同じく、問1(情報セキュリティ・必須)と選んだ4問の計5問を、150分で続けて解きます。採点のあとは、どの答えにも解説と、本文のどこが根拠かが付きます。途中で離れても時計が止まり、続きから再開できます。</p>
        <div id="exam-b-mock">${Paper.mockHtml()}</div>
        <h4>IPAの過去問でも解く</h4>
        <p>IPAが公開している過去問の1回分を、時間を計って解く方法もあります。解答例と比べて、1問ずつ自己採点を記録しましょう。</p>
        <p class="exam-b-next">${status}</p>
        <div class="btn-row">
          <button class="btn btn-ghost" id="exam-b-open">${chosen.length ? '午後の過去問を記録する' : '解く分野を選ぶ'} →</button>
          <a class="btn-text" href="${Plan.PAST_URL}" target="_blank" rel="noopener">IPAの過去問題</a>
        </div>
      </section>`;
  }
  function esc(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  // 配分比(AP.examWeights)に沿って各パートから抽出する。
  // 最近解いていない問題から順に選ぶので、何回受けても同じ問題ばかりにならない。
  // 各パートの3割ほどは、教材の一問一答からも出す(出題の幅を広げる)
  // 「新しいテーマ」の問題は、終えたユニットの分だけを、本番に出ている割合に合わせて混ぜる(1つの分野の4割まで)
  const CHECK_SHARE = 0.3, TREND_MAX = 0.4;
  const isTrend = (q) => !!q.unitId && Order.isTrend(q.unitId);
  const ready = (q) => !isTrend(q) || Store.isUnitCleared(q.unitId);
  function pickQuestions(count) {
    const fresh = (list) => Quiz.shuffle(list).sort((a, b) => Store.lastSeen(a.qid) - Store.lastSeen(b.qid));
    const asMock = (q) => Object.assign({}, q, { source: `一問一答「${q.unitTitle}」` });
    const bank = {}, checks = {}, trend = {};
    AP.parts.forEach((p) => {
      const chk = (AP.allQuestions || []).filter((q) => q.partId === p.id && /^chk-/.test(q.qid));
      bank[p.id] = fresh(AP.questions.filter((q) => q.partId === p.id));
      checks[p.id] = fresh(chk.filter((q) => !isTrend(q))).map(asMock);
      trend[p.id] = fresh(chk.filter((q) => isTrend(q) && ready(q))).map(asMock);
    });
    // パートごとの問題数(最大剰余法で、合計がちょうど count 問になるように配分する)
    const quota = AP.parts.map((p) => {
      const x = (AP.examWeights[p.id] || 0) * count;
      return { id: p.id, x, n: Math.floor(x) };
    });
    let left = count - quota.reduce((n, q) => n + q.n, 0);
    Quiz.shuffle(quota).sort((a, b) => (b.x - b.n) - (a.x - a.n)).forEach((q) => { if (left > 0) { q.n += 1; left -= 1; } });
    // 正解の内容が同じ問題(本番レベルと一問一答で同じ論点など)は、1回の模試に1問までにする
    const used = new Set();
    const topic = (q) => `${q.partId}:${q.choices[q.answer]}`;
    const take = (list, n) => {
      const out = [];
      for (let i = 0; i < list.length && out.length < n;) {
        if (used.has(topic(list[i]))) { i += 1; continue; }
        used.add(topic(list[i]));
        out.push(...list.splice(i, 1));
      }
      return out;
    };
    const picked = [];
    quota.forEach(({ id, n: want }) => {
      const fromTrend = take(trend[id], Math.round(want * Math.min(TREND_MAX, Order.trendShare(id))));
      const base = want - fromTrend.length;
      const nCheck = Math.min(checks[id].length, Math.round(base * CHECK_SHARE));
      const fromBank = take(bank[id], base - nCheck);
      picked.push(...fromTrend, ...fromBank, ...take(checks[id], base - fromBank.length));
    });
    // 端数調整: 不足分は残りから(最近解いていない順に)、超過分は削る
    const rest = fresh(Object.values(bank).flat()).concat(fresh(Object.values(checks).flat()));
    picked.push(...take(rest, count - picked.length));
    while (picked.length < count && rest.length) picked.push(rest.shift()); // 論点の違う問題が足りないときだけ重ねる
    return Quiz.shuffle(picked.slice(0, count));
  }

  // plan を渡しておくと、途中の進み具合が端末に保存され、中断しても続きから再開できる
  function config(plan, questions) {
    return {
      title: `模擬試験(${questions.length}問 / ${plan.minutes}分)`,
      questions,
      plan: { count: plan.count, minutes: plan.minutes },
      mode: 'mock',
      passRate: 0.6,
      timeLimitSec: plan.minutes * 60,
      backLabel: '模試メニューへ',
      onBack: () => App.navigate('exam'),
      passLabel: null,
      resultNote: (r) => (r.pass
        ? '合格ライン(60%)を突破しました!この調子で仕上げていきましょう。'
        : '合格ラインは60%です。分野別の内訳から弱点を確認しましょう。'),
      // 答え・時間・見直しの印を記録し、結果の画面の場所を「この模試の記録」にする(読み込み直しても、あとからでも、同じ結果を開ける)
      onFinish: (r, detail) => {
        const at = MockLog.save(r, detail, plan);
        Store.logAct('mock');
        Store.addHistory({ at, kind: '模擬試験', label: `${r.total}問`, score: r.score, total: r.total, pass: r.pass });
        Nav.replace();
        Nav.at(`exam/${at}`, '模試の結果');
        return at;
      },
    };
  }

  function start(plan) {
    if (Quiz.loadMock() && !confirm('中断した模試があります。新しく始めると、中断した模試は破棄されます。よろしいですか?')) return;
    Quiz.discardMock();
    Quiz.start(config(plan, pickQuestions(plan.count)));
  }

  // 中断した模試を、同じ問題・同じ選択肢の並び・残り時間で再開する
  function resume() {
    const saved = Quiz.loadMock();
    if (!saved) { render(); return; }
    Quiz.start(config(saved.plan, saved.questions), saved);
  }

  return { render, resume, config, fmtWhen };
})();
