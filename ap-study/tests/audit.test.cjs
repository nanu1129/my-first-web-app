// 教材・問題データの整合性チェック。index.html が読み込むデータと図解をそのまま読み込んで検証する。
// 実行: node --test ap-study/tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/src="((?:data|js)\/[^"?]+)/g)].map((m) => m[1]);
const ctx = { console, Math, JSON, Date };
ctx.window = ctx;
vm.createContext(ctx);
// データと図解(SVGの文字列を作るだけでDOMは使わない)を読み込む
for (const f of scripts.filter((s) => s.startsWith('data/') || /^js\/art\d?\.js$/.test(s))) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
}
const AP = vm.runInContext('AP', ctx);
const widgetIds = [...fs.readFileSync(path.join(ROOT, 'js', 'widgets.js'), 'utf8')
  .matchAll(/^ {4}'?([a-z][a-z0-9-]*)'?: \{\s*\n\s+render\(/gm)].map((m) => m[1]);

const units = AP.lessons.flatMap((l) => l.units.map((u) => Object.assign({ partId: l.partId, trend: !!l.trend }, u)));
const allQ = [
  ...units.flatMap((u) => u.checks.map((c, i) => Object.assign({ src: `chk-${u.id}-${i}`, partId: u.partId }, c))),
  ...AP.questions.map((q, i) => Object.assign({ src: `${q.partId}-${i}` }, q)),
];
// 午後演習(科目B)の選択式の設問。番号は afternoon.js と同じ「演習のid-設問の番号(0から)」
const caseQ = AP.cases.flatMap((cs) => cs.questions.map((q, i) => Object.assign({ src: `${cs.id}-${i}`, partId: cs.partId }, q)).filter((q) => q.choices));

// 画面(quiz.js)と同じ判定: 数値だけの選択肢の問題
const isNumeric = (() => {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'quiz.js'), 'utf8');
  const re = vm.runInNewContext(src.match(/function isNumericChoices[\s\S]*?(\/\^[\s\S]*?\$\/)\.test/)[1]);
  return (q) => q.choices.every((c) => re.test(String(c).trim()));
})();

test('教材の追記・書き直し(lessons-plus / deep / edit)がすべて適用されている', () => {
  const errs = AP.lessonPatchErrors || [];
  assert.equal(errs.length, 0, `適用できなかった追記: ${errs.join(' / ')}`);
});

test('教材の本文: 書き出しはふつうの文で、箇条書き(・)と手順(①〜)は空でなく、手順の番号は①から順に並ぶ', () => {
  const STEP = /^[\u2460-\u2473]/; // ①〜⑳ (画面では番号付きの手順として表示する)
  for (const u of units) {
    for (const s of u.sections) {
      const where = `${u.id} / ${s.h}`;
      const lines = s.body.split('\n').filter(Boolean);
      assert.ok(!lines[0].startsWith('・') && !STEP.test(lines[0]), `${where}: 本文が箇条書きから始まっている`);
      let next = 0x2460;
      for (const l of lines) {
        if (STEP.test(l)) {
          assert.equal(l.charCodeAt(0), next, `${where}: 手順の番号が①から順になっていない(${l.slice(0, 12)}…)`);
          next += 1;
        } else {
          next = 0x2460;
        }
        if (l.startsWith('・') || STEP.test(l)) assert.ok(l.slice(1).trim().length >= 2, `${where}: 中身のない箇条書きがある`);
        // 「用語: 説明」の用語は太字になる。かっこの途中で切れると、太字も途中で切れてしまう
        const term = (l.startsWith('・') || STEP.test(l)) && l.slice(1).trim().match(/^([^:：。]{1,32})(: |：)/);
        if (term) assert.equal((term[1].match(/[(（「]/g) || []).length, (term[1].match(/[)）」]/g) || []).length, `${where}: 太字になる用語が、かっこの途中で切れている(${term[1]})`);
      }
    }
  }
});

test('全ユニットにたとえ・本文・確認テストがあり、図解かハンズオンがある', () => {
  for (const u of units) {
    assert.ok(u.story, `${u.id}: たとえ話がない`);
    assert.ok(u.sections.length >= 2, `${u.id}: 節が少ない`);
    u.sections.forEach((s) => assert.ok(s.body && s.h, `${u.id}: 本文か見出しがない`));
    assert.ok(u.checks.length >= 5, `${u.id}: 確認テストが5問未満`);
    assert.ok(u.sections.some((s) => s.art || s.widget), `${u.id}: 図解もハンズオンもない`);
  }
});

