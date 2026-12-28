// js/storage.js の単体テスト(同期のマージ・間隔反復・今日の記録・用語カード)。
// 実行: node --test ap-study/tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'js', 'storage.js'), 'utf8');
const DAY = 86400000;
// vm の中で作られたオブジェクトはプロトタイプが別なので、比較の前に素のオブジェクトへ変換する
const plain = (x) => JSON.parse(JSON.stringify(x));

// localStorage の代わりにメモリを使い、Store を新しく読み込む
function freshStore(init, mem = new Map(init ? [['ap-study-v1', JSON.stringify(init)]] : [])) {
  const ctx = {
    localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) },
    Date, Math, JSON, Object, Array, Set, String, Number, console,
  };
  vm.createContext(ctx);
  vm.runInContext(`${SRC}\nthis.Store = Store;`, ctx);
  return { Store: ctx.Store, mem };
}
const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('今日の記録(logAct)は種類ごとに数え、全端末分を合計する', () => {
  const { Store } = freshStore();
  Store.logAct('review', 6);
  Store.logAct('drill');
  Store.logAct('drill');
  assert.deepEqual(plain(Store.actsToday()), { review: 6, drill: 2 });
  // 別の端末の記録をマージすると合計される(何度マージしても二重に数えない)
  const other = Store.snapshot();
  other.deviceId = 'phone';
  other.counters = { phone: { answers: {}, reasons: {}, days: {}, acts: { [`${ymd(Date.now())}|review`]: 4 } } };
  const merged = Store.mergeStates(Store.snapshot(), other);
  Store.applyState(Store.mergeStates(merged, other));
  assert.equal(Store.actsToday().review, 10);
});

test('自信がなかった問題は、正解でも明日もう一度出る(正誤の記録は変えない)', () => {
  const { Store } = freshStore({ v: 2, deviceId: 'd1', counters: { d1: { answers: {}, reasons: {}, days: {} } }, srs: { q1: { reps: 1, interval: 1, due: Date.now() - 1000 } } });
  Store.srsReview('q1', true); // reps 2(次は3日後)
  assert.equal(Store.srsState('q1').reps, 2);
  Store.markWrong('q1', false);
  Store.srsUnsure('q1');
  const s = Store.srsState('q1');
  assert.equal(s.reps, 0);
  assert.ok(Math.abs(s.due - (Date.now() + DAY)) < 5000);
  assert.deepEqual(plain(Store.wrongIds()), []);
});

test('間隔反復: 解いてすぐにもう一度正解しても、間隔は伸びない。間隔の半分がたっていれば伸びる', () => {
  const now = Date.now();
  const { Store } = freshStore({ v: 2, deviceId: 'd1', counters: { d1: { answers: {}, reasons: {}, days: {} } },
    srs: { half: { reps: 2, interval: 3, due: now + 1.4 * DAY }, soon: { reps: 2, interval: 3, due: now + 2.9 * DAY } } });
  ['new', 'new', 'half', 'soon'].forEach((q) => Store.srsReview(q, true));
  assert.equal(Store.srsState('new').reps, 1);
  assert.equal(Store.srsState('half').reps, 3);
  assert.equal(Store.srsState('soon').reps, 2);
  Store.srsReview('soon', false);
  assert.equal(Store.srsState('soon').reps, 0);
});

test('用語カードの「1枚戻す」: 答える前の状態に戻り、同期しても取り消した答えに戻らない', () => {
  const { Store } = freshStore();
  const old = Store.cardReview('basics:スタック', true);
  const prev = { box: old.box, due: old.due };
  Store.cardReview('basics:スタック', false);
  const cloud = Store.snapshot(); // 取り消す前の状態が、もうクラウドにある
  Store.cardRestore('basics:スタック', prev);
  assert.equal(Store.cardState('basics:スタック').box, 1);
  assert.equal(Store.cardState('basics:スタック').due, prev.due);
  cloud.cardSrs['basics:スタック'].at -= 1;
  Store.applyState(Store.mergeStates(cloud, Store.snapshot()));
  assert.equal(Store.cardState('basics:スタック').box, 1);
  Store.cardReview('basics:キュー', true);
  Store.cardRestore('basics:キュー', null); // 新しいカードだったとき
  assert.equal(Store.isCardKnown('basics:キュー'), false);
});

test('今日の復習キューは、間隔に対して長くたった(忘れかけている)順。1日後の予定が遅れた問題を、長い間隔の問題より先に出す', () => {
  const now = Date.now();
  const { Store } = freshStore({
    v: 2, deviceId: 'd1', counters: { d1: { answers: {}, reasons: {}, days: {} } },
    srs: {
      long: { reps: 4, interval: 16, due: now - 5 * DAY }, // 予定の間隔の1.3倍
      wrong: { reps: 0, interval: 1, due: now - 1 * DAY }, // 2倍
      mid: { reps: 2, interval: 3, due: now - 2 * DAY },   // 1.7倍
      later: { reps: 1, interval: 1, due: now + 1000 },
    },
  });
  assert.deepEqual(plain(Store.reviewQueue(['long', 'wrong', 'mid', 'later'])), ['wrong', 'mid', 'long']);
  assert.deepEqual(plain(Store.reviewQueue(['long', 'wrong', 'mid', 'later'], 2)), ['wrong', 'mid']);
});

test('今日の復習キュー: 出やすさを渡すと、本番によく出る論点の問題から先に出す。間違えたままの問題は、少し優先する', () => {
  const now = Date.now();
  const same = (reps) => ({ reps, interval: 3, due: now - DAY });
  const { Store } = freshStore({
    v: 2, deviceId: 'd1', counters: { d1: { answers: {}, reasons: {}, days: {} } },
    srs: { rare: same(2), often: same(2), missed: same(0), old: { reps: 2, interval: 3, due: now - 30 * DAY }, never: same(2) },
  });
  const value = { rare: 0.25, often: 1.5, missed: 0.25, old: 0.25, never: 0 };
  assert.deepEqual(plain(Store.reviewQueue(Object.keys(value), 0, (id) => value[id])), ['often', 'old', 'missed', 'rare', 'never']);
});

