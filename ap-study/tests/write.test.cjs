// 記述式の答え方: 設問から聞かれていることを見分ける・答案の形のチェックを確かめる。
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
run('js/write.js');
const AP = vm.runInContext('AP', ctx);
const { kindOf, hint, check } = vm.runInContext('Write', ctx);
const writes = AP.cases.flatMap((c) => c.questions.map((q, i) => ({ q, at: `${c.id} 設問${i + 1}` })).filter((x) => x.q.type === 'write'));
const ask = (q, limit = 30) => ({ q, limit });
const ng = (q, text) => [...check(q, text)].filter((x) => !x.ok).map((x) => x.text);

test('記述式: 設問の、いちばん後ろの言葉から、聞かれていることを見分ける', () => {
  assert.equal(kindOf(ask('予備の機器を置く理由を30字以内で述べよ。')).ask, '理由');
  assert.equal(kindOf(ask('伝達の漏れの問題を防ぐために、定めるべきことを35字以内で述べよ。')).ask, 'すること');
  assert.equal(kindOf(ask('この条件も加える理由を、30字以内で述べよ。')).ask, '理由');
  assert.equal(kindOf(ask('妥当かどうかを、理由とともに50字以内で述べよ。')).ask, '判断と、その理由');
  assert.equal(kindOf(ask('設定が必要な機能の名称を答えよ。', 15)).ask, '名前');
  assert.equal(kindOf(ask('いまの状況を35字以内で説明せよ。')).ask, '');
});

test('記述式: 46問の解答例は、どれも自分の設問のチェックを通る', () => {
  assert.ok(writes.length >= 46);
  for (const { q, at } of writes) assert.deepEqual(ng(q, q.model), [], `${at}: ${q.model}`);
});

test('記述式: 聞かれていることが分からない設問は、2問まで', () => {
  const other = writes.filter(({ q }) => !kindOf(q).ask).map((x) => x.at);
  assert.ok(other.length <= 2, other.join(' '));
  for (const { q } of writes) assert.match(hint(q), /書き方/);
});

test('記述式: 形の合わない答案に、どこを直すかを示す', () => {
  const why = ask('サーバを2台にする理由を30字以内で述べよ。');
  assert.deepEqual(ng(why, '1台が故障しても、サービスを続けられるようにするため'), []);
  assert.deepEqual(ng(why, '1台が故障しても、サービスを続けられるようにするため。'), []); // 最後の「。」は、あってもよい
  assert.match(ng(why, '1台が故障しても、サービスを続けられるようにする')[0], /「〜から」か「〜ため」で終える/);
  assert.match(ng(why, '1台が故障しても、サービスを続けられるからです')[0], /です・ます/);
  assert.match(ng(why, '故障に備えるため')[0], /短め/);
  assert.match(ng(why, '1台が故障しても、もう1台のサーバに切り替えてサービスを続けられるようにするため')[0], /30字を超えて/);
  assert.match(ng(ask('再発を防ぐための対策を30字以内で述べよ。'), '確認の手順がなく、担当者の思い込みに頼っていたため')[0], /することで終える/);
  assert.match(ng(ask('妥当かどうかを、理由とともに30字以内で述べよ。'), '費用をかけて新しい設備を入れることは、妥当である')[0], /両方を書く/);
  assert.deepEqual([...check(why, '  ')], []); // 頭の中で答えを作っただけなら、何も出さない
});