test('教材が参照する図解とハンズオンはすべて存在する', () => {
  const missingArt = units.flatMap((u) => u.sections.flatMap((s) => [].concat(s.art || []).filter((a) => !AP.art[a]).map((a) => `${u.id}:${a}`)));
  const missingWidget = units.flatMap((u) => u.sections.filter((s) => s.widget && !widgetIds.includes(s.widget)).map((s) => `${u.id}:${s.widget}`));
  assert.equal(missingArt.length, 0, `存在しない図解: ${missingArt}`);
  assert.equal(missingWidget.length, 0, `存在しないハンズオン: ${missingWidget}`);
  for (const [id, art] of Object.entries(AP.art)) {
    assert.ok(art.frames.length >= 1 && art.frames.every((f) => f.svg.includes('<svg') && f.cap), `図解 ${id} のコマが不正`);
  }
});

test('問題はすべて4択で、正解の位置・解説がそろっている', () => {
  for (const q of allQ) {
    assert.equal(q.choices.length, 4, `${q.src}: 選択肢が4つでない`);
    assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4, `${q.src}: answer が範囲外`);
    assert.equal(new Set(q.choices).size, 4, `${q.src}: 同じ選択肢がある`);
    assert.ok(q.exp && q.exp.length >= 10, `${q.src}: 解説がない`);
    assert.ok(q.q && q.q.length >= 8, `${q.src}: 問題文が短すぎる`);
  }
});

test('いちばん長い選択肢を選ぶだけでは当たらない(正解だけが詳しく長い問題を作らない)', () => {
  const len = (s) => [...String(s)].length;
  const all = [...AP.questions.map((q, i) => [`${q.partId}-${i}`, q]), ...AP.lessons.flatMap((l) => l.units.flatMap((u) => u.checks.map((q, i) => [`chk-${u.id}-${i}`, q])))]
    .filter(([, q]) => Math.max(...q.choices.map(len)) >= 12); // 短い用語や数値だけの問題は対象外
  const tooLong = [];
  let hit = 0;
  all.forEach(([id, q]) => {
    const ls = q.choices.map(len), longest = Math.max(...ls), others = Math.max(...ls.filter((_, i) => i !== q.answer));
    if (ls[q.answer] === longest) hit += 1 / ls.filter((l) => l === longest).length;
    if (ls[q.answer] - others >= 8) tooLong.push(`${id}: ${ls[q.answer]}字(ほかは${others}字まで)`);
  });
  assert.deepEqual(tooLong, [], '正解だけが8字以上長い問題がある');
  assert.ok(hit / all.length < 0.33, `いちばん長い選択肢を選ぶと${(hit / all.length * 100).toFixed(1)}%当たる(当てずっぽうは25%)`);
});

test('問題文の重複がない', () => {
  const seen = new Map();
  for (const q of allQ) {
    assert.ok(!seen.has(q.q), `${q.src} と ${seen.get(q.q)} の問題文が同じ`);
    seen.set(q.q, q.src);
  }
});

test('数値だけの選択肢は小さい順に並んでいる(画面では並べ替えないので、正解の位置が偏らないように)', () => {
  const key = (c) => String(c).trim().replace(/[^\d.,−-]/g, '').replace('−', '-').replace(/,/g, '');
  // IPアドレスのように「.」が2つ以上あるものは、区切りごとに比べる
  const cmp = (a, b) => {
    const pa = key(a).split('.'), pb = key(b).split('.');
    if (pa.length <= 2 && pb.length <= 2) return parseFloat(key(a)) - parseFloat(key(b));
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (Number(pa[i]) || 0) - (Number(pb[i]) || 0);
      if (d) return d;
    }
    return 0;
  };
  // 一問一答・本番レベル演習に加えて、午後演習(科目B)の設問も同じ画面の部品で出題する
  let n = 0;
  for (const q of [...allQ, ...caseQ]) {
    if (!isNumeric(q)) continue;
    n++;
    for (let i = 1; i < q.choices.length; i++) {
      assert.ok(cmp(q.choices[i - 1], q.choices[i]) < 0, `${q.src}: 数値の選択肢が小さい順でない(${q.choices.join(' / ')})`);
    }
  }
  assert.ok(n >= 30, `数値だけの選択肢の問題が少なすぎる(判定の取り出しに失敗?): ${n}問`);
});