test('同期: 復習で間違えた記録は、別の端末やクラウドの「覚えた」記録に負けない(どちらの向きにまとめても同じ)', () => {
  const now = Date.now();
  const { Store } = freshStore();
  const before = Object.assign(Store.snapshot(), { srs: { q: { reps: 3, interval: 7, due: now - DAY } }, lastRight: { q: now - 8 * DAY } });
  const { Store: phone } = freshStore(before);
  phone.srsReview('q', false);
  phone.markWrong('q', true);
  const after = phone.snapshot();
  [Store.mergeStates(before, after), Store.mergeStates(after, before)].forEach((m) => {
    assert.equal(m.srs.q.reps, 0);
    assert.ok(m.srs.q.due > now);
  });
});

test('同期: 前の版で消えた「間違えた」記録は、正誤の最終時刻から戻す', () => {
  const now = Date.now();
  const { Store } = freshStore();
  const old = Object.assign(Store.snapshot(), {
    srs: { miss: { reps: 3, interval: 7, due: now - DAY }, again: { reps: 3, interval: 7, due: now - DAY }, ok: { reps: 2, interval: 3, due: now + DAY } },
    lastWrong: { miss: now - 2 * DAY, again: now - 3 * DAY, ok: now - 9 * DAY },
    lastRight: { miss: now - 8 * DAY, again: now - 2 * DAY, ok: now - 2 * DAY },
  });
  const m = plain(Store.mergeStates(old, Store.snapshot()).srs);
  assert.deepEqual(m.miss, { reps: 0, interval: 1, due: now - DAY });  // 最後が間違い: 0回目から
  assert.deepEqual(m.again, { reps: 1, interval: 1, due: now - DAY }); // そのあと正解: 1回目
  assert.deepEqual(m.ok, { reps: 2, interval: 3, due: now + DAY });    // 食い違いがなければ、そのまま
  assert.deepEqual(plain(Store.mergeStates(Object.assign({}, old, { srs: m }), old).srs), m); // 何度まとめても同じ
});

test('最近の正答率: 週ごとの数から、今週と前の週だけを全端末で合計する', () => {
  const { Store } = freshStore();
  [true, true, false].forEach((ok) => Store.recordAnswer('basics', ok));
  const other = Store.snapshot();
  const monday = (t) => { const d = new Date(t); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); };
  other.counters = { phone: { answers: {}, reasons: {}, days: {}, acts: { [`${monday(Date.now() - 7 * DAY)}|a:basics`]: 4, [`${monday(Date.now() - 7 * DAY)}|c:basics`]: 1, [`${monday(Date.now() - 21 * DAY)}|a:basics`]: 50 } } };
  Store.applyState(Store.mergeStates(other, Store.snapshot()));
  assert.deepEqual(plain(Store.recentAnswers(2)), { basics: { correct: 3, total: 7 } });
  assert.deepEqual(plain(Store.recentAnswers(1)), { basics: { correct: 2, total: 3 } });
});

// 無作為テストの道具: 操作を1つ決める op()・記録の見え方をそろえる view(S)・時計を進める pass(ミリ秒)
function world() {
  let T = new Date(2026, 11, 28, 9).getTime(), seed = 1;
  class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T; } }
  const memory = (id) => new Map([['ap-study-v1', JSON.stringify({ v: 2, deviceId: id, counters: { [id]: { answers: {}, reasons: {}, days: {}, acts: {} } } })]]);
  const make = (id, mem = memory(id)) => {
    const ctx = vm.createContext({ localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) }, Date: Clock, Math, JSON, Object, Array, Set, String, Number, console });
    vm.runInContext(`${SRC}\nthis.Store = Store;`, ctx);
    return ctx.Store;
  };
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const n = (k) => Math.floor(rnd() * k), pick = (...a) => a[n(a.length)], yes = (p) => rnd() < p;
  const q = () => pick('q1', 'q2', 'q3', 'q4'), u = () => pick('u1', 'u2'), e = () => pick('r07a', 'r07s');
  // 1回の操作を決めて、端末に当てはめる関数を返す
  const OPS = [
    () => { const id = q(), ok = yes(0.6); return (S) => { S.recordAnswer('p', ok); S.markWrong(id, !ok); S.srsReview(id, ok); S.studyTick(); }; },
    () => { const id = q(); return (S) => S.srsUnsure(id); },
    () => { const id = u(), s = n(13); return (S) => S.setUnitResult(id, s, 12, s >= 10); },
    () => { const id = u(), s = n(101); return (S) => { S.setPartExamResult(id, s, s >= 60); S.setCaseResult(id, s, s >= 60); }; },
    () => { const id = e(), s = n(81); return yes(0.7) ? (S) => S.setPastExam(id, s, 80) : (S) => S.removePastExam(id); },
    () => { const id = e(), no = 1 + n(3), s = pick('w', 'f', null); return (S) => S.setPastMark(id, no, s); },
    () => { const id = e(), no = 1 + n(3), s = pick('メモ', ''); return yes(0.8) ? (S) => S.setPastMemo(id, no, s) : (S) => S.clearPastNote(id); },
    () => { const id = e(), s = n(101); return yes(0.7) ? (S) => S.setPmExam(id, s) : (S) => S.removePmExam(id); },
    () => { const id = pick('t1', 't2'), ok = yes(0.7); return (S) => S.cardReview(id, ok); },
    () => { const k = pick('review', 'drill'); return (S) => S.logAct(k); },
    () => { const k = pick('d1', 'd2'), ok = yes(0.5); return (S) => { S.drillResult(k, ok); S.addReason('guess'); }; },
    () => { const id = u(), i = n(6); return (S) => S.setReadPos(id, i); },
    () => { const id = u(), p = pick('a', 'b'), on = yes(0.5); return (S) => S.setPointMark(id, p, on); },
    () => { const k = pick('s1', 's2'), on = yes(0.6); return (S) => S.setSecReviewed(k, on); },
    () => { const v = n(50); return (S) => S.setPref('goal', v); },
    () => { const id = u(), k = pick('read', 'solve'), sec = 1 + n(900); return (S) => S.addStudy({ [`${S.today()}|${k}`]: sec, [`u:${id}`]: sec }); },
  ];
  const view = (S) => {
    const s = plain(S.snapshot());
    const sort = (v) => (Array.isArray(v) ? v.map(sort) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort().map(([k, x]) => [k, sort(x)])) : v);
    return sort({ units: s.units, parts: s.partExams, cases: s.cases, srs: s.srs, wrong: s.lastWrong, right: s.lastRight, cards: s.cardSrs, drills: s.drills,
      past: S.pastExams().map((x) => [x.id, x.score]), pm: S.pmExams().map((x) => [x.id, x.score]), notes: ['r07a', 'r07s'].map((x) => S.pastNote(x)), answers: S.answerStats(), recent: S.recentAnswers(2),
      study: S.studyTimes(), streak: S.streakInfo(), acts: S.actsToday(), reasons: S.reasonCounts(), days: S.dayCounts(), read: ['u1', 'u2'].map((x) => S.readPos(x)), points: ['u1', 'u2'].map((x) => [...S.pointMarks(x)].sort()), secs: ['s1', 's2'].map((x) => S.secReviewed(x)), goal: S.pref('goal', 0) });
  };
  return { make, memory, view, yes, n, op: () => OPS[n(OPS.length)](), pass: (ms) => { T += ms; }, start: (round) => { seed = round; T = new Date(2026, 11, 28, 9).getTime(); } };
}

