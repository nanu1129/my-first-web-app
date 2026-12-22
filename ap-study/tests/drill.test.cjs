// 計算ドリル: 作った問題文だけを読んで別の方法で解き直し、答えと合うかを確かめる。
// 解説の式も検算し、公式集・教材とのつながりが切れていないことも見る。
// 実行: node --test ap-study/tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { check } = require('./calc-lib.cjs');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
for (const [, f] of html.matchAll(/src="(data\/[^"?]+)/g)) run(f);
run('js/drillgens.js');
run('js/notes.js');
const AP = vm.runInContext('AP', ctx);
const { GENS, make } = vm.runInContext('DrillGens', ctx);
const { FORMULAS } = vm.runInContext('Notes', ctx);

// ---------- 別の解き方 ----------
// 問題文の数を順に取り出す(「−」は負の数。1,000 のカンマは外す)
const nums = (q) => [...q.normalize('NFKC').matchAll(/(−|-)?\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace('−', '-').replace(/,/g, '')));
const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);
const pairs = (n) => { let c = 0; range(1, n).forEach((i) => range(i + 1, n).forEach(() => { c++; })); return c; };
// n個からr個を選ぶ(並べる)方法を、すべて書き出して数える
function count(n, r, ordered) {
  let c = 0;
  (function go(used, from) {
    if (used.length === r) { c++; return; }
    for (let i = ordered ? 0 : from; i < n; i++) if (!used.includes(i)) go(used.concat(i), i + 1);
  })([], 0);
  return c;
}
// M/M/1 の平均待ち時間を、状態の確率(1 − ρ)ρ^k から足し上げる: 中に k 人いれば k 人ぶん待つ
function waitMM1(a, s) { const r = s / a; let w = 0; for (let k = 1; k < 4000; k++) w += k * s * (1 - r) * r ** k; return w; }
// 作業の一覧 { 名前: [日数, 前の作業] } を1日ずつ進めて、終わる日を求める。hold 日だけ C の開始を遅らせられる
function finish(tasks, hold) {
  const end = {};
  const done = (k) => { if (end[k] === undefined) end[k] = Math.max(0, ...tasks[k][1].map(done)) + (k === 'C' ? hold : 0) + tasks[k][0]; return end[k]; };
  return Math.max(...Object.keys(tasks).map(done));
}
const ip = (s) => s.split('.').reduce((n, x) => n * 256 + Number(x), 0);
const dot = (n) => [24, 16, 8, 0].map((k) => Math.floor(n / 2 ** k) % 256).join('.');

