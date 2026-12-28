// 午後演習: 長文シナリオを読んで設問に答えるケーススタディ
// 選択式に加え、本番と同じ記述式(解答例と照らし合わせて自己採点)にも対応する
const Afternoon = (() => {
  const $view = () => document.getElementById('view-practice');
  const KEYS = ['ア', 'イ', 'ウ', 'エ'];
  const GRADES = [
    { v: 1, label: 'できた(○)', cls: 'ok' },
    { v: 0.5, label: '一部できた(△)', cls: 'mid' },
    { v: 0, label: 'できなかった(×)', cls: 'ng' },
  ];

  // 解いている演習。key: 途中経過の控えとURLに使う番号(解き直しは、演習の番号 + 印)/ redo: できなかった設問だけの解き直し
  let cs = null, qIdx = 0, answers = [];
  let draft = '', revealed = false; // 記述式の入力途中の状態
  let resumed = false;              // 途中から再開したところ(はじめの1問だけ知らせる)

  // 経過時間(アプリを離れている間は止まる)。一覧などへ移って表示する場所がなくなったら、時計を止める
  const clock = Clock.create((ms) => {
    const el = document.getElementById('case-timer');
    if (!el) return false;
    el.textContent = `経過 ${Clock.fmt(ms)}`;
    return true;
  });
  // 演習の途中で別の画面へ移ったとき: 続きを保存して、時計を止める
  function leave() {
    save();
    clock.stop();
  }
  window.addEventListener('pagehide', () => save());

  // ---------- 途中経過(この端末にだけ保存する) ----------
  // 答えるたび・記述を入力するたびに保存し、途中で離れても、書きかけの解答ごと続きから始められるようにする
  const SAVE_KEY = 'ap-case-progress';
  const SAVE_MAX = 5, SAVE_DAYS = 30;
  const caseOf = (id) => AP.cases.find((c) => c.id === id);
  // 出す設問の番号: ふつうは全部。解き直しは、できなかった設問だけ
  const nosOf = (key) => (Redo.is(key) ? Redo.keysOf(Redo.idOf(key)).map(Number) : caseOf(key).questions.map((_, i) => i));
  const stamp = (c) => c.questions.map((q) => q.q).join('|').split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 0);
  function readSaved() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function writeSaved(all) {
    const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, SAVE_MAX);
    try {
      if (keep.length) localStorage.setItem(SAVE_KEY, JSON.stringify(Object.fromEntries(keep)));
      else localStorage.removeItem(SAVE_KEY);
    } catch (e) { /* 保存できない環境では、途中からの再開はできない */ }
  }
  function save() {
    if (!cs || !clock.running() || !(answers.length || draft.trim())) return;
    const all = readSaved();
    all[cs.key] = { at: Date.now(), h: stamp(caseOf(cs.id)), only: cs.questions.map((q) => q.no), qIdx, answers, draft, revealed, ms: clock.ms(), orders: cs.questions.map((q) => (q._order ? q._order.join('') : '')) };
    writeSaved(all);
  }
  function drop(id) {
    const all = readSaved();
    delete all[id];
    writeSaved(all);
  }
  // 途中になっている演習 { c, at, qIdx, … }。設問が変わったもの・古いもの・ほかの端末で終えた解き直しは使わない
  function savedOf(id) {
    const redo = Redo.is(id), c = caseOf(Redo.idOf(id)), s = readSaved()[id];
    if (!c || !s || Date.now() - s.at > SAVE_DAYS * 86400000 || s.h !== stamp(c)) return null;
    const nos = nosOf(id), qs = nos.map((i) => c.questions[i]);
    const okOrder = (q, o) => !q.choices || o === '' || o.split('').sort().join('') === q.choices.map((_, i) => i).join('');
    if ((redo && String(s.only) !== String(nos)) || !Array.isArray(s.answers) || !Array.isArray(s.orders) || !(s.qIdx >= 0 && s.qIdx < qs.length)
      || !qs.every((q, i) => okOrder(q, s.orders[i]))) return null;
    return Object.assign({ id, c, redo, title: `${redo ? '科目Bの解き直し' : '午後演習'}: ${c.title}`, sub: `設問${s.qIdx + 1} / ${qs.length}` }, s);
  }
  // 途中になっている演習の一覧(新しい順)
  const partials = () => Object.keys(readSaved()).map(savedOf).filter(Boolean).sort((a, b) => b.at - a.at);

  function esc(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }
  const len = (s) => [...(s || '')].length;
  const fmtScore = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

  // 科目B(旧午後)の分野(data/past-exams.js の AP.pmFields)。問1は必須、問2〜11から4問を選ぶ
  const fields = () => AP.pmFields || [];
  const fieldOf = (c) => fields().find((f) => f.id === c.fieldId) || { no: 99 };

  function guide() {
    return `
      <details class="guide-box">
        <summary>科目B(旧午後)のしくみと、分野の選び方</summary>
        <ul class="guide-list">
          <li><b>問1 情報セキュリティは必須</b>。残りの10分野(問2〜問11)から<b>4問を選んで</b>解答します(計5問・150分。1問あたり約30分)。</li>
          <li>令和8年度からは<b>CBT方式</b>で、パソコンの画面で長文を読み、記述式の解答はキーボードで入力します。問題の形式・数・試験時間は、これまでの午後試験と同じです。</li>
          <li>選び方のヒント: 文章を読み解くのが得意なら<b>プロジェクトマネジメント・サービスマネジメント・システム監査・経営戦略</b>、
            技術に強いなら<b>データベース・ネットワーク・プログラミング</b>が選ばれやすい分野です。</li>
          <li>本番では、問題をざっと見てからその回に解く4問を決めます。準備した分野が難しい回もあるので、<b>予備の1分野</b>も練習しておくと安心です。</li>
          <li>試験の形式は変わることがあります。最新の情報は <a href="https://www.ipa.go.jp/shiken/" target="_blank" rel="noopener">IPA 公式サイト</a> で確認してください。</li>
        </ul>
      </details>`;
  }

  // ---------- 科目Bで解く分野 ----------
  function accOf(part) {
    const a = Store.answerStats()[part];
    return a && a.total >= 5 ? Math.round((a.correct / a.total) * 100) : null;
  }
  let fieldMsg = '';
  let fieldsOpen = false; // 4分野を選び終えたら、分野の選択はたたんでおく。開いて選び直しているあいだは、たたまない
  function fieldPanel() {
    const chosen = Plan.pmChosen();
    const chips = fields().map((f) => {
      if (f.required) {
        return `<span class="pf-chip is-required"><span class="pf-top"><span class="pf-no">問${f.no}</span><span class="pf-tag">必須</span></span><span class="pf-name">${esc(f.name)}</span><span class="pf-hint">全員が解く</span></span>`;
      }
      const on = chosen.includes(f.id);
      const acc = accOf(f.part);
      return `<button class="pf-chip ${on ? 'is-on' : ''}" data-field="${f.id}" aria-pressed="${on}">
          <span class="pf-top"><span class="pf-no">問${f.no}</span>${on ? '<span class="pf-tag">選択</span>' : ''}</span>
          <span class="pf-name">${esc(f.name)}</span><span class="pf-hint">${esc(f.hint)}</span>
          ${acc === null ? '' : `<span class="pf-acc ${acc >= 70 ? 'ok' : (acc < 60 ? 'ng' : '')}">科目A ${acc}%</span>`}
        </button>`;
    }).join('');
    return `
      <details class="pm-panel" id="pm-fields"${chosen.length < 4 || fieldsOpen ? ' open' : ''}>
        <summary class="pm-head"><h3>科目Bで解く分野</h3>
          <span class="pm-count ${chosen.length >= 4 ? 'ok' : ''}">${chosen.length}/4 選択${chosen.length > 4 ? '(予備つき)' : ''}</span>
          ${chosen.length >= 4 ? '<span class="pf-fold">たたむ</span>' : ''}
          <span class="pf-sum">問1と、${fields().filter((f) => chosen.includes(f.id)).map((f) => `<span class="nb">問${f.no} ${esc(f.name)}</span>`).join('・')} <b>選び直す</b></span></summary>
        <p class="pm-note">本番で解く4分野を選びます(予備にもう1分野まで)。「科目A ○%」は、その分野の土台になる科目Aのパートの正答率です。選ぶときの目安にしてください。</p>
        <div class="pf-grid">${chips}</div>
        ${fieldMsg ? `<p class="pm-msg" role="status">${esc(fieldMsg)}</p>` : ''}
      </details>`;
  }

  // ---------- IPAの過去問(科目B)の自己採点 ----------
  // 試験IDの短い表記(r07a → R7秋、h31s → H31春、r02o → R2)
  const shortName = (id) => {
    const m = /^([rh])(\d\d)([aso])$/.exec(id);
    if (!m) return id;
    return `${m[1] === 'r' ? 'R' : 'H'}${Number(m[2])}${{ a: '秋', s: '春', o: '' }[m[3]]}`;
  };
  const PM_TABLE = 10, PM_SHORT = 5; // 表に出す回数(新しい順)。スマホでは、まず5回分だけ
  let pmAll = false;  // スマホで、10回分すべてを出している
  let pmSel = null;   // 記録欄で選んでいる { exam, field }
  let pmMsg = '';
  function pastPanel() {
    const targets = Plan.pmTargets();
    if (!Plan.pmChosen().length) {
      return `
        <section class="pm-panel" id="pm-past">
          <div class="pm-head"><h3>IPAの過去問(科目B)</h3></div>
          <p class="pm-note">上で分野を選ぶと、IPAが公開している過去問から次に解く1問を案内し、自己採点を記録できるようになります。</p>
        </section>`;
    }
    const recs = new Map(Store.pmExams().map((r) => [r.id, r]));
    const exams = AP.pastExamList || [];
    const next = Plan.pmNext();
    const cur = pmSel || (next ? { exam: next.exam.id, field: next.field.id } : { exam: exams[0].id, field: targets[0].id });
    const curField = targets.find((f) => f.id === cur.field) || targets[0];
    const curRec = recs.get(Plan.pmKey(cur.exam, curField.no));
    const rows = targets.map((f) => {
      const done = exams.map((e) => recs.get(Plan.pmKey(e.id, f.no))).filter(Boolean);
      const avg = done.length ? Math.round(done.reduce((n, r) => n + r.score, 0) / done.length) : null;
      const cells = exams.slice(0, PM_TABLE).map((e) => {
        const r = recs.get(Plan.pmKey(e.id, f.no));
        const isCur = cur.exam === e.id && curField.id === f.id;
        return `<button class="pp-cell ${r ? (r.score >= 60 ? 'ok' : 'ng') : ''} ${isCur ? 'is-cur' : ''}" data-pm="${e.id}|${f.id}"
            aria-label="${esc(e.name)} 問${f.no}${r ? ` ${r.score}%` : ' 未記録'}"><span>${shortName(e.id)}</span><b>${r ? r.score : '–'}</b></button>`;
      }).join('');
      return `
        <div class="pp-row">
          <div class="pp-head"><span class="pp-name">問${f.no} ${esc(f.name)}</span>
            <span class="pp-avg">${done.length ? `${done.length}問 ・ 平均 <b class="${avg >= 60 ? 'ok' : 'ng'}">${avg}%</b>` : 'まだ記録なし'}</span></div>
          <div class="pp-cells">${cells}</div>
        </div>`;
    }).join('');
    // 前の回にも記録があるか、いま選んでいるなら、はじめから10回分を出す
    const older = exams.slice(PM_SHORT, PM_TABLE);
    const all = pmAll || older.some((e) => e.id === cur.exam || targets.some((f) => recs.has(Plan.pmKey(e.id, f.no))));
    return `
      <section class="pm-panel" id="pm-past">
        <div class="pm-head"><h3>IPAの過去問(科目B)</h3><a class="pm-link" href="${Plan.PAST_URL}" target="_blank" rel="noopener">問題と解答例(IPA)</a></div>
        <p class="pm-note">1問30分を目安に解き、IPAが公開している解答例と比べて自己採点(%)を記録します。各問60%以上がひとつの目安です。</p>
        <p class="pm-next">${next ? `次の1問: <b><span class="nb">${esc(next.exam.name)}</span> <span class="nb">問${next.field.no}(${esc(next.field.name)})</span></b>` : '選んだ分野の過去問をすべて記録しました。点の低い問題から解き直しましょう。'}</p>
        <form class="pm-form" id="pm-form">
          <select id="pm-exam" aria-label="試験">${exams.map((e) => `<option value="${e.id}" ${e.id === cur.exam ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
          <select id="pm-field" aria-label="問題">${targets.map((f) => `<option value="${f.id}" ${f.id === curField.id ? 'selected' : ''}>問${f.no} ${esc(f.name)}</option>`).join('')}</select>
          <label class="pm-score">自己採点 <input type="number" id="pm-score" min="0" max="100" inputmode="numeric" value="${curRec ? curRec.score : ''}" required> %</label>
          <button class="btn btn-primary" type="submit">${curRec ? '記録を直す' : '記録する'}</button>
          ${curRec ? '<button class="btn-text" type="button" id="pm-del">この記録を消す</button>' : ''}
        </form>
        ${pmMsg ? `<p class="pm-msg" role="status">${esc(pmMsg)}</p>` : ''}
        <div class="pp-list${all ? '' : ' is-short'}">${rows}</div>
        ${all ? '' : `<button class="btn-text pp-more" id="pp-more">その前の${older.length}回分も表示</button>`}
        <p class="pm-foot">表は新しい10回分です。それより前の回も、上の欄で選んで記録できます。</p>
      </section>`;
  }

  // opts.focus: 'pm-fields' | 'pm-papers' | 'pm-past'(その欄までスクロール)、opts.key: 記録欄で選ぶ過去問('r07a-6' など)
  function renderMenu(opts) {
    const o = opts || {};
    if (o.key) {
      const m = /^(.+)-(\d+)$/.exec(o.key);
      const f = m && fields().find((x) => x.no === Number(m[2]));
      if (f) pmSel = { exam: m[1], field: f.id };
    }
    leave();
    Nav.at('practice/cases', '午後演習');
    fieldsOpen = o.focus === 'pm-fields';
    paintMenu();
    if (o.focus) {
      const el = document.getElementById(o.focus);
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 80);
    }
  }

  const isCleared = (c) => !!(Store.caseState(c.id) || {}).cleared;
  const fieldName = (c) => (fieldOf(c).no === 99 ? esc(c.field) : `問${fieldOf(c).no} ${esc(fieldOf(c).name)}`);
  // いちばん上に出す1題: 途中の演習 → 次に解く演習 → (すべてクリアしたら)点の低い演習
  function upNext() {
    const half = partials().find((x) => !x.redo);
    if (half) return { c: half.c, label: '途中の演習', at: `設問${half.qIdx + 1} / ${half.c.questions.length}`, cta: '続きから' };
    const next = Plan.nextCase();
    if (next) return { c: next, label: '次に解く1題', at: `設問${next.questions.length}問`, cta: '始める' };
    const low = Plan.lowestCase();
    return { c: low, label: 'すべてクリア済み。点の低い演習をもう一度', at: `ベスト ${(Store.caseState(low.id) || {}).best || 0}%`, cta: '始める' };
  }
  function nextBox({ c, label, at, cta }) {
    return `
      <button class="next-up" data-case="${c.id}">
        <span class="nu-label">${label}</span>
        <b>${esc(c.title)}</b>
        <span class="nu-sub">${fieldName(c)} ・ ${at}</span>
        <span class="nu-cta">${cta} →</span>
      </button>`;
  }
  // 一覧の1題: 題名と、問われること・出来
  function caseRow(c) {
    const st = Store.caseState(c.id), half = savedOf(c.id);
    const state = half ? `途中 設問${half.qIdx + 1}` : isCleared(c) ? `✓ クリア ${st.best}%` : st ? `ベスト ${st.best}%` : '';
    return `
          <button class="pick-row ${isCleared(c) ? 'is-done' : ''}" data-case="${c.id}">
            <span class="pick-main"><b>${esc(c.title)}</b><small>${esc((AP.caseThemes || {})[c.id] || '')}</small></span>
            <span class="pick-state">${state}</span>
          </button>`;
  }

  // 午後演習の一覧は分野ごとにまとめる。必須のセキュリティ → 選んだ分野 → そのほかの分野(分野を選んでいれば、さらに折りたたむ)。
  // 開いておくのは「次に解く1題」のある分野だけ。自分で開け閉めした分野は、そのままにする
  let othersOpen = false;
  const groupOpen = {};
  function caseList(chosen, next) {
    const all = fields().map((f) => ({ f, cases: AP.cases.filter((c) => c.fieldId === f.id) }));
    const rest = AP.cases.filter((c) => !fields().some((f) => f.id === c.fieldId));
    if (rest.length) all.push({ f: { id: 'other', no: 99, name: 'そのほか' }, cases: rest });
    const rank = (g) => (g.f.id === 'sec' ? 0 : (chosen && chosen.includes(g.f.id) ? 1 : 2));
    const groups = all.filter((g) => g.cases.length).sort((a, b) => rank(a) - rank(b) || a.f.no - b.f.no);
    const group = (g) => {
      const done = g.cases.filter(isCleared).length;
      const open = groupOpen[g.f.id] === undefined ? g.cases.includes(next) : groupOpen[g.f.id];
      return `
        <details class="case-group" data-group="${g.f.id}"${open ? ' open' : ''}>
          <summary class="case-group-head"><span>${g.f.no === 99 ? '' : `問${g.f.no} `}${esc(g.f.name)}${g.f.required ? '(必須)' : ''}</span>
            <span class="cg-count ${done === g.cases.length ? 'ok' : ''}">${g.cases.length}題・クリア ${done}</span></summary>
          <div class="pick-list">${g.cases.map(caseRow).join('')}</div>
        </details>`;
    };
    const others = chosen ? groups.filter((g) => rank(g) === 2) : [];
    const n = others.reduce((s, g) => s + g.cases.length, 0);
    return groups.filter((g) => !others.includes(g)).map(group).join('') + (others.length ? `
      <details class="case-others"${othersOpen ? ' open' : ''}>
        <summary>選んでいない分野の演習(${others.length}分野・${n}題)</summary>
        ${others.map(group).join('')}
      </details>` : '');
  }

  function paintMenu() {
    const y = window.scrollY;
    const chosen = Plan.pmChosen().length ? Plan.pmTargets().map((f) => f.id) : null;
    const next = upNext();
    $view().innerHTML = `
      <div class="crumb"><button data-back>実践トレーニング</button> › 午後演習</div>
      <h2 class="view-title">午後演習(科目B形式)</h2>
      <p class="view-lead">科目B(旧午後)と同じ「長文を読んで設問に答える」形式です。<b>短い演習</b>で解き方をつかみ、<b>科目Bの長文</b>で本番の長さに慣れたら、<b>IPAの過去問</b>で仕上げましょう。</p>
      ${nextBox(next)}
      ${Redo.panel()}
      ${guide()}
      ${Write.guide()}
      ${fieldPanel()}
      <section class="pm-panel" id="pm-cases">
        <div class="pm-head"><h3>このサイトの午後演習(${AP.cases.length}題)</h3><span class="pm-count">クリア ${AP.cases.filter(isCleared).length}</span></div>
        <p class="pm-note">${chosen ? '必須のセキュリティと、選んだ分野を先に並べています。分野の名前を押すと、その分野の演習が開きます。' : '分野の名前を押すと、その分野の演習が開きます。どの分野を本番で解くか迷うときは、1題ずつ試して決めましょう。'}</p>
        ${caseList(chosen, next.c)}
      </section>
      ${Paper.panel()}
      ${pastPanel()}`;
    window.scrollTo(0, y);
    bindMenu();
  }

  function bindMenu() {
    const v = $view();
    v.querySelector('[data-back]').addEventListener('click', Practice.renderMenu);
    Paper.bindPanel(v);
    v.querySelectorAll('[data-case]').forEach((b) => b.addEventListener('click', () => start(b.dataset.case)));
    v.querySelectorAll('[data-redo]').forEach((b) => b.addEventListener('click', () => Redo.start(b.dataset.redo)));
    // 「選んでいない分野」を開いたかどうかは、一覧を描き直しても保つ
    const others = v.querySelector('#pm-cases .case-others');
    if (others) others.addEventListener('toggle', () => { othersOpen = others.open; });
    v.querySelectorAll('.case-group').forEach((g) => g.querySelector('summary').addEventListener('click', () => { groupOpen[g.dataset.group] = !g.open; }));
    v.querySelector('#pm-fields > summary').addEventListener('click', () => { fieldsOpen = !v.querySelector('#pm-fields').open; });
    const more = v.querySelector('#pp-more');
    if (more) more.addEventListener('click', () => { pmAll = true; paintMenu(); });
    // 分野の選択(問1は必須なので選べない。最大 Plan.PM_MAX 分野)
    v.querySelectorAll('[data-field]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.field;
      const cur = Plan.pmChosen();
      fieldMsg = '';
      fieldsOpen = true;
      if (cur.includes(id)) Plan.setPmChosen(cur.filter((x) => x !== id));
      else if (cur.length >= Plan.PM_MAX) fieldMsg = `選べるのは${Plan.PM_MAX}分野(本番の4分野 + 予備1分野)までです。どれかを外してから選んでください。`;
      else Plan.setPmChosen(cur.concat(id));
      pmSel = null;
      paintMenu();
    }));
    // 表のマスを押すと、その回・その問題を記録欄で選ぶ
    v.querySelectorAll('[data-pm]').forEach((b) => b.addEventListener('click', () => {
      const [exam, field] = b.dataset.pm.split('|');
      pmSel = { exam, field };
      pmMsg = '';
      paintMenu();
      const inp = document.getElementById('pm-score');
      if (inp) { inp.focus({ preventScroll: true }); inp.select(); }
    }));
    const form = v.querySelector('#pm-form');
    if (!form) return;
    const selected = () => {
      const f = fields().find((x) => x.id === form.querySelector('#pm-field').value);
      return { exam: form.querySelector('#pm-exam').value, field: f };
    };
    ['#pm-exam', '#pm-field'].forEach((sel) => form.querySelector(sel).addEventListener('change', () => {
      const cur = selected();
      pmSel = { exam: cur.exam, field: cur.field.id };
      pmMsg = '';
      paintMenu();
    }));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const cur = selected();
      const n = Number(form.querySelector('#pm-score').value);
      if (!Number.isFinite(n) || n < 0 || n > 100) return;
      Store.setPmExam(Plan.pmKey(cur.exam, cur.field.no), Math.round(n));
      Store.logAct('pmpast');
      const ex = (AP.pastExamList || []).find((x) => x.id === cur.exam);
      pmMsg = `${ex ? ex.name : cur.exam} 問${cur.field.no}(${cur.field.name}): ${Math.round(n)}% を記録しました。`;
      pmSel = null; // 次の1問へ進む
      paintMenu();
    });
    const del = v.querySelector('#pm-del');
    if (del) del.addEventListener('click', () => {
      const cur = selected();
      if (!confirm('この過去問の記録を消しますか?')) return;
      Store.removePmExam(Plan.pmKey(cur.exam, cur.field.no));
      pmMsg = '記録を消しました。';
      paintMenu();
    });
  }

  // 途中で離れていたら、続きの設問から始める(fresh を渡すと、はじめから)。開けないときは false
  function start(key, fresh) {
    const src = caseOf(Redo.idOf(key)), nos = src ? nosOf(key) : [];
    if (!nos.length) return false;
    if (fresh) drop(key);
    const saved = savedOf(key), redo = Redo.is(key);
    Nav.at(`practice/case/${key}`, redo ? `解き直し: ${src.title}` : src.title);
    // 選択式の設問は出題ごとに選択肢をシャッフルする。no は元の設問の番号、qid は、選択肢ごとの説明(AP.choiceNotes)を引くための番号
    cs = Object.assign({}, src, {
      key, redo,
      questions: nos.map((no, i) => {
        const q = src.questions[no], x = Object.assign({ no, qid: `${src.id}-${no}`, partId: src.partId }, q);
        if (!q.choices) return x;
        const o = saved && saved.orders[i] ? saved.orders[i].split('').map(Number) : null;
        return o ? Object.assign(x, { choices: o.map((k) => q.choices[k]), answer: o.indexOf(q.answer), _order: o }) : saved ? x : Quiz.withShuffledChoices(x);
      }),
    });
    qIdx = saved ? saved.qIdx : 0;
    answers = saved ? saved.answers : [];
    draft = saved ? saved.draft : '';
    revealed = !!(saved && saved.revealed);
    // 答えたあと「次の設問へ」を押す前に離れていたら、次の設問から始める
    if (answers[qIdx] !== undefined && qIdx + 1 < cs.questions.length) { qIdx += 1; draft = ''; revealed = false; }
    resumed = !!saved;
    clock.start(saved ? saved.ms : 0);
    paint();
    window.scrollTo(0, 0);
    if (resumed) {
      // スマホでは本文のあとに設問が続くので、続きの設問が見えるところまで移動する
      const top = document.querySelector('.case-q').getBoundingClientRect().top;
      if (top > window.innerHeight * 0.6) window.scrollTo(0, top + window.scrollY - 90);
    }
    return true;
  }

  // 本文の段落。プログラムは等幅の整形済みテキスト、箇条書きなどの改行は <br>、__語__ は下線で表示する
  // プログラムは1行ずつ包む。スマホ幅で折り返した続きは、その行の字下げより右から始める(style.css の .cl)
  // (行頭の空白は文字のまま残すので、コピーしても字下げは崩れない)
  function paragraph(p) {
    if (cs.code && p.includes('\n')) {
      const lines = p.split('\n').map((l) => `<span class="cl" style="--ind:${l.match(/^ */)[0].length}">${esc(l) || '&nbsp;'}</span>`);
      return `<pre class="case-code">${lines.join('')}</pre>`;
    }
    // __語__ は下線(データベースの問題で主キーを示す)
    return `<p class="case-text">${p.split('\n').map(esc).join('<br>').replace(/__(.+?)__/g, '<u>$1</u>')}</p>`;
  }

  function paint() {
    const q = cs.questions[qIdx];
    const isWrite = q.type === 'write';
    const done = answers[qIdx] !== undefined;
    // 広い画面では本文を左に固定して表示する。描き直しても、本文を読んでいた位置はそのままにする
    const prevPaper = $view().querySelector('.case-paper');
    const paperScroll = prevPaper ? prevPaper.scrollTop : 0;
    $view().innerHTML = `
      <div class="case-layout">
      <div class="crumb case-crumb"><button data-back>午後演習</button> › ${cs.redo ? '解き直し: ' : ''}${esc(cs.title)}</div>
      <div class="case-paper">
        <span class="lesson-part-tag">${esc(cs.field)}</span>
        <h2 class="lesson-title is-case">${esc(cs.title)}</h2>
        <p class="case-intro">${esc(cs.intro)}</p>
        ${cs.text.map(paragraph).join('')}
      </div>
      <div class="q-card case-q">
        <div class="q-line"><p class="q-source">${cs.redo ? `<span class="nb">解き直し ${qIdx + 1} / ${cs.questions.length}</span> ・ <span class="nb">設問${q.no + 1}</span>` : `設問 ${qIdx + 1} / ${cs.questions.length}`}${isWrite ? ' ・ <span class="pill pill-accent">記述式</span>' : ''}<span class="case-timer" id="case-timer" title="この演習にかかっている時間(アプリを離れている間は止まります)">経過 ${Clock.fmt(clock.ms())}</span></p>${Tools.buttons(['calc'])}</div>
        ${resumed ? `<p class="quiz-resumed" role="status">前回の続き(設問${q.no + 1})から始めています。<button class="btn-text" id="case-restart">はじめから解く</button></p>` : ''}
        <p class="q-text">${esc(q.q)}</p>
        ${isWrite ? writeBody(q, done) : choiceBody(q, done)}
        <div id="case-feedback">${done ? feedbackOf(q, answers[qIdx]) : ''}</div>
        <div id="case-hands"></div>
        ${done ? `<div class="quiz-next is-next"><button class="btn btn-primary" id="case-next">
          ${qIdx + 1 >= cs.questions.length ? '結果を見る' : '次の設問へ'}</button></div>` : ''}
      </div>
      </div>`;
    $view().querySelector('.case-paper').scrollTop = paperScroll;

    $view().querySelector('[data-back]').addEventListener('click', () => renderMenu());
    const restart = document.getElementById('case-restart');
    if (restart) restart.addEventListener('click', () => start(cs.key, true));
    save();
    if (done) {
      const btn = document.getElementById('case-next');
      btn.addEventListener('click', () => {
        qIdx += 1;
        draft = '';
        revealed = false;
        resumed = false;
        if (qIdx >= cs.questions.length) finish();
        else {
          paint();
          const top = document.querySelector('.case-q').getBoundingClientRect().top;
          if (top < 0 || top > window.innerHeight * 0.6) window.scrollTo(0, window.scrollY + top - 90);
        }
      });
      Hands.show(document.getElementById('case-hands'), q.qid, btn.parentNode);
      const fb = document.getElementById('case-feedback');
      Quiz.settle($view().querySelector('.case-q .choices') || fb, fb, btn);
      return;
    }
    if (isWrite) bindWrite(q);
    else {
      $view().querySelectorAll('.choice').forEach((btn) => {
        btn.addEventListener('click', () => pick(Number(btn.dataset.i)));
      });
    }
  }

  // ---------- 選択式 ----------
  function choiceBody(q, done) {
    return `<div class="choices">
      ${q.choices.map((c, i) => `
        <button class="choice ${done && i === q.answer ? 'is-correct' : ''}
          ${done && answers[qIdx] === i && i !== q.answer ? 'is-wrong' : ''}"
          data-i="${i}" ${done ? 'disabled' : ''}>
          <span class="choice-key">${KEYS[i]}</span><span>${esc(c)}${done ? Why.tag(q, i) : ''}</span>
        </button>`).join('')}
    </div>`;
  }

  function pick(i) {
    const q = cs.questions[qIdx];
    const ok = i === q.answer;
    answers[qIdx] = i;
    Store.recordAnswer(cs.partId, ok);
    Store.studyTick();
    paint();
  }

  // 答え合わせの言葉(途中から再開して、答えた設問に戻ったときも同じものを出す)
  function feedbackOf(q, a) {
    if (q.type === 'write') {
      const v = a.self;
      return `<div class="feedback ${v === 1 ? 'ok' : (v === 0 ? 'ng' : 'mid')}">
        <p class="feedback-head">${v === 1 ? 'よくできました!' : (v === 0 ? '解答例の言い回しを真似して、もう一度書いてみよう' : 'おしい!足りなかったキーワードを意識しよう')}</p>
      </div>`;
    }
    const ok = a === q.answer;
    return `
      <div class="feedback ${ok ? 'ok' : 'ng'}">
        <p class="feedback-head">${ok ? '正解!この調子!' : `残念、不正解… 正解は「${KEYS[q.answer]}」。本文に根拠があるので探してみよう`}</p>
        <p class="feedback-exp">${Wrap.keep(esc(q.exp))}</p>
      </div>`;
  }

  // ---------- 記述式 ----------
  function writeBody(q, done) {
    const n = len(draft);
    const over = q.limit && n > q.limit;
    const hits = (q.keywords || []).map((k) => ({ k, hit: draft.includes(k) }));
    return `
      <div class="write-box">
        <textarea id="write-input" class="write-input" rows="3" placeholder="解答を入力(頭の中で答えを作るだけでもOK)"
          ${revealed ? 'readonly' : ''}>${esc(draft)}</textarea>
        <div class="write-meta">
          ${q.limit ? `<span class="write-count ${over ? 'over' : ''}" id="write-count">${n} / ${q.limit}字${over ? '(字数オーバー)' : ''}</span>` : '<span></span>'}
          ${revealed ? '' : '<button class="btn btn-primary" id="write-reveal">解答例を見る</button>'}
        </div>
      </div>
      ${revealed ? '' : Write.hint(q)}
      ${revealed ? `
        ${Write.checkBox(q, draft)}
        <div class="model-box">
          <p class="model-label">解答例</p>
          <p class="model-text">${esc(q.model)}</p>
          ${hits.length ? `
            <p class="model-label" style="margin-top:10px">採点の着眼点(キーワード)</p>
            <div class="kw-list">${hits.map((h) => `<span class="kw ${h.hit ? 'hit' : ''}">${h.hit ? '含む: ' : ''}${esc(h.k)}</span>`).join('')}</div>` : ''}
          <p class="feedback-exp" style="margin-top:10px">${Wrap.keep(esc(q.exp))}</p>
        </div>
        ${done ? '' : `
          <div class="grade-box">
            <p class="grade-label">解答例と比べて自己採点しよう(表現が違っても、同じ内容が書けていれば○)</p>
            <div class="grade-btns">${GRADES.map((g) => `<button class="grade-btn ${g.cls}" data-g="${g.v}">${g.label}</button>`).join('')}</div>
          </div>`}` : ''}`;
  }

  function bindWrite(q) {
    const input = document.getElementById('write-input');
    if (input && !revealed) {
      input.addEventListener('input', () => {
        draft = input.value;
        save();
        const n = len(draft);
        const el = document.getElementById('write-count');
        if (el && q.limit) {
          el.textContent = `${n} / ${q.limit}字${n > q.limit ? '(字数オーバー)' : ''}`;
          el.classList.toggle('over', n > q.limit);
        }
      });
      input.focus();
    }
    const rv = document.getElementById('write-reveal');
    if (rv) rv.addEventListener('click', () => { revealed = true; paint(); });
    $view().querySelectorAll('.grade-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const v = Number(b.dataset.g);
        answers[qIdx] = { self: v, text: draft.trim() }; // 書いた解答は、結果の見直しで解答例と並べる
        Store.recordAnswer(cs.partId, v === 1);
        Store.studyTick();
        paint();
      });
    });
  }

  // ---------- 結果 ----------
  function pointOf(q, a) {
    if (a === undefined) return 0;
    if (q.type === 'write') return a.self || 0;
    return a === q.answer ? 1 : 0;
  }

  const mark = (p) => (p === 1 ? '○' : (p > 0 ? '△' : '×'));
  const marksRow = (pts) => `<div class="result-breakdown-row"><span>設問ごとの結果</span><b class="cb-marks">${pts.map((p) => `<span class="${p === 1 ? 'ok' : (p > 0 ? 'mid' : 'ng')}">${mark(p)}</span>`).join('')}</b></div>`;
  // 見直し: × と △ の設問を、正解(解答例)・自分の解答・解説つきで並べる
  function reviewHtml(miss) {
    return miss.length ? `
      <div class="review-list">
        <h3>見直し(${miss.length}問)</h3>
        ${miss.map(({ q, a, p }) => `
          <div class="review-item">
            <p class="rv-meta">設問${q.no + 1}${q.type === 'write' ? ' ・ 記述式' : ''} ・ ${mark(p)}</p>
            <p class="rv-q">${esc(q.q)}</p>
            ${q.type === 'write'
              ? `<p class="rv-a">解答例: ${esc(q.model)}</p>${a && a.text ? `<p class="rv-mine">自分の解答: ${esc(a.text)}</p>` : ''}`
              : `<p class="rv-a">正解: ${KEYS[q.answer]} ${esc(q.choices[q.answer])}</p><p class="rv-your">自分の解答: ${KEYS[a]} ${esc(q.choices[a])}</p>`}
            <p class="rv-exp">${Wrap.keep(esc(q.exp))}</p>
            ${q.choices ? Why.review(q, a) : ''}
            ${Hands.slot(q.qid)}
          </div>`).join('')}
      </div>` : '';
  }

  function finish() {
    clock.stop();
    drop(cs.key);
    const spent = clock.ms();
    const total = cs.questions.length;
    const pts = cs.questions.map((q, i) => pointOf(q, answers[i]));
    const score = pts.reduce((s, p) => s + p, 0);
    const miss = cs.questions.map((q, i) => ({ q, a: answers[i], p: pts[i] })).filter((x) => x.p < 1);
    Store.setMiss(cs.id, Object.fromEntries(miss.map((x) => [x.q.no, x.p]))); // できなかった設問は、日をあけてもう一度出す
    if (cs.redo) { finishRedo(spent, pts, score, miss); return; }
    const percent = Math.round((score / total) * 100);
    const pass = percent >= 60;
    Store.setCaseResult(cs.id, percent, pass);
    Store.logAct('case');
    Store.addHistory({ kind: '午後演習', label: cs.title, score: Math.round(score * 10) / 10, total, pass });
    const hasWrite = cs.questions.some((q) => q.type === 'write');
    const long = AP.papers.find((p) => p.fieldId === cs.fieldId && !Store.caseState(p.id)); // 同じ分野の、まだ解いていない「科目Bの長文」
    const next = Plan.nextCase(cs.id);
    const nextWhere = next && (fieldOf(next).no === 99 ? next.field : `問${fieldOf(next).no} ${fieldOf(next).name}`);
    // クリアしたら次の演習へ、できなかったらもう一度、を先頭(主なボタン)にする
    const nextBtn = next ? `<button class="btn ${pass ? 'btn-primary' : 'btn-ghost'}" id="case-next-case" data-next="${next.id}">次の演習へ</button>` : '';
    const retryBtn = `<button class="btn ${pass && next ? 'btn-ghost' : 'btn-primary'}" id="case-retry">もう一度</button>`;
    $view().innerHTML = `
      <div class="quiz-shell"><div class="quiz-result">
        <p class="result-verdict ${pass ? 'pass' : 'fail'}">${pass ? 'CASE CLEAR!' : 'NOT CLEAR'}</p>
        <p class="score-big">${fmtScore(score)}<small> / ${total} 点(${percent}%)</small></p>
        <p class="result-sub">${pass
          ? '合格ライン(60%)を超えました。本文から根拠を拾う感覚がつかめてきています。'
          : '答えの根拠は必ず本文の中にあります。設問→本文の該当箇所の順に読み直してみましょう。'}
          ${hasWrite ? '<br>記述式は、△を1/2点として集計しています。' : ''}</p>
        <div class="result-breakdown case-breakdown">
          ${marksRow(pts)}
          <div class="result-breakdown-row"><span>かかった時間</span><b id="case-spent">${Clock.duration(spent)}</b></div>
          ${miss.length ? `<p class="cb-note is-redo">${Redo.note(cs.id)}</p>` : ''}
          <p class="cb-note">本番の科目Bは、この演習より長い文章の1問を、約30分で解きます。${long ? '<button class="btn-text" id="case-paper">同じ分野の、本番サイズの長文を解く</button>' : ''}</p>
        </div>
        <div class="btn-row" style="justify-content:center">
          ${pass ? nextBtn + retryBtn : retryBtn + nextBtn}
          <button class="btn btn-ghost" id="case-menu">一覧へ戻る</button>
        </div>
        ${next ? `<p class="cb-next">次の演習: ${esc(next.title)}(${esc(nextWhere)})</p>` : ''}
        ${NextUp.html(miss.length ? '見直したら、' : '')}
        ${reviewHtml(miss)}
        ${miss.length > 1 ? NextUp.html() : ''}
      </div></div>`;
    document.getElementById('case-menu').addEventListener('click', () => renderMenu());
    document.getElementById('case-retry').addEventListener('click', () => start(cs.id, true));
    if (long) document.getElementById('case-paper').addEventListener('click', () => Paper.start(long.id));
    const goNext = document.getElementById('case-next-case');
    if (goNext) goNext.addEventListener('click', () => start(goNext.dataset.next));
    window.scrollTo(0, 0);
  }

  // 解き直しの結果: 点数は付けず、いくつできるようになったかを示す(ベストの点は、最後まで通して解いたときだけ変わる)
  function finishRedo(spent, pts, score, miss) {
    const total = pts.length, ok = total - miss.length;
    Store.logAct('redo');
    Store.addHistory({ kind: '科目Bの解き直し', label: cs.title, score: Math.round(score * 10) / 10, total, pass: !miss.length });
    $view().innerHTML = `
      <div class="quiz-shell"><div class="quiz-result">
        <p class="result-verdict ${miss.length ? 'fail' : 'pass'}">${miss.length ? `あと${miss.length}問` : '解き直し 完了!'}</p>
        <p class="score-big">${ok}<small> / ${total} 問 できた</small></p>
        <p class="result-sub">${miss.length ? Redo.note(cs.id) || '解答例と見比べて、足りなかった言葉を確かめましょう。' : 'できなかった設問が、すべて解けるようになりました。'}</p>
        <div class="result-breakdown case-breakdown">
          ${marksRow(pts)}
          <div class="result-breakdown-row"><span>かかった時間</span><b id="case-spent">${Clock.duration(spent)}</b></div>
        </div>
        <div class="btn-row" style="justify-content:center"><button class="btn btn-ghost" id="case-menu">一覧へ戻る</button></div>
        ${NextUp.html(miss.length ? '見直したら、' : '')}
        ${reviewHtml(miss)}
        ${miss.length > 1 ? NextUp.html() : ''}
      </div></div>`;
    document.getElementById('case-menu').addEventListener('click', () => renderMenu());
    window.scrollTo(0, 0);
  }

  return { renderMenu, start, partials, drop, leave };
})();