// 変わったところだけの書き込みを、クラウドの記録に当てはめる(Firestore の update と同じ動き)
function patched(state, diff) {
  const s = plain(state);
  diff.forEach(([p, v]) => {
    const o = p.slice(0, -1).reduce((m, k) => m[k], s), k = p[p.length - 1];
    if (v === undefined) delete o[k]; else o[k] = plain(v);
  });
  return s;
}
const noId = (s) => Object.assign({}, s, { deviceId: '' });

test('同期で送る「変わったところ」: 当てはめると、記録全体を送ったときと同じになる', () => {
  const { Store } = freshStore();
  const diff = (a, b) => plain(Store.diffStates(a, b).map(([p, v]) => [p, v === undefined ? '(消す)' : v]));
  assert.deepEqual(diff({ deviceId: 'a', srs: { q: { reps: 1, due: 5 } } }, { srs: { q: { due: 5, reps: 1 } }, deviceId: 'b' }), [], '端末IDとキーの順番の違いだけなら、何も送らない');
  assert.deepEqual(diff({ srs: { q: { reps: 1, due: 5 }, r: { reps: 1 } } }, { srs: { q: { reps: 2, due: 5 }, r: { reps: 1 } } }), [[['srs', 'q', 'reps'], 2]], '変わった項目だけ');
  assert.deepEqual(diff({ a: { x: 1, y: 2 } }, { a: { y: 2 }, b: {} }), [[['a', 'x'], '(消す)'], [['b'], {}]], '消えた項目と、増えた項目');
  assert.deepEqual(diff({ h: [{ at: 1, k: 'z' }], p: [1, 2] }, { h: [{ k: 'z', at: 1 }], p: [1, 3] }), [[['p'], [1, 3]]], '並び(配列)は、中身が変わったときだけ丸ごと送る');
  assert.deepEqual(diff({ v: { x: 1 }, w: 3, n: null }, { v: 3, w: { x: 1 }, n: null }), [[['v'], 3], [['w'], { x: 1 }]], '形が変わったときは置き換える');
  assert.deepEqual(diff({ 'pt:a.b`c': 1 }, { 'pt:a.b`c': 2 }), [[['pt:a.b`c'], 2]], '記号の入った名前も、1つの名前として扱う');
});

// 2台の端末を持ち替えながら学習して、そのつど同期する。どの記録も、1台で全部やった場合と同じになるか
test('同期の無作為テスト: 2台で交互に学習しても、1台で全部やった場合と同じ記録になる', () => {
  const { make, view, yes, n, op, pass, start } = world();
  for (let round = 1; round <= 60; round++) {
    start(round);
    const devs = [['A', make('A')], ['B', make('B')]], one = make('A');
    let cloud = null, cur = 0;
    // 2回目からは、変わったところだけを送る。クラウドに残る記録は、全体を送ったときと同じになる
    const sync = ([id, S]) => {
      const next = Object.assign(plain(S.mergeStates(cloud, S.snapshot())), { deviceId: id });
      const diff = cloud ? S.diffStates(cloud, next) : null;
      const now = diff ? patched(cloud, diff) : next;
      assert.deepEqual(noId(now), noId(next), `一部だけ送ると、全体を送ったときと違う(${round}回目)`);
      cloud = now;
      S.applyState(plain(cloud));
    };
    for (let i = 0; i < 40; i++) {
      pass(60000 + n(20) * 3600000);
      if (yes(0.25)) { sync(devs[cur]); cur = 1 - cur; sync(devs[cur]); } // 端末を持ち替える
      const run = op();
      run(devs[cur][1]);
      run(one);
      if (yes(0.5)) sync(devs[cur]);
    }
    sync(devs[0]); sync(devs[1]); sync(devs[0]);
    assert.deepEqual(plain(view(devs[0][1])), plain(view(one)), `1台のときと違う(${round}回目)`);
    assert.deepEqual(plain(view(devs[1][1])), plain(view(devs[0][1])), `端末どうしで違う(${round}回目)`);
  }
});

