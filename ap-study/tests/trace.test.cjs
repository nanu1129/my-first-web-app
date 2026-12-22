// アルゴリズムトレースの題材(js/traceset.js)のテスト。
// 画面に見せている擬似言語のコードを、ここにある小さな実行器でそのまま実行し、記録(行と変数の値)と合うことを確かめる。
// 実行: node --test ap-study/tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext(`${fs.readFileSync(path.join(ROOT, 'js', 'traceset.js'), 'utf8')}\nthis.TraceSet = TraceSet;`, ctx);
const { TraceSet } = ctx;
const plain = (x) => JSON.parse(JSON.stringify(x));

// ---------- 擬似言語の実行器 ----------
function tokenize(s) {
  const out = [];
  const re = /\s*(?:(\d+)|"([^"]*)"|(mod|and|or)(?![A-Za-z])|([A-Za-z]+)|(の商)|([←+−×÷≠≤≥<>=()[\],{}]))/y;
  let i = 0;
  while (i < s.length) {
    re.lastIndex = i;
    const m = re.exec(s);
    if (!m) throw new Error(`読めない式: 「${s}」の ${i} 文字目`);
    i = re.lastIndex;
    if (m[1] !== undefined) out.push({ t: 'num', v: Number(m[1]) });
    else if (m[2] !== undefined) out.push({ t: 'str', v: m[2] });
    else out.push({ t: m[4] ? 'id' : 'op', v: m[3] || m[4] || m[5] || m[6] });
  }
  return out;
}