test('選択肢ごとのひとこと: 科目Aと科目Bの全問で、すべての不正解の選択肢に説明が付く', () => {
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'why.js'), 'utf8'), ctx, { filename: 'js/why.js' });
  const Why = vm.runInContext('Why', ctx);
  let n = 0;
  for (const q0 of [...allQ, ...caseQ]) {
    const q = Object.assign({ qid: q0.src }, q0);
    // 画面では選択肢を並べ替えるので、並べ替えても同じ選択肢に同じ説明が付くことも確かめる
    const order = [2, 0, 3, 1];
    const mixed = Object.assign({}, q, { choices: order.map((i) => q.choices[i]), answer: order.indexOf(q.answer), _order: order });
    q.choices.forEach((c, i) => {
      const note = Why.note(q, i);
      assert.equal(Why.note(mixed, order.indexOf(i)), note, `${q.src}: 並べ替えると、説明が別の選択肢に付く(${c})`);
      if (i === q.answer) { assert.equal(note, '', `${q.src}: 正解の選択肢に説明が付いている`); return; }
      // 科目Bの演習は本文に沿った説明を、数値の選択肢は「どこを間違えるとその値になるか」を、問題ごとに書いてある。
      // 用語の意味に頼ると、「200」のような選択肢に別の問題の説明が付くことがある
      const own = (q.why || AP.choiceNotes[q.qid] || [])[i]; // 「新しいテーマ」の問題は、問題の中に why として書いてある
      if (caseQ.includes(q0)) assert.equal(note, own, `${q.src}: 「${c}」の、本文に沿った説明がない(data/case-notes.js に足す)`);
      else if (isNumeric(q) || /^[\d.,]+$/.test(c)) assert.equal(note, own, `${q.src}: 「${c}」の、計算の間違え方の説明がない(data/choice-notes.js に足す)`);
      n++;
      assert.ok(note, `${q.src}: 「${c}」の説明がない(data/choice-notes.js か choice-gloss.js に足す)`);
      assert.notEqual(note, c, `${q.src}: 「${c}」の説明が選択肢と同じ`);
    });
  }
  assert.ok(n >= 3100, `説明を付けた選択肢が少なすぎる: ${n}個`);
});

test('選択肢ごとのひとこと: 問題ごとの説明は、実在する問題の選択肢と数が合い、正解の位置は空', () => {
  const byId = new Map([...allQ, ...caseQ].map((q) => [q.src, q]));
  for (const [id, notes] of Object.entries(AP.choiceNotes)) {
    const q = byId.get(id);
    assert.ok(q, `${id}: この番号の問題がない`);
    assert.equal(notes.length, q.choices.length, `${id}: 説明の数が選択肢の数と違う`);
    assert.equal(notes[q.answer], '', `${id}: 正解の位置に説明がある(選択肢の順番がずれていないか)`);
    assert.ok(notes.some(Boolean), `${id}: 説明が1つもない`);
  }
  // 問題の中に書いた説明(why)も、同じ決まりを守る
  const inline = [...allQ, ...caseQ].filter((q) => q.why);
  for (const q of inline) {
    assert.ok(!AP.choiceNotes[q.src], `${q.src}: 説明が、問題の中と data/choice-notes.js の両方にある`);
    assert.equal(q.why.length, q.choices.length, `${q.src}: 説明の数が選択肢の数と違う`);
    assert.equal(q.why[q.answer], '', `${q.src}: 正解の位置に説明がある(選択肢の順番がずれていないか)`);
  }
  for (const text of [...Object.values(AP.choiceGloss), ...Object.values(AP.choiceNotes).flat().filter(Boolean), ...inline.flatMap((q) => q.why).filter(Boolean)]) {
    assert.ok(!text.endsWith('。') && text.length <= 62, `ひとことの形がそろっていない: ${text}`);
  }
});

