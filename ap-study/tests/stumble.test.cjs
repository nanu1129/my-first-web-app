// つまずき(js/stumble.js)のテスト: 間違えた問題から、読み直す節・残りの問題・ユニットの完了を決めるところ。
// 実行: node --test ap-study/tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));

// 記録を空にして、必要な部品だけを読み込む。at(分) で時計を進められる
const DATA = [...read('index.html').matchAll(/src="(data\/[^"?]+)/g)].map((m) => [read(m[1]), m[1]]);
function site() {
  const mem = new Map();
  let now = new Date(2026, 11, 28, 9, 0).getTime();
  class Clock extends Date {
    constructor(...a) { super(...(a.length ? a : [now])); }
    static now() { return now; }
  }
  const ctx = {
    console, Math, JSON, Date: Clock, setTimeout, performance, document: { addEventListener() {}, getElementById: () => null },
    localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  DATA.forEach(([code, f]) => vm.runInContext(code, ctx, { filename: f }));
  vm.runInContext(`
    var App = {}, Course = {}, Nav = {}, Coach = {};
    var Quiz = { kinds: {}, register(k, f) { this.kinds[k] = f; }, shuffle: (a) => a.slice() };
    var PastNote = { tags: [], wrongTags() { return this.tags; } };`, ctx);
  for (const f of ['storage', 'order', 'relate', 'field', 'stumble']) vm.runInContext(read(`js/${f}.js`), ctx, { filename: f });
  // app.js と同じように、すべての問題に番号と分野を付ける
  vm.runInContext(`
    AP.questions.forEach((q, i) => { q.qid = q.partId + '-' + i; });
    AP.lessons.forEach((l) => l.units.forEach((u) => u.checks.forEach((c, i) => { c.qid = 'chk-' + u.id + '-' + i; c.partId = l.partId; c.unitId = u.id; })));
    AP.allQuestions = AP.questions.concat(AP.lessons.flatMap((l) => l.units.flatMap((u) => u.checks)));`, ctx);
  const get = (name) => vm.runInContext(name, ctx);
  const Store = get('Store');
  return {
    AP: get('AP'), Store, Stumble: get('Stumble'), Order: get('Order'), Relate: get('Relate'), Quiz: get('Quiz'), PastNote: get('PastNote'),
    unit: (id) => get('AP').lessons.flatMap((l) => l.units).find((u) => u.id === id),
    later: (mins) => { now += mins * 60000; return now; },
    now: () => now,
    // 1問を解いた記録(quiz.js と同じ順)
    solve(q, ok) { Store.markWrong(q.qid, !ok); Store.srsReview(q.qid, ok); },
  };
}

test('問題から教材の節への対応(Order.sectionOfQ)は、解説の「教材で確認」(Relate.find)と同じ節を指す', () => {
  const s = site(), bad = [];
  let none = 0;
  s.AP.allQuestions.filter((q, i) => i % 5 === 0).forEach((q) => {
    const a = s.Order.sectionOfQ(q.qid), r = s.Relate.find(q);
    if (!r || !r.sec) { none += 1; return; }
    if (!a || a.sec !== r.sec || a.unit !== r.unit) bad.push(`${q.qid}: ${a && a.sec.h} / ${r.sec.h}`);
  });
  assert.deepEqual(bad, []);
  assert.ok(none < 5, `節の決まらない問題が ${none}問`);
});

test('確認テストの一問一答は、必ず自分のユニットの節に結び付く(「間違えた節だけ読む」で別のユニットへ行かない)', () => {
  const s = site();
  const bad = s.AP.lessons.flatMap((l) => l.units).flatMap((u) => u.checks.filter((c) => { const x = s.Order.sectionOfQ(c.qid); return !x || x.unit !== u; }).map((c) => c.qid));
  assert.deepEqual(plain(bad), []);
});

test('1つのユニット: 全問を1度解いたあとは、残った問題と、その節だけを読む時間が分かる', () => {
  const s = site(), u = s.unit('database-1'), last = u.checks.length - 1;
  assert.deepEqual(plain(s.Stumble.unit(u)), { left: [], secs: [], rest: false, mins: 0 });
  u.checks.slice(0, last).forEach((c, i) => s.solve(c, i !== 0));
  let st = s.Stumble.unit(u);
  assert.equal(st.left.length, 1);
  assert.equal(st.rest, false); // まだ解いていない問題がある
  s.solve(u.checks[last], false);
  st = s.Stumble.unit(u);
  assert.equal(st.rest, true);
  assert.deepEqual(plain(st.left.map((c) => c.qid)), [u.checks[0].qid, u.checks[last].qid]);
  assert.deepEqual(plain(st.secs), [...new Set([0, last].map((i) => s.Order.sectionOfQ(u.checks[i].qid).i))].sort((a, b) => a - b));
  assert.ok(st.mins >= 1 && st.mins < u.minutes, `${st.mins}分 / ${u.minutes}分`);
  // 全部の節を足すと、ユニットの読了目安になる
  assert.equal(s.Stumble.mins(u.sections.map((_, i) => ({ unit: u, i }))), u.minutes);
});

test('ユニットの完了: 残った問題を解けたら、最後の1問を正解した時刻で完了になる', () => {
  const s = site(), u = s.unit('database-1');
  u.checks.forEach((c, i) => s.solve(c, i >= 3));
  assert.deepEqual(plain(s.Stumble.settle([u])), []);
  s.later(10);
  s.solve(u.checks[0], true);
  s.solve(u.checks[1], true);
  s.Store.srsUnsure(u.checks[2].qid); s.Store.markWrong(u.checks[2].qid, false); // 正解したが、自信がなかった
  assert.deepEqual(plain(s.Stumble.unit(u).left.map((c) => c.qid)), [u.checks[2].qid]);
  assert.deepEqual(plain(s.Stumble.settleBy([u.checks[2]])), []);
  const at = s.later(24 * 60);
  s.solve(u.checks[2], true);
  s.later(60);
  assert.deepEqual(plain(s.Stumble.settleBy([u.checks[2]]).map((x) => x.id)), ['database-1']);
  assert.equal(s.Store.isUnitCleared('database-1'), true);
  assert.equal(s.Store.snapshot().units['database-1'].clearedAt, at); // 開いた日ではなく、解き終えた日の進みになる
  assert.deepEqual(plain(s.Stumble.settleBy(u.checks)), []); // 2度目は知らせない
  assert.deepEqual(plain(s.Stumble.settle()), []); // 解いていないユニットは完了にしない
});

test('読み直すとよい論点: 間違えた問題と過去問ノートを節ごとに数え、本番で落としそうな順に並べる', () => {
  const s = site();
  assert.deepEqual(plain(s.Stumble.list()), []);
  // よく出る節と、あまり出ない節で、同じように1問ずつ間違える
  const of = (sec) => s.AP.allQuestions.filter((q) => s.Order.sectionOfQ(q.qid) === sec);
  const secs = s.Order.sections().filter((x) => of(x).length >= 3).sort((a, b) => b.tags.length - a.tags.length);
  const hot = secs[0], cold = secs[secs.length - 1];
  assert.ok(hot.tags.length > cold.tags.length + 2);
  [cold, hot].forEach((x) => { s.solve(of(x)[0], false); s.solve(of(x)[1], true); });
  let r = s.Stumble.list();
  assert.deepEqual(plain(r.map((x) => x.x.sec.h)), [hot.sec.h, cold.sec.h]);
  assert.deepEqual([r[0].now, r[0].old, r[0].past, r[0].seen], [1, 0, 0, 2]);
  assert.match(s.Stumble.missText(r[0]), /まだ解けていない 1問/);
  // 解き直して正解すると「前に間違えた」に変わり、落としそうな度合いが下がる
  const before = r[0].risk;
  s.later(24 * 60);
  s.solve(of(hot)[0], true);
  r = s.Stumble.list();
  const h = r.find((x) => x.x === hot);
  assert.deepEqual([h.now, h.old], [0, 1]);
  assert.ok(h.risk < before);
  assert.match(s.Stumble.missText(h), /前に間違えた 1問/);
  // 過去問ノートの間違いも、同じ節に入る
  s.PastNote.tags = [hot.tags[0]];
  const p = s.Stumble.list().find((x) => x.x === hot);
  assert.equal(p.past, 1);
  assert.match(s.Stumble.missText(p), /過去問で間違い 1問/);
});

test('模試で間違えた論点: 1回分の間違いを節ごとにまとめ、出た数と間違えた数の多い順に並べる', () => {
  const s = site();
  const of = (sec) => s.AP.allQuestions.filter((q) => s.Order.sectionOfQ(q.qid) === sec);
  const secs = s.Order.sections().filter((x) => of(x).length >= 3 && x.tags.length >= 2);
  const [a, b] = [secs.reduce((m, x) => (x.tags.length > m.tags.length ? x : m)), secs.reduce((m, x) => (x.tags.length < m.tags.length ? x : m))];
  const r = s.Stumble.from([of(b)[0], of(a)[0], of(a)[1]]);
  assert.deepEqual(plain(r.map((x) => [x.x.sec.h, x.miss])), [[a.sec.h, 2], [b.sec.h, 1]]);
  assert.equal(s.Stumble.missText(r[0]), '間違い 2問');
  assert.deepEqual(plain(s.Stumble.from([])), []);
});

test('論点の問題を解く: まだ解けていない問題 → まだ解いていない問題 → 解けた問題 の順に選び、合格しなければ節を読む案内を出す', () => {
  const s = site();
  const of = (sec) => s.AP.allQuestions.filter((q) => s.Order.sectionOfQ(q.qid) === sec);
  const x = s.Order.sections().find((y) => of(y).length >= 5 && of(y).length <= 10), qs = of(x);
  s.solve(qs[0], true); // 解けた
  s.solve(qs[2], false); // まだ解けていない
  const cfg = s.Quiz.kinds.sec(`${x.unit.id}/${x.i}`);
  assert.equal(cfg.questions[0], qs[2]);
  assert.equal(cfg.questions[cfg.questions.length - 1], qs[0]);
  assert.equal(cfg.questions.length, qs.length);
  assert.equal(cfg.nextActions({ pass: true }).length, 0);
  assert.match(cfg.nextActions({ pass: false })[0].label, /^この節を読む\(約\d+分\)$/);
  assert.equal(s.Quiz.kinds.sec('なし/0'), null);
});
