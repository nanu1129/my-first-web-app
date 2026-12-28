// 科目Bの長文(本番サイズの問題。1問30分)と、科目Bの模試(問1 + 選んだ4問・150分)。
// 問題文と、すべての設問の解答欄を出しておき、解き終えてからまとめて採点する。
// 選択・数値・語句は自動で、記述は解答例と比べて自分で採点する。答えの根拠になる文は、本文に色を付けて示す
const Paper = (() => {
  const KEYS = [...'アイウエオカキクケコサシ'];
  const MOCK = 'mock', MINS = 30, MOCK_MINS = 150, PASS = 60;
  const GRADES = [
    { v: 1, label: 'できた(○)', cls: 'ok' },
    { v: 0.5, label: '一部できた(△)', cls: 'mid' },
    { v: 0, label: 'できなかった(×)', cls: 'ng' },
  ];
  const all = () => AP.papers || [];
  const byId = (id) => all().find((p) => p.id === id);
  const fieldOf = (p) => (AP.pmFields || []).find((f) => f.id === p.fieldId) || { no: 99, name: '' };

  // いま開いているもの。key: 問題のid(模試は 'mock'、解き直しは id + 印)/ ids: 解く問題 / cur: 表示中の問題(idsの番号)
  // only: 解き直す解答欄の番号(できなかったところだけの解き直しのとき)
  // ans・marks: 問題のid → 解答欄ごとの答えと、採点(1・0.5・0。まだなら null)
  // stage: solve(解いている)→ grade(採点している)→ done(採点済み。答案を見直せる)
  let s = null;
  let side = 'text';  // せまい画面で出している側: text(問題文)/ sheet(設問)
  let ys = {};        // せまい画面で、それぞれの側の読んでいた位置
  let ev = null;      // 本文に色を付けている根拠(解答欄の番号)
  const isMock = () => s.key === MOCK;
  const paper = () => byId(s.ids[s.cur]);
  const minsOf = (x) => (x.key === MOCK ? MOCK_MINS : x.only ? Redo.minsOf(x.ids[0], x.only.length) : MINS); // 制限時間・目安の時間
  const limitMs = () => minsOf(s) * 60000;
  const view = () => document.getElementById(isMock() ? 'view-exam' : 'view-practice');
  const isWide = () => window.matchMedia('(min-width: 1100px)').matches;

  function esc(t) {
    const div = document.createElement('div');
    div.textContent = t;
    return div.innerHTML;
  }
  const len = (t) => [...(t || '')].length;
  const fmtScore = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  const comma = (n) => { const [a, b] = String(n).split('.'); return a.replace(/\B(?=(\d{3})+$)/g, ',') + (b ? `.${b}` : ''); };

  // ---------- 解答欄 ----------
  // 設問(sets)→ (1)(2)…(subs)→ 解答欄(items)を、1つずつに分けて並べる
  function slots(p) {
    return p.sets.flatMap((set, i) => set.subs.flatMap((sub, j) => sub.items.map((it, k) => ({
      key: `${i}-${j}-${k}`, it, sub,
      type: sub.group ? 'choice' : it.model ? 'write' : it.num !== undefined ? 'num' : 'word',
      label: `設問${i + 1}${set.subs.length > 1 ? `(${j + 1})` : ''}${it.k || it.label ? ` ${it.k || it.label}` : ''}`,
    }))));
  }
  // 答える解答欄(解き直しでは、前にできなかったところだけ)
  const askedOf = (p, st) => { const o = (st || s).only; return o ? slots(p).filter((x) => o.includes(x.key)) : slots(p); };
  const ansOf = (p, x) => ((s.ans[p.id] || {})[x.key]);
  const filled = (v) => v !== undefined && v !== null && String(v).trim() !== '';
  const answered = (p, ans) => slots(p).filter((x) => filled(((ans || s.ans)[p.id] || {})[x.key])).length;

  // 答え合わせ: 全角・半角、空白、記号の書き方の違いは、間違いにしない
  const plain = (t) => String(t === undefined || t === null ? '' : t).normalize('NFKC').toLowerCase()
    .replace(/[\s、。;]/g, '').replace(/[−–—‐]/g, '-').replace(/≦|<=/g, '≤').replace(/≧|>=/g, '≥').replace(/!=|<>/g, '≠')
    .replace(/×/g, '*').replace(/÷/g, '/').replace(/<-/g, '←').replace(/[’‘]/g, "'");
  function number(t) {
    const m = String(t === undefined || t === null ? '' : t).normalize('NFKC').replace(/[,\s]/g, '').replace(/[−–—]/g, '-').match(/-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : NaN;
  }
  // 自動の採点。記述は、書いてあれば自分で採点するので null
  function judge(x, v) {
    if (!filled(v)) return 0;
    if (x.type === 'write') return null;
    if (x.type === 'choice') return Number(v) === x.it.answer ? 1 : 0;
    if (x.type === 'num') return Math.abs(number(v) - x.it.num) < 1e-9 ? 1 : 0;
    return x.it.accept.some((a) => plain(a) === plain(v)) ? 1 : 0;
  }
  const rightOf = (x) => (x.type === 'choice' ? `${KEYS[x.it.answer]} ${x.sub.group[x.it.answer]}`
    : x.type === 'num' ? `${comma(x.it.num)}${x.it.unit || ''}` : x.type === 'word' ? x.it.accept[0] : x.it.model);
  const mineOf = (x, v) => (!filled(v) ? '(未解答)' : x.type === 'choice' ? `${KEYS[v]} ${x.sub.group[v]}` : x.type === 'num' ? `${String(v).trim()}${x.it.unit || ''}` : String(v).trim());
  const marksOf = (id) => s.marks[id] || {};
  const fullOf = (p) => askedOf(p).reduce((n, x) => n + x.it.pts, 0);
  const scoreOf = (p) => askedOf(p).reduce((n, x) => n + x.it.pts * (marksOf(p.id)[x.key] || 0), 0);
  const pctOf = (p) => Math.round((scoreOf(p) / fullOf(p)) * 100);
  const todoOf = (p) => askedOf(p).filter((x) => marksOf(p.id)[x.key] === null).length;
  const missOf = (p) => askedOf(p).filter((x) => marksOf(p.id)[x.key] < 1);
  const sum = (f) => s.ids.reduce((n, id) => n + f(byId(id)), 0);

  // ---------- 途中経過と、採点した答案(この端末にだけ保存する) ----------
  const SAVE_KEY = 'ap-paper-progress';
  const stamp = (ids) => JSON.stringify(ids.map((id) => (byId(id) || {}).sets)).split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 0);
  function readSaved() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function writeSaved(o) {
    try {
      if (Object.keys(o).length) localStorage.setItem(SAVE_KEY, JSON.stringify(o));
      else localStorage.removeItem(SAVE_KEY);
    } catch (e) { /* 保存できない環境では、途中からの再開と、答案の見直しはできない */ }
  }
  // 解き始めたばかりで何も答えていないものは残さない
  function save() {
    if (!s) return;
    if (s.stage === 'solve') {
      if (!s.ids.some((id) => answered(byId(id)))) return;
      if (clock.running()) s.ms = clock.ms();
    }
    const o = readSaved();
    o[s.key] = Object.assign({}, s, { at: Date.now(), h: stamp(s.ids) });
    writeSaved(o);
  }
  function drop(key) {
    Tools.clearMemo(`paper-${key}`);
    const o = readSaved();
    delete o[key];
    writeSaved(o);
    if (s && s.key === key) s = null;
  }
  function clear() {
    writeSaved({});
    s = null;
  }
  // 残してある答案。設問が変わったもの・ほかの端末で先に終えた解き直しは使わない
  function savedOf(key) {
    const x = readSaved()[key];
    if (!x || !Array.isArray(x.ids) || !x.ids.length || !x.ids.every(byId) || x.h !== stamp(x.ids)) return null;
    if (Redo.is(key) && x.stage !== 'done' && String(x.only) !== String(Redo.keysOf(x.ids[0]))) return null;
    return x;
  }
  // 途中になっているもの(ホームの「途中でやめた問題」に出す)
  function partials() {
    if (solving()) save(); // ホームは、開いている問題を閉じる前に描かれる。残り時間がずれないように、先に保存しておく
    return Object.keys(readSaved()).map(savedOf).filter((x) => x && x.stage !== 'done').map((x) => {
      const n = x.ids.reduce((k, id) => k + askedOf(byId(id), x).length, 0), done = x.ids.reduce((k, id) => k + answered(byId(id), x.ans), 0);
      const mock = x.key === MOCK, left = Math.max(0, Math.ceil((minsOf(x) * 60000 - x.ms) / 60000));
      return { id: x.key, at: x.at, stage: x.stage, answered: done, total: n, left, title: mock ? '科目Bの模試' : `${x.only ? '科目Bの解き直し' : '科目Bの長文'}: ${byId(x.ids[0]).title}`,
        sub: x.stage === 'grade' ? '自己採点の途中' : `${n}か所中 ${done}か所まで解答${left ? ` ・ 残り 約${left}分` : ''}` };
    }).sort((a, b) => b.at - a.at);
  }

  // ---------- 時計(アプリを離れている間は止まる) ----------
  let beat = 0;
  const clock = Clock.create((ms) => {
    const el = document.getElementById('paper-clock');
    if (!el || !s || s.stage !== 'solve') { save(); return false; } // 別の画面へ移った
    if (isMock() && ms >= limitMs()) { toGrade(true); return true; }
    paintClock(el, ms);
    if ((beat += 1) % 15 === 0) save();
    return true;
  });
  function paintClock(el, ms) {
    const left = limitMs() - ms;
    el.textContent = left >= 0 ? `残り ${Clock.fmt(left + 999)}` : `${minsOf(s)}分を過ぎました +${Clock.fmt(-left)}`;
    el.classList.toggle('is-late', left < (isMock() ? 10 : 5) * 60000);
  }
  // 別の画面へ移るとき: 続きを保存して、時計を止める(問題は、実践と模試の2か所に開くので、前の画面を残さない)
  function leave() {
    if (solving()) save();
    clock.stop();
    if (isOpen()) document.getElementById('paper').remove();
  }
  const isOpen = () => !!document.getElementById('paper');
  const solving = () => !!s && s.stage === 'solve' && clock.running(); // 離れたあとは false(「最後に解いた時刻」を書き換えない)
  window.addEventListener('pagehide', () => { if (solving()) save(); });

  // ---------- 本文 ----------
  // [[a]] = 空欄、__①…__ = 下線。marks: 色を付ける文(本文の文字のまま)
  const ON = '\u0001', OFF = '\u0002';
  function rich(raw, marks, fill) {
    let t = raw;
    (marks || []).forEach((m) => { const i = t.indexOf(m); if (i >= 0) t = t.slice(0, i) + ON + m + OFF + t.slice(i + m.length); });
    return esc(t).replace(/[表図]\d+|\d+月\d+日/g, '<span class="nb">$&</span>') // 「表1」「12月3日」の途中では改行しない
      .replace(/\[\[(.+?)\]\]/g, (_, k) => `<button type="button" class="pq-blank" data-at="${k}" data-blank="${k}">${k}${fill && fill[k] ? `<i>${esc(fill[k])}</i>` : ''}</button>`)
      .replace(/__([\s\S]+?)__/g, (_, x) => { const n = /^\u0001?([①-⑨])/.exec(x); return `<u${n ? ` data-at="${n[1]}"` : ''}>${x}</u>`; })
      .replace(new RegExp(ON, 'g'), '<mark class="pq-ev">').replace(new RegExp(OFF, 'g'), '</mark>');
  }
  const capAt = (cap) => { const m = /^(表|図)\d+/.exec(cap || ''); return m ? ` data-at="${m[0]}"` : ''; };
  function block(b, rt) {
    if (typeof b === 'string') return `<p class="case-text">${rt(b)}</p>`;
    if (b.h) return `<h3 class="pq-h">〔${esc(b.h)}〕</h3>`;
    if (b.list) return `<ul class="pq-list">${b.list.map((x) => `<li>${rt(x)}</li>`).join('')}</ul>`;
    if (b.note) return `<p class="pq-note">${rt(b.note)}</p>`;
    if (b.table) {
      const t = b.table, many = t.head.length > 3, isNum = (c) => /^(−?[\d,]+(\.\d+)?%?|∞|\[\[.+\]\])$/.test(c);
      // 数だけが並ぶ列は、見出しごと右にそろえる(左端の列は番号などの見出しなので、そのまま)
      const num = t.head.map((_, j) => j > 0 && t.rows.every((r) => isNum(r[j])) && t.rows.some((r) => /^(−?\d|∞)/.test(r[j])));
      // 短い見出しや「45,000円」などは、せまい画面でも途中で折り返さない
      const short = (c, max) => !c.includes('[[') && (len(c) <= max || /^[\d,.]+[^\d\s]{1,8}$/.test(c));
      const cls = (c, j, max) => { const k = [num[j] ? 'num' : '', short(c, max) ? 'nw' : ''].filter(Boolean).join(' '); return k ? ` class="${k}"` : ''; };
      return `
        <div class="pq-fig"${capAt(t.cap)}>
          <p class="pq-cap">${rt(t.cap)}</p>
          <div class="lesson-table-wrap"><table class="lesson-table pq-table${many ? ' is-many' : ''}">
            <thead><tr>${t.head.map((h, j) => `<th${cls(h, j, t.head.length > 5 ? 4 : 6)}>${rt(h).replace(/(\w)\[/g, '$1<wbr>[')}</th>`).join('')}</tr></thead>
            <tbody>${t.rows.map((r) => `<tr>${r.map((c, j) => `<td${cls(c, j, 5)}>${rt(c)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table></div>
          ${t.note ? `<p class="pq-note">${rt(t.note)}</p>` : ''}
        </div>`;
    }
    if (b.code) {
      const lines = b.code.split('\n').map((l) => `<span class="cl" style="--ind:${l.match(/^ */)[0].length}">${rt(l) || '&nbsp;'}</span>`);
      return `<div class="pq-fig"${capAt(b.cap)}><pre class="case-code">${lines.join('')}</pre><p class="pq-cap is-under">${rt(b.cap)}</p></div>`;
    }
    return `<div class="pq-fig is-art"${capAt(b.cap)}>${ArtPlayer.ZOOM}<div class="pq-svg">${b.fig(ArtKit)}</div>${ArtPlayer.PAN}<p class="pq-cap is-under">${rt(b.cap)}</p></div>`;
  }
  function textHtml() {
    const p = paper(), f = fieldOf(p), x = ev && slots(p).find((y) => y.key === ev);
    // 採点のあとは、空欄に正解を入れて読めるようにする(解き直しでは、できていた空欄に、はじめから入れておく)
    const hide = s.stage === 'solve' ? askedOf(p).map((y) => y.key) : [];
    const fill = Object.fromEntries(slots(p).filter((y) => y.it.k && !hide.includes(y.key))
      .map((y) => [y.it.k, y.type === 'choice' ? y.sub.group[y.it.answer] : y.type === 'num' ? comma(y.it.num) : rightOf(y)])); // 数値の単位は、本文のほうに書いてある
    const rt = (t) => rich(t, x && x.it.ev, fill);
    return `
      <span class="lesson-part-tag">問${f.no} ${esc(f.name)}</span>
      <h2 class="lesson-title pq-title">${esc(p.title)}</h2>
      <p class="case-intro">${esc(p.intro)}</p>
      ${p.body.map((b) => block(b, rt)).join('')}`;
  }

  function paintText() {
    const el = document.getElementById('paper-text');
    el.innerHTML = textHtml();
    el.querySelectorAll('.pq-fig.is-art').forEach((f) => {
      f.querySelector('svg.art-svg').setAttribute('aria-label', f.querySelector('.pq-cap').textContent);
      ArtPlayer.bindZoom(f, f.querySelector('.pq-svg'));
    });
  }

  // ---------- 設問と解答欄 ----------
  // 設問の文に出てくる「下線①」「表1」「図2」「空欄a」は、押すと本文のその場所を開く
  const linked = (t) => esc(t).replace(/下線([①-⑨])|(表\d+|図\d+)|\[\[(.+?)\]\]/g, (m, line, cap, k) =>
    `<button type="button" class="pq-jump${k ? ' is-blank' : ''}" data-to="${line || cap || k}">${k || m}</button>`);
  const isLong = (sub) => sub.items.length === 1 && !sub.items[0].k && sub.group.some((g) => len(g) > 16);
  function groupHtml(sub) {
    return `<div class="pq-group"><p>解答群</p><ul>${sub.group.map((g, i) => `<li><b>${KEYS[i]}</b><span>${esc(g)}</span></li>`).join('')}</ul></div>`;
  }
  function field(p, x) {
    const v = ansOf(p, x), id = `pq-${x.key}`, name = `aria-label="${x.label}の解答"`;
    if (x.type === 'choice' && isLong(x.sub)) {
      return `<div class="choices" role="group" ${name}>${x.sub.group.map((g, i) => `
        <button type="button" class="choice ${v === i ? 'is-picked' : ''}" data-pick="${i}" data-key="${x.key}" aria-pressed="${v === i}"><span class="choice-key">${KEYS[i]}</span><span>${esc(g)}</span></button>`).join('')}</div>`;
    }
    if (x.type === 'choice') {
      return `<select id="${id}" class="pq-input" data-key="${x.key}" ${name}><option value="">選ぶ</option>${x.sub.group.map((g, i) => `<option value="${i}" ${v === i ? 'selected' : ''}>${KEYS[i]} ${esc(g)}</option>`).join('')}</select>`;
    }
    if (x.type === 'write') {
      return `
        <textarea id="${id}" class="write-input pq-input" rows="${x.it.limit > 30 ? 3 : 2}" data-key="${x.key}" ${name}>${esc(v || '')}</textarea>
        <span class="write-count ${len(v) > x.it.limit ? 'over' : ''}" data-count="${x.key}">${len(v)} / ${x.it.limit}字</span>`;
    }
    return `<input id="${id}" class="pq-input${x.type === 'num' ? ' is-num' : ''}${x.it.code ? ' is-code' : ''}" data-key="${x.key}" ${name} type="text" ${x.type === 'num' ? 'inputmode="decimal"' : ''}
      autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(v || '').replace(/"/g, '&quot;')}">${x.it.unit ? `<span class="pq-unit">${esc(x.it.unit)}</span>` : ''}`;
  }
  function setsHtml(cell) {
    const p = paper(), list = askedOf(p);
    return p.sets.map((set, i) => (!list.some((x) => set.subs.includes(x.sub)) ? '' : `
      <section class="pq-set">
        <h3>設問${i + 1}${set.q ? `<span>${linked(set.q)}</span>` : ''}</h3>
        ${set.subs.map((sub, j) => {
          const xs = list.filter((x) => x.sub === sub);
          return !xs.length ? '' : `
            <div class="pq-sub">
              <p class="pq-ask">${set.subs.length > 1 ? `<b>(${j + 1})</b> ` : ''}${linked(sub.ask)}<small>${xs.length > 1 ? `各${xs[0].it.pts}点` : `${xs[0].it.pts}点`}</small></p>
              ${sub.group && !isLong(sub) ? groupHtml(sub) : ''}
              ${xs.map((x) => cell(p, x)).join('')}
            </div>`;
        }).join('')}
      </section>`)).join('');
  }
  const kLabel = (x) => (x.it.k ? `<button type="button" class="pq-jump is-blank" data-to="${x.it.k}" aria-label="本文の空欄${x.it.k}を見る">${x.it.k}</button>` : x.it.label ? `<b class="pq-label">${x.it.label}</b>` : '');
  const solveCell = (p, x) => `<div class="pq-item is-${x.type}">${kLabel(x)}<div class="pq-field">${field(p, x)}</div></div>`;

  function gradeCell(p, x) {
    const v = ansOf(p, x), m = marksOf(p.id)[x.key], cls = m === null ? 'todo' : m === 1 ? 'ok' : m > 0 ? 'mid' : 'ng';
    const mark = m === null ? '未採点' : m === 1 ? '○' : m > 0 ? '△' : '×';
    const write = x.type === 'write';
    const fix = x.type === 'word' && filled(v) && judge(x, v) === 0;
    return `
      <div class="pq-res is-${cls}">
        <p class="pq-res-head">${kLabel(x)}<b class="pq-mark">${mark}</b><span>${m === null ? `自分で採点(${x.it.pts}点)` : `${fmtScore(x.it.pts * m)} / ${x.it.pts}点`}</span></p>
        <p class="pq-mine"><small>自分の解答</small>${esc(mineOf(x, v))}</p>
        ${write && filled(v) ? Write.checkBox({ q: x.sub.ask, limit: x.it.limit }, v) : ''}
        <p class="pq-right"><small>${write ? '解答例' : '正解'}</small>${esc(rightOf(x))}</p>
        ${write ? `<div class="kw-list">${x.it.keywords.map((k) => `<span class="kw ${filled(v) && v.includes(k) ? 'hit' : ''}">${filled(v) && v.includes(k) ? '含む: ' : ''}${esc(k)}</span>`).join('')}</div>` : ''}
        <p class="pq-exp">${esc(x.it.exp)}</p>
        <button type="button" class="btn-text pq-evbtn" data-ev="${x.key}">根拠を本文で見る</button>
        ${fix ? `<button type="button" class="btn-text" data-fix="${x.key}">${m ? '× に戻す' : '書き方の違いだけなら ○ にする'}</button>` : ''}
        ${Hands.slot(`${p.id}:${x.key}`)}
        ${write && filled(v) ? `<div class="grade-btns" role="group" aria-label="${x.label}の自己採点">${GRADES.map((g) => `<button type="button" class="grade-btn ${g.cls}${m === g.v ? ' is-on' : ''}" data-grade="${g.v}" data-key="${x.key}" aria-pressed="${m === g.v}">${g.label}</button>`).join('')}</div>` : ''}
      </div>`;
  }

  // ---------- 画面 ----------
  function tabsHtml() {
    return `<div class="pq-tabs" role="group" aria-label="問題の切り替え">${s.ids.map((id, i) => {
      const p = byId(id), n = slots(p).length, a = answered(p);
      const sub = s.stage === 'solve' ? `${a}/${n}` : todoOf(p) ? `未採点 ${todoOf(p)}` : `${fmtScore(scoreOf(p))}点`;
      return `<button type="button" data-no="${i}" class="${i === s.cur ? 'is-on' : ''}" aria-pressed="${i === s.cur}"><b>問${fieldOf(p).no}</b><small>${sub}</small></button>`;
    }).join('')}</div>`;
  }
  // 採点のまとめ(すべて採点し終えたら、結果と次にすること)
  function summaryHtml() {
    if (s.stage === 'solve') return s.only ? '<p class="pq-only">前にできなかったところだけを出しています。できていた空欄には、本文に答えを入れてあります。</p>' : '';
    const left = sum(todoOf), pts = sum(scoreOf), full = sum(fullOf), pct = Math.round((pts / full) * 100), pass = pct >= PASS;
    const late = s.timeup ? `<p class="pq-sum-note">${MOCK_MINS}分がたったので、ここまでの解答で採点しています。</p>` : '';
    if (left) {
      return `
        <div class="pq-sum">${late}
          <p class="pq-sum-score"><b>${fmtScore(pts)}</b> / ${full}点 <span>自分で採点するところが、あと${left}か所</span></p>
          <p class="pq-sum-note">記述は、解答例と同じ内容が書けていれば○です。言葉づかいの違いは気にしなくてかまいません。</p>
        </div>`;
    }
    const over = s.ms - limitMs();
    const again = isMock() ? (s.ids.some((id) => missOf(byId(id)).length) ? '×と△のところは、日をあけて「今日やること」に1題ずつ出ます。' : '') : missOf(paper()).length ? Redo.note(s.ids[0]) : '';
    if (s.only) {
      const n = askedOf(paper()).length, ng = missOf(paper()).length;
      return `
        <div class="pq-sum is-done ${ng ? '' : 'is-pass'}">
          <p class="pq-sum-score"><b>${n - ng}</b> / ${n}か所 できた <span>${ng ? `あと${ng}か所` : 'できなかったところが、すべて解けるようになりました'}</span></p>
          ${again ? `<p class="pq-sum-note">${again}</p>` : ''}
          <div class="btn-row"><button type="button" class="btn btn-primary" id="paper-menu">一覧へ戻る</button></div>
        </div>`;
    }
    return `
      <div class="pq-sum is-done ${pass ? 'is-pass' : ''}">${late}
        <p class="pq-sum-score"><b>${fmtScore(pts)}</b> / ${full}点(${pct}%) <span>${pass ? '合格ライン(60%)を超えました' : '合格ラインは60%です'}</span></p>
        <p class="pq-sum-note">かかった時間 ${Clock.duration(s.ms)}(${isMock() ? `制限 ${MOCK_MINS}分` : `目安 ${MINS}分${over > 60000 ? `。あと${Math.ceil(over / 60000)}分ほど速く読めると、本番の時間に収まります` : ''}`})</p>
        ${pass ? '' : '<p class="pq-sum-note">×と△のところは「根拠を本文で見る」で、答えのもとになる文を確かめましょう。</p>'}
        ${again ? `<p class="pq-sum-note">${again}</p>` : ''}
        <div class="btn-row">
          <button type="button" class="btn btn-primary" id="paper-menu">${isMock() ? '模試のページへ' : '一覧へ戻る'}</button>
          ${isMock() ? '' : '<button type="button" class="btn btn-ghost" id="paper-retry">もう一度解く</button>'}
        </div>
      </div>`;
  }
  // 設問の終わりに置くボタン。模試では、次の問題へ進むほうを目立たせる(途中で試験を終えないように)
  function endHtml() {
    const to = (i, what) => (i === undefined ? '' : `<button type="button" class="btn btn-primary" data-no="${i}">次は 問${fieldOf(byId(s.ids[i])).no}${what} →</button>`);
    const after = s.ids.map((_, i) => i).filter((i) => i > s.cur);
    if (s.stage === 'solve') {
      return `<div class="pq-end"><button type="button" class="btn ${after.length ? 'btn-ghost' : 'btn-primary'}" id="paper-end">${isMock() ? '試験を終えて採点する' : '解答を終えて採点する'}</button>${to(after[0], ' へ')}</div>`;
    }
    // 採点中は、まだ採点の残っている問題へ(後ろの問題から順に、なければ前の問題も)
    const todo = after.concat(s.ids.map((_, i) => i).filter((i) => i < s.cur)).find((i) => todoOf(byId(s.ids[i])));
    const btn = todo !== undefined ? to(todo, ' の採点へ') : to(after[0], ' の解説へ');
    return `${btn ? `<div class="pq-end">${btn}</div>` : ''}${s.stage === 'done' ? NextUp.html('見直したら、') : ''}`;
  }
  const sheetHtml = () => `${summaryHtml()}${setsHtml(s.stage === 'solve' ? solveCell : gradeCell)}${endHtml()}`;
  function sidesHtml() {
    const p = paper(), sheet = s.stage === 'solve' ? `設問 <small>${answered(p)}/${askedOf(p).length}</small>` : ev && side === 'text' ? '← 解説に戻る' : '採点と解説';
    return `<button type="button" data-side="text" aria-pressed="${side === 'text'}">問題文</button><button type="button" data-side="sheet" aria-pressed="${side === 'sheet'}">${sheet}</button>`;
  }

  function paint() {
    const p = paper();
    view().innerHTML = `
      <div class="pq${isMock() ? ' is-mock' : ''}${s.stage === 'solve' ? '' : ' is-graded'}" id="paper" data-side="${side}">
        <div class="crumb pq-crumb"><button data-back>${isMock() ? '模擬試験' : '午後演習'}</button> › ${isMock() ? '科目Bの模試' : `${s.only ? '解き直し: ' : ''}${esc(p.title)}`}</div>
        <div class="pq-bar">
          ${isMock() ? tabsHtml() : ''}
          <div class="pq-bar-row">
            <div class="pq-sides" id="paper-sides" role="group" aria-label="問題文と設問の切り替え">${sidesHtml()}</div>
            <span class="pq-right">${s.stage === 'solve' ? Tools.buttons(['calc', 'memo'], `paper-${s.key}`) : ''}<span class="pq-clock" id="paper-clock" title="アプリを離れている間は止まります"></span></span>
          </div>
        </div>
        <article class="pq-text" id="paper-text"></article>
        <div class="pq-sheet" id="paper-sheet">${sheetHtml()}</div>
      </div>`;
    const el = document.getElementById('paper-clock');
    if (s.stage === 'solve') paintClock(el, clock.ms());
    else { el.textContent = ''; Tools.leave(); }
    paintText();
    bind();
  }
  const paintSides = () => { document.getElementById('paper-sides').innerHTML = sidesHtml(); };

  function bind() {
    const root = document.getElementById('paper'), p = paper();
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.closest('.hands')) return;
      const d = b.dataset;
      if (d.back !== undefined) back();
      else if (d.no !== undefined) go(Number(d.no));
      else if (d.side) turn(d.side);
      else if (d.to) jump(d.to);
      else if (d.blank) focusBlank(d.blank);
      else if (d.pick !== undefined) {
        set(d.key, Number(d.pick));
        b.parentNode.querySelectorAll('.choice').forEach((c) => { c.classList.toggle('is-picked', c === b); c.setAttribute('aria-pressed', c === b); });
      } else if (d.grade !== undefined) mark(d.key, Number(d.grade));
      else if (d.fix) mark(d.fix, marksOf(p.id)[d.fix] ? 0 : 1);
      else if (d.ev) evidence(d.ev);
      else if (b.id === 'paper-end') askEnd();
      else if (b.id === 'paper-menu') back();
      else if (b.id === 'paper-retry') start(s.key, true);
    });
    root.addEventListener('input', (e) => {
      const el = e.target, key = el.dataset.key;
      if (!key) return;
      set(key, el.tagName === 'SELECT' ? (el.value === '' ? undefined : Number(el.value)) : el.value);
      const c = root.querySelector(`[data-count="${key}"]`);
      if (c) {
        const n = len(el.value), max = slots(p).find((x) => x.key === key).it.limit;
        c.textContent = `${n} / ${max}字`;
        c.classList.toggle('over', n > max);
      }
    });
  }
  function set(key, v) {
    const id = paper().id;
    s.ans[id] = s.ans[id] || {};
    if (filled(v)) s.ans[id][key] = v; else delete s.ans[id][key];
    save();
    paintSides();
    const tab = document.querySelector(`.pq-tabs [data-no="${s.cur}"] small`);
    if (tab) tab.textContent = `${answered(paper())}/${slots(paper()).length}`;
  }

  // せまい画面で、問題文と設問を切り替える。それぞれの読んでいた位置に戻る
  function turn(to, keep) {
    const root = document.getElementById('paper');
    if (to !== side) {
      ys[side] = window.scrollY;
      side = to;
      root.dataset.side = to;
      if (!isWide() && !keep) window.scrollTo(0, ys[to] || 0);
    }
    paintSides();
  }
  // 本文(広い画面では左の欄、せまい画面では画面全体)で、その場所が見えるところまで動かす
  function reveal(el, flash) {
    if (!el) return;
    turn('text', true);
    const box = document.getElementById('paper-text'), top = el.getBoundingClientRect().top;
    if (isWide()) box.scrollTop += top - box.getBoundingClientRect().top - 90;
    else window.scrollTo(0, window.scrollY + top - document.querySelector('.pq-bar').getBoundingClientRect().bottom - 60);
    if (!flash) return;
    el.classList.add('is-flash');
    setTimeout(() => el.classList.remove('is-flash'), 1600);
  }
  const jump = (at) => reveal(document.querySelector(`#paper-text [data-at="${at}"]`), true);
  // 本文の空欄を押したら、その解答欄へ
  function focusBlank(k) {
    // (設問の文にも同じ空欄が出てくるので、解答欄のほうを探す)
    const row = [...document.querySelectorAll('#paper-sheet .pq-item, #paper-sheet .pq-res')].find((r) => r.querySelector(`[data-to="${k}"]`));
    if (!row) return;
    turn('sheet', true);
    row.scrollIntoView({ block: 'center' });
    row.classList.add('is-flash');
    setTimeout(() => row.classList.remove('is-flash'), 1600);
    const f = row.querySelector('.pq-input');
    if (f) f.focus({ preventScroll: true });
  }
  function evidence(key) {
    ev = key;
    paintText();
    reveal(document.querySelector('#paper-text .pq-ev'));
  }

  // 模試で、別の問題へ移る
  function go(n) {
    s.cur = n;
    ys = {};
    ev = null;
    side = s.stage === 'solve' ? 'text' : 'sheet';
    save();
    paint();
    window.scrollTo(0, 0);
  }

  // ---------- 採点 ----------
  function askEnd() {
    const left = sum((p) => askedOf(p).length) - sum((p) => answered(p));
    if (left && !confirm(`まだ答えていないところが${left}か所あります。このまま採点に進みますか?`)) return;
    toGrade(false);
  }
  function toGrade(timeup) {
    s.ms = clock.ms();
    clock.stop();
    s.stage = 'grade';
    s.timeup = timeup;
    s.marks = {};
    s.ids.forEach((id) => {
      const p = byId(id);
      s.marks[id] = Object.fromEntries(askedOf(p).map((x) => [x.key, judge(x, ansOf(p, x))]));
      for (let i = answered(p); i > 0; i--) Store.studyTick();
    });
    s.cur = 0;
    side = 'sheet';
    ys = {};
    ev = null;
    if (!sum(todoOf)) complete();
    save();
    paint();
    window.scrollTo(0, 0);
  }
  function mark(key, v) {
    const p = paper();
    s.marks[p.id][key] = v;
    const wasDone = s.stage === 'done', left = sum(todoOf);
    if (wasDone) {
      if (!s.only) Store.setCaseResult(p.id, pctOf(p), pctOf(p) >= PASS);
      keepMock();
      // できなかったところの印も、直したところだけ合わせる(このあとに解き直した結果は、そのまま)
      const m = Store.missOf(p.id) || {}, k = Object.assign({}, m.k);
      if (v < 1) k[key] = v; else delete k[key];
      Store.setMiss(p.id, k, m.at);
    } else if (!left) complete();
    save();
    const y = window.scrollY, sheet = document.getElementById('paper-sheet');
    Hands.keep(sheet, () => { sheet.innerHTML = sheetHtml(); });
    if (isMock()) document.querySelector('.pq-tabs').outerHTML = tabsHtml();
    // 採点し終えたら、結果が見えるところへ
    window.scrollTo(0, !wasDone && s.stage === 'done' ? 0 : y);
  }
  function complete() {
    s.stage = 'done';
    s.doneAt = Date.now();
    s.ids.forEach((id) => {
      const p = byId(id);
      if (!s.only) Store.setCaseResult(id, pctOf(p), pctOf(p) >= PASS);
      Store.setMiss(id, Object.fromEntries(missOf(p).map((x) => [x.key, marksOf(id)[x.key]]))); // できなかったところは、日をあけてもう一度出す
    });
    if (s.only) {
      const n = askedOf(paper()).length, ng = missOf(paper()).length;
      Store.logAct('redo');
      Store.addHistory({ kind: '科目Bの解き直し', label: paper().title, score: n - ng, total: n, pass: !ng });
      return;
    }
    Store.logAct('paper', s.ids.length);
    keepMock();
    const score = sum(scoreOf), total = sum(fullOf), pass = score / total >= PASS / 100;
    Store.addHistory({ kind: isMock() ? '科目Bの模試' : '科目Bの長文', label: isMock() ? s.ids.map((id) => `問${fieldOf(byId(id)).no}`).join('・') : paper().title, score, total, pass });
  }
  // 模試の点数は、学習の記録として残す(計画と、ほかの端末の模試タブで使う)。答案は、解いた端末にだけ残る
  function keepMock() {
    if (isMock()) Store.setPref('pmMock', { at: s.doneAt, score: sum(scoreOf), total: sum(fullOf) });
  }

  // ---------- 始める・再開する ----------
  function open(x) {
    s = x;
    side = s.stage === 'solve' ? 'text' : 'sheet';
    ys = {};
    ev = null;
    if (isMock()) Nav.at('exam/b', '科目Bの模試'); else Nav.at(`practice/paper/${s.key}`, `${s.only ? '解き直し: ' : ''}${paper().title}`);
    if (s.stage === 'solve') clock.start(s.ms); else clock.stop();
    paint();
    window.scrollTo(0, 0);
  }
  const fresh = (key, ids) => ({ key, ids, cur: 0, ans: {}, marks: {}, ms: 0, stage: 'solve' });
  // 途中・採点済みの答案があれば、それを開く(again を渡すと、はじめから)。開けないときは false。
  // 解き直しは、採点済みなら、残っているところをまた新しく解く(reload: 読み込み直したときは、見ていた答案に戻る)
  function start(key, again, reload) {
    const id = Redo.idOf(key), only = Redo.is(key) ? Redo.keysOf(id) : null;
    if (!byId(id)) return false;
    if (again) drop(key);
    const x = savedOf(key);
    if (x && (!only || x.stage !== 'done' || reload)) open(x);
    else if (!only) open(fresh(key, [id]));
    else if (only.length) { drop(key); open(Object.assign(fresh(key, [id]), { only })); } else return false;
    return true;
  }
  function openMock() {
    const x = savedOf(MOCK);
    if (x) open(x);
    return !!x;
  }
  // 模試: 問1と、選んだ4分野から1問ずつ。まだ解いていない問題を先に選ぶ(なければ、解いた日の古いもの)
  const seenAt = (p) => (Store.caseState(p.id) || {}).at || 0;
  const mockPapers = (fieldIds) => ['sec', ...fieldIds].map((f) => all().filter((p) => p.fieldId === f).sort((a, b) => seenAt(a) - seenAt(b))[0]).filter(Boolean);
  function startMock(fieldIds) {
    drop(MOCK);
    open(fresh(MOCK, mockPapers(fieldIds).sort((a, b) => fieldOf(a).no - fieldOf(b).no).map((p) => p.id)));
  }
  function back() {
    leave();
    if (isMock()) toMock(); else Afternoon.renderMenu({ focus: 'pm-papers' });
  }

  // ---------- 科目Bのページに置く一覧 ----------
  function stateText(p) {
    const st = Store.caseState(p.id), x = savedOf(p.id);
    if (x && x.stage === 'solve') return `途中 ${answered(p, x.ans)}/${slots(p).length}`;
    if (x && x.stage === 'grade') return '採点の途中';
    return !st ? '' : st.cleared ? `✓ ${st.best}%` : `ベスト ${st.best}%`;
  }
  const cleared = (p) => !!(Store.caseState(p.id) || {}).cleared;
  const row = (p) => `
      <button class="pick-row ${cleared(p) ? 'is-done' : ''}" data-paper="${p.id}">
        <span class="pick-main"><b>${esc(p.title)}</b><small>問${fieldOf(p).no} ${esc(fieldOf(p).name)} ・ ${esc(p.theme)}</small></span>
        <span class="pick-state">${stateText(p)}</span>
      </button>`;
  let othersOpen = false;
  function panel() {
    const mine = Plan.pmChosen().length ? Plan.pmTargets().map((f) => f.id) : null;
    const list = all().slice().sort((a, b) => fieldOf(a).no - fieldOf(b).no); // 同じ分野の問題を、隣に並べる
    const main = list.filter((p) => !mine || mine.includes(p.fieldId)), rest = list.filter((p) => !main.includes(p));
    return `
      <section class="pm-panel" id="pm-papers">
        <div class="pm-head"><h3>科目Bの長文(本番サイズ・${all().length}問)</h3><span class="pm-count">クリア ${all().filter(cleared).length}</span></div>
        <p class="pm-note">本番に近い長さの文章と図表を読んで、<span class="nb">10か所</span>あまりの設問に答えます。1問30分が目安です。採点のあとは、<b>答えの根拠が本文のどこにあるか</b>を1つずつ確かめられます。</p>
        <div class="pick-list">${main.map(row).join('')}</div>
        ${rest.length ? `<details class="case-others pq-others"${othersOpen ? ' open' : ''}><summary>選んでいない分野の長文(${rest.length}問)</summary><div class="pick-list">${rest.map(row).join('')}</div></details>` : ''}
        <p class="pm-foot">問1と4問を150分で続けて解く「科目Bの模試」は、<button class="btn-text" id="pq-to-mock">模試タブ</button>にあります。${Plan.paperKept() ? `「${esc(Plan.paperKept().title)}」を模試まで残しておくと、必須の問1を、初めて見る問題で練習できます。` : ''}</p>
      </section>`;
  }
  function bindPanel(root) {
    root.querySelectorAll('[data-paper]').forEach((b) => b.addEventListener('click', () => start(b.dataset.paper)));
    const others = root.querySelector('.pq-others');
    if (others) others.addEventListener('toggle', () => { othersOpen = others.open; });
    root.querySelector('#pq-to-mock').addEventListener('click', () => toMock());
  }
  // 模試タブの「科目Bの模試」へ。resume を渡すと、途中のものがあればその続きを開く
  function toMock(resume) {
    App.navigate('exam');
    if (resume && partials().some((x) => x.id === MOCK)) { openMock(); return; }
    const el = document.getElementById('exam-b');
    if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 80);
  }

  // ---------- 模試タブに置く「科目Bの模試」 ----------
  let picked = null; // 模試で解く4分野を選び直したもの { base: そのときの「科目Bで解く分野」, ids }。分野の選択が変わったら使わない
  function pickNow() {
    if (picked && picked.base !== Plan.pmChosen().join()) picked = null;
    return picked ? picked.ids : Plan.pmChosen().slice(0, 4);
  }
  function mockHtml() {
    const x = savedOf(MOCK), fields = (AP.pmFields || []).filter((f) => !f.required), pick = pickNow();
    const left = 4 - pick.length;
    const half = x && x.stage !== 'done', n = half ? partials().find((y) => y.id === MOCK) : null;
    const last = Store.pref('pmMock', null), md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
    const tried = mockPapers(pick).filter(seenAt).length;
    return `
      ${half ? `
        <div class="exam-resume">
          <div class="er-main"><b>途中の科目Bの模試があります</b><span>${n.sub}</span></div>
          <div class="btn-row"><button class="btn btn-primary" id="pq-mock-resume">続きから</button><button class="btn-text" id="pq-mock-drop">破棄する</button></div>
        </div>` : last ? `<p class="exam-b-next">前回の模試: <b>${fmtScore(last.score)}点</b> / ${last.total}点(${md(last.at)})${x ? ` <button class="btn-text" id="pq-mock-resume">${x.doneAt === last.at ? '答案と解説を見る' : 'この端末で解いた答案を見る'}</button>` : ''}</p>` : ''}
      <p class="pq-pick-lead">問1(情報セキュリティ)は必須です。解く4分野を選んでください${left ? `(あと${left}分野)` : ''}。</p>
      <div class="pq-pick" role="group" aria-label="模試で解く分野">${fields.map((f) => `<button type="button" class="chip ${pick.includes(f.id) ? 'is-active' : ''}" data-mfield="${f.id}" aria-pressed="${pick.includes(f.id)}">問${f.no} ${esc(f.name)}</button>`).join('')}</div>
      ${tried && !left ? `<p class="pq-pick-note">この5問のうち${tried}問は、解いたことのある問題です。</p>` : ''}
      <button class="btn btn-primary" id="pq-mock-start" ${left ? 'disabled' : ''}>科目Bの模試を始める(5問・150分)</button>`;
  }
  function bindMock(root) {
    const again = () => { root.innerHTML = mockHtml(); bindMock(root); };
    const on = (id, fn) => { const el = root.querySelector(`#${id}`); if (el) el.addEventListener('click', fn); };
    root.querySelectorAll('[data-mfield]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.mfield, now = pickNow();
      // 5つ目を選んだら、いちばん前に選んだものと入れ替える
      picked = { base: Plan.pmChosen().join(), ids: now.includes(id) ? now.filter((y) => y !== id) : now.slice(now.length > 3 ? 1 : 0).concat(id) };
      again();
    }));
    on('pq-mock-resume', openMock);
    on('pq-mock-drop', () => { if (confirm('途中の科目Bの模試を破棄します。解答した内容は採点されません。よろしいですか?')) { drop(MOCK); again(); } });
    on('pq-mock-start', () => {
      const x = savedOf(MOCK);
      if (x && x.stage !== 'done' && !confirm('途中の科目Bの模試があります。新しく始めると、前の解答は破棄されます。よろしいですか?')) return;
      startMock(pickNow());
    });
  }

  return { start, openMock, toMock, leave, isOpen, partials, drop, clear, panel, bindPanel, mockHtml, bindMock, slots, judge };
})();
