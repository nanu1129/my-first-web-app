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

  let cs = null, qIdx = 0, answers = [];
  let draft = '', revealed = false; // 記述式の入力途中の状態
  let resumed = false;              // 途中から再開したところ(はじめの1問だけ知らせる)

  // ---------- 経過時間(アプリを離れて画面が隠れている間は止める) ----------
  let clock = null; // { ms: それまでの合計, since: 計り直した時刻(止めているときは null), running }
  let tick = null;
  const elapsedMs = () => (clock ? clock.ms + (clock.since ? Date.now() - clock.since : 0) : 0);
  const fmtClock = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const fmtDuration = (ms) => {
    const s = Math.round(ms / 1000), m = Math.floor(s / 60);
    return m ? `${m}分${s % 60 ? `${s % 60}秒` : ''}` : `${s}秒`;
  };
  function pauseClock() {
    if (clock && clock.since) { clock.ms += Date.now() - clock.since; clock.since = null; }
  }
  function startClock(ms) {
    clock = { ms: ms || 0, since: document.hidden ? null : Date.now(), running: true };
    if (!tick) tick = setInterval(showClock, 1000);
  }
  function stopClock() {
    pauseClock();
    if (clock) clock.running = false;
    if (tick) { clearInterval(tick); tick = null; }
  }
  function showClock() {
    const el = document.getElementById('case-timer');
    if (!el) { stopClock(); return; } // 一覧などへ移った(演習をやめた)
    el.textContent = `経過 ${fmtClock(elapsedMs())}`;
  }
  // 演習の途中で別の画面へ移ったとき: 続きを保存して、時計を止める
  function leave() {
    save();
    stopClock();
  }
  window.addEventListener('pagehide', () => save());
  document.addEventListener('visibilitychange', () => {
    if (!clock || !clock.running) return;
    if (document.hidden) pauseClock();
    else if (!clock.since) clock.since = Date.now();
  });

  // ---------- 途中経過(この端末にだけ保存する) ----------
  // 答えるたび・記述を入力するたびに保存し、途中で離れても、書きかけの解答ごと続きから始められるようにする
  const SAVE_KEY = 'ap-case-progress';
  const SAVE_MAX = 5, SAVE_DAYS = 30;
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
    if (!cs || !(clock && clock.running) || !(answers.length || draft.trim())) return;
    const all = readSaved();
    all[cs.id] = { at: Date.now(), h: stamp(cs), qIdx, answers, draft, revealed, ms: elapsedMs(), orders: cs.questions.map((q) => (q._order ? q._order.join('') : '')) };
    writeSaved(all);
  }
  function drop(id) {
    const all = readSaved();
    delete all[id];
    writeSaved(all);
  }
  // 途中になっている演習 { c, at, qIdx, … }。設問が変わったもの・古いものは使わない
  function savedOf(id) {
    const c = AP.cases.find((x) => x.id === id), s = readSaved()[id];
    if (!c || !s || Date.now() - s.at > SAVE_DAYS * 86400000 || s.h !== stamp(c)) return null;
    const okOrder = (q, o) => !q.choices || o === '' || o.split('').sort().join('') === q.choices.map((_, i) => i).join('');
    if (!Array.isArray(s.answers) || !Array.isArray(s.orders) || !(s.qIdx >= 0 && s.qIdx < c.questions.length)
      || !c.questions.every((q, i) => okOrder(q, s.orders[i]))) return null;
    return Object.assign({ id, c }, s);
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
      <section class="pm-panel" id="pm-fields">
        <div class="pm-head"><h3>科目Bで解く分野</h3>
          <span class="pm-count ${chosen.length >= 4 ? 'ok' : ''}">${chosen.length}/4 選択${chosen.length > 4 ? '(予備つき)' : ''}</span></div>
        <p class="pm-note">本番で解く4分野を選びます(予備にもう1分野まで)。「科目A ○%」は、その分野の土台になる科目Aのパートの正答率です。選ぶときの目安にしてください。</p>
        <div class="pf-grid">${chips}</div>
        ${fieldMsg ? `<p class="pm-msg" role="status">${esc(fieldMsg)}</p>` : ''}
      </section>`;
  }

  // ---------- IPAの過去問(科目B)の自己採点 ----------
  // 試験IDの短い表記(r07a → R7秋、h31s → H31春、r02o → R2)
  const shortName = (id) => {
    const m = /^([rh])(\d\d)([aso])$/.exec(id);
    if (!m) return id;
    return `${m[1] === 'r' ? 'R' : 'H'}${Number(m[2])}${{ a: '秋', s: '春', o: '' }[m[3]]}`;
  };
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
      const cells = exams.slice(0, 10).map((e) => {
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
    return `
      <section class="pm-panel" id="pm-past">
        <div class="pm-head"><h3>IPAの過去問(科目B)</h3><a class="pm-link" href="${Plan.PAST_URL}" target="_blank" rel="noopener">問題と解答例(IPA)</a></div>
        <p class="pm-note">1問30分を目安に解き、IPAが公開している解答例と比べて自己採点(%)を記録します。各問60%以上がひとつの目安です。</p>
        <p class="pm-next">${next ? `次の1問: <b>${esc(next.exam.name)} 問${next.field.no}(${esc(next.field.name)})</b>` : '選んだ分野の過去問をすべて記録しました。点の低い問題から解き直しましょう。'}</p>
        <form class="pm-form" id="pm-form">
          <select id="pm-exam" aria-label="試験">${exams.map((e) => `<option value="${e.id}" ${e.id === cur.exam ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
          <select id="pm-field" aria-label="問題">${targets.map((f) => `<option value="${f.id}" ${f.id === curField.id ? 'selected' : ''}>問${f.no} ${esc(f.name)}</option>`).join('')}</select>
          <label class="pm-score">自己採点 <input type="number" id="pm-score" min="0" max="100" inputmode="numeric" value="${curRec ? curRec.score : ''}" required> %</label>
          <button class="btn btn-primary" type="submit">${curRec ? '記録を直す' : '記録する'}</button>
          ${curRec ? '<button class="btn-text" type="button" id="pm-del">この記録を消す</button>' : ''}
        </form>
        ${pmMsg ? `<p class="pm-msg" role="status">${esc(pmMsg)}</p>` : ''}
        <div class="pp-list">${rows}</div>
        <p class="pm-foot">表は新しい10回分です。それより前の回も、上の欄で選んで記録できます。</p>
      </section>`;
  }

  // opts.focus: 'pm-fields' | 'pm-past'(その欄までスクロール)、opts.key: 記録欄で選ぶ過去問('r07a-6' など)
  function renderMenu(opts) {
    const o = opts || {};
    if (o.key) {
      const m = /^(.+)-(\d+)$/.exec(o.key);
      const f = m && fields().find((x) => x.no === Number(m[2]));
      if (f) pmSel = { exam: m[1], field: f.id };
    }
    leave();
    Nav.at('practice/cases', '午後演習');
    paintMenu();
    if (o.focus) {
      const el = document.getElementById(o.focus);
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 80);
    }
  }

  // 午後演習のカード
  function caseCard(c, chosen) {
    const st = Store.caseState(c.id);
    const writes = c.questions.filter((q) => q.type === 'write').length;
    const mine = chosen && chosen.includes(c.fieldId) && c.fieldId !== 'sec';
    return `
          <button class="practice-card ${st && st.cleared ? 'is-cleared' : ''}" data-case="${c.id}">
            <span class="pc-title">${st && st.cleared ? '<span class="pill pill-ok">クリア</span> ' : ''}${mine ? '<span class="pill pill-accent">選んだ分野</span> ' : ''}${esc(c.title)}</span>
            <span class="pc-desc">${esc(c.intro)}</span>
            <span class="pc-cta">問${fieldOf(c).no === 99 ? '' : fieldOf(c).no} ${esc(c.field)} ・ 設問${c.questions.length}問(うち記述${writes})${st ? ` ・ ベスト ${st.best}%` : ''} →</span>
          </button>`;
  }

  // 午後演習の一覧は分野ごとにまとめる。必須のセキュリティ → 選んだ分野 → そのほかの分野(分野を選んでいれば折りたたむ)
  let othersOpen = false;
  function caseList(chosen) {
    const all = fields().map((f) => ({ f, cases: AP.cases.filter((c) => c.fieldId === f.id) }));
    const rest = AP.cases.filter((c) => !fields().some((f) => f.id === c.fieldId));
    if (rest.length) all.push({ f: { id: 'other', no: 99, name: 'そのほか' }, cases: rest });
    const rank = (g) => (g.f.id === 'sec' ? 0 : (chosen && chosen.includes(g.f.id) ? 1 : 2));
    const groups = all.filter((g) => g.cases.length).sort((a, b) => rank(a) - rank(b) || a.f.no - b.f.no);
    const group = (g) => {
      const done = g.cases.filter((c) => { const st = Store.caseState(c.id); return st && st.cleared; }).length;
      return `
        <section class="case-group" data-group="${g.f.id}">
          <h4 class="case-group-head"><span>${g.f.no === 99 ? '' : `問${g.f.no} `}${esc(g.f.name)}${g.f.required ? '(必須)' : ''}</span>
            <span class="cg-count ${done === g.cases.length ? 'ok' : ''}">${g.cases.length}題・クリア ${done}</span></h4>
          <div class="practice-menu">${g.cases.map((c) => caseCard(c, chosen)).join('')}</div>
        </section>`;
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
    $view().innerHTML = `
      <div class="crumb"><button data-back>実践トレーニング</button> › 午後演習</div>
      <h2 class="view-title">午後演習(科目B形式)</h2>
      <p class="view-lead">科目B(旧午後)と同じ「長文を読んで設問に答える」形式です。まず本番で解く分野を決め、
        <b>IPAの過去問</b>と、このサイトの演習(選択式 + 記述式)で練習しましょう。</p>
      ${guide()}
      ${fieldPanel()}
      ${pastPanel()}
      <h3 class="pm-section">このサイトの午後演習(${AP.cases.length}題)</h3>
      <p class="pm-note">${chosen ? '必須のセキュリティと、選んだ分野の演習を先に並べています。' : '上で本番に解く分野を選ぶと、その分野の演習が先に並びます。'}</p>
      ${caseList(chosen)}`;
    window.scrollTo(0, y);
    bindMenu();
  }

  function bindMenu() {
    const v = $view();
    v.querySelector('[data-back]').addEventListener('click', Practice.renderMenu);
    v.querySelectorAll('[data-case]').forEach((b) => b.addEventListener('click', () => start(b.dataset.case)));
    // 「選んでいない分野」を開いたかどうかは、一覧を描き直しても保つ
    const others = v.querySelector('.case-others');
    if (others) others.addEventListener('toggle', () => { othersOpen = others.open; });
    // 分野の選択(問1は必須なので選べない。最大 Plan.PM_MAX 分野)
    v.querySelectorAll('[data-field]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.field;
      const cur = Plan.pmChosen();
      fieldMsg = '';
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

  // 途中で離れていたら、続きの設問から始める(fresh を渡すと、はじめから)
  function start(id, fresh) {
    const src = AP.cases.find((c) => c.id === id);
    if (fresh) drop(id);
    const saved = savedOf(id);
    Nav.at(`practice/case/${id}`, src.title);
    // 選択式の設問は出題ごとに選択肢をシャッフルする。qid は、選択肢ごとの説明(AP.choiceNotes)を引くための番号
    cs = Object.assign({}, src, {
      questions: src.questions.map((q, i) => {
        if (!q.choices) return q;
        const x = Object.assign({ qid: `${src.id}-${i}`, partId: src.partId }, q);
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
    startClock(saved ? saved.ms : 0);
    paint();
    window.scrollTo(0, 0);
    if (resumed) {
      // スマホでは本文のあとに設問が続くので、続きの設問が見えるところまで移動する
      const top = document.querySelector('.case-q').getBoundingClientRect().top;
      if (top > window.innerHeight * 0.6) window.scrollTo(0, top + window.scrollY - 90);
    }
  }

  // 次に解く演習: 一覧と同じ並び(必須のセキュリティ → 選んだ分野 → そのほか)で、まだクリアしていないもの
  function nextCase(exceptId) {
    const chosen = Plan.pmChosen().length ? Plan.pmTargets().map((f) => f.id) : null;
    const rank = (c) => (c.fieldId === 'sec' ? 0 : (!chosen || chosen.includes(c.fieldId) ? 1 : 2));
    return AP.cases
      .filter((c) => c.id !== exceptId && !(Store.caseState(c.id) || {}).cleared)
      .sort((a, b) => rank(a) - rank(b) || fieldOf(a).no - fieldOf(b).no)[0] || null;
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
      <div class="crumb case-crumb"><button data-back>午後演習</button> › ${esc(cs.title)}</div>
      <div class="case-paper">
        <span class="lesson-part-tag">${esc(cs.field)}</span>
        <h2 class="lesson-title" style="font-size:19px">${esc(cs.title)}</h2>
        <p class="case-intro">${esc(cs.intro)}</p>
        ${cs.text.map(paragraph).join('')}
      </div>
      <div class="q-card case-q">
        <p class="q-source">設問 ${qIdx + 1} / ${cs.questions.length}${isWrite ? ' ・ <span class="pill pill-accent">記述式</span>' : ''}<span class="case-timer" id="case-timer" title="この演習にかかっている時間(アプリを離れている間は止まります)">経過 ${fmtClock(elapsedMs())}</span></p>
        ${resumed ? `<p class="quiz-resumed" role="status">前回の続き(設問${qIdx + 1})から始めています。<button class="btn-text" id="case-restart">はじめから解く</button></p>` : ''}
        <p class="q-text">${esc(q.q)}</p>
        ${isWrite ? writeBody(q, done) : choiceBody(q, done)}
        <div id="case-feedback">${done ? feedbackOf(q, answers[qIdx]) : ''}</div>
        ${done ? `<div class="quiz-next is-next"><button class="btn btn-primary" id="case-next">
          ${qIdx + 1 >= cs.questions.length ? '結果を見る' : '次の設問へ'}</button></div>` : ''}
      </div>
      </div>`;
    $view().querySelector('.case-paper').scrollTop = paperScroll;

    $view().querySelector('[data-back]').addEventListener('click', () => renderMenu());
    const restart = document.getElementById('case-restart');
    if (restart) restart.addEventListener('click', () => start(cs.id, true));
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
        <p class="feedback-exp">${esc(q.exp)}</p>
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
      ${revealed ? `
        <div class="model-box">
          <p class="model-label">解答例</p>
          <p class="model-text">${esc(q.model)}</p>
          ${hits.length ? `
            <p class="model-label" style="margin-top:10px">採点の着眼点(キーワード)</p>
            <div class="kw-list">${hits.map((h) => `<span class="kw ${h.hit ? 'hit' : ''}">${h.hit ? '含む: ' : ''}${esc(h.k)}</span>`).join('')}</div>` : ''}
          <p class="feedback-exp" style="margin-top:10px">${esc(q.exp)}</p>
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

  function finish() {
    stopClock();
    drop(cs.id);
    const spent = elapsedMs();
    const total = cs.questions.length;
    const pts = cs.questions.map((q, i) => pointOf(q, answers[i]));
    const score = pts.reduce((s, p) => s + p, 0);
    const percent = Math.round((score / total) * 100);
    const pass = percent >= 60;
    Store.setCaseResult(cs.id, percent, pass);
    Store.logAct('case');
    Store.addHistory({ kind: '午後演習', label: cs.title, score: Math.round(score * 10) / 10, total, pass });
    const mark = (p) => (p === 1 ? '○' : (p > 0 ? '△' : '×'));
    const hasWrite = cs.questions.some((q) => q.type === 'write');
    // 見直し: × と △ の設問を、正解(解答例)・自分の解答・解説つきで並べる
    const miss = cs.questions.map((q, i) => ({ q, a: answers[i], p: pts[i], i })).filter((x) => x.p < 1);
    const review = miss.length ? `
      <div class="review-list">
        <h3 style="font-size:14px;font-weight:900;margin-bottom:10px">見直し(${miss.length}問)</h3>
        ${miss.map(({ q, a, p, i }) => `
          <div class="review-item">
            <p class="rv-meta">設問${i + 1}${q.type === 'write' ? ' ・ 記述式' : ''} ・ ${mark(p)}</p>
            <p class="rv-q">${esc(q.q)}</p>
            ${q.type === 'write'
              ? `<p><span class="rv-a">解答例: ${esc(q.model)}</span></p>${a && a.text ? `<p class="rv-mine">自分の解答: ${esc(a.text)}</p>` : ''}`
              : `<p><span class="rv-a">正解: ${KEYS[q.answer]} ${esc(q.choices[q.answer])}</span> / <span class="rv-your">自分の解答: ${KEYS[a]} ${esc(q.choices[a])}</span></p>`}
            <p class="rv-exp">${esc(q.exp)}</p>
            ${q.choices ? Why.review(q, a) : ''}
          </div>`).join('')}
      </div>` : '';
    const next = nextCase(cs.id);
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
          <div class="result-breakdown-row"><span>設問ごとの結果</span><b class="cb-marks">${pts.map((p) => `<span class="${p === 1 ? 'ok' : (p > 0 ? 'mid' : 'ng')}">${mark(p)}</span>`).join('')}</b></div>
          <div class="result-breakdown-row"><span>かかった時間</span><b id="case-spent">${fmtDuration(spent)}</b></div>
          <p class="cb-note">本番の科目Bは、この演習より長い文章の1問を、約30分で解きます。</p>
        </div>
        <div class="btn-row" style="justify-content:center">
          ${pass ? nextBtn + retryBtn : retryBtn + nextBtn}
          <button class="btn btn-ghost" id="case-menu">一覧へ戻る</button>
        </div>
        ${next ? `<p class="cb-next">次の演習: ${esc(next.title)}(${esc(nextWhere)})</p>` : ''}
        ${review}
      </div></div>`;
    document.getElementById('case-menu').addEventListener('click', () => renderMenu());
    document.getElementById('case-retry').addEventListener('click', () => start(cs.id, true));
    const goNext = document.getElementById('case-next-case');
    if (goNext) goNext.addEventListener('click', () => start(goNext.dataset.next));
    window.scrollTo(0, 0);
  }

  return { renderMenu, start, partials, drop, leave };
})();
