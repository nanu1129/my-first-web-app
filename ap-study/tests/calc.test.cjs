// 解説・本文・選択肢の説明に書いた計算式を実際に計算し、「=」の左右が合うことを確かめる。
// 「9 + 6 = 16」のような計算ちがいは、解説と正解の番号がそろって間違っていると、ほかのテストでは見つからない。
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
for (const [, f] of html.matchAll(/src="(data\/[^"?]+)/g)) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
const AP = vm.runInContext('AP', ctx);

// ---------- 文章から計算式を読み取る ----------
const SUP = { '⁰': 0, '¹': 1, '²': 2, '³': 3, '⁴': 4, '⁵': 5, '⁶': 6, '⁷': 7, '⁸': 8, '⁹': 9, '⁻': '-' };
const OPS = { '+': '+', '-': '-', '−': '-', '×': '*', '*': '*', '÷': '/', '/': '/' };
// 「600万円」は 600 とも 6,000,000 とも、「60%」は 60 とも 0.6 とも書くので、どちらでも合えばよいことにする
const SCALE = { '億': 1e8, '百万円': 1e6, '万': 1e4, '千円': 1e3, '%': 0.01 };
const UNIT = /^ ?(億(?:円|件|回|命令)?|百万円|万(?:円|件|回|個|人)?|千円|%|(?:ナノ|マイクロ|ミリ)?秒|時間|分|日|か月|年|(?:[kMGT]?(?:ビット|バイト)|クロック|命令|円)(?:\/(?:秒|命令|個|時間))?|人[月日時]?|[個台件行列回倍本点枚組]|通り|種類|ページ|ポイント|ステップ|スプリント|MIPS|[kMG]?Hz|mV|V|cm|mm|m)(?![A-Za-z])/;

