// 問題ごとの「本番での出やすさ」と「論点を教えている教材の節」を計算して、data/weights.js に書く。
// 問題や教材の節を足したり直したりしたら、 node ap-study/tests/weights.cjs を実行する(ずれていると learn のテストで見つかる)
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'data', 'weights.js');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function build() {
  const ctx = vm.createContext({ console });
  ctx.window = ctx;
  for (const [, f] of read('index.html').matchAll(/src="(data\/[^"?]+)/g)) if (f !== 'data/weights.js') vm.runInContext(read(f), ctx, { filename: f });
  const { AP, Relate } = vm.runInContext(`${read('js/relate.js')}\n({ AP, Relate });`, ctx);
  const asked = (sec) => (sec.seen ? sec.seen.split(' ').length : 0); // その節の論点が、直近8回に出た数
  // どの問題も、いちばん近い教材の節に結び付ける
  const groups = AP.lessons.flatMap((l) => l.units.map((u) => [u.id, u.checks.map((c) => Object.assign({}, c, { partId: l.partId, unitId: u.id }))]));
  groups.unshift(['bank', AP.questions]);
  const found = groups.map(([, qs]) => qs.map((q) => { const r = Relate.find(Object.assign({ qid: '' }, q)); return r && r.sec ? r.sec : null; }));
  const count = new Map(); // 節 → 結び付いた問題の数
  const no = new Map(AP.lessons.flatMap((l) => l.units.flatMap((u) => u.sections)).map((s, i) => [s, i])); // 節 → 教材の並び順の番号
  found.flat().forEach((s) => { if (s) count.set(s, (count.get(s) || 0) + 1); });
  const lines = groups.map(([id], g) => {
    const w = found[g].map((s) => (s ? Math.min(9, asked(s)) : 0)).join('');
    const v = found[g].map((s) => (s ? Math.min(35, Math.round((10 * asked(s)) / count.get(s))) : 0).toString(36)).join('');
    const n = found[g].map((s) => (s ? no.get(s).toString(36).padStart(2, '0') : '--')).join('');
    return `  '${id}': ['${w}', '${v}', '${n}'],`;
  });
  return `// 問題ごとの「本番での出やすさ」と「論点を教えている教材の節」。tests/weights.cjs が作る(手で直さない)。js/order.js の askedOf・valueOf・sectionOfQ で使う。
// ユニットごと(bank は本番レベルの問題)に、問題の順に並べたもの。
//   1つめ: その問題の論点(教材の節)が、直近8回の試験に出た数(9は9回以上)
//   2つめ: それを、同じ節の問題の数で割った値の10倍(36進数)。同じ論点の問題が多いほど、1問あたりは小さくなる
//   3つめ: その問題の論点を教えている節。教材全体での節の番号(36進数2けた。0から数える)。対応する節がなければ --
AP.qWeight = {
${lines.join('\n')}
};
`;
}

module.exports = { build, OUT };
if (require.main === module) { fs.writeFileSync(OUT, build()); console.log(`${path.relative(process.cwd(), OUT)} を書きました`); }
