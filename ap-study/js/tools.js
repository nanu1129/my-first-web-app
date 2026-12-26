// 本番(CBT)の画面で使える道具: 電卓とメモ。模試・科目Bの問題・計算の問題の画面に、開くボタンを出す。
// 本番と同じように、見出しをつかんで動かせて、大きさを3段階に変えられる(見た目やキーの並びは、本番と少し違う)
const Tools = (() => {
  // ---------- 電卓の計算(画面とは切り離してある) ----------
  // 打った順に計算する、ふつうの電卓。cur: 表示している数 / fresh: 次の数字から新しい数になる /
  // typed: 演算子のあとに数を入れた / acc・op: 計算を待っている数と演算子 / expr: 上に小さく出す式
  const MAX = 12; // 打てる桁数。計算の結果も、この桁数に丸める(0.1 + 0.2 が 0.30000000000000004 にならないように)
  const OPS = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b };
  const SIGN = { '+': '+', '-': '−', '*': '×', '/': '÷' };
  const zero = () => ({ cur: '0', fresh: true, typed: false, acc: null, op: null, expr: '', error: false });
  const tidy = (v) => String(Number(Number(v).toPrecision(MAX)));
  function show(t) {
    const m = /^(-?)(\d+)(\.\d*)?$/.exec(t);
    return m ? (m[1] ? '−' : '') + m[2].replace(/\B(?=(\d{3})+$)/g, ',') + (m[3] || '') : t.replace(/^-/, '−');
  }
  function press(state, k) {
    if (k === 'C') return zero();
    const s = state.error ? zero() : state;
    const to = (x) => Object.assign({}, s, x);
    if (/^\d$/.test(k) || k === '.') {
      if (s.fresh) return to({ cur: k === '.' ? '0.' : k, fresh: false, typed: true, expr: s.op ? s.expr : '' });
      if (k === '.') return s.cur.includes('.') ? s : to({ cur: `${s.cur}.` });
      if (s.cur.replace(/\D/g, '').length >= MAX) return s;
      return to({ cur: s.cur === '0' ? k : s.cur + k });
    }
    if (k === 'back') return s.fresh ? s : to({ cur: /^-?\d$/.test(s.cur) ? '0' : s.cur.slice(0, -1) });
    if (k === 'sign') return Number(s.cur) === 0 ? s : to({ cur: s.cur.startsWith('-') ? s.cur.slice(1) : `-${s.cur}`, typed: true });
    // = と演算子
    const run = () => {
      const v = OPS[s.op](s.acc, Number(s.cur));
      return Number.isFinite(v) ? tidy(v) : null;
    };
    const fail = () => Object.assign(zero(), { cur: s.op === '/' ? '0では割れません' : '大きすぎます', error: true });
    if (k === '=') {
      if (!s.op) return to({ fresh: true });
      const v = run();
      return v === null ? fail() : Object.assign(zero(), { cur: v, typed: true, expr: `${s.expr} ${show(tidy(s.cur))} =` });
    }
    if (!OPS[k]) return s;
    const v = s.op && s.typed ? run() : s.op ? tidy(s.acc) : tidy(s.cur); // 演算子を続けて押したら、最後の演算子にする
    return v === null ? fail() : Object.assign(zero(), { cur: v, acc: Number(v), op: k, expr: `${show(v)} ${SIGN[k]}` });
  }

  // ---------- 画面 ----------
  const NAME = { calc: '電卓', memo: 'メモ' };
  const ICON = {
    calc: '<path d="M6 3.5h12a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.500 19V5A1.5 1.5 0 0 1 6 3.500zM8 7.500h8M8.300 12h.01M12 12h.01M15.700 12h.01M8.300 16.200h.01M12 16.200h.01M15.700 16.200h.01"/>',
    memo: '<path d="M6 3.500h8.500L19 8v11.500a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1zM14 3.500V8.500h5M8.500 12.500h7M8.500 16h4.500"/>',
  };
  const KEYS = [['C', 'C', 'クリア'], ['back', '⌫', '1文字消す'], ['sign', '±', 'プラスとマイナスを切り替える'], ['/', '÷', 'わる'],
    ['7', '7'], ['8', '8'], ['9', '9'], ['*', '×', 'かける'], ['4', '4'], ['5', '5'], ['6', '6'], ['-', '−', 'ひく'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['+', '+', 'たす'], ['0', '0'], ['.', '.', '小数点'], ['=', '=', 'イコール']];
  const FROM_KEYBOARD = { Enter: '=', Backspace: 'back', Delete: 'C', Escape: 'C', '×': '*', '÷': '/', x: '*' };
  const SIZES = [['s', '小'], ['m', '中'], ['l', '大']];
  const SIZE_KEY = 'ap-tool-size', MEMO_KEY = 'ap-memo', MEMO_MAX = 6;

  let calc = zero();
  let memoKey = '';     // どの試験のメモか。試験ごとに分けて、この端末にだけ残す
  const wins = {};      // 作ったウィンドウ(kind → 要素)
  const read = (key, def) => { try { return JSON.parse(localStorage.getItem(key)) || def; } catch (e) { return def; } };
  const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 残せない環境では、この画面の間だけ */ } };
  const isOpen = (kind) => !!wins[kind] && !wins[kind].hidden;

  // 開くボタン。key: メモを分けるための名前(模試・問題ごと)
  function buttons(kinds, key) {
    return `<span class="tool-btns">${kinds.map((k) => `<button type="button" class="tool-btn" data-tool="${k}"${key ? ` data-memo="${key}"` : ''} aria-pressed="${isOpen(k)}" title="${NAME[k]}">
      <svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg><span>${NAME[k]}</span></button>`).join('')}</span>`;
  }
  const paintButtons = () => document.querySelectorAll('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(isOpen(b.dataset.tool))));

  function paintCalc() {
    const el = wins.calc;
    el.querySelector('.calc-expr').textContent = calc.expr;
    const cur = el.querySelector('.calc-cur');
    cur.textContent = show(calc.cur);
    cur.classList.toggle('is-long', cur.textContent.length > 11);
  }
  // 画面の外に出ないように置く
  function put(el, x, y) {
    const w = document.documentElement.clientWidth, h = window.innerHeight;
    el.style.left = `${Math.max(6, Math.min(x, w - el.offsetWidth - 6))}px`;
    el.style.top = `${Math.max(6, Math.min(y, h - el.offsetHeight - 6))}px`;
  }
  function setSize(el, v) {
    el.dataset.ws = v;
    el.querySelectorAll('[data-ws-to]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.wsTo === v)));
  }

  function create(kind) {
    const el = document.createElement('section');
    el.className = `tool-win is-${kind}`;
    el.tabIndex = -1;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', NAME[kind]);
    el.innerHTML = `
      <div class="tw-bar"><b>${NAME[kind]}</b>
        <span class="tw-sizes" role="group" aria-label="大きさ">${SIZES.map(([v, t]) => `<button type="button" data-ws-to="${v}">${t}</button>`).join('')}</span>
        <button type="button" class="tw-close" aria-label="${NAME[kind]}を閉じる">×</button></div>
      ${kind === 'calc' ? `
      <div class="calc-out" aria-live="polite"><span class="calc-expr"></span><b class="calc-cur">0</b></div>
      <div class="calc-keys">${KEYS.map(([k, t, label]) => `<button type="button" data-calc="${k}"${label ? ` aria-label="${label}"` : ''}${/[\d.]/.test(k) ? '' : ` class="is-${k === '=' ? 'eq' : 'op'}"`}>${t}</button>`).join('')}</div>`
      : '<textarea class="memo-text" maxlength="2000" aria-label="メモの内容" placeholder="計算の途中や、あとで見返すことを書く"></textarea>'}`;
    document.body.appendChild(el);
    setSize(el, read(SIZE_KEY, {})[kind] || 'm');
    drag(el, el.querySelector('.tw-bar'));

    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.calc) {
        calc = press(calc, b.dataset.calc);
        paintCalc();
        if (e.detail) el.focus({ preventScroll: true }); // 指やマウスで押したあとは、キーボードからも続きを打てる
      } else if (b.dataset.wsTo) {
        const r = el.getBoundingClientRect();
        setSize(el, b.dataset.wsTo);
        write(SIZE_KEY, Object.assign(read(SIZE_KEY, {}), { [kind]: b.dataset.wsTo }));
        put(el, r.right - el.offsetWidth, r.bottom - el.offsetHeight); // 右下の角は動かさない
      } else close(kind, true);
    });
    el.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      e.stopPropagation(); // 問題のほうの操作(1〜4で解答・←→で移動)には使わせない
      if (e.target.tagName === 'TEXTAREA') return;
      const step = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key];
      if (step) { // 矢印キーでも動かせる
        const r = el.getBoundingClientRect();
        e.preventDefault();
        put(el, r.left + step[0], r.top + step[1]);
        return;
      }
      if (kind !== 'calc' || e.target.closest('.tw-bar')) return;
      const k = FROM_KEYBOARD[e.key] || (/^[\d.+\-*/=]$/.test(e.key) ? e.key : '');
      if (!k) return;
      e.preventDefault();
      calc = press(calc, k);
      paintCalc();
    });
    if (kind === 'memo') el.querySelector('textarea').addEventListener('input', (e) => {
      const all = read(MEMO_KEY, {});
      delete all[memoKey];
      const keep = Object.entries(all).slice(1 - MEMO_MAX); // 古いものから消す
      write(MEMO_KEY, Object.fromEntries(e.target.value ? keep.concat([[memoKey, e.target.value]]) : keep));
    });
    return el;
  }

  // 見出しをつかんで動かす
  function drag(el, bar) {
    let at = null;
    bar.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('button')) return;
      const r = el.getBoundingClientRect();
      at = { x: e.clientX - r.left, y: e.clientY - r.top };
      bar.setPointerCapture(e.pointerId);
    });
    bar.addEventListener('pointermove', (e) => { if (at) put(el, e.clientX - at.x, e.clientY - at.y); });
    ['pointerup', 'pointercancel'].forEach((t) => bar.addEventListener(t, () => { at = null; }));
  }

  function open(kind, key) {
    const first = !wins[kind];
    if (first) wins[kind] = create(kind);
    const el = wins[kind];
    el.hidden = false;
    if (kind === 'calc') paintCalc();
    else if (memoKey !== (key || '')) {
      memoKey = key || '';
      el.querySelector('textarea').value = read(MEMO_KEY, {})[memoKey] || '';
    }
    if (first) { // はじめて開いたとき: 電卓は右下。メモは、広い画面なら左下、スマホなら文字盤に隠れない上のほう
      const w = document.documentElement.clientWidth, wide = w > 700;
      put(el, kind === 'memo' && wide ? 8 : w - el.offsetWidth - 8, kind === 'memo' && !wide ? 96 : window.innerHeight - el.offsetHeight - 84);
    } else put(el, el.offsetLeft, el.offsetTop);
    (kind === 'calc' ? el : el.querySelector('textarea')).focus({ preventScroll: true });
    paintButtons();
  }
  function close(kind, back) {
    if (!isOpen(kind)) return;
    wins[kind].hidden = true;
    paintButtons();
    const b = back && document.querySelector(`main .view:not([hidden]) [data-tool="${kind}"]`);
    if (b) b.focus({ preventScroll: true });
  }
  // 試験や演習の画面を離れたら、しまう
  function leave() {
    Object.keys(wins).forEach((k) => close(k));
    calc = zero();
  }
  // 試験をはじめから解き直すときは、前のメモを消す
  function clearMemo(key) {
    const all = read(MEMO_KEY, {});
    delete all[key];
    write(MEMO_KEY, all);
    if (memoKey === key && wins.memo) wins.memo.querySelector('textarea').value = '';
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-tool]');
      if (!b) return;
      if (isOpen(b.dataset.tool)) close(b.dataset.tool); else open(b.dataset.tool, b.dataset.memo);
    });
    window.addEventListener('resize', () => Object.values(wins).forEach((el) => { if (!el.hidden) put(el, el.offsetLeft, el.offsetTop); }));
  }

  return { buttons, leave, clearMemo, press, zero, show };
})();
