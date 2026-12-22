// 要点(POINT)の「隠して思い出す」: 824個すべてで、隠すところが正しく決まるかを確かめる。
// 実行: node --test ap-study/tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
for (const [, f] of html.matchAll(/src="(data\/[^"?]+)/g)) run(f);
run('js/notes.js');
const AP = vm.runInContext('AP', ctx);
const { cut, pointId } = vm.runInContext('Notes', ctx);
const units = AP.lessons.flatMap((l) => l.units);
const sections = units.flatMap((u) => u.sections.map((s) => ({ unit: u.id, h: s.h, points: s.points || [] })));
const show = (t) => cut(t).map((x) => (x.hide ? `〔${x.t}〕` : x.t)).join('');

test('要点: どれにも、見せるところと隠すところがあり、つなげると元の文に戻る', () => {
  let n = 0;
  for (const s of sections) {
    for (const t of s.points) {
      n++;
      const parts = cut(t);
      const seen = parts.filter((x) => !x.hide).map((x) => x.t).join('');
      assert.equal(parts.map((x) => x.t).join(''), t);
      assert.ok(parts.some((x) => x.hide), `${s.unit}: 「${t}」に、隠すところがない`);
      assert.ok(seen.replace(/[\s::=≠→↔/()()「」]/g, '').length >= 1, `${s.unit}: 「${show(t)}」に、手がかりがない`);
      // 区切りの記号(→ や「: 」)が、隠すほうに残っていない
      parts.filter((x) => x.hide).forEach((x) => assert.ok(x.t.trim() && !/^(→|\/|: |= )|(→|\/|: | =)$/.test(x.t), `${s.unit}: 「${show(t)}」の分け方がおかしい`));
    }
  }
  assert.ok(n > 800);
});

test('要点: 同じ節の中に、見えるところが同じ(どれのことか分からない)要点がない', () => {
  for (const s of sections) {
    const seen = new Map();
    for (const t of s.points) {
      const q = cut(t).filter((x) => !x.hide).map((x) => x.t).join('…');
      assert.ok(!seen.has(q), `${s.unit}「${s.h}」: 「${show(t)}」と「${show(seen.get(q) || '')}」が区別できない`);
      seen.set(q, t);
    }
  }
});

test('要点: 手で決めた隠すところは、いまの教材の文と合っている', () => {
  const texts = new Set(sections.flatMap((s) => s.points));
  const plain = AP.pointHides.map((m) => m.replace(/[〔〕]/g, ''));
  assert.equal(new Set(plain).size, plain.length, '同じ要点が2回ある');
  AP.pointHides.forEach((m, i) => {
    assert.ok(texts.has(plain[i]), `教材にない要点: ${plain[i]}`);
    assert.match(m, /^([^〔〕]*〔[^〔〕]+〕)+[^〔〕]*$/, `〔 〕の付け方がおかしい: ${m}`);
  });
});

test('要点: 見直しの印に使う記号が、ユニットの中で重ならない', () => {
  for (const u of units) {
    const ids = u.sections.flatMap((s) => s.points || []).map(pointId);
    assert.equal(new Set(ids).size, ids.length, `${u.id}: 記号が重なっている`);
  }
});
