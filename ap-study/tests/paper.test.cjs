// 科目Bの長文(本番サイズの問題): 問題の形・配点・根拠・解答例・数値・プログラム・SQL が正しいかを確かめる。
// 実行: node --test ap-study/tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const nop = () => {};
const ctx = { console, addEventListener: nop, matchMedia: () => ({ matches: false }), document: { addEventListener: nop, createElement: () => ({ set textContent(t) { this.innerHTML = t; } }) } };
ctx.window = ctx;
vm.createContext(ctx);
const run = (f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
for (const [, f] of html.matchAll(/src="(data\/[^"?]+)/g)) run(f);
['js/write.js', 'js/clock.js', 'js/paper.js'].forEach(run);
const AP = vm.runInContext('AP', ctx);
const { slots, judge } = vm.runInContext('Paper', ctx);
const { check } = vm.runInContext('Write', ctx);

const papers = [...AP.papers];
const byId = (id) => papers.find((p) => p.id === id);
const fieldOf = (p) => AP.pmFields.find((f) => f.id === p.fieldId);
// 本文に出てくる文字のかたまり(段落・見出し・箇条書き・表のマス・プログラムの行・図表の題)
const pieces = (p) => p.body.flatMap((b) => (typeof b === 'string' ? [b] : [
  b.h, b.note, b.cap, ...(b.list || []), ...(b.code || '').split('\n'), ...(b.table ? [b.table.cap, b.table.note, ...b.table.head, ...b.table.rows.flat()] : [])].filter(Boolean)));
const asks = (p) => p.sets.flatMap((s) => [s.q || '', ...s.subs.map((x) => x.ask)]);
const len = (t) => [...t].length;

test('科目Bの長文: 全11分野に1問以上あり、問題番号の順に並ぶ', () => {
  assert.deepEqual([...new Set(papers.map((p) => p.fieldId))], [...AP.pmFields].map((f) => f.id));
  assert.equal(new Set(papers.map((p) => p.id)).size, papers.length);
  const cases = new Set([...AP.cases].map((c) => c.id));
  for (const p of papers) {
    assert.match(p.id, /^paper-/);
    assert.ok(!cases.has(p.id), `${p.id}: 記録の番号が、午後演習と重なっている`);
    assert.equal(p.partId, fieldOf(p).part, `${p.id}: 分野`);
    assert.ok(p.title && p.theme && /に関する次の記述を読んで、設問に答えよ。$/.test(p.intro), p.id);
  }
  // 実践タブの説明(「どちらも全11分野」)は、短い演習にも当てはまる
  assert.equal(new Set([...AP.cases].map((c) => c.fieldId)).size, AP.pmFields.length);
});

test('科目Bの長文: 本文は1,900字以上で図か表があり、解答欄は10か所以上・20点満点', () => {
  for (const p of papers) {
    const n = pieces(p).join('').replace(/\s/g, '').length, xs = [...slots(p)];
    assert.ok(n >= 1900, `${p.id}: 本文 ${n}字`);
    assert.ok(p.body.some((b) => b.table || b.fig), `${p.id}: 図も表もない`);
    assert.ok(xs.length >= 10, `${p.id}: 解答欄 ${xs.length}か所`);
    assert.equal(xs.reduce((s, x) => s + x.it.pts, 0), 20, `${p.id}: 配点の合計`);
    assert.ok(xs.some((x) => x.type === 'write'), `${p.id}: 記述がない`);
    for (const set of p.sets) for (const sub of set.subs) assert.equal(new Set(sub.items.map((i) => i.pts)).size, 1, `${p.id}: 「各○点」と書けない ${sub.ask}`);
  }
});

