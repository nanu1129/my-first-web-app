// 解説・本文・選択肢の説明に書いた計算式を実際に計算し、「=」の左右が合うことを確かめる。
// 「9 + 6 = 16」のような計算ちがいは、解説と正解の番号がそろって間違っていると、ほかのテストでは見つからない。
// 実行: node --test ap-study/tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { check, lex, parse, near } = require('./calc-lib.cjs');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
for (const [, f] of html.matchAll(/src="(data\/[^"?]+)/g)) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const AP = vm.runInContext('AP', ctx);

test('検算のしくみ: 計算ちがいを見つけ、単位の換算や2進数は間違いとしない', () => {
  const bad = (s) => check(s).bad.length;
  assert.equal(bad('10×0.9 + 60×0.1 = 9 + 6 = 16ナノ秒です。'), 1);
  assert.equal(bad('(2 + 3) × 4 = 24 です。'), 1);
  assert.equal(bad('1 ÷ 0.4 = 2.6倍'), 1);
  for (const s of ['10×0.9 + 60×0.1 = 9 + 6 = 15ナノ秒です。', '480 ÷ 600 = 0.8(1未満)', '2⁵ − 2 = 30', '30 ÷ 200 = 15%', '600 ÷ 0.4 = 1,500万円',
    '2億円 × 0.6 = 1億2,000万円', '1,200 × 3ミリ秒 = 3.6秒', '1/5 ÷ 1/4 = 0.8', '1 + 1 = 10(2進数)', 'log₂64 = 6', 'f(4) = 3 + 2 = 5', '14 ÷ 3 ≒ 4.7']) assert.equal(bad(s), 0, s);
});

test('解説・本文・選択肢の説明の計算式は、「=」の左右が合う', () => {
  const items = [];
  const add = (id, ...texts) => texts.filter(Boolean).forEach((t) => items.push([id, t]));
  AP.questions.forEach((q, i) => add(`${q.partId}-${i}`, q.q, q.exp));
  AP.cases.forEach((c) => { add(c.id, ...c.text); c.questions.forEach((q, i) => add(`${c.id}-${i}`, q.q, q.exp, q.model)); });
  for (const u of AP.lessons.flatMap((l) => l.units)) {
    u.checks.forEach((q, i) => add(`chk-${u.id}-${i}`, q.q, q.exp));
    for (const s of u.sections) {
      add(`${u.id}/${s.h}`, s.body, ...(s.points || []), ...(s.example ? [s.example.q, ...(s.example.steps || []), s.example.a] : []));
      for (const t of s.tables || (s.table ? [s.table] : [])) add(`${u.id}/${s.h}`, ...t.rows.flat());
    }
  }
  Object.entries(AP.choiceNotes).forEach(([id, notes]) => add(`${id}の選択肢の説明`, ...notes));
  Object.entries(AP.hands).forEach(([id, h]) => add(`${id}のハンズオンの説明`, h.t));
  AP.terms.forEach((t) => add(t.term, t.def));
  let n = 0;
  const wrong = [];
  for (const [id, text] of items) {
    const r = check(text);
    n += r.n;
    r.bad.forEach((b) => wrong.push(`${id}: ${b}\n    ${String(text).slice(0, 160)}`));
  }
  assert.equal(wrong.length, 0, `計算が合わない\n  ${wrong.join('\n  ')}`);
  assert.ok(n >= 300, `調べた式が少なすぎる(読み取れていない): ${n}個`);
});

test('数値の選択肢の説明: かっこの中の式を計算すると、その選択肢の値か、説明に書いた値になる', () => {
  const quiz = fs.readFileSync(path.join(ROOT, 'js', 'quiz.js'), 'utf8');
  const re = vm.runInNewContext(quiz.match(/function isNumericChoices[\s\S]*?(\/\^[\s\S]*?\$\/)\.test/)[1]);
  const all = [
    ...AP.lessons.flatMap((l) => l.units.flatMap((u) => u.checks.map((q, i) => [`chk-${u.id}-${i}`, q]))),
    ...AP.questions.map((q, i) => [`${q.partId}-${i}`, q]),
  ].filter(([, q]) => q.choices.every((c) => re.test(String(c).trim())));
  const values = (s) => lex(s).filter((t) => t.t === 'n').flatMap((t) => t.v.map((v) => ({ v, dec: t.dec || 0 })));
  let n = 0;
  for (const [id, q] of all) {
    q.choices.forEach((c, i) => {
      const note = (AP.choiceNotes[id] || [])[i] || '';
      const m = note.match(/^(.*?)(\((?:[^()]|\([^()]*\))*\d(?:[^()]|\([^()]*\))*\))(.*)$/);
      const f = m && parse(lex(m[2]), 0);
      if (!f || !f.ops || f.p !== lex(m[2]).length) return; // 式のかっこではない
      n++;
      const ok = [...values(c), ...values(m[1]), ...values(m[3])].some(({ v, dec }) => f.v.some((x) => [1, 100].some((r) => near(Math.abs(x) * r, v, 0.51 * 10 ** -dec * (dec ? 1 : 0.02) + Math.abs(v) * 0.0006))));
      assert.ok(ok, `${id}: 「${c}」の説明の式を計算すると ${+f.v[0].toPrecision(6)} になる(${note})`);
    });
  }
  assert.ok(n >= 140, `調べた式が少なすぎる(読み取れていない): ${n}個`);
});