class Machine {
  constructor(ex) {
    this.ex = ex;
    this.lines = ex.code;
    this.events = [];       // { line, kind, view }
    this.frames = [{ vars: {} }];
    this.returned = {};     // 'fact(3)' → 6
    this.out = [];
    this.funcs = {};
    this.budget = 5000;
  }
  get env() { return this.frames[this.frames.length - 1].vars; }
  lookup(name) {
    for (let i = this.frames.length - 1; i >= 0; i--) if (name in this.frames[i].vars) return this.frames[i].vars[name];
    return undefined;
  }
  emit(line, kind) {
    if ((this.budget -= 1) < 0) throw new Error('止まらない');
    const frames = this.frames.slice(1);
    const vars = {};
    this.frames.forEach((f) => Object.assign(vars, f.vars));
    this.events.push({ line, kind, vars: plain(vars), waiting: frames.slice(0, -1).map((f) => f.vars), active: frames.map((f) => f.label), returned: { ...this.returned }, out: this.out.slice() });
  }
  // ---- 式 ----
  evaluate(src, line) {
    const toks = tokenize(src);
    let p = 0;
    const peek = (v) => toks[p] && toks[p].t === 'op' && toks[p].v === v;
    const take = (v) => { if (!peek(v)) throw new Error(`「${v}」がない: ${src}`); p += 1; };
    const primary = () => {
      const k = toks[p];
      p += 1;
      if (k.t === 'num' || k.t === 'str') return k.v;
      if (k.v === '−') return -primary();
      if (k.v === '(') { const v = or(); take(')'); return v; }
      if (k.v === '{') { const list = [null]; while (!peek('}')) { list.push(sum()); if (peek(',')) p += 1; } take('}'); return list; }
      if (k.t !== 'id') throw new Error(`式の途中の「${k.v}」: ${src}`);
      if (peek('[')) { p += 1; const i = sum(); take(']'); const a = this.lookup(k.v); return a[i]; }
      if (peek('(')) {
        p += 1;
        const args = [];
        while (!peek(')')) { args.push(or()); if (peek(',')) p += 1; }
        take(')');
        if (k.v === 'dequeue') return this.lookup('Q').shift();
        return this.call(k.v, args, line);
      }
      const v = this.lookup(k.v);
      if (v === undefined) throw new Error(`値のない変数 ${k.v}: ${src}`);
      return v;
    };
    const product = () => {
      let v = primary();
      while (peek('×') || peek('÷') || peek('mod')) {
        const op = toks[p].v;
        p += 1;
        const r = primary();
        if (op === '÷') { take('の商'); v = Math.floor(v / r); } else v = op === '×' ? v * r : v % r;
      }
      return v;
    };
    const sum = () => {
      let v = product();
      while (peek('+') || peek('−')) { const op = toks[p].v; p += 1; const r = product(); v = op === '+' ? v + r : v - r; }
      return v;
    };
    const compare = () => {
      const l = sum();
      const op = toks[p] && toks[p].t === 'op' ? toks[p].v : '';
      if (!/^[=≠<>≤≥]$/.test(op)) return l;
      p += 1;
      const r = sum();
      return { '=': l === r, '≠': l !== r, '<': l < r, '>': l > r, '≤': l <= r, '≥': l >= r }[op];
    };
    // and の右側は、左側が正しいときだけ調べる(正しくなければ、式を読み飛ばすだけ)
    const and = () => {
      let v = compare();
      while (peek('and')) {
        p += 1;
        if (v) v = compare();
        else { let depth = 0; while (toks[p] && !(depth === 0 && (peek(')') || peek('or')))) { if (/^[([]$/.test(toks[p].v)) depth += 1; if (/^[)\]]$/.test(toks[p].v)) depth -= 1; p += 1; } }
      }
      return v;
    };
    const or = () => { let v = and(); while (peek('or')) { p += 1; const r = and(); v = v || r; } return v; };
    const v = or();
    if (p !== toks.length) throw new Error(`式の後ろが余った: ${src}`);
    return v;
  }
  call(name, args, line) {
    const f = this.funcs[name];
    if (!f) throw new Error(`知らない関数 ${name}`);
    if (this.frames.length > 1) this.emit(line, 'call'); // 呼び出す側が「待ち」になった瞬間
    const label = `${name}(${args.join(', ')})`;
    this.frames.push({ vars: { [f.param]: args[0] }, label });
    const r = this.block(f.from, f.to);
    if (r) { this.returned[label] = r.value; this.emit(r.line, 'return'); }
    this.frames.pop();
    return r ? r.value : undefined;
  }
  // ---- 文 ----
  indent(i) { return this.lines[i].match(/^ */)[0].length; }
  // 行 from から to の手前までを実行する。return したら { value, line } を返す
  block(from, to) {
    for (let i = from; i < to;) {
      const src = this.lines[i].trim(), no = i + 1;
      const end = (word) => { let k = i + 1; while (!(this.indent(k) === this.indent(i) && this.lines[k].trim() === word)) { k += 1; if (k >= to) throw new Error(`${no}行目に対応する ${word} がない`); } return k; };
      let m;
      if ((m = src.match(/^for \((\w+) を (.+) から (.+) まで 1 ずつ増やす\)$/))) {
        const last = end('endfor'), b = this.evaluate(m[3], no);
        for (let x = this.evaluate(m[2], no); x <= b; x++) { this.env[m[1]] = x; this.emit(no, 'for'); const r = this.block(i + 1, last); if (r) return r; }
        this.emit(last + 1, 'end');
        i = last + 1;
      } else if ((m = src.match(/^for \((\w+) に、v の隣の頂点を小さい順に入れる\)$/))) {
        const last = end('endfor');
        for (const x of this.ex.graph[this.lookup('v')].slice().sort((a, b) => a - b)) { this.env[m[1]] = x; this.emit(no, 'for'); this.block(i + 1, last); }
        this.emit(last + 1, 'end');
        i = last + 1;
      } else if ((m = src.match(/^while \((.+)\)$/))) {
        const last = end('endwhile');
        const cond = () => (m[1] === 'Q が空でない' ? this.lookup('Q').length > 0 : this.evaluate(m[1], no));
        for (;;) { const go = cond(); this.emit(no, 'cond'); if (!go) break; const r = this.block(i + 1, last); if (r) return r; }
        this.emit(last + 1, 'end');
        i = last + 1;
      } else if ((m = src.match(/^if \((.+)\)$/))) {
        const last = end('endif');
        const parts = [i];
        for (let k = i + 1; k < last; k++) if (this.indent(k) === this.indent(i)) { if (!/^else/.test(this.lines[k].trim())) throw new Error(`${k + 1}行目の字下げ`); parts.push(k); }
        parts.push(last);
        for (let q = 0; q < parts.length - 1; q++) {
          const h = this.lines[parts[q]].trim(), c = h.match(/^(?:else)?if \((.+)\)$/);
          const num = c && c[1].match(/^(.+) が数値$/);
          const yes = !c || (num ? typeof this.evaluate(num[1], no) === 'number' : this.evaluate(c[1], parts[q] + 1));
          if (c) this.emit(parts[q] + 1, 'cond');
          if (yes) { const r = this.block(parts[q] + 1, parts[q + 1]); if (r) return r; break; }
        }
        this.emit(last + 1, 'end');
        i = last + 1;
      } else {
        const r = this.simple(src, no);
        if (r) return r;
        i += 1;
      }
    }
    return null;
  }
  assign(target, value) {
    const m = target.match(/^(\w+)(?:\[(.+)\])?$/);
    if (!m) throw new Error(`代入先が読めない: ${target}`);
    if (m[2] === undefined) { this.env[m[1]] = value; return; }
    let a = this.lookup(m[1]);
    if (!a) a = this.env[m[1]] = [];
    a[this.evaluate(m[2])] = value;
  }
  simple(src, no) {
    let m;
    if ((m = src.match(/^return (.+)$/))) return { value: this.evaluate(m[1], no), line: no };
    if ((m = src.match(/^(\w+)\[(\d+)\] から \1\[(\d+)\] までを、すべて (\d+) にする$/))) { const a = []; for (let k = Number(m[2]); k <= Number(m[3]); k++) a[k] = Number(m[4]); this.env[m[1]] = a; } else if ((m = src.match(/^(\w+)\[(.+)\] と \1\[(.+)\] の値を入れ替える$/))) {
      const a = this.lookup(m[1]), x = this.evaluate(m[2]), y = this.evaluate(m[3]);
      [a[x], a[y]] = [a[y], a[x]];
    } else if ((m = src.match(/^enqueue\(Q, (.+)\)$/))) { if (!this.lookup('Q')) this.env.Q = []; this.lookup('Q').push(this.evaluate(m[1])); } else if ((m = src.match(/^(.+) を出力する$/))) this.out.push(this.evaluate(m[1]));
    else if ((m = src.match(/^(.+) ← (.+) と (.+) を (.+) で計算した値$/))) {
      const [a, b, op] = [m[2], m[3], m[4]].map((x) => this.evaluate(x));
      this.assign(m[1], { '+': a + b, '−': a - b, '×': a * b }[op]);
    } else if ((m = src.match(/^(.+?) ← (.+)$/))) this.assign(m[1], this.evaluate(m[2], no));
    else if (/^\w+\(.+\)$/.test(src)) { this.evaluate(src, no); return null; } // 手続きの呼び出し。終わりは、呼び出した先で記録している
    else throw new Error(`読めない文: ${src}`);
    this.emit(no, 'do');
    return null;
  }
  run(main) {
    const head = this.lines[0].match(/^○(?:整数型: )?(\w+)\(整数型: (\w+)\)$/);
    if (!head) { const r = this.block(0, this.lines.length); if (r) this.emit(r.line, 'return'); return this.events; }
    this.funcs[head[1]] = { param: head[2], from: 1, to: this.lines.length };
    this.evaluate(main);
    return this.events;
  }
}