test('解説は、選択肢の位置(2番目は…)で説明しない(画面では並べ替えるので、順番が合わなくなる)', () => {
  for (const q of [...allQ, ...caseQ]) {
    assert.ok(!/[1-4](番目|つめ|つ目)(は|と[1-4]番目|\()|選択肢は、順に|選択肢[ア-エ1-4]/.test(q.exp), `${q.src}: ${q.exp}`);
  }
});

test('例題には問題文と答えがあり、表は見出しと行の列数がそろっている', () => {
  for (const u of units) {
    for (const s of u.sections) {
      if (s.example) assert.ok(s.example.q && s.example.a, `${u.id}/${s.h}: 例題が不完全`);
      for (const t of s.tables || (s.table ? [s.table] : [])) {
        t.rows.forEach((r) => assert.equal(r.length, t.head.length, `${u.id}/${s.h}: 表の列数が合わない`));
      }
    }
  }
});

test('用語は重複がなく、午後演習の設問がそろっている', () => {
  const keys = AP.terms.map((t) => `${t.partId}:${t.term}`);
  assert.equal(new Set(keys).size, keys.length, '用語が重複している');
  for (const c of AP.cases) {
    assert.ok(c.questions.length >= 3, `${c.id}: 設問が少ない`);
    for (const q of c.questions) {
      if (q.type === 'write') assert.ok(q.model && q.keywords && q.keywords.length, `${c.id}: 記述式の解答例かキーワードがない`);
      else assert.ok(q.choices && q.answer >= 0 && q.answer < q.choices.length, `${c.id}: 選択式の正解が不正`);
    }
  }
});

test('午後演習の一覧に出す「問われること」が、すべての演習に短い言葉で付いている', () => {
  assert.equal(Object.keys(AP.caseThemes).sort().join(), AP.cases.map((c) => c.id).sort().join());
  for (const c of AP.cases) {
    const t = AP.caseThemes[c.id];
    assert.ok(t.length <= 30 && t.includes('・') && !/[。、]/.test(t), `${c.id}: 「${t}」が長すぎるか、書き方が違う`);
    // 一覧を見ただけで設問の答えが分からないように、本文や設問の文にはなく、正解にだけ出てくる言葉は使わない
    const open = [c.title, ...c.text, ...c.questions.map((q) => q.q)].join('\n');
    const right = c.questions.map((q) => (q.choices ? q.choices[q.answer] : q.model)).join('\n');
    const leak = t.split('・').flatMap((w) => [w, ...w.split(/[とのをや]/)]).filter((w) => w.length >= 2 && right.includes(w) && !open.includes(w));
    assert.equal(leak.join(), '', `${c.id}: 「${t}」に、設問の答えになる言葉がある`);
  }
});

test('午後演習: IDの重複がなく、どの分野にも4題以上あり、記述式の解答例は字数内でキーワードを含む', () => {
  const ids = AP.cases.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, '午後演習のIDが重複している');
  const fieldIds = AP.pmFields.map((f) => f.id);
  for (const f of fieldIds) {
    const n = AP.cases.filter((c) => c.fieldId === f).length;
    assert.ok(n >= 4, `${f}: 午後演習が${n}題しかない`);
  }
  for (const c of AP.cases) {
    assert.ok(fieldIds.includes(c.fieldId), `${c.id}: 分野 ${c.fieldId} が AP.pmFields にない`);
    c.questions.forEach((q, i) => {
      if (q.type === 'write') {
        assert.ok([...q.model].length <= q.limit, `${c.id}-${i}: 解答例が${q.limit}字を超えている`);
        const miss = q.keywords.filter((k) => !q.model.includes(k));
        assert.equal(miss.length, 0, `${c.id}-${i}: 解答例に含まれないキーワード ${miss}`);
        return;
      }
      assert.equal(new Set(q.choices).size, q.choices.length, `${c.id}-${i}: 選択肢が重複している`);
      // 並べ替えない(fixedOrder)単位つきの数値は、本番と同じく小さい順に並べる
      if (q.fixedOrder && q.choices.every((x) => /^[−-]?[\d.,]+[^\d、]*$/.test(String(x).trim()))) {
        const v = q.choices.map((x) => parseFloat(String(x).trim().replace('−', '-').replace(/,/g, '')));
        assert.ok(v.every((x, k) => !k || v[k - 1] < x), `${c.id}-${i}: 小さい順になっていない ${q.choices.join(' / ')}`);
      }
    });
  }
});

test('Udemy講座の対応表: 全ユニットがちょうど1回ずつ、セクションは1〜24の順', () => {
  const ids = AP.udemy.sections.flatMap((s) => s.units || []);
  const all = units.filter((u) => !u.trend).map((u) => u.id); // 「新しいテーマ」は、マナビットだけのユニット
  assert.equal(ids.length, all.length, '対応表のユニット数が全ユニット数と違う');
  assert.equal(new Set(ids).size, ids.length, '対応表に重複したユニットがある');
  const missing = all.filter((id) => !ids.includes(id));
  assert.equal(missing.length, 0, `対応表にないユニット: ${missing}`);
  assert.equal(AP.udemy.sections.map((s) => s.no).join(','), Array.from({ length: 24 }, (_, i) => i + 1).join(','));
});

