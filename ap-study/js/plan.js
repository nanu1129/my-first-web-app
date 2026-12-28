// 試験日から逆算した学習計画: カウントダウン・フェーズ配分・今日のメニュー
// 令和8年度からCBT方式。科目A(旧午前)と科目B(旧午後)は別の期間に、それぞれ期間内の好きな日時を予約して受験する。
const Plan = (() => {
  const DAY = 86400000;
  // IPAが公表した令和8年度の日程(申込期間・科目A・科目Bの実施期間)。受験日はこの期間の中から予約する。
  // last: いまの応用情報技術者試験の最後の回(2026年度で終了すると、経済産業省が 2026-12-22 に発表)
  const SCHEDULES = [
    { name: '令和8年度 前期', apply: ['2026-10-06', '2026-11-07'], a: ['2026-10-28', '2026-11-10'], b: ['2026-11-24', '2026-12-06'] },
    { name: '令和8年度 後期', apply: ['2027-01-27', '2027-02-16'], a: ['2027-02-06', '2027-02-19'], b: ['2027-03-03', '2027-03-15'], last: true },
  ];
  const BOOK_BY = 3; // 受ける日の何日前まで予約できるか(IPAの案内。空席がある場合)
  const DEFAULT_A = '2027-02-06'; // 後期・科目Aの初日(予約した日に変更する)
  const OLD_DEFAULT = '2027-02-21'; // 旧版の既定値(紙の試験を想定していた頃)
  // 1日の復習で出す問題数の上限(基礎固め・演習期・仕上げ・科目B対策)。
  // 仕上げ期は、忘れかけた問題を減らすほど得点につながるので多めに、科目Aのあとは科目Bの演習を優先して少なめにする
  const REVIEW_LIMITS = [40, 40, 60, 10];
  const REVIEW_MIN = 0.7; // 復習1問にかかる時間(分)
  const IPA_URL = 'https://www.ipa.go.jp/shiken/';
  const PAST_URL = 'https://www.ipa.go.jp/shiken/mondai-kaiotu/index.html'; // IPAの過去問題(問題冊子・解答例)

  const midnight = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const parse = (s) => midnight(new Date(`${s}T00:00:00`));
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const jp = (d) => `${d.getMonth() + 1}月${d.getDate()}日`;
  const within = (s, [from, to]) => s >= from && s <= to;

  function examDate() {
    const v = Store.pref('examDate', null);
    return !v || v === OLD_DEFAULT ? DEFAULT_A : v;
  }
  function setExamDate(s) { Store.setPref('examDate', s); }
  function scheduleOf(aStr) { return SCHEDULES.find((sc) => within(aStr, sc.a)) || null; }
  function examBDate() {
    const v = Store.pref('examBDate', null);
    if (v) return v;
    const sc = scheduleOf(examDate());
    return sc ? sc.b[0] : fmt(new Date(parse(examDate()).getTime() + 25 * DAY));
  }
  function setExamBDate(s) { Store.setPref('examBDate', s); }

  // 学習開始日(初回に記録し、以降フェーズの基準として固定する)
  function planStart() {
    let s = Store.pref('planStart', null);
    if (!s) { s = fmt(midnight(new Date())); Store.setPref('planStart', s); }
    return s;
  }

  const cleared = (st) => !!(st && st.cleared);

  // 「今日から計画を立て直す」で決めた各期の日付 { from, inputEnd, drillEnd, done0(その日に終えていたユニット数) }。
  // 試験日を変えて合わなくなったら使わない(元の決め方に戻る)
  function customPlan(examStr) {
    const c = Store.pref('planCustom', null);
    if (!c || !c.from || !c.inputEnd || !c.drillEnd) return null;
    return c.from <= c.inputEnd && c.inputEnd <= c.drillEnd && c.drillEnd < examStr ? c : null;
  }

  // ---- 1日に使える時間(分)。平日と土日で別に設定できる(未設定は null = 制限なし) ----
  const LONG = 120; // 過去問・模試のような長い課題に取り組める日の目安(分)
  function budgets() {
    const n = (k) => { const v = Number(Store.pref(k, 0)); return v > 0 ? v : null; };
    return { weekday: n('minsWeekday'), holiday: n('minsHoliday') };
  }
  function setBudget(kind, mins) { Store.setPref(kind === 'holiday' ? 'minsHoliday' : 'minsWeekday', Number(mins) || 0); }
  const isWeekend = (d) => d.getDay() === 0 || d.getDay() === 6;
  // 今日だけの時間(休みの日や、忙しい日)。日付が変わると、いつもの設定に戻る
  function todayOnly() {
    const x = Store.pref('minsToday', null);
    return x && x.d === fmt(new Date()) && x.v > 0 ? x.v : null;
  }
  function setTodayOnly(mins) { Store.setPref('minsToday', { d: fmt(new Date()), v: Number(mins) || 0 }); }
  // その日に使える時間の設定(分)。未設定は null。usual: 今日だけの時間を見ない
  function minsOn(d, usual) {
    const only = usual ? null : todayOnly(), bud = budgets();
    return only != null && fmt(d) === fmt(new Date()) ? only : isWeekend(d) ? bud.holiday : bud.weekday;
  }
  const OVERHEAD = 25; // 復習と用語カードにかかる時間の目安(分)
  // 1日に使える時間を設定していないときに、計画で見込む時間(分)
  const ASSUME_WEEKDAY = 90, ASSUME_HOLIDAY = 180;
  // 1ユニットにかかる時間の見込み(分)。Udemyと一緒なら講義の時間。マナビットだけなら、
  // 教材を読む時間(図解・例題・ハンズオンを試すので読了目安の1.5倍)+ 一問一答(1問1分)+ 解説の見直し5分。
  // 3ユニット終えたら、実際にかかった時間から、本人の速さに合わせる(study.js)
  const guess = (u) => u.minutes * 1.5 + u.checks.length + 5;
  let mySpeed = { rate: 1, n: 0 };
  const readSpeed = () => { mySpeed = Study.speed(guess); return mySpeed; };
  const siteTime = (u) => Math.round(guess(u) * mySpeed.rate);
  const unitTime = (u) => (Order.active() ? AP.udemy.minsPerUnit : siteTime(u)); // 新しいテーマは講座にないので、いつも siteTime
  // 確認テストを1度受けて、解けなかった問題だけが残ったユニットの、残りの時間(その節を読む + 解き直す)。それまでは元の長さ(full)のまま。
  // 何ユニット進めるかは元の長さで決める(テストを受けた途端に、今日の数が増えないように)
  function restTime(u, full) {
    const st = Stumble.unit(u);
    return st.rest ? Math.min(full, Math.round(st.mins * 1.5 + st.left.length + 2)) : full;
  }
  function unitMinutes(list) {
    const us = list && list.length ? list : Order.units();
    return Math.round(us.reduce((n, u) => n + unitTime(u), 0) / us.length);
  }
  // その日に教材に使える時間(分)。設定がなければ見込みの時間
  function inputMinsOn(d, usual) {
    const bud = budgets(), v = minsOn(d, usual) || (isWeekend(d) ? bud.weekday || ASSUME_HOLIDAY : bud.holiday || ASSUME_WEEKDAY);
    return Math.max(0, v - OVERHEAD);
  }

  // ---- 全部は間に合わないとき: 終えられる分だけを、点につながりやすい順に選ぶ ----
  // 使える時間のうち、教材に充てる割合。演習期からは、3分の1ほどを、過去問・模試・ドリルに回す
  const INPUT_SHARE = 0.85, LATE_SHARE = 0.65;
  // 選び方の設定: 'freq' よく出る順 / 'order' 教材の順番のまま / なし(自動: 演習期に入っても終わりそうにないときだけ、よく出る順)
  const pickMode = () => Store.pref('unitPick', null);
  function setPickMode(m) { Store.setPref('unitPick', m); }
  // from から to の前日までに、教材へ充てられる時間(分)
  function inputMins(from, to, share) {
    let n = 0;
    for (let d = new Date(from); d < to; d = new Date(d.getTime() + DAY)) n += inputMinsOn(d) * share;
    return n;
  }
  // 科目B対策の時期に、1日に解く本番の長さの問題の数。1問に45分(30分で解き、採点して見直す)と、午後演習・解き直し・復習に1時間ほど。
  // 時間の取れる日は2〜3問
  const bigPerDay = (mins) => Math.max(1, Math.min(3, Math.floor((mins - 60) / 50)));
  // 残りのユニットを、時間のわりに出題の多い順に並べる。途中のユニットがあれば、先に終える
  const gain = (u) => Order.seenOf(u) / siteTime(u);
  const byYield = (left, begun) => left.slice().sort((a, b) => (begun ? begun(b) - begun(a) : 0) || gain(b) - gain(a));

  // 今日から計画を立て直す: 残りのユニット数と1日に使える時間から、教材(基礎固め)・演習・仕上げの期間を決める。
  // 教材は長くても残りの期間の55%まで(演習と仕上げの時間を残す)。仕上げは残りの4割(1週間以上)
  function replan() {
    readSpeed();
    const today = midnight(new Date());
    const exam = parse(examDate());
    const days = Math.round((exam - today) / DAY);
    if (days < 3) return false;
    const units = Order.units();
    const left = units.filter((u) => !Store.isUnitCleared(u.id));
    let input = 0;
    if (left.length) {
      let need = left.reduce((n, u) => n + unitTime(u), 0);
      // 使える時間の85%を教材に充てる見込み(体調や予定で進めない日の余裕を残す)
      for (let d = new Date(today); need > 0 && input < days; d = new Date(d.getTime() + DAY)) { need -= inputMinsOn(d) * INPUT_SHARE; input += 1; }
      input = Math.max(Math.min(5, Math.round(days * 0.3)), Math.min(input, Math.round(days * 0.55)));
    }
    const rest = days - input;
    const final = Math.min(rest - 1, Math.max(Math.min(7, Math.round(rest / 2)), Math.round(rest * 0.4)));
    const at = (n) => fmt(new Date(today.getTime() + n * DAY));
    Store.setPref('planCustom', { from: fmt(today), inputEnd: at(input), drillEnd: at(rest - final + input), done0: units.length - left.length });
    return true;
  }
  // 1回の復習で出す問題数。使える時間が短い日は、復習だけで終わらないように減らす(出やすい論点と、忘れかけている問題から出る)
  function reviewLimit(phaseIdx) {
    const max = REVIEW_LIMITS[phaseIdx], b = minsOn(new Date());
    // 使える時間を設定しているときは、その4分の1(仕上げ期は3分の1)ほどを復習に。少なくとも10問
    return b == null ? max : Math.min(max, Math.max(10, Math.floor((b * (phaseIdx === 2 ? 1 / 3 : 1 / 4)) / REVIEW_MIN)));
  }
  // 科目Aのあと(科目B対策の時期)は、復習と用語カードも、科目Bで解く分野(問1 + 選んだ分野)のものだけにする。
  // その分野の一覧を返す。科目Aまでと、分野をまだ決めていないときは null(すべての分野)
  function focusParts() {
    const today = midnight(new Date());
    return today > parse(examDate()) && pmChosen().length ? [...new Set(pmTargets().map((x) => x.part))] : null;
  }
  // 今日の復習に出す問題
  function reviewPool() {
    const only = focusParts(), all = AP.allQuestions || [];
    return only ? all.filter((q) => only.includes(q.partId)) : all;
  }
  // その種類の日(平日/土日)に長い課題を入れてよいか。時間が足りない種類の日は避け、取れる日に回す。
  // どちらの日も足りない設定なら、長く取れる方の日に入れる
  function longOk(bud, holiday) {
    const mine = holiday ? bud.holiday : bud.weekday;
    const other = holiday ? bud.weekday : bud.holiday;
    return mine == null || mine >= LONG || (other != null && other < LONG && mine >= other);
  }
  const longOn = (d, usual) => {
    const only = usual ? null : todayOnly();
    return only != null && fmt(d) === fmt(new Date()) ? only >= LONG : longOk(budgets(), isWeekend(d));
  };

  function compute() {
    readSpeed();
    const today = midnight(new Date());
    const todayStr = fmt(today);
    const exam = parse(examDate());
    let examB = parse(examBDate());
    if (examB <= exam) examB = new Date(exam.getTime() + 21 * DAY); // 科目Bは科目Aより後
    const custom = customPlan(fmt(exam));
    const start = (() => {
      const s = parse(planStart());
      if (custom) return parse(custom.from);
      return s < exam ? s : today; // 試験日を後ろ倒しした場合の保険
    })();
    const stage = today <= exam ? 'A' : (today <= examB ? 'B' : 'done');
    const target = stage === 'B' ? examB : exam;
    const daysLeft = Math.max(0, Math.round((target - today) / DAY));
    const totalDays = Math.max(1, Math.round((exam - start) / DAY));
    const elapsed = Math.max(0, Math.round((today - start) / DAY));
    const sched = scheduleOf(fmt(exam));

    // 進捗の実測
    const units = Order.units(); // 学習順(Udemy講座の順 / サイト標準)
    const udemy = Order.active();
    const unitsTotal = units.length;
    const unitsDone = units.filter((u) => Store.isUnitCleared(u.id)).length;
    let nextUnit = units.find((u) => !Store.isUnitCleared(u.id)) || null;
    const clearedToday = (u) => {
      const st = Store.unitState(u.id);
      return !!(st && st.cleared && fmt(new Date(st.clearedAt || st.at || 0)) === todayStr);
    };
    const clearedAt = (u) => { const st = Store.unitState(u.id); return st.clearedAt || st.at || 0; };
    const doneUnits = units.filter(clearedToday).sort((x, y) => clearedAt(x) - clearedAt(y)); // 今日終えたユニット(終えた順)
    const unitsClearedToday = doneUnits.length;
    const partUnlocked = (p) => {
      const us = AP.lessons.filter((l) => l.partId === p.id && !l.trend).flatMap((l) => l.units);
      return us.length > 0 && us.every((u) => Store.isUnitCleared(u.id));
    };
    const partsDone = AP.parts.filter((p) => cleared(Store.partExamState(p.id))).length;
    const nextPart = AP.parts.find((p) => partUnlocked(p) && !cleared(Store.partExamState(p.id))) || null;
    const caseToday = nextCase() || lowestCase();
    // 午後の過去問: 最後に記録した日
    const pmRecs = Store.pmExams();
    const pmLast = pmRecs.length ? Math.max(...pmRecs.map((r) => r.at)) : 0;
    const pmToday = pmRecs.filter((r) => fmt(new Date(r.at)) === todayStr).length;
    // 科目Bの長文(このサイトの、本番サイズの問題): 次の1問と、最後に解いた日
    const paperLast = Math.max(0, ...(AP.papers || []).map((x) => (Store.caseState(x.id) || {}).at || 0));
    const dueCount = Store.srsDue(reviewPool().map((q) => q.qid)).length;
    const acts = Store.actsToday();
    const weak = typeof Coach !== 'undefined' ? Coach.weakestPart() : null;
    const cardCount = typeof Cards !== 'undefined' ? Cards.todayCount() : 0;
    const lastMock = Store.history().find((h) => h.kind === '模擬試験');
    const mockRecent = lastMock && (Date.now() - lastMock.at) < 3 * DAY;

    // フェーズ配分(科目Aまで: 基礎固め50% → 演習30% → 仕上げ20%。科目Aのあと科目Bまでは科目Bに集中)
    // 各期の終わり: 立て直した計画があればその日付、なければ 基礎固め50% → 演習30% → 仕上げ20%
    const aEnd = custom ? parse(custom.inputEnd) : new Date(start.getTime() + Math.round(totalDays * 0.5) * DAY);
    const bEnd = custom ? parse(custom.drillEnd) : new Date(start.getTime() + Math.round(totalDays * 0.8) * DAY);
    const done0 = custom ? Math.min(units.length, custom.done0 || 0) : 0; // 立て直した日に終えていたユニット数
    const phases = [
      { key: 'input', name: '基礎固め', desc: udemy ? 'Udemyの講義(§2〜13)と一問一答で全範囲を一周し、復習で定着させる' : '教材と一問一答で全ユニットを一周し、復習で定着させる', end: aEnd },
      { key: 'drill', name: '演習期', desc: udemy ? '過去問とUdemyの解説・新しいテーマの教材・弱点ドリルで解く力をつける' : '新しいテーマの教材・本番レベル演習・弱点ドリルで解く力をつける', end: bEnd },
      { key: 'final', name: '科目A 仕上げ', desc: udemy ? '残りの過去問で時間配分を固め、弱点と復習をゼロに近づける' : '模試で時間配分を固め、弱点と復習をゼロに近づける', end: exam },
      { key: 'b', name: '科目B 対策', desc: '選んだ分野の長文・午後の過去問・午後演習で、読み取りと記述に集中する', end: examB },
    ];
    const phaseIdx = stage !== 'A' ? 3 : (today >= bEnd ? 2 : (today >= aEnd ? 1 : 0));
    const phase = phases[phaseIdx];

    // インプットに使える残り日数から1日あたりのペースを算出
    const unitsRemaining = unitsTotal - unitsDone;
    const inputDaysLeft = Math.max(1, Math.round((aEnd - today) / DAY));
    const unitsPerDay = unitsRemaining / inputDaysLeft;
    // 必要なペースを下回らない表し方にする(0.9/日 を「2日に1」と言わない)
    const paceLabel = unitsRemaining === 0
      ? '教材は一周完了'
      : (unitsPerDay > 0.5
        ? `1日 ${Math.ceil(unitsPerDay)} ユニット`
        : `${Math.floor(1 / unitsPerDay)}日に 1 ユニット`);
    // 今日使える時間と、長い課題(過去問・模試)に取り組める日かどうか
    const bud = budgets();
    const holiday = isWeekend(today);
    const budget = minsOn(today), longDay = longOn(today);
    const longLimited = !(longOk(bud, false) && longOk(bud, true)); // 長い課題を入れられる日が限られている
    // 新しいテーマ(直近の試験に出て、基礎の教材にない論点): 基礎を一周したら、遅くとも演習期から始め、
    // 演習期のうちに終える(仕上げの時期まで残っていたら、試験の3日前まで)
    const trends = Order.trendUnits();
    const trendLeft = trends.filter((u) => !Store.isUnitCleared(u.id));
    const doneTrends = trends.filter(clearedToday).sort((x, y) => clearedAt(x) - clearedAt(y));
    const trendEnd = today < bEnd ? bEnd : new Date(exam.getTime() - 3 * DAY);
    const trend = {
      total: trends.length, left: trendLeft.length, next: trendLeft[0] || null, today: doneTrends.length,
      now: stage === 'A' && (phaseIdx >= 1 || unitsRemaining === 0),
      days: Math.max(1, Math.round((trendEnd - today) / DAY)),
    };
    // 使える時間(設定がなければ、見込みの時間)。基礎固めの残りの日数では一周できないとき(over)と、演習期からは、これを超える量は求めない
    const haveW = bud.weekday || bud.holiday || ASSUME_WEEKDAY, haveH = bud.holiday || bud.weekday || ASSUME_HOLIDAY;
    const haveMins = Math.round((5 * haveW + 2 * haveH) / 7);
    const over = stage === 'A' && phaseIdx === 0 && unitsRemaining > 0 && unitsPerDay * unitMinutes() + OVERHEAD > haveMins * 1.3;
    // 残りの教材(基礎 + 新しいテーマ)が、試験の2日前までに終わりそうにないとき: 終えられる分だけを選んで、そこから進める。
    // 基礎固めの間は、追いつけるかもしれないので、選ぶまでは順番どおりに進める(全部は終わらない見込みのときに、すすめるだけ)
    const leftBase = units.filter((u) => !Store.isUnitCleared(u.id)), leftAll = leftBase.concat(trendLeft);
    const inputTo = new Date(exam.getTime() - DAY); // 試験の前日と当日は、新しい範囲に手を付けない
    const past = udemy ? Order.pastStatus() : null;
    // 1日ずつ、何ユニット進めるかを決めていく(今日の課題の数も、これと同じ)。[[日, その日のユニット], …] を返す。
    // 演習期からは、過去問や模試を解く日には、その残りの時間に入る分だけにする。今日の分からは、もう終えた数(did)を引く。
    // その日の数は、元の長さで決める(テストを途中まで解いた途端や、1つ終えるたびに、数が変わらないように)
    const spread = (list, did, time, share, usual) => {
      const out = [];
      let pasts = past ? past.total - past.done : 0, long = midnight(new Date(Math.max(lastMock ? lastMock.at : 0, past ? past.last : 0))).getTime(), i = 0;
      for (let d = new Date(today); d < inputTo && i < list.length; d = new Date(d.getTime() + DAY)) {
        const now = d.getTime() === today.getTime(), final = d >= bEnd, free = inputMinsOn(d, usual), len = Math.max(1, time((now && did[0]) || list[i]));
        const gap = pasts > 0 && longLimited ? 1 : pasts > 0 || final ? 3 : 7; // 長い課題の間隔(日)
        const isLong = d >= aEnd && longOn(d, usual) && (long === d.getTime() || (d.getTime() - long) / DAY >= gap);
        const room = isLong ? free - (past && (pasts > 0 || past.today) ? 180 : final ? 150 : 90) : free * (d < aEnd ? share : LATE_SHARE);
        const n = Math.max(0, Math.max(isLong ? 0 : 1, Math.floor(room / len)) - (now ? did.length : 0));
        if (isLong && !(now && past && past.today)) pasts -= 1; // (今日もう解いた分は、残りの回数から引いてある)
        if (isLong) long = d.getTime();
        out.push([d, list.slice(i, i + n)]);
        i += n;
      }
      return out;
    };
    const listOf = (days) => days.flatMap((x) => x[1]);
    const doneAll = doneUnits.concat(doneTrends);
    const begun = (u) => (Stumble.unit(u).rest || Store.readPos(u.id) !== null ? 1 : 0);
    const sorted = stage === 'A' && daysLeft > 1 ? byYield(leftAll, begun) : [], days = spread(sorted, doneAll, siteTime, INPUT_SHARE);
    // 終わりそうかどうかは、今日はじめる前の残りと、いつもの時間で決める(1つ終えたり、今日だけ時間を変えたりした途端に、進め方が切り替わらないように)
    const morning = sorted.length ? byYield(leftAll.concat(doneAll)) : [];
    const tooMuch = listOf(spread(morning, [], siteTime, INPUT_SHARE, true)).length < morning.length;
    const mode = pickMode();
    let late = null;
    if (sorted.length && (mode === 'freq' || (!mode && phaseIdx >= 1 && tooMuch))) {
      const picks = listOf(days), seen = (list) => list.reduce((n, u) => n + Order.seenOf(u), 0);
      if (!picks.length) picks.push(sorted[0]);
      late = { picks, days, left: sorted.length, share: Math.round((seen(picks) / Math.max(1, seen(sorted))) * 100) };
      nextUnit = picks[0];
    }
    // 順番どおりに進めるとき、期間のうちに終わらない分の進み方(週ごとの予定と、終わる日の見込みに使う)
    const baseDays = stage === 'A' && !late && (over || phaseIdx >= 1) ? spread(leftBase, doneUnits, unitTime, 1) : [];
    // まだ試験に出ていない新しい論点: 出たことのある論点をすべて終えたら、「時間があれば」にすすめる
    const freshLeft = Order.freshUnits().filter((u) => !Store.isUnitCleared(u.id));
    // 今日の復習: 上限(limit)から、今日すでに復習した問題数を引いた残り(left)が「今日の分」。終えたら、期限の来た問題が残っていても完了にする
    const reviewed = acts.review || 0;
    const review = { due: dueCount, limit: reviewLimit(phaseIdx) };
    review.left = Math.max(0, review.limit - reviewed);
    const recommended = Math.max(10, Math.round(Math.max(unitsPerDay, 0) * 6) + Math.min(dueCount, review.limit));

    // 予定どおりか(インプット期の進み具合を基準に判定)
    const inputTotalDays = Math.max(1, Math.round((aEnd - start) / DAY));
    const expectedUnits = Math.min(unitsTotal, Math.round(done0 + (unitsTotal - done0) * Math.min(1, elapsed / inputTotalDays)));
    const diff = unitsDone - expectedUnits;
    const onTrack = diff > 0 ? 'ahead' : (diff >= -2 ? 'ontrack' : 'behind');

    // 申込みの案内(申込開始の3週間前から締切まで)。科目Aを受けたあとは、申込みが済んでいるので出さない
    let apply = null;
    if (sched && stage === 'A') {
      const from = parse(sched.apply[0]), to = parse(sched.apply[1]);
      if (today <= to) {
        apply = {
          from, to, open: today >= from, soon: today >= new Date(from.getTime() - 21 * DAY),
          by: new Date(Math.min(to.getTime(), exam.getTime() - BOOK_BY * DAY)), // 予約できる最後の日
          done: !!Store.pref(`applied-${sched.name}`, false), key: `applied-${sched.name}`, name: sched.name,
          aRange: sched.a.map(parse), bRange: sched.b.map(parse),
        };
      }
    }

    // ---- 今日のメニュー(上から順に取り組む) ----
    // mins: これからかかる時間 / spent: 今日その課題に使った時間(分)。使った時間も数えないと、終えるたびに別の課題が繰り上がって、いつまでも終わらない
    const timeOf = (list, one) => list.reduce((n, u) => n + one(u), 0);
    const tasks = [];
    const add = (t) => tasks.push(Object.assign({ done: false }, t));
    // 科目Bの解き直し: できなかった設問だけを、3日たったら1日1題。科目Bの直前は、新しい問題よりこちらを優先して、1日3題まで
    const lastDays = stage === 'B' && daysLeft <= 3;
    const redoTask = () => {
      const due = Redo.due(), did = acts.redo || 0, n = Math.min(lastDays ? 3 : 1, due.length + did) - did, next = due[0];
      if (n > 0) {
        add({
          act: 'redo', id: next.key, label: n > 1 ? `科目Bの解き直し ${n}題` : `科目Bの解き直し: ${next.src.title}`,
          sub: `${n > 1 ? `次は「${next.src.title}」。` : ''}前にできなかった${next.n}問だけを、もう一度解く`,
          mins: due.slice(0, n).reduce((m, x) => m + x.mins, 0), spent: did * 10,
        });
      } else if (did) add({ act: 'redo', id: next ? next.key : null, label: '科目Bの解き直し', sub: `今日 ${did}題 解き直しました${due.length ? `(残り${due.length}題)` : ''}`, done: true, spent: did * 10 });
    };
    if (dueCount > 0 || reviewed) {
      const n = Math.min(dueCount, review.left), spent = Math.round(reviewed * REVIEW_MIN);
      add(n > 0
        ? {
          act: 'review', label: `今日の復習 ${reviewed ? 'あと' : ''}${n}問`, mins: Math.ceil(n * REVIEW_MIN), spent,
          sub: `${reviewed ? `今日 ${reviewed}問 復習しました。` : ''}${dueCount <= n ? '忘れかけた問題を思い出して定着させる'
            : `${focusParts() ? '科目Bで解く分野の問題を、' : ''}本番によく出る論点と、忘れかけているものから`}`,
        }
        : { act: 'review', label: '今日の復習', sub: `今日 ${reviewed}問 復習しました${dueCount ? '。押すと、続けて復習できます' : ''}`, done: true, spent });
    }
    if (stage === 'B') redoTask();
    if (late) {
      // よく出る順に進めるとき: 基礎と新しいテーマを分けずに、選んだ順に出す
      const did = doneAll, full = siteTime(nextUnit), rest = restTime(nextUnit, full), spent = timeOf(did, siteTime);
      const n = Math.max(1, did.length + (days.length ? days[0][1].length : 0)); // 今日の数。少なくとも1つ
      const test = Stumble.unit(nextUnit);
      add(did.length >= n
        ? { act: 'unit', id: nextUnit.id, done: true, label: `よく出る順に ${n}ユニット 進める`, sub: `今日 ${did.length}ユニット 完了`, spent }
        : {
          act: 'unit', id: nextUnit.id, label: `よく出る順に ${n - did.length}ユニット 進める`,
          sub: `${rest < full || Store.readPos(nextUnit.id) !== null ? '続き' : '次'}: ${nextUnit.title}${test.rest ? `(残り${test.left.length}問)` : ''}。直近8回の試験で${Order.seenOf(nextUnit)}問 出た論点`,
          mins: rest + full * (n - did.length - 1), spent: spent + full - rest,
        });
    }
    if (!late && stage === 'A' && !unitsRemaining && unitsClearedToday) {
      add({ act: 'unit', id: doneUnits[doneUnits.length - 1].id, done: true, label: '教材を進める', sub: `今日 ${unitsClearedToday}ユニット 完了。基礎の教材を、すべて終えました`, spent: timeOf(doneUnits, unitTime) });
    }
    if (!late && stage === 'A' && unitsRemaining > 0) {
      // 今日の数は、今日はじめる前の残りと、今日最初のユニットの長さで決める(1つ終えるたびに、数が変わらないように)
      const before = unitsRemaining + unitsClearedToday;
      const needPerDay = before / (phaseIdx === 0 ? inputDaysLeft : Math.max(1, Math.min(7, daysLeft - 1))); // 基礎固めを過ぎていたら、1週間で終える
      const unitMins = unitTime(doneUnits[0] || nextUnit);
      let n = Math.max(1, Math.ceil(needPerDay));
      if (budget != null) {
        // 使える時間を設定しているとき: 1週間に必要な数を、平日と土日の時間の比で割りふる(その日に収まる数まで)
        const wB = Math.max(0, haveW - OVERHEAD), hB = Math.max(0, haveH - OVERHEAD);
        const weekB = 5 * wB + 2 * hB, dayB = Math.max(0, budget - OVERHEAD);
        const share = weekB > 0 ? Math.ceil((needPerDay * 7 * dayB) / weekB) : 1;
        n = Math.max(1, Math.min(share, Math.max(1, Math.floor(dayB / unitMins))));
      } else if (over || phaseIdx >= 1) n = Math.min(n, Math.max(1, Math.floor(inputMinsOn(today) / unitMins)));
      n = Math.min(n, before);
      const done = unitsClearedToday >= n;
      const full = unitTime(nextUnit), rest = restTime(nextUnit, full);
      const leftMins = rest + full * (Math.max(1, n - unitsClearedToday) - 1), spent = timeOf(doneUnits, unitTime) + full - rest;
      const sec = udemy ? Order.sectionOf(nextUnit.id) : null;
      const progress = unitsClearedToday ? `(今日 ${unitsClearedToday}/${n})` : '';
      const at = Store.readPos(nextUnit.id), test = Stumble.unit(nextUnit);
      const next = test.rest ? `続き: ${nextUnit.title}(残り${test.left.length}問)` : at === null ? `次: ${nextUnit.title}`
        : `続き: ${nextUnit.title}(${at < nextUnit.sections.length ? `${at + 1}節目` : '確認テスト'}から)`;
      add(sec
        ? {
          act: 'unit', id: nextUnit.id, done,
          label: `Udemy §${sec.no}「${sec.title}」→ 一問一答 ${n}ユニット`,
          sub: done ? `今日 ${unitsClearedToday}ユニット 完了` : `${next}${progress}。動画を見てから要点まとめと一問一答へ`,
          mins: leftMins, spent,
        }
        : {
          act: 'unit', id: nextUnit.id, done,
          label: `${phaseIdx === 0 ? '' : '残りの'}教材を ${n}ユニット 進める`,
          sub: done ? `今日 ${unitsClearedToday}ユニット 完了` : `${next}${progress}`,
          mins: leftMins, spent,
        });
    }
    if (!late && trend.now && (trend.left || trend.today)) {
      const full = trend.next ? siteTime(trend.next) : 0, rest = trend.next ? restTime(trend.next, full) : 0;
      const spent = timeOf(doneTrends, siteTime) + full - rest, left = rest < full ? `(残り${Stumble.unit(trend.next).left.length}問)` : '';
      // 期間内に終わる数。使える時間を設定しているときは、その半分までに収める(今日の数は、今日最初のユニットの長さで決める)
      const cap = budget == null ? 2 : Math.max(1, Math.floor((budget - OVERHEAD) / 2 / Math.max(1, siteTime(doneTrends[0] || trend.next))));
      const n = Math.min(cap, Math.max(1, Math.ceil((trend.left + trend.today) / trend.days)));
      if (trend.today >= n || !trend.left) add({ act: 'trend', id: (trend.next || trends[0]).id, label: '新しいテーマ', sub: `今日 ${trend.today}ユニット 完了${trend.left ? `(残り${trend.left})` : '。すべて終えました'}`, done: true, spent });
      else {
        add({
          act: 'trend', id: trend.next.id, mins: rest + full * (n - trend.today - 1), spent,
          label: n > 1 ? `新しいテーマ ${n}ユニット` : `新しいテーマ: ${trend.next.title}${left}`,
          sub: `${n > 1 ? `${left ? '続き' : '次'}: ${trend.next.title}${left}。` : ''}直近8回の試験で${Order.seenOf(trend.next)}問 出た論点(残り${trend.left}ユニット)`,
        });
      }
    }
    if (trend.now && !trend.left && freshLeft.length) {
      add({
        act: 'trend', id: freshLeft[0].id, optional: true, mins: siteTime(freshLeft[0]), label: `新しい論点: ${freshLeft[0].title}`,
        sub: `2025〜2026年の制度や技術。まだ試験に出ていないので、時間のある日に(残り${freshLeft.length}ユニット)`,
      });
    }
    // パートを終えたら、基礎固めの時期でも一度は本番レベル演習に挑戦する(覚えた直後に本番形式で確かめる)
    if (stage === 'A' && acts.part) {
      add({ act: 'part', id: nextPart ? nextPart.id : null, label: '本番レベル演習', sub: `今日 ${acts.part}回 解きました${nextPart ? `。次は「${nextPart.name}」` : ''}`, done: true, spent: acts.part * 20 });
    } else if (stage === 'A' && nextPart && (phaseIdx >= 1 || !Store.partExamState(nextPart.id))) {
      add({ act: 'part', id: nextPart.id, label: `本番レベル演習: ${nextPart.name}`, sub: '正答率60%以上でパートクリア', mins: 20 });
    }
    if (stage === 'A' && acts.weak) {
      const names = AP.parts.filter((p) => acts[`weak:${p.id}`]).map((p) => p.name);
      add({ act: 'weak', id: weak ? weak.part.id : null, label: `弱点ドリル${names.length ? `: ${names.join('・')}` : ''}`, sub: `今日 ${acts.weak * 10}問 解きました`, done: true, spent: acts.weak * 10 });
    } else if (stage === 'A' && (phaseIdx >= 1 || unitsDone >= 6) && weak) {
      add({ act: 'weak', id: weak.part.id, label: `弱点ドリル: ${weak.part.name} 10問`, sub: weak.reason, mins: 10 });
    }
    if (stage === 'A' && phaseIdx >= 1) {
      const did = acts.drill || 0, left = Math.max(0, 10 - did);
      add({ act: 'drill', label: did && left ? `計算ドリル あと${left}問` : '計算ドリル 10問', sub: left ? '数値が変わっても解ける状態に' : `今日 ${did}問 解きました`, done: !left, mins: left, spent: did });
    }
    // 仕上げの時期: 要点を、過去問によく出る順に思い出す(暗記タブの「要点まとめ」)。全部の節を見直したら出さない
    if (stage === 'A' && phaseIdx === 2) {
      const rk = Rank.status(), did = acts.points || 0;
      const n = Math.min(Rank.PER_DAY, rk.left + did);
      if (n) {
        add(did >= n
          ? { act: 'points', label: '要点をよく出る順に思い出す', sub: `今日 ${did}節 見直しました(${rk.done}/${rk.total}節)`, done: true, spent: Math.round(did * 1.5) }
          : { act: 'points', label: `要点をよく出る順に思い出す ${n - did}節`, sub: `次: ${rk.next.sec.h}(直近8回で${rk.next.tags.length}問)`, mins: Math.ceil((n - did) * 1.5), spent: Math.round(did * 1.5) });
      }
    }
    // 過去問の解き直し: 間違い直しノートに残っている問題を、毎日少しずつ(解いた当日の回は、日をあけるために入れない)
    const redo = PastNote.redoStatus();
    const redoDone = acts.pastredo || 0;
    if (stage === 'A' && (redo.due > 0 || redoDone)) {
      const n = Math.min(PastNote.REDO_PER_DAY, redo.due + redoDone);
      add(redoDone >= n
        ? { act: 'pastredo', label: '過去問の解き直し', sub: `今日 ${redoDone}問 解き直しました${redo.left ? `(残り${redo.left}問)` : ''}`, done: true, spent: redoDone * 4 }
        : {
          act: 'pastredo', id: redo.next.id, label: `過去問の解き直し ${n - redoDone}問`,
          sub: `${redo.next.name}${redo.dueExams > 1 ? 'ほか' : ''}の間違い(残り${redo.due}問)。解説を読んでから、何も見ずにもう一度解く`, mins: (n - redoDone) * 4, spent: redoDone * 4,
        });
    }
    // Udemy講座の過去問解説(§14〜23): 演習期からは、本物の過去問を解いてから解説動画で見直す(3日に1回)
    // 時間の取れる日が限られている設定(平日は短い、など)では、3日おきではなく、取れる日ごとに1回
    if (past && stage === 'A' && phaseIdx >= 1 && (past.today || (past.next && longDay && (longLimited || !past.recent)))) {
      add(past.today
        ? { act: 'udemy', label: '過去問1回分 + Udemyの解説', sub: `今日1回分を終えました(${past.done}/${past.total}回)`, done: true, spent: 180 }
        : {
          act: 'udemy', label: `過去問(${past.next.exam})→ Udemy §${past.next.no} の解説`,
          sub: 'IPAの過去問題80問を150分で解き、間違えた番号を「間違い直しノート」に付けてから、解説動画を見る', mins: 180,
        });
    }
    // 模試: Udemy講座を使う場合は、過去問をすべて終えてから(本物の過去問を優先する)
    // 中断した模試があるときは、時期にかかわらず、その続きを案内する
    const savedMock = stage === 'A' ? Quiz.loadMock() : null;
    if (savedMock) {
      const leftMin = Math.ceil(savedMock.remainSec / 60);
      add({ act: 'mock', label: '模擬試験の続き', sub: `中断したところから再開(解答 ${savedMock.answered}/${savedMock.total}問 ・ 残り時間 約${leftMin}分)`, mins: leftMin });
    } else if (stage === 'A' && phaseIdx === 2 && (acts.mock || (longDay && (longLimited || !mockRecent))) && (!past || !past.next)) {
      add({ act: 'mock', label: '模擬試験(科目A形式・80問)', sub: '3日に1回。本番と同じ150分で時間配分を練習', done: !!acts.mock, mins: 150 });
    } else if (stage === 'A' && phaseIdx === 1 && !udemy && (acts.mock || (longDay && !(lastMock && Date.now() - lastMock.at < 7 * DAY)))) {
      // マナビットだけで学ぶ場合の演習期: 週に1回、40問の模試で、解く力と時間の感覚を確かめる
      add({ act: 'mock', label: '模擬試験(40問・75分)', sub: '週に1回。全分野から本番と同じ形式で出題。間違えた問題は教材で確認', done: !!acts.mock, mins: 90 });
    }
    // 科目B: 演習期に入ったら解く分野を決め、週に1問は本番の長さの問題を解いて、記述に慣れておく。科目B期は毎日。
    // はじめは、採点と解説の付く「科目Bの長文」。選んだ分野を一通り解いたら、IPAの午後の過去問へ進む
    const lastB = Store.pref('pmMock', null); // 最後に解いた「科目Bの模試」 { at, score, total }
    const mockBToday = !!lastB && fmt(new Date(lastB.at)) === todayStr, mockBDone = !!lastB && lastB.at > exam.getTime();
    const mockB = stage === 'B' && !acts.paper && !pmToday ? mockBTask(daysLeft, longDay, mockBDone) : null;
    // 今日解く数。科目B期は、時間の取れる日(土日など)に2〜3問。直前の3日間は、解き直しを優先して1問
    const big = stage === 'B' && !lastDays ? bigPerDay(budget != null ? budget : holiday ? haveH : haveW) : 1, bigDid = (acts.paper || 0) + pmToday;
    if (stage === 'B' || (stage === 'A' && phaseIdx >= 1)) {
      if (!pmChosen().length) {
        add({ act: 'pmfields', label: '科目Bで解く分野を決める', sub: '問1(情報セキュリティ)は必須。残り10分野から得意な4分野を選ぶ', mins: 5 });
      } else if (mockBToday) {
        add({ act: 'mockb', label: '科目Bの模試', sub: `今日 ${lastB.score}点(${lastB.total}点満点)。×と△のところは、答えの根拠を本文で確かめる`, done: true, spent: 180 });
        if (pmToday) add({ act: 'pmpast', label: '午後の過去問', sub: `今日 ${pmToday}問 解きました`, done: true, spent: pmToday * 40 });
      } else if (mockB) {
        add(mockB);
      } else if (stage === 'B' || bigDid || Date.now() - Math.max(pmLast, paperLast) >= 7 * DAY) {
        const next = bigNext(big - bigDid), n = next.length, q = next[0];
        const names = { paper: '科目Bの長文', pmpast: '午後の過去問' };
        const kinds = n ? [...new Set(next.map((x) => x.act))] : ['paper', 'pmpast'].filter((k) => (k === 'paper' ? acts.paper : pmToday));
        const name = kinds.length > 1 ? '科目Bの問題' : names[kinds[0]], spent = (acts.paper || 0) * 45 + pmToday * 40;
        if (n) {
          add({
            act: q.act, id: q.id, label: n > 1 ? `${name} ${n}問` : `${name}: ${q.title}`,
            sub: `${stage === 'B' ? '' : '週に1問。'}${bigDid ? `今日 ${bigDid}問 解きました。` : ''}${n > 1 ? `次は「${q.title}」。1問${q.how}` : `${q.lead}${q.how}`}`,
            mins: next.reduce((m, x) => m + x.mins, 0), spent,
          });
        } else if (bigDid) {
          add({ act: kinds[0], label: name, sub: `今日 ${bigDid}問 解きました${kinds.length > 1 ? `(長文 ${acts.paper}問・過去問 ${pmToday}問)` : ''}`, done: true, spent });
        }
      }
    }
    if (stage === 'A') redoTask();
    if ((stage === 'B' && !mockB && !mockBToday) || (stage === 'A' && phaseIdx === 2)) {
      if (acts.case) add({ act: 'case', id: caseToday ? caseToday.id : null, label: '午後演習', sub: `今日 ${acts.case}題 解きました${caseToday ? `。次は「${caseToday.title}」` : ''}`, done: true, spent: acts.case * 30 });
      else if (caseToday) add({ act: 'case', id: caseToday.id, label: `午後演習: ${caseToday.title}`, sub: '長文から根拠を拾い、記述は字数内でまとめる', mins: 30 });
    }
    if (stage === 'B' && udemy && (!Order.watched()[24] || Order.sameDay(Order.watched()[24]))) {
      const w24 = Order.watched()[24];
      add({ act: 'udemy', label: 'Udemy §24「午後問題対策用 小問題」', sub: w24 ? '見終えました' : '記述式の答え方に慣れる。見終えたら講座の進み具合にチェック', done: !!w24, mins: 60 });
    }
    if (stage === 'B') {
      const nextTrace = Trace.next();
      add(acts.trace
        ? { act: 'trace', id: nextTrace.id, label: 'アルゴリズムトレース', sub: `今日 ${acts.trace}本 追いました。次は「${nextTrace.title}」`, done: true, spent: acts.trace * 10 }
        : { act: 'trace', id: nextTrace.id, label: `アルゴリズムトレース: ${nextTrace.title}`, sub: '変数の変化を1行ずつ正確に追う', mins: 10 });
    }
    if (cardCount > 0 || acts.cards) {
      add(cardCount > 0
        ? { act: 'cards', label: `用語カード ${cardCount}枚`, sub: focusParts() ? '科目Bで解く分野の、忘れかけた用語と新しい用語' : '忘れかけた用語と、新しい用語', mins: Math.ceil(cardCount / 4), spent: Math.round((acts.cards || 0) / 4) }
        : { act: 'cards', label: '用語カード', sub: `${acts.cards}枚 確認しました`, done: true, spent: Math.round(acts.cards / 4) });
    }
    // 会場と日時を予約できるのは、受ける日の3日前まで。それを過ぎたら、この日の申込みはもうできないので出さない
    if (apply && apply.open && !apply.done && daysLeft >= BOOK_BY) {
      tasks.unshift({ act: 'apply', label: '受験の申込み(CBTの会場と日時を予約)', sub: `${jp(exam)}に受けるなら、予約は${jp(apply.by)}まで(空席がある場合)`, done: false, mins: 15 });
    }
    // 試験の前日と当日: 新しいことは始めない。持ち物を確かめて、いつもの復習だけにする(本番ガイドと同じ)
    if (stage !== 'done' && daysLeft <= 1) {
      const keep = tasks.filter((t) => ['review', 'points', 'cards'].includes(t.act));
      tasks.splice(0, tasks.length, {
        act: 'guide', label: daysLeft ? '持ち物と、当日の流れを確かめる' : '持ち物を確かめて出かける',
        sub: daysLeft ? '本人確認書類・予約した会場と時刻・会場までの行き方' : '開始の15分前までに受付をする', done: Guide.ready(), mins: 5,
      }, ...keep);
    }
    // ---- 使える時間が設定されていれば、その時間に収まる分を「今日やること」、残りを「時間があれば」に分ける ----
    // 復習・用語カード(忘れる前に見直すもの)と、その時期の中心になる課題1つは、必ず「今日やること」に入れる
    if (budget != null) {
      const always = new Set(['apply', 'guide', 'review', 'cards', 'pmfields']);
      // 中心になる課題: 教材 → 過去問・模試 → 週1回の科目Bの問題 → 演習・ドリル の順で、今日あるものを1つ
      const mainOrder = stage === 'B'
        ? [...(lastDays ? ['redo'] : []), 'mockb', 'paper', 'pmpast', 'case', 'udemy', 'trace']
        : [...(late ? ['udemy', 'mock'] : []), 'unit', 'udemy', 'mock', 'paper', 'pmpast', 'trend', 'part', 'weak', 'drill', 'case'];
      const main = mainOrder.map((a) => tasks.find((t) => t.act === a)).find(Boolean) || null;
      // その課題の分の時間 = 今日もう使った時間 + これからかかる時間。終えた課題も数える(空いた分に、次の課題を足さない)
      const cost = (t) => (t.done ? (t.spent == null ? t.mins || 0 : t.spent) : (t.spent || 0) + (t.mins || 0));
      let used = 0;
      tasks.forEach((t) => { if (t.done || always.has(t.act) || t === main) { t.core = true; used += cost(t); } });
      tasks.forEach((t) => {
        if (t.core || t.optional) return;
        if (used + cost(t) <= budget) { t.core = true; used += cost(t); } else t.optional = true;
      });
    }
    const nextTask = tasks.find((t) => !t.done && !t.optional) || null;

    // ---- 進み具合の目安: 今日までにどこまで進んでいるべきか、これからどのペースで進めるか ----
    const pace = (() => {
      if (stage === 'done') return null;
      const inputTotal = Math.max(1, Math.round((aEnd - start) / DAY));
      // その日までに終えているべきユニット数(基礎固めの期間で均等に一周する計画)
      const unitsBy = (d) => Math.min(unitsTotal, Math.round(done0 + (unitsTotal - done0) * Math.min(1, Math.max(0, (d - start) / DAY / inputTotal))));
      const expUnits = stage === 'A' ? unitsBy(today) : unitsTotal;
      const secOf = (u) => (udemy && u ? Order.sectionOf(u.id) : null);
      const expSec = expUnits > 0 ? secOf(units[expUnits - 1]) : null;
      const nowSec = secOf(nextUnit);
      // 基礎固めの終わりまでに教材を一周するためのペース(過ぎていたら、1週間で)
      const daysToInputEnd = Math.max(1, Math.round((aEnd - today) / DAY));
      const perDay = unitsRemaining / (phaseIdx === 0 ? daysToInputEnd : Math.max(1, Math.min(7, daysLeft - 1)));
      const sunday = new Date(today.getTime() + ((7 - today.getDay()) % 7) * DAY);
      const minsPerUnit = unitMinutes();
      // 最近2週間のペースのまま進めたときに、教材が一周する日
      const since = today.getTime() - 14 * DAY;
      const recent = units.filter((u) => {
        const st = Store.unitState(u.id);
        return st && st.cleared && (st.clearedAt || st.at || 0) >= since;
      }).length;
      const finish = unitsRemaining && recent ? new Date(today.getTime() + Math.ceil(unitsRemaining / (recent / 14)) * DAY) : null;
      // 演習期からの過去問(Udemy §14〜23 の解説とセット。3日に1回)
      const pastTotal = past ? past.total : 0;
      const pastDone = past ? past.done : 0;
      const pastExp = past && stage === 'A' && today >= aEnd ? Math.min(pastTotal, Math.floor((today - aEnd) / DAY / 3) + 1) : 0;
      const pastLeft = pastTotal - pastDone;
      const daysToExam = Math.max(1, Math.round((exam - today) / DAY));
      // 残りの過去問を、試験の3日前までに終えるための間隔(日)
      const pastEvery = pastLeft > 0 && stage === 'A' ? Math.max(1, Math.floor(Math.max(1, daysToExam - 3) / pastLeft)) : null;
      // 1日の学習時間の目安(分): 教材 + 過去問(解く150分 + 見直し60分)+ 復習・用語カード
      const inputDay = Math.round(perDay * minsPerUnit);
      const pastMins = phaseIdx >= 1 && pastLeft ? Math.round((pastLeft * 210) / daysToExam) : 0;
      const trendMins = trend.now ? Math.round(trendLeft.reduce((n, u) => n + siteTime(u), 0) / trend.days) : 0;
      const needMins = inputDay + pastMins + trendMins + (phaseIdx === 0 ? OVERHEAD : OVERHEAD + 10);
      const capped = stage === 'A' && (!!late || over || (phaseIdx >= 1 && needMins > haveMins)); // 使える時間いっぱいまで
      const dailyMins = capped ? haveMins : needMins;
      // 科目B対策の時期: 1日に解く本番の長さの問題の数と、かかる時間(平日・土日)
      const bigs = [haveW, haveH].map((have) => { const n = lastDays ? 1 : bigPerDay(have); return { n, mins: Math.max(45, Math.min(have, 45 * n + 45)) }; });
      // 教材の残りが終わる日
      const inputDone = baseDays.length ? baseDays[baseDays.length - 1][0] : null;
      // 設定した時間(平日・土日)で進めた場合の見通し。片方だけ設定されていれば、もう片方も同じとみなす
      const w = bud.weekday || bud.holiday, h = bud.holiday || bud.weekday;
      let budgetPlan = null;
      if (w && stage === 'A' && phaseIdx === 0 && unitsRemaining > 0) {
        const weekUnits = (5 * Math.max(0, w - OVERHEAD) + 2 * Math.max(0, h - OVERHEAD)) / minsPerUnit;
        const needWeekMins = Math.ceil(perDay * 7 * minsPerUnit) + 7 * OVERHEAD;
        const haveWeekMins = 5 * w + 2 * h;
        const finishBy = weekUnits > 0 ? new Date(today.getTime() + Math.ceil(unitsRemaining / (weekUnits / 7)) * DAY) : null;
        budgetPlan = { weekUnits, needWeekMins, haveWeekMins, finishBy, enough: !!finishBy && finishBy <= aEnd };
      }
      // 過去問に取り組める日(時間の取れる日)が、試験の2日前までに何日あるか
      let longDays = 0;
      if (stage === 'A') {
        for (let d = new Date(today); d < inputTo; d = new Date(d.getTime() + DAY)) if (longOn(d)) longDays += 1;
      }
      return {
        w, h, budgetPlan, longDays, longLimited,
        expUnits, expSec, nowSec, sunday, perDay, minsPerUnit, recent, finish,
        pastTotal, pastDone, pastExp, pastLeft, pastEvery, daysToExam, dailyMins, aEnd, bEnd, inputDone,
        over, capped, haveW, haveH, bigs, lastDays,
        // 計画を立て直しても、残りの教材を一周できない見込み(よく出る順に進めることを、すすめる)
        suggest: over && mode !== 'order'
          && leftBase.reduce((n, u) => n + unitTime(u), 0) > inputMins(today, new Date(today.getTime() + Math.round(daysLeft * 0.55) * DAY), INPUT_SHARE),
      };
    })();

    // ---- 週ごとの予定(今週から科目Bの週まで。月曜はじまり) ----
    const weeks = (() => {
      if (stage === 'done') return [];
      const monday = (d) => { const x = midnight(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
      const list = [];
      for (let w = monday(today); w <= examB; w = new Date(w.getTime() + 7 * DAY)) {
        list.push({ from: w, to: new Date(w.getTime() + 6 * DAY), units: [], trends: [], parts: [], phases: new Set(), items: [] });
      }
      const weekOf = (d) => list.find((x) => d >= x.from && d <= x.to);
      // 日ごとの期: 0 基礎固め / 1 演習期 / 2 仕上げ(科目Aの日まで)/ 3 科目B対策
      for (let d = new Date(today); d <= examB; d = new Date(d.getTime() + DAY)) {
        const k = d <= exam ? (d < aEnd ? 0 : (d < bEnd ? 1 : 2)) : 3;
        const wk = weekOf(d);
        if (wk) wk.phases.add(k);
      }
      // 教材の残り: 基礎固めの終わりまでに、その日に使える時間に比例して割りふる
      if (late || baseDays.length) {
        // 期間のうちには終わらないとき: 1日に進められる数ずつ、終わるところまで
        (late ? late.days : baseDays).forEach(([d, us]) => { const wk = weekOf(d); if (wk) wk.units.push(...us); });
      } else if (stage === 'A' && leftBase.length) {
        const span = [];
        for (let d = new Date(today); d < aEnd && d < inputTo; d = new Date(d.getTime() + DAY)) span.push(d);
        const cap = span.map((d) => inputMinsOn(d) || 1);
        const total = cap.reduce((a, b) => a + b, 0);
        let acc = 0, di = 0;
        leftBase.forEach((u, i) => {
          const target = ((i + 1) / leftBase.length) * total;
          while (di < span.length - 1 && acc + cap[di] < target - 1e-9) { acc += cap[di]; di += 1; }
          const wk = span[di] && weekOf(span[di]);
          if (wk) wk.units.push(u);
        });
      }
      // 新しいテーマの残り: 演習期に入ったら(基礎が終わっていれば今日から)、1日1ユニット。日数が足りなければ、その分だけ増やす
      if (stage === 'A' && trendLeft.length && !late && daysLeft > 1) {
        const from = trend.now ? today : aEnd;
        const span = Math.max(1, Math.round((trendEnd - from) / DAY));
        const per = Math.ceil(trendLeft.length / span);
        trendLeft.forEach((u, i) => {
          const wk = weekOf(new Date(from.getTime() + Math.floor(i / per) * DAY));
          if (wk) wk.trends.push(u);
        });
      }
      // 本番レベル演習(まだクリアしていないパート): 演習期の週に、順に割りふる
      const drillWeeks = list.filter((w) => w.phases.has(1));
      const partsLeft = AP.parts.filter((x) => !cleared(Store.partExamState(x.id)));
      if (drillWeeks.length && partsLeft.length) {
        const per = Math.ceil(partsLeft.length / drillWeeks.length);
        drillWeeks.forEach((w, i) => { w.parts = partsLeft.slice(i * per, (i + 1) * per); });
      }
      const partName = (id) => (AP.parts.find((x) => x.id === id) || { name: id }).name;
      const chosen = pmChosen().length > 0;
      let askedFields = false;
      let longLeft = papersLeft().length; // 科目Bの長文: 演習期と仕上げの時期は、週に1問ずつ
      const bigW = bigPerDay(haveW), bigH = bigPerDay(haveH);
      const mockWeek = weekOf(new Date(examB.getTime() - 5 * DAY)); // 科目Bの模試は、試験の5日ほど前まで
      // 申込みは、受け付けが始まる週(始まっていれば今週)に1回だけ載せる
      const applyWeek = apply && !apply.done && daysLeft >= BOOK_BY ? weekOf(today > apply.from ? today : apply.from) : null;
      return list.map((w) => {
        const it = [];
        const add2 = (kind, text, detail) => it.push(detail ? { kind, text, detail } : { kind, text });
        if (w === applyWeek) add2('apply', `受験の申込み(${jp(apply.from)}〜${jp(apply.to)})。早めに会場と日時を予約する${sched.last ? '(いまの応用情報技術者試験は、この回が最後)' : ''}`);
        if (w.units.length) {
          const groups = [];
          w.units.forEach((u) => {
            const pid = Order.partIdOf(u.id);
            let g = groups.find((x) => x.pid === pid);
            if (!g) groups.push(g = { pid, us: [] });
            g.us.push(u);
          });
          add2('input', `教材と一問一答 ${w.units.length}ユニット${late ? '(よく出るものから)' : ''}`, groups.map((g) => `${partName(g.pid)}: ${g.us.map((u) => u.title).join('・')}`));
        }
        if (w.trends.length) add2('drill', `新しいテーマ ${w.trends.length}ユニット(1日${Math.ceil(w.trends.length / 7)}つを目安に)`, [w.trends.map((u) => u.title).join('・')]);
        if (w.phases.has(1)) {
          if (udemy) add2('drill', 'IPAの過去問を週2回(150分)→ 間違えた問題をUdemyの解説と間違い直しノートで見直す');
          else {
            if (w.parts.length) add2('drill', `本番レベル演習: ${w.parts.map((x) => x.name).join('・')}`);
            add2('drill', '模擬試験(40問・75分)を1回。間違えた問題は教材で確かめる');
          }
          add2('drill', '弱点ドリル・計算ドリルを平日に少しずつ');
          if (!chosen && !askedFields) { add2('b', '科目Bで解く分野を決める(問1+4分野)'); askedFields = true; }
        }
        const examWeekA = exam >= w.from && exam <= w.to;
        const examWeekB = examB >= w.from && examB <= w.to;
        if (w.phases.has(2)) {
          if (examWeekA) {
            if (today < exam) add2('final', `${w.from > today || daysLeft > 1 ? '試験の2〜3日前に、最後の模擬試験(80問)を1回。' : ''}前日は公式集と、間違えた問題のメモを見直すだけにして早く寝る`);
          } else {
            add2('final', udemy ? '残りの過去問と模擬試験(80問・150分)で時間配分を固める' : '模擬試験(80問・150分)を2回。1問あたり2分弱のペースを体で覚える');
            add2('final', `暗記タブの「要点まとめ › よく出る順」で要点を見直す(3問以上出た論点だけで、8回分の問題の${Rank.stages()[1].upTo}%を占める)`);
            add2('final', '間違えた問題の解き直しと、今日の復習をゼロに。用語カード・公式集で総仕上げ');
          }
        }
        if ((w.phases.has(1) || w.phases.has(2)) && !examWeekA && longLeft > 0) {
          add2('b', '科目Bの長文を1問(30分)。採点のあと、答えの根拠を本文で確かめる');
          longLeft -= 1;
        }
        if (examWeekA && exam >= today) add2('exam', `科目A 受験(${jp(exam)})`);
        if (w.phases.has(3) && today < examB) {
          if (!chosen && !askedFields) { add2('b', '科目Bで解く分野を決める(問1+4分野)'); askedFields = true; }
          if (!examWeekB) add2('b', `科目B: 問1(情報セキュリティ)と選んだ分野の問題を、1日${bigW}問${bigW === bigH ? '' : `(土日は${bigH}問)`}。${longLeft > 0 ? '科目Bの長文を解き終えたら、IPAの過去問へ' : 'IPAの過去問を、新しい回から'}。午後演習も1日1題。記述は解答例の言い回しをまねて書き直す`);
          if (w === mockWeek && !mockBDone) add2('b', '模試タブの「科目Bの模試」(5問・150分)を1回。1問30分の時間配分を、本番の前に確かめる');
          add2('b', `できなかった設問だけの解き直し(解いてから3日後に「今日やること」に出る)${examWeekB ? '。前日は解答例の言い回しを見直すだけにして、早く寝る' : ''}`);
        }
        if (examWeekB) add2('exam', `科目B 受験(${jp(examB)})`);
        return { from: w.from, to: w.to, current: today >= w.from && today <= w.to, units: w.units.length, phases: [...w.phases].sort(), items: it };
      });
    })();

    if (pace) pace.weekNeed = phaseIdx === 0 ? weeks.find((w) => w.current).units : 0; // 今週(日曜まで)の目標は、週ごとの予定と同じ数
    return {
      weeks, custom: !!custom, customFrom: custom ? parse(custom.from) : null,
      exam, examB, examStr: fmt(exam), examBStr: fmt(examB), stage, target, daysLeft, totalDays, elapsed,
      passed: stage === 'done',
      phases, phase, phaseIdx,
      unitsTotal, unitsDone, unitsRemaining, nextUnit, trend,
      speed: mySpeed, late, tooMuch, partsDone, dueCount, review, papersLeft: papersLeft().length, mockBDone,
      paceLabel, recommended, onTrack, diff, expectedUnits,
      tasks, nextTask, apply, jp, udemy, pace, budget, holiday,
    };
  }

  function markApplied(key, v) { Store.setPref(key, v); }

  // ---- 科目B(午後)の過去問: 選んだ分野と、次に解く1問 ----
  const PM_MAX = 5; // 本番で解く4分野 + 予備1分野
  function pmChosen() {
    const ids = Store.pref('pmFields', []) || [];
    return (AP.pmFields || []).filter((f) => !f.required && ids.includes(f.id)).map((f) => f.id);
  }
  function setPmChosen(ids) { Store.setPref('pmFields', ids.slice(0, PM_MAX)); }
  // 練習する分野(問1 情報セキュリティ + 選んだ分野)を問題番号の順に
  function pmTargets() {
    const chosen = pmChosen();
    return (AP.pmFields || []).filter((f) => f.required || chosen.includes(f.id));
  }
  const pmKey = (examId, fieldNo) => `${examId}-${fieldNo}`;

  // 次に解く午後演習(このサイトの問題)。まだクリアしていないものを、本番で解く分野(問1 + 選んだ分野)→ ほかの分野の順に選ぶ。
  // 分野の中では続けて出さず、クリアした題数の少ない分野から出す。どの分野にも早めに触れ、選んだ分野でよいかを確かめられるように
  function nextCase(exceptId) {
    const isDone = (c) => cleared(Store.caseState(c.id));
    const mine = pmChosen().length ? pmTargets().map((f) => f.id) : null;
    const done = {};
    AP.cases.filter(isDone).forEach((c) => { done[c.fieldId] = (done[c.fieldId] || 0) + 1; });
    const no = (c) => ((AP.pmFields || []).find((f) => f.id === c.fieldId) || { no: 99 }).no;
    const rank = (c) => (mine && !mine.includes(c.fieldId) ? 1000000 : 0) + (done[c.fieldId] || 0) * 1000 + no(c);
    return AP.cases.filter((c) => c.id !== exceptId && !isDone(c)).sort((x, y) => rank(x) - rank(y))[0] || null;
  }
  // すべてクリアしたあとに、もう一度解く演習: いちばん点の低いもの
  function lowestCase() {
    const best = (c) => (Store.caseState(c.id) || {}).best || 0;
    return AP.cases.slice().sort((x, y) => best(x) - best(y))[0] || null;
  }
  // 科目Bの長文(1分野に1問。問1だけ2問)のうち、本番で解く分野(問1 + 選んだ分野)の、まだ解いていないもの。問題番号の順
  function papersLeft() {
    const mine = pmChosen().length ? pmTargets().map((f) => f.id) : null, kept = paperKept();
    return (AP.papers || []).filter((x) => (!mine || mine.includes(x.fieldId)) && x !== kept && !Store.caseState(x.id));
  }
  // 科目Bの模試のために残しておく問1。必ず解く問1を、模試では「初めて見る問題」で練習できるようにする(模試のあとは、ふつうに出す)
  function paperKept() {
    if (pmChosen().length < 4 || Store.pref('pmMock', null)) return null;
    const sec = (AP.papers || []).filter((x) => x.fieldId === 'sec'), left = sec.filter((x) => !Store.caseState(x.id));
    return sec.length > 1 && left.length ? left[left.length - 1] : null;
  }
  // 科目Bの模試(問1+4問・150分): 科目Aのあと、試験の10日前から2日前までの、時間の取れる日に1回。途中のものがあれば、その続き
  function mockBTask(daysLeft, longDay, taken) {
    const half = Paper.partials().find((x) => x.id === 'mock');
    if (half) return { act: 'mockb', label: '科目Bの模試の続き', sub: `中断したところから再開(${half.sub})`, mins: Math.max(10, half.left) };
    if (!longDay || daysLeft > 10 || daysLeft < 2 || pmChosen().length < 4 || taken) return null;
    return { act: 'mockb', label: '科目Bの模試(5問・150分)', sub: '本番の前に1回。問1と選んだ4問を続けて解き、1問30分の時間配分を体で覚える', mins: 180 };
  }
  // 新しい試験から順に、1回分(問1 + 選んだ分野)を通して解いていく
  // まだ解いていない午後の過去問を、新しい回の、問の番号の順に n問
  function pmLeft(n) {
    const out = [];
    if (!pmChosen().length) return out;
    const done = new Set(Store.pmExams().map((r) => r.id));
    for (const e of AP.pastExamList || []) {
      for (const f of pmTargets()) {
        if (out.length >= n) return out;
        if (!done.has(pmKey(e.id, f.no))) out.push({ exam: e, field: f, key: pmKey(e.id, f.no) });
      }
    }
    return out;
  }
  const pmNext = () => pmLeft(1)[0] || null;
  // 本番の長さの問題を、解く順に n問。採点と解説の付く「科目Bの長文」を一通り解いたら、IPAの午後の過去問へ
  function bigNext(n) {
    if (n <= 0) return [];
    const own = papersLeft().slice(0, n).map((x) => {
      const f = (AP.pmFields || []).find((y) => y.id === x.fieldId);
      return { act: 'paper', id: x.id, title: x.title, lead: `問${f.no}(${f.name})を`, how: '30分で解き、答えの根拠を本文で確かめる', mins: 45 };
    });
    return own.concat(pmLeft(n - own.length).map((x) => (
      { act: 'pmpast', id: x.key, title: `${x.exam.name} 問${x.field.no}(${x.field.name})`, lead: '', how: '30分で解き、IPAの解答例で自己採点して記録する', mins: 40 })));
  }

  return { compute, pickMode, setPickMode, focusParts, reviewPool, paperKept, replan, unitMinutes, examDate, examBDate, setExamDate, setExamBDate, markApplied, DEFAULT_A, IPA_URL, PAST_URL, SCHEDULES,
    PM_MAX, pmChosen, setPmChosen, pmTargets, pmNext, pmKey, nextCase, lowestCase, scheduleOf, budgets, setBudget, todayOnly, setTodayOnly, minsOn };
})();