test('同じ端末で2つ開いて交互に使っても、1つで全部やった場合と同じ記録になる(あとから書いた方が、もう一方の記録を消さない)', async () => {
  const { make, memory, view, n, op, pass, start } = world();
  for (let round = 1; round <= 40; round++) {
    start(round);
    const mem = memory('A'), tabs = [make('A', mem), make('A', mem)], one = make('A');
    for (let i = 0; i < 40; i++) {
      pass(1000 + n(4000) * 1000);
      const run = op();
      run(tabs[n(2)]);
      run(one);
      await null; // 次の操作までに、ブラウザの処理が一区切りする
    }
    [...tabs, make('A', mem)].forEach((S, i) => assert.deepEqual(plain(view(S)), plain(view(one)), `1つのときと違う(${round}回目、${['タブ1', 'タブ2', '開き直したとき'][i]})`));
  }
});

test('同じ端末で2つ開いているとき: 片方で「すべてリセット」したら、もう片方で解いても、消した記録は戻らない。取り込んだ回数が分かる', async () => {
  const { make, memory } = world(), mem = memory('A'), a = make('A', mem), b = make('A', mem);
  a.markWrong('q1', true);
  await null;
  const seen = b.outside(); // 開いてから、まだ一度も読んでいなければ 0
  assert.deepEqual(plain(b.wrongIds()), ['q1']);
  a.resetAll();
  await null;
  assert.equal(b.outside(), seen + 1);
  assert.deepEqual(plain(b.wrongIds()), []);
  b.markWrong('q2', true);
  await null;
  assert.deepEqual(plain(a.wrongIds()), ['q2']);
  assert.equal(b.outside(), seen + 1, '自分で書いた記録は数えない');
  assert.equal(a.snapshot().deviceId, 'A');
});

test('保存できない環境や、保存した記録が外から消されたときも、開いている間は手元の記録を使い続ける', async () => {
  const { make, memory } = world();
  const full = memory('A'), S = make('A', { has: (k) => full.has(k), get: (k) => full.get(k), set: () => { throw new Error('QuotaExceededError'); } });
  S.markWrong('q1', true);
  await null;
  S.markWrong('q2', true);
  await null;
  assert.deepEqual(plain(S.wrongIds()), ['q1', 'q2']);
  const mem = memory('A'), T = make('A', mem);
  T.markWrong('q1', true);
  await null;
  mem.clear(); // ブラウザが保存を消した
  assert.deepEqual(plain(T.wrongIds()), ['q1']);
  await null;
  T.markWrong('q2', true); // 次の保存で、もとの記録も書き戻す
  assert.deepEqual(Object.keys(JSON.parse(mem.get('ap-study-v1')).lastWrong), ['q1', 'q2']);
  mem.set('ap-study-v1', '{こわれた'); // 読めない文字列になっても、手元の記録を捨てない
  await null;
  assert.deepEqual(plain(T.wrongIds()), ['q1', 'q2']);
});

test('今日の復習キュー: 間隔が同じなら、期限切れが古い順に上限まで', () => {
  const now = Date.now();
  const { Store } = freshStore({
    v: 2, deviceId: 'd1', counters: { d1: { answers: {}, reasons: {}, days: {} } },
    srs: { a: { reps: 1, interval: 1, due: now - 1 * DAY }, b: { reps: 1, interval: 1, due: now - 5 * DAY },
      c: { reps: 1, interval: 1, due: now - 3 * DAY }, d: { reps: 1, interval: 3, due: now + DAY } },
  });
  assert.deepEqual(plain(Store.reviewQueue(['a', 'b', 'c', 'd', 'x'], 2)), ['b', 'c']);
  assert.deepEqual(plain(Store.reviewQueue(['a', 'b', 'c', 'd'])), ['b', 'c', 'a']);
});

test('用語カード: 覚えた → 1日後・3日後…、まだ → 箱0で今すぐ。旧方式の「覚えた」は箱1扱い', () => {
  const { Store } = freshStore({ v: 2, deviceId: 'd1', cards: { 'basics:旧カード': true }, counters: {} });
  assert.equal(Store.cardState('basics:旧カード').box, 1);
  assert.equal(Store.isCardKnown('basics:旧カード'), true);
  let s = Store.cardReview('basics:新', true);
  assert.equal(s.box, 1);
  assert.ok(Math.abs(s.due - (Date.now() + DAY)) < 5000);
  s = Store.cardReview('basics:新', true);
  assert.equal(s.box, 2);
  assert.ok(Math.abs(s.due - (Date.now() + 3 * DAY)) < 5000);
  s = Store.cardReview('basics:新', false);
  assert.equal(s.box, 0);
  assert.ok(s.due <= Date.now());
  assert.equal(Store.isCardKnown('basics:新'), false);
});

test('用語カードのマージは「最後に回答した方」を採用する(別端末の「まだ」が消えない)', () => {
  const { Store } = freshStore();
  const a = Store.snapshot();
  const b = Store.snapshot();
  a.cardSrs = { k: { box: 4, due: 100, at: 1000 } };
  b.cardSrs = { k: { box: 0, due: 50, at: 2000 } };
  assert.equal(Store.mergeStates(a, b).cardSrs.k.box, 0);
  assert.equal(Store.mergeStates(b, a).cardSrs.k.box, 0);
});

test('ユニットの初回クリア時刻は保たれ、マージでは早い方を採用する', () => {
  const { Store } = freshStore();
  Store.setUnitResult('u1', 3, 6, false);
  assert.equal(Store.unitState('u1').clearedAt, undefined);
  Store.setUnitResult('u1', 6, 6, true);
  const first = Store.unitState('u1').clearedAt;
  assert.ok(first > 0);
  Store.setUnitResult('u1', 5, 6, true);
  assert.equal(Store.unitState('u1').clearedAt, first);
  const a = Store.snapshot(), b = Store.snapshot();
  b.units.u1.clearedAt = first - 1000;
  assert.equal(Store.mergeStates(a, b).units.u1.clearedAt, first - 1000);
});

