// 学習時間: 教材を読んでいる時間と、問題を解いている時間を、自動で数える。
// 数えるのは、画面が見えていて、3分以内に触っている(スクロール・タップ・入力)ときだけ。席を外した時間は入らない。
// この記録を使って、教材にかかる時間の見込みを本人の速さに合わせ、「1日に使える時間」を実際の時間に合わせるようすすめる
const Study = (() => {
  const TICK = 5000;        // 数える間隔
  const IDLE = 3 * 60000;   // 最後に触ってから、これだけたったら止める
  const SAVE = 60;          // これだけ(秒)たまったら記録する。画面を離れるときにも記録する
  const DAY = 86400000;
  const KINDS = [['read', '教材'], ['solve', '問題'], ['card', '暗記'], ['pm', '科目B']];
  let last = Date.now(), touched = last; // 前に数えた時刻と、最後に触った時刻
  let pend = {}, sum = 0;                // まだ記録していない分(秒)

  // いま開いている画面が、何の学習か。一覧の画面や成績は数えない
  function now() {
    const [top, a, b] = (Nav.path() || '').split('/');
    if (top === 'lesson') return { kind: 'read', unit: a };
    if (top === 'quiz') return { kind: 'solve', unit: Quiz.unitId() };
    if (top === 'cards') return { kind: 'card' };
    if (top === 'practice' && a === 'drill') return { kind: 'solve' };
    if (top === 'practice' && b) return { kind: 'pm' }; // 午後演習・科目Bの長文・アルゴリズムトレース
    if (top === 'exam' && a === 'b') return { kind: 'pm' };
    return top === 'stats' && a === 'note' ? { kind: 'solve' } : null;
  }
  function tick() {
    const t = Date.now(), ms = t - last, x = now();
    last = t;
    // (スリープから戻った直後など、間が空きすぎたときは数えない)
    if (document.hidden || !x || ms <= 0 || ms > TICK * 3 || t - touched > IDLE) return;
    const add = (key) => { pend[key] = (pend[key] || 0) + ms / 1000; };
    add(`${Store.today()}|${x.kind}`);
    if (x.unit && !Store.isUnitCleared(x.unit)) add(`u:${x.unit}`); // ユニットを終えるまでにかかった時間
    sum += ms / 1000;
    if (sum >= SAVE) flush();
  }
  function flush() {
    if (!sum) return;
    const p = pend;
    pend = {};
    sum = 0;
    Store.addStudy(p);
  }

  // ---------- 集計(秒) ----------
  // 日付 -> { all, read, solve, card, pm }
  function days() {
    flush();
    const out = {};
    Object.entries(Store.studyTimes()).forEach(([key, s]) => {
      const [day, kind] = key.split('|');
      if (!kind) return;
      const d = out[day] || (out[day] = { all: 0 });
      d[kind] = (d[kind] || 0) + s;
      d.all += s;
    });
    return out;
  }
  const today = () => (days()[Store.today()] || { all: 0 }).all;
  const text = (s) => {
    const m = Math.round(s / 60);
    return m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}`;
  };
  // きのうまでの2週間に、平日と土日にそれぞれ1日平均何分学習したか(学習しなかった日も0分として数える)。
  // 数え始めた日は途中からなので入れない。1週間たつまでは、まだ分からない(null)
  function habit() {
    const d = days(), first = Object.keys(d).sort()[0];
    if (!first) return null;
    const t0 = Store.dayOf(Store.today()), from = Math.max(Store.dayOf(first) + DAY, t0 - 14 * DAY);
    const w = [], h = [];
    for (let t = from; t < t0 - DAY / 2; t += DAY) {
      const day = new Date(t + DAY / 2); // (夏時間のある地域でも、日付がずれないように)
      ([0, 6].includes(day.getDay()) ? h : w).push(((d[Store.ymd(day)] || {}).all || 0) / 60);
    }
    if (w.length < 5 || h.length < 2) return null;
    const avg = (x) => Math.round(x.reduce((n, v) => n + v, 0) / x.length);
    return { weekday: avg(w), holiday: avg(h) };
  }
  // 「1日に使える時間」の設定が、実際の時間と大きく違うときの、設定し直す値。合っていれば null。
  // Udemyの動画や、IPAの過去問に使った時間は数えられないので、マナビットだけで学ぶ場合の、科目Aまでに限る
  const OPTIONS = { weekday: [30, 45, 60, 90, 120, 180], holiday: [60, 90, 120, 180, 240, 300] };
  function suggest() {
    const x = Order.active() ? null : habit();
    if (!x) return null;
    const bud = Plan.budgets(), out = { habit: x };
    let far = false;
    ['weekday', 'holiday'].forEach((k) => {
      out[k] = OPTIONS[k].reduce((a, b) => (Math.abs(b - x[k]) < Math.abs(a - x[k]) ? b : a));
      if (bud[k] && Math.abs(x[k] - bud[k]) >= bud[k] * 0.3 && out[k] !== bud[k]) far = true;
    });
    return far ? out : null;
  }
  // 教材を進める速さ: 見込みの時間に対する、実際の時間の割合(最近終えた8ユニットの真ん中の値)。
  // きのうまでに3ユニット終えるまでは 1(見込みのまま)。今日の数が途中で変わらないように、今日終えた分は入れない
  function speed(guess) {
    const t = Store.studyTimes(), t0 = Store.dayOf(Store.today());
    const list = AP.lessons.flatMap((l) => l.units).map((u) => {
      const st = Store.unitState(u.id);
      return { at: st && st.cleared ? st.clearedAt || st.at || 0 : 0, r: (t[`u:${u.id}`] || 0) / 60 / guess(u) };
    }).filter((x) => x.at && x.at < t0 && x.r >= 0.25) // 数え始める前に読んでいたユニットは、短く出るので外す
      .sort((a, b) => b.at - a.at).slice(0, 8);
    if (list.length < 3) return { rate: 1, n: 0 };
    const mid = list.map((x) => x.r).sort((a, b) => a - b)[Math.floor(list.length / 2)];
    return { rate: Math.round(Math.min(1.6, Math.max(0.5, mid)) * 20) / 20, n: list.length };
  }

  // ---------- 成績(記録タブ) ----------
  let picked = null; // 棒グラフで選んでいる日
  function panel() {
    const d = days(), t0 = Store.dayOf(Store.today());
    const list = Array.from({ length: 14 }, (_, i) => {
      const day = new Date(t0 - (13 - i) * DAY + DAY / 2), key = Store.ymd(day);
      return { day, key, s: d[key] || { all: 0 }, goal: Plan.minsOn(day) || 0 };
    });
    const total = (from) => list.slice(from).reduce((n, x) => n + x.s.all, 0);
    const span = Math.min(7, Math.round((t0 - Store.dayOf(Object.keys(d).sort()[0] || Store.today())) / DAY) + 1); // 数え始めてからの日数(7日まで)
    const head = `
        <h3>学習時間</h3>
        <p class="panel-note">教材を読み、問題を解いている時間を、自動で数えます。3分以上触らないと止まります。${Order.active() ? 'Udemyの動画と、' : ''}IPAの過去問を解いた時間は入りません。</p>`;
    if (!Object.keys(d).length) return `<div class="panel" id="study-panel">${head}<p class="chart-empty">まだ記録がありません。教材や問題を開くと、数え始めます。</p></div>`;
    const max = Math.max(3600, ...list.map((x) => Math.max(x.s.all, x.goal * 60)));
    const h = (s) => Math.round((s / max) * 1000) / 10;
    const kinds = KINDS.map(([k, name]) => ({ name, s: list.reduce((n, x) => n + (x.s[k] || 0), 0) })).filter((x) => x.s >= 30);
    const most = Math.max(...kinds.map((x) => x.s), 1);
    return `
      <div class="panel" id="study-panel">${head}
        <div class="sd-sums">
          <p><span>今日</span><b>${text(today())}</b></p>
          <p><span>この7日間</span><b>${text(total(7))}</b></p>
          <p><span>1日の平均</span><b>${text(total(7) / span)}</b></p>
        </div>
        <div class="sd-chart" role="group" aria-label="日ごとの学習時間(直近2週間)">${list.map((x) => `
          <button class="sd-day" data-day="${x.key}" aria-label="${label(x)}">
            <span class="sd-plot"><i class="sd-bar" style="height:${h(x.s.all)}%"></i>${x.goal ? `<i class="sd-goal" style="bottom:${h(x.goal * 60)}%"></i>` : ''}</span>
            <span class="sd-no">${x.day.getDate()}</span>
          </button>`).join('')}</div>
        <p class="sd-say" id="sd-say" role="status"></p>
        ${list.some((x) => x.goal) ? '<p class="sd-key"><i></i>1日に使える時間の設定</p>' : ''}
        ${kinds.length ? `<div class="reason-stats sd-kinds">${kinds.map((x) => `
          <div class="rs-row"><span class="rs-name">${x.name}</span><span class="rs-bar"><span class="rs-fill" style="width:${Math.round((x.s / most) * 100)}%"></span></span><span class="rs-num">${text(x.s)}</span></div>`).join('')}
        </div>` : ''}
        ${suggestHtml()}
      </div>`;
  }
  const label = (x) => {
    const parts = KINDS.filter(([k]) => (x.s[k] || 0) >= 30).map(([k, name]) => `${name} ${text(x.s[k])}`);
    return `${x.day.getMonth() + 1}/${x.day.getDate()}(${'日月火水木金土'[x.day.getDay()]}) ${text(x.s.all)}${parts.length > 1 ? `: ${parts.join('・')}` : ''}`;
  };
  function bindPanel(root, redraw) {
    const say = root.querySelector('#sd-say');
    const pick = (b) => {
      root.querySelectorAll('.sd-day').forEach((x) => x.classList.toggle('is-on', x === b));
      say.textContent = b.getAttribute('aria-label');
    };
    if (say) {
      root.querySelectorAll('.sd-day').forEach((b) => b.addEventListener('click', () => { picked = b.dataset.day; pick(b); }));
      pick(root.querySelector(`.sd-day[data-day="${picked}"]`) || root.querySelector('.sd-day:last-child'));
    }
    bindSuggest(root, redraw);
  }
  // 実際の時間に合わせるすすめ(ホームのペースの目安と、成績の記録タブに出す)
  function suggestHtml() {
    const x = suggest();
    return x ? `<p class="pace-note sd-fit">最近の学習時間は、<span class="nb">平日 平均${x.habit.weekday}分</span>・<span class="nb">土日 平均${x.habit.holiday}分</span>でした。
      <button class="btn-mini" data-fit="${x.weekday},${x.holiday}">平日${x.weekday}分・土日${x.holiday}分で計画する</button></p>` : '';
  }
  function bindSuggest(root, redraw) {
    root.querySelectorAll('[data-fit]').forEach((b) => b.addEventListener('click', () => {
      const [w, h] = b.dataset.fit.split(',');
      Plan.setBudget('weekday', w);
      Plan.setBudget('holiday', h);
      redraw();
    }));
  }

  const touch = () => { touched = Date.now(); };
  ['pointerdown', 'pointermove', 'wheel', 'touchmove', 'keydown', 'input', 'scroll'].forEach((t) => window.addEventListener(t, touch, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush(); else { last = Date.now(); touch(); }
  });
  window.addEventListener('pagehide', () => { tick(); flush(); });
  setInterval(tick, TICK);

  return { flush, days, today, text, habit, suggest, speed, panel, bindPanel, suggestHtml, bindSuggest };
})();
