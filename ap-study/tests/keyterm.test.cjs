// 教材の本文の「大事な言葉」の印(js/keyterm.js)と、式の折り返し(js/wrap.js)。
// 本文から自動で決めるので、教材を書き足したときに、おかしな所に付いたり、印だらけになったりしないかを全文で確かめる。
// 実行: node --test ap-study/tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ctx = { console };
ctx.window = ctx;
vm.createContext(ctx);
const run = (f) => vm.runInContext(read(f), ctx, { filename: f });
for (const [, f] of read('index.html').matchAll(/src="(data\/[^"?]+)/g)) run(f);
run('js/keyterm.js');
run('js/wrap.js');
const AP = vm.runInContext('AP', ctx);
const { marker } = vm.runInContext('KeyTerm', ctx);
const { keep } = vm.runInContext('Wrap', ctx);

const units = AP.lessons.flatMap((l) => l.units);
const plain = (html) => html.replace(/<\/?(?:b|span)\b[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const marks = (html) => [...html.matchAll(/<b class="kt">(.*?)<\/b>/g)].map((m) => plain(m[1]));
// 教材の段落(箇条書きと手順は、見出しがもともと太字なので、印を付けない)
const paras = units.flatMap((u) => {
  const mark = marker(u);
  return u.sections.flatMap((s) => s.body.split('\n').filter((l) => l && !/^[・①-⑳]/.test(l)).map((line) => ({ unit: u.id, line, html: mark(line) })));
});
const markOf = (body, terms = []) => {
  const keep = AP.terms;
  AP.terms = terms.map((term) => ({ term })).concat(keep);
  const mark = marker({ sections: [{ body }] });
  AP.terms = keep;
  return body.split('\n').map((l) => marks(mark(l)));
};

test('大事な言葉の印: 本文の文字は1字も変わらない', () => {
  assert.ok(paras.length > 700, `段落が少なすぎる: ${paras.length}`);
  paras.forEach((p) => assert.equal(plain(p.html), p.line, `${p.unit}: 印を付けると文字が変わる`));
});

test('大事な言葉の印: 付けすぎない(1段落に3つまで、全体では段落の半分まで)', () => {
  const n = paras.map((p) => marks(p.html).length);
  paras.forEach((p, i) => assert.ok(n[i] <= 3, `${p.unit}: 1つの段落に${n[i]}か所(${marks(p.html).join('、')})`));
  const withMark = n.filter(Boolean).length;
  assert.ok(withMark >= paras.length * 0.25 && withMark <= paras.length * 0.5, `印のある段落が ${withMark}/${paras.length}`);
  // 同じユニットの中で、同じ言葉には1回だけ
  units.forEach((u) => {
    const all = paras.filter((p) => p.unit === u.id).flatMap((p) => marks(p.html));
    assert.equal(new Set(all).size, all.length, `${u.id}: 同じ言葉に2回付いている(${all.filter((x, i) => all.indexOf(x) !== i).join('、')})`);
  });
});

test('大事な言葉の印: 言葉のかたまりに付く', () => {
  paras.forEach((p) => marks(p.html).forEach((m) => {
    assert.ok([...m].length >= 2 && [...m].length <= 40, `${p.unit}: 長さがおかしい「${m}」`);
    assert.ok(!/[、。「」]/.test(m), `${p.unit}: 文の区切りをまたいでいる「${m}」`);
    assert.equal((m.match(/\(/g) || []).length, (m.match(/\)/g) || []).length, `${p.unit}: かっこの途中で切れている「${m}」`);
    assert.ok(!/^[はをがのにで]|[はをがに]$/.test(m), `${p.unit}: 助詞が入っている「${m}」`);
  }));
});

test('大事な言葉の印: 説明している言葉に付き、よくある言葉や、語の一部には付かない', () => {
  assert.deepEqual(markOf('命令1つに何クロックかかるかを CPI といいます。'), [['CPI']]);
  assert.deepEqual(markOf('頭文字をとって CIA と呼びます。'), [['CIA']]);
  // あとで説明する言葉は、先に出てきたところではなく、説明しているところに付ける
  assert.deepEqual(markOf('ここでは輪番の話をします。\n順番に回すことを輪番と呼びます。', ['輪番']), [[], ['輪番']]);
  // 箇条書きの見出し(太字)になっている言葉には、重ねて付けない
  assert.deepEqual(markOf('輪番には2種類あります。\n・輪番: 順番に回す', ['輪番'])[0], []);
  assert.deepEqual(markOf('システムのテストをします。', ['テスト', 'システム']), [[]]);
  assert.deepEqual(markOf('非正規化をします。', ['正規化']), [[]]);
  assert.deepEqual(markOf('証明書は、認証局(CA)が発行します。', ['認証局', 'CA']), [['認証局(CA)']]);
});

test('式の折り返し: かっこの中の短い式だけをひとまとまりにし、文字は変えない', () => {
  const box = (s) => [...keep(s).matchAll(/<span class="calc">(.*?)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(box('1 − (1 − A)(1 − B)。「全部止まる確率」'), ['(1 − A)', '(1 − B)。']);
  assert.deepEqual(box('MTBF ÷ (MTBF + MTTR) です'), ['(MTBF + MTTR)']);
  assert.deepEqual(box('値((0.9 + 0.8) ÷ 2)'), ['((0.9 + 0.8) ÷ 2)']);
  assert.deepEqual(box('主記憶(メモリ)と補助記憶(HDD・SSD)'), []);
  assert.deepEqual(box('長い式(固定費 + 変動費率 × 売上高 + 広告費 − 値引き額 + 予備費)'), []);
  const all = units.flatMap((u) => u.sections.flatMap((s) => [...s.body.split('\n'), ...(s.points || [])]));
  all.forEach((t) => assert.equal(keep(t).replace(/<span class="(?:calc|nb)">|<\/span>/g, ''), t));
  assert.ok(all.filter((t) => box(t).length).length > 40);
});

test('数字の折り返し: 「約95%」「第3正規形」「問9」「3か月」を、数字との間で切らない', () => {
  const nb = (s) => [...keep(s).matchAll(/<span class="nb">(.*?)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(nb('±2σ に約95%、第3正規形、問9の設問、1か月ごと、10か所'), ['約95%', '第3', '問9', '1か月', '10か所']);
  assert.deepEqual(nb('ちょうど2.5倍で、3回目から'), []);
  // かっこの中の説明にあるときも、式とは別に扱う
  assert.equal(keep('(約2.54cm)'), '(<span class="nb">約2.54</span>cm)');
});