test('マージは何度適用しても結果が変わらない(冪等)', () => {
  const { Store } = freshStore();
  Store.recordAnswer('basics', true);
  Store.studyTick();
  Store.logAct('cards', 3);
  Store.cardReview('basics:x', true);
  const a = Store.snapshot();
  const b = JSON.parse(JSON.stringify(a));
  b.deviceId = 'other';
  b.counters = { other: { answers: { basics: { c: 2, t: 3 } }, reasons: {}, days: {}, acts: {} } };
  const once = Store.mergeStates(a, b);
  const twice = Store.mergeStates(once, b);
  assert.deepEqual(plain(twice), plain(once));
});

test('旧データ(v1)は移行され、acts と cardSrs の器が用意される', () => {
  const { Store } = freshStore({ answers: { basics: { correct: 3, total: 5 } }, wrong: ['q9'], streak: { lastDay: ymd(Date.now()), current: 2, todayCount: 4 } });
  assert.deepEqual(plain(Store.answerStats().basics), { correct: 3, total: 5 });
  assert.deepEqual(plain(Store.wrongIds()), ['q9']);
  Store.logAct('review');
  assert.equal(Store.actsToday().review, 1);
  assert.equal(Store.cardState('none'), null);
});

test('過去問の得点: マージは記録の新しい方を採用し、削除も別の端末に伝わる', () => {
  const { Store } = freshStore();
  const now = Date.now();
  Store.setPastExam('r07a', 46);
  Store.setPastExam('r07s', 40);
  // スマホでは r07a を後から記録し直し、r06a も記録していた
  const phone = plain(Store.snapshot());
  phone.deviceId = 'phone';
  phone.pastExams = { r07a: { score: 52, total: 80, at: now + 60000 }, r06a: { score: 55, total: 80, at: now - 60000 } };
  Store.applyState(Store.mergeStates(Store.snapshot(), phone));
  assert.deepEqual(plain(Store.pastExams()).map((r) => `${r.id}:${r.score}`).sort(), ['r06a:55', 'r07a:52', 'r07s:40']);
  // PCで r07s を削除 → 古い記録をもつ端末と何度マージしても復活しない
  Store.removePastExam('r07s');
  const old = plain(phone);
  old.pastExams = { r07s: { score: 40, total: 80, at: now - 120000 } };
  const m1 = Store.mergeStates(Store.snapshot(), old);
  Store.applyState(Store.mergeStates(m1, old));
  assert.deepEqual(plain(Store.pastExams()).map((r) => r.id).sort(), ['r06a', 'r07a']);
});

test('設定のマージ: 項目ごとに新しい方。学習開始日は早い方、Udemyの視聴チェックはセクションごと(解除も伝わる)', () => {
  const { Store } = freshStore();
  const now = Date.now();
  const pc = {
    prefs: { examDate: '2027-02-06', planStart: '2026-10-01', goal: 20, udemyWatched: { 2: now - 5000, 3: now - 4000 } },
    prefsAt: now - 4000, prefsTs: { examDate: now - 9000, planStart: now - 90000, goal: now - 9000, udemyWatched: now - 4000 },
  };
  // スマホ: 試験日をあとから変更、初めて開いた日が学習開始日、§3のチェックを外して§4をチェック
  const phone = {
    prefs: { examDate: '2027-02-13', planStart: '2026-11-02', recall: true, udemyWatched: { 3: -(now - 1000), 4: now - 2000 } },
    prefsAt: now - 1000, prefsTs: { examDate: now - 8000, planStart: now - 1000, recall: now - 3000, udemyWatched: now - 1000 },
  };
  const m = Store.mergeStates(pc, phone);
  assert.equal(m.prefs.examDate, '2027-02-13');
  assert.equal(m.prefs.planStart, '2026-10-01');
  assert.equal(m.prefs.goal, 20);
  assert.equal(m.prefs.recall, true);
  assert.deepEqual(plain(m.prefs.udemyWatched), { 2: now - 5000, 3: -(now - 1000), 4: now - 2000 });
  // 逆向きにマージしても、何度マージしても同じ結果
  assert.deepEqual(plain(Store.mergeStates(phone, pc).prefs), plain(m.prefs));
  assert.deepEqual(plain(Store.mergeStates(m, phone).prefs), plain(m.prefs));
  assert.deepEqual(plain(Store.mergeStates(pc, m).prefs), plain(m.prefs));
});

test('設定のマージ: 項目の時刻がない旧データは、最終更新時刻(prefsAt)で比べる', () => {
  const { Store } = freshStore();
  const old = { prefs: { goal: 30, courseOrder: 'site' }, prefsAt: 1000 };
  const cur = { prefs: { goal: 20 }, prefsAt: 2000, prefsTs: { goal: 500 } };
  const m = Store.mergeStates(old, cur);
  assert.equal(m.prefs.goal, 30); // 旧データの 1000 > 新データの項目時刻 500
  assert.equal(m.prefs.courseOrder, 'site');
  assert.equal(m.prefsAt, 2000);
});

test('setPref は項目ごとの変更時刻を記録する', () => {
  const { Store } = freshStore();
  const t0 = Date.now();
  Store.setPref('goal', 25);
  const snap = plain(Store.snapshot());
  assert.ok(snap.prefsTs.goal >= t0 && snap.prefsAt === snap.prefsTs.goal);
});

test('科目Bの過去問の記録: 端末間では新しい記録(削除を含む)を採用し、午前の記録とは別に数える', () => {
  const { Store } = freshStore();
  const now = Date.now();
  Store.setPmExam('r07a-1', 70);
  Store.setPastExam('r07a', 52);
  const phone = plain(Store.snapshot());
  phone.deviceId = 'phone';
  phone.pmExams = { 'r07a-1': { score: 80, at: now + 60000 }, 'r07a-6': { score: 55, at: now - 60000 } };
  Store.applyState(Store.mergeStates(Store.snapshot(), phone));
  assert.deepEqual(plain(Store.pmExams()).map((r) => `${r.id}:${r.score}`).sort(), ['r07a-1:80', 'r07a-6:55']);
  assert.deepEqual(plain(Store.pastExams()).map((r) => r.id), ['r07a']);
  Store.removePmExam('r07a-6');
  const m = Store.mergeStates(Store.snapshot(), phone);
  assert.deepEqual(plain(m.pmExams['r07a-6']).deleted, true);
  assert.equal(Store.lastSeen('nothing'), 0);
});

