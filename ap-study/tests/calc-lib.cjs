// 文章に書かれた計算式を読み取り、「=」の左右が合うかを調べる(calc.test.cjs と drill.test.cjs が使う)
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

module.exports = { check, lex, parse, near };