// [問題文の目印, 数の並びから答えを求める関数(数, 問題文)]
const SOLVE = {
  base: [
    [/10進数の 0\./, ([, x]) => { let s = '0.', v = x; for (let w = 0.5; v > 0; w /= 2) { if (v >= w) { s += '1'; v -= w; } else s += '0'; } return s; }],
    [/10進数の \d+ を2進数/, ([, x]) => range(0, 200).map((v) => v.toString(2))[x]],
    [/2進数の/, (_, q) => parseInt(q.match(/2進数の ([01]+)/)[1], 2)],
    [/16進数の/, (_, q) => parseInt(q.match(/16進数の (\w+)/)[1], 16)],
  ],
  comp: [
    [/で表された/, (_, q) => new Int8Array([parseInt(q.match(/表された ([01]{8})/)[1], 2)])[0]],
    [/2の補数で表せ。/, ([, v]) => new Uint8Array([v])[0].toString(2).padStart(8, '0')],
    [/最も小さい/, ([k]) => Math.min(...range(0, 2 ** k - 1).map((v) => (v >= 2 ** (k - 1) ? v - 2 ** k : v)))],
    [/最も大きい/, ([k]) => Math.max(...range(0, 2 ** k - 1).map((v) => (v >= 2 ** (k - 1) ? v - 2 ** k : v)))],
  ],
  bits: [[/区別/, ([v]) => range(1, 20).find((b) => 2 ** b >= v)], [/何通り/, ([b]) => parseInt('1'.repeat(b), 2) + 1]],
  combi: [
    [/代表/, ([n, r]) => count(n, r, false)], [/議長と書記/, ([n]) => count(n, 2, true)], [/会計/, ([n]) => count(n, 3, true)],
    [/経路/, ([n]) => pairs(n)], [/赤玉/, ([r, w]) => pairs(r) / pairs(r + w) * 100],
  ],
  expect: [[/ある事業/, ([p, a, b]) => p * a - (1 - p) * b], [/新製品/, ([a, b, c, p, q, r]) => a * p + b * q + c * r]],
  queue: [[/平均待ち時間/, ([, a, , s]) => waitMM1(a, s)], [/平均応答時間/, ([, a, , s]) => waitMM1(a, s) + s], [/利用率/, ([, a, , s]) => s / a * 100]],
  media: [
    [/1秒あたり/, ([f, b, c]) => f * b * c], [/秒間録音/, ([f, b, t]) => f * 1000 * (b / 8) * t / 1000],
    [/画素/, ([w, h, , b]) => w * h * (b / 8) / 1e6], [/アナログ/, ([f]) => f + f],
  ],
  cpu: [
    [/何MIPS/, ([g, , c]) => 1e9 * g / c / 1e6], [/何ナノ秒/, ([g, c]) => c / (g * 1e9) * 1e9],
    [/の割合で/, ([a, p, b, q, c, r]) => (a * p + b * q + c * r) / (p + q + r)],
  ],
  cache: [[/とき、実効/, ([c, m, h]) => (c * h * 1000 + m * (1000 - h * 1000)) / 1000], [/何%にすれば/, ([c, m, e]) => range(1, 1000).find((h) => Math.abs(c * h / 1000 + m * (1 - h / 1000) - e) < 1e-6) / 10]],
  // 装置ごとに動く・止まるの組合せを書き出し、全体が動く場合の確率を足す
  avail: [
    [/MTBFが/, ([u, d]) => u / (u + d) * 100],
    [/直列に接続したシステム/, ([a, b]) => [[1, 1, a * b], [1, 0, a * (1 - b)], [0, 1, (1 - a) * b]].filter(([x, y]) => x && y).reduce((n, x) => n + x[2], 0) * 100],
    [/並列に接続した\(/, ([a, b]) => (a * b + a * (1 - b) + (1 - a) * b) * 100],
    [/2台を並列/, ([a, , b]) => (a * a + 2 * a * (1 - a)) * b * 100],
    [/何時間か/, ([r, t]) => range(1, 5000).find((u) => Math.abs(u / (u + t) - r / 100) < 1e-9)],
  ],
  raid: [
    [/RAID1/, ([c]) => c], [/データを保存できる容量/, ([c, m, k]) => c * m - c * (k === 5 ? 1 : 2)],
    [/最低何台/, ([c, k, v]) => range(3, 40).find((m) => (m - (k === 5 ? 1 : 2)) * c >= v)],
  ],
  disk: [[/平均回転待ち時間は/, ([r]) => 60 / r / 2 * 1000], [/平均アクセス時間/, ([r, s, , a, b]) => s + 60000 / r * (0.5 + b / a)]],
  amdahl: [[/プロセッサ/, ([p, k]) => 100 / ((100 - p) + p / k)], [/何秒/, ([t, p, k]) => t * (100 - p) / 100 + t * p / 100 / k]],
  subnet: [
    [/割り当てられる/, ([, , k]) => range(0, 2 ** (32 - k) - 1).slice(1, -1).length],
    [/、ネットワークアドレスを/, (_, q) => { const [, a, k] = q.match(/([\d.]+)、プレフィックス長 \/(\d+)/); const b = 2 ** (32 - k); return dot(Math.floor(ip(a) / b) * b); }],
    [/ブロードキャスト/, (_, q) => { const [, a, k] = q.match(/([\d.]+)、プレフィックス長 \/(\d+)/); const b = 2 ** (32 - k); return dot(Math.floor(ip(a) / b) * b + b - 1); }],
    [/全部で何個/, (_, q) => 2 ** (32 - q.match(/\/(\d+)/)[1])],
  ],
  transfer: [[/何秒/, ([d, s, e]) => d * 1e6 * 8 / (s * 1e6 * e / 100)], [/利用率/, ([s, , b, , c]) => b * c * 8 / (s * 1000) * 100]],
  keys: [[/公開鍵/, ([n]) => n + n], [/1人加わる/, ([n]) => pairs(n + 1) - pairs(n)], [/全部で何個/, ([n]) => pairs(n)]],
  risk: [[/年間予想損失額/, ([, l, y]) => l / y], [/対策をすると/, ([l, a, c, b]) => (l * a) - (l * b + c)]],
  bug: [[/総数は/, ([s, f, o]) => o / (f / s)], [/残っている/, ([s, f, o]) => o * (s / f - 1)]],
  cov: [[/複数条件網羅/, ([, k]) => range(1, k).reduce((n) => n * 2, 1)], [/すべての組合せ/, (_, q) => [...q.matchAll(/(\d+)個/g)].reduce((n, m) => n * m[1], 1)]],
  evm: [[/スケジュール差異/, ([pv, ev]) => ev - pv], [/コスト差異/, ([, ev, ac]) => ev - ac]],
  evmidx: [[/スケジュール効率/, ([pv, ev]) => ev / pv], [/コスト効率/, ([, ev, ac]) => ev / ac]],
  // 残りの作業を、今の効率(または予算どおり)で進めたときの費用を足す
  eac: [[/このまま続く/, ([b, e, a]) => a + (b - e) * (a / e)], [/一時的/, ([b, e, a]) => a + b - e]],
  cpm: [
    [/最短で/, ([a, b, c, d]) => finish({ A: [a, []], B: [b, []], C: [c, ['A']], D: [d, ['A', 'B']] }, 0)],
    [/余裕日数/, ([a, b, c, d]) => { const t = { A: [a, []], B: [b, []], C: [c, ['A']], D: [d, ['A', 'B']] }; return range(0, 60).filter((h) => finish(t, h) === finish(t, 0)).pop(); }],
  ],
  pert3: [[/三点見積/, ([o, m, w]) => [o, m, m, m, m, w].reduce((x, y) => x + y) / 6]],
  effort: [[/何人月/, ([s, r]) => s / r], [/何か月/, ([s, r, m]) => s / (r * m)], [/2人で同時に/, (_, q) => { const [a, b] = [...q.matchAll(/(\d+)日/g)].map((m) => Number(m[1])); return 1 / (1 / a + 1 / b); }]],
  sla: [
    [/24時間運用/, ([, a, , d]) => d * 1440 * (100 - a) / 100], [/営業日/, ([, h, , d, a]) => h * d * (100 - a) / 100],
    [/稼働率は何%/, ([, t, s]) => (t - s) / t * 100],
  ],
  cvp: [
    [/損益分岐点売上高/, ([f, r]) => range(1, 9999).find((s) => Math.abs(s - s * r - f) < 1e-6)], [/利益は何万円/, ([f, r, s]) => s - s * r - f],
    [/販売数量/, ([p, , v, f]) => f * 10000 / (p - v)],
  ],
  roi: [[/ROI/, ([i, p]) => p / i * 100], [/回収/, ([i, y]) => { let n = 0, left = i; while (left >= y) { left -= y; n++; } return n + left / y; }]],
  npv: [[/何万円の現在|の現在価値は/, ([r, y, v]) => range(1, y).reduce((x) => x / (1 + r / 100), v)], [/NPV/, ([i, , a, , b, r]) => a / (1 + r / 100) + b / (1 + r / 100) / (1 + r / 100) - i]],
  depr: [
    [/定額法/, ([c, z, y]) => (c - z) / y],
    [/定率法/, ([c, r, y]) => { let left = c, d = 0; range(1, y).forEach(() => { d = left * r; left -= d; }); return d; }],
  ],
  order: [[/発注点は/, ([, u, t, s]) => u * t + s], [/何日後/, ([, u, t, s, z]) => { let n = 0; for (let x = z; x > u * t + s; x -= u) n++; return n; }]],
  fin: [[/流動比率/, ([a, , c]) => a / c * 100], [/自己資本比率/, ([a, b, , , e]) => e / (a + b) * 100], [/ROE/, ([e, p]) => p / e * 100]],
};

const N = 400; // 種類ごとに作る問題の数

test('計算ドリル: 問題文から別の方法で解いた答えと、用意した答えが合う', () => {
  assert.equal(GENS.map((g) => g.id).filter((id) => !SOLVE[id]).join(), '', '解き直す方法のない種類');
  for (const g of GENS) {
    const seen = new Set();
    for (let i = 0; i < N; i++) {
      const x = make(g.id);
      const k = SOLVE[g.id].findIndex(([re]) => re.test(x.q));
      assert.ok(k >= 0, `${g.id}: 解き方のない問題: ${x.q}`);
      seen.add(k);
      const v = SOLVE[g.id][k][1](nums(x.q), x.q);
      const same = typeof v === 'string' ? v === x.ans : Math.abs(v - Number(x.ans)) < 1e-6;
      assert.ok(same, `${g.id}: ${x.q}\n  用意した答え ${x.ans} / 解き直した答え ${v}`);
      if (Number(x.ans) < 0) assert.ok(g.neg, `${g.id}: 答えが負になるのに、±ボタンが出ない: ${x.q}`);
    }
    assert.equal(seen.size, SOLVE[g.id].length, `${g.id}: 出てこない形がある`);
  }
});

test('計算ドリル: 解説の計算が合い、答えが書いてあり、細かい誤差の数字が出ない', () => {
  const group = (s) => s.replace('-', '−').replace(/^(−?)(\d+)/, (m, sign, d) => sign + d.replace(/\B(?=(\d{3})+$)/g, ','));
  for (const g of GENS) {
    for (let i = 0; i < N; i++) {
      const x = make(g.id);
      assert.ok(!/\d\.\d{5,}|NaN|undefined|Infinity|\de-/.test(`${x.q} ${x.ans} ${x.exp}`), `${g.id}: 数の乱れ: ${x.q} / ${x.ans} / ${x.exp}`);
      assert.deepEqual(check(x.exp).bad, [], `${g.id}: 解説の計算ちがい: ${x.exp}`);
      assert.ok(x.exp.includes(x.ans) || x.exp.includes(group(x.ans)), `${g.id}: 解説に答えがない: ${x.ans} / ${x.exp}`);
    }
  }
});

test('計算ドリル: 公式集のすべての公式から練習でき、すべての種類から公式と教材を開ける', () => {
  for (const f of FORMULAS) assert.ok(GENS.some((g) => g.id === f.drill), `公式「${f.name}」のドリルがない`);
  const units = new Map(AP.lessons.flatMap((l) => l.units.map((u) => [u.id, { u, partId: l.partId }])));
  for (const g of GENS) {
    const f = g.formula && FORMULAS.find((x) => x.name === g.formula);
    assert.ok(f || g.hint, `${g.id}: 公式(${g.formula})もヒントもない`);
    const x = units.get(g.unit);
    assert.ok(x && x.u.sections.some((s) => s.h === g.sec), `${g.id}: 教材の節「${g.sec}」がない`);
    assert.equal(x.partId, g.partId, `${g.id}: 教材と分野が違う`);
  }
  assert.equal(new Set(GENS.map((g) => g.id)).size, GENS.length);
});

test('公式集: 例に書いた計算が合う', () => {
  for (const f of FORMULAS) assert.deepEqual(check(`${f.ex}。`).bad, [], `${f.name}: ${f.ex}`);
});