test('間違い直しノート: 印を付けると得点(80 − 印の数)が自動で記録され、解き直しても得点は変わらない', () => {
  const { Store } = freshStore();
  [3, 12, 40, 55].forEach((n) => Store.setPastMark('r07a', n, 'w'));
  let rec = plain(Store.pastExams()).find((r) => r.id === 'r07a');
  assert.equal(rec.score, 76);
  assert.equal(rec.total, 80);
  assert.equal(rec.auto, 'note');
  // 解き直して正解にしても、本番で落とした数は同じ
  Store.setPastMark('r07a', 12, 'f');
  const note = plain(Store.pastNote('r07a'));
  assert.deepEqual(note.wrong, [3, 40, 55]);
  assert.deepEqual(note.fixed, [12]);
  assert.equal(note.missed, 4);
  assert.equal(Store.pastExams().find((r) => r.id === 'r07a').score, 76);
  // 印を消すと得点が戻る
  Store.setPastMark('r07a', 55, 'n');
  assert.equal(Store.pastExams().find((r) => r.id === 'r07a').score, 77);
  // 記録した時刻(並び順に使う)は、印を変えても動かない
  assert.equal(Store.pastExams().find((r) => r.id === 'r07a').at, rec.at);
  // メモは解き直しの前後で保たれ、印を消すと消える
  Store.setPastMemo('r07a', 3, '  稼働率の直列と並列を逆にした  ');
  Store.setPastMark('r07a', 3, 'f');
  assert.equal(Store.pastNote('r07a').marks[3].m, '稼働率の直列と並列を逆にした');
  Store.setPastMark('r07a', 3, 'n');
  Store.setPastMark('r07a', 3, 'w');
  assert.equal(Store.pastNote('r07a').marks[3].m, '');
  // すべての印を消すと、ノートが作った記録も消える
  Store.clearPastNote('r07a');
  assert.equal(Store.pastExams().length, 0);
  assert.deepEqual(plain(Store.pastNoteIds()), []);
});

test('間違い直しノート: 手入力した得点は、印の数と合うまで書き換えない(合ったあとは連動する)', () => {
  const { Store } = freshStore();
  Store.setPastExam('r06a', 77);
  Store.setPastMark('r06a', 5, 'w');
  Store.setPastMark('r06a', 6, 'w');
  // 印は2問(= 78点)だが、手入力の 77点 のまま
  let rec = plain(Store.pastExams()).find((r) => r.id === 'r06a');
  assert.equal(rec.score, 77);
  assert.equal(rec.auto, undefined);
  // 3問目で一致 → 4問目からはノートに合わせて変わる
  Store.setPastMark('r06a', 7, 'w');
  assert.equal(Store.pastExams().find((r) => r.id === 'r06a').score, 77);
  Store.setPastMark('r06a', 8, 'w');
  rec = plain(Store.pastExams()).find((r) => r.id === 'r06a');
  assert.equal(rec.score, 76);
  assert.equal(rec.auto, 'link');
  // 手入力から始めた記録は、印をすべて消しても残る(80点になる)
  Store.clearPastNote('r06a');
  assert.equal(Store.pastExams().find((r) => r.id === 'r06a').score, 80);
  // 得点を手で入れ直すと、連動は外れる
  Store.setPastExam('r06a', 60);
  Store.setPastMark('r06a', 1, 'w');
  assert.equal(Store.pastExams().find((r) => r.id === 'r06a').score, 60);
  // 「ノートに合わせる」で連動し直せる
  Store.linkPastScore('r06a');
  assert.equal(Store.pastExams().find((r) => r.id === 'r06a').score, 79);
});

test('間違い直しノートのマージ: 問題ごとに新しい方を採用し、別々の端末で付けた印が両方残る(得点も合う)', () => {
  const { Store } = freshStore();
  const now = Date.now();
  [1, 2, 3].forEach((n) => Store.setPastMark('r05a', n, 'w'));
  const pc = plain(Store.snapshot());
  // スマホ: 同じ状態から、問3を解き直して正解にし、問50に印を付け、問1の印を消した
  const phone = plain(pc);
  phone.deviceId = 'phone';
  phone.pastNotes.r05a[3] = { s: 'f', at: now + 1000 };
  phone.pastNotes.r05a[50] = { s: 'w', at: now + 2000 };
  phone.pastNotes.r05a[1] = { s: 'n', at: now + 3000 };
  phone.pastExams.r05a = Object.assign({}, phone.pastExams.r05a, { score: 77, mt: now + 3000 });
  // PC: オフラインのあいだに、問70に印を付けた
  const pc2 = plain(pc);
  pc2.pastNotes.r05a[70] = { s: 'w', at: now + 2500 };
  pc2.pastExams.r05a = Object.assign({}, pc2.pastExams.r05a, { score: 76, mt: now + 2500 });
  const m1 = Store.mergeStates(pc2, phone), m2 = Store.mergeStates(phone, pc2);
  assert.deepEqual(plain(m1.pastNotes), plain(m2.pastNotes));
  assert.deepEqual(plain(m1.pastExams), plain(m2.pastExams));
  assert.deepEqual(plain(Store.mergeStates(m1, phone).pastNotes), plain(m1.pastNotes));
  Store.applyState(m1);
  const note = plain(Store.pastNote('r05a'));
  assert.deepEqual(note.wrong, [2, 50, 70]);
  assert.deepEqual(note.fixed, [3]);
  // 得点は印の数から計算するので、どちらの端末の値(76・77)でもなく 80 − 4 = 76
  assert.equal(Store.pastExams().find((r) => r.id === 'r05a').score, 76);
  // 保存済みの古いデータ(pastNotes が無い)を読んでも動く
  const old = plain(Store.snapshot());
  delete old.pastNotes;
  const { Store: S2 } = freshStore(old);
  assert.equal(S2.pastNote('r05a').missed, 0);
  S2.setPastMark('r05a', 9, 'w');
  assert.equal(S2.pastNote('r05a').missed, 1);
});

