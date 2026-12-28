// くらべる(js/pairs.js)・用語から教材への対応(js/termlink.js)・条件を選んで解く(js/pick.js)・定着度(js/mastery.js)のテスト。
// 実行: node --test ap-study/tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const DAY = 86400000;

// データを読み込み、画面のない所でも動くように、必要な部品だけを用意する
const ctx = { console, Math, JSON, Date, setTimeout, performance, document: { addEventListener() {}, getElementById: () => null } };
ctx.window = ctx;
vm.createContext(ctx);
for (const [, f] of read('index.html').matchAll(/src="(data\/[^"?]+)/g)) vm.runInContext(read(f), ctx, { filename: f });
vm.runInContext(`${read('js/storage.js')}\nthis.Store = Store;`, Object.assign(ctx, { localStorage: { getItem: () => null, setItem() {} } }));
vm.runInContext(`var Quiz = { register(k, f) { this.kinds[k] = f; }, kinds: {}, shuffle: (a) => a.slice() }, App = {}, Course = {}, Nav = {};`, ctx);
for (const f of ['order', 'relate', 'field', 'termlink', 'pairs']) vm.runInContext(read(`js/${f}.js`), ctx, { filename: f });
// app.js と同じように、すべての問題に番号と分野を付ける
vm.runInContext(`
  AP.questions.forEach((q, i) => { q.qid = q.partId + '-' + i; });
  AP.lessons.forEach((l) => l.units.forEach((u) => u.checks.forEach((c, i) => { c.qid = 'chk-' + u.id + '-' + i; c.partId = l.partId; c.unitId = u.id; })));
  AP.allQuestions = AP.questions.concat(AP.lessons.flatMap((l) => l.units.flatMap((u) => u.checks)));
  var Coach = { unitOfQid: (id) => id.replace(/^chk-/, '').replace(/-\\d+$/, ''), studiedQuestions: () => [] };`, ctx);
for (const f of ['pick', 'mastery']) vm.runInContext(read(`js/${f}.js`), ctx, { filename: f });
const get = (name) => vm.runInContext(name, ctx);
const AP = get('AP'), Pairs = get('Pairs'), TermLink = get('TermLink'), Pick = get('Pick'), Mastery = get('Mastery'), Store = get('Store');
const plain = (x) => JSON.parse(JSON.stringify(x));

test('くらべる: 組ごとに、用語・説明・コツ・文がそろい、どの用語にも当てはまる文がある', () => {
  const ids = new Set(), sentences = new Set(), bad = [];
  AP.pairs.forEach((g) => {
    if (ids.has(g.id)) bad.push(`IDの重なり: ${g.id}`);
    ids.add(g.id);
    if (!AP.parts.some((p) => p.id === g.partId)) bad.push(`分野がない: ${g.id}`);
    if (g.words.length < 2 || g.words.length > 4) bad.push(`用語の数: ${g.id}`);
    if (!g.tip.endsWith('。')) bad.push(`コツ: ${g.id}`);
    g.words.forEach((w, i) => {
      if (!g.quiz.some((q) => q.a === i)) bad.push(`文がない: ${g.id} ${w.t}`);
      if (!/^(?:[^*]*\*\*[^*]+\*\*)+[^*]*$/.test(w.d)) bad.push(`決め手の印(**): ${g.id} ${w.t}`);
      if (w.d.length > 62) bad.push(`説明が長い(${w.d.length}字): ${g.id} ${w.t}`);
    });
    g.quiz.forEach((q) => {
      if (!g.words[q.a]) bad.push(`番号: ${q.s}`);
      else if (q.s.includes(g.words[q.a].t)) bad.push(`文の中に答えがある: ${q.s}`);
      if (sentences.has(q.s)) bad.push(`文の重なり: ${q.s}`);
      sentences.add(q.s);
    });
  });
  assert.deepEqual(bad, []);
  assert.ok(AP.pairs.length >= 60);
});

test('問題ごとの出やすさ(data/weights.js)が、いまの問題と教材に合っている(ずれていたら node ap-study/tests/weights.cjs)', () => {
  const { build } = require('./weights.cjs');
  assert.equal(read('data/weights.js'), build());
  const Order = get('Order'), Relate = get('Relate');
  // 番号の数え方が合っている: 出やすさは、その問題が結び付く教材の節の「出た回」の数と同じ
  const asked = (q) => { const r = Relate.find(q); return r && r.sec ? Math.min(9, Order.tagsOf(r.sec).length) : 0; };
  AP.allQuestions.filter((q, i) => i % 37 === 0).forEach((q) => assert.equal(Order.askedOf(q.qid), asked(q), q.qid));
  assert.equal(Order.askedOf('chk-なし-0'), 0);
  assert.equal(Order.valueOf('basics-99999'), 0);
});