test('新しいテーマ: 全分野にあり、どの節にも出た回の番号・要点が付き、用語カードと要点が自分のユニットにそろっている', () => {
  const trend = units.filter((u) => u.trend);
  assert.equal(new Set(units.map((u) => u.id)).size, units.length, 'ユニットのIDが重複している');
  assert.ok(trend.every((u) => u.id.startsWith('trend-')) && units.every((u) => u.trend || !u.id.startsWith('trend-')), '新しいテーマのIDは trend- で始める');
  assert.equal(new Set(trend.map((u) => u.partId)).size, AP.parts.length, '新しいテーマのユニットがない分野がある');
  const seen = new Map(), untagged = [];
  for (const u of trend) {
    assert.ok(u.checks.length >= 10, `${u.id}: 確認テストが10問未満`);
    assert.ok(AP.terms.filter((t) => t.unit === u.id && t.partId === u.partId).length >= 10, `${u.id}: 用語カードが10語未満`);
    for (const s of u.sections) {
      const where = `${u.id}/${s.h}`;
      assert.ok(s.points && s.points.length >= 2, `${where}: 要点が2つ未満`);
      const tags = (s.seen || '').split(' ').filter(Boolean);
      // fresh = 2025〜2026年の制度や技術で、まだ試験に出ていないユニット。出たことが分かったら、fresh を外して seen を付ける
      if (u.fresh) { assert.equal(tags.length, 0, `${where}: 出たことのある論点なのに、「まだ出ていない」ユニットに入っている`); continue; }
      if (!tags.length) untagged.push(where); // まだ出ていない論点(シラバスに加わったもの)の節には付けない
      for (const t of tags) {
        // r07a-52 = 令和7年 秋期 問52
        const m = t.match(/^r0([4-7])([as])-(\d+)$/);
        assert.ok(m && Number(m[3]) >= 1 && Number(m[3]) <= 80, `${where}: 出た回の書き方が違う(${t})`);
        assert.ok(!seen.has(t), `${t} が ${seen.get(t)} と ${where} の両方にある`);
        seen.set(t, where);
      }
    }
  }
  assert.ok(untagged.length <= 4, `出た回(seen)がない節が多い: ${untagged}`);
  assert.ok(seen.size >= 180, `出た回の印が少なすぎる: ${seen.size}個`);
  const ids = new Set(units.map((u) => u.id));
  assert.ok(AP.terms.every((t) => !t.unit || ids.has(t.unit)), '用語の unit が、実在しないユニットを指している');
});

test('過去問と教材の対応: 直近8回の640問が、どれもちょうど1つの節に対応し、番号は新しい順で、節には見直す要点がある', () => {
  const exams = ['r07a', 'r07s', 'r06a', 'r06s', 'r05a', 'r05s', 'r04a', 'r04s']; // 新しい順
  const rank = (t) => { const [id, no] = t.split('-'); return exams.indexOf(id) * 100 + Number(no); };
  const at = new Map();
  for (const u of units) {
    const heads = u.sections.map((s) => s.h);
    assert.equal(new Set(heads).size, heads.length, `${u.id}: 同じ見出しの節がある(見直した節の印は、見出しで区別する)`);
    for (const s of u.sections) {
      const tags = (s.seen || '').split(' ').filter(Boolean), where = `${u.id}/${s.h}`;
      assert.equal(tags.join(' '), [...tags].sort((a, b) => rank(a) - rank(b)).join(' '), `${where}: 出た回が新しい順でない`);
      assert.ok(!tags.length || (s.points || []).length >= 2, `${where}: 過去問に出た節なのに、要点が2つ未満`);
      for (const t of tags) { assert.ok(!at.has(t), `${t} が ${at.get(t)} と ${where} の両方にある`); at.set(t, where); }
    }
  }
  const missing = exams.flatMap((id) => Array.from({ length: 80 }, (_, i) => `${id}-${i + 1}`)).filter((t) => !at.has(t));
  assert.equal(missing.length, 0, `どの節にも対応していない問題: ${missing}`);
  assert.equal(at.size, 640, '回や番号のおかしい印がある');
  // 対応表(data/seen.js)の見出しが、いまの教材にすべてある(見出しを直したら、対応表も直す)
  const lost = Object.entries(AP.seenTags).flatMap(([id, secs]) => Object.keys(secs).filter((h) => !units.some((u) => u.id === id && u.sections.some((s) => s.h === h))).map((h) => `${id}/${h}`));
  assert.equal(lost.length, 0, `対応表にあって、教材にない節: ${lost}`);
});