test('マージは、この版が知らない項目(新しい版で増えた項目)を消さずに残す(両方にあればクラウド側を採用)', () => {
  const { Store } = freshStore();
  const remote = plain(Store.snapshot());
  remote.futureField = { a: 1 };
  remote.other = 'cloud';
  const local = plain(Store.snapshot());
  local.other = 'local';
  local.onlyLocal = [1, 2];
  const m = plain(Store.mergeStates(remote, local));
  assert.deepEqual(m.futureField, { a: 1 });
  assert.equal(m.other, 'cloud');
  assert.deepEqual(m.onlyLocal, [1, 2]);
  // 何度まとめても変わらない
  assert.deepEqual(plain(Store.mergeStates(m, local)), m);
  assert.ok(Number.isInteger(Store.DATA_VERSION) && Store.DATA_VERSION >= 4);
});

test('計算ドリルの種類ごとの結果: 直近5問を残し、マージでは種類ごとに、あとから解いた端末の方を採用する', () => {
  const { Store } = freshStore();
  assert.equal(Store.drillState('avail'), null);
  [true, false, true, true, true, true].forEach((ok) => Store.drillResult('avail', ok));
  assert.equal(Store.drillState('avail').r, '01111');
  assert.equal(Store.drillState('avail').n, 6);
  const a = plain(Store.snapshot());
  const b = plain(a);
  b.drills = { avail: { r: '00', n: 2, at: a.drills.avail.at - 1000 }, evm: { r: '1', n: 1, at: 5 } };
  const m = plain(Store.mergeStates(a, b));
  assert.deepEqual(m.drills, { avail: a.drills.avail, evm: { r: '1', n: 1, at: 5 } });
  assert.deepEqual(plain(Store.mergeStates(b, a)).drills, m.drills); // どちらを先にしても同じ
  assert.deepEqual(plain(Store.mergeStates(m, b)).drills, m.drills); // 何度まとめても同じ
  // 前の版の記録(drills がない)とまとめても壊れない
  const old = plain(a);
  delete old.drills;
  assert.deepEqual(plain(Store.mergeStates(old, a)).drills, a.drills);
  Store.applyState(old);
  assert.equal(Store.drillState('avail'), null);
});

test('模擬試験の記録: 1回ごとに残し、端末間では合わせる。消した記録は別の端末でも消え、新しい方から40回分に収める', () => {
  const { Store } = freshStore();
  const rec = (at, s) => ({ at, n: 2, s, m: 38, q: ['basics-1', 'chk-basics-1-0'], o: ['2013', ''], p: '1-', t: [30, 4], f: [1] });
  Store.addMock(rec(1000, 0));
  Store.addMock(rec(2000, 1));
  assert.deepEqual(plain(Store.mock(2000)), rec(2000, 1));
  assert.equal(Store.mock(1500), null);
  // 記録を残すようになる前の模試は、履歴の点数だけを拾う。1問ごとの記録がある回は、二重に数えない
  Store.addHistory({ at: 2000, kind: '模擬試験', label: '2問', score: 1, total: 2, pass: false });
  Store.addHistory({ at: 500, kind: '模擬試験', label: '20問', score: 13, total: 20, pass: true });
  Store.addHistory({ at: 600, kind: '弱点ドリル', label: '基礎理論', score: 8, total: 10, pass: true });
  assert.deepEqual(plain(Store.mocks()).map((m) => [m.at, m.s, m.n, !!m.q]), [[2000, 1, 2, true], [1000, 0, 2, true], [500, 13, 20, false]]);
  // 別の端末で、1000の回を消し、3000の回を受けた
  const a = plain(Store.snapshot());
  const b = plain(a);
  b.mocks = { 1000: { at: 1000, deleted: true, mt: Date.now() }, 3000: rec(3000, 2) };
  const m = plain(Store.mergeStates(a, b));
  assert.deepEqual(Object.keys(m.mocks).sort(), ['1000', '2000', '3000']);
  assert.equal(m.mocks[1000].deleted, true);
  assert.deepEqual(plain(Store.mergeStates(b, a)).mocks, m.mocks); // どちらを先にしても同じ
  assert.deepEqual(plain(Store.mergeStates(m, a)).mocks, m.mocks); // 何度まとめても、消した記録は戻らない
  Store.applyState(plain(m));
  assert.equal(Store.mock(1000), null);
  assert.deepEqual(plain(Store.mocks()).map((x) => x.at), [3000, 2000, 500]);
  // この端末で消す
  Store.removeMock(2000);
  assert.deepEqual(plain(Store.mocks()).map((x) => x.at), [3000, 500]);
  // 前の版の記録(mocks がない)とまとめても壊れない
  const old = plain(m);
  delete old.mocks;
  assert.deepEqual(plain(Store.mergeStates(old, m)).mocks, m.mocks);
  // 増えすぎたら、新しい方から40回分だけ残す(まとめたときも同じ)
  for (let i = 1; i <= 45; i += 1) Store.addMock(rec(10000 + i, 1));
  assert.equal(Object.keys(Store.snapshot().mocks).length, 40);
  assert.ok(Store.mock(10045) && Store.mock(10006) && !Store.mock(10005) && !Store.mock(3000));
  assert.equal(Object.keys(Store.mergeStates(plain(Store.snapshot()), m).mocks).length, 40);
});