test('科目Bの長文: 本文の空欄・下線・図表と、設問が対応している', () => {
  for (const p of papers) {
    const text = pieces(p).join('\n'), ask = asks(p).join('\n');
    const uniq = (re, t) => [...new Set([...t.matchAll(re)].map((m) => m[1]))].sort();
    const ks = [...slots(p)].map((x) => x.it.k).filter(Boolean);
    assert.equal(new Set(ks).size, ks.length, `${p.id}: 解答欄の記号が重なっている`);
    assert.deepEqual(uniq(/\[\[(.+?)\]\]/g, text), [...ks].sort(), `${p.id}: 空欄と解答欄`);
    const lines = uniq(/__([①-⑨])/g, text);
    assert.deepEqual(lines, '①②③④⑤⑥⑦⑧⑨'.slice(0, lines.length).split(''), `${p.id}: 下線の番号`);
    assert.deepEqual(uniq(/下線([①-⑨])/g, ask), lines, `${p.id}: 下線と設問`);
    assert.equal((text.match(/__/g) || []).length % 2, 0, `${p.id}: 閉じていない下線`);
    const caps = uniq(/^((?:表|図)\d+) /gm, text);
    for (const c of uniq(/((?:表|図)\d+)/g, `${ask}\n${text}`)) assert.ok(caps.includes(c), `${p.id}: ${c} がない`);
    const heads = [...p.body].filter((b) => b.h).map((b) => b.h);
    for (const h of uniq(/〔(.+?)〕/g, ask)) assert.ok(heads.includes(h), `${p.id}: 見出し〔${h}〕がない`);
  }
});