// 記録の変数の見せ方に合わせて、実行器の状態を読む
function view(ex, e, name) {
  const from = ex.from && name in ex.from ? ex.from[name] : 1;
  let m;
  if (ex.id === 'fact' && (m = name.match(/^fact\((\d)\)$/))) return name in e.returned ? e.returned[name] : e.active.includes(name) ? '待ち' : TraceSet.NONE;
  if (name === '待っている v') return e.waiting.map((f) => f.v);
  if (name === '出力') return e.out;
  const v = e.vars[name];
  if (Array.isArray(v) && !(ex.list || []).includes(name)) return v.slice(from);
  return v === undefined ? (ex.list || []).includes(name) ? [] : TraceSet.NONE : v;
}
// まだ値の入っていない要素は「—」と同じとみなす
const same = (shown, real) => (Array.isArray(shown)
  ? (real === TraceSet.NONE ? [] : real).length <= shown.length && shown.every((x, i) => x === (Array.isArray(real) && real[i] != null ? real[i] : TraceSet.NONE))
  : shown === real);
const MAIN = { fact: 'fact(4)', inorder: 'walk(1)' };
// 木をたどる題材の L と R は、図で見せているのでコードには出てこない
const machineOf = (ex) => { const m = new Machine(ex); if (ex.tree) Object.assign(m.frames[0].vars, plain(ex.tree)); return m; };

