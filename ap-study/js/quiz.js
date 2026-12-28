// クイズエンジン: 一問一答 / 本番レベル演習 / 模擬試験 で共通利用
const Quiz = (() => {
  const KEYS = ['ア', 'イ', 'ウ', 'エ'];
  let state = null;
  let timerId = null;

  const $view = () => document.getElementById('view-quiz');

  function esc(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // 選択肢の並びを出題ごとにシャッフルした問題を返す(正解位置の偏り・位置の暗記を防ぐ)。
  // 数値だけの選択肢は本試験と同じく小さい順のまま残す。
  function isNumericChoices(choices) {
    return choices.every((c) => /^約?[−\-]?[\d.,]+\s*(倍|回目?|通り|個|台|人日?|人月|(ミリ|マイクロ|ナノ)?秒|分|時間|日|か月|年|(百?万|億)?円|億|%|[kMGT]?(ビット|バイト)|[kMG]?Hz|MIPS)?$/.test(String(c).trim()));
  }
  function withShuffledChoices(q) {
    if (!q.choices || q.fixedOrder || isNumericChoices(q.choices)) return q;
    const order = shuffle(q.choices.map((_, i) => i));
    return Object.assign({}, q, {
      choices: order.map((i) => q.choices[i]),
      answer: order.indexOf(q.answer),
      // データ上の並びから見た選択肢の順番。模試を中断したとき、同じ並びで再開するために使う
      _order: order.map((i) => (q._order ? q._order[i] : i)),
    });
  }

  // config: { title, questions, mode: 'check'|'practice'|'mock',
  //           passRate, timeLimitSec, backLabel, onBack, onFinish, onAnswer,
  //           resume: { kind, arg }(途中で離れたとき、続きから始められるようにする。register を参照) }
  // restore: 途中から再開するときの進み具合(loadMock・partials の結果)
  function start(config, restore) {
    stopTimer();
    // 再開するときは、離れたときと同じ選択肢の並びのまま使う
    config = Object.assign({}, config, { questions: restore ? config.questions : config.questions.map(withShuffledChoices) });
    state = {
      cfg: config,
      idx: 0,
      answers: [], // { picked, correct }
      startedAt: Date.now(),
      remainSec: config.timeLimitSec || 0,
      recall: Store.pref('recall', false),
      revealed: false,
      // 履歴(戻る・再読み込み)から、このクイズを見分けるための名前
      place: (restore && restore.place) || `${config.mode === 'mock' ? 'mock' : 'quiz'}-${Date.now()}`,
    };
    Nav.at('quiz', config.title, state.place);
    if (config.mode === 'mock') {
      // 本番のCBTと同じく、答えはいつでも変えられ、前後の問題へ自由に移動できる
      const n = config.questions.length;
      Object.assign(state, { picks: Array(n).fill(null), flags: new Set(), times: Array(n).fill(0), enteredAt: Date.now(), panel: null, done: false });
      if (!restore) Tools.clearMemo('mock');
      else {
        Object.assign(state, { picks: restore.picks.slice(), flags: new Set(restore.flags), times: restore.times.slice(), idx: restore.idx, remainSec: restore.remainSec });
      }
    } else if (restore) {
      state.answers = restore.picks.map((p, i) => ({ picked: p, correct: p === config.questions[i].answer }));
      state.idx = state.answers.length;
      state.resumed = true;
    }
    App.show('quiz');
    if (state.idx >= config.questions.length) { finish(false); return; } // 最後の問題に答えたところで離れていた
    if (config.timeLimitSec) startTimer();
    renderQuestion();
    if (config.mode === 'mock') fitCbt(); else toQuestion();
  }

  function startTimer() {
    timerId = setInterval(() => {
      state.remainSec -= 1;
      const el = document.getElementById('quiz-timer');
      if (el) {
        el.textContent = fmtTime(state.remainSec);
        el.classList.toggle('is-warn', state.remainSec <= 60);
      }
      if (state.remainSec <= 0) {
        stopTimer();
        finish(true);
      } else if (state.remainSec % 10 === 0) saveMock();
    }, 1000);
  }

  function stopTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
  }

  function fmtTime(sec) {
    const m = Math.floor(Math.max(0, sec) / 60);
    const s = Math.max(0, sec) % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function header() {
    const { cfg, idx } = state;
    const total = cfg.questions.length;
    const pct = (idx / total) * 100;
    return `
      <div class="quiz-top">
        <span class="quiz-top-label">${esc(cfg.title)}</span>
        ${cfg.timeLimitSec
          ? `<span class="quiz-timer" id="quiz-timer">${fmtTime(state.remainSec)}</span>`
          : ''}
        <span class="quiz-count">${idx + 1} / ${total} 問</span>
      </div>
      <div class="quiz-progress"><div class="quiz-progress-fill" style="width:${pct}%"></div></div>`;
  }

  // 出典。「科目A 頻出テーマ(セキュリティ)」の分野名は、となりに付ける分野の札と重なるので省く
  const sourceOf = (q) => (q.source ? `<span class="q-source">${esc(q.source.replace(/\(.*\)$/, ''))}</span>` : '');

  function renderQuestion() {
    if (state.cfg.mode === 'mock') { renderCbt(); return; }
    const { cfg, idx } = state;
    const q = cfg.questions[idx];
    // 想起モード(模試以外): 選択肢を隠し、答えを思い出してから開く
    const recall = state.recall && cfg.mode !== 'mock';
    const hidden = recall && !state.revealed;
    const toggle = cfg.mode !== 'mock'
      ? `<button class="recall-toggle ${state.recall ? 'on' : ''}" id="recall-toggle" role="switch" aria-checked="${state.recall}">
           <span class="rt-dot"></span>想起モード</button>`
      : '';
    const calc = Pick.isCalc(q); // 計算問題では、本番と同じように電卓を使える
    if (!calc) Tools.leave();

    $view().innerHTML = `
      <div class="quiz-shell">
        ${header()}
        ${state.resumed ? `<p class="quiz-resumed" role="status">前回の続き(${idx + 1}問目)から始めています。<button class="btn-text" id="quiz-restart">はじめから解く</button></p>` : ''}
        <div class="q-card">
          <div class="q-card-top"><span class="q-from">${Field.tag(q.partId)}${sourceOf(q)}</span><span class="q-tools">${calc ? Tools.buttons(['calc']) : ''}${toggle}</span></div>
          <p class="q-text">${Wrap.keep(esc(q.q))}</p>
          ${hidden
            ? `<div class="recall-prompt">
                 <p>答えを頭に思い浮かべてから、選択肢を開こう。<br><span class="rp-sub">思い出そうとするほど記憶に定着します。</span></p>
                 <button class="btn btn-primary" id="recall-reveal">選択肢を見る</button>
               </div>`
            : `<div class="choices">
                ${q.choices.map((c, i) => `
                  <button class="choice" data-i="${i}">
                    <span class="choice-key">${KEYS[i]}</span><span>${esc(c)}</span>
                  </button>`).join('')}
              </div>`}
          <div id="quiz-feedback"></div>
        </div>
        <div id="quiz-hands"></div>
        <div class="quiz-next">
          <span class="kbd-hint">キーボード: 1〜4キーで解答 ・ Enterキーで次へ</span>
          <button class="btn btn-ghost" id="quiz-quit">${esc(cfg.backLabel || 'やめる')}</button>
        </div>
      </div>`;

    $view().querySelectorAll('.choice').forEach((btn) => {
      btn.addEventListener('click', () => pick(Number(btn.dataset.i)));
    });
    const reveal = document.getElementById('recall-reveal');
    if (reveal) reveal.addEventListener('click', () => { state.revealed = true; renderQuestion(); toQuestion(); });
    const tg = document.getElementById('recall-toggle');
    if (tg) tg.addEventListener('click', () => {
      state.recall = !state.recall;
      Store.setPref('recall', state.recall);
      renderQuestion();
    });
    document.getElementById('quiz-quit').addEventListener('click', quit);
    const restart = document.getElementById('quiz-restart');
    if (restart) restart.addEventListener('click', () => {
      const { kind, arg } = cfg.resume;
      dropPartial(cfg.resume);
      start(Object.assign(makers[kind](arg), { onBack: cfg.onBack, backLabel: cfg.backLabel }));
    });
  }

  // 間違えた問題に関係する教材の節。その場で要点だけ開いて確認できる(教材そのものは、結果の見直しから開ける)
  function relatedBox(q) {
    const rel = typeof Relate !== 'undefined' ? Relate.find(q) : null;
    if (!rel || !rel.sec) return '';
    const pts = rel.sec.points && rel.sec.points.length
      ? `<ul>${rel.sec.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`
      : `<p>${esc(rel.sec.body.split('\n')[0].slice(0, 180))}…</p>`;
    return `
      <details class="rel-box">
        <summary><span class="rel-label">教材の要点を見る</span><span class="rel-where">${esc(rel.unit.title)} › ${esc(rel.sec.h)}</span></summary>
        ${rel.snippet ? `<p class="rel-snip">${esc(rel.snippet)}</p>` : ''}
        ${pts}
      </details>`;
  }

  function pick(i) {
    if (!state || state.answers.length > state.idx) return; // 二重回答ガード
    const { cfg, idx } = state;
    const q = cfg.questions[idx];
    const correct = i === q.answer;
    state.answers.push({ picked: i, correct });
    if (q.partId) Store.recordAnswer(q.partId, correct);
    if (q.qid) {
      Store.markWrong(q.qid, !correct); // 復習リストの追加/解除
      Store.srsReview(q.qid, correct);  // 間隔反復スケジュール更新
    }
    Store.studyTick();                  // 学習ストリーク・今日の学習数
    if (cfg.onAnswer) cfg.onAnswer(correct);
    savePartial();

    // 即時フィードバック(一問一答・本番レベル演習)
    $view().querySelectorAll('.choice').forEach((btn, bi) => {
      btn.disabled = true;
      if (bi === q.answer) btn.classList.add('is-correct');
      else if (bi === i && !correct) btn.classList.add('is-wrong');
      // 不正解の選択肢には、それが何か・なぜ違うかを添える(1問で4つの選択肢から学べるように)
      btn.lastElementChild.insertAdjacentHTML('beforeend', Why.tag(q, bi));
    });
    const last = idx + 1 >= cfg.questions.length;
    const reasons = !correct
      ? `<div class="reason-box">
           <span class="reason-label">なぜ間違えた?(記録して弱点を分析)</span>
           <div class="reason-chips">
             <button class="reason-chip" data-r="careless">ケアレスミス</button>
             <button class="reason-chip" data-r="knowledge">知識不足</button>
             <button class="reason-chip" data-r="guess">あてずっぽう</button>
           </div>
         </div>`
      : '';
    // 正解でも自信がなければ、間隔反復で明日もう一度出す(まぐれ当たりを定着と見なさない)
    const unsure = correct && q.qid
      ? `<div class="unsure-box">
           <button class="reason-chip" id="unsure-btn">自信がなかった(まぐれ)</button>
           <span class="unsure-note">押すと、明日もう一度出題します</span>
         </div>`
      : '';
    document.getElementById('quiz-feedback').innerHTML = `
      <div class="feedback ${correct ? 'ok' : 'ng'}">
        <p class="feedback-head">${correct ? '正解!この調子!' : `残念、不正解… 正解は「${KEYS[q.answer]}」。解説を読んで整理しよう`}</p>
        <p class="feedback-exp">${Wrap.keep(esc(q.exp || ''))}</p>
        ${correct ? '' : Pairs.hint(q.choices[q.answer], q.choices[i]) + relatedBox(q)}
        ${reasons}${unsure}
      </div>`;
    const unsureBtn = document.getElementById('unsure-btn');
    if (unsureBtn) unsureBtn.addEventListener('click', () => {
      Store.srsUnsure(q.qid);
      unsureBtn.classList.add('on');
      unsureBtn.disabled = true;
      unsureBtn.nextElementSibling.textContent = '明日もう一度出題します';
    });
    $view().querySelectorAll('.reason-box .reason-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        Store.addReason(chip.dataset.r);
        const box = chip.closest('.reason-box');
        box.querySelectorAll('.reason-chip').forEach((c) => { c.classList.remove('on'); c.disabled = true; });
        chip.classList.add('on');
        box.querySelector('.reason-label').textContent = '記録しました。次に活かそう。';
      });
    });
    const nextWrap = $view().querySelector('.quiz-next');
    nextWrap.innerHTML = `<button class="btn btn-primary" id="quiz-next-btn">${last ? '結果を見る' : '次の問題へ'}</button>`;
    nextWrap.classList.add('is-next'); // 解説が長くても、いつでも進めるように画面の下に固定する
    const btn = document.getElementById('quiz-next-btn');
    btn.addEventListener('click', next);
    Hands.show(document.getElementById('quiz-hands'), q.qid, nextWrap); // ハンズオンのある問題なら、正解でも不正解でも出す
    settle($view().querySelector('.choices'), document.getElementById('quiz-feedback'), btn);
  }

  // 答え合わせのあと、「次へ」にフォーカスを移す(Enterキーで進める)。
  // ふつうに focus() すると画面がボタンまで飛び、正誤と選択肢の説明が画面の外に出てしまう。
  // 解説の終わり(end)が隠れているときだけ、読み始める場所(top)が画面の上に来るところまで動かす
  function settle(top, end, btn) {
    btn.focus({ preventScroll: true });
    const hidden = end.getBoundingClientRect().bottom + 12 - Math.min(btn.getBoundingClientRect().top, window.innerHeight);
    const by = Math.min(hidden, top.getBoundingClientRect().top - 76);
    if (by <= 0) return;
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollBy({ top: by, behavior: calm ? 'auto' : 'smooth' });
  }

  function next() {
    state.idx += 1;
    state.revealed = false;
    state.resumed = false;
    if (state.idx >= state.cfg.questions.length) { finish(false); return; }
    renderQuestion();
    toQuestion();
  }

  // 問題を読み始める位置に合わせる(前の問題で下げた位置のままだと、次の問題文が上に隠れる)。
  // ページの先頭から見せて、選択肢が最後まで収まらないときだけ、カードの上端を隠さない範囲で下げる
  function toQuestion() {
    window.scrollTo(0, 0);
    const box = (sel) => document.querySelector(sel).getBoundingClientRect();
    const card = box('#view-quiz .q-card'), tabs = box('#main-nav');
    const bottom = tabs.top > window.innerHeight / 2 ? tabs.top : window.innerHeight; // スマホは下のタブの手前まで
    const by = Math.min(card.bottom - bottom, card.top - box('.site-header').bottom - 8);
    if (by > 0) window.scrollBy(0, by);
  }

  // 模試の解答中だけ body に印を付ける(スマホでは見出しと下のタブを隠し、問題を広く見せる。押し間違いで画面が切り替わるのも防ぐ)
  const mockUi = (on) => document.body.classList.toggle('is-mock', !!on);

  function quit() {
    stopTimer();
    mockUi(false);
    const cb = state.cfg.onBack;
    state = null;
    Nav.replace(); // 終えたクイズの画面は、戻る先に残さない
    if (cb) cb();
  }

  // ---------- 一問一答・演習の途中経過(この端末にだけ保存する) ----------
  // 1問答えるたびに保存し、途中で別の画面へ移っても・閉じても、続きの問題から始められるようにする。
  // 答えた問題の記録(正答率・復習)は、その場で学習記録に入っているので、再開しても二重には数えない
  const PARTIAL_KEY = 'ap-quiz-progress';
  const PARTIAL_MAX = 5, PARTIAL_DAYS = 14;
  const makers = {}; // 種類 → 設定を作る関数 (arg, questions) => config。questions がなければ新しく選ぶ
  const register = (kind, make) => { makers[kind] = make; };
  const partialId = (r) => `${r.kind}:${r.arg || ''}`;
  const pack = (qs) => qs.map((q) => ({ id: q.qid, h: hash(q.q), o: q._order || null, src: q.source || null }));
  function readPartials() {
    try {
      const list = JSON.parse(localStorage.getItem(PARTIAL_KEY) || '[]');
      return Array.isArray(list) ? list.filter((x) => x && x.id && Array.isArray(x.picks) && Array.isArray(x.qs)) : [];
    } catch (e) { return []; }
  }
  function writePartials(list) {
    try {
      if (list.length) localStorage.setItem(PARTIAL_KEY, JSON.stringify(list.slice(0, PARTIAL_MAX)));
      else localStorage.removeItem(PARTIAL_KEY);
    } catch (e) { /* 保存できない環境では、途中からの再開はできない */ }
  }
  function savePartial() {
    const { cfg, answers, place } = state;
    if (!cfg.resume) return;
    const id = partialId(cfg.resume);
    const item = { id, kind: cfg.resume.kind, arg: cfg.resume.arg, place, title: cfg.title, at: Date.now(), picks: answers.map((a) => a.picked), qs: pack(cfg.questions) };
    writePartials([item].concat(readPartials().filter((x) => x.id !== id)));
  }
  // r: { kind, arg } か、一覧の id
  function dropPartial(r) {
    if (r) writePartials(readPartials().filter((x) => x.id !== (typeof r === 'string' ? r : partialId(r))));
  }
  // 途中になっているクイズの一覧(新しい順)。問題が変わって続けられなくなったもの・古いもの・別の端末で終えたユニットは片づける
  function partials() {
    const list = readPartials();
    const live = list.map((x) => {
      if (Date.now() - x.at > PARTIAL_DAYS * 86400000 || !makers[x.kind]) return null;
      const st = x.kind === 'check' ? Store.unitState(x.arg) : null;
      if (st && st.clearedAt > x.at) return null;
      const questions = unpack(x.qs);
      if (!questions || !x.picks.length || x.picks.length > questions.length) return null;
      if (!x.picks.every((p, i) => Number.isInteger(p) && p >= 0 && p < questions[i].choices.length)) return null;
      return Object.assign({}, x, { questions, answered: x.picks.length, total: questions.length });
    });
    if (live.includes(null)) writePartials(list.filter((_, i) => live[i]));
    return live.filter(Boolean);
  }
  function resumePartial(id, extra) {
    const p = partials().find((x) => x.id === id);
    const cfg = p && makers[p.kind](p.arg, p.questions);
    if (!cfg) return false;
    start(Object.assign(cfg, extra), p);
    return true;
  }
  // 種類を指定して始める。途中のものがあれば続きから、なければ新しく。出す問題がなければ false
  function open(kind, arg, extra) {
    if (resumePartial(partialId({ kind, arg }), extra)) return true;
    const cfg = makers[kind](arg);
    if (!cfg || !cfg.questions.length) return false;
    start(Object.assign(cfg, extra));
    return true;
  }
  // 履歴から戻ってきたとき: 結果の画面が残っていればそのまま見せ、途中で離れたクイズなら続きから始める
  function reopen(place) {
    if (state && state.result && state.place === place) {
      App.show('quiz');
      Nav.at('quiz', state.cfg.title, place);
      return true;
    }
    const p = place && partials().find((x) => x.place === place);
    return !!p && resumePartial(p.id);
  }

  // ---------- 模試の中断と再開(この端末にだけ保存する。端末間の同期はしない) ----------
  const MOCK_KEY = 'ap-mock-progress';
  const hash = (str) => { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0; return h; };
  // 進み具合を保存する(答えを選ぶ・移動する・10秒ごと・画面を閉じるとき)
  function saveMock() {
    if (!state || state.cfg.mode !== 'mock' || state.done || !state.cfg.plan) return;
    const times = state.times.slice();
    times[state.idx] += Date.now() - state.enteredAt; // いま表示している問題で使った時間も含める
    const data = {
      v: 1, plan: state.cfg.plan, savedAt: Date.now(), idx: state.idx, remainSec: state.remainSec,
      picks: state.picks, flags: [...state.flags], times,
      qs: pack(state.cfg.questions),
    };
    try { localStorage.setItem(MOCK_KEY, JSON.stringify(data)); } catch (e) { /* 保存できない環境では、中断しても再開できない */ }
  }
  function discardMock() {
    try { localStorage.removeItem(MOCK_KEY); } catch (e) { /* noop */ }
  }
  // 保存したものが残っているか(再開できるかどうかは loadMock で確かめる)
  function hasSavedMock() {
    try { return !!localStorage.getItem(MOCK_KEY); } catch (e) { return false; }
  }
  // 保存した問題(pack)を、離れたときと同じ選択肢の並びで組み立てる。教材の更新で問題が変わっていたら null
  function unpack(qs) {
    const byId = new Map((AP.allQuestions || []).map((q) => [q.qid, q]));
    const out = [];
    for (const sv of qs) {
      const base = byId.get(sv.id);
      if (!base || hash(base.q) !== sv.h) return null;
      const o = sv.o;
      if (o && (o.length !== base.choices.length || o.slice().sort().join() !== base.choices.map((_, i) => i).join())) return null;
      out.push(Object.assign({}, base,
        o ? { choices: o.map((i) => base.choices[i]), answer: o.indexOf(base.answer), _order: o } : {},
        sv.src ? { source: sv.src } : {}));
    }
    return out;
  }
  // 保存してある模試を読み、問題を中断したときと同じ並びで組み立てる。
  // 教材の更新などで問題が合わなくなっていたら使わない(null)
  function loadMock() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(MOCK_KEY) || 'null'); } catch (e) { d = null; }
    if (!d || d.v !== 1 || !d.plan || !Array.isArray(d.qs) || !d.qs.length) return null;
    const n = d.qs.length;
    const okList = (a) => Array.isArray(a) && a.length === n;
    if (!okList(d.picks) || !okList(d.times) || !Array.isArray(d.flags) || !(d.remainSec > 0) || !(d.idx >= 0 && d.idx < n)) return null;
    const questions = unpack(d.qs);
    if (!questions) return null;
    const picks = d.picks.map((p, i) => (Number.isInteger(p) && p >= 0 && p < questions[i].choices.length ? p : null));
    return {
      plan: d.plan, questions, picks, idx: d.idx, remainSec: Math.round(d.remainSec), savedAt: d.savedAt || 0,
      flags: d.flags.filter((i) => Number.isInteger(i) && i >= 0 && i < n),
      times: d.times.map((t) => (t > 0 ? t : 0)),
      total: n, answered: picks.filter((p) => p !== null).length,
    };
  }
  // 模試やクイズの途中で別の画面へ移ったとき: 時計を止める。模試は進み具合を保存する(続きは模試タブから)。
  // 結果の画面は残しておく(「教材で確認」で教材を見てから、「戻る」で見直しの続きに戻れるように)
  function leave() {
    mockUi(false);
    if (!state || state.result) return;
    saveMock();
    stopTimer();
    state = null;
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveMock(); });
  window.addEventListener('pagehide', saveMock);

  function finish(timeUp) {
    stopTimer();
    if (state.cfg.mode === 'mock') commitCbt();
    const { cfg } = state;
    const total = cfg.questions.length;
    const given = state.answers.filter(Boolean);
    const score = given.filter((a) => a.correct).length;
    const answered = given.length;
    const percent = Math.round((score / total) * 100);
    const pass = (score / total) >= (cfg.passRate || 0.6);
    const result = { score, total, answered, percent, pass, timeUp };
    state.result = result;
    dropPartial(cfg.resume);
    if (cfg.onFinish) {
      const detail = cfg.mode === 'mock' ? { questions: cfg.questions, answers: state.answers, times: state.times, flags: [...state.flags] } : null;
      state.saved = cfg.onFinish(result, detail); // 模試は、記録の番号(終えた時刻)を返す
    }
    state.settled = Stumble.settleBy(cfg.questions); // これで全問を正解できたユニットは、完了にする
    renderResult(result);
    window.scrollTo(0, 0); // 結果は、点数のある先頭から見せる
  }

  function renderResult(r) {
    const { cfg } = state;
    mockUi(false);
    Tools.leave();
    // 分野別内訳(模試用)
    let breakdown = '';
    if (cfg.mode === 'mock') {
      const byPart = {};
      cfg.questions.forEach((q, i) => {
        const a = state.answers[i];
        const b = byPart[q.partId] || (byPart[q.partId] = { c: 0, t: 0 });
        b.t += 1;
        if (a && a.correct) b.c += 1;
      });
      breakdown = `<div class="result-breakdown">${AP.parts
        .filter((p) => byPart[p.id])
        .map((p) => {
          const b = byPart[p.id];
          return `<div class="result-breakdown-row"><span>${Field.label(p.id)}</span><b>${b.c} / ${b.t}</b></div>`;
        }).join('')}</div>`;
    }

    const timeBox = cfg.mode === 'mock' ? timeAnalysis() : '';

    // 問題の見直し。模試では、間違えた問題・見直しの印を付けた問題・すべて を切り替えられる
    const isMock = cfg.mode === 'mock';
    const every = cfg.questions.map((q, i) => ({ q, a: state.answers[i], i }));
    const wrong = every.filter((x) => !x.a || !x.a.correct);
    const marked = isMock ? every.filter((x) => state.flags.has(x.i)) : [];
    const lessonBtn = (q) => {
      const rel = typeof Relate !== 'undefined' ? Relate.find(q) : null;
      if (!rel) return '';
      const n = rel.sec ? Order.tagsOf(rel.sec).length : 0;
      return `<button class="btn-mini rv-lesson" data-unit="${rel.unit.id}" ${rel.sec ? `data-sec="${rel.idx}"` : ''}>教材で確認: ${esc(rel.sec ? rel.sec.h : rel.unit.title)} →</button>${n ? `<span class="rv-asked">直近8回で${n}問 出た論点</span>` : ''}`;
    };
    const item = ({ q, a, i }) => `
      <div class="review-item">
        ${isMock ? `<p class="rv-meta">問${i + 1} ・ ${a ? (a.correct ? '○ 正解' : '× 不正解') : '未回答'} ・ 考えた時間 ${fmtTime(Math.round(state.times[i] / 1000))}${state.flags.has(i) ? ' ・ 見直しの印あり' : ''}</p>` : ''}
        <p class="rv-q">${esc(q.q)}</p>
        <p class="rv-a">正解: ${KEYS[q.answer]} ${esc(q.choices[q.answer])}</p>
        ${a ? (a.correct ? '' : `<p class="rv-your">自分の解答: ${KEYS[a.picked]} ${esc(q.choices[a.picked])}</p>`) : '<p class="rv-your">未回答</p>'}
        <p class="rv-exp">${Wrap.keep(esc(q.exp || ''))}</p>
        ${a && !a.correct ? Why.review(q, a.picked) : ''}
        ${lessonBtn(q)}
        ${Hands.slot(q.qid)}
      </div>`;
    const lists = { wrong, marked, every };
    const chip = (key, label) => `<button class="chip ${key === state.list ? 'is-active' : ''}" data-list="${key}" aria-pressed="${key === state.list}" ${lists[key].length ? '' : 'disabled'}>${label} ${lists[key].length}</button>`;
    // 開いたときは間違えた問題を出す。全問正解なら、すべての問題
    if (isMock && !(state.list && lists[state.list].length)) state.list = wrong.length ? 'wrong' : 'every';
    const reviewHtml = () => (isMock
      ? `<h3>問題の見直し</h3>
         ${cfg.record ? '' : '<p class="rv-kept">この結果は「模試」タブに残ります。あとからでも、同じ画面で見直せます。</p>'}
         <div class="chip-row rv-filter" role="group" aria-label="見直す問題">${chip('wrong', '間違い')}${chip('marked', '見直しの印')}${chip('every', 'すべて')}</div>
         ${lists[state.list].map(item).join('')}`
      : `<h3>見直し(${wrong.length}問)</h3>${wrong.map(item).join('')}`);
    // 模試: 間違えた論点を、本番によく出る順にまとめる(どこから読み直せばよいか、すぐ分かるように)
    const weak = isMock ? Stumble.from(wrong.map((x) => x.q)) : [];
    const weakHtml = weak.length ? `
          <section class="review-list result-weak"><h3>この模試で間違えた論点</h3>
            <p class="rv-kept">本番によく出る論点から並べました。上から読み直すと、点が伸びやすくなります。</p>${Stumble.rows(weak, { top: 5, quiz: false })}</section>` : '';
    const review = isMock || wrong.length ? `<div class="review-list" id="review-list">${reviewHtml()}</div>` : '';
    const actions = typeof cfg.nextActions === 'function' ? cfg.nextActions(r) : (cfg.nextActions || []);
    const hasPrimary = actions.some((x) => x.primary);

    const passLabel = (typeof cfg.passLabel === 'function' ? cfg.passLabel(r) : cfg.passLabel) || (r.pass ? 'CLEAR!' : 'NOT CLEAR');
    const settled = cfg.unitId ? [] : (state.settled || []); // ユニットの確認テストでは、説明の文(resultNote)で伝える
    $view().innerHTML = `
      <div class="quiz-shell">
        <div class="quiz-result">
          <p class="result-verdict ${r.pass ? 'pass' : 'fail'}">${esc(passLabel)}</p>
          <p class="score-big">${r.score}<small> / ${r.total} 問正解(${r.percent}%)</small></p>
          <p class="result-sub">${esc(cfg.resultNote ? cfg.resultNote(r) : '')}${r.timeUp ? '(時間切れで終了しました)' : ''}</p>
          ${settled.length ? `<p class="result-done">${settled.map((u) => `「${esc(u.title)}」`).join('')}の確認テストを、全問正解できました。ユニット完了です。</p>` : ''}
          ${breakdown}
          ${timeBox}
          <div class="btn-row" style="justify-content:center">
            ${actions.map((x, i) => `<button class="btn ${x.primary ? 'btn-primary' : 'btn-ghost'}" data-action="${i}">${esc(x.label)}</button>`).join('')}
            ${wrong.length && wrong.length < r.total ? `<button class="btn ${hasPrimary ? 'btn-ghost' : 'btn-primary'}" id="result-retry-wrong">間違えた${wrong.length}問だけ解き直す</button>` : ''}
            <button class="btn ${hasPrimary || (wrong.length && wrong.length < r.total) ? 'btn-ghost' : 'btn-primary'}" id="result-back">${esc(cfg.backLabel || '戻る')}</button>
            ${cfg.record ? '' : `<button class="btn btn-ghost" id="result-retry">${cfg.retryLabel || 'もう一度挑戦'}</button>`}
          </div>
          ${cfg.record ? '' : NextUp.html(wrong.length ? '見直したら、' : '')}
          ${weakHtml}
          ${review}
          ${!isMock && wrong.length > 2 ? NextUp.html() : ''}
          ${cfg.record ? '<p class="rv-remove"><button class="btn-text" id="result-remove">この回の記録を消す</button></p>' : ''}
        </div>
      </div>`;

    document.getElementById('result-back').addEventListener('click', quit);
    $view().querySelectorAll('[data-action]').forEach((b) => {
      b.addEventListener('click', () => { const fn = actions[Number(b.dataset.action)].fn; state = null; Nav.replace(); fn(); });
    });
    const listEl = document.getElementById('review-list');
    if (listEl) listEl.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.closest('.hands')) return;
      if (b.dataset.list) {
        state.list = b.dataset.list;
        Hands.keep(listEl, () => { listEl.innerHTML = reviewHtml(); });
        listEl.querySelector('.rv-filter .is-active').focus({ preventScroll: true });
      } else if (b.dataset.unit) Course.openLesson(b.dataset.unit, b.dataset.sec === undefined ? undefined : Number(b.dataset.sec));
    });
    const remove = document.getElementById('result-remove');
    if (remove) remove.addEventListener('click', cfg.onRemove);
    const retryWrong = document.getElementById('result-retry-wrong');
    if (retryWrong) retryWrong.addEventListener('click', () => {
      const base = state.cfg;
      if (base.retryWrong) { base.retryWrong(); return; }
      start({
        title: `解き直し: ${base.title.replace(/^解き直し: /, '')}`,
        questions: shuffle(wrong.map((x) => x.q)),
        mode: base.mode === 'mock' ? 'practice' : base.mode,
        passRate: 1,
        passLabel: null,
        backLabel: base.backLabel,
        onBack: base.onBack,
        retryLabel: 'もう一度解き直す',
        resultNote: (r2) => (r2.pass
          ? '全問正解!解き直した問題も、間隔反復で日をあけてもう一度出題されます。'
          : 'まだ間違えた問題があります。解説を読み、教材に戻って確かめよう。'),
      });
    });
    const retry = document.getElementById('result-retry');
    if (retry) retry.addEventListener('click', () => {
      const cfg2 = state.cfg;
      start(Object.assign({}, cfg2, {
        questions: cfg2.reshuffleOnRetry ? shuffle(cfg2.questions) : cfg2.questions,
      }));
    });
  }

  // 記録してある模試の結果を、終えたときと同じ画面で開く。直前まで見ていた結果なら、そのまま出す(選択肢の並びや、選んだ一覧を変えない)
  function showRecord(config, at, detail) {
    leave(); // 途中の問題があれば、進み具合を保存して片づける
    if (!state || state.saved !== at) {
      const { result, answers, times, flags } = detail;
      state = { cfg: config, answers, times, flags: new Set(flags), result, saved: at, idx: 0 };
    }
    App.show('quiz', 'exam');
    renderResult(state.result);
  }

  // ---------- 模試(本番のCBTと同じ操作) ----------
  // いま表示している問題で使った時間を記録する(問題を移るとき・提出するとき)
  function leaveCurrent() {
    const now = Date.now();
    state.times[state.idx] += now - state.enteredAt;
    state.enteredAt = now;
  }
  function goTo(i) {
    if (i < 0 || i >= state.cfg.questions.length) return;
    leaveCurrent();
    state.idx = i;
    state.panel = null;
    renderCbt();
    window.scrollTo(0, 0);
    fitCbt();
  }
  // 4つの選択肢が「次へ」の帯の下に隠れる問題だけ、字と余白を少し詰める。それでも隠れるときは、もう1段だけ詰める。
  // 2段詰めても入りきらない長い問題は、どのみち下げて読むので、字の大きい1段目にしておく。
  // 決めるのは、問題を開いたときと画面の幅が変わったとき(スマホの向きを変えたとき)だけ。
  // 答えを選んだときや、アドレスバーの出入りで高さだけが変わったときは決め直さない(読んでいる途中で字の大きさを変えないため)
  const TIGHT = ['is-tight', 'is-tighter']; // 詰めかたの1段目と2段目(style.css)
  function fitCbt() {
    const shell = $view().querySelector('.cbt');
    const page = document.documentElement;
    const tighten = (n) => { shell.classList.remove(...TIGHT); shell.classList.add(...TIGHT.slice(0, n)); };
    const fits = (n) => {
      tighten(n);
      return shell.querySelector('.choices').getBoundingClientRect().bottom + window.scrollY <= page.clientHeight - shell.querySelector('.cbt-nav').offsetHeight;
    };
    const n = [0, 1, 2].find(fits);
    state.width = page.clientWidth;
    state.tight = n === undefined ? 1 : n;
    tighten(state.tight);
    markMore();
  }
  // 詰めても選択肢の続きが帯の下に残るときは、帯の上に「続きが下にあります」と出す(読み落としたまま「次へ」を押さないように)
  function markMore() {
    const shell = $view().querySelector('.cbt');
    const box = (sel) => shell.querySelector(sel).getBoundingClientRect();
    shell.classList.toggle('has-more', box('.choices').bottom > box('.cbt-nav').top + 8); // 8pxまでは選択肢の余白だけなので、文字は読める
  }
  const inMock = () => document.body.classList.contains('is-mock');
  window.addEventListener('scroll', () => { if (inMock()) markMore(); }, { passive: true });
  window.addEventListener('resize', () => {
    if (!inMock()) return;
    if (state.width !== document.documentElement.clientWidth) fitCbt(); else markMore();
  });
  window.addEventListener('ap-size', () => { if (inMock()) fitCbt(); });
  function toggleFlag() {
    const f = state.flags;
    if (f.has(state.idx)) f.delete(state.idx); else f.add(state.idx);
    renderCbt();
  }

  function renderCbt() {
    const { cfg, idx, picks, flags } = state;
    mockUi(true);
    const q = cfg.questions[idx];
    const total = cfg.questions.length;
    const answered = picks.filter((p) => p !== null).length;
    const last = idx === total - 1;
    const cells = cfg.questions.map((_, i) => `
      <button class="cbt-cell ${picks[i] !== null ? 'is-ans' : ''} ${flags.has(i) ? 'is-flag' : ''} ${i === idx ? 'is-cur' : ''}" data-go="${i}"
        aria-label="問${i + 1}${picks[i] !== null ? ' 解答済み' : ' 未解答'}${flags.has(i) ? ' 見直し' : ''}">${i + 1}</button>`).join('');
    const unans = total - answered;
    const panel = state.panel === 'list' ? `
      <div class="cbt-overlay" role="dialog" aria-modal="true" aria-label="問題一覧">
        <div class="cbt-panel">
          <div class="cbt-panel-head"><b>問題一覧</b><button class="btn-mini" data-close>閉じる</button></div>
          <p class="cbt-panel-sub">解答済み ${answered} ・ 未解答 ${unans} ・ 見直し ${flags.size}</p>
          <div class="cbt-grid">${cells}</div>
          <p class="cbt-legend"><i class="cbt-cell is-ans"></i>解答済み <i class="cbt-cell"></i>未解答 <i class="cbt-cell is-flag"></i>見直しの印</p>
        </div>
      </div>` : state.panel === 'confirm' ? `
      <div class="cbt-overlay" role="dialog" aria-modal="true" aria-label="解答の終了">
        <div class="cbt-panel cbt-confirm">
          <p class="cbt-confirm-title">解答を終了して採点しますか?</p>
          <p class="cbt-panel-sub">${unans ? `<b class="ng">未解答 ${unans}問</b>` : '全問解答済み'}${flags.size ? ` ・ 見直しの印 ${flags.size}問` : ''} ・ 残り時間 ${fmtTime(state.remainSec)}</p>
          <div class="btn-row" style="justify-content:center">
            <button class="btn btn-primary" id="cbt-submit">終了して採点する</button>
            <button class="btn btn-ghost" data-close>問題に戻る</button>
          </div>
        </div>
      </div>` : state.panel === 'quit' ? `
      <div class="cbt-overlay" role="dialog" aria-modal="true" aria-label="模擬試験の中断">
        <div class="cbt-panel cbt-confirm">
          <p class="cbt-confirm-title">模擬試験を中断しますか?</p>
          <p class="cbt-panel-sub">解答 ${answered} / ${total} ・ 残り時間 ${fmtTime(state.remainSec)}<br>中断すると時計が止まります。続きは、この端末の模試タブから再開できます。</p>
          <div class="btn-row" style="justify-content:center">
            <button class="btn btn-primary" id="cbt-suspend">中断する(あとで続きから)</button>
            <button class="btn btn-ghost" data-close>問題に戻る</button>
          </div>
          <p class="cbt-discard"><button class="btn-text" id="cbt-discard">この模試をやめる(採点も保存もしない)</button></p>
        </div>
      </div>` : '';

    $view().innerHTML = `
      <div class="quiz-shell cbt ${TIGHT.slice(0, state.tight || 0).join(' ')}">
        <div class="cbt-bar">
          <div class="quiz-top">
            <span class="quiz-top-label">${esc(cfg.title)}</span>
            <span class="quiz-timer ${state.remainSec <= 60 ? 'is-warn' : ''}" id="quiz-timer">${fmtTime(state.remainSec)}</span>
            <span class="quiz-count">解答 ${answered} / ${total}</span>
          </div>
          <div class="quiz-progress"><div class="quiz-progress-fill" style="width:${(answered / total) * 100}%"></div></div>
        </div>
        <div class="q-card">
          <div class="q-card-top">
            <span class="cbt-no">問${idx + 1}<small> / ${total}</small></span>
            ${Tools.buttons(['calc', 'memo'], 'mock')}
            <button class="cbt-flag ${flags.has(idx) ? 'on' : ''}" id="cbt-flag" aria-pressed="${flags.has(idx)}">${flags.has(idx) ? '見直しの印あり' : '後で見直す'}</button>
          </div>
          <p class="q-text">${Wrap.keep(esc(q.q))}</p>
          <div class="choices">
            ${q.choices.map((c, i) => `
              <button class="choice ${picks[idx] === i ? 'is-picked' : ''}" data-i="${i}" aria-pressed="${picks[idx] === i}">
                <span class="choice-key">${KEYS[i]}</span><span>${esc(c)}</span>
              </button>`).join('')}
          </div>
          <p class="q-from">${Field.tag(q.partId)}${sourceOf(q)}</p>
        </div>
        <div class="cbt-nav">
          <button class="btn btn-ghost" id="cbt-prev" ${idx === 0 ? 'disabled' : ''}>◀ 前へ</button>
          <button class="btn btn-ghost" id="cbt-list">問題一覧</button>
          ${last ? '<button class="btn btn-primary" id="cbt-end">解答を終了</button>' : '<button class="btn btn-primary" id="cbt-next">次へ ▶</button>'}
        </div>
        <div class="cbt-sub">
          <span class="kbd-hint">キーボード: 1〜4で解答 ・ ← → で移動 ・ F で見直しの印</span>
          <span class="cbt-sub-actions">
            ${last ? '' : '<button class="btn-text" id="cbt-end2">解答を終了する</button>'}
            <button class="btn-text" id="quiz-quit">中断する</button>
          </span>
        </div>
        ${panel}
      </div>`;

    const v = $view();
    v.querySelectorAll('.choice').forEach((btn) => {
      btn.addEventListener('click', () => { state.picks[state.idx] = Number(btn.dataset.i); renderCbt(); });
    });
    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    on('cbt-flag', toggleFlag);
    on('cbt-prev', () => goTo(state.idx - 1));
    on('cbt-next', () => goTo(state.idx + 1));
    on('cbt-list', () => { state.panel = 'list'; renderCbt(); });
    on('cbt-end', () => { state.panel = 'confirm'; renderCbt(); });
    on('cbt-end2', () => { state.panel = 'confirm'; renderCbt(); });
    on('cbt-submit', () => finish(false));
    on('quiz-quit', () => {
      if (cfg.plan) { state.panel = 'quit'; renderCbt(); }
      else if (confirm('中断すると採点されません。模擬試験をやめますか?')) quit();
    });
    on('cbt-suspend', () => { saveMock(); quit(); });
    on('cbt-discard', () => { discardMock(); quit(); });
    v.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => goTo(Number(b.dataset.go))));
    v.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { state.panel = null; renderCbt(); }));
    const ov = v.querySelector('.cbt-overlay');
    if (ov) ov.addEventListener('click', (e) => { if (e.target === ov) { state.panel = null; renderCbt(); } });
    markMore();
    saveMock();
  }

  // 提出: 解答を確定し、学習記録(正答率・復習リスト・間隔反復)に反映する。未解答は記録しない
  function commitCbt() {
    if (state.done) return;
    leaveCurrent();
    state.done = true;
    state.panel = null;
    discardMock();
    state.answers = state.cfg.questions.map((q, i) => {
      const p = state.picks[i];
      if (p === null) return undefined;
      const correct = p === q.answer;
      if (q.partId) Store.recordAnswer(q.partId, correct);
      if (q.qid) { Store.markWrong(q.qid, !correct); Store.srsReview(q.qid, correct); }
      Store.studyTick();
      return { picked: p, correct };
    });
  }

  // 模試の結果: 時間の使い方
  function timeAnalysis() {
    const { cfg, times, flags } = state;
    const total = cfg.questions.length;
    const usedSec = Math.round(times.reduce((a, b) => a + b, 0) / 1000);
    const budget = cfg.timeLimitSec ? cfg.timeLimitSec / total : 112;
    const answeredN = state.answers.filter(Boolean).length;
    const avg = usedSec / Math.max(1, answeredN);
    const slow = times.map((t, i) => ({ i, sec: Math.round(t / 1000) }))
      .filter((x) => x.sec > budget * 1.5).sort((a, b) => b.sec - a.sec).slice(0, 5);
    const flagged = [...flags];
    const flaggedOk = flagged.filter((i) => state.answers[i] && state.answers[i].correct).length;
    return `
      <div class="time-analysis">
        <p class="ta-row"><b>使った時間</b> ${fmtTime(usedSec)}${cfg.timeLimitSec ? ` / ${fmtTime(cfg.timeLimitSec)}` : ''}
          ・ <b>解答1問あたり</b> 平均 ${fmtTime(Math.round(avg))}(目安 ${fmtTime(Math.round(budget))})</p>
        ${slow.length ? `<p class="ta-row"><b>時間がかかった問題</b> ${slow.map((x) => `問${x.i + 1}(${fmtTime(x.sec)})`).join('・')}
          <br><span class="ta-note">本番では、目安の1.5倍を超えたら印をつけて先へ進み、最後に戻るのがコツです。</span></p>` : ''}
        ${flagged.length ? `<p class="ta-row"><b>見直しの印</b> ${flagged.length}問のうち ${flaggedOk}問 正解</p>` : ''}
      </div>`;
  }

  // 模試のキーボード操作(← → で移動、F で見直しの印)。1〜4 と Enter は app.js の共通処理
  document.addEventListener('keydown', (e) => {
    if (!state || state.cfg.mode !== 'mock' || state.done || $view().hidden) return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); goTo(state.idx + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(state.idx - 1); }
    else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); toggleFlag(); }
    else if (e.key === 'Escape' && state.panel) { state.panel = null; renderCbt(); }
  });

  // 表示中の問題(テスト・デバッグ用)
  function current() {
    return state ? state.cfg.questions[state.idx] : null;
  }

  // 解いているのがユニットの一問一答なら、そのユニット(学習時間を数えるため)
  const unitId = () => (state && state.cfg.mode === 'check' && state.cfg.resume ? state.cfg.resume.arg : null);
  return { unitId, start, open, register, partials, resumePartial, dropPartial, reopen, shuffle, withShuffledChoices, settle, current, KEYS, loadMock, discardMock, hasSavedMock, leave, showRecord };
})();
