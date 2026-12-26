// 画面の電卓(js/tools.js)の計算のテスト。
// 実行: node --test ap-study/tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const Tools = new Function(`${fs.readFileSync(path.join(__dirname, '..', 'js', 'tools.js'), 'utf8')}; return Tools;`)();
const run = (keys) => { const s = keys.split(' ').reduce(Tools.press, Tools.zero()); return [Tools.show(s.cur), s.expr]; };

test('電卓: 打った順に計算する。小数の誤差は見せない', () => {
  [['1 2 + 3 =', '15'], ['2 + 3 * 4 =', '20'], ['3 * 4 + 2 =', '14'], ['0 . 1 + 0 . 2 =', '0.3'], ['0 . 9 * 0 . 9 =', '0.81'],
    ['1 / 3 =', '0.333333333333'], ['9 9 9 9 * 9 9 9 9 =', '99,980,001'], ['5 - 8 =', '−3']]
    .forEach(([keys, want]) => assert.equal(run(keys)[0], want, keys));
  assert.equal(run('5 * 4 =')[1], '5 × 4 =');
});

test('電卓: 打ち直し・符号・続けての計算', () => {
  [['5 + - 2 =', '3'], ['5 sign', '−5'], ['5 * 2 sign =', '−10'], ['1 2 3 back back', '1'], ['8 back', '0'], ['7 = 8', '8'],
    ['2 * 3 = + 4 =', '10'], ['9 * 9 = 1', '1'], ['1 . . 5', '1.5'], ['. 5 * 2 =', '1'], ['0 0 5', '5'], ['1 2 + 3 C', '0'],
    ['1 2 3 4 5 6 7 8 9 0 1 2 3', '123,456,789,012']]
    .forEach(([keys, want]) => assert.equal(run(keys)[0], want, keys));
});

test('電卓: 0では割れない。そのあとは、新しい計算として打てる', () => {
  assert.equal(run('1 / 0 =')[0], '0では割れません');
  assert.equal(run('1 / 0 = 5')[0], '5');
  assert.equal(run('1 / 0 + 5')[0], '5');
});