test('トレース: 画面のコードをそのまま実行した結果と、記録(行・変数の値)が合う', () => {
  for (const ex of TraceSet.LIST) {
    const events = machineOf(ex).run(MAIN[ex.id]);
    const names = Object.keys(TraceSet.steps(ex)[0].vars);
    let at = -1;
    plain(TraceSet.steps(ex)).forEach((s, k) => {
      const line = s.lines[s.lines.length - 1];
      const hit = (e) => e.line === line && names.every((n) => same(s.vars[n], view(ex, e, n)));
      const asked = k > 0 && at >= 0 && s.ans !== null && hit(events[at]); // 同じ場面について、続けて質問しているだけの歩
      const next = asked ? at : events.findIndex((e, i) => i > at && hit(e));
      assert.ok(next >= 0, `${ex.id} の ${k + 1} 歩目(${line}行目)が、実行した結果と合わない: ${JSON.stringify(s.vars)}`);
      // 飛ばした行で、見せている変数がだまって変わっていないこと(繰返しの番号が進むのは除く)
      for (let i = at + 1; i <= next; i++) {
        const before = i ? events[i - 1] : { vars: {}, returned: {}, active: [], waiting: [], out: [] };
        const changed = names.filter((n) => JSON.stringify(view(ex, events[i], n)) !== JSON.stringify(view(ex, before, n)));
        if (events[i].kind === 'for' || ex.id === 'inorder' || ex.id === 'fact') continue; // 再帰は、呼び出しと戻りのたびに変数が切り替わる
        assert.ok(!changed.length || s.lines.includes(events[i].line), `${ex.id} の ${k + 1} 歩目の前に、${events[i].line}行目で ${changed} が変わったのに見せていない`);
      }
      at = next;
    });
    // 最後まで見せている(残っていてよいのは、endfor・endif などだけ)
    const rest = events.slice(at + 1).filter((e) => e.kind !== 'end');
    assert.ok(rest.length === 0, `${ex.id}: 記録が途中で終わっている(残り ${rest.map((e) => e.line)}行目)`);
  }
});