function lex(text) {
  const s = String(text);
  const out = [];
  let i = 0;
  while (i < s.length) {
    const rest = s.slice(i);
    let m;
    if ((m = rest.match(/^\s+/))) { i += m[0].length; continue; }
    if ((m = rest.match(/^\d+(?:\.\d+){2,}(?:\/\d+)?/))) { i += m[0].length; out.push({ t: 'x' }); continue; } // IPアドレスなど
    if ((m = rest.match(/^(\d+)億(\d{1,3}(?:,\d{3})*)万円?/))) {                                              // 1億2,000万円
      const v = m[1] * 1e8 + m[2].replace(/,/g, '') * 1e4;
      i += m[0].length; out.push({ t: 'n', v: [v, v / 1e4, v / 1e8], unit: true }); continue;
    }
    if ((m = rest.match(/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/))) {
      const raw = m[0].replace(/,/g, '');
      const before = s[i - 1] || '';
      i += m[0].length;
      if (/[A-Za-z_₀-₉]/.test(before) || /[₀-₉]/.test(s[i] || '')) { out.push({ t: 'x' }); continue; }     // log₂64 や 101₂
      const frac = s.slice(i).match(/^\/(\d+)(?![\d.])/);                                                   // 1/4 は1つの数として読む
      if (frac) { i += frac[0].length; out.push({ t: 'n', v: [raw / frac[1]], frac: true }); continue; }
      if (/^\(2進/.test(s.slice(i))) { out.push({ t: 'n', v: [parseInt(raw, 2)] }); continue; }
      const v = [Number(raw)];
      const unit = s.slice(i).match(UNIT);
      if (unit) {
        i += unit[0].length;
        const k = Object.keys(SCALE).find((x) => unit[1].startsWith(x));
        if (k) v.push(raw * SCALE[k]);
      }
      if (/^[01]{4,}$/.test(raw)) { const b = parseInt(raw, 2); v.push(b, b - 2 ** raw.length); }            // 2進数と、2の補数
      out.push({ t: 'n', v, unit: !!unit, dec: (raw.split('.')[1] || '').length });
      continue;
    }
    if ((m = rest.match(/^[⁰¹²³⁴-⁹⁻]+/))) { i += m[0].length; out.push({ t: '^', v: Number([...m[0]].map((c) => SUP[c]).join('')) }); continue; }
    const c = s[i];
    i++;
    if (OPS[c]) out.push({ t: 'op', v: OPS[c] });
    else if (c === '√') out.push({ t: 'sqrt' });
    else if (c === '(') out.push({ t: /[A-Za-z一-龠]/.test(s[i - 2] || '') ? 'x' : '(' }); // f(4) や 用語(説明) は式ではない
    else if (c === ')') out.push({ t: ')' });
    else if (c === '=' || c === '≒') out.push({ t: '=', about: c === '≒' });
    else out.push({ t: 'x' });
  }
  return out;
}

// k[p] から式を読む。読めたところまでの値(候補)と、演算子の数、単位の有無を返す
function parse(k, p) {
  let ops = 0;
  let unit = false;
  const each = (a, b, f) => [...new Set(a.flatMap((x) => b.map((y) => f(x, y))))].filter(Number.isFinite).slice(0, 24);
  function atom() {
    let sign = 1;
    while (k[p] && k[p].t === 'op' && k[p].v === '-') { sign = -sign; p++; }
    const t = k[p];
    let v;
    if (!t) return null;
    if (t.t === 'n') { v = t.v; unit = unit || !!t.unit; if (t.frac) ops++; p++; }
    else if (t.t === '(') { p++; v = binary('+-', product); if (!v || !k[p] || k[p].t !== ')') return null; p++; }
    else if (t.t === 'sqrt') { p++; const a = atom(); if (!a) return null; v = a.map(Math.sqrt); ops++; }
    else return null;
    while (k[p] && k[p].t === '^') { const e = k[p].v; v = v.map((x) => x ** e); ops++; p++; }
    return v.map((x) => sign * x);
  }
  function binary(signs, next) {
    let a = next();
    while (a && k[p] && k[p].t === 'op' && signs.includes(k[p].v)) {
      const o = k[p].v;
      const back = p;
      p++;
      const b = next();
      if (!b) { p = back; break; }
      ops++;
      a = each(a, b, { '+': (x, y) => x + y, '-': (x, y) => x - y, '*': (x, y) => x * y, '/': (x, y) => x / y }[o]);
    }
    return a;
  }
  function product() { return binary('*/', atom); }
  const v = binary('+-', product);
  return v && { v, p, ops, unit };
}

const RATIO = [10, 100, 1e3, 1e4, 1e5, 1e6, 1e8, 1e9, 60, 3600, 6e4, 8, 24, 1440]; // 単位の換算(ミリ秒 → 秒 など)
const near = (x, y, tol) => Math.abs(x - y) <= tol;
// 文章の中の「式 = 値」「式 = 式」を順に比べ、合わないものを返す
function check(text) {
  const k = lex(text);
  const bad = [];
  let n = 0;
  k.forEach((eq, i) => {
    if (eq.t !== '=') return;
    const R = parse(k, i + 1);
    if (!R) return;
    let L = null;
    for (let a = Math.max(0, i - 60); a < i && !L; a++) { // 「=」の直前でちょうど読み終わる、いちばん長い式
      if (a && ['op', '^', 'n'].includes(k[a - 1].t)) continue;
      const q = parse(k, a);
      if (q && q.p === i) L = q;
    }
    if (!L || !(L.ops + R.ops)) return;
    n++;
    const last = k[i + 1];
    const tol = (y) => Math.max(Math.abs(y) * (eq.about ? 0.03 : 0.0006), R.ops ? 1e-9 : (eq.about || last.dec ? 0.51 : 0.01) * 10 ** -(last.dec || 0));
    const same = (r) => L.v.some((x) => R.v.some((y) => near(x * r, y, tol(y)) || near(x / r, y, tol(y))));
    if (!same(1) && !((L.unit || R.unit) && RATIO.some(same))) bad.push(`${+L.v[0].toPrecision(6)} と ${+R.v[0].toPrecision(6)}`);
  });
  return { bad, n };
}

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
      add(`${u.id}/${s.h}`, s.body, ...(s.points || []), ...(s.example ? [s.example.q, s.example.a] : []));
      for (const t of s.tables || (s.table ? [s.table] : [])) add(`${u.id}/${s.h}`, ...t.rows.flat());
    }
  }
  Object.entries(AP.choiceNotes).forEach(([id, notes]) => add(`${id}の選択肢の説明`, ...notes));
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