test('くらべる: どの組も教材の節につながり、取り違えた2つの用語から組を引ける', () => {
  assert.deepEqual(plain(AP.pairs.filter((g) => !Pairs.lessonOf(g)).map((g) => g.id)), []);
  const m = Pairs.between('フェールソフト', 'フェールセーフ');
  assert.equal(m.g.id, 'fail');
  assert.deepEqual([m.i, m.j], [1, 0]);
  assert.equal(Pairs.between('フェールソフト', 'スタック'), null);
  assert.equal(Pairs.between('スタック', 'スタック'), null);
  assert.equal(Pairs.between('リスク移転(転嫁)', 'リスク低減').g.id, 'risk'); // かっこの前の名前でも見つける
  assert.equal(Pairs.of('PV'), AP.pairs.find((g) => g.id === 'evm'));
});

test('用語カードの用語は、すべて教材の節につながる。英数字だけの名前は、別の語の一部に当てはめない', () => {
  assert.deepEqual(plain(AP.terms.filter((t) => !TermLink.find(t.term, t.partId, t.unit)).map((t) => t.term)), []);
  assert.match(TermLink.find('PV', 'management').unit.id, /^management/); // IPv6 の節にしない
  const t = AP.terms.find((x) => x.unit);
  assert.equal(TermLink.find(t.term, t.partId, t.unit).unit.id, t.unit);
});

test('条件を選んで解く: 計算問題を見分ける(番号や規格の名前を選ぶ問題は入れない)', () => {
  const ids = new Set(AP.allQuestions.map((q) => q.qid));
  assert.deepEqual(plain([...Pick.CALC_MORE].filter((id) => !ids.has(id))), []);
  const calc = AP.allQuestions.filter(Pick.isCalc);
  assert.ok(calc.length > 140 && calc.length < 260, String(calc.length));
  const wrong = calc.filter((q) => /ポート番号|規格はどれか|正規形はどれか/.test(q.q)).map((q) => q.qid);
  assert.deepEqual(plain(wrong), []);
});

test('条件を選んで解く: 分野・種類・これまでの結果でしぼる。知らない値は既定に戻す', () => {
  const all = Pick.matches(Pick.clean({}));
  assert.equal(all.length, AP.allQuestions.length);
  const net = Pick.matches(Pick.clean({ parts: ['network'], kind: 'calc' }));
  assert.ok(net.length && net.every((q) => q.partId === 'network' && Pick.isCalc(q)));
  const trend = Pick.matches(Pick.clean({ parts: ['trend'] }));
  assert.ok(trend.length && trend.every((q) => q.qid.startsWith('chk-trend-')));
  Store.markWrong('network-31', true);
  Store.srsReview('network-31', false);
  assert.deepEqual(plain(Pick.matches(Pick.clean({ past: 'wrong' })).map((q) => q.qid)), ['network-31']);
  assert.deepEqual(plain(Pick.matches(Pick.clean({ past: 'weak' })).map((q) => q.qid)), ['network-31']);
  assert.equal(Pick.matches(Pick.clean({ past: 'new' })).length, AP.allQuestions.length - 1);
  assert.deepEqual(plain(Pick.clean({ parts: ['network', 'なし'], kind: 'x', past: 'y', n: 999 })), { parts: ['network'], kind: '', past: '', freq: false, done: false, n: 20 });
});

test('定着度: 日をあけて正解するたびに上がり、間違えると0に戻り、復習の予定を過ぎると下がる', () => {
  const u = AP.lessons[0].units[0], real = Date.now;
  const answer = (ok) => u.checks.forEach((c) => Store.srsReview(c.qid, ok));
  assert.deepEqual(plain(Mastery.unit(u)).pct, 0);
  assert.equal(Mastery.unit(u).name, 'まだ');
  try {
    let now = real();
    ctx.Date.now = () => now;
    answer(true);
    assert.equal(Mastery.unit(u).pct, 40);
    answer(true); // 同じ日にもう一度正解しても、上がらない
    assert.equal(Mastery.unit(u).pct, 40);
    now += 1.1 * DAY; answer(true);
    assert.equal(Mastery.unit(u).pct, 65);
    now += 3.1 * DAY; answer(true);
    assert.equal(Mastery.unit(u).name, 'しっかり');
    const before = Mastery.unit(u).pct;
    now += 40 * DAY;
    assert.ok(Mastery.unit(u).pct < before);
    answer(false);
    assert.equal(Mastery.unit(u).pct, 0);
    assert.equal(Mastery.unit(u).name, '始めたところ');
  } finally { ctx.Date.now = real; }
});
