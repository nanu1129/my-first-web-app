// 問題とハンズオンの結び付け(data/hands.js と、計算ドリルが出た数値に合わせて作るもの)。
// 部品は渡された数値をそのまま使うので、名前や範囲がずれていると、答えたあとの画面が乱れる。
// 「問題と同じ数値です」と書いたものは、本当に問題の数値かどうかも見る。
// 実行: node --test ap-study/tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { check } = require('./calc-lib.cjs');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
for (const [, f] of read('index.html').matchAll(/src="(data\/[^"?]+)/g)) vm.runInContext(read(f), ctx, { filename: f });
vm.runInContext(read('js/drillgens.js'), ctx, { filename: 'js/drillgens.js' });
const AP = vm.runInContext('AP', ctx);
const { GENS, make } = vm.runInContext('DrillGens', ctx);
const src = read('js/widgets.js');
const widgetIds = [...src.matchAll(/^ {4}'?([a-z][a-z0-9-]*)'?: \{\s*\n\s+render\(/gm)].map((m) => m[1]);
const HANDS = Object.entries(AP.hands);

// 問題のID → 数値を探す文章(問題文・選択肢・解説。科目Bは本文も)。IDの付け方は、画面(app.js・afternoon.js・paper.js)と同じ
const TEXT = new Map();
AP.questions.forEach((q, i) => TEXT.set(`${q.partId}-${i}`, [q.q, ...q.choices, q.exp]));
AP.lessons.forEach((l) => l.units.forEach((u) => u.checks.forEach((q, i) => TEXT.set(`chk-${u.id}-${i}`, [q.q, ...q.choices, q.exp]))));
AP.cases.forEach((c) => c.questions.forEach((q, i) => TEXT.set(`${c.id}-${i}`, [c.intro, ...c.text, q.q, ...(q.choices || []), q.exp])));
AP.papers.forEach((p) => p.sets.forEach((set, i) => set.subs.forEach((sub, j) => sub.items.forEach((it, k) => TEXT.set(`${p.id}:${i}-${j}-${k}`, [JSON.stringify([p.body, set.q, sub.ask, it])])))));

// ---------- 部品に渡してよい数値 ----------
const int = (a, b) => (v) => Number.isInteger(v) && v >= a && v <= b;
const num = (a, b) => (v) => Number.isFinite(v) && v >= a && v <= b;
const one = (...xs) => (v) => xs.includes(v);
const list = (a, b, ok) => (v) => Array.isArray(v) && v.length >= a && v.length <= b && v.every(ok);
const uniq = (f) => (v) => f(v) && new Set(v).size === v.length;
const text = (n) => (v) => typeof v === 'string' && v.length >= 1 && v.length <= n;
const LAMPS = [...src.slice(src.indexOf('const EXPR = {'), src.indexOf('const names = set.lamps')).matchAll(/^ {10}(?:'([^']+)'|(\w+)): \(/gm)].map((m) => m[1] || m[2]);
const SPEC = {
  bits: { v: int(0, 255) },
  twos: { v: int(-128, 127) },
  shift: { v: int(-128, 127), mode: one('logic', 'arith'), ops: (v) => /^[LR]{1,7}$/.test(v) },
  logic: { A: one(0, 1), B: one(0, 1), lamps: uniq(list(1, 6, (x) => LAMPS.includes(x))) },
  parity: { flip: uniq(list(1, 8, int(0, 7))) },
  search: { list: uniq(list(5, 15, int(1, 99))), t: int(1, 99) },
  sort: { algo: one('bubble', 'select', 'insert', 'quick'), start: uniq(list(4, 6, int(1, 8))) },
  'graph-walk': { way: one('dfs', 'bfs') },
  hash: { m: one(7, 11), keys: uniq(list(2, 6, int(0, 99))), find: uniq(list(1, 2, int(0, 99))), way: one('open', 'chain') },
  queue: { rho: num(0.1, 0.95), ts: num(0.1, 100), tu: text(5) },
  pipeline: { mode: one('none', 'pipe', 'branch') },
  availability: { cfg: one('series', 'parallel', 'mix'), A: int(80, 99), B: int(80, 99), C: int(80, 99) },
  raid: { lv: one(0, 1, 5, 6), n: int(2, 10), tb: num(0.5, 20) },
  backup: { mode: one('diff', 'inc'), fail: int(1, 6) },
  'page-replace': { refs: list(4, 12, int(1, 9)), algo: one('fifo', 'lru') },
  sql: { q: int(0, 5) },
  lock: { sc: one('none', 'x', 's', 'dead', 'order') },
  'index-power': { e: int(3, 8) },
  subnet: { n: int(20, 30) },
  transfer: { mb: num(1, 5000), mbps: num(0.1, 10000), eff: one(50, 60, 70, 80, 90, 100) },
  keys: { p: one('enc', 'sig') },
  firewall: { p: int(0, 5), swap: one(true) },
  coverage: { sel: uniq(list(1, 4, int(0, 3))) },
  stubdriver: { mode: one('top', 'bottom'), step: int(0, 2) },
  evm: { pv: (v) => v === null || int(1, 5000)(v), ev: int(1, 5000), ac: (v) => v === null || int(1, 5000)(v), bac: int(1, 20000), unit: text(5) },
  schedule: { step: int(0, 2) },
  breakeven: { F: int(1, 5000), V: int(20, 80), S: int(0, 20000), k: one(0.1, 0.2, 0.5, 1, 2, 5, 10), unit: text(5) },
  contract: { cur: one('ukeoi', 'jun', 'haken') },
  decision: { rule: one('maximin', 'maximax', 'regret'), table: list(3, 3, list(3, 3, Number.isInteger)), names: list(3, 3, text(4)), cols: list(3, 3, text(6)), unit: text(5), show: one(true) },
  adder: {}, recovery: {}, caesar: {},
};
function checkSet(at, h) {
  assert.ok(widgetIds.includes(h.w), `${at}: 部品「${h.w}」がない`);
  for (const [k, v] of Object.entries(h.set)) {
    assert.ok(SPEC[h.w][k], `${at}: ${h.w} に ${k} は渡せない`);
    assert.ok(SPEC[h.w][k](v), `${at}: ${h.w} の ${k} の値が範囲の外(${JSON.stringify(v)})`);
  }
  if (h.w === 'breakeven') {
    // 損益分岐点と売上高が、グラフ(横軸 0〜2000k)に収まる
    const { F, V, S, k = 1 } = h.set;
    assert.ok(S <= 2000 * k && (F * 100) / (100 - V) <= 2000 * k, `${at}: 損益分岐点か売上高が、グラフからはみ出す ${JSON.stringify(h.set)}`);
  }
  if (h.w === 'search' && h.set.list) assert.deepEqual([...h.set.list].sort((a, b) => a - b), [...h.set.list], `${at}: 2分探索のデータが小さい順でない`);
}

// ---------- 「問題と同じ」の確認 ----------
const flat = (t) => t.join('\n').normalize('NFKC').replace(/(\d),(?=\d{3})/g, '$1').replace(/−/g, '-');
const has = (t, v) => new RegExp(`(?<![\\d.])${String(v).replace(/[.\-/]/g, '\\$&')}(?!\\d|\\.\\d)`).test(t);
const row = (xs) => new RegExp(`(?<!\\d)${xs.join('[^\\d\\n]{1,14}')}(?!\\d)`);
// 部品ごとに、[調べる値, 文章での書き方の候補…] を並べる
const SAME = {
  availability: (s, t) => ['A', 'B', 'C'].filter((k) => s[k]).map((k) => [k, has(t, s[k] / 100)]),
  evm: (s, t) => ['pv', 'ev', 'ac', 'bac'].filter((k) => s[k]).map((k) => [k, has(t, s[k])]),
  breakeven: (s, t) => [['F', has(t, s.F) || has(t, `${s.F / 100}億`)], ['V', has(t, s.V / 100) || has(t, s.V)]],
  raid: (s, t) => [['n', has(t, `${s.n}台`)], ['tb', has(t, `${s.tb || 1}T`) || has(t, `${s.tb || 1} T`) || new RegExp(`${s.tb || 1}Tバイト`).test(t)]],
  transfer: (s, t) => [['mb', has(t, s.mb) || has(t, `${s.mb / 1000}G`) || t.includes(`${s.mb / 1000}Gバイト`)], ['mbps', has(t, s.mbps) || t.includes(`${s.mbps}M`)], ['eff', has(t, s.eff) || t.includes(`${s.eff}%`)]],
  subnet: (s, t) => [['n', has(t, `/${s.n}`) || t.includes(`/${s.n}`)]],
  queue: (s, t) => [['rho', has(t, s.rho)], ['ts', !s.ts || has(t, s.ts)]],
  'page-replace': (s, t) => [['refs', row(s.refs).test(t)]],
  sort: (s, t) => [['start', row(s.start).test(t)]],
  search: (s, t) => [['list', row(s.list).test(t)]],
  hash: (s, t) => s.keys.map((k) => [`キー${k}`, has(t, k)]),
  decision: (s, t) => s.table.flat().map((v) => [`表の${v}`, has(t, v)]),
  parity: (s, t) => [['データ', t.includes('1011001')]],
  schedule: (s, t) => [['日数', /A3日.B4日.C5日.D2日.E3日/.test(t)]],
  lock: (s, t) => [['順番', /T1はデータA、Bの順に、T2はデータB、Aの順/.test(t)]],
  logic: (s, t) => [['順番', /\(0, 0, 1\)、\(1, 0, 1\)、\(1, 1, 0\)、\(0, 1, 1\)/.test(t)]],
  twos: (s, t) => [['ビット数', t.includes('8ビット')]],
};
const compared = new Set();
function checkSame(at, h, t) {
  assert.ok(SAME[h.w], `${at}: ${h.w} の「問題と同じ」を確かめる方法がない`);
  compared.add(h.w);
  for (const [k, ok] of SAME[h.w](h.set, flat(t))) assert.ok(ok, `${at}: 「問題と同じ」と書いてあるのに、${k} が問題と違う ${JSON.stringify(h.set)}\n  ${h.t}`);
}

test('ハンズオン: 割り当てた問題と部品が実在し、はじめの数値が部品の範囲に入っている', () => {
  assert.ok(HANDS.length >= 220, `割り当てが少ない: ${HANDS.length}件`);
  for (const [id, h] of HANDS) {
    assert.ok(TEXT.has(id), `${id}: 問題がない`);
    checkSet(id, h);
  }
  for (const id of widgetIds) assert.ok(SPEC[id], `${id}: 渡してよい数値を、このテストに書いていない`);
  // 教材にある部品は、どれも問題を解いたあとにも出る(シーザー暗号は、確かめられる問題がない)
  const used = new Set(HANDS.map(([, h]) => h.w));
  assert.deepEqual(widgetIds.filter((x) => !used.has(x)), ['caesar']);
});

test('ハンズオン: 説明文は短く、選択肢の位置に触れず、計算が合う', () => {
  for (const [id, { t }] of HANDS) {
    assert.ok(t.length >= 20 && t.length <= 100, `${id}: 説明の長さ ${t.length}字`);
    assert.match(t, /[。)]$/, `${id}: 説明の終わり: ${t}`);
    // 選択肢は毎回並べ替わるので、位置では書けない(「2番目のサブネット」のように、問題の中の順番はよい)
    assert.doesNotMatch(t, /選択肢|\d番目の(?:答え|記述|文)|[アイウエ](?:は|が|と|を)、|(?:上|下)の(?:答え|記述)/, `${id}: ${t}`);
    assert.doesNotMatch(t, /。。|、、|undefined|NaN/, `${id}: ${t}`);
    assert.deepEqual(check(t).bad, [], `${id}: 計算ちがい: ${t}`);
  }
});

test('ハンズオン: 「問題と同じ」と書いたものは、数値・並び・表が問題と同じ', () => {
  const same = HANDS.filter(([, h]) => /問題と同じ/.test(h.t));
  assert.ok(same.length >= 40, `調べた数が少ない: ${same.length}件`);
  for (const [id, h] of same) checkSame(id, h, TEXT.get(id));
});

test('ハンズオン: 計算ドリルに付くものも、数値が範囲に入り、問題と同じで、計算が合う', () => {
  const got = new Set();
  for (const g of GENS) {
    for (let i = 0; i < 300; i++) {
      const x = make(g.id), h = x.hands;
      if (!h) continue;
      const at = `${g.id}: ${x.q}`;
      got.add(g.id);
      checkSet(at, h);
      assert.doesNotMatch(h.t, /undefined|NaN|Infinity|\d\.\d{5,}/, `${at}\n  ${h.t}`);
      assert.ok(h.t.length <= 100, `${at}: 説明が長い(${h.t.length}字)`);
      assert.deepEqual(check(h.t).bad, [], `${at}: 計算ちがい: ${h.t}`);
      if (/問題と同じ/.test(h.t)) checkSame(at, h, [x.q, x.exp]);
      // 進数の問題は、部品に入れた値が、答えか問題の数そのもの
      if (h.w === 'bits') assert.ok([x.q, x.exp].some((t) => has(flat([t]), h.set.v)), `${at}: ${h.set.v}`);
    }
  }
  assert.deepEqual([...got].sort(), ['avail', 'base', 'comp', 'cov', 'cpm', 'cvp', 'eac', 'evm', 'evmidx', 'queue', 'raid', 'subnet', 'transfer']);
  assert.deepEqual(Object.keys(SAME).filter((w) => !compared.has(w)), [], '一度も使わなかった確かめ方');
});

test('ハンズオン: 答えを見せるすべての画面につながっている', () => {
  // 一問一答(答えたあと・見直し)、科目Bの演習(答えたあと・見直し)、計算ドリル、科目Bの長文(採点)
  assert.match(read('js/quiz.js'), /Hands\.show\(document\.getElementById\('quiz-hands'\), q\.qid/);
  assert.match(read('js/quiz.js'), /Hands\.slot\(q\.qid\)/);
  // 科目Bの設問の番号(qid)は、元の演習の番号と、元の設問の番号から作る(できなかった設問だけの解き直しでも、同じ番号になる)
  assert.match(read('js/afternoon.js'), /\{ no, qid: `\$\{src\.id\}-\$\{no\}`/);
  assert.match(read('js/afternoon.js'), /Hands\.show\(document\.getElementById\('case-hands'\), q\.qid/);
  assert.match(read('js/afternoon.js'), /Hands\.slot\(q\.qid\)/);
  assert.match(read('js/drill.js'), /Hands\.show\(\$\('drill-hands'\), current\.hands/);
  assert.match(read('js/paper.js'), /Hands\.slot\(`\$\{p\.id\}:\$\{x\.key\}`\)/);
});