test('科目Bの長文: どの答えにも解説と、本文にある根拠が付いている', () => {
  for (const p of papers) {
    const list = pieces(p);
    for (const x of slots(p)) {
      const at = `${p.id} ${x.label}`;
      assert.ok(x.it.exp.length >= 25, `${at}: 解説が短い`);
      assert.ok(!/\[\[|__/.test(x.it.exp), `${at}: 解説に、本文用の記号が残っている`);
      assert.ok(!/[1-4](番目|つめ|つ目)(は|と[1-4]番目|\()|選択肢は、順に|選択肢[ア-エ1-4]/.test(x.it.exp), `${at}: 位置で説明している`);
      assert.ok(x.it.ev.length > 0, `${at}: 根拠がない`);
      for (const e of x.it.ev) assert.ok(list.some((t) => t.includes(e)), `${at}: 本文にない根拠「${e}」`);
    }
  }
});

test('科目Bの長文: 解答例は字数以内で、キーワードを含み、答案の形のチェックを通る', () => {
  let n = 0;
  for (const p of papers) {
    for (const x of slots(p)) {
      if (x.type !== 'write') continue;
      n += 1;
      const { model, limit, keywords } = x.it, at = `${p.id} ${x.label}: ${model}`;
      assert.ok(len(model) <= limit && len(model) >= limit * 0.6, `${at} (${len(model)}/${limit}字)`);
      assert.match(x.sub.ask, new RegExp(`${limit}字以内`), `${at}: 設問の字数`);
      for (const k of keywords) assert.ok(model.includes(k), `${at}: 「${k}」`);
      assert.deepEqual([...check({ q: x.sub.ask, limit }, model)].filter((r) => !r.ok).map((r) => r.text), [], at);
    }
  }
  assert.ok(n >= 40, `記述 ${n}か所`);
});

test('科目Bの長文: 自動の採点は、正解と書き方の違いを○、違う答えを×にする', () => {
  for (const p of papers) {
    for (const x of slots(p)) {
      const at = `${p.id} ${x.label}`;
      assert.equal(judge(x, ''), 0, `${at}: 空なら0点`);
      if (x.type === 'choice') {
        assert.equal(new Set(x.sub.group).size, x.sub.group.length, `${at}: 解答群に同じものがある`);
        assert.ok(x.sub.group[x.it.answer], `${at}: 解答群にない番号`);
        x.sub.group.forEach((_, i) => assert.equal(judge(x, i), i === x.it.answer ? 1 : 0, at));
      } else if (x.type === 'num') {
        for (const v of [`${x.it.num}`, `${x.it.num}${x.it.unit || ''}`, `${x.it.num}`.replace(/[0-9.]/g, (c) => (c === '.' ? '.' : String.fromCharCode(c.charCodeAt(0) + 0xfee0)))]) assert.equal(judge(x, v), 1, `${at}: ${v}`);
        assert.equal(judge(x, x.it.num + 1), 0, at);
      } else if (x.type === 'word') {
        x.it.accept.forEach((v) => assert.equal(judge(x, v), 1, `${at}: ${v}`));
        assert.equal(judge(x, 'まったく違う答え'), 0, at);
      } else assert.equal(judge(x, '何か書いた'), null, `${at}: 記述は自分で採点する`);
    }
  }
  const [arrow] = [...slots(byId('paper-algo1'))].filter((x) => x.it.k === 'd');
  for (const v of ['prev[v] ← u', 'prev[v]<-u', 'prev[v] ← u']) assert.equal(judge(arrow, v), 1, v);
});

test('科目Bの長文: 数値の答えは、本文の数字から計算した値と同じ', () => {
  const nums = (id) => Object.fromEntries([...slots(byId(id))].filter((x) => x.type === 'num').map((x) => [x.it.k || 'sub', x.it.num]));
  // 日程計算: [作業, 期間, 先に終える作業]
  const cpm = (t) => {
    const ef = {}, lf = {};
    t.forEach(([k, d, pre]) => { ef[k] = Math.max(0, ...pre.map((q) => ef[q])) + d; });
    const total = Math.max(...Object.values(ef));
    [...t].reverse().forEach(([k]) => { lf[k] = Math.min(total, ...t.filter(([, , pre]) => pre.includes(k)).map(([q, d]) => lf[q] - d)); });
    return { total, slack: (k) => lf[k] - ef[k] };
  };
  const pm = cpm([['A', 1, []], ['B', 1, ['A']], ['C', 2, ['B']], ['D', 2, ['A']], ['E', 1, ['C', 'D']], ['F', 2, ['A']], ['G', 1, ['E', 'F']], ['H', 1, ['G']]]);
  // 問1(2問目)の日付: 曜日は2027年の暦のとおり。失われる更新は、12月3日のテープのあと、12月12日に暗号化されるまでの平日の数
  const sec2 = byId('paper-sec2'), log = sec2.body.find((b) => b.table && b.table.cap.startsWith('表1')).table.rows;
  const dayOf = (m, d) => new Date(Date.UTC(2027, m - 1, d)).getUTCDay();
  const dates = [...pieces(sec2).join('\n').matchAll(/(\d+)月(\d+)日\((.)\)/g)];
  assert.ok(dates.length >= 10);
  dates.forEach(([t, m, d, w]) => assert.equal('日月火水木金土'[dayOf(m, d)], w, t));
  const lost = [4, 5, 6, 7, 8, 9, 10, 11, 12].filter((d) => ![0, 6].includes(dayOf(12, d))).length;
  const want = {
    'paper-sec1': { sub: 3 },
    'paper-sec2': { sub: Number(log.filter((r) => r[3].includes('Kさん'))[1][0]), e: lost },
    'paper-st1': { a: (180 / 6000) * 100, b: 1440 / (4320 / 360), e: 6 * 8, f: 4 + 2, g: 1440 - 75 * (4320 / 360), h: 48e6 / (45000 - 22000 - 6000 - 5000), i: (48e6 + 18e6) / (45000 - 33000) },
    'paper-arch1': { a: 2 * 800, b: (1000 * 0.8) / 2, c: 1600 * 0.05, d: 0.9 * 2 + 0.1 * 62, f: 100 / (600 / 30), h: 1 - 0.02 ** 2 },
    'paper-nw1': { d: 2 ** (32 - 25) - 2, e: 200 - 100, i: 90 - (90 * 2) / 3 },
    'paper-emb1': { a: 600 / 0.5, b: (30 * 10 + 120 * 0.5) / 600, c: (2700 * 0.8) / 0.6 / 24, d: 6 * 6 + 18, f: 2048 / 8 },
    'paper-dev1': { d: 4 + 3 + 8 + 30, e: 4 + Math.max(3, 8, 30 / 3) },
    'paper-pm1': { b: (20 * 1.5) / 2, d: pm.total, e: pm.slack('F'), f: 24 + 8 - 10 },
    'paper-sm1': { a: 43200 * 0.001, b: 100 - (108 / 43200) * 100, e: 100 - 12 - 3 },
    'paper-audit1': { c: 6 - 3, d: 6 + 3 },
  };
  for (const p of papers) {
    if (p.id === 'paper-algo1') continue; // 次のテストで、プログラムを動かして確かめる
    const got = nums(p.id), exp = want[p.id] || {};
    assert.deepEqual(Object.keys(got).sort(), Object.keys(exp).sort(), p.id);
    Object.keys(got).forEach((k) => assert.ok(Math.abs(got[k] - exp[k]) < 1e-9, `${p.id} ${k}: 答え ${got[k]} / 計算 ${exp[k]}`));
  }
});

test('科目Bの長文: 最短経路のプログラムは、答えを入れると本文のとおりに動く', () => {
  const p = byId('paper-algo1'), items = [...slots(p)], by = Object.fromEntries(items.filter((x) => x.it.k).map((x) => [x.it.k, x]));
  const codes = [...p.body].filter((b) => b.code).map((b) => b.code);
  // 擬似言語をJavaScriptに直して動かす。pick: 空欄に入れる答え(なければ1つ目の正解)
  function exec(pick) {
    const js = (t) => `${t.replace(/\[\[(.)\]\]/g, (_, k) => pick[k] || by[k].it.accept[0]).split('\n').map((l) => l.replace(/\/\/.*/, '')
      .replace(/^大域: 整数型: n ← 6\s*$/, 'const n = 6;').replace(/^大域:.*$/, '')
      .replace(/^○(\w+)\(整数型: (\w+)\)/, 'function $1($2) {')
      .replace(/^(\s*)整数型の配列: (\w+).*/, '$1const $2 = [];').replace(/^(\s*)整数型: (.+?)\s*$/, '$1let $2;')
      .replace(/for \((\w) を 1 から n まで 1 ずつ増やす\)/, 'for ($1 = 1; $1 <= n; $1++) {').replace(/\bend(for|if|while)\b/, '}')
      .replace(/^(\s*)(if|while) \((.+)\)\s*$/, (_, a, w, c) => `${a}${w} (${c.replace(/かつ/g, '&&').replace(/ = /g, ' === ').replace(/≠/g, '!==').replace(/≧/g, '>=').replace(/≦/g, '<=')}) {`)
      .replace(/(\S+(?:\[[^\]]+\])?) を表示する/, 'out.push($1);').replace(/−/g, '-').replace(/∞/g, 'Infinity').replace(/←/g, '=')).join('\n')}\n}`;
    const cost = Array.from({ length: 7 }, () => Array(7).fill(Infinity));
    [[1, 2, 7], [1, 3, 3], [2, 3, 2], [2, 4, 4], [3, 4, 8], [3, 5, 7], [4, 5, 2], [4, 6, 6], [5, 6, 3]].forEach(([a, b, w]) => { cost[a][b] = w; cost[b][a] = w; });
    const src = js(codes[0]).replace('done[u] = true', 'done[u] = true; order.push(u)').replace(/\n {2}\}\n\}$/, '\n    snap.push(dist.slice(1));\n  }\n}');
    return vm.runInNewContext(`(() => { const dist=[],prev=[],done=[],out=[],order=[],snap=[];${src}\n${js(codes[1])}\nshortestPath(1);printPath(6);return JSON.stringify({ dist, out, order, snap }); })()`, { cost }, { timeout: 2000 });
  }
  const r = JSON.parse(exec({}));
  assert.equal(r.dist[6], 13);
  assert.equal(r.out.join(', '), by.i.sub.group[by.i.it.answer]);
  // 本文の表1: 3回目までの、各地点までの時間(未定は∞)
  const table = p.body.find((b) => b.table && b.table.cap.startsWith('表1')).table;
  const fill = (c) => c.replace(/\[\[(.)\]\]/g, (_, k) => by[k].it.num).replace('∞', 'null');
  table.rows.filter((row) => /^[1-6]$/.test(row[1])).forEach((row, i) => {
    assert.equal(fill(row[1]), String(r.order[i]), `表1 ${i + 1}回目に確定する地点`);
    assert.deepEqual([...row].slice(2, 8).map((c) => JSON.parse(fill(c))), r.snap[i], `表1 ${i + 1}回目`);
  });
  assert.ok(items.filter((x) => x.type === 'num').length > 0);
  // 書き方の違う正解でも、同じ結果になる
  for (const k of ['a', 'b', 'c', 'd', 'h']) {
    for (const a of by[k].it.accept) {
      if (a === '真' || a.includes('=')) continue; // 日本語の書き方と、代入の = は、JavaScriptとしては動かせない
      const q = JSON.parse(exec({ [k]: a }));
      assert.equal(q.out.join(), '1,3,5,6', `${k}: ${a}`);
      assert.equal(q.dist[6], 13, `${k}: ${a}`);
    }
  }
});

test('科目Bの長文: 予約システムのSQLは、答えを入れると正しい結果を返す', (t) => {
  let DatabaseSync;
  try { ({ DatabaseSync } = require('node:sqlite')); } catch (e) { t.skip('このNode.jsには、SQLiteが入っていない'); return; }
  const p = byId('paper-db1'), by = Object.fromEntries([...slots(p)].filter((x) => x.it.k).map((x) => [x.it.k, x]));
  const right = (k) => (by[k].type === 'choice' ? by[k].sub.group[by[k].it.answer] : by[k].it.accept[0]);
  const fill = (q, pick = {}) => q.replace(/__/g, '').replace(/\[\[(.)\]\]/g, (_, k) => pick[k] || right(k));
  const [, search, sales] = [...p.body].filter((b) => b.code).map((b) => b.code); // 表の構造・空室を探すSQL・売上のSQL・予約枠の表
  assert.match(search, /予約/);
  assert.match(sales, /GROUP BY/);
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE ビル(ビル番号,ビル名,住所,PRIMARY KEY(ビル番号));
    CREATE TABLE 会議室(ビル番号,会議室番号,定員,時間単価,PRIMARY KEY(ビル番号,会議室番号));
    CREATE TABLE 予約(予約番号 PRIMARY KEY,会員番号,ビル番号,会議室番号,利用日,開始時刻,終了時刻,状態);
    INSERT INTO ビル VALUES(1,'駅前',''),(2,'中央',''),(3,'港','');
    INSERT INTO 会議室 VALUES(1,1,10,2000),(1,2,20,3000),(2,1,10,1500),(3,1,30,5000);
    INSERT INTO 予約 VALUES
      (1,9,1,1,'2026-04-10',10,12,'利用済み'),(2,9,1,2,'2026-04-10',13,15,'取消し'),(3,9,2,1,'2026-04-10',9,10,'利用済み'),
      (4,9,2,1,'2026-04-10',12,14,'予約中'),(5,9,1,1,'2026-04-20',9,18,'利用済み'),(6,9,1,1,'2026-05-02',9,10,'利用済み');`);
  const q = (text, o) => { const st = db.prepare(text); if (st.setAllowUnknownNamedParameters) st.setAllowUnknownNamedParameters(true); return st.all(o).map((r) => Object.values(r)); };
  // 空いている会議室を探すSQL: 1時間ずつ数える別の方法と、同じ答えになる
  const rooms = [[1, 1], [1, 2], [2, 1], [3, 1]];
  for (const [a, b] of [[10, 12], [12, 13], [9, 10], [11, 13], [8, 21]]) {
    const got = q(fill(search), { ':人数': 10, ':利用日': '2026-04-10', ':開始時刻': a, ':終了時刻': b }).map((r) => r.slice(0, 2).join('-')).sort();
    const free = rooms.filter(([bl, rm]) => !q('SELECT 開始時刻,終了時刻 FROM 予約 WHERE ビル番号=:b AND 会議室番号=:r AND 利用日=:d AND 状態<>:s', { ':b': bl, ':r': rm, ':d': '2026-04-10', ':s': '取消し' })
      .some(([s, e]) => { for (let h = a; h < b; h++) if (h >= s && h < e) return true; return false; })).map((x) => x.join('-')).sort();
    assert.deepEqual(got, free, `${a}時〜${b}時`);
  }
  // ビルごとの売上: 利用のなかったビルも0円で出る(INNER JOIN では消えてしまう)
  const month = { ':月初': '2026-04-01', ':月末': '2026-04-30' };
  const total = (pick) => Object.fromEntries(q(fill(sales, pick), month).map((r) => [r[r.length - 2], r[r.length - 1]]));
  assert.deepEqual(total(), { 駅前: 22000, 中央: 1500, 港: 0 });
  assert.ok(!('港' in total({ g: 'INNER JOIN' })));
  // 予約枠の主キー: 同じ時間に、2つの予約を入れられない
  db.exec(`CREATE TABLE 予約枠(ビル番号,会議室番号,利用日,時刻,予約番号,PRIMARY KEY(${right('j')}));INSERT INTO 予約枠 VALUES(1,1,'2026-04-10',10,1)`);
  assert.throws(() => db.exec("INSERT INTO 予約枠 VALUES(1,1,'2026-04-10',10,2)"), /UNIQUE/);
});