test('分野ごとの出題数: 問題番号の範囲が1〜80をすき間なく覆い、教材が教えている割合の合計が、どの分野も100%になる', () => {
  let next = 1;
  for (const p of AP.parts) { assert.equal(AP.examRange[p.id][0], next, `${p.id}: 番号の範囲がつながっていない`); next = AP.examRange[p.id][1] + 1; }
  assert.equal(next, 81);
  assert.ok(Math.abs(Object.values(AP.examWeights).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  ctx.Store = { pref: (k, d) => d, isUnitCleared: () => true };
  vm.runInContext(`${fs.readFileSync(path.join(ROOT, 'js', 'order.js'), 'utf8')}\nthis.Order = Order;`, ctx, { filename: 'js/order.js' });
  const { Order } = ctx;
  for (const p of AP.parts) {
    const base = Order.baseShare(p.id), trend = Order.trendShare(p.id);
    assert.ok(Math.abs(base + trend - 1) < 1e-9, `${p.id}: 基礎 ${base} + 新しいテーマ ${trend}`);
    assert.ok(base >= 0.5, `${p.id}: 基礎の教材で教えている論点が半分に満たない(${base})`);
  }
  // 番号の範囲が、実際の問題の並びと合っている(8割以上が、その分野の節に対応する)
  for (const p of AP.parts) {
    const [from, to] = AP.examRange[p.id];
    let same = 0, all = 0;
    Order.seenSections().forEach((x) => x.tags.forEach((t) => { const no = Number(t.split('-')[1]); if (no >= from && no <= to) { all += 1; if (x.partId === p.id) same += 1; } }));
    assert.ok(same / all >= 0.75, `${p.id}: 問${from}〜${to} のうち、この分野の節に対応するのは ${same}/${all}`);
  }
  assert.equal(Order.sectionAt('r07a-12').unit.id, 'computer-5');
  assert.equal(Order.sectionAt('r03a-12'), null);
});

test('問題と教材の対応づけ(Relate): 一問一答は必ず自分のユニットの節に、本番レベルの問題は9割以上が関係する節に対応する', () => {
  vm.runInContext(`${fs.readFileSync(path.join(ROOT, 'js', 'relate.js'), 'utf8')}\nthis.Relate = Relate;`, ctx, { filename: 'js/relate.js' });
  const { Relate } = ctx;
  // アプリの初期化(app.js)と同じように、問題に識別番号とユニットを付ける
  AP.questions.forEach((q, i) => { q.qid = `${q.partId}-${i}`; });
  AP.lessons.forEach((l) => l.units.forEach((u) => u.checks.forEach((c, i) => { c.qid = `chk-${u.id}-${i}`; c.partId = l.partId; c.unitId = u.id; })));
  AP.lessons.forEach((l) => l.units.forEach((u) => u.checks.forEach((c) => {
    const r = Relate.find(c);
    assert.ok(r && r.unit.id === u.id, `${c.qid}: 自分のユニットに対応していない`);
  })));
  const found = AP.questions.map((q) => Relate.find(q));
  const none = found.filter((r) => !r).length;
  assert.ok(none <= AP.questions.length * 0.1, `対応する節がない問題が多すぎる: ${none}問`);
  // 代表的な問題が、期待する節に対応していること(分野をまたぐものを含む)
  const secOf = (text) => { const r = Relate.find(AP.questions.find((q) => q.q.includes(text))); return r && r.sec ? `${r.unit.id}/${r.sec.h}` : null; };
  assert.equal(secOf('ハッシュ表探索で衝突'), 'basics-3/バランスのとれた木(AVL木・B木)とハッシュの衝突');
  assert.equal(secOf('TCO(Total Cost of Ownership)'), 'strategy-2/IT投資の評価(回収期間・現在価値・TCO)');
  assert.equal(secOf('無線LANのセキュリティ対策'), 'network-3/無線LAN');
  assert.equal(secOf('チェックポイント以降にコミットした'), 'database-3/障害回復');
  assert.equal(secOf('リバースエンジニアリングの説明'), 'dev-4/ソフトウェア保守');
  // 教材にない論点は、無理に対応させない
  assert.equal(Relate.find({ q: '茶道で抹茶を点てるときに使う道具はどれか。', choices: ['茶筅', '茶杓', '建水', '風炉'], answer: 0, exp: '' }), null);
});
