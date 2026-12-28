// 検索: 教材・用語・公式・午後演習・問題を、1つの欄からまとめて探す
const Search = (() => {
  const $view = () => document.getElementById('view-search');
  const FIRST = { page: 3, lesson: 6, term: 4, formula: 3, case: 3 }; // はじめに出す件数。残りは「ほか○件」で開く
  // 画面(機能)も、言葉で探せるようにする。words: 画面の名前や説明にはない、探すときに使いそうな言葉
  const memo = (sec, sub) => () => { Cards.open(sec, sub); App.show('cards'); };
  const PAGES = [
    { title: '本番ガイド', d: '申込みから結果までの流れ・持ち物・当日の流れ・画面の操作・時間の使い方', words: '本人確認 受験票 会場 当日 前日 申し込み 予約 時間配分 電卓 メモ CBT', go: () => Guide.open() },
    { title: '条件を選んで解く', d: '分野・計算問題・間違えた問題・よく出る論点でしぼって、科目Aの問題を解く', words: '苦手 絞り込み フィルタ', go: () => { App.navigate('practice'); Pick.render(); } },
    { title: 'くらべる', d: '取り違えやすい用語の違いを並べて、確かめ問題「どっち?」で見分ける', words: '似ている 紛らわしい 混同', go: memo('pairs') },
    { title: '公式集', d: '計算に使う公式と例。そのままドリルで練習できる', words: '計算式', go: memo('formulas') },
    { title: 'よく出る順の見直し', d: '直近8回の試験に出た回数の多い順に、教材の節を見直す', words: '頻出', go: memo('points', 'rank') },
    { title: '読み直すとよい論点', d: '間違えた問題から、読み直す教材の節を選ぶ。1つ数分で読める', words: '弱点 苦手 復習 つまずいた', go: () => App.navigate('stats', 'review') },
    { title: '計算ドリル', d: '出すたびに数値が変わる計算問題', words: '電卓 練習', go: () => { App.navigate('practice'); Drill.render(); } },
    { title: '成績: 定着マップ', d: 'ユニットごとの定着度と、合格の予想', words: '実力 弱点 苦手 進み具合', go: () => App.navigate('stats', 'power') },
    { title: '成績: 過去問の記録', d: 'IPAの過去問の得点と、間違い直しノート', words: '過去問題 得点', go: () => App.navigate('stats', 'past') },
    { title: '成績: 記録とバックアップ', d: '解いた記録の一覧と、データの書き出し・読み込み', words: '履歴 カレンダー 引っ越し', go: () => App.navigate('stats', 'log') },
    { title: '表示の設定', d: '画面の明るさ(自動・ライト・ダーク)と、文字の大きさ', words: 'ダークモード 文字サイズ フォント 小さい 大きい', go: () => { window.scrollTo(0, 0); document.getElementById('theme-toggle').click(); } },
  ];
  const QUIZ_MAX = 10;
  const EXAMPLES = ['正規化', '稼働率', 'クリティカルパス', 'デッドロック', 'サブネットマスク', '損益分岐点', 'EVM', 'SQLインジェクション'];
  let query = '';
  let opened = new Set(); // 「ほか○件」を開いたまとまり
  let timer = null;

  function esc(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  // ---------- 文字のそろえ方 ----------
  // 全角と半角、大文字と小文字の違いを無視して比べる
  const norm = (s) => String(s || '').normalize('NFKC').toLowerCase();
  // 1文字ずつそろえ、元の文字の位置も覚えておく(「…」のように長さが変わる文字があっても、色を付ける場所がずれないように)
  function fold(raw) {
    const s = String(raw || ''), at = [];
    let t = '', i = 0;
    for (const ch of s) {
      const n = norm(ch);
      for (let k = 0; k < n.length; k++) at.push(i);
      t += n;
      i += ch.length;
    }
    at.push(s.length);
    return { s, t, at };
  }
  // 入力を空白で区切り、すべての言葉を含むものを探す。言葉ごとに、同じとみなす書き方を並べる
  // (「サーバー」は「サーバ」でも、ひらがなだけの言葉はカタカナでも探す)
  const kata = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
  const stem = (w) => (/^[ァ-ヶー]{3,}ー$/.test(w) ? w.slice(0, -1) : w);
  function words(q) {
    return norm(q).split(/\s+/).filter(Boolean).map((w) => (/^[ぁ-ゖー]{2,}$/.test(w) ? [w, stem(kata(w))] : [stem(w)]));
  }
  // 短い英字(AI・OS・LAN など)は、ほかの単語の途中にたまたまあるもの(mail の ai、cost の os)を拾わない
  const letter = (c) => c >= 'a' && c <= 'z';
  function pos(text, w, from) {
    for (let i = text.indexOf(w, from || 0); i >= 0; i = text.indexOf(w, i + 1)) {
      if (w.length > 3 || !/^[a-z]+$/.test(w) || !letter(text[i - 1]) || !letter(text[i + w.length])) return i;
    }
    return -1;
  }
  const has = (text, alts) => alts.some((w) => pos(text, w) >= 0);
  function count(text, alts) {
    let n = 0;
    alts.forEach((w) => { for (let i = pos(text, w); i >= 0 && n < 9; i = pos(text, w, i + w.length)) n += 1; });
    return n;
  }

  // ---------- 探すところ ----------
  // head: 見出しや名前(ここに含むものを先に出す) / text: 本文 / lines: 抜粋に使う文
  let idx = null;
  function index() {
    if (idx) return idx;
    const rows = (sec) => (sec.tables || (sec.table ? [sec.table] : [])).flatMap((t) => [t.cap, (t.head || []).join(' / '), ...(t.rows || []).map((r) => r.join(' / '))]);
    // 科目Bの長文: 空欄や下線の記号を外して、本文・表・設問を探す
    const bare = (t) => t.replace(/\[\[(.+?)\]\]/g, '[$1]').replace(/__/g, '');
    const paper = (p) => {
      const f = AP.pmFields.find((x) => x.id === p.fieldId), where = `科目Bの長文 ・ 問${f.no} ${f.name}`;
      const body = p.body.flatMap((b) => (typeof b === 'string' ? [b] : b.list || (b.table ? [b.table.cap, b.table.head.join(' / '), ...b.table.rows.map((r) => r.join(' / '))] : [b.h || b.note || b.cap, ...(b.code || '').split('\n')])));
      return item(`${p.title} ${where}`, [...body, ...p.sets.flatMap((set) => set.subs.map((sub) => sub.ask))].map(bare), { id: p.id, title: p.title, where, big: true });
    };
    const item = (head, lines, more) => Object.assign({ head: norm(head), lines: lines.filter(Boolean), text: norm(lines.filter(Boolean).join('\n')) }, more);
    idx = {
      page: PAGES.map((p) => item(p.title, [p.d, p.words], { p })),
      lesson: AP.lessons.flatMap((l) => l.units.flatMap((unit) => unit.sections.map((sec, i) => {
        const ex = sec.example ? [sec.example.q, ...(sec.example.steps || []), sec.example.a] : [];
        return item(sec.h, [...(sec.points || []), ...sec.body.split('\n'), ...rows(sec), ...ex, sec.code], { unit, i, partId: l.partId, sec });
      }))),
      term: AP.terms.map((t) => item(t.term, [t.def], { t })),
      formula: Notes.FORMULAS.map((f) => item(f.name, [f.f, f.note, f.ex], { f })),
      case: AP.cases.map((c) => item(`${c.title} ${c.field}`, [...[].concat(c.text || []).filter((x) => typeof x === 'string'), ...c.questions.map((q) => q.q)], { id: c.id, title: c.title, where: c.field }))
        .concat(AP.papers.map(paper)),
      quiz: (AP.allQuestions || []).map((q) => item(`${q.q} ${q.choices[q.answer]}`, q.choices, { q })),
    };
    return idx;
  }
  function find(kind, ws) {
    return index()[kind].map((x) => {
      let score = 0;
      for (const w of ws) {
        const inHead = has(x.head, w), n = count(x.text, w);
        if (!inHead && !n) return null;
        score += (inHead ? 100 : 0) + n;
      }
      return { x, score };
    }).filter(Boolean).sort((a, b) => b.score - a.score).map((r) => r.x);
  }
  // 用語の名前とぴったり同じ(「RAID」「公開鍵暗号方式 / 公開鍵暗号」のどれか)
  const nameOf = (t) => [t.term, ...t.term.split(/\s*[/(()、]\s*/)].map((x) => stem(norm(x).replace(/[)\s]/g, '')));
  const isExact = (t, q) => nameOf(t).includes(stem(norm(q).replace(/\s/g, '')));

  // ---------- 抜粋と色付け ----------
  function mark(raw, ws) {
    const { s, t, at } = fold(raw);
    const on = new Array(s.length).fill(false);
    ws.flat().forEach((w) => {
      for (let i = pos(t, w); i >= 0; i = pos(t, w, i + w.length)) for (let k = at[i]; k < at[i + w.length]; k++) on[k] = true;
    });
    let html = '';
    for (let i = 0, j = 0; i < s.length; i = j) {
      while (j < s.length && on[j] === on[i]) j += 1;
      html += on[i] ? `<mark>${esc(s.slice(i, j))}</mark>` : esc(s.slice(i, j));
    }
    return html;
  }
  // いちばん多くの言葉を含む文を選び、長ければ言葉のまわりだけを切り出す
  function excerpt(lines, ws) {
    let best = null, most = 0;
    lines.forEach((line) => { const n = norm(line), c = ws.filter((w) => has(n, w)).length; if (c > most) { most = c; best = line; } });
    const { s, t, at } = fold((best === null ? lines[0] : best).replace(/^・/, ''));
    const first = Math.min(...ws.flat().map((w) => pos(t, w)).filter((i) => i >= 0), Infinity);
    const from = first === Infinity || at[first] < 40 ? 0 : at[first] - 24;
    return `${from ? '…' : ''}${mark(s.slice(from, from + 96), ws)}${from + 96 < s.length ? '…' : ''}`;
  }

  // ---------- 画面 ----------
  const place = () => (query ? `search/${query}` : 'search');
  // q: 探す言葉。focus を渡すと、すぐ入力できるようにする
  function open(q, focus) {
    if (q !== undefined && q !== query) { query = q; opened = new Set(); }
    Nav.at(place(), '検索');
    $view().innerHTML = `
      <h2 class="view-title">検索</h2>
      <div class="search-box">
        <input type="search" id="search-input" class="search-input" placeholder="例: 正規化、RAID、稼働率 直列"
          aria-label="教材・用語・公式・午後演習・問題を検索" autocomplete="off" enterkeyhint="search">
      </div>
      <div id="search-results"></div>`;
    const input = document.getElementById('search-input');
    input.value = query;
    input.addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => change(input.value, e.isComposing), 160); });
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') { input.value = ''; change(''); }
      if (e.key === 'Enter') { clearTimeout(timer); change(input.value); input.blur(); } // スマホでは、キーボードを閉じて結果を見せる
    });
    App.show('search');
    paint();
    if (focus) input.focus();
  }
  function change(value, composing) {
    const q = value.trim();
    if (q === query || $view().hidden) return;
    // 日本語に変換している途中のひらがなで「見つかりません」を出さない
    if (composing && q && !['lesson', 'term', 'quiz'].some((k) => find(k, words(q)).length)) return;
    query = q;
    opened = new Set();
    Nav.replace(); // 1文字ごとに戻る先を増やさない
    Nav.at(place(), '検索');
    paint();
  }

  function group(kind, title, unit, list, row) {
    if (!list.length) return '';
    const first = opened.has(kind) ? list.length : FIRST[kind];
    const rest = list.length - first;
    return `
      <section class="sr-group" data-group="${kind}">
        <h3 class="search-head">${title}<span>${list.length}${unit}</span></h3>
        ${list.slice(0, first).map(row).join('')}
        ${rest > 0 ? `<button class="sr-more" data-more="${kind}">ほか${rest}${unit}も見る</button>` : ''}
      </section>`;
  }
  const partName = (id) => (AP.parts.find((p) => p.id === id) || {}).name || '';

  function paint() {
    const box = document.getElementById('search-results');
    const ws = words(query);
    if (!ws.length) {
      box.innerHTML = `
        <div class="sr-start">
          <p>教材・用語・公式・午後演習・問題を、まとめて探せます。空白で区切ると、両方の言葉を含むものにしぼれます。</p>
          <div class="chip-row">${EXAMPLES.map((x) => `<button class="chip" data-try="${esc(x)}">${esc(x)}</button>`).join('')}</div>
        </div>`;
      box.querySelectorAll('[data-try]').forEach((b) => b.addEventListener('click', () => { document.getElementById('search-input').value = b.dataset.try; change(b.dataset.try); }));
      return;
    }
    const pages = find('page', ws), lessons = find('lesson', ws), formulas = find('formula', ws), cases = find('case', ws), quiz = find('quiz', ws);
    const allTerms = find('term', ws), exact = allTerms.filter((x) => isExact(x.t, query)), terms = allTerms.filter((x) => !exact.includes(x));
    const total = pages.length + lessons.length + allTerms.length + formulas.length + cases.length + quiz.length;
    if (!total) {
      box.innerHTML = `<p class="search-empty" role="status">「${esc(query)}」は見つかりませんでした。短い言葉や、別の言い方で試してみてください。</p>`;
      return;
    }
    const termRow = ({ t }) => `<div class="search-term"><b>${mark(t.term, ws)}</b><span>${mark(t.def, ws)}</span></div>`;
    // 名前がぴったり合った用語には、取り違えやすい用語と並べた表への道も出す
    const exactRow = ({ t }) => { const g = Pairs.of(t.term); return termRow({ t }) + (g ? `<p class="sr-pair"><button class="btn-mini" data-pair="${g.id}">似た用語とくらべる →</button></p>` : ''); };
    const wrong = new Set(Store.wrongIds());
    const nWrong = quiz.filter((x) => wrong.has(x.q.qid)).length, nNew = quiz.filter((x) => !Store.lastSeen(x.q.qid)).length;
    const notes = [nWrong ? `間違えたまま ${nWrong}問` : '', nNew ? `まだ解いていない ${nNew}問` : ''].filter(Boolean).join(' ・ ');
    // 画面の名前で探しているときは先頭に、説明の言葉が当てはまっただけのときは最後に出す
    const byName = pages.some((x) => ws.every((w) => has(x.head, w))) || !lessons.length;
    const pageRows = group('page', '画面', '件', pages, ({ p }) => `
        <button class="search-hit" data-page="${PAGES.indexOf(p)}">
          <span class="sh-head">${mark(p.title, ws)}</span>
          <span class="sh-text">${mark(p.d, ws)}</span>
        </button>`);
    box.innerHTML = `
      <p class="sr-count" role="status">「${esc(query)}」 ${[['教材', lessons, '件'], ['用語', allTerms, '件'], ['公式', formulas, '件'], ['午後演習', cases, '題'], ['問題', quiz, '問'], ['画面', pages, '件']]
        .filter((x) => x[1].length).map((x) => `${x[0]} ${x[1].length}${x[2]}`).join(' ・ ')}</p>
      ${exact.length ? `<section class="sr-group is-exact" data-group="exact">${exact.map(exactRow).join('')}</section>` : ''}
      ${quiz.length ? `
      <section class="sr-group sr-quiz" data-group="quiz">
        <span class="sr-quiz-main"><b>この言葉が出てくる問題 ${quiz.length}問</b>${notes ? `<small>${notes}</small>` : ''}</span>
        <button class="btn-mini" id="sr-quiz-go">${Math.min(QUIZ_MAX, quiz.length)}問解く →</button>
      </section>` : ''}
      ${byName ? pageRows : ''}
      ${group('lesson', '教材', '件', lessons, (x) => `
        <button class="search-hit" data-unit="${x.unit.id}" data-sec="${x.i}">
          <span class="sh-where">${Field.label(x.partId)} › ${esc(x.unit.title)}</span>
          <span class="sh-head">${mark(x.sec.h, ws)}</span>
          <span class="sh-text">${excerpt(x.lines, ws)}</span>
        </button>`)}
      ${group('formula', '公式', '件', formulas, ({ f }) => `
        <div class="search-term sr-formula"><b>${mark(f.name, ws)}${f.drill ? `<button class="btn-mini" data-drill="${f.drill}">ドリルで練習 →</button>` : ''}</b>
          <pre>${mark(f.f, ws)}</pre><span>${mark(f.note, ws)}</span><span class="sr-ex">例: ${mark(f.ex, ws)}</span></div>`)}
      ${group('term', '用語', '件', terms, termRow)}
      ${group('case', '午後演習', '題', cases, (x) => `
        <button class="search-hit" ${x.big ? 'data-paper' : 'data-case'}="${x.id}">
          <span class="sh-where">${mark(x.where, ws)}</span>
          <span class="sh-head">${mark(x.title, ws)}</span>
          <span class="sh-text">${excerpt(x.lines, ws)}</span>
        </button>`)}
      ${byName ? '' : pageRows}`;
    box.querySelectorAll('[data-more]').forEach((b) => b.addEventListener('click', () => { opened.add(b.dataset.more); paint(); }));
    box.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); PAGES[b.dataset.page].go(); }));
    box.querySelectorAll('[data-pair]').forEach((b) => b.addEventListener('click', memo('pairs', b.dataset.pair)));
    box.querySelectorAll('[data-unit]').forEach((b) => b.addEventListener('click', () => Course.openLesson(b.dataset.unit, Number(b.dataset.sec))));
    box.querySelectorAll('[data-case]').forEach((b) => b.addEventListener('click', () => { App.navigate('practice'); Afternoon.start(b.dataset.case); }));
    box.querySelectorAll('[data-paper]').forEach((b) => b.addEventListener('click', () => { App.navigate('practice'); Paper.start(b.dataset.paper); }));
    box.querySelectorAll('[data-drill]').forEach((b) => b.addEventListener('click', () => { App.navigate('practice'); Drill.render(b.dataset.drill); }));
    const go = document.getElementById('sr-quiz-go');
    if (go) go.addEventListener('click', () => Quiz.open('search', query));
  }

  // 検索した言葉が出てくる問題を解く。その言葉を問う問題 → 間違えたまま → まだ解いていない → 前に解いてから長い の順に選ぶ
  Quiz.register('search', (q, questions) => {
    const pick = () => {
      const ws = words(q), wrong = new Set(Store.wrongIds());
      return find('quiz', ws).map((x) => ({
        q: x.q, main: ws.every((w) => has(x.head, w)) ? 0 : 1, rank: wrong.has(x.q.qid) ? 0 : 1, seen: Store.lastSeen(x.q.qid),
      })).sort((a, b) => a.main - b.main || a.rank - b.rank || a.seen - b.seen).slice(0, QUIZ_MAX).map((x) => x.q);
    };
    return {
      title: `「${q}」の問題`,
      questions: questions || Quiz.shuffle(pick()),
      resume: { kind: 'search', arg: q },
      mode: 'practice',
      passRate: 0.8,
      backLabel: '検索に戻る',
      onBack: () => open(q),
      resultNote: (r) => (r.pass ? 'よく理解できています。' : '間違えた問題は、教材と解説を確かめてから解き直しましょう。'),
      onFinish: (r) => Store.addHistory({ kind: '検索から演習', label: `「${q}」${r.total}問`, score: r.score, total: r.total, pass: r.pass }),
    };
  });

  return { open };
})();