test('マージ結果に undefined が入らない: 本番レベル演習・午後演習の記録が両方の端末にあっても(Firestore は undefined を受け付けない)', () => {
  const { Store } = freshStore();
  const now = Date.now();
  const st = (id, best) => ({
    v: 2, deviceId: id,
    units: { 'basics-1': { cleared: true, best: 6, total: 6, at: now, clearedAt: now }, 'basics-2': { cleared: true, best: 5, at: now } },
    partExams: { basics: { cleared: true, best, at: now } },
    cases: { 'case-algo': { cleared: false, best: best - 20, at: now } },
    counters: { [id]: { answers: { basics: { c: 1, t: 2 } }, reasons: {}, days: {}, acts: {} } },
    prefs: { goal: 20 }, prefsAt: now,
  });
  const m = Store.mergeStates(st('pc', 70), st('phone', 65));
  const found = [];
  const walk = (v, at) => {
    if (v === undefined) found.push(at);
    else if (v && typeof v === 'object') Object.keys(v).forEach((k) => walk(v[k], `${at}.${k}`));
  };
  walk(m, 'state');
  assert.deepEqual(found, []);
  assert.equal(m.partExams.basics.best, 70);
  assert.equal(m.cases['case-algo'].best, 50);
  assert.equal(m.units['basics-1'].total, 6);
  assert.ok(!('total' in m.partExams.basics) && !('total' in m.units['basics-2']));
});

test('学習時間: 端末ごとに数えて合計する。何度まとめても増えない。もう一方の画面の描き直しのきっかけにはしない', async () => {
  const mem = new Map(), pc = freshStore(null, mem).Store, sp = freshStore().Store, today = pc.today();
  let told = 0;
  pc.onChange(() => { told += 1; });
  pc.addStudy({ [`${today}|read`]: 90.4, [`${today}|card`]: 0.3, 'u:basics-1': 90.4 });
  sp.addStudy({ [`${today}|read`]: 30, 'u:basics-1': 30 });
  assert.equal(told, 0, '時間だけなら、同期のきっかけにしない');
  assert.deepEqual(plain(pc.studyTimes()), { [`${today}|read`]: 90, 'u:basics-1': 90 });
  let m = plain(pc.mergeStates(pc.snapshot(), sp.snapshot()));
  for (let i = 0; i < 3; i++) m = plain(pc.mergeStates(m, sp.snapshot()));
  pc.applyState(m); sp.applyState(plain(m));
  assert.deepEqual(plain(pc.studyTimes()), { [`${today}|read`]: 120, 'u:basics-1': 120 });
  assert.deepEqual(plain(sp.studyTimes()), plain(pc.studyTimes()));
  // 前の版の記録(study がない)とまとめても消えない
  const old = plain(sp.snapshot());
  delete old.study;
  assert.deepEqual(plain(pc.mergeStates(old, m)).study, m.study);
  // 10分以上読んだだけの日も、連続学習に数える(問題数には入れない)
  assert.equal(pc.streakInfo().current, 0);
  pc.addStudy({ [`${today}|read`]: 480 });
  assert.deepEqual([pc.streakInfo().current, pc.streakInfo().todayCount], [1, 0]);
  // 同じ端末でもう1つ開いた画面: 時間だけの書き込みでは描き直さない。問題を解いたら描き直す
  const tab = freshStore(null, mem).Store, tick = () => new Promise((r) => { setTimeout(r, 0); });
  const n = tab.outside();
  await tick();
  pc.addStudy({ [`${today}|solve`]: 60 });
  await tick();
  assert.equal(tab.outside(), n);
  assert.equal(tab.studyTimes()[`${today}|solve`], 60);
  pc.recordAnswer('basics', true);
  await tick();
  assert.equal(tab.outside(), n + 1);
});

test('よく出る順で見直した節: 今日はじめて付けた節だけを数え、別々の端末で付けた印も、外したことも伝わる', () => {
  const pc = freshStore().Store, sp = freshStore().Store;
  assert.equal(pc.setSecReviewed('a', true), 1);
  assert.equal(pc.setSecReviewed('a', false), 0);
  assert.equal(pc.secReviewed('a'), 0);
  assert.equal(pc.setSecReviewed(['a', 'b'], true), 1, '外して付け直した節を、もう1回数えない');
  assert.equal(sp.setSecReviewed('c', true), 1);
  const merged = plain(pc.mergeStates(pc.snapshot(), sp.snapshot()));
  assert.deepEqual(plain(sp.mergeStates(sp.snapshot(), pc.snapshot())).prefs.secReview, merged.prefs.secReview);
  pc.applyState(plain(merged)); sp.applyState(plain(merged));
  assert.ok(['a', 'b', 'c'].every((k) => pc.secReviewed(k) > 0 && sp.secReviewed(k) > 0));
  const until = Date.now() + 2;
  while (Date.now() < until) { /* 外した時刻が、付けた時刻よりあとになるまで待つ */ }
  sp.setSecReviewed('b', false);
  pc.applyState(plain(pc.mergeStates(pc.snapshot(), sp.snapshot())));
  assert.equal(pc.secReviewed('b'), 0);
  assert.ok(pc.secReviewed('a') > 0);
});

test('要点の見直しの印: ユニットごとに残り、別々の端末で付けた印も、外したことも伝わる', () => {
  const pc = freshStore().Store, sp = freshStore().Store;
  pc.setPointMark('basics-1', 'a1', true);
  sp.setPointMark('security-1', 'b1', true);
  sp.setPointMark('security-1', 'b2', true);
  const merged = plain(pc.mergeStates(pc.snapshot(), sp.snapshot()));
  pc.applyState(plain(merged));
  sp.applyState(plain(merged));
  assert.deepEqual([plain(pc.pointMarks('basics-1')), plain(pc.pointMarks('security-1')), plain(pc.pointMarks('dev-1'))], [['a1'], ['b1', 'b2'], []]);
  const until = Date.now() + 2; // 外した時刻が、付けた時刻よりあとになるまで待つ
  while (Date.now() < until) { /* 待つ */ }
  pc.setPointMark('security-1', 'b1', false);
  assert.deepEqual(plain(sp.mergeStates(sp.snapshot(), pc.snapshot())).prefs['pt:security-1'], ['b2']);
});