test('トレース: 結果が正しい(整列・探索・最大公約数・2進数・階乗・コインの枚数を、別の方法で求めて比べる)', () => {
  const last = (id) => { const st = plain(TraceSet.steps(TraceSet.find(id))); return st[st.length - 1].vars; };
  const first = (id) => plain(TraceSet.steps(TraceSet.find(id)))[0].vars;
  const sorted = (a) => a.slice().sort((x, y) => x - y);
  for (const id of ['selsort', 'inssort']) assert.deepEqual(last(id).A, sorted(first(id).A), id);
  assert.equal(last('bubble').A[3], Math.max(...first('bubble').A));
  assert.equal(last('max').max, Math.max(...last('max').A));
  assert.equal(last('bsearch').mid, last('bsearch').A.indexOf(last('bsearch').x) + 1);
  assert.equal(last('match').i, 'ABABC'.indexOf('ABC') + 1);
  assert.equal(parseInt(last('base2').B.reverse().join(''), 2), 13);
  assert.ok(48 % last('gcd').a === 0 && 18 % last('gcd').a === 0 && last('gcd').a === 6);
  assert.deepEqual(last('prime').S.map((v, i) => (v ? i + 2 : 0)).filter(Boolean), [2, 3, 5, 7]);
  assert.equal(last('rpn').S[0], (8 - 3) * 2);
  assert.equal(last('fact')['fact(4)'], 24);
  assert.deepEqual(last('inorder').出力, [4, 2, 5, 1, 3]);
  assert.deepEqual([last('sum').goukei, last('nest').kaisu, last('swap').a, last('swap').b], [15, 6, 8, 3]);
  // コイン: すべての組合せを調べた最小の枚数
  const best = (n) => { let b = Infinity; for (let x = 0; x * 4 <= n; x++) for (let y = 0; x * 4 + y * 3 <= n; y++) b = Math.min(b, x + y + (n - x * 4 - y * 3)); return b; };
  assert.deepEqual(last('coin').dp, [0, 1, 2, 3, 4, 5, 6].map(best));
  // 幅優先探索: 1番からの距離
  const { graph } = TraceSet.find('bfs');
  const dist = { 1: 0 };
  for (let n = 0; n < 5; n++) Object.keys(graph).forEach((a) => { if (dist[a] === n) graph[a].forEach((b) => { if (!(b in dist)) dist[b] = n + 1; }); });
  assert.deepEqual(last('bfs').D, [1, 2, 3, 4, 5].map((k) => dist[k]));
  // 連結リスト: たどると小さい順に4つ並ぶ
  const { V, N } = last('list'), seq = [];
  for (let x = 1; x && seq.length < 9; x = N[x - 1]) seq.push(V[x - 1]);
  assert.deepEqual(seq, [10, 20, 25, 30]);
});

test('トレース: 質問・説明・分類がそろっている', () => {
  const ids = TraceSet.LIST.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.length >= 18);
  const lessons = { AP: {}, window: {} };
  vm.createContext(lessons);
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  [...html.matchAll(/src="(data\/[^"?]+)\?/g)].forEach((m) => vm.runInContext(fs.readFileSync(path.join(ROOT, m[1]), 'utf8'), lessons));
  const units = vm.runInContext('AP.lessons.flatMap((l) => l.units)', lessons);
  for (const ex of TraceSet.LIST) {
    assert.ok(TraceSet.GROUPS.some((g) => g.id === ex.group), ex.id);
    assert.ok(['やさしい', 'ふつう', '本番レベル'].includes(ex.level), ex.id);
    assert.ok(ex.desc && ex.sub && ex.title, ex.id);
    if (ex.unit) assert.ok(units.find((u) => u.id === ex.unit).sections[ex.sec], `${ex.id} の教材の節がない`);
    const st = TraceSet.steps(ex), asked = st.filter((s) => TraceSet.answerOf(ex, s) !== null);
    assert.ok(asked.length >= 3 && asked.length <= 6, `${ex.id}: 質問は ${asked.length} 問`);
    assert.equal(TraceSet.answerOf(ex, st[0]), null, `${ex.id}: 最初の歩は、説明とコードを読むだけにする`);
    for (const s of asked) {
      assert.ok(Number.isInteger(TraceSet.answerOf(ex, s)), `${ex.id}: 数で答えられない質問`);
      assert.ok(s.note, `${ex.id}: 質問に解説がない`);
      assert.ok(s.ask || s.q, `${ex.id}: 質問文がない`);
    }
    for (const s of st) assert.ok(!/。$/.test(s.note) && s.note.length <= 130, `${ex.id}: ${s.note}(${s.note.length}字)`);
  }
});
