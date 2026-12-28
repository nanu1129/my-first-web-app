// マナビットのE2Eテスト(CommonJS)。リポジトリを内蔵サーバで配信し、Chromiumで主な学習の流れを確かめる。
// 実行: NODE_PATH=$(npm root -g) node ap-study/tests/e2e.cjs [出力先ディレクトリ]
// Chromium の場所は環境変数 CHROMIUM_PATH で指定できる(既定: /opt/pw-browsers/chromium)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const REPO = path.resolve(__dirname, '..', '..');
const OUT = path.resolve(process.argv[2] || path.join(require('os').tmpdir(), 'manabit-e2e'));
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const f = path.join(REPO, p);
      if (!f.startsWith(REPO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, () => resolve(srv));
  });
}

let failures = 0;
const ok = (cond, msg, detail) => {
  if (cond) console.log('✓', msg);
  else { failures += 1; console.log('✗', msg, detail === undefined ? '' : JSON.stringify(detail)); }
};

const DAY = 86400000;
const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// 10ユニットを終え、復習が6問たまっている利用者
function seeded(now) {
  const units = {};
  ['basics-1', 'basics-2', 'basics-3', 'basics-4', 'basics-5', 'computer-1', 'computer-2', 'computer-3', 'computer-4', 'computer-5']
    .forEach((u, i) => { units[u] = { cleared: true, best: 5, total: 6, at: now - (12 - i) * DAY, clearedAt: now - (12 - i) * DAY }; });
  const srs = {};
  ['chk-basics-1-0', 'chk-basics-2-1', 'chk-basics-3-2', 'chk-basics-4-0', 'chk-basics-5-1', 'chk-computer-1-2']
    .forEach((q) => { srs[q] = { reps: 1, interval: 1, due: now - 3600000 }; });
  const days = {};
  for (let i = 1; i < 6; i++) days[ymd(now - i * DAY)] = 15;
  return {
    v: 2, deviceId: 'dtest', units, partExams: {}, cases: {}, cards: {}, cardSrs: {}, srs, lastWrong: {}, lastRight: {}, history: [],
    counters: { dtest: { answers: { basics: { c: 40, t: 50 }, computer: { c: 20, t: 40 } }, reasons: {}, days, acts: {} } },
    prefs: { planStart: ymd(now - 18 * DAY), goal: 20, courseOrder: 'udemy' }, prefsAt: now,
  };
}

// 通常のテストは本物のFirebaseにつながず、同期を未設定の状態で動かす(同期のテストは fakeCloud を使う)
const NO_SYNC = 'window.AP_FIREBASE_CONFIG = { apiKey: "", authDomain: "", projectId: "", appId: "" };';
async function newPage(browser, vp, state, errors, tag) {
  const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
  await ctx.route('**/js/firebase-config.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: NO_SYNC }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${tag}: ${e} @ ${(e.stack || '').split('\n').slice(1, 3).join(' | ')}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_CERT|net::|Failed to load resource/.test(m.text())) errors.push(`${tag}: ${m.text()}`); });
  if (state) await page.addInitScript((s) => { if (!localStorage.getItem('ap-study-v1')) localStorage.setItem('ap-study-v1', JSON.stringify(s)); }, state);
  return { ctx, page };
}

// 表示中の問題に答える(correct=false なら不正解の選択肢を選ぶ)
async function answer(page, correct) {
  const q = await page.evaluate(() => { const c = Quiz.current(); return c && { a: c.answer }; });
  const i = correct ? q.a : (q.a + 1) % 4;
  await page.click(`#view-quiz .choice[data-i="${i}"]`);
}
// 画面の動き(なめらかなスクロール)が止まるまで待つ
const settled = (page) => page.evaluate(() => new Promise((done) => {
  let y = window.scrollY, same = 0;
  const step = () => { same = window.scrollY === y ? same + 1 : 0; y = window.scrollY; if (same >= 8) done(y); else requestAnimationFrame(step); };
  requestAnimationFrame(step);
}));
async function finishQuiz(page, pattern) {
  for (let n = 0; ; n++) {
    if (!(await page.locator('#view-quiz .choice').count())) break;
    await answer(page, pattern(n));
    const next = page.locator('#quiz-next-btn');
    if (await next.count()) await next.click();
  }
}
// ---- 端末間同期のテスト用: gstatic の Firebase SDK を差し替える偽物と、テスト内の「クラウド」 ----
const FAKE_SDK = `(() => {
  const listeners = [];
  let user = null;
  try { user = JSON.parse(sessionStorage.getItem('__fakeUser') || 'null'); } catch (e) { user = null; }
  const authObj = {
    setPersistence: () => Promise.resolve(),
    onAuthStateChanged(cb) { listeners.push(cb); setTimeout(() => cb(user), 0); return () => {}; },
    async signInWithPopup() {
      user = { uid: 'u1', email: 'tester@example.com' };
      sessionStorage.setItem('__fakeUser', JSON.stringify(user));
      listeners.forEach((cb) => cb(user));
      return { user };
    },
    async signOut() { user = null; sessionStorage.removeItem('__fakeUser'); listeners.forEach((cb) => cb(null)); },
    getRedirectResult: () => Promise.resolve(null),
  };
  const auth = () => authObj;
  auth.GoogleAuthProvider = function GoogleAuthProvider() {};
  auth.Auth = { Persistence: { LOCAL: 'local' } };
  // 本物の SDK と同じく、Firestore に書けない値(undefined・関数・空のキー・__x__ のキー・入れ子の配列)は
  // 書き込む前にはじく(invalid-argument)。JSON に直すと undefined が消えて見逃すため、直す前に調べる
  const invalid = (msg, at) => Object.assign(new Error('Function Transaction.set() called with invalid data. ' + msg + ' (found in field ' + at + ')'), { code: 'invalid-argument' });
  function validate(v, at, inArray) {
    if (v === undefined) throw invalid('Unsupported field value: undefined', at);
    if (typeof v === 'function') throw invalid('Unsupported field value: a function', at);
    if (Array.isArray(v)) {
      if (inArray) throw invalid('Nested arrays are not supported', at);
      v.forEach((x, i) => validate(x, at + '[' + i + ']', true));
      return;
    }
    if (v && typeof v === 'object') {
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) throw invalid('Unsupported field value: a custom object', at);
      Object.keys(v).forEach((k) => {
        if (k === '') throw invalid('Document fields must not be empty', at);
        if (/^__.*__$/.test(k)) throw invalid('Document fields cannot begin and end with "__"', at + '.' + k);
        validate(v[k], at + '.' + k, false);
      });
    }
  }
  const subs = {};
  const snapOf = (d) => ({ exists: !!d, data: () => (d ? JSON.parse(JSON.stringify(d)) : undefined) });
  window.__fbDeliver = (path, d) => (subs[path] || []).forEach((x) => x.next(snapOf(d)));
  // 受信の失敗(本物の SDK と同じく、失敗した受信は止まり、つなぎ直すまで届かない)
  window.__fbDeliverError = (path, code) => {
    const list = subs[path] || [];
    subs[path] = [];
    list.forEach((x) => { if (x.error) x.error(Object.assign(new Error(code), { code })); });
  };
  const ref = (path) => ({
    _path: path,
    get: async () => snapOf((await window.__fbRead(path)).data),
    set: async (d) => { validate(d, 'document', false); await window.__fbCommit(null, null, [[path, JSON.parse(JSON.stringify(d))]]); },
    onSnapshot(next, error) {
      const x = { next, error };
      (subs[path] = subs[path] || []).push(x);
      window.__fbSub(path).then(() => window.__fbRead(path)).then((r) => { if ((subs[path] || []).includes(x)) next(snapOf(r.data)); });
      return () => { subs[path] = (subs[path] || []).filter((y) => y !== x); };
    },
  });
  // 一部だけの書き込み(update)。本物と同じく、道すじは FieldPath で受け取り、書き込み先の文書がなければ失敗する
  class FieldPath { constructor(...s) { if (!s.length || s.some((k) => typeof k !== 'string' || !k)) throw invalid('Invalid field path', String(s)); this.s = s; } }
  const DELETE = { __delete: true };
  const patchOf = (args) => {
    if (args.length % 2 || !args.length) throw invalid('update() requires field/value pairs', 'arguments');
    const list = [];
    for (let i = 0; i < args.length; i += 2) {
      if (!(args[i] instanceof FieldPath)) throw invalid('Field path must be a FieldPath', String(args[i]));
      if (args[i + 1] !== DELETE) validate(args[i + 1], args[i].s.join('.'), false);
      list.push([args[i].s, args[i + 1] === DELETE ? null : JSON.parse(JSON.stringify([args[i + 1]]))]);
    }
    const at = list.map(([s]) => JSON.stringify(s).slice(0, -1) + ',').sort();
    at.forEach((x, i) => { if (i && x.startsWith(at[i - 1])) throw invalid('Field paths overlap', x); });
    return list;
  };
  const store = {
    collection: (c) => ({ doc: (id) => ref(c + '/' + id) }),
    async runTransaction(fn) {
      for (let i = 0; i < 5; i++) {
        let readPath = null, readVer = null;
        const writes = [];
        const tx = {
          get: async (r) => { const x = await window.__fbRead(r._path); readPath = r._path; readVer = x.ver; return snapOf(x.data); },
          set: (r, d) => { validate(d, 'document', false); writes.push([r._path, JSON.parse(JSON.stringify(d))]); },
          update: (r, ...args) => { writes.push([r._path, null, patchOf(args)]); },
        };
        const res = await fn(tx);
        const r = await window.__fbCommit(readPath, readVer, writes);
        if (r && r.error) throw Object.assign(new Error(r.error), { code: r.error }); // 失敗させるテスト用
        if (r) return res;
      }
      throw Object.assign(new Error('aborted'), { code: 'aborted' });
    },
  };
  window.firebase = { initializeApp: (c) => ({ c }), auth, firestore: Object.assign(() => store, { FieldPath, FieldValue: { delete: () => DELETE } }) };
})();`;

// Firestoreの制約(入れ子の配列・undefined・1MB)を確かめながら、文書を保存して購読中の端末へ配る
function fakeCloud() {
  const docs = new Map();
  const subs = new Map();
  const problems = [];
  const fails = []; // 次の書き込みを、このエラーで失敗させる(テスト用)
  let writes = 0, sent = 0, whole = 0; // 書き込みの回数・送った大きさ(文字数)・全体を送った回数
  // 一部だけの書き込みを、文書に当てはめる(値が null の項目は消す。それ以外は [値])
  const applyPatch = (data, list) => {
    list.forEach(([path2, v]) => {
      const o = path2.slice(0, -1).reduce((m, k) => (m[k] && typeof m[k] === 'object' && !Array.isArray(m[k]) ? m[k] : (m[k] = {})), data);
      if (v) o[path2[path2.length - 1]] = v[0]; else delete o[path2[path2.length - 1]];
    });
    return data;
  };
  const check = (v, where) => {
    if (v === undefined) problems.push(`undefined: ${where}`);
    else if (Array.isArray(v)) v.forEach((x, i) => { if (Array.isArray(x)) problems.push(`入れ子の配列: ${where}[${i}]`); check(x, `${where}[${i}]`); });
    else if (v && typeof v === 'object') Object.keys(v).forEach((k) => check(v[k], `${where}.${k}`));
  };
  const write = (path, data) => {
    check(data, path);
    if (JSON.stringify(data).length > 1000000) problems.push(`1MB超: ${path}`);
    const ver = (docs.get(path) || { ver: 0 }).ver + 1;
    docs.set(path, { data, ver });
    setTimeout(() => (subs.get(path) || new Set()).forEach((pg) => {
      pg.evaluate(([p, d]) => window.__fbDeliver && window.__fbDeliver(p, d), [path, data]).catch(() => {});
    }), 30);
  };
  return {
    problems, docs, writes: () => writes, sent: () => sent, whole: () => whole,
    failNext(code, n = 1) { for (let i = 0; i < n; i++) fails.push(code); },
    // ほかの端末(古い画面・新しい版)が書き込んだことにする
    put(path, data) { write(path, JSON.parse(JSON.stringify(data))); },
    // 受信を止める(本物では、通信やログインの問題で起きる)
    async breakListeners(code) {
      for (const [path, pages] of subs) {
        for (const pg of [...pages]) await pg.evaluate(([p, c]) => window.__fbDeliverError && window.__fbDeliverError(p, c), [path, code]).catch(() => {});
        pages.clear();
      }
    },
    async attach(ctx) {
      await ctx.route('https://www.gstatic.com/firebasejs/**', (r) => r.fulfill({ contentType: 'text/javascript',
        body: r.request().url().endsWith('firebase-app-compat.js') ? FAKE_SDK : '' }));
      await ctx.route('**/js/firebase-config.js*', (r) => r.fulfill({ contentType: 'text/javascript',
        body: "window.AP_FIREBASE_CONFIG = { apiKey: 'k', authDomain: 'test.firebaseapp.com', projectId: 'test', appId: 'a' };" }));
      await ctx.exposeBinding('__fbRead', (src, path) => (docs.get(path) || { data: null, ver: 0 }));
      await ctx.exposeBinding('__fbSub', (src, path) => { if (!subs.has(path)) subs.set(path, new Set()); subs.get(path).add(src.page); });
      await ctx.exposeBinding('__fbCommit', (src, readPath, readVer, list) => {
        if (fails.length) return { error: fails.shift() };
        if (readPath && (docs.get(readPath) || { ver: 0 }).ver !== readVer) return false; // 読んだあとに別の端末が書いた → やり直し
        if (list.some(([path, , patch]) => patch && !docs.has(path))) return { error: 'not-found' };
        list.forEach(([path, data, patch]) => {
          writes += 1; sent += JSON.stringify(patch || data).length; if (!patch) whole += 1;
          write(path, patch ? applyPatch(JSON.parse(JSON.stringify(docs.get(path).data)), patch) : data);
        });
        return true;
      });
    },
  };
}

// 表示の設定で、画面の明るさを選ぶ('' は自動)
const setTheme = async (page, v) => { await page.click('#theme-toggle'); await page.click(`[data-kind="theme"][data-v="${v}"]`); await page.click('#theme-toggle'); };
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

(async () => {
  const srv = await serve();
  const BASE = `http://localhost:${srv.address().port}/ap-study/`;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' });
  const errors = [];
  const VPS = [['pc', { width: 1100, height: 900 }], ['sp', { width: 390, height: 844 }]];

  // 環境変数 E2E_ONLY=A,C のように指定すると、その区分だけを実行する(開発中の確認用)
  const only = (process.env.E2E_ONLY || '').split(',').map((x) => x.trim()).filter(Boolean);
  const section = async (key, fn) => { if (!only.length || only.includes(key)) await fn(); };
  // 日時を固定して開く(試験日程・計画のテスト用)
  const at = async (iso, prefs) => {
    const { ctx, page } = await newPage(browser, { width: 1000, height: 900 }, null, errors, iso);
    await page.clock.setFixedTime(new Date(iso));
    // 計画のテストは、Udemy講座と一緒に学ぶ設定で書かれている(マナビットだけの計画は別に確かめる)
    const pr = Object.assign({ courseOrder: 'udemy' }, prefs || {});
    await page.addInitScript((p) => { if (!localStorage.getItem('ap-study-v1')) localStorage.setItem('ap-study-v1', JSON.stringify({ v: 2, deviceId: 'dc', counters: {}, prefs: p, prefsAt: 1 })); }, pr);
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    return { ctx, page };
  };

  // ---- A. はじめての利用者: 使い方 → 今日のメニュー → 教材 → 一問一答 → 次のユニットへ ----
  await section('A', async () => {
  for (const [tag, vp] of VPS) {
    const { ctx, page } = await newPage(browser, vp, null, errors, tag);
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    ok(await page.locator('.intro-card').count() === 1, `${tag}: はじめての人には使い方を表示`);
    const tasks = await page.locator('.task-row .tr-label').allInnerTexts();
    ok(/^教材を \d+ユニット 進める/.test(tasks[0]) && tasks.some((t) => t.startsWith('用語カード 10枚')), `${tag}: 最初のメニューは「教材を進める」と「用語カード10枚」(マナビットだけで学ぶ)`, tasks);
    ok(await page.locator('details.part-card[open]').count() === 1 && await page.locator('.unit-row.is-next').count() === 1,
      `${tag}: 学習中のパートだけ開き、「次はここ」は1か所だけ`);
    if (tag === 'pc') await page.screenshot({ path: path.join(OUT, `${tag}-home-new.png`), fullPage: true });
    await page.click('#today-start');
    await page.waitForSelector('#view-lesson .lesson-toc');
    const tocN = await page.locator('.lesson-toc [data-sec]').count();
    const secN = await page.locator('#view-lesson .lesson-section').count();
    ok(tocN === secN && tocN > 0, `${tag}: 教材の目次が全${secN}節を指している`);
    ok(await page.evaluate(() => getComputedStyle(document.querySelector('#view-lesson .lesson-side')).display) === 'none', `${tag}: 横幅が1200px未満では横の目次を出さず、本文の中の目次を使う`);
    await page.locator('.lesson-toc [data-sec]').last().click();
    // なめらかなスクロールが終わるまで待つ(かかる時間はブラウザの版や距離で変わる)
    await page.waitForFunction(() => document.querySelector('#view-lesson .lesson-section:last-of-type').getBoundingClientRect().top < 300, null, { timeout: 4000 }).catch(() => {});
    const lastTop = await page.evaluate(() => document.querySelector('#view-lesson .lesson-section:last-of-type').getBoundingClientRect().top);
    ok(lastTop < 300, `${tag}: 目次を押すとその節へ移動する`, lastTop);
    ok(await page.locator('.lesson-summary').count() === 1 && !(await page.locator('.lesson-summary').getAttribute('open')), `${tag}: 要点まとめは閉じた状態で置かれている`);
    ok(await overflow(page) <= 0, `${tag}: 教材ページで横はみ出しなし`);
    // 本文の「・」で始まる行は箇条書きとして表示する(記号のまま段落に残さない)
    const list = await page.evaluate(() => {
      const v = document.querySelector('#view-lesson');
      const lis = [...v.querySelectorAll('.lesson-list li')];
      return { ul: v.querySelectorAll('ul.lesson-list').length, li: lis.length, bold: v.querySelectorAll('.lesson-list li > b').length,
        raw: [...v.querySelectorAll('.lesson-section > p')].filter((p) => /^[・\u2460-\u2473]/.test(p.textContent)).length,
        wide: lis.filter((li) => li.scrollWidth > li.clientWidth + 1).length };
    });
    ok(list.ul > 0 && list.li > 0 && list.bold > 0 && list.raw === 0 && list.wide === 0, `${tag}: 教材の箇条書きはリストで表示し、見出し語は太字、行からはみ出さない`, list);
    await page.click('#lesson-to-check');
    await finishQuiz(page, () => true);
    const nextBtn = page.locator('#view-quiz [data-action="0"]');
    ok((await nextBtn.innerText()).startsWith('次のユニットへ'), `${tag}: 合格すると「次のユニットへ」が主ボタンになる`);
    await nextBtn.click();
    await page.waitForSelector('#view-lesson .lesson-title');
    ok((await page.locator('#view-lesson .lesson-title').innerText()) === '論理演算・シフト演算と誤り検出', `${tag}: 試験範囲の順で次のユニットの教材が開く`);
    await page.evaluate(() => App.goHome());
    const unitRow = await page.locator('.task-row[data-act="unit"] .tr-sub').innerText();
    ok(/今日 1/.test(unitRow) || await page.locator('.task-row[data-act="unit"].is-done').count() === 1, `${tag}: 今日進めたユニット数がメニューに反映`, unitRow);
    ok(await page.locator('.intro-card').count() === 0, `${tag}: 学習を始めたら使い方は表示しない`);
    // 「①〜」で始まる行は番号付きの手順として表示する(プロジェクトの5つのプロセス群)
    await page.evaluate(() => Course.openLesson('management-1'));
    await page.waitForSelector('#view-lesson ol.lesson-steps');
    const steps = await page.evaluate(() => {
      const ol = document.querySelector('#view-lesson ol.lesson-steps');
      const li = ol.querySelector('li');
      return { n: ol.children.length, no: li.querySelector('.step-no').textContent, label: (li.querySelector('b') || {}).textContent, display: getComputedStyle(li).display };
    });
    ok(steps.n === 5 && steps.no === '①' && steps.label === '立上げ' && steps.display === 'grid', `${tag}: 手順(①〜⑤)は番号付きのリストで表示する`, steps);
    ok(await overflow(page) <= 0, `${tag}: 手順のある教材でも横はみ出しなし`);
    // 網羅チェッカー(テスト技法): 最初は「条件網羅の落とし穴」(②+③)。例ボタンで満たす基準が切り替わる
    await page.evaluate(() => Course.openLesson('dev-3'));
    await page.waitForSelector('#view-lesson [data-widget="coverage"] .cov-case');
    const cov = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="coverage"]');
      const lamps = () => [...el.querySelectorAll('.cov-meter')].map((m) => (m.classList.contains('is-ok') ? 1 : 0)).join('');
      const first = { lamps: lamps(), warn: el.querySelector('.cov-msg').classList.contains('is-warn') };
      const seen = [];
      el.querySelectorAll('[data-p]').forEach((b) => { b.click(); seen.push(lamps()); });
      return { first, seen, h: [...document.querySelectorAll('#view-lesson .lesson-section h3')].map((h) => h.textContent), ladder: !!document.querySelector('#view-lesson .art-svg.is-narrow') };
    });
    ok(cov.first.lamps === '00100' && cov.first.warn, `${tag}: 網羅チェッカーは「条件網羅だけ満たす」落とし穴の状態から始まる`, cov.first);
    ok(cov.seen.join(',') === '10000,11000,00100,11110,11111', `${tag}: 網羅チェッカーの例ボタンで、満たす基準が正しく切り替わる`, cov.seen);
    ok(cov.h.includes('網羅基準の強さと落とし穴') && cov.ladder, `${tag}: 「網羅基準の強さと落とし穴」の節と、強さの図がある`, cov.h);
    ok(await overflow(page) <= 0, `${tag}: 網羅チェッカーのある教材でも横はみ出しなし`);
    // ややこしい分野のハンズオン: スタブとドライバ(同じテスト技法のユニット)
    const sd = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="stubdriver"]');
      const kinds = () => [...el.querySelectorAll('.sd-node')].map((g) => g.getAttribute('class').replace('sd-node is-', '')).join(',');
      const top = kinds();
      el.querySelector('[data-m="bottom"]').click();
      return { top, bottom: kinds(), label: el.querySelector('[data-node="B"] text').textContent };
    });
    ok(sd.top === 'real,stub,stub,none,none' && sd.bottom === 'none,driver,none,real,real' && sd.label === 'Bのドライバ', `${tag}: スタブとドライバのハンズオンで、トップダウンはスタブ・ボトムアップはドライバが入る`, sd);
    // 障害回復: まちがえると理由が出て、5つとも正しく分けると全部そろう
    await page.evaluate(() => Course.openLesson('database-3'));
    await page.waitForSelector('#view-lesson [data-widget="recovery"] .hx-row');
    const rc = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="recovery"]');
      const pick = (t, a) => el.querySelector(`[data-t="${t}"] [data-a="${a}"]`).click();
      pick('T2', 'none');
      const wrong = { ng: el.querySelector('[data-t="T2"]').classList.contains('is-ng'), msg: el.querySelector('.hx-msg').textContent };
      [['T1', 'none'], ['T2', 'redo'], ['T3', 'redo'], ['T4', 'undo'], ['T5', 'undo']].forEach(([t, a]) => pick(t, a));
      return { wrong, ok: el.querySelector('.hx-msg').classList.contains('is-ok'), bars: [...el.querySelectorAll('.rc-g')].map((g) => g.getAttribute('class').replace('rc-g ', '')).join(',') };
    });
    ok(rc.wrong.ng && rc.wrong.msg === '5つ中 0つ 正解', `${tag}: 障害回復のハンズオンで、まちがえるとそう表示される`, rc.wrong);
    ok(rc.ok && rc.bars === 'is-none,is-redo,is-redo,is-undo,is-undo', `${tag}: 障害回復のハンズオンで、5つとも正しく分けると全部そろう`, rc);
    ok(await overflow(page) <= 0, `${tag}: 障害回復のハンズオンでも横はみ出しなし`);
    // バックアップ比べ・稼働率の計算(同じユニット)
    await page.evaluate(() => Course.openLesson('computer-2'));
    await page.waitForSelector('#view-lesson [data-widget="availability"] .av-calc b');
    const bk = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="backup"]');
      const need = () => [...el.querySelectorAll('.bk-day')].map((d) => (d.classList.contains('is-need') ? 'N' : d.classList.contains('is-after') ? '-' : '.')).join('');
      const out = { diff: need() };
      el.querySelector('[data-m="inc"]').click();
      el.querySelector('[data-f="6"]').click();
      return { ...out, inc6: need(), msg: el.querySelector('.hx-msg').textContent };
    });
    ok(bk.diff === 'N...N--' && bk.inc6 === 'NNNNNNN' && bk.msg.includes('月〜土曜日の増分6つ'), `${tag}: バックアップ比べで、差分と増分の復元に使うものが切り替わる`, bk);
    const av = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="availability"]');
      const total = () => el.querySelector('.av-calc b').textContent;
      const out = { series: total() };
      el.querySelector('[data-c="parallel"]').click();
      out.parallel = total();
      el.querySelector('[data-c="mix"]').click();
      return { ...out, mix: total(), cShown: !el.querySelector('[data-sl="C"]').hidden };
    });
    ok(av.series === '0.81' && av.parallel === '0.99' && av.mix === '0.891' && av.cShown, `${tag}: 稼働率の計算で、直列・並列・組合せの値が正しい`, av);
    ok(await overflow(page) <= 0, `${tag}: バックアップ比べ・稼働率の計算でも横はみ出しなし`);
    // 鍵えらび: 暗号化は受け取る人の鍵ペア、署名は送る人の鍵ペア
    await page.evaluate(() => Course.openLesson('security-1'));
    await page.waitForSelector('#view-lesson [data-widget="keys"] .ky-key');
    const ky = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="keys"]');
      const key = (s, k) => el.querySelector(`[data-s="${s}"] [data-k="${k}"]`).click();
      key(0, 'A-pub');
      const wrong = el.querySelector('[data-s="0"]').classList.contains('is-ng');
      key(0, 'B-pub');
      key(1, 'B-sec');
      const enc = el.querySelector('.hx-msg').classList.contains('is-ok');
      el.querySelector('[data-p="sig"]').click();
      key(0, 'A-sec');
      key(1, 'A-pub');
      return { wrong, enc, msg: el.querySelector('.hx-msg').textContent };
    });
    ok(ky.wrong && ky.enc && ky.msg.startsWith('両方そろいました'), `${tag}: 鍵えらびで、暗号化と署名の正しい鍵を選ぶと両方そろう`, ky);
    ok(await overflow(page) <= 0, `${tag}: 鍵えらびのある教材でも横はみ出しなし`);
    // ---- ややこしい分野(第2弾)のハンズオン ----
    const ovs = [];
    // ページの置換え: 例題を進めると、4 のときに FIFO は 1、LRU は 2 を追い出し、最後に FIFO 6回・LRU 5回と出る
    await page.evaluate(() => Course.openLesson('computer-3'));
    await page.waitForSelector('#view-lesson [data-widget="page-replace"] .pr-table td');
    const pr = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="page-replace"]');
      const go = (g, n) => { for (let i = 0; i < n; i++) el.querySelector(`[data-go="${g}"]`).click(); };
      const col = (t) => [...el.querySelectorAll('.pr-table tbody tr:not(.pr-res)')].map((tr) => tr.children[t + 1].textContent).join('');
      go('next', 5);
      const fifo5 = col(4);
      el.querySelector('[data-a="lru"]').click();
      const lru5 = col(4);
      go('next', 2);
      return { fifo5, lru5, end: el.querySelector('.hx-msg').textContent.includes('FIFO で6回、LRU で5回'), nextOff: el.querySelector('[data-go="next"]').disabled };
    });
    ok(pr.fifo5 === '423' && pr.lru5 === '143' && pr.end && pr.nextOff, `${tag}: ページの置換えで、FIFOは1・LRUは2を追い出し、最後に FIFO 6回・LRU 5回と出る`, pr);
    ovs.push(await overflow(page));
    // 日程の計算: 手順③で余裕とクリティカルパス。C を3日延ばすと、余裕(1日)を超えた2日分だけ全体が延びる
    await page.evaluate(() => Course.openLesson('management-1'));
    await page.waitForSelector('#view-lesson [data-widget="schedule"] .sc-table td');
    const sc = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="schedule"]');
      const total = () => el.querySelector('.sc-total b').textContent;
      const slack = () => [...el.querySelectorAll('.sc-table tbody tr')].map((tr) => tr.lastElementChild.textContent).join('');
      const cp = () => [...el.querySelectorAll('.sc-table tr.is-cp th')].map((th) => th.textContent).join('');
      const first = { total: total(), slack: slack() };
      el.querySelector('[data-s="2"]').click();
      const s2 = { slack: slack(), cp: cp() };
      for (let i = 0; i < 3; i++) el.querySelector('[data-k="C"][data-v="1"]').click();
      return { first, s2, c8: total(), cp8: cp() };
    });
    ok(sc.first.total === '12日' && sc.first.slack === '?????' && sc.s2.slack === '00100' && sc.s2.cp === 'ABDE' && sc.c8 === '14日' && sc.cp8 === 'ACE',
      `${tag}: 日程の計算で、余裕・クリティカルパスと、Cを3日延ばしたときの全体(14日)が正しい`, sc);
    ovs.push(await overflow(page));
    // 契約の形: 指示を出すのは、請負は請負人・派遣は派遣先。4問とも正しく選ぶと全部そろう
    await page.evaluate(() => Course.openLesson('strategy-3'));
    await page.waitForSelector('#view-lesson [data-widget="contract"] .ct-svg text');
    const ct = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="contract"]');
      const who = () => el.querySelector('.ct-facts dd').textContent;
      const pick = (q, c) => el.querySelector(`[data-q="${q}"] [data-c="${c}"]`).click();
      const out = { ukeoi: who() };
      el.querySelector('[data-t="haken"]').click();
      out.haken = who();
      pick(0, 'jun');
      out.wrong = el.querySelector('[data-q="0"]').classList.contains('is-ng');
      [[0, 'ukeoi'], [1, 'jun'], [2, 'haken'], [3, 'haken']].forEach(([q, c]) => pick(q, c));
      out.ok = el.querySelector('.hx-msg').classList.contains('is-ok');
      out.sec = [...document.querySelectorAll('#view-lesson .lesson-section h3')].some((h) => h.textContent.startsWith('請負・準委任・派遣'));
      return out;
    });
    ok(ct.ukeoi.startsWith('請負人') && ct.haken.startsWith('派遣先') && ct.wrong && ct.ok && ct.sec, `${tag}: 契約の形で、指示を出すのは請負=請負人・派遣=派遣先。4問とも正しく選ぶと全部そろう`, ct);
    ovs.push(await overflow(page));
    // 意思決定の基準: 例題はマクシミン=B・マクシマックス=C・ミニマックスリグレット=A。新しい表でも答えが決まる
    await page.evaluate(() => Course.openLesson('strategy-4'));
    await page.waitForSelector('#view-lesson [data-widget="decision"] .dc-table td');
    const dc = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="decision"]');
      const picked = () => [...el.querySelectorAll('.dc-table tbody tr:not(.dc-max)')].findIndex((tr) => tr.classList.contains('is-pick'));
      const out = {};
      ['maximin', 'maximax', 'regret'].forEach((r) => {
        el.querySelector(`[data-r="${r}"]`).click();
        el.querySelector('[data-reveal]').click();
        out[r] = 'ABC'[picked()];
      });
      el.querySelector('[data-new]').click();
      out.fresh = picked() === -1 && !el.querySelector('[data-ex]').hidden;
      el.querySelector('[data-reveal]').click();
      out.freshPick = picked() >= 0;
      return out;
    });
    ok(dc.maximin === 'B' && dc.maximax === 'C' && dc.regret === 'A' && dc.fresh && dc.freshPick, `${tag}: 意思決定の基準で、例題の答え(B・C・A)が出て、新しい表でも練習できる`, dc);
    ovs.push(await overflow(page));
    // RAID: RAID5(4台)は3TBで、1台の故障なら無事・2台でデータを失う。RAID6 は2TBで、2台まで無事
    await page.evaluate(() => Course.openLesson('computer-2'));
    await page.waitForSelector('#view-lesson [data-widget="raid"] .rd-disk');
    const rd = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="raid"]');
      const msg = () => el.querySelector('.hx-msg').classList;
      const state = () => (msg().contains('is-ng') ? 'lost' : msg().contains('is-ok') ? 'safe' : '-');
      const disk = (i) => el.querySelector(`[data-i="${i}"]`).click();
      const out = { cap5: el.querySelector('.rd-cap b').textContent };
      disk(0); out.r5one = state();
      disk(1); out.r5two = state();
      el.querySelector('[data-l="6"]').click();
      out.cap6 = el.querySelector('.rd-cap b').textContent;
      disk(0); disk(1); out.r6two = state();
      disk(2); out.r6three = state();
      return out;
    });
    ok(rd.cap5 === '3TB' && rd.r5one === 'safe' && rd.r5two === 'lost' && rd.cap6 === '2TB' && rd.r6two === 'safe' && rd.r6three === 'lost',
      `${tag}: RAIDで、使える容量(RAID5は3TB・RAID6は2TB)と、何台の故障まで耐えられるかが正しい`, rd);
    ovs.push(await overflow(page));
    ok(ovs.every((v) => v <= 0), `${tag}: ややこしい分野(第2弾)のハンズオンのある教材でも横はみ出しなし`, ovs);

    // ---- ややこしい分野(第3弾: 探索と整列)のハンズオン。4つとも「データ構造とアルゴリズム」にある ----
    await page.evaluate(() => Course.openLesson('basics-3'));
    await page.waitForSelector('#view-lesson [data-widget="sort"] .so-bar');
    // 探索: 63 は線形探索13回・2分探索4回で見つかる。表にない 40 は、2分探索なら4回で low が high を超えて「ない」と分かる
    const sr = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="search"]');
      const head = (k) => el.querySelector(`[data-lane="${k}"] .sr-head`).textContent.replace(/\s+/g, '');
      el.querySelector('[data-go="next"]').click();
      const mid1 = el.querySelector('[data-lane="bin"] .sr-note').textContent.includes('mid = (1+15)÷2 = 8');
      el.querySelector('[data-go="end"]').click();
      const found = { lin: head('lin'), bin: head('bin') };
      el.querySelector('[data-t="40"]').click();
      el.querySelector('[data-go="end"]').click();
      return { mid1, found, none: { lin: head('lin'), bin: head('bin'), msg: el.querySelector('.hx-msg').textContent.includes('low が high を超え') } };
    });
    ok(sr.mid1 && sr.found.lin.endsWith('比較13回見つけた') && sr.found.bin.endsWith('比較4回見つけた')
      && sr.none.lin.endsWith('比較15回表にない') && sr.none.bin.endsWith('比較4回表にない') && sr.none.msg,
      `${tag}: 探索で、63 は線形探索13回・2分探索4回で見つかり、表にない40は2分探索なら4回で「ない」と分かる`, sr);
    // ハッシュ表: 22 は衝突を2回よけて3番へ。13 はオープンアドレス法だと比較5回、チェイン法だと比較2回で「ない」と分かる
    const hs = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="hash"]');
      const go = (n) => { for (let i = 0; i < n; i++) el.querySelector('[data-go="next"]').click(); };
      const slots = () => [...el.querySelectorAll('.hs-col')].map((c) => [...c.querySelectorAll('.hs-slot')].map((x) => x.textContent || '_').join('>')).join(',');
      go(4);
      const s4 = slots();
      go(4);
      const open = el.querySelector('.hx-msg').textContent;
      el.querySelector('[data-w="chain"]').click();
      return { s4, open: open.includes('13 は表にない(比較5回)'), chain: slots(), chainMsg: el.querySelector('.hx-msg').textContent.includes('13 は表にない(比較2回)') };
    });
    ok(hs.s4 === '_,15,8,22,_,12,_' && hs.open && hs.chain === '_,15>8>22,_,_,_,12,6>20' && hs.chainMsg,
      `${tag}: ハッシュ表で、衝突したキーの入る位置と、オープンアドレス法・チェイン法で探す回数が正しい`, hs);
    // 深さ優先探索はスタック、幅優先探索はキュー。3つ訪問した時点の中身と、最後の訪問順が違う
    const gw = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="graph-walk"]');
      const box = () => [...el.querySelectorAll('.gw-chips li b')].map((b) => b.textContent).join('');
      const order = () => el.querySelector('.gw-order').textContent.replace(/\s/g, '');
      for (let i = 0; i < 3; i++) el.querySelector('[data-go="next"]').click();
      const dfs3 = box();
      el.querySelector('[data-w="bfs"]').click();
      const bfs3 = box();
      for (let i = 0; i < 4; i++) el.querySelector('[data-go="next"]').click();
      const bfs = order();
      el.querySelector('[data-w="dfs"]').click();
      return { dfs3, bfs3, bfs, dfs: order() };
    });
    ok(gw.dfs3 === 'CE' && gw.bfs3 === 'DEFG' && gw.dfs === '訪問した順:A→B→D→E→C→F→G' && gw.bfs === '訪問した順:A→B→C→D→E→F→G',
      `${tag}: 深さ優先探索(スタック)と幅優先探索(キュー)で、入れ物の中身と訪問順が正しい`, gw);
    // 整列: 1回目のあとの並びが方法ごとに違い、比較の回数はバブル・選択15回、挿入11回、クイック8回
    const so = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="sort"]');
      const bars = () => [...el.querySelectorAll('.so-bar')].map((b) => b.textContent).join('');
      const first = {};
      const total = {};
      ['bubble', 'select', 'insert', 'quick'].forEach((a) => {
        el.querySelector(`[data-a="${a}"]`).click();
        el.querySelector('[data-go="next"]').click();
        first[a] = bars();
        while (!el.querySelector('[data-go="next"]').disabled) el.querySelector('[data-go="next"]').click();
        total[a] = `${el.querySelector('.so-head b').textContent}:${bars()}`;
      });
      return { first, total };
    });
    ok(so.first.bubble === '251638' && so.first.select === '128563' && so.first.insert === '258163' && so.first.quick === '213586'
      && so.total.bubble === '15:123568' && so.total.select === '15:123568' && so.total.insert === '11:123568' && so.total.quick === '8:123568',
      `${tag}: 整列で、方法ごとの1回目の並びと、最後の並び・比較の回数が正しい`, so);
    ok(await overflow(page) <= 0, `${tag}: 探索・整列のハンズオンのある教材でも横はみ出しなし`);

    // ---- ややこしい分野(第4弾)のハンズオン: 2の補数・シフト演算・パイプライン・ロック・パケットフィルタリング・損益分岐点 ----
    const ovs4 = [];
    // 2の補数: 5 を反転して +1 すると 11111011(−5)。もう一度で 5 に戻る。−128 は反転して +1 しても −128 のまま
    await page.evaluate(() => Course.openLesson('basics-1'));
    await page.waitForSelector('#view-lesson [data-widget="twos"] .tw-bit');
    const tw = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="twos"]');
      const bits = () => [...el.querySelectorAll('.tw-bit b')].map((b) => b.textContent).join('');
      const neg = () => el.querySelector('[data-neg]').click();
      neg();
      const out = { m5: `${bits()}=${el.querySelector('.tw-line b').textContent}` };
      neg();
      out.back = bits();
      el.querySelector('[data-v="-128"]').click();
      neg();
      out.min = `${bits()}:${el.querySelector('.hx-msg').textContent.includes('表せない')}`;
      el.querySelector('[data-v="-10"]').click();
      out.m10 = el.querySelector('.tw-line').textContent.replace(/\s/g, '');
      return out;
    });
    ok(tw.m5 === '11111011=−5' && tw.back === '00000101' && tw.min === '10000000:true' && tw.m10.endsWith('−128+64+32+16+4+2=−10'),
      `${tag}: 2の補数で、反転して+1すると符号が反対になり(−128 だけは +128 を表せずそのまま)、重み −128 から値を読める`, tw);
    ovs4.push(await overflow(page));
    // シフト演算: 13 を左へ2ビットで 52。算術右シフトは −8 → −4 → −2。論理シフトだと 248 → 124。100 の算術左シフトはあふれて 72
    await page.evaluate(() => Course.openLesson('basics-2'));
    await page.waitForSelector('#view-lesson [data-widget="shift"] .sf-row');
    const sf = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="shift"]');
      const c = (s) => el.querySelector(s).click();
      const last = () => {
        const rows = el.querySelectorAll('.sf-row');
        const p = rows[rows.length - 1];
        return `${[...p.querySelectorAll('.sf-bits i')].map((i) => i.textContent).join('')}=${p.querySelector('.sf-v').textContent}`;
      };
      const msg = (t) => el.querySelector('.hx-msg').textContent.includes(t);
      c('[data-d="L"]'); c('[data-d="L"]');
      const out = { l2: last(), hist: el.querySelector('.sf-hist').textContent.replace(/\s/g, '') };
      c('[data-v="-8"]'); c('[data-m="arith"]'); c('[data-d="R"]'); c('[data-d="R"]');
      out.ar2 = last();
      c('[data-m="logic"]'); c('[data-d="R"]');
      out.logicNeg = `${last()}:${msg('符号を考えません')}`;
      c('[data-v="100"]'); c('[data-m="arith"]'); c('[data-d="L"]');
      out.over = `${last()}:${msg('あふれ')}`;
      return out;
    });
    ok(sf.l2 === '00110100=52' && sf.hist.includes('13→26→52') && sf.ar2 === '11111110=−2' && sf.logicNeg === '01111100=124:true' && sf.over === '01001000=72:true',
      `${tag}: シフト演算で、左右にずらした値・算術と論理の違い・あふれが正しい`, sf);
    ovs4.push(await overflow(page));
    // パイプライン: 3段・5命令で、なしは15サイクル、ありは7サイクル。分岐では2命令を捨てて9サイクル
    await page.evaluate(() => Course.openLesson('computer-1'));
    await page.waitForSelector('#view-lesson [data-widget="pipeline"] .pl-grid');
    const pl = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="pipeline"]');
      const c = (s) => el.querySelector(s).click();
      const count = () => el.querySelector('.pl-count').textContent.replace(/\s/g, '');
      c('[data-go="end"]');
      const out = { pipe: count() };
      c('[data-m="none"]'); c('[data-go="end"]');
      out.none = count();
      c('[data-m="branch"]');
      for (let i = 0; i < 4; i++) c('[data-go="next"]');
      out.gone = el.querySelectorAll('.pl-name.is-gone').length;
      c('[data-go="end"]');
      out.branch = count();
      return out;
    });
    ok(pl.pipe === '7/7サイクル' && pl.none === '15/15サイクル' && pl.gone === 2 && pl.branch === '9/9サイクル',
      `${tag}: パイプラインで、なし15サイクル・あり7サイクル・分岐で2命令を捨てて9サイクルになる`, pl);
    ovs4.push(await overflow(page));
    // ロック: ロックなしは変更の消失(5個)、専有ロックなら正しく2個。共有ロックは2つ同時にかかる。逆の順番ならデッドロック
    await page.evaluate(() => Course.openLesson('database-3'));
    await page.waitForSelector('#view-lesson [data-widget="lock"] .lk-time');
    const lk = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="lock"]');
      const run = (sc, n) => {
        el.querySelector(`[data-sc="${sc}"]`).click();
        for (let i = 0; i < n; i++) el.querySelector('[data-go="next"]').click();
      };
      const db = () => [...el.querySelectorAll('.lk-db')].map((e) => e.textContent).filter(Boolean).pop() || '';
      run('none', 4);
      const out = { none: db() };
      run('x', 6);
      out.x = db();
      run('s', 2);
      out.s2 = el.querySelectorAll('.lk-chip.is-s').length;
      run('dead', 4);
      out.dead = !!el.querySelector('.lk-time.is-dead');
      run('order', 5);
      out.order = !el.querySelector('.lk-time.is-dead') && el.querySelector('.hx-msg').textContent.includes('起きません');
      return out;
    });
    ok(lk.none === '5' && lk.x === '2' && lk.s2 === 2 && lk.dead && lk.order,
      `${tag}: ロックで、変更の消失・専有ロックの待ち・共有ロックの同時取得・デッドロックとその防ぎ方が正しい`, lk);
    ovs4.push(await overflow(page));
    // パケットフィルタリング: 上から順に照合して最初に一致したルールで決まる。ルール1と4を入れ替えると、DMZ宛ては先頭で拒否される
    await page.evaluate(() => Course.openLesson('security-3'));
    await page.waitForSelector('#view-lesson [data-widget="firewall"] .fw-rule');
    const fw = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="firewall"]');
      const st = () => `${el.querySelector('.fw-res').textContent.trim()}@${[...el.querySelectorAll('.fw-rule')].findIndex((e) => e.classList.contains('is-hit')) + 1}`;
      const all = () => [0, 1, 2, 3, 4, 5].map((i) => { el.querySelector(`[data-p="${i}"]`).click(); return st(); }).join(',');
      const base = all();
      el.querySelector('[data-o="1"]').click();
      return { base, swap: all() };
    });
    ok(fw.base === '許可@1,拒否@4,許可@2,許可@3,拒否@5,拒否@5' && fw.swap === '拒否@1,拒否@1,拒否@1,許可@3,拒否@5,拒否@5',
      `${tag}: パケットフィルタリングで、6つの通信の許可・拒否と一致したルールが正しく、順番を入れ替えると結果が変わる`, fw);
    ovs4.push(await overflow(page));
    // 損益分岐点: 固定費300・変動費率0.6なら750万円。固定費400なら1,000万円で利益0。最大の設定では約1,667万円
    await page.evaluate(() => Course.openLesson('strategy-3'));
    await page.waitForSelector('#view-lesson [data-widget="breakeven"] .be-line');
    const be = await page.evaluate(() => {
      const el = document.querySelector('#view-lesson [data-widget="breakeven"]');
      const set = (k, v) => {
        const i = el.querySelector(`input[data-k="${k}"]`);
        i.value = v;
        i.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const line = (n) => el.querySelectorAll('.be-line')[n].textContent.replace(/\s/g, '');
      const msg = () => el.querySelector('.hx-msg').classList;
      const out = { init: line(1), initOk: msg().contains('is-ok') };
      set('F', 400);
      out.zero = `${line(1)}|${line(3)}`;
      set('S', 500);
      out.loss = msg().contains('is-ng') && line(3).endsWith('=−200万円');
      set('F', 500); set('V', 70); set('S', 2000);
      out.max = line(1);
      return out;
    });
    ok(be.init.endsWith('=750万円') && be.initOk && be.zero.endsWith('=1,000万円|利益売上高−変動費−固定費=1,000−600−400=0万円') && be.loss && be.max.endsWith('=約1,667万円'),
      `${tag}: 損益分岐点で、損益分岐点売上高と利益(黒字・ちょうど0・赤字)が正しい`, be);
    ovs4.push(await overflow(page));
    ok(ovs4.every((v) => v <= 0), `${tag}: ややこしい分野(第4弾)のハンズオンのある教材でも横はみ出しなし`, ovs4);
    await ctx.close();
  }
  });

  // ---- B. 学習途中の利用者: 復習(自信なし・解き直し)→ 弱点ドリル → 用語カード → 成績 ----
  await section('B', async () => {
  for (const [tag, vp] of VPS) {
    const { ctx, page } = await newPage(browser, vp, seeded(Date.now()), errors, tag);
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    if (tag === 'sp') await page.screenshot({ path: path.join(OUT, `${tag}-home-seeded.png`) });
    const first = await page.locator('.task-row').first().locator('.tr-label').innerText();
    ok(first === '今日の復習 6問', `${tag}: 復習がメニューの先頭`, first);
    ok((await page.locator('#today-start').innerText()).includes('今日の復習 6問'), `${tag}: 開始ボタンは最初の未完了タスク`);
    await page.click('#today-start');
    await page.waitForSelector('#view-quiz .choice');
    ok(await page.locator('.quiz-count').innerText().then((t) => t.includes('/ 6')), `${tag}: 復習は期限が来た6問`);
    // 1問目: 正解 → 自信がなかった
    const q1 = await page.evaluate(() => Quiz.current().qid);
    await answer(page, true);
    await page.click('#unsure-btn');
    const s1 = await page.evaluate((id) => Store.srsState(id), q1);
    ok(s1.reps === 0 && s1.due > Date.now() + 0.9 * DAY, `${tag}: 自信がなかった問題は明日もう一度`, s1);
    const rc = await page.evaluate(() => Store.reasonCounts());
    ok(Object.keys(rc).length === 0, `${tag}: 「自信がなかった」は間違いの理由として記録しない`, rc);
    await page.click('#quiz-next-btn');
    // 残り: 1問だけ不正解
    await finishQuiz(page, (n) => n !== 1);
    const retry = page.locator('#result-retry-wrong');
    ok(await retry.count() === 1 && (await retry.innerText()).includes('1問だけ'), `${tag}: 結果から「間違えた1問だけ解き直す」`);
    ok(await page.locator('.rv-lesson').count() === 1, `${tag}: 間違えた一問一答に「教材で確認」`);
    await retry.click();
    ok(await page.locator('.quiz-count').innerText().then((t) => t.includes('/ 1')), `${tag}: 解き直しは間違えた問題だけ`);
    await finishQuiz(page, () => true);
    await page.click('#result-back');
    await page.waitForSelector('.today-card');
    ok(await page.locator('.task-row[data-act="review"].is-done').count() === 1, `${tag}: 復習を終えるとメニューに完了の印`);
    // 弱点ドリル(正答率50%のコンピュータシステム)
    const weak = page.locator('.task-row[data-act="weak"]');
    ok((await weak.locator('.tr-label').innerText()).includes('コンピュータシステム'), `${tag}: 弱点ドリルは正答率が低い分野`);
    await weak.click();
    await page.waitForSelector('#view-quiz .choice');
    const parts = new Set();
    for (let n = 0; n < 10; n++) {
      parts.add(await page.evaluate(() => Quiz.current().partId));
      await answer(page, true);
      await page.click('#quiz-next-btn');
    }
    ok(parts.size === 1 && parts.has('computer'), `${tag}: 弱点ドリル10問はすべてその分野から`, [...parts]);
    await page.click('#result-back');
    await page.waitForSelector('.today-card');
    ok(await page.locator('.task-row[data-act="weak"].is-done').count() === 1, `${tag}: 弱点ドリルも完了の印`);
    // 用語カード
    await page.locator('.task-row[data-act="cards"]').click();
    await page.waitForSelector('#flashcard');
    const left0 = await page.locator('.card-counter').innerText();
    ok(left0.startsWith('残り 10 枚'), `${tag}: 今日のカードは新しい用語10枚`, left0);
    ok(!(await page.locator('.term-details').getAttribute('open')), `${tag}: 用語一覧は折りたたまれている`);
    await page.click('#flashcard');
    await page.click('#card-no');
    ok((await page.locator('.card-counter').innerText()).startsWith('残り 10 枚'), `${tag}: 「まだ」のカードは後ろに回って残る`);
    for (let n = 0; n < 10; n++) await page.click('#card-yes');
    ok(await page.locator('.cards-empty .ce-title').innerText().then((t) => t.includes('完了')), `${tag}: 10枚すべて覚えたら今日のカードは完了`);
    ok(await overflow(page) <= 0, `${tag}: 用語カードで横はみ出しなし`);
    const cardHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    ok(cardHeight < 2600, `${tag}: 用語カードの画面が長すぎない`, cardHeight);
    // 新しいカードの上限(1日10枚)
    await page.evaluate(() => App.navigate('cards'));
    ok((await page.locator('.seg-tab').first().innerText()).includes('(0枚)'), `${tag}: 新しいカードは1日10枚まで`);
    // 成績
    await page.evaluate(() => App.navigate('stats'));
    ok(await page.locator('.acc-row').count() === 8, `${tag}: 分野別正答率は8分野の横棒`);
    ok(await overflow(page) <= 0, `${tag}: 成績で横はみ出しなし`);
    if (tag === 'sp') await page.screenshot({ path: path.join(OUT, `${tag}-stats.png`), fullPage: true });
    await page.evaluate(() => App.goHome());
    ok(await overflow(page) <= 0, `${tag}: ホームで横はみ出しなし`);
    if (tag === 'sp') await page.screenshot({ path: path.join(OUT, `${tag}-home-done.png`) });
    await ctx.close();
  }
  });

  // ---- C. 試験日程(CBT): 申込み案内 → 科目A当日 → 科目B期 → 終了 ----
  await section('C', async () => {
  {
    const { ctx, page } = await at('2026-10-07T09:00:00', { examDate: '2027-02-21' });
    const label = await page.locator('.countdown').innerText();
    ok(label.includes('科目Aまで') && label.includes('122') && label.includes('2月6日'), '旧版の既定日(2/21)は科目Aの初日(2/6)に読み替える', label);
    ok(await page.locator('.apply-line').count() === 0, '申込み案内は申込開始の3週間前まで出さない');
    await page.click('.plan-detail summary');
    ok(await page.inputValue('#exam-b-date') === '2027-03-03', '科目Bの既定日は後期の初日(3/3)');
    await ctx.close();
  }
  {
    const { ctx, page } = await at('2027-01-28T09:00:00');
    ok(await page.locator('.task-row').first().locator('.tr-label').innerText().then((t) => t.startsWith('受験の申込み')), '申込期間中はメニューの先頭に申込み');
    ok(await page.locator('.apply-line.is-open').count() === 1, '申込期間中は案内を強調');
    await page.screenshot({ path: path.join(OUT, 'apply.png') });
    await page.click('#apply-done');
    ok(await page.locator('.task-row[data-act="apply"]').count() === 0 && (await page.locator('.apply-line .pill').innerText()) === '申込み済み', '「申込み済み」にするとタスクが消える');
    await ctx.close();
  }
  {
    const { ctx, page } = await at('2027-02-06T07:00:00');
    ok((await page.locator('.countdown').innerText()).includes('今日は'), '科目Aの当日は「今日は 科目A」');
    await ctx.close();
  }
  {
    const { ctx, page } = await at('2027-02-20T09:00:00');
    const cd = await page.locator('.countdown').innerText();
    ok(cd.includes('科目Bまで') && cd.includes('11'), '科目Aのあとは科目Bまでのカウントダウン', cd);
    ok((await page.locator('.plan-phase').innerText()).includes('科目B 対策'), '科目Aのあとは「科目B 対策」の期間');
    const acts = await page.locator('.task-row').evaluateAll((r) => r.map((x) => x.dataset.act));
    ok(acts.includes('case') && acts.includes('trace') && !acts.includes('unit'), '科目B期のメニューは午後演習とトレース', acts);
    const label = await page.locator('.task-row[data-act="trace"] .tr-label').innerText();
    await page.click('.task-row[data-act="trace"]');
    ok(label === 'アルゴリズムトレース: 値の入れ替え' && await page.locator('.trace-code').count() === 1 && await page.evaluate(() => location.hash) === '#practice/trace/swap', '科目B期のメニュー: 次に解くトレースの題名が出て、押すとすぐ始まる', label);
    await ctx.close();
  }
  {
    // 演習期: 科目Bの分野を決める → 週1回、科目Bの長文 → 解き終えたら午後の過去問 → 記録すると完了
    const { ctx, page } = await at('2027-01-05T09:00:00', { planStart: '2026-10-01', examDate: '2027-02-06' });
    const acts0 = await page.locator('.task-row').evaluateAll((r) => r.map((x) => x.dataset.act));
    ok(acts0.includes('pmfields') && !acts0.includes('pmpast') && !acts0.includes('paper'), '演習期: 「科目Bで解く分野を決める」がメニューに出る', acts0);
    await page.click('.task-row[data-act="pmfields"]');
    await page.waitForSelector('#pm-fields');
    for (const f of ['db', 'nw', 'pm', 'sm', 'audit']) await page.click(`[data-field="${f}"]`);
    await page.click('[data-field="st"]');
    ok((await page.locator('#pm-fields .pm-msg').innerText()).includes('5分野') && await page.locator('.pf-chip.is-on').count() === 5,
      '科目B: 選べるのは5分野(4分野 + 予備)まで');
    await page.click('[data-field="audit"]');
    ok((await page.locator('#pm-fields .pm-count').innerText()).startsWith('4/4'), '科目B: 選んだ分野を外せる');
    await page.evaluate(() => App.goHome());
    const paperLabel = await page.locator('.task-row[data-act="paper"] .tr-label').innerText();
    ok(paperLabel.includes('科目Bの長文: 取引先を装ったメール') && await page.locator('.task-row[data-act="pmpast"]').count() === 0, '演習期: 過去問の前に、本番サイズの「科目Bの長文」を問1から出す', paperLabel);
    await page.click('.task-row[data-act="paper"]');
    ok(await page.locator('#paper').count() === 1 && await page.evaluate(() => location.hash) === '#practice/paper/paper-sec1', '演習期: 今日のメニューから、その長文がすぐ始まる');
    // 必須と選んだ分野の5問を、1週間より前に解き終えたことにする
    await page.clock.setFixedTime(new Date('2026-12-28T09:00:00'));
    await page.evaluate(() => ['sec1', 'nw1', 'db1', 'pm1', 'sm1'].forEach((id) => Store.setCaseResult(`paper-${id}`, 70, true)));
    await page.clock.setFixedTime(new Date('2027-01-05T09:00:00'));
    await page.evaluate(() => App.goHome());
    const pmLabel = await page.locator('.task-row[data-act="pmpast"] .tr-label').innerText();
    ok(pmLabel.includes('令和7年度 秋期 問1(情報セキュリティ)'), '演習期: 午後の過去問は新しい回の問1から', pmLabel);
    await page.click('.task-row[data-act="pmpast"]');
    await page.waitForSelector('#pm-form');
    ok(await page.inputValue('#pm-exam') === 'r07a' && await page.inputValue('#pm-field') === 'sec', '科目B: メニューから開くと、その1問が記録欄で選ばれている');
    await page.fill('#pm-score', '70');
    await page.click('#pm-form button[type="submit"]');
    ok(await page.inputValue('#pm-field') === 'nw' && (await page.locator('.pm-next').innerText()).includes('問5(ネットワーク)'),
      '科目B: 記録すると、同じ回の次の分野(問5)へ進む');
    await page.click('[data-pm="r06a|db"]');
    ok(await page.inputValue('#pm-exam') === 'r06a' && await page.inputValue('#pm-field') === 'db', '科目B: 表のマスを押すと、その回・その問題を選べる');
    await page.fill('#pm-score', '40');
    await page.click('#pm-form button[type="submit"]');
    ok(await page.locator('.pp-cell.ng[data-pm="r06a|db"]').count() === 1 && await page.locator('.pp-cell.ok[data-pm="r07a|sec"]').count() === 1,
      '科目B: 60%以上と未満で色分けして表示');
    ok(await overflow(page) <= 0, '科目B: 午後演習の画面で横はみ出しなし');
    await page.evaluate(() => App.goHome());
    ok(await page.locator('.task-row[data-act="pmpast"].is-done').count() === 1, '演習期: 今日記録したら午後の過去問は完了');
    await page.clock.setFixedTime(new Date('2027-01-08T09:00:00'));
    await page.evaluate(() => App.goHome());
    ok(await page.locator('.task-row[data-act="pmpast"]').count() === 0, '演習期: 午後の過去問は週に1回(3日後は出ない)');
    await page.clock.setFixedTime(new Date('2027-01-12T09:00:00'));
    await page.evaluate(() => App.goHome());
    ok(await page.locator('.task-row[data-act="pmpast"]').count() === 1, '演習期: 1週間たつと次の午後の過去問');
    await ctx.close();
  }
  {
    // 科目B期: 毎日1問(科目Bの長文 → 午後の過去問)と、選んだ分野(+必須のセキュリティ)の午後演習
    const { ctx, page } = await at('2027-02-20T09:00:00', { planStart: '2026-10-01', examDate: '2027-02-06', pmFields: ['db', 'nw', 'pm', 'sm'] });
    const getRows = () => page.locator('.task-row').evaluateAll((r) => r.map((x) => `${x.dataset.act}:${x.dataset.id || ''}`));
    const rows0 = await getRows();
    ok(rows0.includes('paper:paper-sec1') && rows0.includes('case:case-sec') && !rows0.some((r) => r.startsWith('pmpast')), '科目B期: 科目Bの長文と、セキュリティの午後演習が毎日のメニューに', rows0);
    await page.clock.setFixedTime(new Date('2027-02-19T09:00:00'));
    await page.evaluate(() => ['sec1', 'nw1', 'db1', 'pm1', 'sm1'].forEach((id) => Store.setCaseResult(`paper-${id}`, 70, true)));
    await page.clock.setFixedTime(new Date('2027-02-20T09:00:00'));
    await page.evaluate(() => App.goHome());
    const rows = await getRows();
    ok(rows.some((r) => r.startsWith('pmpast:r07a-1')) && rows.includes('case:case-sec') && !rows.some((r) => r.startsWith('paper')), '科目B期: 5問の長文を解き終えたら、毎日のメニューは午後の過去問に替わる', rows);
    await page.evaluate(() => { AP.cases.filter((c) => c.fieldId === 'sec').forEach((c) => Store.setCaseResult(c.id, 80, true)); App.goHome(); });
    const next = await page.locator('.task-row[data-act="case"]').getAttribute('data-id');
    ok(next === 'case-nw', '科目B期: 次の午後演習は、選んだ分野の問題番号の順(ネットワーク)', next);
    await ctx.close();
  }
  {
    // ペースの目安: 10/1に始めて 2/6 に科目A。11/4 時点で8ユニット(Udemyの順で最初の8つ)を終えた人
    const { ctx, page } = await at('2026-11-04T09:00:00', { planStart: '2026-10-01', examDate: '2027-02-06' });
    // (at() は読み込みのたびに記録を初期化するので、再読み込みせずに記録を差し替えて描き直す)
    await page.evaluate(() => {
      const now = Date.now();
      const st = Store.snapshot();
      st.units = {};
      Order.units().slice(0, 8).forEach((u, i) => { st.units[u.id] = { cleared: true, best: 5, total: 6, at: now - (8 - i) * 86400000, clearedAt: now - (8 - i) * 86400000 }; });
      Store.applyState(st);
      App.goHome();
    });
    await page.waitForSelector('#pace-box');
    const paceText = (await page.locator('#pace-box').innerText()).replace(/\s+/g, ' ');
    ok(paceText.includes('予定より 11ユニット 遅れ') && paceText.includes('今日の目安 19 ') && paceText.includes('教材 8 / 35ユニット') && paceText.includes('今日の目安: Udemy §9「データベース」まで'),
      'ペースの目安: 今日までの目安(19ユニット・Udemy §9まで)と遅れを表示', paceText.slice(0, 160));
    ok(paceText.includes('今週の目標 あと 5 ユニット 11/8(日)まで') && /1日の目安 約 0\.9 ユニット 約\d+分/.test(paceText) && paceText.includes('12/4までに一周'),
      'ペースの目安: 今週の目標と、1日に進める量', paceText.slice(100, 360));
    ok(paceText.includes('一周の見込み 12/22 ごろ いまのペースで') && await page.locator('#pace-box .pace-item.is-late').count() === 1 && paceText.includes('間違えた節だけを読みます'),
      'ペースの目安: 最近のペースのままだと間に合わないことと、早く進める方法を知らせる', paceText.slice(160, 420));
    await page.clock.setFixedTime(new Date('2027-01-05T09:00:00'));
    await page.evaluate(() => {
      const st = Store.snapshot();
      Order.units().forEach((u) => { st.units[u.id] = { cleared: true, best: 5, total: 6, at: 1, clearedAt: 1 }; });
      st.prefs.udemyWatched = { 14: Date.now() - 6 * 86400000, 15: Date.now() - 3 * 86400000 };
      Store.applyState(st);
      App.goHome();
    });
    await page.waitForSelector('#pace-box');
    const drillText = (await page.locator('#pace-box').innerText()).replace(/\s+/g, ' ');
    ok(drillText.includes('過去問が 8回 遅れ') && drillText.includes('過去問 2 / 10回') && drillText.includes('3日に 1 回 残り8回を、試験の3日前までに'),
      'ペースの目安(演習期): 過去問の目安の回数と、残りを解く間隔', drillText.slice(0, 200));
    await ctx.close();
  }
  {
    // 1日に使える時間: 設定すると、その時間に収まる分が「今日やること」、残りは「時間があれば」になる
    const { ctx, page } = await at('2026-11-11T09:00:00', { planStart: '2026-10-01', examDate: '2027-02-06' });
    await page.evaluate(() => {
      const st = Store.snapshot();
      Order.units().slice(0, 8).forEach((u, i) => { st.units[u.id] = { cleared: true, best: 5, total: 6, at: Date.now() - (9 - i) * 86400000, clearedAt: Date.now() - (9 - i) * 86400000 }; });
      Store.applyState(st);
      App.goHome();
    });
    const acts = () => page.evaluate(() => ({
      core: [...document.querySelectorAll('.task-row:not(.is-extra)')].map((r) => r.dataset.act).join(),
      extra: [...document.querySelectorAll('.task-row.is-extra')].map((r) => r.dataset.act).join(),
      count: document.querySelector('.tm-count').textContent,
    }));
    const a0 = await acts();
    ok(a0.core === 'unit,part,weak,cards' && a0.extra === '' && (await page.locator('.pace-budget').innerText()).includes('1日に使える時間を設定すると'),
      '使える時間が未設定: これまでどおり全部が今日のメニュー。設定の案内を表示', a0);
    await page.click('.pace-budget [data-open-plan]');
    ok(await page.locator('.plan-detail[open] #plan-budget').count() === 1, '「時間を設定する」で、設定欄が開く');
    await page.selectOption('[data-budget="weekday"]', '60');
    const a1 = await acts();
    ok(a1.core === 'unit,cards' && a1.extra === 'part,weak' && a1.count.startsWith('0/2 完了'), '平日60分: 教材と用語カードが今日やること、演習とドリルは「時間があれば」', a1);
    const nowMins = () => page.locator('#today-mins').evaluate((s) => s.options[s.selectedIndex].text);
    ok(await nowMins() === 'いつもどおり(60分)', '今日の設定(平日60分)をメニューの下に表示', await nowMins());
    await page.selectOption('[data-budget="holiday"]', '180');
    const bl = (await page.locator('.pace-budget').innerText()).replace(/\s+/g, ' ');
    ok(bl.includes('平日60分・土日180分') && /一周は \d+\/\d+ごろです/.test(bl), 'ペースの目安: 設定した時間で一周がいつになるかを表示', bl);
    await page.selectOption('[data-budget="weekday"]', '90');
    const a2 = await acts();
    ok(a2.core === 'unit,part,weak,cards' && a2.extra === '', '平日90分にすると、演習とドリルも今日やることに入る', a2);
    // 土日(3時間): 1週間に必要な数を時間の比で割りふるので、教材は複数ユニット
    await page.selectOption('[data-budget="weekday"]', '60');
    await page.clock.setFixedTime(new Date('2026-11-14T09:00:00'));
    await page.evaluate(() => App.goHome());
    const satUnit = await page.locator('.task-row[data-act="unit"] .tr-label').innerText();
    ok(/一問一答 [23]ユニット/.test(satUnit) && await nowMins() === 'いつもどおり(3時間)', '土日(3時間): 教材は平日より多く進める', satUnit);
    // 演習期: 過去問(約150分)は、平日60分の日には出さず、時間の取れる土日に出す
    await page.clock.setFixedTime(new Date('2027-01-06T09:00:00'));
    await page.evaluate(() => {
      const st = Store.snapshot();
      Order.units().forEach((u) => { st.units[u.id] = { cleared: true, best: 5, total: 6, at: 1, clearedAt: 1 }; });
      Store.applyState(st);
      App.goHome();
    });
    const wed = await acts();
    ok(!(`${wed.core},${wed.extra}`).split(',').includes('udemy'), '演習期の平日(60分): 過去問は出さない', wed);
    ok((await page.locator('.pace-budget').innerText()).includes('時間の取れる日'), '演習期: 過去問を時間の取れる日に入れていることを表示');
    await page.clock.setFixedTime(new Date('2027-01-09T09:00:00'));
    await page.evaluate(() => App.goHome());
    const sat = await acts();
    ok(sat.core.split(',').includes('udemy'), '演習期の土日(3時間): 過去問が今日やることに入る', sat);
    await ctx.close();
  }
  {
    // カレンダーに登録: 申込期間・科目A/B・毎日の学習(.ics と Googleカレンダーのリンク)
    const { ctx, page } = await at('2026-11-04T09:00:00', { planStart: '2026-10-01', examDate: '2027-02-08' });
    await page.click('.plan-detail summary');
    await page.fill('#study-time', '21:30');
    await page.locator('#study-time').dispatchEvent('change');
    if (!(await page.locator('.plan-detail[open]').count())) await page.click('.plan-detail summary');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#cal-ics')]);
    const icsText = fs.readFileSync(await dl.path(), 'utf8');
    const lines = icsText.split('\r\n');
    const tooLong = lines.filter((l) => Buffer.byteLength(l, 'utf8') > 75);
    const unfolded = icsText.replace(/\r\n /g, '');
    ok(icsText.startsWith('BEGIN:VCALENDAR\r\n') && (icsText.match(/BEGIN:VEVENT/g) || []).length === 5 && tooLong.length === 0,
      'カレンダー: .ics に申込開始・締切・科目A・科目B・毎日の学習の5件(1行75バイト以内)', { n: (icsText.match(/BEGIN:VEVENT/g) || []).length, tooLong });
    ok(unfolded.includes('DTSTART;VALUE=DATE:20270208') && unfolded.includes('DTSTART;VALUE=DATE:20270216')
      && /DTSTART;TZID=Asia\/Tokyo:20261104T213000/.test(unfolded) && /RRULE:FREQ=DAILY;UNTIL=20270303T\d{6}Z/.test(unfolded),
      'カレンダー: 受験日・申込締切・毎日21:30(科目Bの日まで)が入る');
    const gl = await page.locator('.pcal-links a').evaluateAll((as) => as.map((a) => a.href));
    ok(gl.length === 5 && gl.some((h) => h.includes('recur=RRULE')) && gl.every((h) => h.startsWith('https://calendar.google.com/')),
      'カレンダー: Googleカレンダーに追加するリンク(5件)', gl.length);
    await ctx.close();
  }
  {
    const { ctx, page } = await at('2027-03-16T09:00:00');
    ok((await page.locator('.today-card').innerText()).includes('試験日を過ぎました'), '科目Bの日を過ぎたら終了の案内');
    await ctx.close();
  }
  });

  // ---- D. Udemy講座の順序: 並び順の切替・対応表・過去問解説のタスク ----
  await section('D', async () => {
  {
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, null, errors, 'udemy');
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    ok(await page.locator('details.part-card').first().getAttribute('data-part') === 'basics' && await page.locator('#udemy-progress').count() === 0,
      '既定は「マナビットだけで学ぶ」(試験範囲の順で基礎理論から。Udemy講座の表示なし)');
    await page.selectOption('#order-mode', 'udemy');
    const partsOrder = await page.locator('details.part-card').evaluateAll((ds) => ds.map((d) => d.dataset.part));
    ok(partsOrder.join(',') === 'dev,management,basics,computer,database,network,security,strategy,trend', 'Udemy順: 学習マップは講座の順', partsOrder);
    const basicsUnits = await page.locator('#part-basics .unit-row').evaluateAll((rs) => rs.map((r) => r.dataset.unit));
    ok(basicsUnits.join(',') === 'basics-3,basics-1,basics-2,basics-5,basics-4', 'Udemy順: 基礎理論はアルゴリズム → 基礎理論 → 応用数学の順', basicsUnits);
    ok((await page.locator('#part-dev .udemy-tag').first().innerText()) === 'Udemy §2', 'ユニットに対応するセクションを表示');
    await page.evaluate(() => Course.openLesson('basics-1'));
    ok((await page.locator('.udemy-banner').innerText()).includes('セクション7「基礎理論」'), '教材の冒頭に対応するセクションを表示');
    await page.evaluate(() => App.goHome());
    await page.click('#udemy-progress summary');
    await page.check('#udemy-progress input[data-sec="2"]');
    ok(await page.locator('#udemy-progress[open] .uc-item.is-watched').count() === 1 && (await page.locator('.uc-count').innerText()).includes('1/24'),
      '視聴チェックが記録され、カードは開いたまま');
    ok(await overflow(page) <= 0, 'Udemy講座の進み具合で横はみ出しなし');
    await page.selectOption('#order-mode', 'site');
    ok((await page.locator('.task-row[data-act="unit"] .tr-label').innerText()).startsWith('教材を') && await page.locator('#udemy-progress').count() === 0,
      '「マナビットだけで学ぶ」に戻すと元の表示');
    ok(await page.locator('details.part-card').first().getAttribute('data-part') === 'basics', 'マナビットだけで学ぶ: 基礎理論から');
    await ctx.close();
  }
  {
    // 演習期: 本物の過去問 → Udemyの解説を3日に1回
    const { ctx, page } = await at('2026-12-10T09:00:00', { planStart: '2026-10-01', examDate: '2027-02-06' });
    const label = () => page.locator('.task-row[data-act="udemy"] .tr-label').innerText();
    ok((await label()).includes('令和7年秋') && (await label()).includes('§14'), '演習期: 過去問(令和7年秋)→ Udemy §14 の解説');
    await page.locator('.task-row[data-act="udemy"]').click();
    ok(await page.locator('#udemy-progress[open]').count() === 1, 'タスクを押すと講座の進み具合が開く');
    await page.check('#udemy-progress input[data-sec="14"]');
    ok(await page.locator('.task-row[data-act="udemy"].is-done').count() === 1, 'チェックすると今日のタスクに完了の印');
    await page.clock.setFixedTime(new Date('2026-12-11T09:00:00'));
    await page.evaluate(() => App.goHome());
    ok(await page.locator('.task-row[data-act="udemy"]').count() === 0, '翌日は過去問を休む(3日に1回)');
    await page.clock.setFixedTime(new Date('2026-12-14T09:00:00'));
    await page.evaluate(() => App.goHome());
    ok((await label()).includes('§15'), '3日たつと次の過去問(§15)');
    await ctx.close();
  }
  {
    const { ctx, page } = await at('2027-01-20T09:00:00', { planStart: '2026-10-01', examDate: '2027-02-06' });
    const acts = await page.locator('.task-row').evaluateAll((r) => r.map((x) => x.dataset.act));
    ok(acts.includes('udemy') && !acts.includes('mock'), '仕上げ期も、過去問が残っている間はサイトの模試より過去問を優先', acts);
    await ctx.close();
  }
  {
    const { ctx, page } = await at('2027-02-20T09:00:00');
    ok((await page.locator('.task-row[data-act="udemy"] .tr-label').innerText()).includes('§24'), '科目B期: Udemy §24(午後問題対策用 小問題)');
    await ctx.close();
  }
  });

  // ---- E. 本番形式の模試(CBT)・本物の過去問の記録・暗記タブ・午後演習の2カラム・追加ユニット ----
  await section('E', async () => {
  // スマホの向きを変えると、選択肢の並びと、字を詰めるかどうかを決め直す
  {
    const { ctx, page } = await newPage(browser, { width: 375, height: 553 }, seeded(Date.now()), errors, 'mock-rotate');
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    await page.evaluate(() => Quiz.start({ title: '模擬試験(80問 / 150分)', mode: 'mock', timeLimitSec: 9000, onBack() { App.navigate('exam'); }, questions: ['strategy-381', 'chk-basics-1-0'].map((id) => AP.allQuestions.find((q) => q.qid === id)) }));
    const look = async (w, h) => {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForFunction((x) => document.documentElement.clientWidth === x, w);
      return page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done([
        document.querySelector('.cbt').classList.contains('is-tight') ? '詰める' : 'そのまま',
        getComputedStyle(document.querySelector('.cbt .choices')).gridTemplateColumns.split(' ').length,
        document.querySelector('.cbt .choices').getBoundingClientRect().bottom <= document.querySelector('.cbt-nav').getBoundingClientRect().top,
      ])))));
    };
    const turn = [await look(375, 553), await look(844, 390), await look(375, 553)];
    ok(JSON.stringify(turn) === JSON.stringify([['詰める', 1, true], ['そのまま', 2, true], ['詰める', 1, true]]), '模試: 横向きにすると選択肢が2列になり、字の大きさも決め直す', turn);
    await page.click('#cbt-next');
    ok((await look(375, 553))[0] === 'そのまま', '模試: 短い問題では、字を詰めない');
    // 詰めても選択肢の続きが帯の下に残る問題では、目印を出す(読み落としたまま「次へ」を押さないように)
    await page.evaluate(() => Quiz.start({ title: '模擬試験(80問 / 150分)', mode: 'mock', timeLimitSec: 9000, onBack() { App.navigate('exam'); }, questions: ['chk-security-3-22', 'chk-basics-1-0'].map((id) => AP.allQuestions.find((q) => q.qid === id)) }));
    const more = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(getComputedStyle(document.querySelector('.cbt-nav'), '::before').content.includes('続きが下に'))))));
    const cues = [await more()];
    await page.click('#view-quiz .choice[data-i="0"]');
    cues.push(await more());
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    cues.push(await more());
    await page.click('#cbt-next');
    cues.push(await more());
    ok(cues.join() === 'true,true,false,false', '模試: 選択肢の続きが帯の下に残るときだけ「続きが下にあります」と出し、下げると消える', cues);
    await ctx.close();
  }
  // 模試の「次へ」: 画面が低くても、スクロールせずに押せる。4つの選択肢も、ボタンの帯の下に隠れない
  for (const [name, width, height, fit] of [['低いスマホ', 375, 553, 28], ['小さいスマホ', 360, 640, 30], ['横向きのスマホ', 844, 390, 29], ['PC', 1366, 650, 30]]) {
    const { ctx, page } = await newPage(browser, { width, height }, seeded(Date.now()), errors, `mock-${width}`);
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    await page.evaluate(() => Quiz.start({ title: '模擬試験(80問 / 150分)', mode: 'mock', timeLimitSec: 9000, onBack() { App.navigate('exam'); }, questions: AP.allQuestions.filter((q, i) => i % 27 === 0).slice(0, 30) }));
    const seen = [];
    for (let i = 0; i < 30; i++) {
      const at = await page.evaluate(() => {
        const box = (sel) => document.querySelector(sel).getBoundingClientRect();
        const btn = document.querySelector('#cbt-next, #cbt-end'), b = btn.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
        const head = Math.max(box('.site-header').bottom, getComputedStyle(document.querySelector('.cbt-bar')).position === 'sticky' ? box('.cbt-bar').bottom : 0);
        return { no: parseInt(document.querySelector('.cbt-no').textContent.slice(1), 10), x, y, free: btn.contains(document.elementFromPoint(x, y)), scroll: window.scrollY, text: box('#view-quiz .q-text').top >= head, fits: box('#view-quiz .choices').bottom <= box('.cbt-nav').top };
      });
      seen.push(at);
      await page.mouse.click(at.x, at.y); // 見えている位置をそのまま押す(自動でスクロールする click は使わない)
    }
    ok(seen.every((s, i) => s.no === i + 1 && s.free && s.scroll === 0 && s.text), `模試(${name}): 30問とも、スクロールせずに「次へ」を押せて、問題文も隠れない`, seen.filter((s, i) => s.no !== i + 1 || !s.free || s.scroll || !s.text).slice(0, 3));
    ok(seen.filter((s) => s.fits).length >= fit, `模試(${name}): 4つの選択肢が、ボタンの帯の下に隠れない(30問中${fit}問以上)`, seen.filter((s) => !s.fits).map((s) => s.no));
    ok(await page.locator('.cbt-confirm').isVisible(), `模試(${name}): 最後の問題では、同じ場所のボタンで「解答を終了」の確認が開く`);
    await page.click('#cbt-submit');
    await page.waitForSelector('#view-quiz .time-analysis');
    ok(await page.locator('.site-header').isVisible(), `模試(${name}): 採点すると、見出しが出ている`);
    // いちばん長い問題: 答えを選んでも位置がずれない。最後まで下げれば、選択肢と「中断する」が帯の上に出て、残り時間も見えている
    await page.evaluate(() => { const size = (q) => q.q.length + q.choices.join('').length; Quiz.start({ title: '模擬試験(80問 / 150分)', mode: 'mock', timeLimitSec: 9000, onBack() { App.navigate('exam'); }, questions: AP.allQuestions.slice().sort((a, b) => size(b) - size(a)).slice(0, 2) }); });
    const tops = () => page.evaluate(() => [...document.querySelectorAll('#view-quiz .choice')].map((c) => Math.round(c.getBoundingClientRect().top + window.scrollY)).join());
    const t0 = await tops();
    await page.click('#view-quiz .choice[data-i="0"]');
    ok(await tops() === t0, `模試(${name}): 長い問題で答えを選んでも、選択肢の位置がずれない`, [t0, await tops()]);
    const end = await page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      const box = (sel) => document.querySelector(sel).getBoundingClientRect();
      const quitBtn = document.getElementById('quiz-quit'), q = quitBtn.getBoundingClientRect();
      return { choices: Math.round(box('#view-quiz .choices').bottom), nav: Math.round(box('.cbt-nav').top), quit: quitBtn.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)), timer: Math.round(box('#quiz-timer').top), over: document.documentElement.scrollWidth - window.innerWidth };
    });
    ok(end.choices <= end.nav && end.quit && end.over <= 0 && (width > 900 || end.timer >= 0), `模試(${name}): 下まで動かすと、選択肢と「中断する」が全部見える`, end);
    const moved = await page.evaluate(() => { const y = window.scrollY; document.querySelector('#view-quiz .choice[data-i="3"]').click(); return [y, window.scrollY]; });
    ok(moved[0] === moved[1] && await page.locator('#view-quiz .choice[data-i="3"].is-picked').count() === 1, `模試(${name}): 下げた位置で答えを選んでも、画面が動かない`, moved);
    // Tabキーで移ったときも、上下の帯の下に隠れない
    await page.evaluate(() => { window.scrollTo(0, 0); document.getElementById('cbt-flag').focus(); });
    const hidden = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab');
      hidden.push(await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return document.activeElement.matches('.choice') && r.top >= 0 && r.bottom <= document.querySelector('.cbt-nav').getBoundingClientRect().top + 1 ? 0 : Math.round(r.bottom); }));
    }
    ok(hidden.every((x) => x === 0), `模試(${name}): Tabキーで選択肢を移っても、帯の下に隠れない`, hidden);
    await ctx.close();
  }
  {
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'cbt');
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    const answered = () => page.evaluate(() => {
      const st = JSON.parse(localStorage.getItem('ap-study-v1'));
      return Object.values(st.counters).reduce((n, c) => n + Object.values(c.answers || {}).reduce((m, a) => m + a.t, 0), 0);
    });
    const before = await answered();
    await page.click('#main-nav [data-nav="exam"]');
    await page.click('.exam-option[data-plan="0"]');
    await page.waitForSelector('#view-quiz .cbt-no');
    // 問1は、いったん選んでから「不正解の選択肢」に選び直す(結果の見直しに必ず出るように)
    const ans1 = await page.evaluate(() => Quiz.current().answer);
    const first = ans1 === 0 ? 1 : 0;
    let wrong1 = (ans1 + 1) % 4;
    if (wrong1 === first) wrong1 = (ans1 + 2) % 4;
    await page.click(`#view-quiz .choice[data-i="${first}"]`);
    await page.click(`#view-quiz .choice[data-i="${wrong1}"]`);
    const picked = await page.locator('#view-quiz .choice.is-picked').evaluateAll((cs) => cs.map((c) => c.dataset.i));
    ok(picked.join() === String(wrong1), '模試: 選び直すと解答が変わる(選択中は1つだけ)', picked);
    ok(await page.locator('#view-quiz .choice-note').count() === 0, '模試: 解いている間は、選択肢の説明を出さない(答えが分かってしまうため)');
    const mine1 = await page.evaluate((i) => { const q = Quiz.current(); return { text: q.choices[i], why: Why.note(q, i) }; }, wrong1);
    await page.click('#cbt-flag');
    ok((await page.locator('#cbt-flag').getAttribute('aria-pressed')) === 'true', '模試: 「後で見直す」の印を付けられる');
    await page.click('#cbt-next');
    ok((await page.locator('.cbt-no').innerText()).startsWith('問2'), '模試: 次の問題へ進む');
    await page.click('#view-quiz .choice[data-i="2"]');
    await page.click('#cbt-list');
    ok(await page.locator('.cbt-cell[data-go]').count() === 20 && await page.locator('.cbt-grid .cbt-cell.is-flag').count() === 1
      && await page.locator('.cbt-grid .cbt-cell.is-ans').count() === 2, '模試: 問題一覧に20問・解答済み2・見直し1');
    await page.click('.cbt-cell[data-go="9"]');
    ok((await page.locator('.cbt-no').innerText()).startsWith('問10'), '模試: 一覧から問10へ移動');
    await page.click('#cbt-prev');
    ok((await page.locator('.cbt-no').innerText()).startsWith('問9'), '模試: 前の問題へ戻る');
    await page.click('#cbt-end2');
    ok((await page.locator('.cbt-confirm').innerText()).includes('未解答 18問'), '模試: 終了の前に未解答の数を確認できる');
    await page.click('#cbt-submit');
    await page.waitForSelector('#view-quiz .time-analysis');
    ok(await answered() - before === 2, '模試: 採点では解答した2問だけを記録する', await answered() - before);
    ok((await page.locator('#view-quiz .rv-meta').allInnerTexts()).some((t) => t.includes('見直しの印あり')), '模試: 結果の見直しに「考えた時間」と印が出る');
    const why1 = await page.locator('#view-quiz .review-item').first().locator('.rv-why').allTextContents();
    ok(why1.join() === (mine1.why ? `選んだ「${mine1.text}」は… ${mine1.why}` : ''), '模試: 結果の見直しに、選んだ選択肢がなぜ違うかを出す', { why1, mine1 });
    await page.screenshot({ path: path.join(OUT, 'sp-mock-result.png'), fullPage: true });
    // 20問の模試を2回: 1回目は全問解答 → 2回目は1回目と重ならない
    const takeMock = async (answerAll) => {
      await page.click('#main-nav [data-nav="exam"]');
      await page.click('.exam-option[data-plan="0"]');
      await page.waitForSelector('#view-quiz .cbt-no');
      const ids = [], srcs = [];
      for (let i = 0; i < 20; i++) {
        const q = await page.evaluate(() => { const c = Quiz.current(); return { qid: c.qid, src: c.source || '' }; });
        ids.push(q.qid);
        srcs.push(q.src);
        if (answerAll) await page.click('#view-quiz .choice[data-i="0"]');
        if (i < 19) await page.click('#cbt-next');
      }
      await page.click('#cbt-end');
      await page.click('#cbt-submit');
      await page.waitForSelector('#view-quiz .time-analysis');
      return { ids, srcs };
    };
    const m1 = await takeMock(true);
    const m2 = await takeMock(false);
    const dup = m2.ids.filter((id) => m1.ids.includes(id));
    ok(new Set(m1.ids).size === 20 && dup.length === 0, '模試: 2回目は、1回目に解いた問題と重ならない(最近解いていない問題から)', dup);
    ok(m1.srcs.some((t) => t.startsWith('一問一答')) && m1.srcs.some((t) => t.startsWith('科目A')), '模試: 本番レベルの問題に、教材の一問一答も混ざる', m1.srcs.slice(0, 6));
    // 成績: 読み直すとよい論点 → その論点の問題だけを解く
    await page.click('#main-nav [data-nav="stats"]');
    await page.click('[data-tab="review"]');
    const wu = await page.locator('#weak-panel .wu-row').count();
    ok(wu > 0, '成績: 読み直すとよい論点を表示', wu);
    if (wu) {
      const name = await page.locator('#weak-panel .wu-name').first().evaluate((e) => e.firstChild.textContent.trim());
      await page.locator('#weak-panel [data-st-quiz]').first().click();
      await page.waitForSelector('#view-quiz .choice');
      ok((await page.locator('#view-quiz').innerText()).includes(`論点: ${name}`), '成績: 論点ごとに、その問題だけを解ける', name);
    }

    // スマホ: タブは画面の下に固定(フッタまで隠れずに読める)
    await page.evaluate(() => App.goHome());
    const navPos = await page.evaluate(() => {
      const n = document.getElementById('main-nav'), r = n.getBoundingClientRect();
      return { pos: getComputedStyle(n).position, bottom: Math.round(r.bottom), vh: innerHeight };
    });
    ok(navPos.pos === 'fixed' && navPos.bottom === navPos.vh, 'スマホ: タブは画面の下に固定', navPos);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const footGap = await page.evaluate(() => document.getElementById('main-nav').getBoundingClientRect().top - document.querySelector('.site-footer').getBoundingClientRect().bottom);
    ok(footGap >= 0, 'スマホ: いちばん下までスクロールすると、フッタがタブに隠れない', footGap);
    // 本番レベル演習は、最近解いていない問題から最大20問(基礎理論は22問ある)
    await page.evaluate(() => { document.getElementById('part-basics').open = true; });
    await page.locator('.part-exam-row[data-part="basics"]').click();
    await page.waitForSelector('#view-quiz .quiz-count');
    ok((await page.locator('#view-quiz .quiz-count').innerText()).includes('/ 20'), '本番レベル演習: 1回は最大20問', await page.locator('#view-quiz .quiz-count').innerText());
    // 間違えると、関係する教材の要点をその場で開ける。結果の見直しからは、その節へ移動できる
    const rel = await page.evaluate(() => { const r = Relate.find(Quiz.current()); return r && r.sec ? { unit: r.unit.title, sec: r.sec.h, n: (r.sec.points || []).length } : null; });
    const wrongIdx = (await page.evaluate(() => Quiz.current().answer) + 1) % 4;
    await page.click(`#view-quiz .choice[data-i="${wrongIdx}"]`);
    if (rel) {
      await page.click('.rel-box summary');
      ok((await page.locator('.rel-where').innerText()).includes(rel.sec) && await page.locator('.rel-box li').count() === rel.n,
        '不正解のとき: 関係する教材の要点をその場で開ける', rel);
    } else ok(await page.locator('.rel-box').count() === 0, '不正解のとき: 対応する教材がない問題には何も出さない');
    await page.click('#quiz-next-btn');
    await finishQuiz(page, () => true);
    const rv = page.locator('.rv-lesson').first();
    if (rel) {
      ok((await rv.innerText()).includes(rel.sec), '結果の見直し: 関係する節の名前つきで「教材で確認」', await rv.innerText());
      await rv.click();
      await page.waitForSelector('#view-lesson .lesson-section.is-found');
      const jump = await page.evaluate(() => { const s = document.querySelector('#view-lesson .lesson-section.is-found'); return { h: s.querySelector('h3').textContent, top: Math.round(s.getBoundingClientRect().top) }; });
      ok(jump.h === rel.sec && jump.top >= 0 && jump.top < 200, '「教材で確認」: その節まで移動する', jump);
    }

    // 選択肢ごとのひとこと: 不正解の選択肢すべてに付き、正解には付かない。並べ替えても、選択肢と説明はずれない
    await page.evaluate(() => Quiz.start({ title: '確認', mode: 'practice', onBack() { App.goHome(); }, questions: [AP.allQuestions.find((q) => q.qid === 'security-280')] }));
    await page.waitForSelector('#view-quiz .choice');
    ok(await page.locator('#view-quiz .choice-note').count() === 0, '選択肢の説明: 答える前は出さない');
    await page.evaluate(() => window.scrollTo(0, 0));
    await answer(page, false);
    await settled(page);
    const after = await page.evaluate(() => {
      const src = AP.allQuestions.find((q) => q.qid === 'security-280'), notes = AP.choiceNotes['security-280'];
      const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
      return {
        rows: [...document.querySelectorAll('#view-quiz .choice')].map((b) => {
          const at = src.choices.indexOf(b.lastElementChild.firstChild.textContent), n = b.querySelector('.choice-note');
          return { at, got: n ? n.textContent : '', want: at === src.answer ? '' : notes[at] };
        }),
        head: Math.round(rect('.site-header').bottom), choices: Math.round(rect('#view-quiz .choices').top),
        next: Math.round(rect('#quiz-next-btn').bottom), nav: Math.round(rect('#main-nav').top), focus: document.activeElement.id,
      };
    });
    ok(after.rows.length === 4 && after.rows.every((r) => r.at >= 0 && r.got === r.want) && after.rows.filter((r) => r.got).length === 3,
      '選択肢の説明: 不正解の3つに、それぞれの説明が付く(正解には付かない)', after.rows);
    ok(after.choices >= after.head && after.choices < 300 && after.next < after.nav && after.focus === 'quiz-next-btn',
      '答えた直後: 選択肢の説明が画面に残り、「結果を見る」も下のタブに重ならずに押せる', after);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#view-quiz .review-item');
    ok(await page.evaluate(() => window.scrollY) === 0, '結果: 点数のある先頭から見せる');
    ok(/^選んだ「.+」は… .+/.test(await page.locator('#view-quiz .rv-why').innerText()), '結果の見直し: 選んだ選択肢がなぜ違うかを出す', await page.locator('#view-quiz .rv-why').innerText());
    // 解説を最後まで読んでから次へ進んでも、次の問題文が隠れない。高さの低いスマホでは、4つの選択肢まで見えるところに合わせる
    await page.setViewportSize({ width: 390, height: 664 });
    await page.evaluate(() => Quiz.start({ title: '確認', mode: 'practice', onBack() { App.goHome(); }, questions: ['security-280', 'security-280'].map((id) => AP.allQuestions.find((q) => q.qid === id)) }));
    await answer(page, false);
    await settled(page);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.click('#quiz-next-btn');
    const nextQ = await page.evaluate(() => {
      const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
      return { no: document.querySelector('#view-quiz .quiz-count').textContent, head: rect('.site-header').bottom, text: rect('#view-quiz .q-text').top, end: rect('#view-quiz .choices').bottom, nav: rect('#main-nav').top };
    });
    ok(nextQ.no.startsWith('2 /') && nextQ.text >= nextQ.head && nextQ.end <= nextQ.nav, '次の問題へ: 次の問題文と、4つの選択肢が画面に収まる', nextQ);
    await page.setViewportSize({ width: 390, height: 844 });
    // 単位の付いた数値の選択肢は、並べ替えずに小さい順で出す
    const orders = await page.evaluate(() => ['strategy-356', 'chk-basics-3-11', 'security-280'].map((id) => {
      const q = AP.allQuestions.find((x) => x.qid === id);
      return new Set(Array.from({ length: 30 }, () => Quiz.withShuffledChoices(q).choices.join('/'))).size;
    }));
    ok(orders[0] === 1 && orders[1] === 1 && orders[2] > 1, '選択肢の並び: 「円」「回目」などの付いた数値は小さい順のまま、文の選択肢は並べ替える', orders);
    // 計算問題: 「どこを間違えるとその値になるか」が式つきで付く。狭い画面でも、式は途中で改行しない
    await page.setViewportSize({ width: 360, height: 640 });
    await page.evaluate(() => Quiz.start({ title: '確認', mode: 'practice', onBack() { App.goHome(); }, questions: [AP.allQuestions.find((q) => q.qid === 'network-256')] }));
    await answer(page, false);
    const calc = await page.evaluate(() => ({
      rows: [...document.querySelectorAll('#view-quiz .choice')].map((b) => b.lastElementChild.innerText.replace(/\n+/g, ' / ')),
      lines: [...document.querySelectorAll('#view-quiz .choice-note .calc')].map((f) => Math.round(f.getBoundingClientRect().height / parseFloat(getComputedStyle(f).lineHeight))),
      over: document.documentElement.scrollWidth - window.innerWidth,
    }));
    ok(/^16秒 \/ 伝送効率の80%を考えない値/.test(calc.rows[0]) && calc.rows[1] === '20秒' && /^25秒 \/ .*\(24 ÷ 1\.5 ÷ 0\.8 ÷ 0\.8\)$/.test(calc.rows[2]) && /^32秒 \/ .+/.test(calc.rows[3]),
      '計算問題: 不正解の3つの値に、間違え方の説明が付く', calc);
    ok(calc.lines.length === 3 && calc.lines.every((n) => n === 1) && calc.over <= 0, '計算問題: 狭いスマホでも、説明の式が途中で改行されない', calc);
    await page.evaluate(() => Quiz.start({ title: '確認', mode: 'practice', onBack() { App.goHome(); }, questions: [AP.allQuestions.find((q) => q.qid === 'chk-computer-1-1')] }));
    await page.click('#view-quiz .choice:has-text("15ナノ秒")');
    ok(/正解/.test(await page.locator('#view-quiz .feedback').innerText()) && !/不正解/.test(await page.locator('#view-quiz .feedback').innerText()), '確認問題: 実効アクセス時間 10 × 0.9 + 60 × 0.1 は、15ナノ秒が正解になる');
    await page.setViewportSize({ width: 390, height: 844 });

    // 本物の過去問の得点(成績の記録欄・Udemyのカード)
    await page.click('#main-nav [data-nav="stats"]');
    await page.click('[data-tab="past"]');
    ok((await page.inputValue('#past-id')) === 'r07a', '過去問: まだ記録のない一番新しい回(令和7年秋)が選ばれている');
    ok(await page.locator('#pm-panel').count() === 0, '成績: 科目Bの欄は、分野を決めるか記録するまで出さない');
    await page.fill('#past-score', '52');
    await page.click('#past-form button[type="submit"]');
    ok(await page.locator('.past-row').count() === 1 && (await page.inputValue('#past-id')) === 'r07s', '過去問: 記録すると一覧に出て、次の回が選ばれる');
    await page.click('[data-tab="power"]');
    ok((await page.locator('.forecast-real').innerText()).includes('65点'), '過去問: 合格予測に本物の過去問の結果(52/80問 → 100点満点で65点)が出る');
    await page.evaluate(() => App.goHome());
    await page.click('#udemy-progress summary');
    await page.fill('input[data-past="r07s"]', '46');
    await page.locator('input[data-past="r07s"]').dispatchEvent('change');
    ok(await page.evaluate(() => Store.pastExams().map((r) => `${r.id}:${r.score}`).join()) === 'r07a:52,r07s:46', '過去問: Udemyのカードからも得点を記録できる');
    await page.click('#main-nav [data-nav="stats"]');
    await page.click('[data-tab="past"]');
    page.once('dialog', (d) => d.accept());
    await page.click('.past-del[data-del="r07a"]');
    ok(await page.locator('.past-row').count() === 1, '過去問: 記録を削除できる');

    // 暗記タブ: 公式集(絞り込み・隠して思い出す・ドリルへ)と要点まとめ
    await page.click('#main-nav [data-nav="cards"]');
    await page.click('[data-section="formulas"]');
    const allF = await page.locator('.formula-card').count();
    await page.click('[data-fpart="computer"]');
    const compF = await page.locator('.formula-card').count();
    ok(allF >= 20 && compF > 0 && compF < allF, '公式集: 分野で絞り込める', [allF, compF]);
    await page.click('#fc-quiz');
    ok(!(await page.locator('.fc-formula').first().isVisible()), '公式集: 「隠して思い出す」で公式が隠れる');
    await page.locator('.fc-reveal').first().click();
    ok(await page.locator('.fc-formula').first().isVisible() && !(await page.locator('.fc-formula').nth(1).isVisible()), '公式集: タップしたカードだけ公式が見える');
    await page.click('[data-drill="cache"]');
    ok((await page.locator('.drill-card .q-source').innerText()) === '実効アクセス時間' && (await page.locator('.drill-kinds > summary').innerText()).includes('実効アクセス時間'), '公式集: 「ドリルで練習」で同じ公式の計算ドリルが開く');
    await page.click('#main-nav [data-nav="cards"]');
    await page.click('[data-section="points"]');
    const total = parseInt(await page.locator('.pt-count').innerText(), 10);
    await page.fill('#pt-search', 'RAID');
    await page.waitForTimeout(400);
    const hit = parseInt(await page.locator('.pt-count').innerText(), 10);
    ok(total > 300 && hit > 0 && hit < 10 && await page.locator('#pt-print').count() === 1, '要点まとめ: 全POINTを検索でき、印刷ボタンがある', [total, hit]);
    ok(await page.evaluate(() => document.activeElement && document.activeElement.id) === 'pt-search', '要点まとめ: 絞り込み中も入力欄から外れない');
    ok(await overflow(page) <= 0, '暗記タブで横はみ出しなし');
    // 用語カードの向き: 意味 → 用語(説明の中に出てくる用語そのものは伏せる)
    await page.click('[data-section="cards"]');
    await page.click('[data-dir="def"]');
    const face = await page.evaluate(() => ({
      quiz: !!document.querySelector('.card-face.front .cf-quiz'), term: !!document.querySelector('.card-face.front .cf-term'),
      back: document.querySelector('.card-face.back .cf-term').textContent, pref: Store.pref('cardDir'),
      mask: Cards.maskDef({ term: 'RTO / RPO', def: 'RTOは復旧までの目標時間、RPOはどの時点のデータまで戻すかの目標。' }),
    }));
    ok(face.quiz && !face.term && face.back.length > 0 && face.pref === 'def', '用語カード(意味 → 用語): 表に説明、裏に用語。向きは設定として残る', face);
    ok(face.mask === '〇〇は復旧までの目標時間、〇〇はどの時点のデータまで戻すかの目標。', '用語カード(意味 → 用語): 説明の中の用語は伏せる', face.mask);
    await page.click('[data-dir="term"]');
    ok(await page.locator('.card-face.front .cf-term').count() === 1, '用語カード: 向きを「用語 → 意味」に戻せる');
    // 成績: 科目B(午後)の過去問の分野別の平均
    await page.evaluate(() => { Plan.setPmChosen(['db', 'nw', 'pm', 'sm']); Store.setPmExam('r07a-1', 70); Store.setPmExam('r07a-5', 40); });
    await page.click('#main-nav [data-nav="stats"]');
    await page.click('[data-tab="past"]');
    const pmText = (await page.locator('#pm-panel').innerText()).replace(/\s+/g, ' ');
    ok(pmText.includes('問1 情報セキュリティ') && pmText.includes('70%') && pmText.includes('全体の平均 55%') && pmText.includes('問10 サービスマネジメント'),
      '成績: 科目Bの過去問の分野別の平均を表示', pmText.slice(0, 200));
    // 科目Bの長文も、同じ欄にまとめる(問1は 70% と 90% の平均)
    await page.evaluate(() => { Store.setCaseResult('paper-sec1', 90, true); App.navigate('stats', 'past'); });
    const pmText2 = (await page.locator('#pm-panel').innerText()).replace(/\s+/g, ' ');
    ok(await overflow(page) <= 0, '成績(科目Bの欄あり)で横はみ出しなし');
    await page.click('[data-tab="power"]');
    ok(/問1 情報セキュリティ 80% 2問/.test(pmText2) && pmText2.includes('長文と過去問') && await page.locator('.stat-tile').nth(3).innerText().then((t) => t.includes('科目Bの長文 1/12')),
      '成績: 科目Bの長文の点数も、過去問と合わせて分野ごとに平均する', pmText2.slice(0, 200));
    await page.click('[data-tab="past"]');
    await page.click('#pm-open');
    const at = await page.evaluate(() => document.getElementById('pm-papers').getBoundingClientRect().top);
    ok(at >= 0 && at < 200 && await page.locator('#pm-past #pm-form').count() === 1, '成績の科目Bの欄から、科目Bの長文と過去問のところへ移動できる', at);

    // 追加ユニット(労働・取引の法律と標準化)は、Udemy順で法務(strategy-3)の次
    const order = await page.evaluate(() => Order.unitsOfPart('strategy').map((u) => u.id).join());
    ok(order === 'strategy-1,strategy-2,strategy-3,strategy-6,strategy-4,strategy-5', '追加ユニットは企業会計と法務の次に並ぶ', order);
    await page.evaluate(() => Course.openLesson('strategy-6'));
    ok(await page.locator('#view-lesson figure[data-art="work-style"]').count() === 1 && await overflow(page) <= 0, '追加ユニットの教材が図解つきで開き、横はみ出しなし');
    await ctx.close();
  }
  {
    const { ctx, page } = await newPage(browser, { width: 1366, height: 860 }, seeded(Date.now()), errors, 'case');
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    await page.evaluate(() => { App.navigate('practice'); Afternoon.start(AP.cases[0].id); });
    await page.waitForSelector('.case-layout .case-q');
    const lay = await page.evaluate(() => {
      const L = document.querySelector('.case-layout'), P = document.querySelector('.case-paper'), Q = document.querySelector('.case-q');
      return { cols: getComputedStyle(L).gridTemplateColumns.split(' ').length, sticky: getComputedStyle(P).position,
        side: Q.getBoundingClientRect().left > P.getBoundingClientRect().right, sw: document.documentElement.scrollWidth - innerWidth };
    });
    ok(lay.cols === 2 && lay.sticky === 'sticky' && lay.side && lay.sw <= 0, '午後演習(PC): 本文を左に固定し、設問を右に並べる', lay);
    await page.screenshot({ path: path.join(OUT, 'pc-case-2col.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    ok(await page.evaluate(() => getComputedStyle(document.querySelector('.case-layout')).display) === 'block', '午後演習(スマホ): 1列で表示');
    await ctx.close();
  }
  {
    // 午後演習の一覧: 分野ごとにまとめ、必須 → 選んだ分野 → (折りたたんだ)そのほかの分野 の順に並べる
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'case-menu');
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    await page.evaluate(() => { Plan.setPmChosen(['db', 'nw', 'pm', 'sm']); App.navigate('practice'); Afternoon.renderMenu(); });
    await page.waitForSelector('.case-group');
    const menu = () => page.evaluate(() => ({
      open: [...document.querySelectorAll('.case-group')].filter((s) => !s.closest('.case-others')).map((s) => s.dataset.group).join(),
      folded: [...document.querySelectorAll('.case-others .case-group')].map((s) => s.dataset.group).join(),
      othersOpen: !!(document.querySelector('.case-others') || {}).open,
      cards: document.querySelectorAll('.case-group [data-case]').length,
      total: AP.cases.length,
    }));
    const m1 = await menu();
    ok(m1.open === 'sec,nw,db,pm,sm' && m1.folded === 'st,algo,arch,emb,dev,audit' && !m1.othersOpen && m1.cards === m1.total,
      '午後演習の一覧: 必須 → 選んだ分野(問題番号の順)に分野ごとに並び、選んでいない分野は折りたたむ', m1);
    ok(/^問1 情報セキュリティ\(必須\)\s*\d+題・クリア 0$/.test((await page.locator('.case-group[data-group="sec"] .case-group-head').innerText()).replace(/\n/g, ' ')),
      '午後演習の一覧: 分野ごとに題数とクリアした数を表示', await page.locator('.case-group[data-group="sec"] .case-group-head').innerText());
    await page.click('.case-others > summary');
    await page.click('.case-group[data-group="st"] > summary');
    await page.click('.case-others [data-case="case-st2"]');
    await page.waitForSelector('.case-layout');
    await page.click('.case-crumb [data-back]');
    await page.waitForSelector('.case-group');
    ok((await menu()).othersOpen && await page.locator('.case-group[data-group="st"]').evaluate((x) => x.open), '午後演習の一覧: 開いた「選んでいない分野」は、演習から戻っても開いたまま');
    ok(await overflow(page) <= 0, '午後演習の一覧(スマホ): 横はみ出しなし');
    await page.evaluate(() => { Plan.setPmChosen([]); Afternoon.renderMenu(); });
    const m2 = await menu();
    ok(m2.folded === '' && m2.open.split(',').length === 11 && m2.cards === m2.total, '午後演習の一覧: 分野を選んでいなければ、全分野を問題番号の順に並べる', m2);
    // プログラム: スマホ幅で折り返した行の続きは、その行の書き出しより右から始まる(行頭に戻らない)
    await page.evaluate(() => Afternoon.start('case-algo3'));
    await page.waitForSelector('pre.case-code .cl');
    const code = await page.evaluate(() => {
      const pre = document.querySelector('pre.case-code');
      // 各行の、書き出し(行頭の空白の次の文字)の位置と、折り返した続きの位置
      const lines = [...pre.querySelectorAll('.cl')].map((el) => {
        const t = el.firstChild;
        const ind = t.textContent.match(/^ */)[0].length;
        const r = document.createRange();
        r.setStart(t, ind);
        r.setEnd(t, ind + 1);
        const textLeft = r.getBoundingClientRect().left;
        r.selectNodeContents(el);
        // 同じ行でも、書体の切り替わりで矩形が分かれるので、高さの近いものを1行にまとめ、行ごとの左端を取る
        const rows = [];
        [...r.getClientRects()].filter((x) => x.width > 0.5).sort((a, b) => a.top - b.top).forEach((x) => {
          const row = rows[rows.length - 1];
          if (row && x.top - row.top < 8) row.left = Math.min(row.left, x.left);
          else rows.push({ top: x.top, left: x.left });
        });
        return { text: t.textContent.trim(), textLeft, cont: rows.slice(1).map((x) => x.left) };
      });
      const wrapped = lines.filter((l) => l.cont.length);
      const at = (s) => lines.find((l) => l.text.startsWith(s)).textLeft;
      // 字下げ1段の幅。折り返した続きは、次の段の中身(1段下げた行)とも重ならないこと
      const step = at('if (') - at('for (');
      return {
        same: pre.innerText === AP.cases.find((c) => c.id === 'case-algo3').text.find((t) => t.includes('\n')),
        wrapped: wrapped.length,
        hanging: step > 0 && wrapped.every((l) => l.cont.every((x) => x > l.textLeft + step + 1)),
        nested: at('if (') > at('for (') && at('for (') > at('○'),
        sw: pre.scrollWidth - pre.clientWidth,
      };
    });
    ok(code.same && code.wrapped >= 1 && code.hanging && code.nested && code.sw <= 0,
      '午後演習のプログラム(スマホ): 折り返した続きは、その行の書き出しより右から始まり、字下げと文字はそのまま', code);
    await page.screenshot({ path: path.join(OUT, 'sp-case-code-wrap.png') });
    // 答えた直後: 選択肢と解説の始まりが画面に残り、「次の設問へ」は下のタブのすぐ上で押せる
    await page.locator('.case-q .choice').first().click();
    await settled(page);
    const caseAt = await page.evaluate(() => {
      const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
      return { head: Math.round(rect('.site-header').bottom), choices: Math.round(rect('.case-q .choices').top), fb: Math.round(rect('#case-feedback .feedback-head').top),
        next: Math.round(rect('#case-next').bottom), nav: Math.round(rect('#main-nav').top), focus: document.activeElement.id };
    });
    ok(caseAt.choices >= caseAt.head && caseAt.fb < caseAt.next && caseAt.next < caseAt.nav && caseAt.focus === 'case-next',
      '午後演習(スマホ): 答えた直後に、選択肢と正誤が画面に残り、「次の設問へ」も押せる', caseAt);
    await ctx.close();
  }
  {
    // 午後演習: 経過時間(アプリを離れている間は止める)、結果の内訳・見直し・次の演習。模試タブの科目B、成績・実践タブの集計
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'case-result');
    await page.clock.install({ time: new Date('2027-02-20T09:00:00') });
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    await page.clock.pauseAt(new Date('2027-02-20T09:01:00')); // ここから先は runFor で進めた分だけ時間がたつ
    await page.evaluate(() => { Plan.setPmChosen(['db', 'nw', 'pm', 'sm']); App.navigate('practice'); Afternoon.start('case-nw'); });
    await page.waitForSelector('#case-timer');
    await page.clock.runFor(65 * 1000);
    const t1 = await page.locator('#case-timer').innerText();
    const setHidden = (h) => page.evaluate((v) => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
    await setHidden(true);
    await page.clock.runFor(10 * 60 * 1000);
    await setHidden(false);
    await page.clock.runFor(2 * 1000);
    const t2 = await page.locator('#case-timer').innerText();
    ok(t1 === '経過 1:05' && t2 === '経過 1:07', '午後演習: 経過時間を表示し、アプリを離れている間は止める', { t1, t2 });
    // 設問2だけ外し、記述式は「一部できた(△)」で終える。答えるたびに、選択肢ごとの説明も控えておく
    const caseNotes = [];
    for (let n = 0; n < 30 && !(await page.locator('#view-practice .quiz-result').count()); n++) {
      if (await page.locator('#case-next').count()) { await page.click('#case-next'); continue; }
      if (await page.locator('#view-practice .choice:not([disabled])').count()) {
        caseNotes.push(await page.evaluate(() => {
          const qi = Number(document.querySelector('.case-q .q-source').textContent.match(/設問 (\d+)/)[1]) - 1;
          const src = AP.cases.find((c) => c.id === 'case-nw').questions[qi];
          const right = src.choices[src.answer];
          const btns = [...document.querySelectorAll('#view-practice .choice')];
          const before = document.querySelectorAll('#view-practice .choice-note').length;
          (qi === 1 ? btns.find((b) => b.lastElementChild.textContent !== right) : btns.find((b) => b.lastElementChild.textContent === right)).click();
          return { qi, before, rows: [...document.querySelectorAll('#view-practice .choice')].map((b) => {
            const at = src.choices.indexOf(b.lastElementChild.firstChild.textContent), n = b.querySelector('.choice-note');
            return { at, got: n ? n.textContent : '', want: at === src.answer ? '' : AP.choiceNotes[`case-nw-${qi}`][at] };
          }) };
        }));
        continue;
      }
      if (await page.locator('#write-reveal').count()) { await page.fill('#write-input', 'DHCPサーバを各部門に置く'); await page.click('#write-reveal'); continue; }
      await page.locator('#view-practice .grade-btn.mid').click();
    }
    const res = await page.evaluate(() => ({
      marks: document.querySelector('.cb-marks').textContent,
      spent: document.getElementById('case-spent').textContent,
      review: [...document.querySelectorAll('.review-item .rv-meta')].map((x) => x.textContent.trim()),
      mine: (document.querySelector('.review-item .rv-mine') || {}).textContent,
      why: [...document.querySelectorAll('.review-item .rv-why')].map((x) => x.textContent),
      first: document.querySelector('.quiz-result .btn-row .btn').id,
      next: (document.getElementById('case-next-case') || { dataset: {} }).dataset.next,
      sw: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    ok(res.marks === '○×○○○△' && res.spent === '1分7秒', '午後演習の結果: 設問ごとの○×△と、かかった時間(離れていた時間は除く)', res);
    ok(res.review.join('|') === '設問2 ・ ×|設問6 ・ 記述式 ・ △' && res.mine === '自分の解答: DHCPサーバを各部門に置く',
      '午後演習の結果: ×と△の設問を見直しに並べ、記述式は自分の解答も残す', res);
    ok(caseNotes.length === 5 && caseNotes.every((q) => q.before === 0 && q.rows.length === 4 && q.rows.every((r) => r.at >= 0 && r.got === r.want) && q.rows.filter((r) => r.got).length === 3),
      '午後演習: 答えると、不正解の3つの選択肢に、本文に沿った説明が付く(答える前と、正解には付かない)', caseNotes);
    ok(res.why.length === 1 && /^選んだ「(30|64|126)台」は… .+/.test(res.why[0]), '午後演習の結果: 外した設問の見直しに、選んだ選択肢がなぜ違うかを出す', res.why);
    ok(res.first === 'case-next-case' && /^case-sec/.test(res.next || '') && res.sw <= 0, '午後演習の結果: クリアしたら「次の演習へ」(必須のセキュリティから)', res);
    await page.click('#case-next-case');
    await page.waitForSelector('#case-timer');
    ok((await page.locator('.case-crumb').innerText()).includes(await page.evaluate((id) => AP.cases.find((c) => c.id === id).title, res.next)) &&
      await page.locator('#case-timer').innerText() === '経過 0:00', '午後演習: 「次の演習へ」で次の演習を始め、時間は0から計り直す');
    // 模試タブ: 科目Bの模試(IPAの過去問1回分)。まだ1問も記録していない新しい回をすすめる
    await page.evaluate(() => { Store.setPmExam('r07a-1', 70); App.navigate('exam'); });
    const examB = await page.locator('#exam-b .exam-b-next').innerText();
    ok(examB.includes('令和7年度 春期') && examB.includes('問1・問5・問6・問9・問10'), '模試タブ: 科目Bの模試に、まだ記録していない回と解く問題を示す', examB);
    await page.click('#exam-b-open');
    await page.waitForSelector('#pm-past');
    const pmTop = await page.evaluate(() => document.getElementById('pm-past').getBoundingClientRect().top);
    ok(pmTop >= 0 && pmTop < 200, '模試タブ: 科目Bの模試から、午後の過去問の記録欄へ移る', pmTop);
    // 成績タブ: 4つの集計(午後演習のクリア数を含む)が2列にそろう
    await page.click('#main-nav [data-nav="stats"]');
    const tiles = await page.locator('.stat-tile .st-label').allInnerTexts();
    const caseTile = await page.locator('.stat-tile').nth(3).innerText();
    ok(tiles.length === 4 && /午後演習のクリア\s*1\s*\/\s*46題/.test(caseTile.replace(/\n/g, ' ')), '成績タブ: 午後演習のクリア数を集計に表示', { tiles, caseTile });
    // 実践タブ: 午後演習の説明は収録している題数に合わせる
    await page.click('#main-nav [data-nav="practice"]');
    const desc = await page.locator('[data-go="afternoon"] .pc-desc').innerText();
    const have = await page.evaluate(() => ({ cases: AP.cases.length, papers: AP.papers.length, fields: AP.pmFields.length }));
    ok(desc.includes(`演習${have.cases}題`) && desc.includes(`「科目Bの長文」${have.papers}問`) && desc.includes(`全${have.fields}分野`),
      '実践タブ: 午後演習の説明が、収録している題数と合っている', desc);
    await ctx.close();
  }
  {
    // 模試タブ: 分野をまだ選んでいなければ、科目Bの模試の欄から分野の選択へ
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'exam-b-none');
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    await page.click('#main-nav [data-nav="exam"]');
    ok((await page.locator('#exam-b-open').innerText()).includes('解く分野を選ぶ'), '模試タブ: 分野を選んでいなければ、まず分野を選ぶよう案内する');
    await page.click('#exam-b-open');
    await page.waitForSelector('#pm-fields');
    ok(await overflow(page) <= 0, '模試タブ → 分野の選択: 横はみ出しなし');
    await ctx.close();
  }
  });

  // ---- F. 端末間の同期: 未設定時のファイル移行、PCとスマホの自動同期(偽のFirebase) ----
  await section('F', async () => {
  {
    // 未設定: 雲アイコンのパネルに設定の案内と「記録を送る/読み込む」
    const a = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'sync-off');
    await a.page.goto(BASE);
    await a.page.waitForSelector('.today-card');
    await a.page.click('#sync-btn');
    ok(await a.page.locator('#sync-panel a[href*="SYNC-SETUP"]').count() === 1 && await a.page.locator('#sync-send').count() === 1,
      '未設定: 設定のしかたと「この端末の記録を送る」を表示');
    const box = await a.page.locator('#sync-panel').boundingBox();
    ok(box && box.x >= 0 && box.x + box.width <= 390, 'スマホ: 同期パネルが画面内に収まる', box);
    const [dl] = await Promise.all([a.page.waitForEvent('download'), a.page.click('#sync-send')]);
    const file = path.join(OUT, 'sync-transfer.json');
    await dl.saveAs(file);
    const sent = JSON.parse(fs.readFileSync(file, 'utf8'));
    ok(sent.units && sent.units['basics-1'] && sent.units['basics-1'].cleared, '記録を送る: 学習記録のファイルができる(共有できない環境では保存)');
    const b = await newPage(browser, { width: 1100, height: 900 }, null, errors, 'sync-recv');
    await b.page.goto(BASE);
    await b.page.waitForSelector('.today-card');
    await b.page.click('#sync-btn');
    await b.page.setInputFiles('#sync-file', file);
    await b.page.waitForSelector('#sync-panel .sync-msg');
    ok(await b.page.evaluate(() => Store.isUnitCleared('basics-1')) && (await b.page.locator('#sync-panel .sync-msg').innerText()).includes('まとめ'),
      '受け取った記録を読み込む: もう一方の端末の記録が統合される');
    await a.ctx.close();
    await b.ctx.close();
  }
  {
    const cloud = fakeCloud();
    const now = Date.now();
    const device = async (tag, vp, st) => {
      const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true, serviceWorkers: 'block' });
      await cloud.attach(ctx);
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(`${tag}: ${e}`));
      await page.addInitScript((x) => { if (!localStorage.getItem('ap-study-v1')) localStorage.setItem('ap-study-v1', JSON.stringify(x)); }, st);
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      return { ctx, page };
    };
    const login = async (page) => {
      await page.click('#sync-btn');
      await page.click('#sync-in');
      await page.waitForSelector('#sync-btn.is-on');
    };
    const until = async (page, fn, arg, ms = 8000) => {
      try { await page.waitForFunction(fn, arg, { timeout: ms }); return true; } catch (e) { return false; }
    };
    const total = (page) => page.evaluate(() => {
      const st = JSON.parse(localStorage.getItem('ap-study-v1'));
      return Object.values(st.counters).reduce((n, c) => n + Object.values(c.answers || {}).reduce((m, x) => m + x.t, 0), 0);
    });
    // PC: 10ユニット・過去問1回・Udemy §2〜3。スマホ: 別に dev-1 と §4、学習開始日は今日(初めて開いた日)
    const pcState = seeded(now);
    pcState.pastExams = { r07a: { score: 52, total: 80, at: now - DAY } };
    pcState.prefs.udemyWatched = { 2: now - 3 * DAY, 3: now - 2 * DAY };
    pcState.prefs.examDate = '2027-02-06';
    const phoneState = {
      v: 2, deviceId: 'dphone', units: { 'dev-1': { cleared: true, best: 6, total: 6, at: now - DAY, clearedAt: now - DAY } },
      counters: { dphone: { answers: { dev: { c: 8, t: 10 } }, reasons: {}, days: { [ymd(now - DAY)]: 10 }, acts: {} } },
      prefs: { udemyWatched: { 4: now - DAY } }, prefsAt: now - DAY, prefsTs: { udemyWatched: now - DAY },
    };
    const pc = await device('sync-pc', { width: 1100, height: 900 }, pcState);
    const sp = await device('sync-sp', { width: 390, height: 844 }, phoneState);
    await login(pc.page);
    ok(cloud.docs.has('users/u1'), '同期: PCでログインすると、記録がクラウドに保存される');
    await login(sp.page);
    const spView = await sp.page.evaluate(() => ({
      basics: Store.isUnitCleared('basics-1'), dev: Store.isUnitCleared('dev-1'), watched: Object.keys(Order.watched()).sort().join(),
      past: Store.pastExams().map((r) => r.id).join(), start: Store.pref('planStart'), exam: Store.pref('examDate'),
    }));
    ok(spView.basics && spView.dev && spView.watched === '2,3,4' && spView.past === 'r07a' && spView.exam === '2027-02-06',
      '同期: スマホでログインすると、PCの記録と1つにまとまる', spView);
    ok(spView.start === pcState.prefs.planStart, '同期: 学習開始日は早い方(PCで始めた日)が残る', spView.start);
    ok(await until(pc.page, () => Store.isUnitCleared('dev-1') && !!Order.watched()[4]), '同期: スマホの記録がPCにも届く');
    ok(await total(pc.page) === 100 && await total(sp.page) === 100, '同期: 解答数は2台の合計(二重に数えない)', [await total(pc.page), await total(sp.page)]);
    // スマホでUdemy §5をチェック → PCに届く。PCで §3 を外す → スマホでも外れて、戻らない
    await sp.page.click('#sync-btn');
    await sp.page.evaluate(() => App.goHome());
    await sp.page.click('#udemy-progress summary');
    await sp.page.check('#udemy-progress input[data-sec="5"]');
    ok(await until(pc.page, () => !!Order.watched()[5]), '同期: スマホでのチェックがPCに届く');
    await pc.page.evaluate(() => Order.setWatched(3, false));
    ok(await until(sp.page, () => !Order.watched()[3]), '同期: PCでチェックを外すと、スマホでも外れる');
    ok(await until(sp.page, () => { const cb = document.querySelector('#udemy-progress input[data-sec="3"]'); return cb && !cb.checked; }),
      '同期: 受け取った変更が、開いている画面にもすぐ反映される');
    await sp.page.waitForTimeout(2500);
    ok(await sp.page.evaluate(() => !Order.watched()[3]) && await pc.page.evaluate(() => !Order.watched()[3]), '同期: 外したチェックが同期で復活しない');
    // 2台で同時に記録しても、どちらも残る(上書きで消えない)
    await Promise.all([
      pc.page.evaluate(() => Store.setPastExam('r07s', 50)),
      sp.page.evaluate(() => Store.setPastExam('r06a', 55)),
    ]);
    const both = () => ['r07a', 'r06a', 'r07s'].every((id) => Store.pastExams().some((r) => r.id === id));
    ok(await until(pc.page, both) && await until(sp.page, both), '同期: 2台で同時に記録しても両方とも残る');
    const cloudPast = Object.keys(cloud.docs.get('users/u1').data.state.pastExams).sort().join();
    ok(cloudPast === 'r06a,r07a,r07s', '同期: クラウドの記録にも両方が入っている', cloudPast);
    ok(cloud.problems.length === 0, '同期: Firestoreに保存できない形(入れ子の配列・undefined・1MB超)がない', cloud.problems.slice(0, 5));
    const w1 = cloud.writes();
    await pc.page.waitForTimeout(3000);
    ok(cloud.writes() === w1 && w1 < 40, '同期: 変更がないときは書き込みが止まる(端末どうしで送り合い続けない)', [w1, cloud.writes()]);
    // 1問答えたときに送るのは、変わったところだけ(記録全体を送るのは、はじめの1回だけ)
    const s1 = cloud.sent(), n1 = cloud.whole();
    const has = (qid) => ((cloud.docs.get('users/u1').data.state.srs || {})[qid] || {}).reps === 1;
    await pc.page.evaluate(() => { const q = AP.questions[7]; Store.recordAnswer(q.partId, true); Store.markWrong(q.qid, false); Store.srsReview(q.qid, true); Store.studyTick(); });
    const q7 = await pc.page.evaluate(() => AP.questions[7].qid);
    ok(await until(sp.page, (id) => (Store.srsState(id) || {}).reps === 1, q7) && has(q7), '同期: 1問答えると、クラウドともう1台に届く');
    ok(cloud.whole() === n1 && cloud.sent() - s1 < 3000, '同期: 送るのは変わったところだけで、記録全体は送り直さない', [cloud.whole(), n1, cloud.sent() - s1]);
    // 答えてすぐに画面を離れても、待たずに送る
    const t0 = Date.now();
    await pc.page.evaluate(() => { const q = AP.questions[8]; Store.srsReview(q.qid, true); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
    const q8 = await pc.page.evaluate(() => AP.questions[8].qid);
    while (!has(q8) && Date.now() - t0 < 5000) await pc.page.waitForTimeout(30);
    ok(has(q8) && Date.now() - t0 < 1200, '同期: 答えてすぐに画面を離れても、待たずに送る', Date.now() - t0);
    await pc.page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    // 学習時間: 読んでいる間は送らず、画面を離れるときに送る。届いた側は、開いている画面を描き直さない
    await pc.page.waitForTimeout(2500);
    const w2 = cloud.writes();
    await sp.page.evaluate(() => { document.querySelector('#view-home').dataset.mark = '1'; document.querySelector('.today-card').dataset.mark = '1'; });
    await pc.page.evaluate(() => Store.addStudy({ [`${Store.today()}|read`]: 600, 'u:basics-1': 600 }));
    await pc.page.waitForTimeout(2500);
    ok(cloud.writes() === w2, '同期(学習時間): 読んでいる間は、時間だけを何度も送らない', [w2, cloud.writes()]);
    await pc.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
    ok(await until(sp.page, () => Study.today() >= 600), '同期(学習時間): 画面を離れると、もう1台に届く');
    ok(await sp.page.evaluate(() => document.querySelector('.today-card').dataset.mark === '1'), '同期(学習時間): 時間が届いただけなら、開いている画面を描き直さない');
    await pc.page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    await sp.page.click('#sync-btn');
    ok((await sp.page.locator('#sync-panel').innerText()).includes('tester@example.com'), '同期中はアカウントと状態を表示');
    await sp.page.screenshot({ path: path.join(OUT, 'sp-sync-on.png') });
    await sp.page.click('#sync-btn');

    // 間違い直しノート: PCで付けた印が、ノートを開いているスマホにすぐ出る。2台で別々に付けた印は両方残り、得点も合う
    await sp.page.evaluate(() => PastNote.open('r05s'));
    await pc.page.evaluate(() => { Store.setPastMark('r05s', 12, 'w'); Store.setPastMark('r05s', 40, 'w'); });
    ok(await until(sp.page, () => document.querySelectorAll('.pn-cell.is-w').length === 2), '同期: PCで付けた間違いの印が、ノートを開いているスマホにすぐ出る');
    await Promise.all([
      pc.page.evaluate(() => Store.setPastMark('r05s', 61, 'w')),
      sp.page.click('.pn-cell[data-no="5"]'),
    ]);
    const four = () => Store.pastNote('r05s').missed === 4 && Store.pastExams().find((r) => r.id === 'r05s').score === 76;
    ok(await until(pc.page, four) && await until(sp.page, four), '同期: 2台で別々に付けた印は両方とも残り、得点(80 − 4)も合う',
      [await pc.page.evaluate(() => Store.pastNote('r05s').missed), await sp.page.evaluate(() => Store.pastNote('r05s').missed)]);
    ok(cloud.problems.length === 0, '同期: ノートも、Firestoreに保存できる形になっている', cloud.problems.slice(0, 5));

    // すべてリセット(同期中): PCで消すと、クラウドとスマホの記録も消え、同期で復活しない
    await pc.page.click('#main-nav [data-nav="stats"]');
    await pc.page.click('[data-tab="log"]');
    let asked = '';
    pc.page.once('dialog', (d) => { asked = d.message(); d.accept(); });
    await pc.page.click('#reset-all');
    ok(asked.includes('ほかの端末の記録も消えます'), 'リセット(同期中): ほかの端末の記録も消えることを確認してから実行する', asked);
    const emptyNow = () => Object.keys(Store.snapshot().units).length === 0 && Store.pastExams().length === 0 && Store.pastNoteIds().length === 0;
    ok(await until(pc.page, emptyNow) && await until(sp.page, emptyNow), 'リセット(同期中): PCで消すと、スマホの記録も消える');
    await pc.page.waitForTimeout(3000);
    const cloudState = cloud.docs.get('users/u1').data.state;
    ok(Object.keys(cloudState.units || {}).length === 0 && await pc.page.evaluate(emptyNow) && await sp.page.evaluate(emptyNow),
      'リセット(同期中): しばらくたっても、同期で記録が復活しない', Object.keys(cloudState.units || {}));
    ok(await sp.page.locator('#sync-panel').isVisible() && (await sp.page.locator('#sync-panel').innerText()).includes('ほかの端末で「すべてリセット」が行われた'),
      'リセット(同期中): 消えた側の端末では、パネルが開いて理由を表示');
    // リセットのあとに学習した記録は、これまでどおり同期される
    await sp.page.evaluate(() => Store.setPastExam('r05a', 44));
    ok(await until(pc.page, () => Store.pastExams().some((r) => r.id === 'r05a')), 'リセット後: 新しい記録はこれまでどおり同期される');
    // 初めてログインする端末の記録は、リセット済みのアカウントでも消えずにまとまる
    const tabState = Object.assign({}, phoneState, { deviceId: 'dtab', counters: { dtab: phoneState.counters.dphone } });
    const tab = await device('sync-tab', { width: 820, height: 1000 }, tabState);
    await login(tab.page);
    const tabView = await tab.page.evaluate(() => ({ dev: Store.isUnitCleared('dev-1'), past: Store.pastExams().map((r) => r.id).join() }));
    ok(tabView.dev && tabView.past === 'r05a', '初めてログインする端末: 手元の記録は消えず、クラウドの記録とまとまる', tabView);
    ok(await until(pc.page, () => Store.isUnitCleared('dev-1')), '初めてログインした端末の記録が、ほかの端末にも届く');
    await tab.ctx.close();
    await pc.ctx.close();
    await sp.ctx.close();
  }
  });

  // ---- L. 端末間の同期がうまくいかないとき(偽のFirebase)。Fと分けて、同時に実行できるようにしている ----
  // ===== L・Q. 同期の失敗と食い違い: 自動でやり直す・つなぎ直す(L)。古い画面や新しい版との食い違いで記録を消さない(Q) =====
  // 待ち時間の長いテストなので、並べて実行できるように2つの区分に分けている。どちらも、ログイン済みの2台から始める
  const syncPair = async () => {
    const cloud = fakeCloud();
    const now = Date.now();
    const device = async (tag, vp, st) => {
      const ctx = await browser.newContext({ viewport: vp, serviceWorkers: 'block' });
      await cloud.attach(ctx);
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(`${tag}: ${e}`));
      await page.addInitScript((x) => { if (!localStorage.getItem('ap-study-v1')) localStorage.setItem('ap-study-v1', JSON.stringify(x)); }, st);
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      await page.click('#sync-btn');
      await page.click('#sync-in');
      await page.waitForSelector('#sync-btn.is-on');
      await page.click('#sync-btn');
      return { ctx, page };
    };
    const until = async (page, fn, arg, ms = 8000) => {
      try { await page.waitForFunction(fn, arg, { timeout: ms }); return true; } catch (e) { return false; }
    };
    const warned = () => document.getElementById('sync-btn').classList.contains('is-warn');
    const calm = () => !document.getElementById('sync-btn').classList.contains('is-warn');
    const has = (id) => Store.pastExams().some((r) => r.id === id);
    const panel = async (page) => {
      await page.click('#sync-btn');
      const t = await page.locator('#sync-panel').innerText();
      await page.click('#sync-btn');
      return t;
    };
    const notes = () => { const d = cloud.docs.get('users/u1'); return d && d.data.state.pastNotes ? Object.keys(d.data.state.pastNotes.r05a || {}).length : 0; };
    // 古い画面(ノートを知らない版)が書き込んだことにする: ノートの記録が消える
    const dropNotes = () => {
      const d = JSON.parse(JSON.stringify(cloud.docs.get('users/u1').data));
      delete d.state.pastNotes;
      delete d.dataVersion;
      d.writer = 'dold';
      return d;
    };
    const pc = await device('heal-pc', { width: 1100, height: 900 }, seeded(now));
    const sp = await device('heal-sp', { width: 390, height: 844 }, { v: 2, deviceId: 'dheal', counters: {}, prefs: {}, prefsAt: 1 });
    await pc.page.waitForTimeout(2000);
    const done = async () => {
      ok(cloud.problems.length === 0, '同期の失敗のテスト: Firestoreに保存できない形がない', cloud.problems.slice(0, 5));
      await pc.ctx.close();
      await sp.ctx.close();
    };
    return { cloud, now, pc, sp, until, warned, calm, has, panel, notes, dropNotes, done };
  };
  await section('L', async () => {
  {
    const { cloud, now, pc, sp, until, warned, calm, has, panel, done } = await syncPair();

    // 本番レベル演習・午後演習の記録が両方の端末にあっても保存できる(2台の記録をまとめると undefined が入り、保存できなくなっていた)
    // 模試の記録(1問ごとの答え・時間・印)も、2台で受けた分がまとまる
    const mock = () => MockLog.save({ total: 2, score: 1, timeUp: false }, { questions: [Quiz.withShuffledChoices(AP.questions[0]), AP.questions[1]], answers: [{ picked: 0 }, undefined], times: [61000, 2000], flags: [1] }, { minutes: 38 });
    await pc.page.evaluate(() => { Store.setPartExamResult('basics', 70, true); Store.setCaseResult('case-algo', 50, false); });
    const mockAt = [await pc.page.evaluate(mock)];
    await pc.page.waitForTimeout(2500);
    await sp.page.evaluate(() => { Store.setPartExamResult('basics', 65, true); Store.setCaseResult('case-algo', 40, false); });
    mockAt.push(await sp.page.evaluate(mock));
    await sp.page.waitForTimeout(3000);
    const spErr = await sp.page.evaluate(warned) ? await panel(sp.page) : '';
    const cloudSt = cloud.docs.get('users/u1').data.state;
    ok(!spErr && cloudSt.partExams.basics.best === 70 && cloudSt.cases['case-algo'].best === 50 && cloudSt.partExams.basics.at > now,
      '同期: 本番レベル演習・午後演習の記録が2台にあっても、まとめて保存できる', spErr.replace(/\s+/g, ' ').slice(0, 160));
    ok(await until(pc.page, () => (Store.partExamState('basics') || {}).best === 70 && !document.getElementById('sync-btn').classList.contains('is-warn')),
      '同期: まとめた演習の記録が、もう一方の端末にも届く');
    ok(await until(pc.page, (at) => at.every((t) => (Store.mock(t) || {}).p) && Store.mocks().length === at.length, mockAt), '同期: 模試の記録が2台分まとまり、1問ごとの見直しをどちらの端末でも開ける', await pc.page.evaluate(() => Store.mocks()));

    cloud.failNext('unavailable');
    await pc.page.evaluate(() => Store.setPastExam('r07a', 50));
    ok(await until(pc.page, warned), '同期の失敗: 保存できなかったときは、雲のアイコンに印が付く');
    await pc.page.click('#sync-btn');
    await pc.page.locator('#sync-panel').screenshot({ path: path.join(OUT, 'pc-sync-retry.png') });
    const t1 = await pc.page.locator('#sync-panel').innerText();
    await pc.page.click('#sync-btn');
    ok(t1.includes('保存できませんでした') && t1.includes('自動でやり直します') && t1.includes('unavailable'), '同期の失敗: パネルに理由と、自動でやり直すことを表示', t1);
    ok(await until(sp.page, has, 'r07a', 15000) && await until(pc.page, calm), '同期の失敗: 何もしなくても、自動でやり直して、ほかの端末に届く');

    cloud.failNext('failed-precondition');
    await pc.page.evaluate(() => Store.setPastExam('r07s', 45));
    await until(pc.page, warned);
    const t2 = await panel(pc.page);
    ok(t2.includes('ぶつかりました') && !t2.includes('まだ作られていません'), '同期の失敗: 書き込みがぶつかったときは、その旨を表示する(データベースがないとは言わない)', t2);
    ok(await until(sp.page, has, 'r07s', 15000), '同期の失敗: ぶつかっても、自動でやり直して届く');

    await cloud.breakListeners('unavailable');
    ok(await until(sp.page, warned) && (await panel(sp.page)).includes('受信が止まりました'), '受信が止まると、雲のアイコンに印が付き、パネルに理由を表示');
    await pc.page.evaluate(() => Store.setPastExam('r06s', 40));
    ok(await until(sp.page, has, 'r06s', 15000) && await until(sp.page, calm), '受信が止まっても、自動でつなぎ直して、ほかの端末の記録が届く');
    await done();
  }
  });
  await section('Q', async () => {
  {
    const { cloud, pc, sp, until, warned, calm, has, panel, notes, dropNotes, done } = await syncPair();
    await pc.page.evaluate(() => { [3, 12].forEach((n) => Store.setPastMark('r05a', n, 'w')); });
    await pc.page.waitForTimeout(2500);
    ok(notes() === 2, '(準備)ノートの印がクラウドに届く', notes());
    cloud.put('users/u1', dropNotes());
    await pc.page.waitForTimeout(3500);
    ok(notes() === 2, '古い画面がノートの記録を消して書き込んでも、記録をもつ端末がクラウドに戻す', notes());

    for (let i = 0; i < 7; i++) { cloud.put('users/u1', dropNotes()); await pc.page.waitForTimeout(2200); }
    const w5 = cloud.writes();
    await pc.page.waitForTimeout(4000);
    ok(cloud.writes() === w5, '食い違いが続いても、端末どうしで書き込み合い続けない(戻す回数に上限)', [w5, cloud.writes()]);
    ok(await pc.page.evaluate(warned) && (await panel(pc.page)).includes('食い違いが続いています'), '食い違いが続くときは、印を付けて、ほかの端末の画面の再読み込みを案内する');
    await pc.page.click('#sync-btn');
    await pc.page.click('#sync-now');
    await pc.page.click('#sync-btn');
    ok(await until(pc.page, calm) && await until(pc.page, () => true) && notes() === 2, '「今すぐ同期」で、この端末の記録を送り直せる', notes());
    ok(await until(sp.page, calm), 'ほかの端末の印も、記録が一致すると消える');

    const future = JSON.parse(JSON.stringify(cloud.docs.get('users/u1').data));
    future.dataVersion = 99;
    future.writer = 'dfuture';
    future.state.futureField = { x: 1 };
    cloud.put('users/u1', future);
    ok(await until(pc.page, warned) && await until(sp.page, warned), '新しい版で書かれた記録を見つけると、雲のアイコンに印が付く');
    await pc.page.click('#sync-btn');
    const t6 = await pc.page.locator('#sync-panel').innerText();
    ok(t6.includes('新しいバージョン') && await pc.page.locator('#sync-reload').count() === 1, '新しい版の記録を見つけると、この画面の再読み込みを案内する', t6);
    await pc.page.click('#sync-btn');
    const w6 = cloud.writes();
    await pc.page.evaluate(() => Store.setPastExam('r04a', 44));
    await pc.page.waitForTimeout(3000);
    ok(cloud.writes() === w6 && cloud.docs.get('users/u1').data.state.futureField, '新しい版の記録があるときは、古い画面から書き込まない(新しい項目を消さない)');
    ok(await pc.page.evaluate(has, 'r04a'), 'そのあいだの学習も、この端末には残っている');
    await pc.page.screenshot({ path: path.join(OUT, 'pc-sync-newer.png') });
    await done();
  }
  {
    // 同期の準備に失敗(広告ブロックや通信でFirebaseを読み込めない)→ 理由を表示し、もう一度試せる
    const cloud = fakeCloud();
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await cloud.attach(ctx);
    let block = true;
    await ctx.route('https://www.gstatic.com/firebasejs/**', (r) => (block ? r.abort() : r.fallback()));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`sync-sdk: ${e}`));
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    ok(await page.waitForSelector('#sync-btn.is-warn', { timeout: 8000 }).then(() => true).catch(() => false), '同期の準備に失敗すると、雲のアイコンに印が付く');
    await page.click('#sync-btn');
    ok((await page.locator('#sync-panel').innerText()).includes('準備ができませんでした') && await page.locator('#sync-retry').count() === 1,
      '同期の準備に失敗すると、理由と「もう一度試す」を表示');
    await page.screenshot({ path: path.join(OUT, 'sp-sync-sdk-error.png') });
    block = false;
    await page.click('#sync-retry');
    ok(await page.waitForSelector('#sync-in', { timeout: 8000 }).then(() => true).catch(() => false)
      && await page.evaluate(() => !document.getElementById('sync-btn').classList.contains('is-warn')), '「もう一度試す」で準備をやり直し、ログインできる状態になる');
    await ctx.close();
  }
  });

  // ---- H. 過去問の間違い直しノート: 印 → 得点の自動記録 → 分野別の内訳 → 解き直し → 今日のメニュー ----
  await section('H', async () => {
  for (const [name, vp] of VPS) {
    const now = new Date('2026-12-20T10:00:00+09:00').getTime();
    const { ctx, page } = await newPage(browser, vp, seeded(now), errors, `note-${name}`);
    await page.clock.setFixedTime(new Date(now));
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    await page.click('#main-nav [data-nav="stats"]');
    await page.click('[data-tab="past"]');
    await page.click('#past-note-open');
    await page.waitForSelector('.pn-wrap');
    ok((await page.inputValue('#pn-exam')) === 'r07a' && await page.locator('.pn-cell').count() === 80, `ノート(${name}): 最新の回が選ばれ、80問分の番号が並ぶ`);
    ok(await overflow(page) <= 0, `ノート(${name}): 横にはみ出さない`);
    // 間違えた番号をタップ → 得点が自動で記録される
    for (const n of [3, 12, 36, 37, 40, 44, 52, 70]) await page.click(`.pn-cell[data-no="${n}"]`);
    ok(await page.locator('.pn-cell.is-w').count() === 8 && (await page.locator('.pn-score').innerText()).includes('72'), `ノート(${name}): 印を8つ付けると 72/80 と表示される`, await page.locator('.pn-score').innerText());
    ok(await page.evaluate(() => { const r = Store.pastExams()[0]; return `${r.id}:${r.score}/${r.total}`; }) === 'r07a:72/80', `ノート(${name}): 得点が成績に自動で記録される`);
    // もう一度タップすると消える
    await page.click('.pn-cell[data-no="70"]');
    ok(await page.locator('.pn-cell.is-w').count() === 7 && await page.evaluate(() => Store.pastExams()[0].score) === 73, `ノート(${name}): もう一度タップすると印が消え、得点も戻る`);
    // 分野別の内訳(テクノロジ 6問、マネジメント 1問。セキュリティは目安の範囲で4問)
    const areas = await page.locator('.pn-areas .acc-val').allInnerTexts();
    ok(/44\/50/.test(areas[0]) && /9\/10/.test(areas[1]) && /20\/20/.test(areas[2]), `ノート(${name}): 3区分の正解数が出る`, areas);
    ok((await page.locator('.pn-weak').innerText()).includes('セキュリティ'), `ノート(${name}): いちばん落としている分野を示す`, await page.locator('.pn-weak').innerText());
    // 解き直しリスト: 問題と解説へのリンク・メモ・「正解できた」
    const href = await page.locator('.pn-item').first().locator('a').getAttribute('href');
    ok(href === 'https://www.ap-siken.com/kakomon/07_aki/q3.html', `ノート(${name}): 解き直しリストから、その問題の解説ページを開ける`, href);
    await page.fill('.pn-memo[data-memo="12"]', 'ヒット率の式を逆に覚えていた');
    await page.locator('.pn-memo[data-memo="12"]').dispatchEvent('change');
    await page.click('[data-fix="3"]');
    ok(await page.locator('#pn-redo .pill').innerText() === '残り 6問' && await page.locator('.pn-cell.is-f').count() === 1, `ノート(${name}): 「正解できた」で残りが減り、表の印が変わる`, await page.locator('#pn-redo .pill').innerText());
    ok(await page.evaluate(() => Store.pastExams()[0].score) === 73, `ノート(${name}): 解き直しても、本番で落とした数(得点)は変わらない`);
    ok(await page.inputValue('.pn-memo[data-memo="12"]') === 'ヒット率の式を逆に覚えていた', `ノート(${name}): メモが残る`);
    await page.screenshot({ path: path.join(OUT, `note-${name}.png`), fullPage: true });
    // 弱い分野: まだ学んでいない分野なら教材へ、学んだ分野なら10問の練習へ(戻るとノートに戻る)
    ok((await page.locator('#pn-drill').innerText()) === 'この分野の教材を開く', `ノート(${name}): まだ学んでいない分野は、教材を案内する`, await page.locator('#pn-drill').innerText());
    await page.click('#pn-drill');
    ok((await page.locator('#view-lesson .lesson-part-tag').innerText()).includes('セキュリティ'), `ノート(${name}): いちばん落としている分野の教材が開く`);
    await page.evaluate(() => { Store.setUnitResult('security-1', 6, 6, true); PastNote.open('r07a'); });
    await page.click('#pn-drill');
    await page.waitForSelector('#view-quiz .choice');
    ok((await page.locator('#view-quiz').innerText()).includes('弱点ドリル: セキュリティ'), `ノート(${name}): 学んだ分野は、10問の練習を始められる`);
    // 下に固定したタブと重なる位置にあると押せないことがあるので、画面の中央まで寄せてから押す
    await page.locator('#quiz-quit').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.click('#quiz-quit');
    ok(await page.locator('.pn-wrap').getAttribute('data-exam') === 'r07a', `ノート(${name}): 練習をやめると、ノートに戻る`);
    // 成績タブ: 一覧に解き直しの残りが出て、回の名前からノートを開ける
    await page.click('.crumb [data-back]');
    ok((await page.locator('.past-note').innerText()).includes('6問') && (await page.locator('.past-row .past-name').innerText()).includes('残り6問'), `ノート(${name}): 成績に解き直しの残りが出る`, await page.locator('.past-note').innerText());
    ok(await page.locator('.past-areas .acc-row').count() === 3, `ノート(${name}): 成績に、ノートを付けた回の分野別の正答率が出る`);
    await page.click('.past-row .past-name');
    ok(await page.locator('.pn-wrap').getAttribute('data-exam') === 'r07a', `ノート(${name}): 回の名前から、その回のノートを開ける`);
    // 手入力した得点は、印の数と合うまで書き換えない
    await page.evaluate(() => { Store.setPastExam('r06a', 50); PastNote.open('r06a'); });
    ok((await page.locator('.pn-warn').innerText()).includes('間違えた30問に印') && await page.locator('#pn-link').count() === 0, `ノート(${name}): 得点だけ記録してある回は、印を付けるよう案内する`, await page.locator('.pn-warn').innerText());
    await page.click('.pn-cell[data-no="5"]');
    ok(await page.evaluate(() => Store.pastExams().find((r) => r.id === 'r06a').score) === 50 && (await page.locator('.pn-warn').innerText()).includes('あと29問'), `ノート(${name}): 手入力の得点は、印が一部のあいだは書き換えない`, await page.locator('.pn-warn').innerText());
    ok(await page.locator('.pn-areas').count() === 0, `ノート(${name}): 印が一部のあいだは、分野別の正答率を出さない`);
    await page.click('#pn-link');
    ok(await page.evaluate(() => Store.pastExams().find((r) => r.id === 'r06a').score) === 79 && await page.locator('.pn-score').count() === 1, `ノート(${name}): 「得点を印の数に合わせる」で連動する`);
    page.once('dialog', (d) => d.accept());
    await page.click('#pn-clear');
    ok(await page.locator('.pn-cell.is-w').count() === 0, `ノート(${name}): 印をすべて消せる`);
    // 今日のメニュー: 解いた当日は出さず、翌日から「過去問の解き直し」を案内する
    await page.evaluate(() => { Store.setPastMark('r06a', 5, 'n'); Store.removePastExam('r06a'); App.goHome(); });
    ok(await page.locator('.task-row[data-act="pastredo"]:not(.is-done)').count() === 0, `ノート(${name}): 解いた当日は、解き直しをメニューで求めない(日をあける)`);
    await page.clock.setFixedTime(new Date(now + DAY));
    await page.evaluate(() => App.goHome());
    const redo = page.locator('.task-row[data-act="pastredo"]');
    ok(await redo.count() === 1 && (await redo.innerText()).includes('過去問の解き直し 5問'), `ノート(${name}): 翌日は、今日のメニューに「過去問の解き直し 5問」が出る`, await redo.allInnerTexts());
    await redo.click();
    await page.waitForSelector('.pn-wrap');
    ok(await page.evaluate(() => { const r = document.getElementById('pn-redo').getBoundingClientRect(); return r.top >= 0 && r.top < 200; }), `ノート(${name}): メニューから開くと、解き直しリストまで進む`);
    for (const n of [12, 36, 37, 40, 44]) await page.click(`[data-fix="${n}"]`);
    await page.evaluate(() => App.goHome());
    ok(await page.locator('.task-row[data-act="pastredo"].is-done').count() === 1, `ノート(${name}): 5問解き直すと、今日の分は完了になる`);
    // Udemyのカードからも開ける
    await page.click('#udemy-progress summary');
    ok((await page.locator('.uc-item .uc-left').first().innerText()).includes('残り1問'), `ノート(${name}): Udemyのカードに解き直しの残りが出る`);
    await page.locator('.uc-link[data-note="r07s"]').click();
    ok(await page.locator('.pn-wrap').getAttribute('data-exam') === 'r07s', `ノート(${name}): Udemyのカードから、その回のノートを開ける`);
    await ctx.close();
  }
  });

  // ---- I. 模試の中断と再開: 同じ問題・同じ選択肢の並び・残り時間で、続きから ----
  await section('I', async () => {
  {
    const now = Date.now();
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(now), errors, 'resume');
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('ap-mock-progress') || 'null'));
    const snap = () => page.evaluate(() => { const q = Quiz.current(); return JSON.stringify({ q: q.q, c: q.choices, a: q.answer, s: q.source || '' }); });
    const fmt = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    await page.click('#main-nav [data-nav="exam"]');
    ok(await page.locator('#exam-resume').count() === 0, '再開: 中断した模試がなければ、案内は出ない');
    await page.click('.exam-option[data-plan="0"]');
    await page.waitForSelector('#view-quiz .cbt-no');
    // 問1に答え、問2に見直しの印を付けて、問3まで進む
    const q1 = await snap();
    await page.click('#view-quiz .choice[data-i="2"]');
    await page.click('#cbt-next');
    const q2 = await snap();
    await page.click('#cbt-flag');
    await page.click('#cbt-next');
    const q3 = await snap();
    await page.waitForTimeout(1300);
    await page.click('#quiz-quit');
    ok((await page.locator('.cbt-confirm').innerText()).includes('解答 1 / 20'), '再開: 「中断する」で、解答数と残り時間を確かめられる', await page.locator('.cbt-confirm').innerText());
    await page.click('#cbt-suspend');
    await page.waitForSelector('#exam-resume');
    const sv = await saved();
    ok(sv && sv.idx === 2 && sv.picks[0] === 2 && sv.flags.join() === '1' && sv.remainSec < 38 * 60 && sv.remainSec > 37 * 60, '再開: 進み具合(解答・印・位置・残り時間)が端末に保存される', sv && { idx: sv.idx, r: sv.remainSec });
    ok((await page.locator('#exam-resume').innerText()).includes('解答 1/20問'), '再開: 模試タブに「中断した模試があります」と出る', await page.locator('#exam-resume').innerText());
    ok(await overflow(page) <= 0, '再開: 案内がスマホ幅ではみ出さない');
    await page.screenshot({ path: path.join(OUT, 'sp-mock-resume.png') });
    // 中断しているあいだ、時計は進まない。ページを読み込み直しても残る
    await page.waitForTimeout(2200);
    ok((await saved()).remainSec === sv.remainSec, '再開: 中断しているあいだ、時計は止まっている');
    await page.reload();
    await page.waitForSelector('#exam-resume');
    ok(await page.locator('#view-exam').isVisible(), '再開: 読み込み直しても、模試の画面のまま');
    await page.click('#main-nav [data-nav="home"]');
    await page.waitForSelector('.today-card');
    const task = page.locator('.task-row[data-act="mock"]');
    ok(await task.count() === 1 && (await task.innerText()).includes('模擬試験の続き'), '再開: 今日のメニューに「模擬試験の続き」が出る', await task.allInnerTexts());
    await task.click();
    await page.click('#exam-resume-btn');
    await page.waitForSelector('#view-quiz .cbt-no');
    const t0 = await page.locator('#quiz-timer').innerText();
    ok((await page.locator('.cbt-no').innerText()).startsWith('問3') && await snap() === q3, '再開: 中断した問題から、同じ問題・同じ選択肢の並びで始まる');
    ok([fmt(sv.remainSec), fmt(sv.remainSec - 1)].includes(t0), '再開: 残り時間は、中断したときの続きから', [t0, sv.remainSec]);
    await page.click('#cbt-prev');
    ok(await snap() === q2 && (await page.locator('#cbt-flag').getAttribute('aria-pressed')) === 'true', '再開: 見直しの印が残っている');
    await page.click('#cbt-prev');
    ok(await snap() === q1 && (await page.locator('#view-quiz .choice.is-picked').getAttribute('data-i')) === '2', '再開: 選んだ答えが残っている');
    // スマホでは、解答中は下のタブを隠す(押し間違いで画面が切り替わらないように)
    ok(!(await page.locator('#main-nav').isVisible()), '再開: スマホでは、模試の解答中は下のタブを隠す');
    // ロゴから別の画面へ移っても、自動で保存される(時計も止まる)。スマホでは見出しを隠しているので、広い画面で押す
    await page.click('#cbt-next');
    await page.click('#view-quiz .choice[data-i="0"]');
    ok(!(await page.locator('#logo-link').isVisible()), '再開: スマホでは、模試の解答中は見出しを隠して、問題を広く見せる');
    await page.setViewportSize({ width: 1100, height: 844 });
    await page.click('#logo-link');
    await page.setViewportSize({ width: 390, height: 844 });
    ok(await page.locator('#main-nav').isVisible(), '再開: 模試を離れると、下のタブが戻る');
    const sv2 = await saved();
    ok(sv2 && sv2.picks[1] === 0 && sv2.idx === 1, '再開: 途中で別の画面へ移ると、自動で保存される', sv2 && { idx: sv2.idx, p: sv2.picks.slice(0, 3) });
    await page.waitForTimeout(1500);
    ok((await saved()).remainSec === sv2.remainSec, '再開: 別の画面にいるあいだ、時計は止まっている');
    // 再開して採点まで進めると、保存は消え、解答が記録される
    const before = await page.evaluate(() => Object.values(Store.answerStats()).reduce((n, a) => n + a.total, 0));
    await page.click('#main-nav [data-nav="exam"]');
    await page.click('#exam-resume-btn');
    await page.waitForSelector('#view-quiz .cbt-no');
    await page.click('#cbt-end2');
    await page.click('#cbt-submit');
    await page.waitForSelector('#view-quiz .score-big');
    const after = await page.evaluate(() => Object.values(Store.answerStats()).reduce((n, a) => n + a.total, 0));
    ok(after - before === 2 && (await saved()) === null, '再開: 採点すると、解答した2問が記録され、保存は消える', [after - before, await saved()]);
    await page.click('#result-back');
    ok(await page.locator('#exam-resume').count() === 0 && await page.locator('.exam-option').count() === 3, '再開: 採点後は、模試メニューに案内が出ない');
    // 中断中に新しい模試を始めるときは、確認してから破棄する。「やめる」は保存しない
    await page.click('.exam-option[data-plan="0"]');
    await page.waitForSelector('#view-quiz .cbt-no');
    const first = await snap();
    await page.click('#quiz-quit');
    await page.click('#cbt-suspend');
    page.once('dialog', (d) => d.dismiss());
    await page.click('.exam-option[data-plan="0"]');
    ok(await page.locator('#exam-resume').count() === 1 && !(await page.locator('#view-exam').isHidden()), '再開: 中断中に新しく始めようとすると確認し、やめれば何も変わらない');
    page.once('dialog', (d) => d.accept());
    await page.click('.exam-option[data-plan="0"]');
    await page.waitForSelector('#view-quiz .cbt-no');
    ok(await snap() !== first, '再開: 確認して新しく始めると、別の模試になる');
    await page.click('#quiz-quit');
    await page.click('#cbt-discard');
    ok((await saved()) === null && await page.locator('#exam-resume').count() === 0, '再開: 「この模試をやめる」は、保存せずに終わる');
    // 教材の更新などで問題が合わなくなった保存は、再開させずに片づける
    await page.click('.exam-option[data-plan="0"]');
    await page.waitForSelector('#view-quiz .cbt-no');
    await page.click('#quiz-quit');
    await page.click('#cbt-suspend');
    await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('ap-mock-progress')); d.qs[0].h += 1; localStorage.setItem('ap-mock-progress', JSON.stringify(d)); Exam.render(); });
    ok(await page.locator('.exam-stale').count() === 1 && await page.locator('#exam-resume').count() === 0 && (await saved()) === null, '再開: 問題が変わっていたら再開させず、その旨を伝える');
    await ctx.close();
  }
  });

  // ---- J. 図解: スマホでは「拡大する」で元の大きさにして、横にずらして見られる ----
  await section('J', async () => {
  for (const [name, vp] of VPS) {
    const { ctx, page } = await newPage(browser, vp, seeded(Date.now()), errors, `art-${name}`);
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    await page.evaluate(() => Course.openLesson('security-2'));
    const fig = page.locator('figure.art[data-art="fido"]');
    await fig.scrollIntoViewIfNeeded();
    const svgW = () => fig.locator('.art-svg').evaluate((el) => Math.round(el.getBoundingClientRect().width));
    if (name === 'pc') {
      ok(!(await fig.locator('.art-zoom').isVisible()) && await svgW() >= 560, '図解(pc): PCでは元の大きさ以上で表示され、拡大ボタンは出ない', await svgW());
    } else {
      const w0 = await svgW();
      ok(await fig.locator('.art-zoom').isVisible() && w0 < 400, '図解(sp): スマホでは画面の幅に縮むので、「拡大する」を出す', w0);
      await fig.locator('.art-zoom').click();
      const z = await fig.evaluate((el) => { const st = el.querySelector('.art-stage'); return { w: Math.round(el.querySelector('.art-svg').getBoundingClientRect().width), pan: st.scrollWidth > st.clientWidth + 100, label: el.querySelector('.art-zoom').innerText.trim() }; });
      ok(z.w === 560 && z.pan && z.label === '元に戻す', '図解(sp): 拡大すると元の大きさ(文字が読める大きさ)になり、図の中を横にずらせる', z);
      ok(await overflow(page) <= 0, '図解(sp): 拡大しても、ページ全体は横にはみ出さない');
      // アニメ図解は、ステップを進めても拡大したまま
      await fig.locator('[data-next]').click();
      ok(await svgW() === 560, '図解(sp): ステップを進めても拡大したまま');
      await page.screenshot({ path: path.join(OUT, 'sp-art-zoom.png') });
      await fig.locator('.art-zoom').click();
      ok(await svgW() === w0, '図解(sp): 「元に戻す」で画面の幅に戻る');
      await fig.locator('.art-stage').click();
      ok(await svgW() === 560, '図解(sp): 図をタップしても拡大できる');
    }
    await ctx.close();
  }
  });

  // ---- K. マナビットだけで学ぶ計画: 今日から立て直す・週ごとの予定・演習期の模試 ----
  await section('K', async () => {
  for (const [name, vp] of VPS) {
    const now = new Date('2026-12-19T09:00:00').getTime();
    // 10ユニットを終えたところで、学習開始日が早かったため、もう演習期に入ってしまった人
    const st = seeded(now);
    Object.assign(st.prefs, { courseOrder: 'site', planStart: '2026-10-15', examDate: '2027-02-13', examBDate: '2027-03-13' });
    const { ctx, page } = await newPage(browser, vp, st, errors, `replan-${name}`);
    await page.clock.setFixedTime(new Date(now));
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    const phases = () => page.evaluate(() => { const q = Plan.compute(); return { idx: q.phaseIdx, ends: q.phases.map((x) => x.end.getTime()), exam: q.exam.getTime() }; });
    const before = await phases();
    ok(before.idx === 1 && await page.locator('.pace-box [data-replan]').count() === 1, `計画(${name}): 教材が残ったまま演習期に入ったら「計画を立て直す」を出す`, before.idx);
    await page.locator('.pace-box [data-replan]').click();
    const after = await phases();
    ok(after.idx === 0 && after.ends[0] > now && after.ends[0] < after.ends[1] && after.ends[1] < after.exam,
      `計画(${name}): 立て直すと、今日から 基礎固め → 演習期 → 仕上げ の順に日付が並ぶ`, after.ends.map((t) => new Date(t).toDateString()));
    ok((await page.locator('.plan-msg').innerText()).includes('立て直しました'), `計画(${name}): 立て直した内容を知らせる`);
    const weeks = await page.locator('.week-plan[open] .wk').allInnerTexts();
    const has = (re) => weeks.some((w) => re.test(w));
    ok(/今週/.test(weeks[0]) && /教材と一問一答 \d+ユニット/.test(weeks[0]), `計画(${name}): 週ごとの予定は今週から。今週は教材の進め方`, weeks[0].slice(0, 80));
    ok(has(/本番レベル演習: /) && has(/模擬試験\(40問/) && has(/模擬試験\(80問/) && has(/科目A 受験/) && has(/科目B 受験/) && has(/午後演習/),
      `計画(${name}): 演習期・仕上げ・科目Bまで、週ごとにやることが並ぶ`);
    ok(has(/科目Bの長文を1問/) && has(/科目Bの長文を解き終えたら、IPAの過去問へ/) && has(/科目Bの模試/), `計画(${name}): 科目Bは、長文 → 過去問 → 模試の順に週ごとの予定に入る`, weeks.map((w) => w.replace(/\s+/g, ' ').slice(0, 90)));
    ok(has(/受験の申込み/), `計画(${name}): 申込みの週に、受験の申込みが載る`);
    const unitsInWeeks = await page.evaluate(() => Plan.compute().weeks.reduce((n, w) => n + w.items.filter((i) => i.kind === 'input').reduce((m, i) => m + Number(/(\d+)ユニット/.exec(i.text)[1]), 0), 0));
    ok(unitsInWeeks === 25, `計画(${name}): 残りのユニットはすべて、どこかの週に入っている`, unitsInWeeks);
    ok(await overflow(page) <= 0, `計画(${name}): 週ごとの予定で横はみ出しなし`);
    if (name === 'sp') await page.locator('.week-plan').screenshot({ path: path.join(OUT, 'sp-week-plan.png') });
    // 立て直した計画は記録に残る(読み込み直しても同じ)
    await page.reload();
    await page.waitForSelector('.today-card');
    ok(JSON.stringify((await phases()).ends) === JSON.stringify(after.ends), `計画(${name}): 立て直した計画は、読み込み直しても変わらない`);
    // 演習期: マナビットだけで学ぶ場合は、週に1回、40問の模試
    await page.clock.setFixedTime(new Date(after.ends[0] + 9 * 3600000));
    await page.evaluate(() => App.goHome());
    const mock = page.locator('.task-row[data-act="mock"] .tr-label');
    ok(await mock.count() === 1 && (await mock.innerText()).includes('40問'), `計画(${name}): 演習期のメニューに、週1回の模試(40問)`, await page.locator('.task-row .tr-label').allInnerTexts());
    await page.evaluate(() => Store.addHistory({ kind: '模擬試験', label: '40問', score: 28, total: 40, pass: true }));
    await page.clock.setFixedTime(new Date(after.ends[0] + 2 * DAY + 9 * 3600000));
    await page.evaluate(() => App.goHome());
    ok(await page.locator('.task-row[data-act="mock"]').count() === 0, `計画(${name}): 模試を受けたら、その週はもう出さない`);
    await ctx.close();
  }
  });

  // ---- W. 広い画面(PC): ホームは2列、教材は横に目次、成績は2列。画面を切り替えても、ほかの画面が混ざらない ----
  await section('W', async () => {
    const { ctx, page } = await newPage(browser, { width: 1440, height: 900 }, null, errors, 'wide');
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    const shown = () => page.evaluate(() => [...document.querySelectorAll('main > .view')].filter((v) => getComputedStyle(v).display !== 'none').map((v) => v.id.replace('view-', '')).join(','));
    const cols = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).gridTemplateColumns.split(' ').length, sel);
    const home = { shown: await shown(), cols: await cols('.home-grid'), main: await page.evaluate(() => Math.round(document.querySelector('main').getBoundingClientRect().width)) };
    ok(home.shown === 'home' && home.cols === 2 && home.main > 1000, 'wide: ホームは今日のメニューと学習マップを2列に並べる', home);
    ok(await overflow(page) <= 0, 'wide: ホームで横はみ出しなし');
    await page.screenshot({ path: path.join(OUT, 'wide-home.png') });
    await page.evaluate(() => Course.openLesson('database-3'));
    await page.waitForSelector('#view-lesson .lesson-side [data-sec]');
    const side = await page.evaluate(() => ({
      side: getComputedStyle(document.querySelector('#view-lesson .lesson-side')).display,
      inner: getComputedStyle(document.querySelector('#view-lesson .lesson-paper .lesson-toc')).display,
      n: document.querySelectorAll('#view-lesson .lesson-side [data-sec]').length,
      secs: document.querySelectorAll('#view-lesson .lesson-section').length,
      cur: document.querySelector('#view-lesson .lesson-side .is-current').dataset.sec,
    }));
    ok(side.side === 'block' && side.inner === 'none' && side.n === side.secs && side.cur === '0', 'wide: 教材は横の目次に全節が並び、本文の中の目次は隠れる', side);
    await page.locator('#view-lesson .lesson-side [data-sec="2"]').click();
    await page.waitForFunction(() => Math.abs(document.getElementById('sec-2').getBoundingClientRect().top - 80) < 40, null, { timeout: 4000 }).catch(() => {});
    await page.waitForFunction(() => document.querySelector('#view-lesson .lesson-side .is-current').dataset.sec === '2', null, { timeout: 3000 }).catch(() => {});
    const moved = await page.evaluate(() => ({
      top: Math.round(document.getElementById('sec-2').getBoundingClientRect().top),
      cur: document.querySelector('#view-lesson .lesson-side .is-current').dataset.sec,
      sideTop: Math.round(document.querySelector('#view-lesson .lesson-side').getBoundingClientRect().top),
    }));
    ok(Math.abs(moved.top - 80) < 40 && moved.cur === '2' && moved.sideTop >= 60 && moved.sideTop <= 110, 'wide: 横の目次を押すとその節へ移り、目次は画面についてくる', moved);
    ok(await shown() === 'lesson' && await overflow(page) <= 0, 'wide: 教材だけが表示され、横はみ出しなし');
    await page.screenshot({ path: path.join(OUT, 'wide-lesson.png') });
    await page.locator('#view-lesson .lesson-side [data-check]').click();
    await page.waitForSelector('#view-quiz .choice');
    const quiz = { shown: await shown(), w: await page.evaluate(() => Math.round(document.querySelector('#view-quiz .quiz-shell').getBoundingClientRect().width)) };
    ok(quiz.shown === 'quiz' && quiz.w <= 820, 'wide: 横の目次の「確認テストへ」で一問一答が始まり、問題は読みやすい幅に収まる', quiz);
    await page.evaluate(() => App.navigate('stats'));
    const stats = { shown: await shown(), cols: await cols('#view-stats') };
    ok(stats.shown === 'stats' && stats.cols === 2, 'wide: 成績はパネルを2列に並べ、ほかの画面は混ざらない', stats);
    ok(await overflow(page) <= 0, 'wide: 成績で横はみ出しなし');
    const views = [];
    for (const v of ['practice', 'exam', 'cards']) { await page.evaluate((x) => App.navigate(x), v); views.push(await shown()); }
    ok(views.join(',') === 'practice,exam,cards', 'wide: 実践・模試・用語カードも、それぞれ1つの画面だけが表示される', views);
    await ctx.close();
  });

  // ---- N. 画面の履歴(戻る・進む・再読み込み)と、途中でやめた問題の再開 ----
  await section('N', async () => {
    const now = Date.now();
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(now), errors, 'nav');
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    const wait = (ms) => page.waitForTimeout(ms || 80);
    const hash = () => page.evaluate(() => location.hash);
    const view = () => page.evaluate(() => document.querySelector('main .view:not([hidden])').id.replace('view-', ''));
    const y = () => page.evaluate(() => Math.round(window.scrollY));
    const run = (fn, arg) => page.evaluate(fn, arg).then(() => wait());
    const back = () => run(() => history.back());
    const fwd = () => run(() => history.forward());
    const tab = async (nav) => { await page.click(`#main-nav [data-nav="${nav}"]`); await wait(); };
    // 戻る・進む・再読み込みで、同じ画面の同じ位置へ
    await run(() => window.scrollTo(0, 700));
    const y0 = await y();
    await run(() => Course.openLesson('database-1'));
    ok(await hash() === '#lesson/database-1' && (await page.title()).endsWith('| マナビット') && await y() === 0, '履歴: 教材を開くと、URLとタイトルが変わる', [await hash(), await page.title()]);
    ok(await page.locator('#main-nav .tab[aria-current="page"]').count() === 1, '履歴: いまのタブが読み上げで分かる');
    await run(() => window.scrollTo(0, 2600));
    await back();
    ok(await view() === 'home' && await y() === y0 && await hash() === '', '履歴: 「戻る」でサイトを離れず、ホームの元の位置に戻る', [await view(), await y(), y0]);
    await fwd();
    ok(await view() === 'lesson' && await y() === 2600, '履歴: 「進む」で教材の読んでいた位置に戻る', [await view(), await y()]);
    await page.reload();
    await wait(250);
    await page.evaluate(() => document.fonts.ready); await wait(300);
    ok(await view() === 'lesson' && await y() === 2600, '履歴: 読み込み直しても、同じ教材の同じ位置のまま', [await view(), await y()]);
    // どの画面も、読み込み直して同じ画面に戻れる
    const caseId = await page.evaluate(() => AP.cases[0].id);
    for (const [name, place, open, sel] of [
      ['計算ドリル(種類を指定)', 'practice/drill/avail', () => { App.navigate('practice'); Drill.render('avail'); }, '#drill-input'],
      ['トレース', 'practice/trace/bsearch', () => { App.navigate('practice'); Trace.start('bsearch'); }, '.trace-code, .trace-grid, #trace-next'],
      ['午後演習の一覧', 'practice/cases', () => { App.navigate('practice'); Afternoon.renderMenu(); }, '[data-case]'],
      ['午後演習', `practice/case/${caseId}`, () => { App.navigate('practice'); Afternoon.start(AP.cases[0].id); }, '.case-q'],
      ['科目Bの長文', 'practice/paper/paper-sm1', () => { App.navigate('practice'); Paper.start('paper-sm1'); }, '#paper-text .pq-title'],
      ['公式集', 'cards/formulas', () => { App.navigate('cards'); document.querySelector('[data-section="formulas"]').click(); }, '.formula-card'],
      ['間違い直しノート', 'stats/note', () => PastNote.open(), '.pn-cell'],
    ]) {
      await tab('home');
      await run(open);
      const at = await hash();
      await page.reload();
      await wait(200);
      ok(at.startsWith(`#${place}`) && await hash() === at && await page.locator(sel).first().isVisible(), `履歴: ${name}で読み込み直しても、同じ画面`, [at, await hash(), await view()]);
      await back();
      ok(await view() === 'home', `履歴: ホームから開いた${name}は、1回の「戻る」でホームへ`, await view());
    }
    await page.goto(`${BASE}#lesson/no-such-unit`);
    await wait(150);
    ok(await view() === 'home' && await hash() === '', '履歴: 無い場所のURLなら、ホームを出す', await hash());

    // 確認テストの途中で離れる → 続きから
    await run(() => Course.openLesson('computer-5'));
    await page.click('#lesson-to-check');
    await wait();
    const ans = async (right) => { await answer(page, right); await page.click('#quiz-next-btn'); };
    const total = await page.evaluate(() => Course && AP.lessons.flatMap((l) => l.units).find((u) => u.id === 'computer-5').checks.length);
    await ans(false); await ans(false); await ans(true);
    const choices = await page.evaluate(() => Quiz.current().choices.join('|'));
    const count = async () => (await page.textContent('.quiz-count')).trim();
    await back();
    ok(await view() === 'lesson' && (await page.textContent('#lesson-to-check')).includes('続き(4問目)'), '再開: 確認テストの途中で「戻る」と、教材のボタンが「続き(4問目)」になる', await page.textContent('#lesson-to-check'));
    await fwd();
    ok(await count() === `4 / ${total} 問` && await page.evaluate(() => Quiz.current().choices.join('|')) === choices, '再開: 「進む」で4問目から、選択肢の並びも同じ', await count());
    await page.reload();
    await wait(200);
    ok(await view() === 'quiz' && await count() === `4 / ${total} 問`, '再開: 読み込み直しても4問目から', await view());
    await tab('cards');
    await tab('home');
    ok((await page.locator('#resume-box').innerText()).includes(`${total}問中 3問まで解答`), '再開: ホームに「途中でやめた問題」が出る', await page.locator('#resume-box').allInnerTexts());
    ok(await overflow(page) <= 0, '再開: ホームの「途中でやめた問題」が横にはみ出さない');
    await page.locator('#resume-box').screenshot({ path: path.join(OUT, 'sp-resume.png') });
    const answered = () => page.evaluate(() => Store.answerStats().computer.total);
    const n0 = await answered();
    await page.click('[data-resume]');
    await wait();
    ok((await page.textContent('.quiz-resumed')).includes('4問目'), '再開: 続きから始めたことを知らせる');
    for (let i = 3; i < total; i++) await ans(true);
    ok((await page.textContent('.score-big')).startsWith(`${total - 2} / ${total}`) && await answered() === n0 + total - 3, '再開: 前の答えも合わせて採点し、記録は二重に数えない', [await page.textContent('.score-big'), await answered(), n0]);
    // 結果の見直し → 教材 → 戻る
    await page.locator('.rv-lesson').first().click();
    await wait(150);
    ok(await view() === 'lesson', '履歴: 結果の「教材で確認」で教材へ');
    await back();
    ok(await view() === 'quiz' && await page.locator('.review-item').count() === 2, '履歴: 「戻る」で、結果の見直しの続きに戻れる', await view());
    await page.click('#result-back');
    await wait();
    const after = await hash();
    await back();
    ok(after === '' && await view() !== 'quiz' && await hash() !== after, '履歴: 終えたテストの画面や、いま見ていた画面に「戻る」で戻らない', [after, await hash()]);
    await tab('home');
    ok(await page.locator('#resume-box').count() === 0, '再開: 終えると「途中でやめた問題」から消える');
    // はじめから解く / 一覧から消す
    const startPart = () => run(() => Quiz.open('part', 'basics'));
    await startPart();
    await ans(true); await ans(true);
    await tab('home');
    await startPart();
    ok((await count()).startsWith('3 /'), '再開: 同じ演習をもう一度開くと、続きから始まる', await count());
    await page.click('#quiz-restart');
    await wait();
    ok((await count()).startsWith('1 /') && await page.locator('.quiz-resumed').count() === 0, '再開: 「はじめから解く」で1問目から', await count());
    await ans(true);
    await tab('home');
    await page.click('[data-resume-drop]');
    ok(await page.locator('#resume-box').count() === 0, '再開: ×で一覧から消せる');
    // 午後演習: 書きかけの記述も残る
    await run(() => { App.navigate('practice'); Afternoon.start(AP.cases.find((c) => c.questions[0].type !== 'write' && c.questions.some((q) => q.type === 'write')).id); });
    for (let i = 0; i < 12 && !(await page.locator('#write-input').count()); i++) {
      const c = page.locator('.case-q .choice:not([disabled])');
      if (await c.count()) await c.first().click();
      const n = page.locator('#case-next');
      if (await n.count()) await n.click();
    }
    await page.fill('#write-input', '書きかけの解答');
    const qno = async () => (await page.locator('.case-q .q-source').innerText()).split('\n')[0]; // 2行目は経過時間
    const src = await qno();
    await tab('stats');
    await page.reload();
    await wait(200);
    ok(await view() === 'stats', '履歴: 成績で読み込み直しても、成績のまま', await view());
    await tab('home');
    await page.click('[data-resume][data-kind="case"]');
    await wait(120);
    ok(await page.inputValue('#write-input') === '書きかけの解答' && await qno() === src, '再開: 午後演習は、設問の位置も書きかけの記述も残る', [await qno(), src]);
    ok(await page.locator('.case-q').evaluate((e) => e.getBoundingClientRect().top < window.innerHeight * 0.6), '再開: 続きの設問が画面に見える位置から始まる');
    await page.click('#case-restart');
    await wait();
    ok(await page.locator('.quiz-resumed').count() === 0 && (await qno()).startsWith('設問 1 /'), '再開: 午後演習も「はじめから解く」ができる', await qno());
    // 模試: 途中で戻ると中断になり、「進む」で勝手に始まらない
    await tab('exam');
    await page.locator('.exam-option').first().click();
    await page.locator('.cbt .choice').first().click();
    await back();
    ok(await view() === 'exam' && await page.locator('#exam-resume').count() === 1 && await page.evaluate(() => !document.body.classList.contains('is-mock')), '履歴: 模試の途中で「戻る」と中断になり、模試の画面から再開できる', await view());
    await fwd();
    ok(await view() === 'exam', '履歴: 「進む」を押しても、中断した模試は勝手に始まらない', await view());
    // すべてリセットで、途中経過も消える
    await startPart();
    await ans(true);
    await run(() => { App.navigate('practice'); Paper.start('paper-nw1'); });
    await page.locator('#paper-sheet .pq-input').first().evaluate((el) => { if (el.tagName === 'SELECT') el.value = '0'; else el.value = '1'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await tab('stats');
    await page.click('[data-tab="log"]');
    const PROGRESS = ['ap-quiz-progress', 'ap-case-progress', 'ap-mock-progress', 'ap-paper-progress'];
    const kept = await page.evaluate((ks) => ks.filter((k) => localStorage.getItem(k)), PROGRESS);
    page.once('dialog', (d) => d.accept());
    await page.click('#reset-all');
    await wait();
    ok(kept.includes('ap-paper-progress') && kept.includes('ap-quiz-progress') && await page.evaluate((ks) => ks.every((k) => !localStorage.getItem(k)), PROGRESS), '再開: 「すべてリセット」で、途中経過も消える', kept);
    await ctx.close();
  });

  // ---- M. 教材の読みかけ・今日の分の復習・検索 ----
  await section('M', async () => {
    const now = Date.now();
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(now), errors, 'read');
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    const wait = (ms) => page.waitForTimeout(ms || 80);
    const tab = async (nav) => { await page.click(`#main-nav [data-nav="${nav}"]`); await wait(); };
    const open = async (id, sec) => { await page.evaluate(([u, s]) => Course.openLesson(u, s === null ? undefined : s), [id, sec === undefined ? null : sec]); await wait(); };
    const toSec = async (i, ms) => { await page.evaluate((n) => window.scrollTo(0, document.querySelector(`#sec-${n}`).getBoundingClientRect().top + window.scrollY - 80), i); await wait(ms || 1450); };
    const pos = (id) => page.evaluate((u) => Store.readPos(u), id);
    const row = () => page.locator('.unit-row[data-unit="database-1"]').textContent(); // たたんだカードの中でも読めるように textContent
    const box = async () => (await page.locator('.read-box').allInnerTexts()).join('|');
    const heads = await page.evaluate(() => AP.lessons.flatMap((l) => l.units).find((u) => u.id === 'database-1').sections.map((s) => s.h));
    await open('database-1');
    ok((await box()).startsWith('先に解くこともできます') && !(await box()).includes('前回') && await page.locator('#read-bar').isVisible(), '読みかけ: はじめて開いた教材では「先に解く」の案内だけ。上に進み具合の帯が出る', await box());
    await toSec(1);
    const w = () => page.evaluate(() => document.querySelector('#read-bar i').getBoundingClientRect().width);
    ok(await w() > 20 && await w() < 390, '読みかけ: 帯が、読んだところまで伸びる', await w());
    await tab('home');
    ok((await row()).includes('読みかけ') && await page.locator('#read-bar').isHidden(), '読みかけ: ホームの学習マップに「読みかけ」が付く', await row());
    await page.evaluate(() => { document.querySelector('.unit-row[data-unit="database-1"]').click(); });
    await wait();
    ok((await box()).includes(`前回は「${heads[1]}」まで読みました`), '読みかけ: 次に開くと、どこまで読んだかを先頭に出す', await box());
    await page.click('#read-resume');
    await wait();
    ok(Math.abs(await page.evaluate(() => document.querySelector('#sec-1').getBoundingClientRect().top) - 80) < 3, '読みかけ: 「続きから読む」で、その節へ移動する');
    await open('database-1', 3);
    await wait(1450);
    await tab('home');
    ok(await pos('database-1') === 1, '読みかけ: 節を指定して開いた(検索・教材で確認)ときは、位置を変えない', await pos('database-1'));
    await open('database-1');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await wait(1450);
    ok(await page.locator('.lesson-pager button').count() === 2, '教材の最後に、前と次のユニットへのボタンがある');
    await page.click('.lp-next');
    await wait();
    ok(await page.evaluate(() => location.hash) === '#lesson/database-2' && await page.evaluate(() => window.scrollY) === 0, '「次のユニット」で、次の教材の先頭が開く', await page.evaluate(() => location.hash));
    await tab('home');
    ok((await row()).includes('読了・テスト前'), '読みかけ: 最後まで読むと「読了・テスト前」になる', await row());
    ok(await page.evaluate(() => { const u = AP.lessons.flatMap((l) => l.units).find((x) => x.id === 'database-1'); return Store.readPos(u.id) > u.sections.length + 5; }), '読みかけ: 最後まで読んだ印は、節の数で決めない(あとから節が増えても、読み終えたまま)', await pos('database-1'));
    await open('database-1');
    ok((await box()).includes('最後まで読みました'), '読みかけ: 最後まで読んだ教材は、先頭から確認テストへ進める', await box());
    await page.click('.read-box [data-check]');
    await wait();
    ok(await page.locator('#view-quiz .choice').count() > 0 && await pos('database-1') === null, '読みかけ: テストに進むと、読みかけの記録は消える');
    await answer(page, true);
    await page.evaluate(() => history.back());
    await wait();
    ok((await box()).includes('続き(2問目)'), '読みかけ: テストの途中で戻ると、教材の先頭からも続きへ進める', await box());
    ok(await overflow(page) <= 0, '読みかけ: 案内と前後のユニットが、横にはみ出さない');
    await open('network-1');
    await toSec(2);
    await page.reload();
    await wait(200);
    ok(await pos('network-1') === 2, '読みかけ: 閉じたり読み込み直したりしても、位置が残る', await pos('network-1'));
    const all = await page.evaluate(() => Order.units().map((u) => u.id));
    await open(all[0]);
    ok(await page.locator('.lp-prev').count() === 0 && await page.locator('.lp-next').count() === 1, '最初のユニットには「前のユニット」を出さない');
    // ---- 今日の分で終わる復習・用語カード ----
    {
      const st = seeded(now);
      const ids = await page.evaluate(() => AP.allQuestions.slice(0, 100).map((q) => q.qid));
      const keys = await page.evaluate(() => AP.terms.slice(0, 45).map((t) => `${t.partId}:${t.key || t.term}`));
      st.srs = {};
      ids.forEach((id, i) => { st.srs[id] = { reps: 1, interval: 1, due: now - (i + 1) * 3600000 }; });
      keys.forEach((k, i) => { st.cardSrs[k] = { box: 1, due: now - (i + 1) * 3600000, at: now - DAY - (i + 1) * 3600000 }; });
      const { ctx: c2, page: p2 } = await newPage(browser, { width: 390, height: 844 }, st, errors, 'quota');
      await p2.goto(BASE);
      await p2.waitForSelector('.today-card');
      const task = (act) => p2.locator(`.task-row[data-act="${act}"]`);
      const home2 = async () => { await p2.click('#main-nav [data-nav="home"]'); await p2.waitForTimeout(60); };
      const solve = (n) => p2.evaluate((k) => { for (let i = 0; i < k; i++) { document.querySelector(`#view-quiz .choice[data-i="${Quiz.current().answer}"]`).click(); document.getElementById('quiz-next-btn').click(); } }, n);
      ok((await task('review').innerText()).includes('今日の復習 40問') && !(await task('review').innerText()).includes('100'), '復習: 100問たまっていても、今日の分は40問。たまった数で急かさない', await task('review').innerText());
      await task('review').click();
      await solve(5);
      await home2();
      ok((await task('review').innerText()).includes('今日の復習 あと35問') && (await task('review').innerText()).includes('今日 5問 復習しました'), '復習: 途中でやめても、解いた分が今日の復習に数えられる', await task('review').innerText());
      await task('review').click();
      ok((await p2.locator('.quiz-count').innerText()).includes('/ 35'), '復習: 続きは残りの35問', await p2.locator('.quiz-count').innerText());
      await solve(35);
      const more = p2.locator('.quiz-result .btn', { hasText: '続けて復習する' });
      ok((await p2.locator('.result-sub').innerText()).includes('今日の復習は、ここまでで終わりです') && (await more.innerText()).includes('次の40問'), '復習: 40問で「今日の分は終わり」と伝え、続けることもできる', await p2.locator('.quiz-result').innerText());
      await home2();
      ok(await p2.locator('.task-row[data-act="review"].is-done').count() === 1 && (await task('review').innerText()).includes('続けて復習できます'), '復習: 期限の来た問題が残っていても、今日の分を終えれば完了になる', await task('review').innerText());
      await task('review').click();
      ok((await p2.locator('.quiz-count').innerText()).includes('/ 40'), '復習: 完了した行を押すと、もう1回分を続けられる', await p2.locator('.quiz-count').innerText());
      await home2();
      ok((await task('cards').innerText()).includes('用語カード 40枚'), 'カード: 45枚たまっていても、今日の分は復習30枚と新しい10枚', await task('cards').innerText());
      await task('cards').click();
      await p2.evaluate(() => { for (let i = 0; i < 20; i++) document.getElementById('card-yes').click(); });
      await home2();
      ok((await task('cards').innerText()).includes('用語カード 20枚'), 'カード: 途中でやめても、終えた枚数の分だけ減る(増えない)', await task('cards').innerText());
      await task('cards').click();
      await p2.evaluate(() => { while (document.getElementById('card-yes')) document.getElementById('card-yes').click(); });
      ok((await p2.locator('.cards-empty').innerText()).includes('今日のカードは完了!') && (await p2.locator('#cards-more').innerText()).includes('次の15枚'), 'カード: 今日の分を終えたら完了。残りは続けて復習できる', await p2.locator('.cards-empty').innerText());
      await p2.click('#cards-more');
      ok((await p2.locator('.card-counter').innerText()).includes('残り 15 枚'), 'カード: 「続けて復習する」で残りを出す', await p2.locator('.card-counter').innerText());
      await home2();
      ok(await p2.locator('.task-row[data-act="cards"].is-done').count() === 1, 'カード: 今日のメニューも完了のまま', await task('cards').innerText());
      // 1日の上限は時期で変わる: 基礎固め・演習期 40問、仕上げ 60問、科目B対策 10問
      const limits = [];
      for (const day of ['2026-12-23', '2027-01-20', '2027-02-02', '2027-02-20']) {
        await p2.clock.setFixedTime(new Date(`${day}T09:00:00`));
        limits.push(await p2.evaluate(() => { Store.setPref('examDate', '2027-02-06'); Store.setPref('examBDate', '2027-03-06'); Store.setPref('planStart', '2026-12-10'); const c = Plan.compute(); return `${c.phase.name}${c.review.limit}`; }));
      }
      ok(JSON.stringify(limits) === JSON.stringify(['基礎固め40', '演習期40', '科目A 仕上げ60', '科目B 対策10']), '復習: 1日の上限は、仕上げの時期に60問へ増え、科目Aのあとは10問になる', limits);
      await c2.close();
    }
    // ---- 検索 ----
    {
      const { ctx: c3, page: p3 } = await newPage(browser, { width: 390, height: 844 }, seeded(now), errors, 'search');
      await p3.goto(BASE);
      await p3.waitForSelector('.today-card');
      const wait3 = (ms) => p3.waitForTimeout(ms || 80);
      const go = async (q) => { await p3.fill('#search-input', q); await wait3(240); return p3.locator('.sr-count, .search-empty').innerText(); };
      const heads = () => p3.locator('.sh-head').allInnerTexts();
      await p3.click('#search-btn');
      ok(await p3.evaluate(() => document.activeElement.id) === 'search-input', '検索: ヘッダのボタンから開き、すぐ入力できる');
      const r1 = await go('稼働率');
      ok(['教材', '用語', '公式', '午後演習', '問題'].every((x) => r1.includes(x)), '検索: 教材・用語・公式・午後演習・問題をまとめて探せる', r1);
      // 科目Bの長文も、本文・表・プログラムの中まで探せて、そのまま開ける
      const r2 = await go('shortestPath');
      const hit = p3.locator('.search-hit[data-paper="paper-algo1"]');
      const hitText = await hit.count() ? await hit.innerText() : '';
      ok(r2.includes('午後演習') && hitText.includes('科目Bの長文 ・ 問3') && !/\[\[|__/.test(hitText), '検索: 科目Bの長文も見つかる(本文用の記号は出さない)', [r2, hitText]);
      if (hitText) await hit.click();
      await wait3(120);
      ok(await p3.evaluate(() => location.hash) === '#practice/paper/paper-algo1' && await p3.locator('.pq-title').innerText() === '搬送ロボットの最短の経路を求めるプログラム', '検索: 科目Bの長文の結果から、その問題を開ける');
      await p3.evaluate(() => { App.goHome(); });
      await p3.click('#search-btn');
      // 色を付けた文字は、探した言葉そのもの(前は「…」のあとで2文字ずれていた)
      const drift = [];
      for (const q of ['稼働率', '暗号', 'キャッシュ', 'サーバ', '3']) {
        await go(q);
        for (let i = 0; i < 5; i++) await p3.evaluate(() => document.querySelectorAll('.sr-more').forEach((b) => b.click()));
        drift.push(...await p3.evaluate((k) => [...document.querySelectorAll('.search-hit, .search-term')].flatMap((x) => {
          const ms = [...x.querySelectorAll('mark')].map((m) => m.textContent.normalize('NFKC').toLowerCase());
          return ms.length ? ms.filter((t) => t.split(k.toLowerCase()).join('') !== '') : [`${k}: 色なし`];
        }), q));
      }
      ok(drift.length === 0, '検索: 色を付ける場所がずれない', drift.slice(0, 5));
      const all = (await heads()).length;
      ok(all > 6, '検索: 「ほか○件も見る」で、残りの結果も見られる', all);
      const two = await go('稼働率 直列');
      ok(/教材 [12]件/.test(two), '検索: 空白で区切ると、両方を含むものにしぼれる', two);
      ok((await go('サーバー')).includes('教材') && (await go('らうんどろびん')).includes('教材'), '検索: 「サーバー」「らうんどろびん」のような書き方でも見つかる');
      await go('ai');
      ok(!(await p3.locator('#search-results').innerText()).toLowerCase().includes('mail') || await p3.evaluate(() => ![...document.querySelectorAll('mark')].some((m) => /[a-z]$/i.test(m.previousSibling ? m.previousSibling.textContent : '') && /^[a-z]/i.test(m.nextSibling ? m.nextSibling.textContent : ''))), '検索: 短い英字は、ほかの単語の途中(mail の ai など)を拾わない');
      await go('デッドロック');
      ok((await p3.locator('.sr-group.is-exact').innerText()).startsWith('デッドロック'), '検索: 用語の名前とぴったり同じなら、その意味をいちばん上に出す');
      ok((await go('ぬぬぬ')).includes('見つかりませんでした'), '検索: 見つからないときは、そう伝える');
      // 結果 → 教材 → 戻る
      await go('暗号');
      await p3.evaluate(() => window.scrollTo(0, 500));
      await wait3();
      await p3.evaluate(() => document.querySelectorAll('.search-hit[data-unit]')[1].click());
      await wait3(150);
      ok(await p3.locator('#view-lesson').isVisible() && await p3.evaluate(() => window.scrollY) > 0, '検索: 結果を押すと、教材のその節が開く');
      await p3.evaluate(() => history.back());
      await wait3(150);
      ok(await p3.inputValue('#search-input') === '暗号' && await p3.evaluate(() => Math.round(window.scrollY)) === 500, '検索: 「戻る」で、結果の元の位置に戻る', [await p3.inputValue('#search-input'), await p3.evaluate(() => window.scrollY)]);
      await p3.reload();
      await wait3(200);
      ok(await p3.inputValue('#search-input') === '暗号', '検索: 読み込み直しても、結果が残る');
      // この言葉の問題を解く
      await p3.click('#sr-quiz-go');
      await wait3();
      const kw = await p3.evaluate(() => { const q = Quiz.current(); return (q.q + q.choices[q.answer]).includes('暗号'); });
      ok((await p3.locator('.quiz-count').innerText()).trim() === '1 / 10 問' && kw, '検索: その言葉が出てくる問題を、10問解ける', await p3.locator('.quiz-count').innerText());
      await answer(p3, true);
      await p3.click('#main-nav [data-nav="home"]');
      await wait3();
      ok((await p3.locator('#resume-box').innerText()).includes('「暗号」の問題'), '検索: その演習も、途中から再開できる', await p3.locator('#resume-box').innerText());
      await p3.click('#home-search');
      ok(await p3.inputValue('#search-input') === '' && await p3.evaluate(() => document.activeElement.id) === 'search-input', '検索: ホームの検索欄からも開ける');
      const one = [];
      for (const width of [320, 344, 360, 390]) { await p3.setViewportSize({ width, height: 700 }); one.push(await p3.evaluate(() => document.querySelector('.site-header').offsetHeight < 70 && document.documentElement.scrollWidth <= document.documentElement.clientWidth)); }
      ok(one.every(Boolean), '検索のボタンを足しても、狭いスマホでヘッダが2段にならない', one);
      const bar = () => p3.evaluate(() => document.querySelector('meta[name="theme-color"]').content);
      const light = await bar();
      await setTheme(p3, 'dark');
      ok(light === '#FAF9F6' && await bar() === '#12141A', 'ダーク表示にすると、スマホの上端の帯の色も暗くなる', [light, await bar()]);
      await c3.close();
    }
    await ctx.close();
  });

  // ===== O. 計算ドリル・アルゴリズムトレース =====
  await section('O', async () => {
    const now = Date.now();
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(now), errors, 'more');
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    const wait = (ms) => page.waitForTimeout(ms || 80);

    // ---- 計算ドリル ----
    {
      const drills = () => page.evaluate(() => JSON.parse(localStorage.getItem('ap-study-v1')).drills || {});
      const answerOf = () => page.evaluate(() => Drill.answer());
      const kindOf = () => page.locator('.q-source').innerText();
      // 正しい答え・間違った答えを入力して答え合わせをする
      const solve = async (right) => {
        await page.fill('#drill-input', right ? await answerOf() : '987654');
        await page.click('#drill-check');
        await wait(40);
      };
      await page.click('#main-nav [data-nav="practice"]');
      const kinds = await page.evaluate(() => DrillGens.GENS.length);
      ok((await page.locator('[data-go="drill"]').innerText()).includes(`できる 0 / ${kinds} 種類`), '計算ドリル: 実践タブに、できるようになった種類の数が出る', await page.locator('[data-go="drill"]').innerText());
      await page.click('[data-go="drill"]');
      ok(await page.locator('.drill-kinds').evaluate((x) => !x.open) && (await page.locator('.drill-kinds > summary').innerText()).includes('おまかせ'), '計算ドリル: スマホでは種類の一覧をたたみ、「おまかせ」で始まる');
      await page.click('.drill-kinds > summary');
      ok(await page.locator('.dk-chip').count() === kinds + 2, '計算ドリル: 一覧から種類を選べる', await page.locator('.dk-chip').count());
      await page.click('[data-f="transfer"]');
      ok(await page.evaluate(() => location.hash) === '#practice/drill/transfer' && await kindOf() === '伝送時間', '計算ドリル: 選んだ種類の問題が出る');
      ok(!(await page.locator('.drill-hint .fc-formula').isVisible()), '計算ドリル: 公式は、開くまで見えない');
      await page.click('.drill-hint > summary');
      ok((await page.locator('.drill-hint .fc-formula').innerText()).includes('データ量'), '計算ドリル: 答える前に、公式をヒントとして見られる');
      // 惜しい間違いは、見直すところを伝える
      const wrong = String(Number(await answerOf()) / 8);
      await page.fill('#drill-input', wrong);
      await page.keyboard.press('Enter');
      await wait(40);
      ok((await page.locator('.feedback.ng').innerText()).includes('ビットとバイト') && (await page.locator('.drill-formula').innerText()).includes('データ量'), '計算ドリル: 8倍ずれた答えには、ビットとバイトの換算を案内し、公式も出す', await page.locator('.feedback').innerText());
      // 教材で確認 → 戻る
      await page.click('#drill-lesson');
      await wait(250);
      ok(await page.evaluate(() => location.hash) === '#lesson/network-4', '計算ドリル: 「教材で確認」で、その公式の節が開く', await page.evaluate(() => location.hash));
      await page.evaluate(() => history.back());
      await wait(200);
      ok(await page.locator('.feedback.ng').count() === 1 && await page.inputValue('#drill-input') === wrong, '計算ドリル: 「戻る」と、さっきの問題と解説に戻る');
      // 数字の書き方のゆれ
      const forms = await page.evaluate(() => ['１，２３４', '1,234円', ' 1234 ', '−５', 'ー5', '172.16.5.64', '72％'].map(Drill.normalize));
      ok(JSON.stringify(forms) === JSON.stringify(['1234', '1234', '1234', '-5', '-5', '172.16.5.64', '72']), '計算ドリル: 全角の数字・カンマ・単位・マイナスの書き方のゆれを受け付ける', forms);
      // 割合の答え方
      await page.evaluate(() => { do Drill.render('avail'); while (!/MTBFが/.test(document.querySelector('.q-text').textContent)); });
      await page.fill('#drill-input', String(Number(await answerOf()) / 100));
      await page.click('#drill-check');
      ok((await page.locator('.feedback.ok').innerText()).includes('単位は%なので'), '計算ドリル: 96%を 0.96 と答えても正解にして、書き方を伝える', await page.locator('.feedback').innerText());
      // 負の数
      await page.evaluate(() => Drill.render('evm'));
      ok(await page.locator('#drill-sign').count() === 1, '計算ドリル: 答えが負になりうる種類には「±」のボタンが出る(スマホの数字キーボードに「−」がないことがあるため)');
      await page.fill('#drill-input', '12');
      await page.click('#drill-sign');
      ok(await page.inputValue('#drill-input') === '−12', '計算ドリル: 「±」で符号が変わる');
      await page.evaluate(() => Drill.render('raid'));
      ok(await page.locator('#drill-sign').count() === 0, '計算ドリル: 負にならない種類には「±」を出さない');
      // 続けて3問正解すると「できる」
      for (let i = 0; i < 3; i++) { await solve(true); await page.click('#drill-next'); await wait(20); }
      await page.click('.drill-kinds > summary');
      ok((await page.locator('[data-f="raid"]').innerText()).includes('できる') && (await page.locator('.dk-sum').innerText()).includes('できる 1 /'), '計算ドリル: 続けて3問正解した種類は「できる」になる', await page.locator('[data-f="raid"]').innerText());
      ok((await drills()).raid.r === '111' && (await drills()).raid.n === 3, '計算ドリル: 種類ごとの結果が記録に残る', await drills());
      await solve(false);
      ok((await drills()).raid.r === '1110', '計算ドリル: 間違いも記録に残る');
      // おまかせ: 間違えた種類は、2問はさんで、もう一度出る
      await page.click('#main-nav [data-nav="practice"]');
      await page.click('[data-go="drill"]');
      const seq = [await kindOf()];
      await solve(false);
      for (let i = 0; i < 3; i++) { await page.click('#drill-next'); await wait(20); seq.push(await kindOf()); await solve(true); }
      ok(seq[3] === seq[0] && seq[1] !== seq[0] && seq[2] !== seq[0], '計算ドリル: おまかせでは、間違えた種類が2問あとにもう一度出る', seq);
      const pool = await page.evaluate(() => {
        const names = new Set();
        for (let i = 0; i < 120; i++) { Drill.render(); names.add(document.querySelector('.q-source').textContent); }
        const done = DrillGens.GENS.filter((g) => Store.isUnitCleared(g.unit)).map((g) => g.name);
        return { out: [...names].filter((x) => !done.includes(x)), seen: names.size, done: done.length };
      });
      ok(pool.out.length === 0 && pool.seen > 5, '計算ドリル: おまかせは、教材を終えたユニットの種類だけから出す', pool);
      ok(await page.evaluate(() => { const names = new Set(); for (let i = 0; i < 200; i++) { Drill.render('all'); names.add(document.querySelector('.q-source').textContent); } return names.size; }) > 25, '計算ドリル: 「すべての種類」では、まだ学んでいない種類も出る');
      // 公式集のすべての公式から練習できる
      await page.click('#main-nav [data-nav="cards"]');
      await page.click('[data-section="formulas"]');
      const cards = [await page.locator('.formula-card').count(), await page.locator('.formula-card [data-drill]').count()];
      ok(cards[0] === cards[1] && cards[0] >= 30, '公式集: すべての公式に「ドリルで練習」がある', cards);
      const over = [];
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 700 });
        for (const id of await page.evaluate(() => DrillGens.GENS.map((g) => g.id))) {
          await page.evaluate((k) => Drill.render(k), id);
          if ((await overflow(page)) > 0 || await page.evaluate(() => document.querySelector('.drill-kinds > summary').offsetHeight > 52)) over.push([width, id]);
        }
      }
      ok(over.length === 0, '計算ドリル: 狭いスマホでも、はみ出さない・種類の行が2段にならない', over);
      await page.setViewportSize({ width: 390, height: 844 });
    }

    // ---- アルゴリズムトレース ----
    {
      const hash = () => page.evaluate(() => location.hash);
      const answerOf = () => page.evaluate(() => Trace.answer());
      const step = async () => Number((await page.locator('.trace-card .q-source').innerText()).match(/ステップ (\d+)/)[1]);
      // 次の質問まで進む
      const toAsk = async () => { while (await page.locator('#trace-next').count()) await page.click('#trace-next'); };
      const reply = async (v) => { await page.fill('#trace-input', String(v)); await page.click('#trace-check'); };
      // 最後まで解く。wrong: 間違える問題の数
      const play = async (wrong) => {
        for (let i = 0; i < 60; i++) {
          await toAsk();
          if (await page.locator('#trace-done').count()) { await page.click('#trace-done'); return; }
          await reply(wrong > 0 ? 999 : await answerOf());
          wrong -= 1;
        }
      };
      await page.evaluate(() => { App.navigate('home'); });
      await page.click('#main-nav [data-nav="practice"]');
      const total = await page.evaluate(() => Trace.total);
      ok(total >= 18 && (await page.locator('[data-go="trace"]').innerText()).includes(`済み 0 / ${total} 題`), 'トレース: 実践タブに、済みの題数が出る', await page.locator('[data-go="trace"]').innerText());
      await page.click('[data-go="trace"]');
      ok(await page.locator('.pick-row').count() === total && (await page.locator('.next-up').innerText()).includes('値の入れ替え'), 'トレース: 一覧の先頭で、次に解く1題を案内する', await page.locator('.next-up').innerText());
      await page.click('.trace-legend > summary');
      ok((await page.locator('.trace-legend dl').innerText()).includes('変数 x に 5 を入れる'), 'トレース: 擬似言語の読み方を開ける');
      // 1題を解く
      await page.click('.next-up');
      ok(await hash() === '#practice/trace/swap' && await page.locator('#trace-input').count() === 0 && await page.locator('p.trace-desc').isVisible(), 'トレース: 最初の歩は、説明とコードを読むだけ');
      await toAsk();
      ok(await step() === 3 && (await page.locator('.trace-var.is-ask').innerText()).includes('?') && await page.locator('.trace-note').count() === 0, 'トレース: 聞いている変数の値は、答えるまで見えない', await page.locator('.trace-vars').innerText());
      await page.fill('#trace-input', '３');
      await page.keyboard.press('Enter');
      await wait(60);
      ok(await step() === 3 && await page.locator('.feedback.ok').count() === 1, 'トレース: Enterで答えても、解説を飛ばさない(全角の数字でもよい)');
      ok((await page.locator('.trace-var.is-new').innerText()).includes('tmp'), 'トレース: 値が変わった変数に色が付く');
      await page.keyboard.press('Enter');
      await wait(40);
      ok(await step() === 4, 'トレース: もう一度Enterを押すと、次の歩へ進む');
      await reply(5);
      ok((await page.locator('.feedback.ng').innerText()).includes('a = 8'), 'トレース: 間違えると、正しい値と理由が出る', await page.locator('.feedback').innerText());
      await page.click('#trace-prev');
      ok(await step() === 3 && await page.locator('.feedback.ok').count() === 1 && await page.locator('#trace-input').count() === 0, 'トレース: 「前へ」で前の歩を見直せる(答え直しにはならない)');
      await page.click('#trace-next');
      ok(await page.locator('.feedback.ng').count() === 1, 'トレース: 戻ってから進んでも、答えはそのまま');
      await play(0);
      const verdict = await page.locator('.quiz-result').innerText();
      ok(verdict.includes('もう一歩') && verdict.includes('あなたの答え 5') && await page.locator('#trace-other').count() === 0, 'トレース: 8割に届かないと「もう一度」になり、間違えたところが並ぶ', verdict);
      const rec = (id) => page.evaluate((x) => (JSON.parse(localStorage.getItem('ap-study-v1')).cases || {})[`trace-${x}`], id);
      ok(!(await rec('swap')).cleared && (await rec('swap')).best === 67, 'トレース: 途中までの出来も記録に残る', await rec('swap'));
      await page.click('#trace-retry');
      await play(0);
      ok((await rec('swap')).cleared && (await page.locator('#trace-other').innerText()).includes('合計を求めるループ'), 'トレース: 全問正解で「済み」になり、次の題材へ進める', await page.locator('#trace-other').innerText());
      await page.click('#trace-other');
      ok(await hash() === '#practice/trace/sum', 'トレース: 次の題材が始まる');
      await page.click('[data-back]');
      ok((await page.locator('.pick-row.is-done').innerText()).includes('✓ 済み') && (await page.locator('.next-up').innerText()).includes('合計を求めるループ') && (await page.locator('.pick-total').innerText()).includes(`1 / ${total}題`), 'トレース: 一覧に「済み」の印が付き、次の1題が変わる');
      await page.evaluate(() => { App.navigate('practice'); });
      ok((await page.locator('[data-go="trace"]').innerText()).includes(`済み 1 / ${total} 題`), 'トレース: 済みの数が増える');
      // 教材の節から、その内容のトレースへ。「戻る」と教材に戻る
      await page.evaluate(() => { App.navigate('home'); Course.openLesson('basics-3'); });
      ok(await page.locator('#sec-2 [data-trace]').count() === 3 && await page.locator('#sec-3 [data-trace="bfs"]').count() === 1, 'トレース: 教材の整列・木の節に、関係するトレースへの入口がある');
      await page.click('#sec-2 [data-trace="selsort"]');
      await wait(60);
      ok(await hash() === '#practice/trace/selsort' && (await page.locator('.trace-code').innerText()).includes('k ← i'), 'トレース: 教材から開ける');
      await toAsk();
      const at = await step();
      await page.evaluate(() => { Course.openLesson('basics-3', 2); });
      await wait(60);
      await page.evaluate(() => history.back());
      await wait(150);
      ok(await step() === at, 'トレース: 途中で教材を見てから「戻る」と、同じ歩から続けられる', [at, await step()]);
      await page.evaluate(() => history.back());
      await wait(150);
      ok(await hash() === '#lesson/basics-3', 'トレース: さらに「戻る」と、開く前の教材に戻る', await hash());
      // すべての題材を最後まで解ける・質問と実行中の行がどちらも見えている・はみ出さない
      const bad = [];
      await page.evaluate(() => { App.navigate('practice'); });
      for (const id of await page.evaluate(() => TraceSet.LIST.map((e) => e.id))) {
        await page.evaluate((x) => { Trace.start(x); window.scrollTo(0, 0); }, id);
        for (let i = 0; i < 60; i++) {
          const m = await page.evaluate(() => {
            const box = (q) => document.querySelector(q).getBoundingClientRect();
            return { ask: Trace.answer(), input: !!document.getElementById('trace-input'), line: box('.trace-line.is-current').top >= box('.header-inner').bottom, talk: box('#trace-feedback').bottom <= box('#main-nav').top, over: document.documentElement.scrollWidth > window.innerWidth };
          });
          if (i && (!m.line || !m.talk)) bad.push([id, i + 1, m.line, m.talk]);
          if (m.over) bad.push([id, 'はみ出し']);
          if (m.input) { await reply(m.ask); continue; }
          if (await page.locator('#trace-next').count()) await page.click('#trace-next');
          else { await page.click('#trace-done'); break; }
        }
        if (!(await rec(id)).cleared) bad.push([id, '済みにならない']);
      }
      ok(bad.length === 0, 'トレース: すべての題材を最後まで解け、質問と実行中の行がいつも見えている', bad.slice(0, 8));
      await page.evaluate(() => { App.navigate('practice'); Trace.renderMenu(); });
      ok((await page.locator('.next-up').innerText()).includes('すべて済み') && await page.locator('.pick-row.is-done').count() === total, 'トレース: すべて済むと、前に解いた題材をもう一度すすめる');
    }
    await ctx.close();
  });

  // ===== P. 模試の記録・午後演習の一覧・要点の「隠して思い出す」 =====
  await section('P', async () => {
    const now = Date.now();
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(now), errors, 'more2');
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    const wait = (ms) => page.waitForTimeout(ms || 80);

    // ---- 模試の記録 ----
    {
      const hash = () => page.evaluate(() => location.hash);
      const lines = async () => (await page.locator('.review-item').allInnerTexts()).map((t) => t.split('\n').filter((l) => /^問\d+ |正解:/.test(l)).join(' '));
      await page.evaluate(() => { App.navigate('exam'); });
      ok(await page.locator('#mock-log').count() === 0, '模試の記録: 1回も受けていなければ、欄を出さない');
      // 記録を残すようになる前に受けた模試(点数だけが履歴にある)
      await page.evaluate((t) => { [[9, 9], [6, 13]].forEach(([d, score]) => Store.addHistory({ at: t - d * 86400000, kind: '模擬試験', label: '20問', score, total: 20, pass: score >= 12 })); App.navigate('exam'); }, now);
      ok(await page.locator('#mock-log .pick-row.is-plain').count() === 2 && await page.locator('#mock-log button.pick-row').count() === 0 && await page.locator('.mt-col').count() === 2, '模試の記録: 前に受けた模試は、履歴の点数だけをグラフと一覧に出す');
      // 20問のうち、4問に1問を間違え、1問は答えない。2問に見直しの印を付ける
      await page.click('.exam-option[data-plan="0"]');
      for (let i = 0; i < 20; i++) {
        if (i !== 5) await answer(page, i % 4 !== 0);
        if (i === 1 || i === 4) await page.click('#cbt-flag');
        await page.click(i < 19 ? '#cbt-next' : '#cbt-end');
      }
      await page.click('#cbt-submit');
      await page.waitForSelector('#view-quiz .score-big');
      const chips = () => page.locator('.rv-filter .chip').allInnerTexts();
      ok((await page.locator('.score-big').innerText()).startsWith('14') && (await chips()).join() === '間違い 6,見直しの印 2,すべて 20', '模試の記録: 結果の見直しを、間違い・見直しの印・すべて で切り替えられる', await chips());
      ok(/^#exam\/\d+$/.test(await hash()) && (await page.title()).includes('模試の結果'), '模試の記録: 結果の画面に、その回の場所(URL)が付く', await hash());
      const place = await hash();
      const wrong = await lines();
      ok(wrong.length === 6 && wrong[2].startsWith('問6 ・ 未回答') && wrong[0].startsWith('問1 ・ × 不正解'), '模試の記録: 間違えた問題と、答えていない問題が並ぶ', wrong.map((t) => t.slice(0, 14)));
      await page.click('.rv-filter [data-list="marked"]');
      const marked = await lines();
      ok(marked.length === 2 && marked[0].startsWith('問2 ・ ○ 正解') && !marked[0].includes('自分の解答') && marked[1].startsWith('問5 ・ × 不正解'), '模試の記録: 印を付けた問題は、正解した問題も見直せる', marked);
      // 教材を見てから「戻る」と、選んでいた一覧のまま戻る
      await page.locator('.review-item .rv-lesson').first().click();
      await wait(80);
      ok((await hash()).startsWith('#lesson/'), '模試の記録: 見直しから教材を開ける', await hash());
      await page.evaluate(() => history.back());
      await wait(150);
      ok(await hash() === place && JSON.stringify(await lines()) === JSON.stringify(marked), '模試の記録: 教材から「戻る」と、見直しの続きに戻る', await hash());
      // 読み込み直しても、同じ結果が同じ選択肢の記号で出る
      await page.reload();
      await page.waitForSelector('#view-quiz .score-big');
      ok(await hash() === place && JSON.stringify(await lines()) === JSON.stringify(wrong) && (await page.locator('.score-big').innerText()).startsWith('14'), '模試の記録: 読み込み直しても、同じ結果・同じ選択肢の記号で見直せる', (await lines())[0]);
      ok(await page.locator('#result-retry').count() === 0 && await page.locator('#result-retry-wrong').count() === 1 && await page.locator('#main-nav [data-nav="exam"].is-active').count() === 1, '模試の記録: 記録から、間違えた問題だけを解き直せる');
      await page.click('#result-back');
      // 模試タブ: 推移・分野別・一覧
      ok(await page.locator('.mt-col').count() === 3 && await page.locator('.mt-last').innerText() === '70%', '模試の記録: 点数の推移に、今回の点が加わる', await page.locator('.mt-last').innerText());
      const partTotal = (await page.locator('#mock-log .acc-val small').allInnerTexts()).reduce((n, t) => n + Number(t.split('/')[1]), 0);
      ok(partTotal === 20, '模試の記録: 分野別の正答率は、1問ごとの記録から出す', partTotal);
      await page.locator('.mt-col').nth(1).hover();
      ok(await page.locator('.mt-tip').nth(1).isVisible() && (await page.locator('.mt-tip').nth(1).innerText()).startsWith('65% 13 / 20問') && !(await page.locator('.mt-tip').nth(0).isVisible()), '模試の記録: グラフに触れると、その回の点数と日時が出る', await page.locator('.mt-tip').nth(1).innerText());
      const row = page.locator('#mock-log button.pick-row');
      ok((await row.innerText()).includes('70%(14 / 20問)') && (await row.innerText()).includes('合格ライン以上') && await overflow(page) <= 0, '模試の記録: 1回ごとの記録が一覧に並ぶ(横はみ出しなし)', await row.innerText());
      await page.click('#main-nav [data-nav="stats"]');
      await page.click('[data-tab="log"]');
      await page.locator('button.history-item').click();
      ok(await hash() === place, '模試の記録: 成績タブの学習履歴からも、その回の見直しを開ける', await hash());
      // 記録を見る → 新しい模試を始める → 「戻る」: 記録に戻り、始めた模試は中断として残る
      await page.click('#result-back');
      await page.locator('#mock-log button.pick-row').click();
      await wait(60); // 続けざまに開くと、1回の操作とみなされて履歴がまとまるため
      await page.evaluate(() => { Quiz.start(Exam.config({ count: 20, minutes: 38 }, AP.questions.slice(0, 20))); });
      await page.click('#view-quiz .choice[data-i="1"]');
      await page.evaluate(() => history.back());
      await wait(150);
      ok(await hash() === place && await page.locator('.score-big').count() === 1 && await page.evaluate(() => (Quiz.loadMock() || {}).answered) === 1, '模試の記録: 途中の模試から「戻る」で記録に戻っても、途中の模試は残る', await hash());
      await page.evaluate(() => Quiz.discardMock());
      // 消すと、一覧とグラフから外れる
      page.once('dialog', (d) => d.accept());
      await page.click('#result-remove');
      await wait(80);
      ok(await hash() === '#exam' && await page.locator('#mock-log button.pick-row').count() === 0 && await page.locator('.mt-col').count() === 2, '模試の記録: 要らない回の記録は消せる');
      await page.goto(`${BASE}${place}`);
      await page.waitForSelector('.exam-option');
      ok(await page.locator('#view-exam').isVisible(), '模試の記録: 消した回の場所を開くと、模試タブが出る');
    }

    // ---- 午後演習の一覧 ----
    {
      const menu = () => page.evaluate(() => { Afternoon.leave(); App.navigate('practice'); Afternoon.renderMenu(); });
      const up = () => page.locator('.next-up').innerText();
      const opened = () => page.locator('.case-group').evaluateAll((g) => g.filter((x) => x.open).map((x) => x.dataset.group).join());
      const clear = (id) => page.evaluate((x) => Store.setCaseResult(x, 83, true), id);
      await page.evaluate(() => Plan.setPmChosen(['db', 'nw', 'pm', 'sm']));
      await menu();
      const height = () => page.evaluate(() => document.documentElement.scrollHeight);
      ok(await height() < 844 * 5 && await overflow(page) <= 0, '午後演習の一覧: スマホでも、長文と過去問の一覧まで含めて5画面に収まる(前は8画面以上)', await height());
      ok((await up()).includes('次に解く1題') && (await up()).includes('標的型攻撃への対応') && await opened() === 'sec', '午後演習の一覧: いちばん上で次の1題を案内し、その分野だけを開いておく', [await up(), await opened()]);
      ok((await page.locator('[data-case="case-sec2"].pick-row').innerText()).includes('脆弱性の名前と対策'), '午後演習の一覧: 各行に、問われることを出す');
      ok(await page.evaluate(() => !document.getElementById('pm-fields').open) && (await page.locator('.pf-sum').innerText()).includes('問5 ネットワーク・問6 データベース・問9'), '午後演習の一覧: 4分野を選んだあとは、分野の選択をたたんで名前だけを出す', await page.locator('.pf-sum').innerText());
      await page.click('#pm-fields > summary');
      await page.click('[data-field="audit"]');
      await page.click('[data-field="audit"]');
      ok(await page.locator('.pf-grid').isVisible(), '午後演習の一覧: 分野を選び直しているあいだは、たたまない');
      await page.click('.pf-fold');
      ok(!(await page.locator('.pf-grid').isVisible()) && await page.locator('.pf-sum').isVisible(), '午後演習の一覧: 選び終えたら、分野の選択をたためる');
      // 1つの分野を続けず、クリアした数の少ない分野から順に出す
      const order = [];
      for (let i = 0; i < 6; i++) { const id = await page.evaluate(() => Plan.nextCase().id); order.push(id); await clear(id); }
      ok(order.join() === 'case-sec,case-nw,case-db,case-pm,case-sm,case-sec2', '午後演習の一覧: 次の1題は、必須と選んだ分野を1題ずつ順に回る', order);
      await menu();
      ok((await page.locator('[data-case="case-sec"].pick-row').textContent()).includes('✓ クリア 83%') && (await page.locator('.case-group[data-group="sec"] .cg-count').innerText()) === '6題・クリア 2', '午後演習の一覧: クリアした演習に印と点数が付く');
      ok((await up()).includes('支店の新設') && await opened() === 'nw', '午後演習の一覧: 進むと、案内する1題と開いておく分野が変わる', [await up(), await opened()]);
      // 途中の演習があれば、それを先に案内する
      await page.click('.case-group[data-group="pm"] > summary');
      await page.click('[data-case="case-pm3"].pick-row');
      await page.waitForSelector('.case-layout');
      await page.locator('.case-layout .choice').first().click();
      await page.click('.case-crumb [data-back]');
      await page.waitForSelector('.next-up');
      ok((await up()).includes('途中の演習') && (await up()).includes('リスクマネジメント') && (await up()).includes('続きから') && (await page.locator('[data-case="case-pm3"].pick-row').innerText()).includes('途中'), '午後演習の一覧: 途中で離れた演習があれば、いちばん上から続きを始められる', await up());
      await page.click('.next-up');
      ok(await page.evaluate(() => location.hash) === '#practice/case/case-pm3', '午後演習の一覧: 案内から、その演習が開く');
      // 過去問の表: スマホでは新しい5回分だけを出し、前の回も出せる
      await menu();
      const cells = () => page.locator('.pp-row').first().locator('.pp-cell:visible').count();
      ok(await cells() === 5, '午後の過去問の表: スマホでは、まず新しい5回分を出す', await cells());
      await page.click('#pp-more');
      ok(await cells() === 10 && await page.locator('#pp-more').count() === 0, '午後の過去問の表: 押すと10回分を出す', await cells());
    }

    // ---- 要点の「隠して思い出す」 ----
    {
      await page.evaluate(() => { Afternoon.leave(); App.navigate('cards'); Cards.open('points'); });
      const first = page.locator('.pt-list li').first();
      const plainText = await first.innerText();
      await page.click('[data-ppart="security"]');
      const inView = await page.locator('.pt-chips .is-active').evaluate((x) => { const r = x.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; });
      ok(inView, '要点まとめ: スマホで分野を選んでも、選んだボタンが見えている');
      ok(await page.locator('.pt-sec').count() > 5 && await page.locator('.pt-hide').count() === 0 && await page.locator('.pt-star').count() === 0, '要点まとめ: ふだんは節ごとに、そのまま読める');
      const h0 = await page.locator('.pt-body').evaluate((x) => x.offsetHeight);
      await page.click('#pt-quiz');
      const row = (text) => page.locator('.pt-list li', { hasText: text }).first();
      const hidden = () => page.locator('.pt-hide:not(.is-open)').count();
      const color = (l) => l.evaluate((x) => getComputedStyle(x).color);
      const n = await hidden();
      const pk = row('公開鍵:');
      ok(n > 100 && (await color(pk.locator('.pt-hide').first())).endsWith(', 0)'), '要点まとめ: 「隠して思い出す」で、説明のところが見えなくなる', [n, h0]);
      ok((await pk.locator('.pt-hide').first().getAttribute('aria-label')).includes('隠れています'), '要点まとめ: 隠れているところは、読み上げでも答えを読まない');
      const tall = await pk.evaluate((x) => x.offsetHeight);
      await pk.click({ position: { x: 5, y: 10 } });
      ok(await hidden() === n - 1 && await pk.locator('.pt-hide').first().evaluate((x) => x.classList.contains('is-open')), '要点まとめ: 行のどこを押しても、次の1つが見える');
      ok(!(await pk.locator('.pt-star').isVisible()), '要点まとめ: 見終わるまでは、印のボタンを出さない');
      await pk.click({ position: { x: 5, y: 10 } });
      await page.waitForTimeout(250);
      ok(await pk.locator('.pt-star').isVisible() && !(await color(pk.locator('.pt-hide').last())).endsWith(', 0)') && await pk.evaluate((x) => x.offsetHeight) === tall, '要点まとめ: 全部見えると印を付けられる(見えても行の高さは変わらない)');
      await pk.locator('.pt-hide').first().click();
      ok(await hidden() === n - 1, '要点まとめ: 見えているところを押すと、また隠れる');
      await pk.locator('.pt-hide').first().press('Enter');
      ok(await hidden() === n - 2, '要点まとめ: キーボードでも見られる');
      // 思い出せなかったものに印を付け、それだけを見直す
      await pk.locator('.pt-star').click();
      ok(await hidden() === n - 2 && (await page.locator('.pt-marked').innerText()).includes('見直す(1)'), '要点まとめ: 印を付けると、「見直す」に数が出る');
      await page.reload();
      await page.waitForSelector('.pt-marked');
      await page.click('.pt-marked');
      ok(await page.locator('.pt-list li').count() === 1 && (await page.locator('.pt-list li').innerText()).includes('公開鍵:') && await page.locator('.pt-star').innerText() === '★', '要点まとめ: 読み込み直しても、印を付けた要点だけを見直せる');
      await page.emulateMedia({ media: 'print' });
      await page.evaluate(() => { document.querySelector('.pt-tools').style.setProperty('display', 'flex', 'important'); document.getElementById('pt-quiz').click(); });
      ok(!(await color(page.locator('.pt-hide').first())).endsWith(', 0)') && !(await page.locator('.pt-star').isVisible()), '要点まとめ: 印刷では、隠さずに全部出す');
      await page.emulateMedia({ media: 'screen' });
      await page.locator('.pt-star').click();
      ok(await page.locator('.pt-list li').count() === 1 && await page.locator('.pt-marked').isVisible(), '要点まとめ: 印を外した要点は、選び直すまでその場に残る(押し間違えても戻せる)');
      await page.click('[data-ppart="all"]');
      ok(!(await page.locator('.pt-marked').isVisible()) && (await page.locator('.pt-list li').first().innerText()).startsWith(plainText.slice(0, 5)), '要点まとめ: 印がなくなると、「見直す」は消える');
      ok(await overflow(page) <= 0, '要点まとめ: 隠した状態でも横はみ出しなし');
      // 教材の終わりの「まとめて見直す」でも使える
      await page.evaluate(() => Course.openLesson('database-3'));
      await page.click('.lesson-summary > summary');
      ok(await page.locator('#ls-points .pt-list li').count() >= 15 && await page.locator('#ls-points .pt-hide').count() === 0, '教材のまとめ: 開くと、要点が節ごとに並ぶ');
      await page.click('#ls-quiz');
      const ls = page.locator('#ls-points .pt-list li').first();
      const left = await page.locator('#ls-points .pt-hide:not(.is-open)').count();
      await ls.click({ position: { x: 5, y: 10 } });
      ok(left > 15 && await page.locator('#ls-points .pt-hide:not(.is-open)').count() === left - 1, '教材のまとめ: 「隠して思い出す」で、1つずつ確かめられる', left);
      await page.click('#ls-quiz');
      ok(await page.locator('#ls-points .pt-hide').count() === 0, '教材のまとめ: 答えをすべて表示に戻せる');
    }
    await ctx.close();
  });

  // ---- T. 新しいテーマ(直近の試験で増えた論点)と、記述式の答え方 ----
  await section('T', async () => {
  for (const [name, vp] of VPS) {
    const now = new Date('2026-12-23T09:00:00').getTime(); // 科目Aの45日前
    const st = seeded(now);
    Object.assign(st.prefs, { courseOrder: 'site', examDate: '2027-02-06', examBDate: '2027-03-03' });
    const { ctx, page } = await newPage(browser, vp, st, errors, `trend-${name}`);
    await page.clock.setFixedTime(new Date(now));
    await page.goto(BASE);
    await page.waitForSelector('.trend-card');
    const T = `新しいテーマ(${name})`;
    // 基礎の途中: 一覧には出すが、開かず、今日のメニューにも入れない
    ok(!(await page.locator('.trend-card').getAttribute('open') !== null) && await page.locator('.task-row[data-act="trend"]').count() === 0,
      `${T}: 基礎の教材が残っているうちは、たたんでおき、今日のメニューに出さない`);
    ok(/ユニット 10\/35 .*新しいテーマ 0\/14/.test(await page.locator('.map-progress').innerText()), `${T}: 進み具合は、基礎の35ユニットと分けて数える`, await page.locator('.map-progress').innerText());
    // 基礎を一周すると、今日のメニューに入る
    await page.evaluate(() => { Order.units().forEach((u) => Store.setUnitResult(u.id, u.checks.length, u.checks.length, true)); App.goHome(); });
    const row = page.locator('.task-row[data-act="trend"]');
    ok(await row.count() === 1 && await page.locator('.trend-card[open]').count() === 1, `${T}: 基礎を一周したら、今日のメニューに入り、一覧も開く`);
    const rows = await page.locator('.trend-card .unit-row').evaluateAll((rs) => rs.map((r) => r.textContent.replace(/\s/g, '')));
    const asked = rows.filter((t) => /直近8回で/.test(t)).map((t) => Number(/直近8回で(\d+)問/.exec(t)[1]));
    ok(rows.length === 18 && rows.slice(14).every((t) => /まだ出ていない論点/.test(t)), `${T}: まだ出ていない新しい論点の4ユニットを、出た論点とは別に、最後に並べる`, rows.slice(14));
    ok(asked.length === 14 && asked.every((n, i) => !i || asked[i - 1] >= n), `${T}: 出た数の多い順に並ぶ`, asked);
    const total = asked.reduce((a, b) => a + b, 0);
    ok((await page.locator('.trend-note').first().innerText()).includes(`合わせて${total}問`), `${T}: 説明にある問題の数が、一覧の合計と合う`, total);
    ok(await overflow(page) <= 0, `${T}: ホームで横はみ出しなし`);
    await row.click();
    await page.waitForSelector('#view-lesson .sec-seen');
    const lesson = await page.evaluate(() => {
      const v = document.querySelector('#view-lesson');
      const a = v.querySelector('.sec-seen a');
      return { tag: v.querySelector('.lesson-part-tag').textContent, text: a.textContent, href: a.href, target: a.target,
        secs: v.querySelectorAll('.lesson-section').length, hash: location.hash, next: (v.querySelector('.lesson-pager') || v).textContent.includes('次のユニット') };
    });
    ok(/^新しいテーマ/.test(lesson.tag) && /^#lesson\/trend-/.test(lesson.hash) && lesson.secs >= 4, `${T}: 今日のメニューから教材が開く`, lesson);
    ok(/^令和[4-7]年[春秋] 問\d+$/.test(lesson.text) && /^https:\/\/www\.ap-siken\.com\/kakomon\/0[4-7]_(haru|aki)\/q\d+\.html$/.test(lesson.href) && lesson.target === '_blank',
      `${T}: 節に、出た回と、解説ページへのリンクが付く`, lesson);
    ok(await overflow(page) <= 0, `${T}: 教材で横はみ出しなし`);
    if (name === 'sp') await page.screenshot({ path: path.join(OUT, 'sp-trend-lesson.png'), fullPage: true });
    // 文章の多い表は、スマホではカードに並べ替える。どのユニットにも、数文字ごとに折り返す表がない
    if (name === 'sp') {
      const now2 = await page.evaluate(() => location.hash);
      const tables = await page.evaluate(async () => {
        const bad = []; let n = 0, cards = 0;
        for (const u of AP.lessons.flatMap((l) => l.units)) {
          Course.openLesson(u.id);
          await new Promise((next) => setTimeout(next, 5));
          document.querySelectorAll('#view-lesson .lesson-table').forEach((t) => {
            n += 1; if (t.classList.contains('is-stack')) cards += 1;
            t.querySelectorAll('td, th').forEach((c) => {
              if (!c.offsetParent) return;
              if (t.classList.contains('is-stack') && getComputedStyle(c, '::before').whiteSpace === 'nowrap' && c !== c.parentNode.firstElementChild) bad.push(`${u.id}: 見出しが中身に重なる ${c.dataset.label}`);
              const range = document.createRange(); range.selectNodeContents(c);
              const lines = Math.round(range.getBoundingClientRect().height / (parseFloat(getComputedStyle(c).lineHeight) || 20));
              if (lines >= 4 && [...c.textContent].length / lines < 6) bad.push(`${u.id}: ${c.textContent}`);
            });
          });
        }
        return { n, cards, bad };
      });
      ok(tables.n >= 45 && tables.cards >= 25 && tables.bad.length === 0, 'スマホ: 文章の多い表はカードに並べ替え、数文字ごとに折り返す表がない', tables);
      await page.evaluate((h) => { location.hash = h; }, now2);
      await page.waitForFunction((h) => location.hash === h && document.querySelector('#view-lesson .sec-seen'), now2);
    }
    // 確認テスト: 間違えると、選択肢ごとの説明が付く。合格すると、新しいテーマだけが1つ進む
    const unit = await page.evaluate(() => location.hash.split('/')[1]);
    await page.click('#lesson-to-check');
    await answer(page, false);
    ok(await page.locator('#view-quiz .choice-note').count() >= 1, `${T}: 確認テストで、不正解の選択肢に説明が付く`);
    await page.click('#quiz-next-btn');
    await finishQuiz(page, () => true);
    ok(await page.evaluate((u) => Store.isUnitCleared(u), unit), `${T}: 確認テストに合格すると、ユニットが完了になる`);
    await page.evaluate(() => App.goHome());
    ok(/ユニット 35\/35 .*新しいテーマ 1\/14/.test(await page.locator('.map-progress').innerText()), `${T}: 基礎の数はそのままで、新しいテーマだけが進む`, await page.locator('.map-progress').innerText());
    ok(/今日 1ユニット 完了\(残り13\)/.test(await row.innerText()) && await page.locator('.task-row[data-act="trend"].is-done').count() === 1, `${T}: 1つ終えると、今日の分は完了になる`, await row.innerText());
    // 用語カード・要点・検索・合格予測にも入る
    await page.evaluate(() => App.navigate('cards'));
    const term = await page.locator('.card-face.front .cf-term').innerText();
    ok(await page.evaluate(([t, u]) => AP.terms.some((x) => x.term === t && x.unit === u), [term, unit]), `${T}: 終えたユニットの用語が、新しいカードの先頭に来る`, term);
    await page.evaluate(() => { location.hash = '#cards/points'; });
    await page.waitForFunction(() => /新しいテーマ/.test(document.querySelector('#view-cards').textContent), null, { timeout: 4000 }).catch(() => {});
    ok(/新しいテーマ/.test(await page.locator('#view-cards').innerText()), `${T}: 要点まとめに「新しいテーマ」がある`);
    await page.evaluate(() => { location.hash = '#search/' + encodeURIComponent('タックマンモデル'); });
    await page.waitForFunction(() => /タックマンモデル/.test(document.querySelector('#view-search').textContent), null, { timeout: 4000 }).catch(() => {});
    ok(/チームの育ち方/.test(await page.locator('#view-search').innerText()), `${T}: 検索で見つかる`);
    const score = async () => { await page.evaluate(() => { App.goHome(); App.navigate('stats'); }); return Number((await page.locator('.forecast-score').innerText()).match(/\d+/)[0]); };
    await page.evaluate(() => { AP.parts.forEach((p) => { for (let i = 0; i < 60; i++) Store.recordAnswer(p.id, i % 5 > 0); }); });
    const s1 = await score();
    await page.evaluate(() => Order.trendUnits().forEach((u) => Store.setUnitResult(u.id, u.checks.length, u.checks.length, true)));
    const s2 = await score();
    // 模試: 新しいテーマの問題は、終えたユニットの分だけが、本番に近い割合で混ざる
    const mock = (cleared) => page.evaluate((ids) => {
      const keep = Store.isUnitCleared; let got = null; const go = Quiz.start;
      Store.isUnitCleared = (id) => (Order.isTrend(id) ? ids.includes(id) : keep(id));
      Quiz.start = (c) => { got = c.questions; };
      App.navigate('exam'); document.querySelector('[data-plan="2"]').click();
      Quiz.start = go; Store.isUnitCleared = keep;
      const t = got.filter((q) => q.unitId && Order.isTrend(q.unitId));
      return { n: new Set(got.map((q) => q.qid)).size, t: t.length, other: t.filter((q) => !ids.includes(q.unitId)).length };
    }, cleared);
    const none = await mock([]), one = await mock(['trend-dx']), all = await mock(await page.evaluate(() => Order.trendUnits().map((u) => u.id)));
    ok(none.t === 0 && one.t >= 1 && one.t <= 6 && one.other === 0 && all.t >= 16 && all.t <= 26 && [none, one, all].every((x) => x.n === 80),
      `${T}: 模試には、終えたユニットの問題だけが、本番に近い割合で混ざる`, { none, one, all });
    ok(s2 >= s1 + 3 && s2 <= s1 + 12, `${T}: すべて終えると、合格予測が、出た問題の割合に応じて上がる`, [s1, s2]);
    ok((await page.locator('.st-sub').first().innerText()) === '新しいテーマ 14/14', `${T}: 成績に、終えた数が出る`);
    await page.evaluate(() => App.goHome());
    ok(await page.locator('.trend-card .part-status').innerText() === '完了' && await page.locator('.task-row[data-act="trend"].is-done').count() === 1, `${T}: すべて終えたら、完了と表示する`);
    // 出た論点を終えると、まだ出ていない新しい論点を「時間があれば」にすすめる(今日の分には数えない)
    const extra = page.locator('.task-row.is-extra[data-act="trend"]');
    ok(await extra.count() === 1 && /^新しい論点/.test(await extra.locator('.tr-label').innerText()) && !(await page.evaluate(() => Plan.compute().tasks.find((t) => !t.done && !t.optional && t.act === 'trend'))),
      `${T}: 出た論点を終えたら、新しい論点を「時間があれば」にすすめる`);
    await extra.click();
    await page.waitForSelector('#view-lesson .lesson-meta');
    ok(/直近8回には出ていない、新しい論点/.test(await page.locator('.lesson-meta').innerText()) && await page.locator('#view-lesson .sec-seen').count() === 0, `${T}: 新しい論点の教材には、出た回の代わりに、その旨を書く`);
    await page.evaluate(() => App.goHome());
    // この回が最後の試験であることを、試験日の設定に載せる
    ok((await page.locator('.last-exam').first().textContent()).includes('最後の回'), `${T}: いまの試験が最後の回であることを、試験日の設定に載せている`);

    // 記述式の答え方: 説明・書く前のヒント・答案の形のチェック
    await page.evaluate(() => { location.hash = '#practice/cases'; });
    await page.waitForSelector('#write-guide');
    await page.click('#write-guide > summary');
    ok(await page.locator('#write-guide tbody tr').count() === 6 && await overflow(page) <= 0, `記述式(${name}): 聞かれ方ごとの答え方が、表で見られる`);
    await page.evaluate(() => Afternoon.start('case-db', true));
    for (let i = 0; i < 5; i++) {
      const a = await page.evaluate((n) => AP.cases.find((c) => c.id === 'case-db').questions[n].answer, i);
      await page.click(`.case-q .choice[data-i="${a}"]`);
      await page.click('#case-next');
    }
    await page.waitForSelector('#write-input');
    ok(await page.locator('.write-hint[open]').count() === 0, `記述式(${name}): ヒントは、開くまで見せない`);
    await page.click('.write-hint > summary');
    ok(/理由[\s\S]*「〜から」か「〜ため」で終える[\s\S]*24字くらい/.test(await page.locator('.write-hint').innerText()), `記述式(${name}): 設問に合わせたヒントが出る`, await page.locator('.write-hint').innerText());
    await page.fill('#write-input', '単価が変わることがある');
    await page.click('#write-reveal');
    ok(await page.locator('.form-check li.ng').count() === 2 && await page.locator('.write-hint').count() === 0, `記述式(${name}): 短すぎる答案と、文の終わり方が合わない答案を知らせる`, await page.locator('.form-check').innerText());
    await page.evaluate(() => { const q = AP.cases.find((c) => c.id === 'case-db').questions[5]; window.__box = [Write.checkBox(q, q.model), Write.checkBox(q, '')]; });
    ok(await page.evaluate(() => !/class="ng"/.test(window.__box[0]) && /class="ok"/.test(window.__box[0]) && window.__box[1] === ''), `記述式(${name}): 解答例はチェックを通り、何も書かなければ出さない`);
    ok(await overflow(page) <= 0, `記述式(${name}): 横はみ出しなし`);
    await ctx.close();
  }
  });

  // ---- S. 過去問と教材の対応: 出た回・よく出る順・過去問ノートから教材へ・本番と同じ配分の模試 ----
  await section('S', async () => {
  for (const [name, vp] of VPS) {
    const T = `過去問との対応(${name})`, early = new Date('2026-12-23T09:00:00').getTime();
    const st = seeded(early);
    Object.assign(st.prefs, { courseOrder: 'site', examDate: '2027-02-06', examBDate: '2027-03-03' });
    const { ctx, page } = await newPage(browser, vp, st, errors, `seen-${name}`);
    await page.clock.setFixedTime(new Date(early));
    await page.goto(BASE);
    await page.waitForSelector('.part-card');
    const num = (t) => Number(/直近8回(?:の試験)?で(\d+)問/.exec(String(t).replace(/\s/g, ''))[1]);
    // 学習マップ: 出たことのあるユニットには、どれも出た問題の数が付く(1問は1つのユニットにだけ数えるので、合計は640問)
    const rows = await page.locator('.unit-row').evaluateAll((rs) => rs.map((r) => r.textContent));
    const fresh = rows.filter((t) => t.includes('まだ出ていない論点')), asked = rows.filter((t) => !fresh.includes(t));
    ok(fresh.length === 4 && asked.length === 49 && asked.reduce((n, t) => n + num(t), 0) === 640, `${T}: 出たことのある全ユニットに出た問題の数が付き、合計が8回分の640問になる`, `${asked.length}+${fresh.length}`);
    await page.evaluate(() => document.querySelectorAll('.part-card').forEach((d) => { d.open = true; }));
    ok(await overflow(page) <= 0, `${T}: 学習マップで横はみ出しなし`);
    ok(await page.locator('.task-row[data-act="points"]').count() === 0, `${T}: 基礎固めの時期は、よく出る順の見直しをメニューに入れない`);

    // 教材: 節の見出しの下には出た数だけを出し、押すと出た回が開く
    await page.evaluate(() => Course.openLesson('computer-5'));
    ok(num(await page.locator('.lesson-meta').innerText()) === num(rows.find((t) => t.includes('仮想化とクラウド'))), `${T}: 基礎の教材にも、出た問題の数が出る`);
    const seen = page.locator('.sec-seen').filter({ has: page.locator('a:nth-of-type(5)') }).first();
    const links = seen.locator('a:visible'), all = num(await seen.locator('summary').innerText());
    ok(all > 4 && await links.count() === 0 && /^直近8回で\d+問出た$/.test((await seen.innerText()).replace(/\s/g, '')), `${T}: 節の見出しの下には、出た数だけが出る`, await seen.innerText());
    await seen.locator('summary').click();
    ok(await links.count() === all, `${T}: 出た数を押すと、すべての回が出る`, await links.count());
    await page.keyboard.press('Enter');
    ok(await links.count() === 0, `${T}: もう一度押すと閉じる(キーボードでも)`);
    await seen.locator('summary').click();
    ok(await overflow(page) <= 0, `${T}: 教材で横はみ出しなし`);

    // 確認テストの結果: 読み直す節に、出た数を添える
    if (name === 'pc') {
      await page.evaluate(() => Course.openLesson('computer-5'));
      await page.click('#lesson-to-check');
      await finishQuiz(page, (n) => n > 2);
      ok(await page.locator('.rv-lesson').count() >= 3 && /^直近8回で\d+問 出た論点$/.test(await page.locator('.rv-asked').first().innerText()), `${T}: 結果の「教材で確認」に、その論点が出た数を添える`);
    }

    // よく出る順: 仕上げの時期になると、今日のメニューに入る
    const late = new Date('2027-02-02T09:00:00').getTime();
    await page.clock.setFixedTime(new Date(late));
    await page.evaluate(() => { Order.units().concat(Order.trendUnits()).forEach((u) => Store.setUnitResult(u.id, u.checks.length, u.checks.length, true)); App.goHome(); });
    const task = page.locator('.task-row[data-act="points"]');
    ok(await task.count() === 1 && /8節/.test(await task.innerText()) && /直近8回で\d+問/.test(await task.innerText()), `${T}: 仕上げの時期は、要点をよく出る順に思い出す課題が入る`, await task.allInnerTexts());
    await task.click();
    await page.waitForSelector('.rk-card');
    const info = await page.evaluate(() => {
      const n = (sel) => [...document.querySelectorAll(sel)].map((x) => parseInt(x.textContent, 10));
      return { hash: location.hash, order: n('.rk-card .rk-n'), stages: [...document.querySelectorAll('.rk-stage')].map((x) => x.textContent.replace(/\s/g, '')), hidden: document.querySelectorAll('.rk-card .pt-hide').length,
        total: Order.seenSections().length, note: document.querySelector('.rk-note').textContent, end: document.querySelector('.rk-end').hidden };
    });
    ok(info.hash === '#cards/points/rank' && info.order.length > 30 && info.order.every((n, i) => n >= 5 && (!i || info.order[i - 1] >= n)) && info.hidden > 100 && info.end, `${T}: 出た数の多い順に、答えを隠した要点が並ぶ`, info);
    const counts = info.stages.map((t) => Number(/0\/(\d+)節/.exec(t)[1]));
    ok(counts.length === 4 && counts.reduce((a, b) => a + b, 0) === info.total && counts[0] === info.order.length, `${T}: 4つの段の節の数を合わせると、過去問に出た節の数になる`, info.stages);
    ok(await overflow(page) <= 0, `${T}: よく出る順で横はみ出しなし`);
    await page.screenshot({ path: path.join(OUT, `${name}-rank.png`) });
    // 見直した印: 並びは変えずに数だけ進み、今日の分を終えると、メニューが完了になる
    const key0 = await page.locator('.rk-card').first().getAttribute('data-key');
    for (let i = 0; i < 8; i++) await page.locator('.rk-check').nth(i).click();
    await page.locator('.rk-check').nth(7).click(); await page.locator('.rk-check').nth(7).click(); // 外して付け直しても、2回数えない
    ok(await page.locator('.rk-card').first().getAttribute('data-key') === key0 && await page.locator('.rk-card.is-done').count() === 8
      && (await page.locator('.rk-stage.is-active small').innerText()) === `8/${counts[0]}節`, `${T}: 見直した印を付けると、並びはそのままで、数が進む`);
    await page.evaluate(() => App.goHome());
    ok(/今日 8節 見直しました/.test(await task.innerText()) && await page.locator('.task-row[data-act="points"].is-done').count() === 1, `${T}: 今日の分を終えると、メニューが完了になる`, await task.innerText());
    // 次に開くと、まだ見直していない節から始まる。読み込み直しても、印と画面が残る
    await page.evaluate(() => { location.hash = '#cards/points/rank'; });
    await page.waitForSelector('.rk-old');
    await page.reload();
    await page.waitForSelector('.rk-old');
    ok(await page.locator('.rk-grid').first().locator('.rk-card').count() === counts[0] - 8 && /見直した節\(8\)/.test(await page.locator('.rk-old summary').innerText()), `${T}: 次は、まだ見直していない節から始まる(読み込み直しても残る)`);
    // 段を変えて教材を開き、戻ると、見ていた段のまま
    await page.locator('.rk-stage').nth(2).click();
    const h = await page.locator('.rk-card .pt-unit-title span').first().evaluate((e) => e.firstChild.textContent);
    await page.locator('.rk-card .pt-open').first().click();
    await page.waitForSelector('#view-lesson .lesson-section.is-found');
    ok((await page.locator('.lesson-section.is-found h3').innerText()) === h, `${T}: 「教材」を押すと、その節が開く`, h);
    await page.goBack();
    await page.waitForSelector('.rk-stage');
    ok((await page.locator('.rk-stage.is-active b').innerText()) === '2問' && await page.locator('.rk-n').first().innerText() === '2問', `${T}: 教材から戻ると、見ていた段のまま`);
    // 絞り込みは、すべての段から探す
    await page.fill('#pt-search', 'RAID');
    await page.waitForFunction(() => document.querySelectorAll('.rk-card').length > 0 && document.querySelectorAll('.rk-card').length < 12);
    ok(await page.locator('.rk-card li').evaluateAll((ls) => ls.every((l) => /raid/i.test(l.textContent.normalize('NFKC')))), `${T}: 絞り込むと、すべての段から探す`);
    await page.fill('#pt-search', '');
    await page.waitForSelector('.rk-note');
    // 段をすべて見直すと、次の段へ案内する。印を外して、もう一度見直せる
    await page.evaluate(() => { document.querySelectorAll('.rk-stage')[3].click(); });
    const last = await page.locator('.rk-card').count();
    await page.evaluate(() => document.querySelectorAll('.rk-check').forEach((b) => b.click()));
    ok(await page.locator('.rk-end').isVisible() && await page.locator('.rk-end [data-stage]').count() === 0 && (await page.locator('.rk-stage').nth(3).locator('small').innerText()) === `${last}/${last}節`, `${T}: 段を終えると、その案内が出る(最後の段には「次の段」がない)`);
    await page.click('#rk-again');
    ok(!(await page.locator('.rk-end').isVisible()) && (await page.locator('.rk-stage').nth(3).locator('small').innerText()) === `0/${last}節`, `${T}: 印を外して、もう一度見直せる`);

    // 過去問ノート: 間違えた問題から、その論点を教えている節へ
    await page.evaluate(() => { [3, 15, 53].forEach((no) => Store.setPastMark('r07a', no, 'w')); Store.setPastMark('r07s', 57, 'w'); Store.setPastMark('r03a', 5, 'w'); PastNote.open('r03a'); });
    ok(await page.locator('.pn-item').count() === 1 && await page.locator('.pn-lesson, .pn-topic').count() === 0, `${T}: 直近8回より前の回には、教材への案内を出さない`);
    await page.evaluate(() => PastNote.open('r07a'));
    const want = await page.evaluate(() => [3, 15, 53].map((no) => Order.sectionAt(`r07a-${no}`).sec.h));
    ok((await page.locator('.pn-item .pn-lesson').allInnerTexts()).every((t, i) => t.includes(want[i])) && await page.locator('.pn-item .pn-lesson').count() === 3, `${T}: 間違えた問題ごとに、読む教材の節が出る`, want);
    const tops = await page.evaluate(() => PastNote.topics().map((t) => [t.miss, t.x.tags.length]));
    ok(tops.every((t, i) => !i || tops[i - 1][0] > t[0] || (tops[i - 1][0] === t[0] && tops[i - 1][1] >= t[1])) && await page.locator('.pn-topic').count() === 3, `${T}: 先に読み直す教材は、間違いの多い順・よく出る順`, tops);
    ok(await overflow(page) <= 0, `${T}: 過去問ノートで横はみ出しなし`);
    await page.locator('.pn-item .pn-lesson').nth(1).click();
    await page.waitForSelector('#view-lesson .lesson-section.is-found');
    ok((await page.locator('.lesson-section.is-found h3').innerText()) === want[1], `${T}: 押すと、その節が開く`);
    await page.goBack();
    await page.waitForSelector('.pn-wrap');
    await page.evaluate(() => App.navigate('stats', 'past'));
    ok(await page.locator('#past-topics .pn-topic').count() === 3 && await overflow(page) <= 0, `${T}: 成績にも、先に読み直す教材が出る`);
    await page.evaluate(() => {
      Cards.open('points', 'rank'); App.show('cards');
      document.querySelectorAll('.rk-stage')[Rank.stages().findIndex((s) => s.items.some((x) => x.tags.includes('r07a-15')))].click();
    });
    ok(await page.locator('.rk-miss').count() >= 1, `${T}: よく出る順に、過去問で間違えた論点の印が付く`);

    // 模試: 分野ごとの出題数が、本番(基礎7・コンピュータ18・DB5・NW5・セキュリティ10・開発5・マネジメント10・ストラテジ20)と同じ
    const mix = await page.evaluate(() => {
      const count = (i) => { let got = null; const go = Quiz.start; Quiz.start = (c) => { got = c.questions; }; App.navigate('exam'); document.querySelector(`[data-plan="${i}"]`).click(); Quiz.start = go; return AP.parts.map((p) => got.filter((q) => q.partId === p.id).length); };
      return [0, 1, 2].map(count);
    });
    ok(mix[2].join() === '7,18,5,5,10,5,10,20' && [20, 40].every((n, i) => mix[i].reduce((a, b) => a + b, 0) === n && mix[i].every((x, k) => Math.abs(x - (mix[2][k] * n) / 80) < 1)), `${T}: 模試の分野ごとの出題数が、本番の並びと同じ割合になる`, mix);
    await ctx.close();
  }
  });

  // ---- R. 科目Bの長文(本番サイズの問題・11問) ----
  // 表示中の問題の解答欄に、まとめて答えを入れる(正解か解答例。bad は違う答え、skip は空のまま)
  const fillIn = (page, id, o) => page.evaluate(([pid, bad, skip]) => {
    const put = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
    Paper.slots(AP.papers.find((p) => p.id === pid)).forEach((x) => {
      if (skip.includes(x.key)) return;
      const ng = bad.includes(x.key), box = document.getElementById(`pq-${x.key}`);
      if (x.type === 'choice') {
        const n = ng ? (x.it.answer + 1) % x.sub.group.length : x.it.answer;
        if (box) put(box, String(n)); else document.querySelector(`#paper-sheet .choice[data-key="${x.key}"][data-pick="${n}"]`).click();
      } else put(box, ng ? '99999' : x.type === 'write' ? x.it.model : x.type === 'num' ? String(x.it.num) : x.it.accept[0]);
    });
  }, [id, (o && o.bad) || [], (o && o.skip) || []]);
  const setFields = (page, list) => page.evaluate((l) => Plan.setPmChosen(l), list);
  const clockText = (page) => page.locator('#paper-clock').innerText();
  const FIELDS = ['db', 'nw', 'pm', 'sm'];
  const watch = (page) => { const seen = []; const on = { yes: true, seen }; page.on('dialog', (d) => { seen.push(d.message()); if (on.yes) d.accept(); else d.dismiss(); }); return on; };
  const hashOf = (page) => page.evaluate(() => location.hash);
  // 時間を進める。長い時間は一気に進め(1秒ごとの描き直しを省く)、最後の2秒だけ1秒ずつ動かして、画面の時計をそろえる
  const pass = async (page, ms) => { if (ms > 5000) await page.clock.fastForward(ms - 2000); await page.clock.runFor(Math.min(ms, 2000)); };
  await section('R', async () => {
    // ---- 1問ずつ解く(スマホ) ----
    {
      const T0 = new Date('2027-01-16T09:00:00');
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(T0.getTime()), errors, 'paper-sp');
      await page.clock.install({ time: T0 });
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      const dialog = watch(page);
      const run = (ms) => pass(page, ms);
      const y = () => page.evaluate(() => Math.round(window.scrollY));
      const side = () => page.evaluate(() => ['text', 'sheet'].filter((k) => document.getElementById(`paper-${k}`).offsetHeight > 0).join());
      const list = () => page.evaluate(() => { App.navigate('practice'); Afternoon.renderMenu({ focus: 'pm-papers' }); });
      const state = (id) => page.locator(`#pm-papers [data-paper="${id}"] .pick-state`).innerText();
      await setFields(page, FIELDS);
      await list();
      const menu = await page.evaluate(() => ({
        head: document.querySelector('#pm-papers h3').textContent,
        main: [...document.querySelectorAll('#pm-papers > .pick-list [data-paper]')].map((b) => b.dataset.paper).join(),
        rest: document.querySelectorAll('#pm-papers .pq-others [data-paper]').length, open: document.querySelector('#pm-papers .pq-others').open,
        top: document.getElementById('pm-papers').getBoundingClientRect().top,
      }));
      ok(menu.head.includes('12問') && menu.main === 'paper-sec1,paper-sec2,paper-nw1,paper-db1,paper-pm1,paper-sm1' && menu.rest === 6 && !menu.open && menu.top >= 0 && menu.top < 200,
        '長文の一覧: 必須と選んだ分野を問題番号の順に並べ、そのほかの分野はたたんでおく', menu);
      await page.clock.pauseAt(new Date('2027-01-16T09:10:00')); // ここから先は run で進めた分だけ時間がたつ
      await page.click('[data-paper="paper-nw1"]');
      ok(await hashOf(page) === '#practice/paper/paper-nw1' && await side() === 'text' && await clockText(page) === '残り 30:00', '長文: 開くと問題文から始まり、残り時間を出す', [await hashOf(page), await side(), await clockText(page)]);
      // 問題文と設問の行き来: それぞれの読んでいた位置に戻る
      await page.evaluate(() => window.scrollTo(0, 1200));
      await page.click('#paper-sides [data-side="sheet"]');
      const s0 = [await side(), await y()];
      await page.evaluate(() => window.scrollTo(0, 500));
      await page.click('#paper-sides [data-side="text"]');
      const s1 = [await side(), await y()];
      await page.click('#paper-sides [data-side="sheet"]');
      const s2 = [await side(), await y()];
      ok(s0.join() === 'sheet,0' && s1.join() === 'text,1200' && s2.join() === 'sheet,500', '長文(スマホ): 問題文と設問を切り替えても、それぞれの読んでいた位置に戻る', [s0, s1, s2]);
      // 設問の「下線①」「表2」から本文のその場所へ、本文の空欄から解答欄へ
      const seen = (at) => page.evaluate((k) => {
        const r = document.querySelector(`#paper-text [data-at="${k}"]`).getBoundingClientRect(), bar = document.querySelector('.pq-bar').getBoundingClientRect().bottom;
        return r.top >= bar && r.top < innerHeight - 120;
      }, at);
      const jumps = [];
      for (const at of ['①', '表2', 'i', '④']) {
        await page.click('#paper-sides [data-side="sheet"]');
        await page.locator(`#paper-sheet .pq-jump[data-to="${at}"]`).first().click();
        jumps.push([at, await side(), await seen(at)].join());
      }
      ok(jumps.every((j) => j.endsWith('text,true')), '長文: 設問の「下線①」「表2」や空欄を押すと、本文のその場所が見える', jumps);
      await page.locator('#paper-text .pq-blank[data-blank="d"]').first().click();
      ok(await side() === 'sheet' && await page.evaluate(() => document.activeElement.id) === 'pq-1-1-0', '長文: 本文の空欄を押すと、その解答欄に入力できる', await page.evaluate(() => document.activeElement.id));
      await page.keyboard.type('126');
      const w0 = await page.locator('#pq-0-1-0').evaluate((el) => { el.value = 'あ'.repeat(36); el.dispatchEvent(new Event('input', { bubbles: true })); const c = document.querySelector('[data-count="0-1-0"]'); return [c.textContent, c.classList.contains('over')]; });
      ok(await page.inputValue('#pq-1-1-0') === '126' && w0.join() === '36 / 35字,true' && (await page.locator('#paper-sides [data-side="sheet"]').innerText()).includes('2/13'), '長文: 字数を数え、超えたら色を変える。答えた数も出す', [w0, await page.locator('#paper-sides').innerText()]);
      // 数字のキーは、解答欄の外では何もしない(4つの選択肢から選ぶ画面の操作が、混ざらない)
      const ansNow = () => page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('ap-paper-progress') || '{}')['paper-sec1'].ans));
      await page.evaluate(() => { Paper.start('paper-sec1'); });
      await page.click('#paper-sides [data-side="sheet"]');
      await page.locator('#paper-sheet .choice').first().click();
      const keep = await ansNow();
      await page.evaluate(() => document.activeElement.blur());
      for (const k of ['2', '3', 'Enter']) await page.keyboard.press(k);
      ok(await ansNow() === keep && await page.locator('#paper-sheet .choice.is-picked').count() === 1, '長文: 解答欄の外で数字のキーを押しても、答えは変わらない', [keep, await ansNow()]);
      await page.evaluate(() => { Paper.drop('paper-sec1'); App.navigate('practice'); Paper.start('paper-nw1'); });
      // 途中で離れる → 時計が止まり、ホームから続きを始められる
      await run(5 * 60 * 1000);
      const c0 = await clockText(page);
      await page.click('#main-nav [data-nav="home"]');
      const box = await page.locator('#resume-box').innerText();
      await run(10 * 60 * 1000);
      await page.click('#main-nav [data-nav="stats"]');
      await page.click('#main-nav [data-nav="home"]');
      const box2 = await page.locator('#resume-box').innerText();
      await page.click('[data-resume="paper-nw1"]');
      ok(c0 === '残り 25:00' && box.includes('科目Bの長文: 支店のネットワーク') && box.includes('13か所中 2か所まで解答') && box.includes('残り 約25分') && box2 === box && await clockText(page) === '残り 25:00',
        '長文: 途中で離れると時計が止まり、ホームの「途中でやめた問題」から続きを始められる', [c0, box, box2, await clockText(page)]);
      ok(await page.inputValue('#pq-1-1-0') === '126' && await hashOf(page) === '#practice/paper/paper-nw1', '長文: 続きから始めても、書いた答えが残っている');
      await page.reload();
      await page.waitForSelector('#paper');
      ok(await page.inputValue('#pq-1-1-0') === '126' && (await clockText(page)).startsWith('残り 2'), '長文: 読み込み直しても、同じ問題の続き', await clockText(page));
      await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 2000)));
      await page.evaluate(() => history.back());
      await page.waitForFunction(() => !document.getElementById('paper'));
      await page.evaluate(() => history.forward());
      await page.waitForSelector('#paper');
      ok(await hashOf(page) === '#practice/paper/paper-nw1' && await page.inputValue('#pq-1-1-0') === '126', '長文: 「戻る」で前の画面へ、「進む」で続きに戻れる', await hashOf(page));
      // 30分を過ぎても続けられる
      await run(27 * 60 * 1000);
      const late = await page.evaluate(() => { const c = document.getElementById('paper-clock'); return [c.textContent, c.classList.contains('is-late')]; });
      ok(/^30分を過ぎました \+[12]:\d\d$/.test(late[0]) && late[1] && await page.locator('#paper-end').count() === 1, '長文: 30分を過ぎても打ち切らず、超えた時間を出す', late);
      // 採点: 空欄が残っていれば確かめる。a は違う答え、g は空、h は書き方の違う答え
      await fillIn(page, 'paper-nw1', { bad: ['0-0-0'], skip: ['2-0-1', '2-1-0', '3-1-0'] });
      await page.locator('#pq-2-1-0').evaluate((el) => { el.value = 'ポート番号の値'; el.dispatchEvent(new Event('input', { bubbles: true })); });
      await page.click('#paper-sides [data-side="sheet"]');
      dialog.yes = false;
      await page.click('#paper-end');
      const stay = await page.locator('#paper-end').count();
      dialog.yes = true;
      await page.click('#paper-end');
      ok(dialog.seen.length === 2 && dialog.seen[0].includes('まだ答えていないところが2か所') && stay === 1, '長文: 空欄を残して採点しようとすると、確かめる(やめれば続けられる)', dialog.seen);
      const marks = () => page.locator('#paper-sheet .pq-mark').allInnerTexts().then((t) => t.join(''));
      const sum = () => page.locator('.pq-sum').innerText().then((t) => t.replace(/\s+/g, ' '));
      const m0 = await marks();
      ok(m0.replace(/未採点/g, '?') === '×○○??○○?○××○×' && (await sum()).includes('自分で採点するところが、あと3か所') && await page.locator('.pq-clock').innerText() === '',
        '長文の採点: 選択・数値・語句は自動で、記述は自分で採点する(空の解答欄は×)', [m0, await sum()]);
      // 書き方の違いだけなら、自分で○に直せる
      const s3 = await sum();
      await page.click('[data-fix="2-1-0"]');
      const s4 = await sum(), m1 = await marks();
      ok(/^7 \//.test(s3) && /^8 \//.test(s4) && m1.replace(/未採点/g, '?') === '×○○??○○?○×○○×' && await page.locator('[data-fix="2-1-0"]').innerText() === '× に戻す', '長文の採点: 「書き方の違いだけなら ○ にする」で、点に入る', [s3, s4, m1]);
      // 根拠: 本文のその文に色が付き、解説の同じ位置に戻れる
      await page.locator('[data-ev="1-2-0"]').scrollIntoViewIfNeeded();
      const y1 = await y();
      await page.click('[data-ev="1-2-0"]');
      const evi = await page.evaluate(() => {
        const m = [...document.querySelectorAll('#paper-text .pq-ev')], r = m[0].getBoundingClientRect();
        const want = Paper.slots(AP.papers.find((p) => p.id === 'paper-nw1')).find((x) => x.key === '1-2-0').it.ev.map((t) => t.replace(/\[\[|\]\]|__/g, ''));
        return { n: m.length, want: want.length, top: r.top, bar: document.querySelector('.pq-bar').getBoundingClientRect().bottom, h: innerHeight, back: document.querySelector('[data-side="sheet"]').textContent, bg: getComputedStyle(m[0]).backgroundColor };
      });
      ok(evi.n >= evi.want && evi.top >= evi.bar && evi.top < evi.h - 100 && evi.back === '← 解説に戻る' && evi.bg !== 'rgba(0, 0, 0, 0)', '長文の採点: 「根拠を本文で見る」で、答えのもとになる文に色が付いて見える', evi);
      const filledIn = await page.locator('#paper-text .pq-blank[data-blank="d"]').first().evaluate((b) => b.querySelector('i').textContent + b.nextSibling.textContent.trim().slice(0, 2));
      await page.click('#paper-sides [data-side="sheet"]');
      ok(filledIn === '126個あ' && await y() === y1, '長文の採点: 本文の空欄には正解が入り(単位は重ねない)、「解説に戻る」で元の位置に戻る', [filledIn, y1, await y()]);
      // 記述を自分で採点し終えると、結果が出て、記録が残る
      const h0 = await page.evaluate(() => Store.history().length);
      await page.click('.grade-btn[data-key="0-1-0"][data-grade="1"]');
      await page.click('.grade-btn[data-key="1-0-0"][data-grade="0.5"]');
      ok((await sum()).includes('あと1か所') && await page.evaluate(() => Store.caseState('paper-nw1')) === null, '長文の採点: 記述をすべて採点するまでは、記録しない', await page.evaluate(() => Store.caseState('paper-nw1')));
      await page.click('.grade-btn[data-key="1-2-0"][data-grade="1"]');
      const done = await page.evaluate(() => ({ st: Store.caseState('paper-nw1'), act: Store.actsToday().paper, h: Store.history()[0], n: Store.history().length, y: window.scrollY }));
      ok(/^14 \/ 20点\(70%\) 合格ライン\(60%\)を超えました/.test(await sum()) && /かかった時間 3[12]分/.test(await sum()) && done.y === 0, '長文の採点: 採点し終えると、点数とかかった時間を上に出す', await sum());
      ok(done.st.best === 70 && done.st.cleared && done.act === 1 && done.n === h0 + 1 && done.h.kind === '科目Bの長文' && done.h.score === 14 && done.h.total === 20 && done.h.pass, '長文の採点: 点数・今日の記録・学習履歴に残る', done);
      await page.click('.grade-btn[data-key="1-0-0"][data-grade="0"]');
      ok((await sum()).startsWith('13 / 20点') && await page.evaluate(() => Store.history().length) === h0 + 1 && await page.evaluate(() => Store.actsToday().paper) === 1, '長文の採点: あとから採点を直しても、記録は二重に増えない', await sum());
      await page.click('#paper-menu');
      ok(await state('paper-nw1') === '✓ 70%' && await page.evaluate(() => { const t = document.getElementById('pm-papers').getBoundingClientRect().top; return t >= 0 && t < 200; }), '長文: 一覧に戻ると、クリアの印とベストの点数が付く', await state('paper-nw1'));
      await page.click('[data-paper="paper-nw1"]');
      const again = (await sum()).startsWith('13 / 20点');
      await page.click('#paper-retry');
      ok(again && await clockText(page) === '残り 30:00' && await page.inputValue('#pq-1-1-0') === '' && await side() === 'text', '長文: 採点した答案はあとから開けて、「もう一度解く」で最初から解ける', [again, await clockText(page)]);
      // 図は、スマホでは縮んで見えるので、拡大できる
      const svg = () => page.locator('.pq-fig.is-art .pq-svg svg').first().evaluate((x) => Math.round(x.getBoundingClientRect().width));
      const g0 = await svg();
      await page.locator('.pq-fig.is-art .art-zoom').first().click();
      const g1 = await svg(), wide = await overflow(page);
      await page.locator('.pq-fig.is-art .art-zoom').first().click();
      ok(g0 < 390 && g1 > g0 * 1.3 && wide <= 0 && await svg() === g0, '長文(スマホ): 図を拡大して、元に戻せる', [g0, g1, wide]);
      // 短い演習の結果から、同じ分野の長文へ
      await page.evaluate(() => { App.navigate('practice'); Afternoon.start('case-db', true); });
      for (let n = 0; n < 60 && !(await page.locator('#view-practice .quiz-result').count()); n++) {
        await page.evaluate(() => { const q = (s) => document.querySelector(`#view-practice ${s}`); (q('#case-next') || q('.choice:not([disabled])') || q('#write-reveal') || q('.grade-btn.mid')).click(); });
      }
      ok((await page.locator('#case-paper').innerText()).includes('本番サイズの長文'), '午後演習の結果: 同じ分野の長文をまだ解いていなければ、案内する');
      await page.click('#case-paper');
      ok(await hashOf(page) === '#practice/paper/paper-db1', '午後演習の結果: 案内から、同じ分野の長文が開く', await hashOf(page));
      // 狭いスマホでも、11問の問題文と設問がはみ出さない
      const over = [];
      for (const w of [360, 320]) {
        await page.setViewportSize({ width: w, height: 700 });
        for (const id of await page.evaluate(() => AP.papers.map((p) => p.id))) {
          await page.evaluate((x) => { Paper.start(x, true); }, id);
          const a = await overflow(page);
          await page.evaluate(() => document.querySelector('#paper-sides [data-side="sheet"]').click());
          const b = await overflow(page);
          if (a > 0 || b > 0) over.push([w, id, a, b]);
        }
      }
      ok(over.length === 0, '長文(スマホ 360・320px): 12問とも、問題文も設問も横にはみ出さない', over);
      await ctx.close();
    }

    // ---- PC: 左に問題文を固定し、右に設問を並べる ----
    {
      const { ctx, page } = await newPage(browser, { width: 1440, height: 900 }, seeded(Date.now()), errors, 'paper-pc');
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      watch(page);
      await page.evaluate(() => { App.navigate('practice'); Paper.start('paper-sm1'); });
      const lay = () => page.evaluate(() => {
        const t = document.getElementById('paper-text').getBoundingClientRect(), h = document.getElementById('paper-sheet').getBoundingClientRect();
        return { side: t.right <= h.left && t.width > 400 && h.width > 400, sides: document.getElementById('paper-sides').offsetHeight, fits: t.top >= 0 && t.bottom <= innerHeight, ty: document.getElementById('paper-text').scrollTop, wy: scrollY };
      });
      await page.evaluate(() => window.scrollTo(0, 900));
      const l0 = await lay();
      ok(l0.side && l0.sides === 0 && l0.fits && l0.wy === 900 && await overflow(page) <= 0, '長文(PC): 左に問題文、右に設問を並べ、設問を読み進めても問題文は画面に残る', l0);
      await page.locator('#paper-sheet .pq-jump[data-to="①"]').first().evaluate((b) => b.click());
      const l1 = await lay();
      ok(l1.ty > 0 && l1.wy === l0.wy && l1.fits, '長文(PC): 設問の「下線①」を押すと、左の問題文だけが動く', [l0, l1]);
      await page.locator('#paper-end').evaluate((b) => window.scrollBy(0, b.getBoundingClientRect().bottom - innerHeight + 120));
      ok((await lay()).fits, '長文(PC): 最後の設問まで進んでも、問題文は画面に残る', await lay());
      await fillIn(page, 'paper-sm1');
      await page.click('#paper-end');
      await page.evaluate(() => document.querySelectorAll('.grade-btn.ok').forEach((b) => document.querySelector(`.grade-btn.ok[data-key="${b.dataset.key}"]`).click()));
      ok((await page.locator('.pq-sum').innerText()).replace(/\s+/g, ' ').startsWith('20 / 20点(100%)'), '長文(PC): 正解と解答例をすべて入れると、満点になる', await page.locator('.pq-sum').innerText());
      await page.locator('#paper-sheet .pq-evbtn').last().click();
      const l2 = await page.evaluate(() => { const r = document.querySelector('#paper-text .pq-ev').getBoundingClientRect(), t = document.getElementById('paper-text').getBoundingClientRect(); return r.top >= t.top && r.top < t.bottom - 40 && document.getElementById('paper-sheet').offsetHeight > 0; });
      ok(l2, '長文(PC): 解説を出したまま、左に根拠の文を見せる');
      // 満点の答案を、11問すべてで確かめる
      const pts = await page.evaluate(async () => {
        const out = [];
        for (const p of AP.papers) {
          Paper.start(p.id, true);
          Paper.slots(p).forEach((x) => {
            const box = document.getElementById(`pq-${x.key}`);
            if (x.type === 'choice' && !box) document.querySelector(`#paper-sheet .choice[data-key="${x.key}"][data-pick="${x.it.answer}"]`).click();
            else { box.value = x.type === 'choice' ? String(x.it.answer) : x.type === 'write' ? x.it.model : x.type === 'num' ? String(x.it.num) : x.it.accept[x.it.accept.length - 1]; box.dispatchEvent(new Event('input', { bubbles: true })); }
          });
          document.getElementById('paper-end').click();
          for (let b; (b = document.querySelector('.pq-res.is-todo .grade-btn.ok'));) b.click();
          out.push(`${p.id} ${document.querySelector('.pq-sum-score b').textContent} ${document.querySelectorAll('.form-check li.ng').length}`);
        }
        return out;
      });
      ok(pts.length === 12 && pts.every((x) => x.endsWith(' 20 0')), '長文(PC): 12問とも、正解と解答例を入れると20点満点で、答案の形の注意も出ない', pts);
      await ctx.close();
    }

  });

  // ---- V. 科目Bの模試(問1 + 選んだ4問・150分)と、計画とのつながり ----
  await section('V', async () => {
    {
      const T1 = new Date('2027-02-27T09:00:00'); // 土曜。科目B(3/6)の1週間前
      const st = seeded(T1.getTime());
      Object.assign(st.prefs, { examDate: '2027-02-06', examBDate: '2027-03-06', planStart: '2026-12-01', pmFields: FIELDS });
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, st, errors, 'mock-b');
      await page.clock.install({ time: T1 });
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      const dialog = watch(page);
      const run = (ms) => pass(page, ms);
      const rows = () => page.locator('.task-row').evaluateAll((r) => r.map((x) => x.dataset.act));
      const r0 = await rows();
      ok(r0.includes('mockb') && !r0.includes('case') && !r0.includes('paper') && (await page.locator('.task-row[data-act="mockb"]').innerText()).includes('5問・150分'), '計画: 科目Bの前の、時間の取れる日に「科目Bの模試」を出す(その日は、ほかの科目Bの問題を出さない)', r0);
      await page.click('.task-row[data-act="mockb"]');
      const top = await page.evaluate(() => document.getElementById('exam-b').getBoundingClientRect().top);
      ok(await hashOf(page) === '#exam' && top >= 0 && top < 200, '計画: 押すと、模試タブの「科目Bの模試」へ', [await hashOf(page), top]);
      const chips = () => page.locator('#exam-b-mock .chip.is-active').evaluateAll((c) => c.map((x) => x.dataset.mfield).join());
      const c0 = await chips();
      await page.click('[data-mfield="nw"]');
      const off = [await chips(), await page.locator('#pq-mock-start').isDisabled(), await page.locator('.pq-pick-lead').innerText()];
      await page.click('[data-mfield="audit"]');
      const c1 = await chips();
      await page.click('[data-mfield="algo"]');
      const c2 = await chips();
      ok(c0 === 'nw,db,pm,sm' && off[0] === 'db,pm,sm' && off[1] && off[2].includes('あと1分野') && c1.split(',').length === 4 && c1.includes('audit') && c2.split(',').length === 4 && c2.includes('algo'),
        '科目Bの模試: 選んだ4分野で始められ、その場で選び直せる(4つそろうまで始められない)', [c0, off, c1, c2]);
      await page.evaluate(() => { Plan.setPmChosen(['db', 'nw', 'pm', 'st']); Plan.setPmChosen(['db', 'nw', 'pm', 'sm']); App.navigate('exam'); });
      // 計画で選んだ分野に戻す(選び直した分は、分野の選択を変えると使わない)
      await page.evaluate(() => { Plan.setPmChosen(['arch', 'nw', 'db', 'pm']); App.navigate('exam'); });
      ok(await chips() === 'arch,nw,db,pm', '科目Bの模試: 「科目Bで解く分野」を変えると、模試の分野もそろう', await chips());
      await page.evaluate(() => { Plan.setPmChosen(['nw', 'db', 'pm', 'sm']); App.navigate('exam'); });
      await page.clock.pauseAt(new Date('2027-02-27T09:10:00'));
      await page.click('#pq-mock-start');
      const tabs = () => page.locator('.pq-tabs button').allInnerTexts().then((t) => t.map((x) => x.replace(/\s+/g, ' ')).join('|'));
      ok(await hashOf(page) === '#exam/b' && await tabs() === '問1 0/13|問5 0/13|問6 0/13|問9 0/13|問10 0/11' && await clockText(page) === '残り 150:00', '科目Bの模試: 問1と選んだ4問が並び、150分から数える', [await hashOf(page), await tabs(), await clockText(page)]);
      // 1問目を解き、「次は 問5 へ」で進む
      await fillIn(page, 'paper-sec1');
      await page.click('#paper-sides [data-side="sheet"]');
      const btns = await page.locator('.pq-end .btn').evaluateAll((b) => b.map((x) => `${x.textContent} ${x.classList.contains('btn-primary')}`));
      ok(btns.join('|') === '試験を終えて採点する false|次は 問5 へ → true', '科目Bの模試: 設問の終わりで、次の問題へ進むボタンを目立たせる', btns);
      await page.click('.pq-end [data-no]');
      ok((await tabs()).startsWith('問1 13/13|問5 0/13') && (await page.locator('.pq-title').innerText()).includes('支店のネットワーク') && await page.evaluate(() => scrollY) === 0, '科目Bの模試: 次の問題の先頭から始まり、タブに答えた数を出す', await tabs());
      // ほかの端末からの同期が届いても、解いている問題は消えない
      await fillIn(page, 'paper-nw1', { skip: ['3-1-0'] });
      await page.evaluate(() => App.refresh());
      ok(await page.locator('#paper').count() === 1 && await page.inputValue('#pq-1-1-0') === '126', '科目Bの模試: 解いている間に同期が届いても、画面はそのまま');
      // 100分で離れて、続きから
      await run(100 * 60 * 1000);
      await page.click('#main-nav [data-nav="home"]');
      const half = await page.locator('#resume-box').innerText(), r1 = await rows();
      await run(30 * 60 * 1000);
      ok(half.includes('科目Bの模試') && half.includes('63か所中 25か所まで解答') && half.includes('残り 約50分') && r1.includes('mockb') && (await page.locator('.task-row[data-act="mockb"]').innerText()).includes('続き'), '科目Bの模試: 途中で離れると、ホームと今日のメニューから続きを始められる', [half, r1]);
      dialog.yes = false;
      await page.click('[data-resume-drop="mock"]');
      const kept = await page.locator('[data-resume="mock"]').count();
      dialog.yes = true;
      ok(kept === 1 && dialog.seen.length === 1, '科目Bの模試: ホームの×は、確かめてから消す', dialog.seen);
      await page.click('.task-row[data-act="mockb"]');
      ok(await clockText(page) === '残り 50:00' && (await tabs()).startsWith('問1 13/13|問5 12/13') && (await page.locator('.pq-title').innerText()).includes('支店のネットワーク'), '科目Bの模試: 続きは、見ていた問題と残り時間から', [await clockText(page), await tabs()]);
      // 150分で打ち切って採点へ
      await run(51 * 60 * 1000);
      await page.waitForSelector('.pq-sum');
      const sum = () => page.locator('.pq-sum').innerText().then((t) => t.replace(/\s+/g, ' '));
      ok((await sum()).includes('150分がたったので、ここまでの解答で採点しています') && await page.locator('#paper-end').count() === 0 && await tabs() === '問1 未採点 6|問5 未採点 3|問6 0点|問9 0点|問10 0点', '科目Bの模試: 150分たつと、そこまでの解答で採点に進む', [await sum(), await tabs()]);
      const gradeAll = () => page.evaluate(() => { for (let b; (b = document.querySelector('.pq-res.is-todo .grade-btn.ok'));) b.click(); });
      await gradeAll();
      const nx = await page.locator('.pq-end').innerText();
      await page.click('.pq-end [data-no]');
      await gradeAll();
      const got = await page.evaluate(() => ({ pref: Store.pref('pmMock', null), hist: Store.history()[0], act: Store.actsToday().paper, best: ['sec1', 'nw1', 'db1', 'pm1', 'sm1'].map((x) => Store.caseState(`paper-${x}`).best).join() }));
      ok(nx.includes('次は 問5 の採点へ') && (await sum()).includes('37 / 100点(37%)') && (await sum()).includes('かかった時間 150分'), '科目Bの模試: 記述を採点し終えると、100点満点の結果が出る', [nx, await sum()]);
      ok(got.pref.score === 37 && got.pref.total === 100 && got.act === 5 && got.best === '100,85,0,0,0' && got.hist.kind === '科目Bの模試' && got.hist.label === '問1・問5・問6・問9・問10' && got.hist.pass === false, '科目Bの模試: 結果を学習の記録に残す(1問ごとの点数も)', got);
      ok(await overflow(page) <= 0, '科目Bの模試(スマホ): 横にはみ出さない');
      await page.reload();
      await page.waitForSelector('.pq-sum');
      ok((await sum()).includes('37 / 100点') && await hashOf(page) === '#exam/b', '科目Bの模試: 読み込み直しても、採点した答案のまま');
      await page.click('#paper-menu');
      const lastText = await page.locator('#exam-b-mock .exam-b-next').innerText();
      ok(lastText.includes('前回の模試: 37点 / 100点(2/27)') && lastText.includes('答案と解説を見る') && (await page.locator('.pq-pick-note').innerText()).includes('4問は、解いたことのある問題'), '科目Bの模試: 模試タブに、前回の点数と答案へのリンクを出す(次の模試の問1は、まだ解いていない問題)', [lastText, await page.locator('.pq-pick-note').innerText()]);
      await page.click('#pq-mock-resume');
      ok((await sum()).includes('37 / 100点'), '科目Bの模試: 前回の答案と解説を、あとから見られる');
      await page.click('#main-nav [data-nav="home"]');
      ok(await page.locator('.task-row[data-act="mockb"].is-done').count() === 1 && await page.locator('#resume-box').count() === 0, '計画: 模試を終えた日は、完了の印が付く', await rows());
      await page.clock.setFixedTime(new Date('2027-02-28T09:00:00'));
      await page.evaluate(() => App.goHome());
      const r2 = await rows(), kept2 = await page.locator('.task-row[data-act="paper"]').innerText();
      ok(!r2.includes('mockb') && r2.includes('paper') && r2.includes('case') && kept2.includes('ランサムウェアの被害'), '計画: 模試は1回だけすすめて、次の日は、模試のために残しておいた問1の2問目と午後演習', [r2, kept2]);
      await page.evaluate(() => { Store.setCaseResult('paper-sec2', 70, true); App.goHome(); });
      const r3 = await rows();
      ok(!r3.includes('mockb') && r3.includes('pmpast') && r3.includes('case'), '計画: 長文を解き終えたら、過去問と午後演習に戻る', r3);
      // ほかの端末(答案がない)では、点数だけを出す
      await page.evaluate(() => { localStorage.removeItem('ap-paper-progress'); App.navigate('exam'); });
      ok((await page.locator('#exam-b-mock .exam-b-next').innerText()).includes('37点') && await page.locator('#pq-mock-resume').count() === 0, '科目Bの模試: 答案のない端末では、前回の点数だけを出す');
      await ctx.close();
    }
  });

  // ---- Y. 問題を解いたあとのハンズオン(正解でも不正解でも、用意してある問題なら出す) ----
  await section('Y', async () => {
    const byId = (page, ids, opt) => page.evaluate(([list, o]) => Quiz.start(Object.assign({ title: '確認', mode: 'practice', onBack() { App.goHome(); }, questions: list.map((id) => AP.allQuestions.find((q) => q.qid === id)) }, o)), [ids, opt || {}]);
    const card = (page) => page.evaluate(() => { const el = document.querySelector('main .view:not([hidden]) .hands'); return el && { w: el.dataset.hands, tag: el.querySelector('.widget-tag').textContent, hint: el.querySelector('.hands-hint').textContent, text: el.querySelector('.widget-body').innerText.replace(/\s+/g, ' ') }; });
    const FRAME = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    // つまみをつかんだまま、右端まで動かす。途中の値を返す
    const drag = async (page, sel) => {
      const r = page.locator(sel).first();
      await r.evaluate((e) => { e.value = e.min; e.dispatchEvent(new Event('input', { bubbles: true })); e.scrollIntoView({ block: 'center' }); });
      const b = await r.boundingBox(), y = b.y + b.height / 2, vals = new Set();
      await page.mouse.move(b.x + 6, y);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) { await page.mouse.move(b.x + 6 + ((b.width - 12) * i) / 8, y, { steps: 2 }); vals.add(await r.inputValue()); }
      await page.mouse.up();
      return [...vals];
    };

    // ---- 一問一答(スマホ) ----
    {
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'hands-sp');
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      await byId(page, ['computer-12', 'network-31', 'computer-210', 'chk-basics-2-3']);
      ok(await page.locator('.hands, .hands-jump').count() === 0, 'ハンズオン: 答える前は出さない(答えが分かってしまうため)');
      await answer(page, false);
      const ng = await card(page);
      ok(ng && ng.w === 'availability' && ng.tag === 'ハンズオン' && ng.hint.includes('0.9 × 0.8 = 0.72') && ng.text.includes('0.90 × 0.80 = 0.72'), 'ハンズオン: 間違えたとき、問題と同じ数値で出る', ng);
      await settled(page);
      // 解説が長くてカードが画面の外にあるときは、下の帯のボタンで移れる
      const jump = page.locator('.hands-jump');
      const j0 = await jump.isVisible();
      await jump.click();
      await settled(page);
      await FRAME(page);
      const j1 = await page.evaluate(() => { const r = document.querySelector('.hands').getBoundingClientRect(), h = document.querySelector('.site-header').getBoundingClientRect(); return { gap: Math.round(r.top - h.bottom), hidden: document.querySelector('.hands-jump').hidden, focus: document.activeElement.classList.contains('hands') }; });
      ok(j0 && j1.gap > 0 && j1.gap < 60 && j1.hidden && j1.focus, 'ハンズオン: 「ハンズオン ↓」を押すと、カードの先頭が見える位置へ移り、ボタンは消える', [j0, j1]);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForFunction(() => !document.querySelector('.hands-jump').hidden, null, { timeout: 3000 }).catch(() => {});
      ok(await jump.isVisible(), 'ハンズオン: カードが画面の外に出たら、またボタンを出す');
      // 部品を操作している間は、Enter で次の問題へ進まない。「次の問題へ」にフォーカスがあれば進む
      await page.click('.hands .hx-tab:has-text("並列")');
      await page.keyboard.press('Enter');
      ok((await card(page)).text.includes('0.98') && await page.evaluate(() => Quiz.current().qid) === 'computer-12', 'ハンズオン: 部品のボタンを押したあとの Enter では、次の問題へ進まない', (await card(page)).text.slice(-160));
      await page.click('#quiz-next-btn');
      ok(await page.locator('.hands, .hands-jump').count() === 0, 'ハンズオン: 次の問題へ進むと消える');
      await answer(page, true);
      const good = await card(page);
      ok(good && good.w === 'subnet' && good.text.includes('255.255.255.192') && good.text.includes('62'), 'ハンズオン: 正解したときも出る', good);
      const vals = await drag(page, '.hands input[type=range]');
      ok(vals.length >= 6 && (await card(page)).text.includes('255.255.255.252'), 'ハンズオン: スライダーをつかんだまま、端まで動かし続けられる', vals);
      ok(await overflow(page) <= 0, 'ハンズオン(スマホ): 横にはみ出さない');
      await page.click('#quiz-next-btn');
      await answer(page, false);
      ok(await page.locator('.hands, .hands-jump').count() === 0 && await page.locator('#quiz-next-btn').count() === 1, 'ハンズオン: 用意していない問題では、何も出さない');
      await page.click('#quiz-next-btn');
      await answer(page, true);
      await page.click('#quiz-next-btn');
      // 見直しの一覧: 間違えた2問のうち、用意してある1問にだけボタンを出す
      await page.waitForSelector('.review-item');
      const slots = await page.locator('.review-item').evaluateAll((xs) => xs.map((x) => x.querySelectorAll('.hands-open').length).join());
      const b = page.locator('.hands-open').first();
      ok(slots === '1,0' && await page.locator('.hands').count() === 0 && await b.getAttribute('aria-expanded') === 'false' && await b.innerText() === 'ハンズオンで確かめる', 'ハンズオン: 結果の見直しでは、用意のある問題にだけボタンを出す', slots);
      await b.click();
      const opened = await card(page);
      ok(opened && opened.w === 'availability' && await b.getAttribute('aria-expanded') === 'true' && await b.innerText() === 'ハンズオンを閉じる', 'ハンズオン: 見直しで押すと、その場で開く', opened);
      await page.click('.hands .hx-tab:has-text("並列")');
      ok((await card(page)).text.includes('0.98') && await page.locator('.review-item').count() === 2, 'ハンズオン: 見直しの中でも操作できる(一覧はそのまま)');
      ok(await overflow(page) <= 0, 'ハンズオン(スマホの見直し): 横にはみ出さない');
      await b.click();
      ok(await page.locator('.hands').count() === 0 && await b.innerText() === 'ハンズオンで確かめる', 'ハンズオン: もう一度押すと閉じる');

      // ---- 教材の一問一答を最後まで解く: 用意のある問題にだけ、正解でも不正解でも出る ----
      const seen = await page.evaluate(() => {
        const r = { n: 0, right: 0, wrong: 0, bad: [] };
        Quiz.open('check', 'basics-3');
        for (let q = Quiz.current(); q && document.querySelector('#view-quiz .choice') && r.n < 40; q = Quiz.current()) {
          const right = r.n % 2 === 0, left = document.querySelectorAll('.hands').length;
          document.querySelector(`#view-quiz .choice[data-i="${right ? q.answer : (q.answer + 1) % 4}"]`).click();
          const el = document.querySelector('#view-quiz .hands'), want = AP.hands[q.qid];
          if (left || (el ? el.dataset.hands : null) !== (want ? want.w : null)) r.bad.push(q.qid);
          if (el) r[right ? 'right' : 'wrong'] += 1;
          r.n += 1;
          document.getElementById('quiz-next-btn').click();
        }
        return r;
      });
      ok(seen.n >= 15 && seen.right >= 3 && seen.wrong >= 3 && seen.bad.length === 0, `ハンズオン: ユニットの一問一答${seen.n}問を最後まで解くと、用意のある問題にだけ、正解でも不正解でも出る`, seen);

      // ---- 模試: 解いている間は出さない。結果の見直しで、絞り込みを変えても、開いたものは操作の途中のまま残る ----
      await byId(page, ['computer-12', 'network-31', 'computer-210'], { title: '模擬試験(80問 / 150分)', mode: 'mock', timeLimitSec: 9000 });
      await answer(page, false);
      const during = await page.locator('.hands, .hands-open, .hands-jump').count();
      await page.click('#cbt-next');
      await answer(page, true);
      await page.click('#cbt-next');
      await answer(page, false);
      await page.click('#cbt-end');
      await page.click('#cbt-submit');
      await page.waitForSelector('.review-item');
      ok(during === 0 && await page.locator('.hands-open').count() === 1, 'ハンズオン: 模試では、解いている間は出さず、結果の見直しに出す', [during, await page.locator('.hands-open').count()]);
      await page.click('.hands-open');
      await page.click('.hands .hx-tab:has-text("並列")');
      await page.click('.rv-filter [data-list="every"]');
      const kept = await card(page);
      ok(await page.locator('.review-item').count() === 3 && await page.locator('.hands-open').count() === 2 && kept && kept.text.includes('0.98') && await page.locator('.hands-open').first().innerText() === 'ハンズオンを閉じる', 'ハンズオン: 一覧を「すべて」に切り替えても、開いたハンズオンは操作の途中のまま残る(正解した問題にもボタンが出る)', kept);
      await ctx.close();
    }

    // ---- すべての割り当てを、答えたあとの画面と同じ場所に描く(せまい画面と、暗い色) ----
    for (const [w, h] of [[390, 844], [320, 640]]) {
      const { ctx, page } = await newPage(browser, { width: w, height: h }, seeded(Date.now()), errors, `hands-all-${w}`);
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      const r = await page.evaluate(() => {
        App.show('quiz');
        const view = document.getElementById('view-quiz');
        view.innerHTML = '<div class="quiz-shell"><div id="t"></div></div>';
        const box = document.getElementById('t'), bad = [], used = new Set();
        const look = (at) => {
          const el = box.querySelector('.hands'), R = el.getBoundingClientRect(), t = el.innerText;
          if (/NaN|undefined|Infinity|\[object/.test(t)) bad.push(`${at}: 文字の乱れ`);
          if ([...el.querySelectorAll('button, p, div, table, svg')].some((x) => { const c = x.getBoundingClientRect(); return c.width && c.right > R.right + 1 && !x.closest('.tbl-wrap, .hx-scroll, svg'); })) bad.push(`${at}: カードからはみ出す`);
          el.querySelectorAll('input[type=range]').forEach((s) => { const v = AP.hands[at] && AP.hands[at].set[s.dataset.k]; if (typeof v === 'number' && s.dataset.k !== 'mbps' && Number(s.value) !== v) bad.push(`${at}: つまみの位置 ${s.value} と数値 ${v}`); });
        };
        Object.entries(AP.hands).forEach(([id, x]) => { box.innerHTML = ''; if (!Hands.show(box, id)) bad.push(`${id}: 描けない`); else { look(id); used.add(x.w); } });
        // 計算ドリルは、出るたびに数値が変わるので、種類ごとに30問ずつ
        let drills = 0;
        DrillGens.GENS.forEach((g) => { for (let i = 0; i < 30; i++) { const x = DrillGens.make(g.id); if (!x.hands) continue; box.innerHTML = ''; Hands.show(box, x.hands); look(`ドリル ${g.id}`); drills++; } });
        return { n: Object.keys(AP.hands).length, drills, used: used.size, bad: bad.slice(0, 8), over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      ok(r.n >= 220 && r.used >= 30 && r.drills >= 300 && r.bad.length === 0 && r.over <= 0, `ハンズオン: 割り当てた全問を${w}pxの画面に描いて、文字の乱れもはみ出しもない(${r.n}問とドリル)`, r);
      await ctx.close();
    }

    // ---- 午後演習・計算ドリル・科目Bの長文(PC) ----
    {
      const { ctx, page } = await newPage(browser, { width: 1366, height: 900 }, seeded(Date.now()), errors, 'hands-pc');
      page.on('dialog', (d) => d.accept());
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      const pick = (right) => page.evaluate((r) => { const q = document.querySelector('.case-q .q-text').textContent, c = AP.cases.flatMap((x) => x.questions).find((x) => x.q === q); const want = c.choices[r ? c.answer : (c.answer + 1) % 4]; [...document.querySelectorAll('.case-q .choice')].find((b) => b.innerText.includes(want)).click(); }, right);
      await page.evaluate(() => { App.navigate('practice'); Afternoon.start('case-pm2', true); });
      ok(await page.locator('.hands').count() === 0, 'ハンズオン(午後演習): 答える前は出さない');
      await pick(false);
      const c1 = await card(page), fit = await page.evaluate(() => { const a = document.querySelector('.hands').getBoundingClientRect(), q = document.querySelector('.case-q').getBoundingClientRect(); return a.left >= q.left && a.right <= q.right; });
      ok(c1 && c1.w === 'evm' && c1.text.includes('1,500万円') && c1.text.includes('0.80') && fit, 'ハンズオン(午後演習): 間違えたとき、設問の欄の中に、本文と同じ数値で出る', c1);
      await page.click('#case-next');
      ok(await page.locator('.hands').count() === 0, 'ハンズオン(午後演習): 次の設問へ進むと消える');
      await pick(true);
      ok((await card(page) || {}).w === 'evm', 'ハンズオン(午後演習): 正解したときも出る');
      // 最後まで答えて、結果の見直しから開く
      for (let n = 0; n < 40 && !(await page.locator('.quiz-result').count()); n++) {
        await page.evaluate(() => { const q = (s) => document.querySelector(`#view-practice ${s}`); (q('#case-next') || q('.choice:not([disabled])') || q('#write-reveal') || q('.grade-btn.mid')).click(); });
      }
      const first = page.locator('.review-item').first();
      await first.locator('.hands-open').click();
      ok(await first.locator('.hands[data-hands="evm"]').count() === 1, 'ハンズオン(午後演習): 結果の見直しからも開ける');

      // 計算ドリル: 出た数値と同じ数値で始まる
      await page.evaluate(() => { App.navigate('practice'); Drill.render('evmidx'); });
      ok(await page.locator('.hands').count() === 0, 'ハンズオン(計算ドリル): 答える前は出さない');
      const nums = (await page.locator('.drill-card .q-text').innerText()).match(/[\d,]+(?=万円)/g);
      await page.fill('#drill-input', '9999');
      await page.click('#drill-check');
      const d1 = await card(page);
      ok(d1 && d1.w === 'evm' && nums.length === 3 && nums.every((x) => d1.text.includes(`${x}万円`)), 'ハンズオン(計算ドリル): 間違えたとき、出た数値と同じ数値で出る', [nums, d1]);
      const below = await page.evaluate(() => document.querySelector('.hands').getBoundingClientRect().top > document.getElementById('drill-next').getBoundingClientRect().bottom);
      ok(below && await page.evaluate(() => document.activeElement.id) === 'drill-next', 'ハンズオン(計算ドリル): 「次の問題へ」の下に出し、Enter ですぐ次へ進めるのは今までどおり');
      await page.keyboard.press('Enter');
      ok(await page.locator('.hands').count() === 0 && await page.locator('#drill-check').count() === 1, 'ハンズオン(計算ドリル): 次の問題へ進むと消える');

      // 科目Bの長文: 採点した解答欄の下から開く。採点を続けても閉じない。部品の操作は、解答や採点に影響しない
      await page.evaluate(() => { App.navigate('practice'); Paper.start('paper-dev1', true); });
      ok(await page.locator('.hands-open').count() === 0, 'ハンズオン(長文): 解いている間は出さない');
      await page.locator('#paper-sheet textarea.pq-input').first().fill('テスト'); // 自分で採点する欄を1つ作る
      await page.click('#paper-end');
      await page.waitForSelector('.pq-res');
      await page.click('.hands-slot[data-of="paper-dev1:2-0-1"] .hands-open');
      const state = () => page.evaluate(() => localStorage.getItem('ap-paper-progress'));
      const s0 = await state();
      const p0 = (await card(page)).text;
      await page.click('.hands .hx-tab:has-text("ボトムアップ")');
      const p1 = (await card(page)).text;
      ok(p0 !== p1 && await state() === s0, 'ハンズオン(長文): 採点の画面で操作できて、答案や採点は変わらない', [p0.slice(0, 80), p1.slice(0, 80)]);
      await page.locator('.grade-btn').first().click();
      ok(await state() !== s0 && (await card(page) || {}).text === p1 && await page.locator('.hands').count() === 1, 'ハンズオン(長文): 採点を続けても、開いたハンズオンは操作の途中のまま残る');
      ok(await overflow(page) <= 0, 'ハンズオン(PC): 横にはみ出さない');
      await ctx.close();
    }
  });

  // ---- 4. 科目Bの解き直し: できなかった設問だけを、3日後にもう一度 ----
  await section('4', async () => {
    const T0 = '2027-02-15T10:00:00', st = seeded(new Date(T0).getTime());
    Object.assign(st.prefs, { courseOrder: 'site', examDate: '2027-02-13', examBDate: '2027-03-06', pmFields: ['db', 'nw', 'pm', 'sm'], minsWeekday: 90, minsHoliday: 180 });
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, st, errors, 'redo');
    await page.clock.setFixedTime(new Date(T0));
    page.on('dialog', (d) => d.accept());
    // 開いている演習を解く。bad: 間違える設問の番号(0から)、half: △にする設問、stop: この数だけ答えて止める
    await page.addInitScript(() => {
      window.solveCase = (bad, half, stop) => {
        let n = 0;
        for (let g = 0; g < 40; g++) {
          const next = document.getElementById('case-next');
          if (next) { if (n === stop) return; next.click(); if (document.querySelector('.quiz-result')) return; continue; }
          const no = Number(/設問\s*(\d+)/.exec(document.querySelector('.q-source').textContent)[1]) - 1;
          const q = AP.cases.find((c) => c.id === Nav.path().split('/')[2].replace('~redo', '')).questions[no];
          if (q.type === 'write') {
            document.getElementById('write-reveal').click();
            document.querySelector(`.grade-btn[data-g="${bad.includes(no) ? 0 : (half || []).includes(no) ? 0.5 : 1}"]`).click();
          } else {
            const bs = [...document.querySelectorAll('.case-q .choice')], ok = bs.findIndex((b) => b.children[1].textContent === q.choices[q.answer]);
            bs[bad.includes(no) ? (ok + 1) % bs.length : ok].click();
          }
          n += 1;
        }
      };
      // 長文の解答欄をうめる。bad: 間違える解答欄の番号
      window.fillPaper = (id, bad) => Paper.slots(AP.papers.find((p) => p.id === id)).forEach((x) => {
        const el = document.querySelector(`.pq-input[data-key="${x.key}"]`), ng = bad.includes(x.key);
        if (x.type === 'choice') {
          const v = ng ? (x.it.answer + 1) % x.sub.group.length : x.it.answer, b = document.querySelector(`[data-pick="${v}"][data-key="${x.key}"]`);
          if (b) b.click();
          else if (el) { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }
        } else if (el) {
          el.value = ng ? (x.type === 'num' ? '1' : 'わからない') : x.type === 'write' ? x.it.model : x.type === 'num' ? String(x.it.num) : x.it.accept[0];
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
      window.gradeWrites = (bad) => { for (let b; (b = document.querySelector('.pq-res.is-todo [data-grade]'));) document.querySelector(`.pq-res.is-todo [data-grade="${bad.includes(b.dataset.key) ? 0 : 1}"][data-key="${b.dataset.key}"]`).click(); };
    });
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    const c = await page.evaluate(() => {
      const x = AP.cases.find((y) => y.fieldId === 'sec' && y.questions.length >= 5 && y.questions.slice(3).some((q) => q.type === 'write'));
      return { id: x.id, title: x.title, n: x.questions.length, w: x.questions.findIndex((q, i) => i > 2 && q.type === 'write') };
    });
    const row = (act) => page.evaluate((a) => { const p = Plan.compute().tasks.find((t) => t.act === a); return p ? { label: p.label, sub: p.sub, done: p.done, opt: !!p.optional, mins: p.mins } : null; }, act);
    const text = (sel) => page.locator(sel).innerText().then((t) => t.replace(/\s+/g, ' '));

    // 午後演習で、選択式を1問まちがえ、記述の1問を△にする
    await page.evaluate((x) => { App.navigate('practice'); Afternoon.start(x.id); solveCase([1], [x.w]); }, c);
    ok((await text('.case-breakdown')).includes('できなかった2問は、2月18日の「今日やること」に、もう一度出ます。'), '解き直し: 結果の画面に、次に出る日を示す', await text('.case-breakdown'));
    const best = await page.evaluate((id) => JSON.stringify(Store.caseState(id)), c.id);
    ok(await row('redo') === null, '解き直し: 解いた日には出さない');
    await page.click('#case-menu');
    ok((await text('#pm-redo')).includes('残り 2問') && (await text('#pm-redo .pick-row')).includes('あと3日'), '解き直し: 午後演習のページに、残っている設問の数と、出るまでの日数を示す', await text('#pm-redo'));
    await page.evaluate(() => App.navigate('stats', 'review'));
    ok((await text('#redo-panel')).includes('できなかった設問が、2問(1題)残っています'), '解き直し: 成績の「復習」にも、残っている数を出す', await text('#redo-panel'));
    await page.click('#redo-open');
    ok(await page.locator('#pm-redo').isVisible() && await page.evaluate(() => Math.abs(document.getElementById('pm-redo').getBoundingClientRect().top - 80) < 3), '解き直し: 「一覧を見る」で、午後演習のページの一覧へ移る');

    // 3日後: 今日やることに出て、できなかった設問だけを解く
    await page.clock.setFixedTime(new Date('2027-02-18T10:00:00'));
    await page.evaluate(() => App.goHome());
    const t1 = await row('redo');
    ok(t1 && t1.label === `科目Bの解き直し: ${c.title}` && t1.sub.includes('できなかった2問だけ') && t1.mins === 7 && !t1.opt, '解き直し: 3日たつと、今日やることに出る', t1);
    await page.locator('.task-row', { hasText: '科目Bの解き直し' }).click();
    ok((await text('.q-source')).startsWith('解き直し 1 / 2 ・ 設問2'), '解き直し: できなかった設問だけを、元の設問の番号で出す', await text('.q-source'));
    ok((await page.evaluate(() => Nav.path())) === `practice/case/${c.id}~redo`, '解き直し: 画面の場所(URL)は、ふつうに解くときと別');
    // 1問答えたところで離れる → 途中でやめた問題から続ける
    await page.evaluate(() => solveCase([], [], 1));
    await page.evaluate(() => App.goHome());
    ok((await text('#resume-box')).includes(`科目Bの解き直し: ${c.title}`), '解き直し: 途中で離れると、ホームの「途中でやめた問題」に残る', await text('#resume-box'));
    await page.click('[data-resume]');
    ok((await text('.q-source')).startsWith(`解き直し 2 / 2 ・ 設問${c.w + 1}`), '解き直し: 続きの設問から始める', await text('.q-source'));
    await page.reload();
    await page.waitForSelector('.case-q');
    ok((await text('.q-source')).startsWith(`解き直し 2 / 2 ・ 設問${c.w + 1}`), '解き直し: 読み込み直しても、同じ設問に戻る', await text('.q-source'));
    await page.evaluate((w) => solveCase([w], []), c.w);
    ok((await text('.result-verdict')) === 'あと1問' && (await text('.result-sub')).includes('2月21日の「今日やること」'), '解き直し: できなかった設問は、また3日後に出す', await text('.quiz-result'));
    ok(await page.evaluate((id) => JSON.stringify(Store.caseState(id)), c.id) === best, '解き直し: 最後まで通して解いたときの点数は変えない');
    ok((await row('redo')).done && await page.evaluate(() => Store.actsToday().redo) === 1, '解き直し: 終えると、今日の分は完了になる');
    // 別の端末で先に終えていたら、手元の途中経過は使わない
    await page.clock.setFixedTime(new Date('2027-02-21T10:00:00'));
    await page.evaluate((x) => { App.navigate('practice'); Afternoon.start(`${x.id}~redo`); document.getElementById('write-input').value = '途中'; document.getElementById('write-input').dispatchEvent(new Event('input')); App.goHome(); }, c);
    ok(await page.evaluate(() => Afternoon.partials().length) === 1, '解き直し: 書きかけの記述も、途中として残る');
    await page.evaluate((x) => { const s = JSON.parse(JSON.stringify(Store.snapshot())); s.deviceId = 'other'; s.prefs[`miss:${x.id}`] = { at: Date.now() + 1, k: {} }; s.prefsTs[`miss:${x.id}`] = Date.now() + 1; Store.applyState(Store.mergeStates(Store.snapshot(), s)); App.goHome(); }, c);
    ok(await page.evaluate(() => Afternoon.partials().length) === 0 && await row('redo') === null, '解き直し: 別の端末で先に終えていたら、計画からも、途中の一覧からも消える', await row('redo'));
    await page.evaluate((x) => { App.navigate('practice'); Redo.start(`${x.id}~redo`); }, c);
    ok(await page.locator('#pm-cases').isVisible() && await page.locator('#pm-redo').count() === 0, '解き直し: 残っていない演習を開いても、一覧に戻る');

    // 長文: 2か所まちがえる(記述1つと、自動で採点するもの1つ)
    const p = await page.evaluate(() => {
      const x = AP.papers.find((y) => y.fieldId === 'sec'), s = Paper.slots(x), w = s.find((y) => y.type === 'write'), k = s.find((y) => y.type !== 'write' && y.it.k);
      const other = s.find((y) => y.it.k && y.key !== k.key);
      return { id: x.id, title: x.title, bad: [k.key, w.key], blank: k.it.k, other: other.it.k };
    });
    await page.evaluate((x) => { App.navigate('practice'); Paper.start(x.id); fillPaper(x.id, x.bad); document.getElementById('paper-end').click(); gradeWrites(x.bad); }, p);
    ok((await text('.pq-sum')).includes('できなかった2問は、2月24日の「今日やること」に、もう一度出ます。'), '解き直し(長文): 採点の画面に、次に出る日を示す', await text('.pq-sum'));
    // 採点を直すと、できなかったところの印も合う
    const flip = (v) => page.evaluate((x) => { document.querySelector(`.pq-res [data-grade="${x.v}"][data-key="${x.k}"]`).click(); return Redo.keysOf(x.id).join(); }, { v, k: p.bad[1], id: p.id });
    ok(await flip(1) === p.bad[0] && (await flip(0)).split(',').length === 2, '解き直し(長文): 自分の採点を直すと、残っている数も変わる');
    const pbest = await page.evaluate((id) => JSON.stringify(Store.caseState(id)), p.id);
    await page.clock.setFixedTime(new Date('2027-02-24T10:00:00'));
    await page.evaluate(() => App.goHome());
    const t2 = await row('redo');
    ok(t2 && t2.label === `科目Bの解き直し: ${p.title}` && t2.mins === 10, '解き直し(長文): 3日たつと、今日やることに出る', t2);
    await page.locator('.task-row', { hasText: '科目Bの解き直し' }).click();
    const seen = await page.evaluate(() => ({ keys: [...new Set([...document.querySelectorAll('#paper-sheet [data-key]')].map((e) => e.dataset.key))], blanks: Object.fromEntries([...document.querySelectorAll('#paper-text .pq-blank')].map((b) => [b.dataset.blank, !!b.querySelector('i')])), clock: document.getElementById('paper-clock').textContent }));
    ok(seen.keys.sort().join() === p.bad.slice().sort().join(), '解き直し(長文): できなかった解答欄だけを出す', seen.keys);
    ok(seen.blanks[p.blank] === false && seen.blanks[p.other] === true, '解き直し(長文): できていた空欄には、本文に答えを入れておく。できなかった空欄には入れない', seen.blanks);
    ok(seen.clock === '残り 10:00', '解き直し(長文): 時間の目安は、残りの数に合わせる', seen.clock);
    await page.evaluate((x) => { fillPaper(x.id, [x.bad[1]]); document.getElementById('paper-end').click(); gradeWrites([x.bad[1]]); }, p);
    ok((await text('.pq-sum')).includes('1 / 2か所 できた') && await page.evaluate((x) => Redo.keysOf(x.id).join() === x.bad[1] && JSON.stringify(Store.caseState(x.id)), p) === pbest, '解き直し(長文): 残りは1か所になり、通して解いたときの点数は変わらない', await text('.pq-sum'));
    await page.reload();
    await page.waitForSelector('#paper');
    ok((await text('.pq-sum')).includes('1 / 2か所 できた'), '解き直し(長文): 読み込み直しても、採点した答案に戻る');
    await page.evaluate(() => { App.navigate('practice'); Afternoon.renderMenu(); });
    await page.locator('#pm-redo .pick-row').click();
    ok(await page.evaluate(() => document.querySelectorAll('#paper-sheet .pq-item').length) === 1, '解き直し(長文): 一覧から開くと、残った1か所を新しく解く');
    // 科目Bの直前は、新しい問題より、できなかった設問を先に
    await page.evaluate(() => { AP.cases.filter((x) => x.fieldId === 'sec').slice(0, 4).forEach((x) => Store.setMiss(x.id, { 0: 0, 1: 0 }, Date.now() - 9 * 86400000)); });
    await page.clock.setFixedTime(new Date('2027-03-04T10:00:00'));
    await page.evaluate(() => App.goHome());
    const t3 = await row('redo');
    ok(t3 && t3.label === '科目Bの解き直し 3題' && !t3.opt, '解き直し: 科目Bの直前は、1日3題まで出す', t3);
    ok(await overflow(page) <= 0, '解き直し: 横にはみ出さない');
    await ctx.close();
  });

  // ---- 5. 間に合わないとき: できない量を求めず、よく出る論点から進める ----
  await section('5', async () => {
    const T0 = '2027-01-26T10:00:00', st = seeded(new Date(T0).getTime());
    Object.assign(st.prefs, { courseOrder: 'site', planStart: '2026-10-11', examDate: '2027-02-13', examBDate: '2027-03-06', pmFields: ['db', 'nw', 'pm', 'sm'], minsWeekday: 90, minsHoliday: 180 });
    st.units = {}; // 基礎の教材を12ユニットだけ終えたところで、演習期に入った人
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, st, errors, 'late');
    await page.clock.setFixedTime(new Date(T0));
    await page.goto(BASE);
    await page.evaluate(() => { Order.units().slice(0, 12).forEach((u) => Store.setUnitResult(u.id, u.checks.length, u.checks.length, true, Date.now() - 20 * 86400000)); App.goHome(); });
    const row = async () => (await page.locator('.task-row[data-act="unit"]').innerText()).replace(/\s+/g, ' ');
    const text = async (sel) => (await page.locator(sel).innerText()).replace(/\s+/g, ' ');
    // 1. 演習期: 自動で、よく出る順に切り替わる
    const best = await page.evaluate(() => {
      const left = [...Order.units(), ...Order.trendUnits()].filter((u) => !Store.isUnitCleared(u.id));
      const v = (u) => Order.seenOf(u) / (u.minutes * 1.5 + u.checks.length + 5);
      const x = left.slice().sort((a, b) => v(b) - v(a))[0];
      return { title: x.title, id: x.id, n: Order.seenOf(x), left: left.length };
    });
    const r1 = await row(), pace1 = await text('#pace-box');
    ok(/^よく出る順に 1ユニット 進める/.test(r1) && r1.includes(`次: ${best.title}`) && r1.includes(`${best.n}問 出た論点`), '間に合わないとき: 演習期の教材は、時間のわりによく出るユニットから', r1);
    ok(await page.locator('.task-row[data-act="trend"]').count() === 0, '間に合わないとき: 新しいテーマも、同じ1つの課題にまとめる');
    const picks = await page.evaluate(() => { const p = Plan.compute(); return { n: p.late.picks.length, weeks: p.weeks.reduce((s, w) => s + w.units, 0), share: p.late.share }; });
    ok(pace1.includes('よく出る順に進行中') && pace1.includes(`進める教材 ${picks.n} ユニット 残り${best.left}ユニットのうち`) && pace1.includes(`約${picks.share}%`) && picks.n < best.left && picks.weeks === picks.n,
      '間に合わないとき: 終えられる数だけを目標にして、週ごとの予定とも同じ数にする', { picks, pace1: pace1.slice(0, 220) });
    ok(pace1.includes('1日の目安 平日 90 分 土日は 180分') && !/1週間で終え/.test(pace1), '間に合わないとき: 使える時間を超える量は求めない', pace1);
    ok(await page.evaluate((id) => { const x = document.querySelectorAll('.unit-row.is-next'); return x.length === 1 && x[0].dataset.unit === id && x[0].innerText.includes('学習する →') && x[0].closest('details').open; }, best.id),
      '間に合わないとき: 学習マップの「学習する」も、同じユニットに付く');
    // 2. ユニットを終えると、次も同じ順で出る
    await page.locator('.task-row[data-act="unit"]').click();
    ok((await page.locator('#view-lesson').innerText()).includes(best.title), '間に合わないとき: 課題を押すと、そのユニットが開く');
    const second = await page.evaluate(() => Plan.compute().late.picks[1].title);
    await page.evaluate((id) => { // 確認テストに全問正解する
      Quiz.open('check', id);
      for (let i = 0; i < 60 && document.querySelector('#view-quiz .choice'); i++) { document.querySelector(`#view-quiz .choice[data-i="${Quiz.current().answer}"]`).click(); document.getElementById('quiz-next-btn').click(); }
    }, best.id);
    const btns = await page.evaluate(() => [...document.querySelectorAll('#view-quiz button')].map((b) => b.textContent.trim()));
    ok(btns.some((b) => b.includes(`次のユニットへ: ${second}`)), '間に合わないとき: 終えたあとの「次のユニットへ」も、よく出る順の次', btns);
    await page.evaluate(() => App.goHome());
    ok(/^よく出る順に 1ユニット 進める 今日 1ユニット 完了 完了$/.test(await row()), '間に合わないとき: 今日の分を終えたら完了になる(次の分が増えない)', await row());
    // 3. 教材の順番に戻せる。もう一度、よく出る順にもできる
    await page.click('[data-unit-pick="order"]');
    const r3 = await text('#pace-box');
    ok(r3.includes('全部は終わらない見込みです') && await page.locator('.task-row[data-act="unit"]').innerText().then((x) => /残りの教材を \d+ユニット 進める/.test(x)) && await page.locator('[data-unit-pick="freq"]').count() === 1,
      '間に合わないとき: 教材の順番に戻すと、順番どおりの課題と、全部は終わらないことを示す', r3);
    await page.click('[data-unit-pick="freq"]');
    ok((await text('#pace-box')).includes('よく出る順に進行中'), '間に合わないとき: もう一度、よく出る順に切り替えられる');
    ok(await overflow(page) <= 0, '間に合わないとき: ホームに横はみ出しなし');
    // 4. 試験の前日と当日は、ペースの目安を出さない
    for (const d of ['2027-02-12', '2027-02-13']) {
      await page.clock.setFixedTime(new Date(`${d}T10:00:00`));
      await page.evaluate(() => App.goHome());
      const home = await text('#view-home');
      ok(await page.locator('#pace-box').count() === 0 && !/ユニット 進める|全部は終わらない|予定より/.test(home) && !(await text('.week-plan summary')).includes('教材と一問一答'),
        `間に合わないとき: ${d === '2027-02-13' ? '試験の当日' : '試験の前日'}は、教材の残りやペースを出さない`);
    }
    // 5. 基礎固めの途中で、残りの日数では一周できないとき
    await page.clock.setFixedTime(new Date('2026-12-08T10:00:00'));
    await page.evaluate(() => { Store.setPref('unitPick', null); App.goHome(); });
    const p5 = await text('#pace-box'), week5 = await page.evaluate(() => Plan.compute().weeks.find((w) => w.current).units);
    ok(p5.includes(`今週の目標 あと ${week5} ユニット`) && p5.includes('平日 90 分') && p5.includes('一周できません') && /下の「ペースの目安」で、進め方を見直しましょう/.test(await text('.today-head')) && await page.locator('[data-replan]').count() >= 1,
      '基礎固めで間に合わないとき: できる数を今週の目標にして、計画の立て直しを案内する', { week5, p5 });
    ok(await page.evaluate(() => { const p = Plan.compute(), t = p.tasks.find((x) => x.act === 'unit'); return t.mins <= 90; }), '基礎固めで間に合わないとき: 今日の教材は、使える時間に収まる数');
    await page.locator('#pace-box [data-replan]').click();
    ok(await page.evaluate(() => { const k = Plan.compute().pace; return !k.over; }), '基礎固めで間に合わないとき: 立て直すと、できる量の計画になる');
    // 6. 立て直しても一周できないときは、よく出る順をすすめる(押すまでは切り替えない)
    await page.evaluate(() => { const s = Store.snapshot(); s.prefs.planCustom = null; s.prefs.examDate = '2027-01-10'; s.prefs.examBDate = '2027-02-01'; s.prefs.planStart = '2026-10-15'; s.prefs.planCustom = { from: '2026-12-01', inputEnd: '2026-12-20', drillEnd: '2027-01-02', done0: 12 }; s.prefs.minsWeekday = 30; s.prefs.minsHoliday = 60; Store.applyState(s); App.goHome(); });
    const p6 = await text('#pace-box');
    ok(p6.includes('試験までに教材を一周できない見込みです') && await page.locator('[data-unit-pick="freq"]').count() === 1 && /教材を \d+ユニット 進める/.test(await row()), '基礎固め: 立て直しても一周できない見込みなら、よく出る順をすすめる', p6);
    await page.click('[data-unit-pick="freq"]');
    ok(/^よく出る順に/.test(await row()) && (await text('#pace-box')).includes('よく出る順に進行中'), '基礎固め: 押すと、よく出る順に切り替わる', await row());
    await ctx.close();
  });
  // どの日・どの時間の設定・どの進み具合でも、数が食い違わない
  await section('6', async () => {
    const st = seeded(new Date('2026-12-01T10:00:00').getTime());
    Object.assign(st.prefs, { planStart: '2026-11-20', examDate: '2027-02-13', examBDate: '2027-03-06', pmFields: ['db', 'nw', 'pm', 'sm'] });
    st.units = {};
    const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, st, errors, 'late2');
    await page.clock.setFixedTime(new Date('2026-12-01T10:00:00'));
    await page.goto(BASE);
    const base = await page.evaluate(() => JSON.stringify(Store.snapshot()));
    const bad = [];
    let cases = 0;
    for (const day of ['2026-12-05', '2026-12-21', '2027-01-02', '2027-01-08', '2027-01-20', '2027-01-23', '2027-02-03', '2027-02-07', '2027-02-10', '2027-02-11', '2027-02-12', '2027-02-13']) {
      await page.clock.setFixedTime(new Date(`${day}T10:00:00`));
      const out = await page.evaluate(([base, day]) => {
        const res = { bad: [], n: 0 };
        for (const order of ['site', 'udemy']) for (const [w, h] of [[0, 0], [30, 60], [90, 180], [180, 300]]) for (const done of [0, 12, 25, 33, 35]) for (const pick of [null, 'freq', 'order']) {
          if ((w === 30 || w === 180) && pick) continue;
          const s = JSON.parse(base);
          Object.assign(s.prefs, { courseOrder: order, minsWeekday: w, minsHoliday: h, unitPick: pick });
          Store.applyState(s);
          Order.units().slice(0, done).forEach((u) => Store.setUnitResult(u.id, 5, 5, true, Date.now() - 9 * 86400000));
          const id = `${day} ${order} ${w}/${h} ${done}ユニット ${pick}`, say = (x) => res.bad.push(`${id}: ${x}`);
          let p = Plan.compute();
          res.n += 1;
          const k = p.pace, first = p.tasks.find((t) => t.act === 'unit'), sum = p.weeks.reduce((n, x) => n + x.units, 0);
          if (p.late && sum !== p.late.picks.length && !(sum === 0 && p.late.picks.length === 1)) say(`予定の合計 ${sum} と ${p.late.picks.length}`);
          if (p.late && new Set(p.late.picks.map((u) => u.id)).size !== p.late.picks.length) say('同じユニットが2回');
          if (p.phaseIdx >= 1 && k && k.dailyMins > Math.max(k.haveW, k.haveH)) say(`1日 ${k.dailyMins}分`);
          if (!p.late && p.phaseIdx === 0 && !k.over && sum !== p.unitsRemaining) say(`予定の合計 ${sum} と残り ${p.unitsRemaining}`);
          if (p.daysLeft <= 1 && (first || p.late)) say('前日・当日に教材');
          App.goHome();
          const home = document.getElementById('view-home').innerText;
          if (/NaN|undefined|Infinity|null/.test(home)) say('文字の崩れ');
          if (!first) continue;
          // 今日の分を1つずつ終えていく。決めた数で完了になり、数は増えない
          const want = Number(/(\d+)ユニット/.exec(first.label)[1]);
          let n = 0;
          while (n < 12) {
            p = Plan.compute();
            const t = p.tasks.find((x) => x.act === 'unit');
            if (!t || t.done) break;
            Store.setUnitResult(t.id, 5, 5, true, Date.now() + n);
            n += 1;
          }
          if (n !== want) say(`${first.label} が ${n}回で完了`);
        }
        return res;
      }, [base, day]);
      cases += out.n;
      bad.push(...out.bad);
    }
    ok(cases > 700 && !bad.length, `計画: ${cases}通りの日・時間・進み具合で、今日の数・週ごとの予定・目標の数が食い違わず、終えても増えない`, bad.slice(0, 12));
    await ctx.close();
  });

  // ---- 7. 学習時間: 自動で数える・成績に出す・計画の見込みに使う ----
  await section('7', async () => {
    {
      const T0 = new Date('2027-01-10T10:00:00');
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(T0.getTime()), errors, 'study');
      await page.clock.install({ time: T0 });
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      const run = async (sec) => { for (let i = 0; i < sec; i += 20) { await page.mouse.move(100 + (i % 7), 300 + (i % 11)); await page.clock.runFor(20000); } }; // 触りながら
      const today = () => page.evaluate(() => Study.today());
      await run(60);
      ok(await today() === 0 && await page.locator('#daily-time').count() === 0, '学習時間: ホームを開いているだけでは数えない', await today());
      await page.evaluate(() => Course.openLesson('basics-3'));
      await run(120);
      const a = await today();
      ok(Math.abs(a - 120) <= 5, '学習時間: 教材を読んでいる時間を数える', a);
      await page.clock.runFor(20 * 60000);
      const b = await today();
      ok(b - a > 150 && b - a <= 185, '学習時間: 触らないまま3分たったら止める(20分放っておいても、3分しか増えない)', b - a);
      await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
      await run(60);
      ok(await today() - b <= 5, '学習時間: 画面が隠れている間は数えない', await today() - b);
      const kept = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('ap-study-v1')).study).reduce((n, m) => n + Object.entries(m).reduce((k, [key, s]) => k + (key.includes('|') ? s : 0), 0), 0));
      ok(Math.abs(kept - b) <= 5, '学習時間: 画面を離れた時点で、記録に残っている', [kept, b]);
      await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); Quiz.open('check', 'basics-3'); });
      await run(60);
      await page.evaluate(() => { App.navigate('practice'); Afternoon.start('case-sec2'); });
      await run(60);
      await page.evaluate(() => { App.navigate('cards'); });
      await run(60);
      const sums = await page.evaluate(() => { const d = Study.days()[Store.today()]; return { d, unit: Store.studyTimes()['u:basics-3'] }; });
      ok(['solve', 'pm', 'card'].every((k) => Math.abs(sums.d[k] - 60) <= 5), '学習時間: 問題・科目B・暗記を分けて数える', sums);
      ok(await page.evaluate(() => Store.isUnitCleared('basics-3')) ? !sums.unit : Math.abs(sums.unit - sums.d.read - 60) <= 5, '学習時間: まだ終えていないユニットは、終えるまでの時間も数える', sums);
      await page.evaluate(() => App.goHome());
      ok((await page.locator('#daily-time').innerText()) === `学習 ${await page.evaluate(() => Study.text(Study.today()))}`, '学習時間: ホームに、今日の学習時間が出る', await page.locator('#daily-time').innerText());
      await ctx.close();
    }
    {
      // 2週間続けた人: 平日は約35分、土日は約60分(設定は90分・180分)
      const T0 = new Date('2027-01-10T10:00:00'), st = seeded(T0.getTime()), D = 86400000;
      Object.assign(st.prefs, { courseOrder: 'site', planStart: '2026-12-01', examDate: '2027-02-13', examBDate: '2027-03-06', minsWeekday: 90, minsHoliday: 180 });
      st.study = { [st.deviceId]: {}, other: {} };
      for (let i = 0; i <= 16; i++) {
        const d = new Date(T0.getTime() - i * D), off = [0, 6].includes(d.getDay()), key = ymd(d.getTime());
        if (i === 3) continue; // 休んだ日
        st.study[st.deviceId][`${key}|read`] = off ? 2400 : 1500;
        st.study.other[`${key}|solve`] = off ? 1200 : 900;
      }
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, st, errors, 'study2');
      await page.clock.setFixedTime(T0);
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      const fit = page.locator('#pace-box [data-fit]');
      ok(await page.evaluate(() => JSON.stringify(Study.habit())) === '{"weekday":36,"holiday":60}' && (await fit.innerText()) === '平日30分・土日60分で計画する',
        '学習時間: 最近の1日平均(休んだ日も入れる)が設定と大きく違うと、実際の時間で計画するようすすめる', [await page.evaluate(() => Study.habit()), await fit.innerText()]);
      await page.evaluate(() => App.navigate('stats', 'log'));
      const panel = page.locator('#study-panel');
      const bars = await page.evaluate(() => [...document.querySelectorAll('.sd-day')].map((b) => [b.dataset.day, Math.round(b.querySelector('.sd-bar').getBoundingClientRect().height)]));
      ok(bars.length === 14 && bars[13][0] === '2027-01-10' && bars[10][1] === 0 && bars[13][1] > bars[12][1] * 0.9 && bars[13][1] > bars[8][1], '成績(学習時間): 直近2週間の棒グラフが出る', bars);
      ok((await page.locator('#sd-say').innerText()) === '1/10(日) 1時間: 教材 40分・問題 20分', '成績(学習時間): はじめは今日の内訳', await page.locator('#sd-say').innerText());
      await page.click('.sd-day[data-day="2027-01-08"]');
      ok((await page.locator('#sd-say').innerText()) === '1/8(金) 40分: 教材 25分・問題 15分' && await page.locator('.sd-day.is-on').count() === 1, '成績(学習時間): 棒を押すと、その日の内訳が出る', await page.locator('#sd-say').innerText());
      ok((await panel.innerText()).includes('1日に使える時間の設定') && await page.locator('.sd-goal').count() === 14, '成績(学習時間): 設定した時間の線を重ねる');
      ok(await overflow(page) <= 0, '成績(学習時間): 横はみ出しなし');
      await panel.locator('[data-fit]').click();
      ok(await page.evaluate(() => JSON.stringify(Plan.budgets())) === '{"weekday":30,"holiday":60}' && await panel.locator('[data-fit]').count() === 0 && await page.locator('.sd-day.is-on').getAttribute('data-day') === '2027-01-08',
        '学習時間: 押すと、1日に使える時間の設定が変わる(すすめは消え、選んだ日はそのまま)');
      // Udemyと一緒に学ぶ場合は、動画の時間が入らないので、すすめない
      ok(await page.evaluate(() => { Plan.setBudget('weekday', 90); Order.setMode('udemy'); const x = Study.suggest(); Order.setMode('site'); return x === null && !!Study.suggest(); }), '学習時間: Udemyと一緒に学ぶ場合は、設定の変更をすすめない');
      // 教材を進める速さ: 3ユニット終えると、見込みの時間が本人の速さになる
      const speed = await page.evaluate(() => {
        Plan.setBudget('holiday', 180);
        const left = Order.units().filter((u) => !Store.isUnitCleared(u.id)), out = [];
        const mins = () => { const p = Plan.compute(); return [p.pace.minsPerUnit, p.speed.rate, p.speed.n, p.tasks.find((t) => t.act === 'unit').mins]; };
        const take = (u, k, ago) => { Store.addStudy({ [`u:${u.id}`]: (u.minutes * 1.5 + u.checks.length + 5) * 60 * k }); Store.setUnitResult(u.id, 5, 5, true, Date.now() - ago); };
        out.push(mins());
        take(left[0], 0.6, 2 * 86400000); take(left[1], 0.7, 86400000);
        out.push(mins());
        take(left[2], 0.62, 3600000); // 今日終えた分は、あしたから使う
        out.push(mins());
        take(left[3], 0.65, 3 * 86400000); take(left[4], 0.1, 3 * 86400000); // 数え始める前に読んでいたユニット(短すぎる)は使わない
        out.push(mins());
        App.goHome();
        return out;
      });
      ok(speed.slice(0, 3).every((x) => x[1] === 1 && x[2] === 0) && speed[3][1] === 0.65 && speed[3][2] === 3 && Math.abs(speed[3][0] / speed[0][0] - 0.65) < 0.03,
        '学習時間: 3ユニット終えたら、教材にかかる見込みの時間を、本人の速さ(標準の0.65倍)に合わせる', speed);
      ok((await page.evaluate(() => document.getElementById('plan-budget').textContent)).includes('最近終えた3ユニットの記録から、標準の0.65倍で見積もっています'), '学習時間: 計画の設定に、速さを合わせていることを書く');
      await ctx.close();
    }
  });

  // ---- 8. 科目Bの期間: 時間の取れる日は2〜3問・直前と試験のあと。今日だけ使える時間を変える ----
  await section('8', async () => {
    const B = { planStart: '2026-10-01', examDate: '2027-02-13', examBDate: '2027-03-09', courseOrder: 'site', pmFields: ['db', 'nw', 'pm', 'sm'] };
    const big = (page) => page.evaluate(() => { const t = Plan.compute().tasks.filter((x) => ['paper', 'pmpast', 'mockb'].includes(x.act)); return t.map((x) => [x.act, x.label, x.sub, x.done, x.mins || 0]); });
    const rowsN = (page) => page.locator('.task-row').count();
    {
      // 土曜日(使える時間は未設定 = 土日は3時間とみなす)
      const { ctx, page } = await at('2027-02-20T09:00:00', B);
      const t0 = await big(page), n0 = await rowsN(page), box = async () => (await page.locator('#pace-box').innerText()).replace(/\s+/g, ' ');
      ok(t0.length === 1 && t0[0][0] === 'paper' && t0[0][1] === '科目Bの長文 2問' && t0[0][2].startsWith('次は「取引先を装ったメールと、不正なサインイン」。1問30分で') && t0[0][4] === 90,
        '科目B期の土日: 本番の長さの問題を2問すすめる', t0);
      ok((await box()).includes('平日 1 問 土日は 2問') && (await box()).includes('平日 約90 分 土日は 約135分'), '科目B期: ペースの目安に、平日と土日の数と時間が出る', await box());
      const week = await page.evaluate(() => Plan.compute().weeks[0].items.map((i) => i.text).join('/'));
      ok(week.includes('1日1問(土日は2問)') && week.includes('午後演習も1日1題'), '科目B期: 週ごとの予定も同じ数', week);
      const solve = () => page.evaluate(() => { const t = Plan.compute().tasks.find((x) => ['paper', 'pmpast'].includes(x.act)); if (t.act === 'paper') { Store.setCaseResult(t.id, 70, true); Store.logAct('paper'); } else Store.setPmExam(t.id, 70); App.goHome(); return t.id; });
      const first = await solve();
      const t1 = await big(page);
      ok(t1.length === 1 && !t1[0][3] && /^科目Bの長文: /.test(t1[0][1]) && t1[0][2].startsWith('今日 1問 解きました。') && t1[0][4] === 45 && await rowsN(page) === n0, '科目B期の土日: 1問解くと、もう1問が残る(課題の数は変わらない)', t1);
      const second = await page.locator('.task-row[data-act="paper"]').getAttribute('data-id');
      ok(second && second !== first, '科目B期の土日: 次は、別の問題が開く', [first, second]);
      await solve();
      const t2 = await big(page);
      ok(t2.length === 1 && t2[0][3] === true && t2[0][2] === '今日 2問 解きました' && await rowsN(page) === n0, '科目B期の土日: 2問解いたら完了になり、課題は増えない', t2);
      // 次の月曜日は1問。次の土曜日は、残り1問の長文と、午後の過去問を1問
      await page.clock.setFixedTime(new Date('2027-02-22T09:00:00'));
      await page.evaluate(() => App.goHome());
      ok((await big(page))[0][4] === 45, '科目B期の平日: 1問のまま', await big(page));
      await page.evaluate(() => { Store.setPref('pmMock', { at: Date.now() - 86400000, score: 70, total: 100 }); }); // 模試は、きのう済ませた
      await page.evaluate(() => { const mine = Plan.pmTargets().map((f) => f.id); AP.papers.filter((x) => mine.includes(x.fieldId) && !Store.caseState(x.id)).slice(0, -1).forEach((x) => Store.setCaseResult(x.id, 70, true)); });
      await page.clock.setFixedTime(new Date('2027-02-27T09:00:00'));
      await page.evaluate(() => App.goHome());
      const mix = await big(page);
      ok(mix.length === 1 && mix[0][0] === 'paper' && mix[0][1] === '科目Bの問題 2問' && mix[0][4] === 85, '科目B期: 長文が残り1問なら、もう1問は午後の過去問', mix);
      await solve();
      const mix1 = await big(page);
      ok(mix1.length === 1 && mix1[0][0] === 'pmpast' && /^午後の過去問: .+ 問1\(情報セキュリティ\)$/.test(mix1[0][1]) && !mix1[0][3], '科目B期: 長文を解き終えたら、IPAの過去問が残る', mix1);
      await solve();
      ok((await big(page))[0][2] === '今日 2問 解きました(長文 1問・過去問 1問)' && (await big(page))[0][3], '科目B期: 長文と過去問を1問ずつ解いて完了', await big(page));
      // 試験の3日前からは、土日でも1問(解き直しを先に)
      await page.clock.setFixedTime(new Date('2027-03-07T09:00:00'));
      await page.evaluate(() => App.goHome());
      ok((await big(page))[0][4] <= 45 && (await box()).includes('毎日 1 問 できなかった設問の解き直しを先に'), '科目Bの直前: 土日でも1問にして、解き直しを先にする', [await big(page), await box()]);
      // 試験の次の日
      await page.clock.setFixedTime(new Date('2027-03-10T09:00:00'));
      await page.evaluate(() => App.goHome());
      const end = (await page.locator('.today-card').innerText()).replace(/\s+/g, ' ');
      ok(end.includes('おつかれさまでした') && end.includes('合否は、申込みで使ったマイページで確かめます') && end.includes('この回で終わりました') && !end.includes('次の試験を受ける場合'), '試験のあと: 結果の確かめ方と、今回が最後の回だったことを書く(「次の試験」はすすめない)', end.slice(0, 260));
      ok(await overflow(page) <= 0, '試験のあと: 横はみ出しなし');
      await ctx.close();
    }
    {
      // 科目Aの次の日(日曜): 今週の予定に、終わった受験を出さない
      const { ctx, page } = await at('2027-02-14T09:00:00', B);
      const items = await page.evaluate(() => Plan.compute().weeks[0].items.map((i) => i.text));
      ok(!items.some((x) => x.includes('科目A 受験')) && items[0].startsWith('科目B: '), '科目Aの次の日: 今週の予定は、科目Bの内容だけになる', items);
      const day = [];
      for (const d of ['2027-02-13', '2027-03-09']) {
        await page.clock.setFixedTime(new Date(`${d}T08:00:00`));
        day.push(await page.evaluate(() => Plan.compute().weeks[0].items[0].text));
      }
      ok(day.join() === '科目A 受験(2月13日),科目B 受験(3月9日)', '試験の当日: 今週の予定は、受験がはじめに出る(「前日は」と書かない)', day);
      await ctx.close();
    }
    {
      // 今日だけ使える時間を変える(12/29 火曜。平日60分・土日3時間の設定)
      const { ctx, page } = await at('2026-12-29T09:00:00', { planStart: '2026-12-01', examDate: '2027-02-13', examBDate: '2027-03-09', courseOrder: 'site', minsWeekday: 60, minsHoliday: 180 });
      const look = () => page.evaluate(() => { const p = Plan.compute(), core = p.tasks.filter((t) => !t.optional); return { budget: p.budget, unit: Number((core.find((t) => t.act === 'unit').label.match(/(\d+)ユニット/) || [])[1]), core: core.length, mins: core.reduce((n, t) => n + (t.mins || 0), 0), tomorrow: Plan.minsOn(new Date(Date.now() + 86400000)), mode: !!p.late }; });
      const a = await look();
      await page.selectOption('#today-mins', '240');
      const b = await look();
      ok(a.budget === 60 && b.budget === 240 && b.unit > a.unit && b.mins > a.mins && b.tomorrow === 60, '今日だけ4時間: 今日の教材の数が増え、明日はいつもの設定のまま', [a, b]);
      ok((await page.locator('.tm-budget').innerText()).includes('今日だけの時間です。明日は、いつもの設定に戻ります') && await page.locator('#today-mins').inputValue() === '240', '今日だけの時間: 選んだ時間と、明日は戻ることを表示');
      await page.selectOption('#today-mins', '30');
      const c = await look();
      ok(c.budget === 30 && c.unit === 1 && c.core <= a.core && c.mode === a.mode, '今日だけ30分: 今日やることが減る', c);
      await page.selectOption('#today-mins', '0');
      ok(JSON.stringify(await look()) === JSON.stringify(a), '今日だけの時間: 「いつもどおり」で元に戻る', await look());
      await page.selectOption('#today-mins', '240');
      await page.clock.setFixedTime(new Date('2026-12-30T09:00:00'));
      await page.evaluate(() => App.goHome());
      ok((await look()).budget === 60 && await page.locator('#today-mins').inputValue() === '0', '今日だけの時間: 日付が変わると、いつもの設定に戻る', await look());
      // 使える時間を設定していなくても、今日だけ選べる
      await page.evaluate(() => { Plan.setBudget('weekday', 0); Plan.setBudget('holiday', 0); App.goHome(); });
      const none = await page.locator('#today-mins').evaluate((s) => s.options[0].text);
      const d = await look();
      await page.selectOption('#today-mins', '300');
      const e = await look();
      ok(none === '指定なし' && d.budget === null && e.budget === 300 && e.unit >= d.unit, '今日だけの時間: 設定していない人も選べる', [none, d, e]);
      ok(await overflow(page) <= 0, '今日だけの時間: 横はみ出しなし');
      await ctx.close();
    }
  });

  // ---- G. Service Worker: 2回目からはバージョン付きのファイルをキャッシュから読み、オフラインでも開ける ----
  // ===== U. 見た目(ダーク・狭い画面・大事な言葉の印) =====
  await section('U', async () => {
    const BG = { dark: 'rgb(18, 20, 26)', light: 'rgb(250, 249, 246)' };
    const open = async ({ os = 'light', saved, vp = { width: 390, height: 844 }, state, noJs, hash = '' }) => {
      const x = await newPage(browser, vp, state, errors, `U-${os}-${saved || 'なし'}`);
      await x.page.emulateMedia({ colorScheme: os });
      if (saved) await x.page.addInitScript((t) => localStorage.setItem('ap-theme', t), saved);
      if (noJs) await x.ctx.route('**/js/*.js*', (r) => r.abort());
      await x.page.goto(BASE + hash);
      if (!noJs) await x.page.waitForSelector('main .view:not([hidden])');
      return x;
    };
    const look = (page) => page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, bar: document.querySelector('meta[name="theme-color"]').content, scheme: getComputedStyle(document.documentElement).colorScheme }));

    // 開いた瞬間の色: スクリプトがまだ1つも動いていないときの見た目で確かめる(ここがライトだと、開くたびに一瞬白く光る)
    for (const [os, saved, want] of [['light', 'dark', 'dark'], ['dark', undefined, 'dark'], ['dark', 'light', 'light'], ['light', undefined, 'light']]) {
      const { ctx, page } = await open({ os, saved, noJs: true });
      const v = await look(page);
      ok(v.bg === BG[want] && v.scheme === want && v.bar === (want === 'dark' ? '#12141A' : '#FAF9F6'), `開いた瞬間から${want === 'dark' ? 'ダーク' : 'ライト'}で出る(OSは${os}、選んだのは${saved || 'なし'})`, v);
      await ctx.close();
    }

    // ダークで、読みにくい文字がない。文字の色と、その後ろの面の色から計算する
    const faint = (page) => page.evaluate(() => {
      const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
      const parse = (c) => { const m = c.startsWith('color(srgb') ? rgb(c.slice(11)).map((v, i) => (i < 3 ? v * 255 : v)) : rgb(c); return [m[0], m[1], m[2], m[3] === undefined ? 1 : m[3]]; };
      const over = (f, b) => [0, 1, 2].map((i) => f[i] * f[3] + b[i] * (1 - f[3]));
      const lum = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const bad = new Set();
      document.querySelectorAll('main .view:not([hidden]) *').forEach((el) => {
        if (el.closest('svg') || el.disabled || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !el.offsetParent) return;
        const chain = []; let alpha = 1;
        for (let q = el; q; q = q.parentElement) { chain.push(q); alpha *= Number(getComputedStyle(q).opacity); }
        const back = chain.reverse().reduce((b, q) => over(parse(getComputedStyle(q).backgroundColor), b), [18, 20, 26]);
        const ink = parse(getComputedStyle(el).color);
        const front = over([ink[0], ink[1], ink[2], ink[3] * alpha], back);
        const [x, y] = [lum(front), lum(back)].sort((p, q) => q - p);
        const c = (x + 0.05) / (y + 0.05);
        if (c < 4.45) bad.add(`${el.tagName}.${el.className} ${c.toFixed(1)} 「${el.textContent.trim().slice(0, 12)}」`);
      });
      return [...bad].slice(0, 6);
    });
    {
      const { ctx, page } = await open({ os: 'dark' });
      const SHOW = {
        教材: () => Course.openLesson('computer-5'),
        一問一答: () => Quiz.start({ title: '確認', mode: 'practice', onBack() { App.goHome(); }, questions: [AP.allQuestions.find((q) => q.qid === 'network-256')] }),
        実践: () => App.show('practice'),
        暗記: () => App.show('cards'),
        模試: () => App.show('exam'),
      };
      for (const [name, fn] of Object.entries(SHOW)) {
        await page.evaluate(fn);
        await page.waitForTimeout(80);
        if (name === '一問一答') await answer(page, false);
        await page.waitForTimeout(250);
        const bad = await faint(page);
        ok(bad.length === 0, `ダーク: ${name}に、読みにくい文字がない(コントラスト4.5以上)`, bad);
      }

      // 教材の大事な言葉: ダークは文字の色、ライトは蛍光ペンの線
      await page.evaluate(() => Course.openLesson('computer-1'));
      const term = () => page.evaluate(() => { const k = document.querySelector('#view-lesson .kt'), p = k.closest('p'); return { text: k.textContent, n: document.querySelectorAll('#view-lesson .kt').length, same: getComputedStyle(k).color === getComputedStyle(p).color, line: getComputedStyle(k).backgroundImage !== 'none', body: parseFloat(getComputedStyle(p).fontSize) }; });
      const dk = await term();
      ok(dk.n >= 5 && !dk.same && !dk.line && dk.body >= 16, '教材: 大事な言葉に色が付く(ダーク)。本文は16px以上', dk);
      await setTheme(page, 'light');
      const lt = await term();
      ok(lt.same && lt.line && (await look(page)).bg === BG.light, '教材: ライトに切り替えると、大事な言葉は蛍光ペンの線になる', lt);
      await setTheme(page, 'dark');
      ok((await look(page)).bg === BG.dark, 'ダークを選ぶと、ダークに戻る');
      // ダークのまま印刷しても、白い紙に黒い字
      await page.emulateMedia({ media: 'print' });
      const pr = await page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(document.querySelector('.lesson-list li')).color }));
      ok(pr.bg === 'rgb(255, 255, 255)' && pr.ink === 'rgb(51, 49, 59)', 'ダークのまま印刷しても、白い紙に黒い字で出る', pr);
      await page.emulateMedia({ media: 'screen' });

      // 短い式は、途中で折り返さない
      await page.setViewportSize({ width: 360, height: 700 });
      await page.evaluate(() => Course.openLesson('computer-2'));
      const calc = await page.evaluate(() => [...document.querySelectorAll('#view-lesson :is(.calc, .nb)')].filter((x) => x.offsetParent)
        .map((x) => [x.textContent, x.matches('.nb') ? x.getClientRects().length : Math.round(x.getBoundingClientRect().height / parseFloat(getComputedStyle(x).lineHeight))]));
      ok(calc.length >= 10 && calc.every((x) => x[1] === 1) && calc.some((x) => x[0] === '1 − (1 − A)(1 − B)'), '教材: 狭いスマホでも、短い式が途中で折り返さない', calc.filter((x) => x[1] !== 1));

      // ハンズオン: 8ビットは1列に並び、スライダーの左側は値に合わせて塗られる
      await page.setViewportSize({ width: 320, height: 700 });
      const bits = await page.evaluate(() => {
        const box = document.querySelector('#view-lesson .lesson-paper');
        box.innerHTML = '<div id="u-bits"></div><div id="u-range"></div>';
        Hands.show(document.getElementById('u-bits'), 'chk-basics-1-0');
        Hands.show(document.getElementById('u-range'), 'network-31');
        const b = [...box.querySelectorAll('.w-bit')].map((x) => x.getBoundingClientRect());
        return { n: b.length, rows: new Set(b.map((r) => r.top)).size, w: Math.min(...b.map((r) => r.width)), right: Math.max(...b.map((r) => r.right)) };
      });
      ok(bits.n === 8 && bits.rows === 1 && bits.w >= 24 && bits.right <= 320, 'ハンズオン: 幅320pxでも、8ビットが1列に並ぶ', bits);
      const fill = () => page.evaluate(() => { const r = document.querySelector('#u-range input[type=range]'); return [Number(r.value), Math.round(parseFloat(r.style.getPropertyValue('--p'))), Math.round(((r.value - r.min) / (r.max - r.min)) * 100)]; });
      const f0 = await fill();
      await page.focus('#u-range input[type=range]');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      const f1 = await fill();
      ok(f0[1] === f0[2] && f1[1] === f1[2] && f1[0] > f0[0] && f1[1] > f0[1], 'ハンズオン: スライダーの塗りが、値に合わせて動く', [f0, f1]);
      await ctx.close();
    }

    // 指で使う端末: 入力欄の字は16px以上(小さいと、iPhone では押したときに画面が勝手に拡大する)
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block' });
      await ctx.route('**/js/firebase-config.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: NO_SYNC }));
      const page = await ctx.newPage();
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      const small = [];
      for (const nav of ['home', 'cards', 'stats']) {
        await page.click(`#main-nav [data-nav="${nav}"]`);
        small.push(...await page.evaluate(() => [...document.querySelectorAll('main .view:not([hidden]) :is(input:not([type=range], [type=checkbox]), select, textarea)')].filter((x) => parseFloat(getComputedStyle(x).fontSize) < 16).map((x) => x.id || x.className)));
      }
      ok(small.length === 0, 'スマホ: 入力欄の字が16px以上で、押しても画面が拡大しない', small);
      await ctx.close();
    }

    // 幅320pxでも、右にはみ出して切れるものがない(ページは横に動かないので、切れると読めない)
    const cut = (page) => page.evaluate(() => {
      const hits = [];
      document.querySelectorAll('main .view:not([hidden]) *').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (!r.width || r.right <= innerWidth + 0.6) return;
        for (let q = el.parentElement; q && q !== document.body; q = q.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(q).overflowX)) return;
        hits.push(`${el.tagName}.${typeof el.className === 'string' ? el.className : ''} +${Math.round(r.right - innerWidth)}`);
      });
      return hits.slice(0, 5);
    });
    for (const [label, state] of [['はじめて開いたとき', undefined], ['記録があるとき', seeded(Date.now())]]) {
      const { ctx, page } = await open({ os: 'dark', vp: { width: 320, height: 640 }, state });
      const res = {};
      for (const nav of ['home', 'practice', 'exam', 'cards', 'stats']) {
        await page.click(`#main-nav [data-nav="${nav}"]`);
        await page.waitForTimeout(120);
        const hits = await cut(page);
        if (hits.length || await overflow(page) > 0) res[nav] = hits;
      }
      ok(Object.keys(res).length === 0, `幅320px: 5つのタブで、右に切れるものがない(${label})`, res);
      await ctx.close();
    }
  });

  // ===== X. 表示の設定・文節の改行・成績のタブ・定着マップ・条件を選んで解く・くらべる・カードのスワイプ =====
  await section('X', async () => {
    // 1. 文字の大きさ: 選ぶとすぐ変わり、読み込み直しても、最初の表示から同じ大きさ。同期の対象にはしない
    {
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'X-size');
      await page.addInitScript(() => { const seen = []; window.__sizes = seen; new MutationObserver(() => { if (document.body && !seen.length) seen.push(document.documentElement.dataset.size || '標準'); }).observe(document, { childList: true, subtree: true }); });
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      const px = () => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.today-card h2, .today-card h3, .today-card p')).fontSize));
      const before = await px();
      await page.click('#theme-toggle');
      ok(await page.locator('.dp-opt').count() === 7 && await page.locator('.dp-opt[aria-pressed="true"]').count() === 2, '表示の設定: 明るさ3つと文字の大きさ4つを選べ、いまの設定に印が付く');
      await page.click('[data-kind="size"][data-v="xl"]');
      const big = await px();
      ok(Math.abs(big / before - 1.22) < 0.01 && await overflow(page) <= 0, '文字の大きさ: 特大を選ぶと1.22倍になり、横にはみ出さない', [before, big]);
      await page.keyboard.press('Escape');
      ok(await page.locator('#disp-panel').isHidden() && await page.evaluate(() => document.activeElement.id) === 'theme-toggle', '表示の設定: Escで閉じ、ボタンに戻る');
      await page.reload();
      await page.waitForSelector('.today-card');
      ok(await px() === big && (await page.evaluate(() => window.__sizes[0])) === 'xl', '文字の大きさ: 読み込み直しても、最初の表示から特大のまま', await page.evaluate(() => window.__sizes));
      ok(await page.evaluate(() => !JSON.stringify(Store.snapshot()).includes('"xl"')), '文字の大きさは、この端末だけの設定(同期しない)');
      // 教材の途中で大きさを変えても、読んでいた段落が画面から消えない
      await page.evaluate(() => Course.openLesson('computer-3', 3));
      await settled(page);
      await page.evaluate(() => window.scrollBy(0, 300));
      const at = await page.evaluate(() => { const y = document.querySelector('.site-header').getBoundingClientRect().bottom + 30, el = [...document.querySelectorAll('.lesson-paper p, .lesson-paper li, .lesson-paper tr, .lesson-paper h3, .lesson-paper button, .lesson-paper summary')].find((x) => x.getBoundingClientRect().bottom > y); el.id = 'x-here'; return el.getBoundingClientRect().top; });
      await page.click('#theme-toggle');
      await page.click('[data-kind="size"][data-v=""]');
      const at2 = await page.evaluate(() => document.getElementById('x-here').getBoundingClientRect().top);
      ok(Math.abs(at - at2) < 3, '文字の大きさを変えても、画面のいちばん上で読んでいた段落は動かない', [at, at2]);
      ok(await page.evaluate(() => localStorage.getItem('ap-size')) === null, '「標準」に戻すと、設定が消える');
      await ctx.close();
    }
    // 2. 文節の改行: 対応していないブラウザ(iPhone・iPad)では、文節の切れ目に折り返しの印を入れる
    {
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'X-phrase');
      await page.addInitScript(() => { const real = CSS.supports.bind(CSS); CSS.supports = (...a) => (String(a[1] || a[0]).includes('auto-phrase') ? false : real(...a)); });
      await page.goto(`${BASE}#lesson/security-1`);
      await page.waitForSelector('.lesson-paper');
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => ({ on: document.documentElement.classList.contains('has-phrases'), n: document.querySelectorAll('.lesson-paper wbr').length,
        code: document.querySelectorAll('pre wbr, input wbr, svg wbr').length, text: document.querySelector('.lesson-paper').textContent }));
      const raw = await page.evaluate(() => AP.lessons.flatMap((l) => l.units).find((u) => u.id === 'security-1').sections[0].body.replace(/\*\*/g, '').slice(0, 20));
      ok(r.on && r.n > 200 && r.code === 0 && r.text.includes(raw), '文節の改行: 教材に折り返しの印が入り、文章の中身は変わらない', [r.n, r.code, raw]);
      ok(await overflow(page) <= 0, '文節の改行: 横にはみ出さない');
      await page.evaluate(() => Quiz.open('check', 'security-1'));
      await answer(page, false);
      await page.waitForTimeout(150);
      ok(await page.locator('#view-quiz .feedback wbr').count() > 0, '文節の改行: あとから出る解説にも効く');
      await ctx.close();
      const x = await newPage(browser, { width: 390, height: 844 }, null, errors, 'X-phrase2');
      await x.page.goto(BASE);
      await x.page.waitForSelector('.today-card, .onb, main .view:not([hidden])');
      ok(await x.page.evaluate(() => !document.documentElement.classList.contains('has-phrases')), '文節の改行: ブラウザが対応していれば、印は入れない');
      await x.ctx.close();
    }
    // 3. iPad のウィンドウ表示: 左上の閉じるボタンに重ならないように、サイト名をずらす
    {
      const { ctx, page } = await newPage(browser, { width: 700, height: 900 }, seeded(Date.now()), errors, 'X-ipad');
      await page.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { value: true }); Object.defineProperty(window, 'screen', { value: { width: 1024, height: 1366 } }); });
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      const left = () => page.evaluate(() => document.querySelector('.site-header .brand, .site-header a, .site-header button').getBoundingClientRect().left);
      const a = await left();
      await page.setViewportSize({ width: 1024, height: 1300 });
      await page.waitForTimeout(100);
      const full = await page.evaluate(() => document.documentElement.classList.contains('in-window'));
      ok(a >= 70 && !full, 'iPad: ウィンドウで使うときだけ、サイト名を右にずらす', [a, full]);
      await ctx.close();
    }
    // 4. 成績のタブと、定着マップ
    {
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'X-stats');
      await page.goto(`${BASE}#stats/log`);
      await page.waitForSelector('#view-stats .st-tabs');
      const tab = () => page.locator('[data-tab].is-active').getAttribute('data-tab');
      ok(await tab() === 'log' && await page.locator('.cal-wrap').isVisible(), '成績: URL から「記録」のタブを開ける');
      const seen = {};
      for (const t of ['power', 'past', 'review', 'log']) {
        await page.click(`[data-tab="${t}"]`);
        seen[t] = [await tab() === t, await overflow(page) <= 0, await page.evaluate(() => document.body.scrollHeight)];
      }
      ok(Object.values(seen).every((x) => x[0] && x[1] && x[2] < 3200), '成績: 4つのタブに分かれ、どれも長すぎず、横にはみ出さない', seen);
      await page.goBack();
      ok(await tab() === 'review', '成績: ブラウザの「戻る」で、前のタブに戻る');
      ok((await page.locator('#due-start').innerText()).includes('復習'), '成績: 復習のタブから、今日の復習を始められる');
      await page.click('[data-tab="power"]');
      const cell = page.locator('.ms-cell[data-ms="basics-1"]');
      await cell.click();
      ok(await cell.getAttribute('aria-pressed') === 'true' && (await page.locator('#ms-detail').innerText()).includes('基数変換'), '定着マップ: ユニットを押すと、くわしい状態が出る');
      ok(await page.evaluate(() => { const r = [...document.querySelectorAll('.ms-row')].map((x) => new Set([...x.querySelectorAll('.ms-cell')].map((c) => c.offsetTop)).size); return r.slice(0, 7).every((n) => n === 1); }), '定着マップ: スマホでも、1つの分野が1行に収まる');
      await page.click('[data-ms-quiz]');
      const n = await page.evaluate(() => { let i = 0; while (Quiz.current()) { document.querySelector(`#view-quiz .choice[data-i="${Quiz.current().answer}"]`).click(); document.getElementById('quiz-next-btn').click(); i += 1; if (i > 20) break; } return i; });
      ok(n > 0 && n <= 10 && await page.evaluate(() => Mastery.unit(AP.lessons[0].units[0]).pct) > 10, '定着マップ: 浅い順に最大10問を解くと、定着度が上がる', n);
      await page.evaluate(() => App.goHome());
      ok(/定着 \d+%/.test(await page.locator('.unit-row[data-unit="basics-1"]').textContent()), '学習マップ: 終えたユニットに、定着度が出る');
      await page.evaluate(() => Course.openLesson('trend-guard'));
      ok(await page.locator('.crumb').evaluate((e) => e.offsetHeight) < 30 && !(await page.locator('.crumb').innerText()).includes('ランサムウェア'), '教材: スマホでは、道すじが1行に収まる(題名は、すぐ下の見出しに出る)');
      await ctx.close();
    }
    // 5. 条件を選んで解く
    {
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'X-pick');
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      await page.click('#main-nav [data-nav="practice"]');
      await page.click('[data-go="pick"]');
      const count = async () => Number(((await page.locator('.pk-go p').innerText()).match(/([\d,]+)問/) || [0, '0'])[1].replace(',', ''));
      const all = await count();
      await page.click('[data-k="part"][data-v="network"]');
      await page.click('[data-k="kind"][data-v="calc"]');
      const calc = await count();
      ok(all > 1000 && calc > 5 && calc < 40, '条件を選んで解く: 条件を足すと、当てはまる問題の数が減る', [all, calc]);
      await page.click('[data-k="n"][data-v="10"]');
      await page.click('#pick-start');
      const ids = await page.evaluate(() => { const out = []; for (let i = 0; i < 30 && Quiz.current(); i++) { const q = Quiz.current(); out.push([q.partId, Pick.isCalc(q)]); document.querySelector(`#view-quiz .choice[data-i="${q.answer}"]`).click(); document.getElementById('quiz-next-btn').click(); } return out; });
      ok(ids.length === Math.min(10, calc) && ids.every(([p, c]) => p === 'network' && c), '条件を選んで解く: 条件に合う問題だけが出る', ids);
      await page.goto(`${BASE}#practice/pick`);
      await page.reload();
      await page.waitForSelector('#pick');
      ok(await page.locator('[data-k="part"][data-v="network"].is-active').count() === 1 && await page.locator('[data-k="kind"][data-v="calc"].is-active').count() === 1, '条件を選んで解く: 選んだ条件は、次に開いたときも残る');
      await page.click('[data-k="preset"][data-v="3"]');
      await page.waitForFunction(() => /[\d,]+問/.test(document.querySelector('.pk-go p').innerText), null, { timeout: 15000 });
      const freq = await count();
      ok(freq > 200 && freq < 600, '条件を選んで解く: よく出る論点だけにしぼれる', freq);
      await page.click('[data-k="past"][data-v="wrong"]');
      ok(await page.locator('#pick-start').isDisabled() || await count() > 0, '条件を選んで解く: 当てはまる問題がなければ、始められない');
      ok(await overflow(page) <= 0, '条件を選んで解く: 横はみ出しなし');
      await ctx.close();
    }
    // 6. くらべる: 並べた表・「どっち?」・問題の解説の「2つの違い」
    {
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'X-pairs');
      await page.goto(`${BASE}#cards/pairs`);
      await page.waitForSelector('.pr-list');
      ok(await page.locator('.pr-item').count() === await page.evaluate(() => AP.pairs.length) && await page.locator('.memo-tab').count() === 4, 'くらべる: 暗記タブの4つ目に、すべての組が並ぶ');
      await page.click('[data-pf="database"]');
      ok(await page.locator('.pr-item').count() === await page.evaluate(() => AP.pairs.filter((g) => g.partId === 'database').length), 'くらべる: 分野でしぼれる');
      await page.click('.pr-item summary');
      ok(await page.locator('.pr-item[open] .cmp-w').count() >= 2 && await page.locator('.pr-item[open] .cmp-tip').isVisible() && await overflow(page) <= 0, 'くらべる: 組を開くと、違いが並び、コツが出る');
      await page.click('[data-pf="all"]');
      await page.click('#pair-start');
      const pick = (right) => page.evaluate((r) => { const s = document.querySelector('.pr-s').textContent, g = AP.pairs.find((x) => x.quiz.some((q) => q.s === s)), q = g.quiz.find((x) => x.s === s); return r ? q.a : (q.a + 1) % g.words.length; }, right);
      let first = await pick(false);
      await page.click(`[data-pick="${first}"]`);
      ok(await page.locator('.pr-w.is-right').count() === 1 && await page.locator('.pr-w.is-wrong').count() === 1 && await page.locator('.pr-ask .cmp-w').count() >= 2, 'どっち?: 間違えると、正解と違いがその場で出る');
      await page.keyboard.press('Enter');
      for (let i = 1; i < 10; i++) { const a = await pick(true); await page.keyboard.press(String(a + 1)); await page.waitForSelector('#pair-next'); await page.keyboard.press('Enter'); }
      ok((await page.locator('.pr-score').innerText()).replace(/\s/g, '') === '9/10問正解' && await page.locator('.pr-done ~ .pr-list .pr-item').count() === 1, 'どっち?: 数字キーとEnterで進め、終わると、取り違えた組が出る', await page.locator('.pr-score').innerText());
      ok(await page.evaluate(() => Object.values(Store.pref('pairs')).filter((n) => n > 0).length) >= 1 && await page.evaluate(() => Object.keys(Store.answerStats()).every((k) => Store.answerStats()[k].total >= 0)), 'どっち?: 組ごとの記録が残る');
      // 同じ組の用語を選んで間違えると、解説に「2つの違い」が出る
      await page.evaluate(() => { const q = AP.allQuestions.find((x) => x.choices.some((c, i) => i !== x.answer && Pairs.between(x.choices[x.answer], c))); Quiz.start({ title: '確認', mode: 'practice', questions: [q], onBack: App.goHome, backLabel: '戻る', onFinish() {} }); });
      const near = await page.evaluate(() => { const q = Quiz.current(); return q.choices.findIndex((c, i) => i !== q.answer && Pairs.between(q.choices[q.answer], c)); });
      await page.click(`#view-quiz .choice[data-i="${near}"]`);
      ok(await page.locator('.feedback .cmp-hint .cmp-w').count() === 2, '問題の解説: 取り違えた2つの用語の違いが並ぶ');
      await page.evaluate(() => Course.openLesson('computer-2'));
      await page.waitForSelector('#lesson-pairs .pr-item');
      ok(await page.locator('#lesson-pairs .pr-item').count() >= 3, '教材の終わりに、そのユニットの取り違えやすい用語が並ぶ');
      await ctx.close();
    }
    // 7. 用語カード: 払って答える・1枚戻す・教材で読む
    {
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'X-cards');
      await page.goto(`${BASE}#cards`);
      await page.waitForSelector('#flashcard');
      const term = () => page.locator('.card-face.front .cf-term').innerText();
      const left = async () => Number((await page.locator('.card-counter').innerText()).match(/残り (\d+)/)[1]);
      const swipe = async (dx, dy = 0) => {
        const b = await page.locator('#flashcard').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
        await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 8 }); await page.mouse.up();
        await page.waitForTimeout(260);
      };
      const first = await term(), n = await left();
      await swipe(50);
      ok(await term() === first && await left() === n && await page.locator('#flashcard.is-flipped').count() === 0, 'カード: 少しだけ動かして離しても、答えたことにならず、めくれもしない');
      await swipe(140);
      const second = await term();
      ok(second !== first && await left() === n - 1, 'カード: 右へ払うと「覚えた」になり、次のカードが出る', [first, second]);
      await swipe(-140);
      ok(await term() !== second && await left() === n - 1, 'カード: 左へ払うと「まだ」になり、あとでもう一度出る');
      await page.click('#card-undo');
      ok(await term() === second && await left() === n - 1 && await page.locator('#card-undo').count() === 0, 'カード: 1枚戻すと、直前のカードに戻る');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Backspace');
      ok(await term() === second, 'カード: Backspace でも1枚戻せる');
      ok(await page.locator('#card-links').isHidden(), 'カード: めくるまでは、教材へのリンクを出さない');
      await page.keyboard.press(' ');
      await page.waitForTimeout(500);
      await page.click('#card-lesson');
      await page.waitForSelector('#view-lesson:not([hidden]) .lesson-paper');
      await page.goBack();
      await page.waitForSelector('#flashcard');
      ok(await term() === second && await page.locator('#flashcard.is-flipped').count() === 1, 'カード: 教材を読んで戻ると、同じカードの続きから');
      await ctx.close();
    }
  });

  // ===== Z. 本番(CBT)に合わせた機能: 画面の電卓・メモ・本番ガイド・前日と当日のメニュー =====
  await section('Z', async () => {
    const cur = (page) => page.locator('.calc-cur').innerText();
    const shown = (page) => page.evaluate(() => document.querySelectorAll('.tool-win:not([hidden])').length);
    // 1. 模試(PC): キーボードと、つまんで動かす操作
    {
      const { ctx, page } = await newPage(browser, { width: 1280, height: 860 }, seeded(Date.now()), errors, 'Z-pc');
      await page.goto(`${BASE}#exam`);
      await page.waitForSelector('[data-plan]');
      await page.click('[data-plan="0"]');
      await page.click('[data-tool="calc"]');
      await page.keyboard.type('12.5*4=');
      ok(await cur(page) === '50' && await page.locator('.choice.is-picked').count() === 0, '電卓: キーボードで打て、問題の選択肢は動かない', await cur(page));
      const box = () => page.locator('.tool-win.is-calc').boundingBox();
      const a = await box();
      await page.mouse.move(a.x + 40, a.y + 15); await page.mouse.down(); await page.mouse.move(400, 300, { steps: 5 }); await page.mouse.up();
      const b = await box();
      ok(Math.abs(b.x - 360) < 3 && Math.abs(b.y - 285) < 3, '電卓: 見出しをつかんで動かせる', b);
      await page.click('.tool-win.is-calc [data-ws-to="l"]');
      const c = await box();
      ok(c.width > b.width + 30, '電卓: 大きさを変えられる', [b.width, c.width]);
      await page.mouse.move(c.x + 40, c.y + 15); await page.mouse.down(); await page.mouse.move(2000, 2000, { steps: 5 }); await page.mouse.up();
      const d = await box();
      ok(d.x + d.width <= 1280 && d.y + d.height <= 860, '電卓: 画面の外には出ない', d);
      await page.click('.choice[data-i="1"]');
      await page.keyboard.press('ArrowRight');
      ok((await page.locator('.cbt-no').innerText()).startsWith('問2') && await shown(page) === 1, '電卓: 問題を押したあとは、キーで次の問題へ進める(電卓は開いたまま)');
      await page.click('.tool-win.is-calc .tw-close');
      ok(await shown(page) === 0 && await page.evaluate(() => document.activeElement.dataset.tool) === 'calc', '電卓: 閉じると、開いたボタンに戻る');
      await page.click('[data-tool="memo"]');
      await page.keyboard.type('1 2 3 A');
      ok(await page.locator('.memo-text').inputValue() === '1 2 3 A' && await page.locator('.choice.is-picked').count() === 0, 'メモ: 書いても、問題の選択肢は動かない');
      await page.click('#quiz-quit'); await page.click('#cbt-suspend');
      ok(await shown(page) === 0, '模試を離れると、電卓とメモはしまわれる');
      await page.click('#exam-resume-btn'); await page.click('[data-tool="memo"]');
      ok(await page.locator('.memo-text').inputValue() === '1 2 3 A', 'メモ: 中断した模試を再開すると、残っている');
      await page.click('#quiz-quit'); await page.click('#cbt-discard');
      await page.click('[data-plan="0"]'); await page.click('[data-tool="memo"]');
      ok(await page.locator('.memo-text').inputValue() === '', 'メモ: 新しい模試では、空から始まる');
      await ctx.close();
    }
    // 2. スマホ: 計算問題・ドリル・科目B
    {
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'Z-sp');
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      await page.evaluate(() => Quiz.start({ title: '確認', mode: 'practice', questions: [AP.allQuestions.find(Pick.isCalc), AP.allQuestions.find((q) => !Pick.isCalc(q))], onBack: App.goHome, backLabel: '戻る', onFinish() {} }));
      await page.click('[data-tool="calc"]');
      for (const k of ['7', '*', '8', '=']) await page.click(`[data-calc="${k}"]`);
      ok(await cur(page) === '56', '電卓: 一問一答の計算問題でも使える');
      await page.evaluate(() => { document.querySelector('#view-quiz .choice').click(); document.getElementById('quiz-next-btn').click(); });
      ok(await page.locator('#view-quiz [data-tool]').count() === 0 && await shown(page) === 0, '電卓: 計算でない問題には出さない');
      await page.evaluate(() => { App.navigate('practice'); Drill.render('all'); });
      ok(await page.locator('.drill-card [data-tool="calc"]').isVisible() && !(await page.locator('#view-practice').innerText()).includes('使えません'), '計算ドリル: 電卓を開ける(「電卓は使えない」という誤りを直した)');
      await page.evaluate(() => { App.navigate('practice'); Paper.start(AP.papers[0].id); });
      await page.click('[data-tool="memo"]');
      const m = await page.locator('.tool-win.is-memo').boundingBox();
      ok(m.x >= 0 && m.x + m.width <= 390 && m.y >= 0 && m.y + m.height <= 844 && await overflow(page) <= 0, '科目B: メモが、画面に収まって開く', m);
      await page.setViewportSize({ width: 320, height: 640 });
      await page.waitForTimeout(150);
      ok(await page.evaluate(() => { const r = document.querySelector('.tool-win.is-memo').getBoundingClientRect(); return r.right <= 320 && r.left >= 0; }) && await overflow(page) <= 0, '科目B: 幅320pxでも、はみ出さない');
      await ctx.close();
    }
    // 3. 本番ガイド
    {
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seeded(Date.now()), errors, 'Z-guide');
      await page.goto(`${BASE}#exam/guide`);
      await page.waitForSelector('.gd');
      ok(await page.locator('.gd-card').count() === 6 && await overflow(page) <= 0, '本番ガイド: URL から開け、横にはみ出さない');
      ok(await page.evaluate(() => Guide.TIME.every((x) => x.rows.reduce((n, r) => n + r[0], 0) === 150)), '本番ガイド: 時間の使い方が、合わせて150分になる');
      await page.check('[data-pack="id"]');
      await page.reload();
      await page.waitForSelector('.gd');
      ok(await page.isChecked('[data-pack="id"]') && (await page.locator('.gd-count').innerText()).startsWith('1 /'), '本番ガイド: 持ち物の印が残る');
      await page.goto(`${BASE}#exam`);
      await page.click('.guide-link');
      ok(await page.locator('.gd').isVisible() && page.url().endsWith('#exam/guide'), '模試の画面から、本番ガイドを開ける');
      await page.evaluate(() => Search.open('持ち物'));
      await page.click('[data-page]');
      ok(await page.locator('.gd').isVisible(), '検索: 「持ち物」で、本番ガイドが見つかる');
      await page.evaluate(() => Search.open('ダークモード'));
      await page.click('[data-page]');
      ok(await page.locator('#disp-panel').isVisible(), '検索: 「ダークモード」で、表示の設定が開く');
      await page.keyboard.press('Escape');
      await page.evaluate(() => Search.open('フェールソフト'));
      await page.click('.is-exact [data-pair]');
      ok(await page.locator('.pr-item[data-pair="fail"][open]').count() === 1, '検索: 用語から、似た用語とくらべる表へ進める');
      await ctx.close();
    }
    // 4. 試験が近い日のホーム
    for (const [day, want] of [['2027-02-01', 'apply'], ['2027-02-11', 'late'], ['2027-02-12', 'eve'], ['2027-02-13', 'day'], ['2027-03-09', 'dayB']]) {
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, Object.assign(seeded(Date.now()), { prefs: { examDate: '2027-02-13', examBDate: '2027-03-09' } }), errors, `Z-${want}`);
      await page.clock.setFixedTime(new Date(`${day}T09:00:00`));
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      const acts = await page.evaluate(() => [...document.querySelectorAll('.task-row')].map((r) => r.dataset.act));
      const near = await page.locator('.near-line').count();
      if (want === 'apply') ok(acts[0] === 'apply' && (await page.locator('.task-row').first().innerText()).includes('2月10日まで') && near === 0, 'ホーム: 申込みは、受ける日の3日前までと案内する', acts);
      if (want === 'late') ok(!acts.includes('apply') && near === 1 && acts.length > 2, 'ホーム: 3日前を過ぎたら申込みは出さず、持ち物と当日の流れを案内する', [acts, near]);
      if (/eve|day/.test(want)) {
        ok(acts[0] === 'guide' && acts.every((a) => ['guide', 'review', 'points', 'cards'].includes(a)) && near === 0, `ホーム: 試験の前日・当日は、持ち物の確認と復習だけにする(${want})`, acts);
        await page.click('.task-row[data-act="guide"]');
        ok(await page.locator('.gd').isVisible(), `ホーム: そこから本番ガイドを開ける(${want})`);
      }
      await ctx.close();
    }
  });

  // ---- 1. 今日のメニュー: 終えた課題の時間も数える・次の課題へ1回で進む・最近の成績で弱点を選ぶ・科目Aのあとは科目Bの分野だけ ----
  await section('1', async () => {
    // 基礎を n ユニット終えている利用者(1日おきに学び、4問に1問を間違えた)。平日90分・土日180分
    const start = async (iso, n, prefs) => {
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, null, errors, iso);
      await page.clock.setFixedTime(new Date(iso));
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      const now = new Date(iso).getTime();
      const st = await page.evaluate(([t0, k, pr, D]) => {
        const s = { v: 2, deviceId: 'dm', units: {}, srs: {}, lastWrong: {}, lastRight: {}, counters: { dm: { answers: {}, reasons: {}, days: {}, acts: {} } }, prefs: Object.assign({ planStart: '2026-12-10', minsWeekday: 90, minsHoliday: 180 }, pr), prefsAt: t0 };
        const all = Order.units();
        all.slice(0, k < 0 ? all.length + k : k).forEach((u, i) => {
          const at = t0 - (44 - (i % 40)) * D;
          s.units[u.id] = { cleared: true, best: 12, total: 12, at, clearedAt: at };
          u.checks.forEach((c, j) => {
            const bad = j % 4 === 0, a = s.counters.dm.answers[c.partId] || (s.counters.dm.answers[c.partId] = { c: 0, t: 0 });
            s.srs[c.qid] = { reps: bad ? 0 : 1, interval: 1, due: at + D };
            s[bad ? 'lastWrong' : 'lastRight'][c.qid] = at;
            a.t += 1; a.c += bad ? 0 : 1;
          });
        });
        return s;
      }, [now, n, prefs || {}, DAY]);
      await page.evaluate((s) => { localStorage.setItem('ap-study-v1', JSON.stringify(s)); }, st);
      await page.reload();
      await page.waitForSelector('.today-card');
      return { ctx, page };
    };
    const menu = (page) => page.evaluate(() => { const p = Plan.compute(); return { core: p.tasks.filter((t) => !t.optional).map((t) => t.act), left: p.tasks.filter((t) => !t.optional && !t.done).map((t) => t.act), mins: p.tasks.filter((t) => !t.optional && !t.done).reduce((n2, t) => n2 + (t.mins || 0), 0) }; });
    // 「次の課題」を、画面を通さずに終えたことにする
    const doNext = (page) => page.evaluate(() => {
      const p = Plan.compute(), t = p.nextTask;
      if (t.act === 'review') Store.logAct('review', Math.min(p.review.due, p.review.left));
      else if (t.act === 'unit' || t.act === 'trend') Store.setUnitResult(t.id, 12, 12, true);
      else if (t.act === 'weak') { Store.logAct('weak'); Store.logAct(`weak:${t.id}`); }
      else if (t.act === 'drill') Store.logAct('drill', 10);
      else if (t.act === 'cards') { Store.logAct('cards', Cards.todayCount()); Store.logAct('cardNew', 10); Store.logAct('cardRev', 60); }
      else if (t.act === 'points') Store.logAct('points', Rank.PER_DAY);
      else if (t.act === 'apply') Plan.markApplied(p.apply.key, true);
      else if (t.act === 'part') { Store.setPartExamResult(t.id, 80, true); Store.logAct('part'); }
      else if (t.act === 'paper' || t.act === 'case') { Store.setCaseResult(t.id, 80, true); Store.logAct(t.act); }
      else Store.logAct(t.act);
      return t.act;
    });
    for (const [name, iso, n] of [['基礎固めの平日', '2026-12-28T20:00:00', 20], ['最後のユニットの日', '2027-01-06T20:00:00', -1], ['演習期の平日', '2027-01-13T20:00:00', 99], ['演習期の土曜', '2027-01-16T10:00:00', 99], ['仕上げの平日', '2027-01-29T20:00:00', 99]]) {
      const { ctx, page } = await start(iso, n, { pmFields: ['db', 'nw', 'pm', 'audit'] });
      const first = await menu(page), log = [];
      let now = first;
      for (let i = 0; i < 12 && now.left.length; i++) {
        const did = await doNext(page);
        now = await menu(page);
        log.push([did, now.core.length]);
        if (now.core.length > first.core.length) break;
      }
      ok(!now.left.length && now.core.length <= first.core.length, `今日のメニュー(${name}): 課題を終えても「今日やること」が増えず、終わりまで着ける`, { first, log });
      await ctx.close();
    }

    // 次の課題へ: 復習 → 結果の画面 → 次の課題
    {
      const { ctx, page } = await start('2027-01-13T20:00:00', 99, { pmFields: ['db', 'nw', 'pm', 'audit'] });
      const n0 = await menu(page);
      await page.click('#today-start');
      ok((await page.locator('.quiz-title, .quiz-head, #view-quiz').first().innerText()).includes('今日の復習'), '次の課題へ: 最初は今日の復習から');
      // よく出る論点の問題が、期限の来た問題の中から先に選ばれる
      const avg = await page.evaluate(() => {
        const mean = (ids) => ids.reduce((s, id) => s + Order.valueOf(id), 0) / ids.length;
        const due = Plan.reviewPool().map((q) => q.qid).filter((id) => Store.srsState(id) && Store.srsState(id).due <= Date.now());
        return [mean(Store.reviewQueue(due, 30, Order.valueOf)), mean(due)];
      });
      ok(avg[0] > avg[1] * 1.6, '復習: 本番によく出る論点の問題が先に出る', avg);
      await page.evaluate(() => { while (document.querySelector('#view-quiz .choice')) { const q = Quiz.current(); document.querySelector(`#view-quiz .choice[data-i="${q.answer}"]`).click(); document.getElementById('quiz-next-btn').click(); } });
      const strip = page.locator('.menu-next');
      const next = await page.evaluate(() => Plan.compute().nextTask.label);
      ok(await strip.count() === 1 && (await strip.innerText()).includes(`1/${n0.core.length} 完了`) && (await strip.innerText()).includes(next), '次の課題へ: 結果の画面に、今日どこまで終えたかと、次の課題が出る', [await strip.innerText(), next]);
      ok(await overflow(page) <= 0 && (await page.locator('.mn-go').boundingBox()).height >= 44, '次の課題へ: はみ出さず、押しやすい大きさ');
      await page.click('.mn-go');
      ok(await page.evaluate(() => location.hash) !== '' && !(await page.locator('.quiz-result').isVisible()), '次の課題へ: 押すと、その課題が開く', await page.evaluate(() => location.hash));
      await page.evaluate(() => history.back());
      await page.waitForTimeout(80);
      ok(await page.locator('.today-card').isVisible(), '次の課題へ: 戻ると、終えたクイズではなくホームに戻る');
      // 計算ドリル(10問)・用語カードを終えたところにも出る。記録を開いて見直すだけの模試には出さない
      await page.evaluate(() => { App.navigate('practice'); Drill.render('mix'); });
      const drill = await page.evaluate(() => { const seen = []; for (let i = 0; i < 10; i++) { document.getElementById('drill-input').value = '1'; document.getElementById('drill-check').click(); seen.push(document.querySelectorAll('#view-practice .menu-next').length); if (i < 9) document.getElementById('drill-next').click(); } return seen; });
      ok(drill.slice(0, 9).every((x) => !x) && drill[9] === 1, '次の課題へ: 計算ドリルは、10問を解き終えたところで出る', drill);
      await page.evaluate(() => { Cards.open('points'); App.show('cards'); App.goHome(); });
      await page.click('.task-row[data-act="cards"]');
      ok(await page.locator('#flashcard').isVisible(), '今日のメニュー: 前に要点まとめを見ていても、用語カードの課題はカードを開く');
      await page.evaluate(() => { while (document.getElementById('card-yes')) document.getElementById('card-yes').click(); });
      ok(await page.locator('#view-cards .menu-next').isVisible(), '次の課題へ: 用語カードを終えたところにも出る');
      await ctx.close();
    }

    // 弱点: 本番の出題数と最近の正答率で選び、同じ分野を続けない
    {
      const { ctx, page } = await start('2027-01-13T20:00:00', 99, { pmFields: ['db', 'nw', 'pm', 'audit'] });
      const pick = () => page.evaluate(() => { const w = Coach.weakestPart(); return w && [w.part.id, w.reason]; });
      const day = [];
      for (let i = 0; i < 6; i++) {
        await page.clock.setFixedTime(new Date(new Date('2027-01-13T20:00:00').getTime() + i * DAY));
        const [id] = await pick();
        day.push(id);
        await page.evaluate((p) => { Store.logAct('weak'); Store.logAct(`weak:${p}`); }, id);
      }
      ok(day.every((x, i) => !i || x !== day[i - 1]) && new Set(day).size >= 3, '弱点ドリル: 同じ分野が続かない', day);
      ok(['strategy', 'computer'].includes(day[0]), '弱点ドリル: 正答率が同じくらいなら、本番で多く出る分野を先に選ぶ', day);
      await page.evaluate(() => App.goHome());
      const row = await page.locator('.task-row[data-act="weak"]').innerText();
      const last = await page.evaluate((p) => AP.parts.find((x) => x.id === p).name, day[5]);
      ok(row.includes(last) && row.includes('完了'), '弱点ドリル: 終えたあとは、今日解いた分野の名前で「完了」になる', row);
      const change = await page.evaluate(() => {
        const of = () => Coach.outlook().find((x) => x.part.id === 'database');
        const a = of();
        for (let i = 0; i < 40; i++) Store.recordAnswer('database', true);
        const b = of();
        return { before: a.expected, after: b.expected, rate: b.rate, recent: b.recent, all: Store.answerStats().database };
      });
      ok(change.recent && change.rate === 1 && change.after > change.before + 0.5 && change.all.correct < change.all.total, '合格予測: 最近よく解けている分野は、これまでの平均に引っぱられず、すぐ予想に出る', change);
      await page.evaluate(() => App.navigate('stats'));
      ok((await page.locator('.acc-row', { hasText: 'データベース' }).innerText()).includes('最近 100%'), '成績: 分野別の正答率に、最近の正答率も出る');
      await ctx.close();
    }

    // 科目Aのあと: 復習と用語カードは、科目Bで解く分野(問1 + 選んだ分野)だけ
    {
      const { ctx, page } = await start('2027-02-17T20:00:00', 99, { pmFields: ['db', 'nw', 'pm', 'audit'] });
      const r = await page.evaluate(() => {
        const uniq = (l) => [...new Set(l)].sort();
        Coach.startReview();
        const quiz = []; while (document.querySelector('#view-quiz .choice')) { quiz.push(Quiz.current().partId); document.querySelector('#view-quiz .choice').click(); document.getElementById('quiz-next-btn').click(); }
        Cards.openToday();
        const cards = []; while (document.getElementById('card-yes')) { cards.push(document.getElementById('flashcard').dataset.f); document.getElementById('card-yes').click(); }
        return { focus: uniq(Plan.focusParts()), quiz: uniq(quiz), cards: uniq(cards), chip: document.querySelector('[data-filter="all"]').innerText };
      });
      ok(JSON.stringify(r.focus) === JSON.stringify(['database', 'management', 'network', 'security']), '科目Bの期間: 分野は、問1のセキュリティと、選んだ4分野から決まる', r.focus);
      ok(r.quiz.length > 1 && r.quiz.every((x) => r.focus.includes(x)) && r.cards.length && r.cards.every((x) => r.focus.includes(x)) && r.chip === '科目Bで解く分野', '科目Bの期間: 復習と用語カードは、その分野のものだけになる', r);
      await page.evaluate(() => Store.setPref('pmFields', []));
      ok(await page.evaluate(() => Plan.focusParts()) === null, '科目Bの期間: 分野をまだ選んでいなければ、すべての分野から出す');
      await ctx.close();
    }
  });

  // ---- 2. つまずいた所だけを読む: 先に解く → 残った節 → 解き直し → 完了 / 読み直すとよい論点 / 模試で間違えた論点 / 今日のメニューの数 ----
  await section('2', async () => {
    const NOW = '2026-12-28T09:00:00';
    const start = async (vp, prefs) => {
      const st = seeded(new Date(NOW).getTime());
      Object.assign(st.prefs, { courseOrder: 'site' }, prefs || {});
      const { ctx, page } = await newPage(browser, vp, st, errors, 'stumble');
      await page.clock.setFixedTime(new Date(NOW));
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      return { ctx, page };
    };
    const txt = async (page, sel) => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ');
    const hash = (page) => page.evaluate(() => location.hash);
    const secs = (page) => page.evaluate(() => [...document.querySelectorAll('#view-lesson .lesson-section')].map((e) => Number(e.id.slice(4))));
    {
      const { ctx, page } = await start({ width: 390, height: 844 });
      const row = () => page.locator('.unit-row[data-unit="database-2"]').textContent().then((t) => t.replace(/\s+/g, ' '));
      const total = await page.evaluate(() => AP.lessons.flatMap((l) => l.units).find((u) => u.id === 'database-2').sections.length);
      await page.evaluate(() => Course.openLesson('database-2'));
      ok((await txt(page, '.read-box')).startsWith('先に解くこともできます。一問一答(15問)から始めて'), '先に解く: まだ読んでいない教材の先頭で、問題から始める方法を案内する', await txt(page, '.read-box'));
      await page.click('.read-box [data-check]');
      await page.waitForSelector('#view-quiz .choice');
      await finishQuiz(page, (n) => n > 3); // はじめの4問を間違える
      const res = await txt(page, '#view-quiz .quiz-result'), want = await page.evaluate(() => Stumble.unit(AP.lessons.flatMap((l) => l.units).find((u) => u.id === 'database-2')));
      ok(res.includes('あと 4問') && res.includes('間違えた節だけを読んで、その問題を解き直しましょう') && !res.includes('ユニット完了です。ここで'), '先に解く: 80%に届かないと、残りの問題数と次にすることを出す', res.slice(0, 260));
      ok(res.includes(`間違えた節だけ読む(${want.secs.length}節・約${want.mins}分)`) && want.secs.length < total, '先に解く: 読む節の数と時間を出す', [want.secs, want.mins]);
      await page.evaluate(() => App.goHome());
      ok((await row()).includes('残り4問 →'), '学習マップ: 残りの問題数が分かる', await row());
      // 残った節だけを読む
      await page.evaluate(() => Course.openLesson('database-2'));
      const box = await txt(page, '.read-box');
      ok(box.includes('まだ解けていない問題が4問あります') && box.includes(`${want.secs.length}節(約${want.mins}分)だけ読んで`), '残った節: 教材を開き直すと、読む量と解き直しを案内する', box);
      await page.click('.read-box [data-only]');
      ok(await hash(page) === '#lesson/database-2/left' && JSON.stringify(await secs(page)) === JSON.stringify(want.secs), '残った節: 間違えた問題の節だけが出る', [await hash(page), await secs(page), want.secs]);
      const aims = await page.locator('.sec-aim').count(), asked = await page.evaluate(() => document.querySelectorAll('.sec-aim li').length);
      ok(aims === want.secs.length && asked === 4, '残った節: 節ごとに、答えられるようにする問題を先に見せる', [aims, asked]);
      const nums = await page.evaluate(() => [...document.querySelectorAll('.lesson-toc li')].map((e) => { const s = getComputedStyle(e, '::before').content; return s; }).length);
      ok(nums === want.secs.length && await overflow(page) <= 0, '残った節: 目次もその節だけで、横にはみ出さない', nums);
      await page.reload();
      await page.waitForSelector('#view-lesson .lesson-section');
      ok(JSON.stringify(await secs(page)) === JSON.stringify(want.secs), '残った節: 読み込み直しても、同じ節だけが出る', await secs(page));
      await page.click('.read-box [data-whole]');
      ok((await secs(page)).length === total && await hash(page) === '#lesson/database-2', '残った節: 「すべての節を出す」で、いつもの教材に戻る', await hash(page));
      await page.evaluate(() => Course.openLesson('database-2', 'left'));
      // 残りの4問を解き直す: 1問だけ間違える → もう一度 → 完了
      await page.click('#lesson-to-check');
      await page.waitForSelector('#view-quiz .choice');
      ok((await txt(page, '#view-quiz')).includes('解き直し: SQL') && (await txt(page, '#view-quiz')).includes('/ 4'), '解き直し: 残った4問だけを出す', (await txt(page, '#view-quiz')).slice(0, 80));
      await finishQuiz(page, (n) => n !== 1);
      const r1 = await txt(page, '#view-quiz .quiz-result');
      ok(r1.includes('あと 1問') && await page.evaluate(() => !Store.isUnitCleared('database-2')), '解き直し: 残りがあるうちは、完了にしない', r1.slice(0, 160));
      await page.evaluate(() => Quiz.open('left', 'database-2'));
      await finishQuiz(page, () => true);
      const r2 = await txt(page, '#view-quiz .quiz-result');
      ok(r2.includes('CLEAR!') && r2.includes('ユニット完了です') && await page.evaluate(() => Store.isUnitCleared('database-2')), '解き直し: 残りをすべて正解すると、ユニット完了になる', r2.slice(0, 160));
      await page.evaluate(() => App.goHome());
      ok(await page.locator('.unit-row[data-unit="database-2"].is-done').count() === 1 && !(await row()).includes('残り'), '学習マップ: 完了の印が付く', await row());
      // 今日の復習で最後の1問を正解しても、完了になる
      await page.evaluate(() => {
        const u = AP.lessons.flatMap((l) => l.units).find((x) => x.id === 'database-3');
        u.checks.forEach((c, i) => { Store.markWrong(c.qid, i === 0); Store.srsReview(c.qid, i !== 0); });
        const st = Store.snapshot(), keep = u.checks[0].qid;
        Object.keys(st.srs).forEach((q) => { st.srs[q].due = q === keep ? Date.now() - 1000 : Date.now() + 9 * 86400000; });
        localStorage.setItem('ap-study-v1', JSON.stringify(st));
      });
      await page.reload();
      await page.waitForSelector('.today-card');
      await page.click('.task-row[data-act="review"]');
      await page.waitForSelector('#view-quiz .choice');
      await finishQuiz(page, () => true);
      ok((await txt(page, '.result-done')).includes('の確認テストを、全問正解できました。ユニット完了です。') && await page.evaluate(() => Store.isUnitCleared('database-3')), '復習で最後の1問を正解したときも、ユニット完了を知らせる');
      await ctx.close();
    }
    {
      // 今日のメニュー: 確認テストを受けたあと・解き直す途中で、教材のユニット数と「今日やること」が増えない
      const { ctx, page } = await start({ width: 1000, height: 900 }, { minsWeekday: 90, minsHoliday: 180 });
      const lines = await page.evaluate(() => {
        const ans = (c, right) => { Store.markWrong(c.qid, !right); Store.srsReview(c.qid, right); };
        const see = () => { const p = Plan.compute(), t = p.tasks.find((x) => x.act === 'unit'); return { n: t.label, mins: t.mins, sub: t.sub, core: p.tasks.filter((x) => !x.optional).map((x) => x.act).join() }; };
        const out = [see()], u = Plan.compute().nextUnit;
        u.checks.forEach((c, i) => ans(c, i > 4));
        Store.setUnitResult(u.id, u.checks.length - 5, u.checks.length, false);
        out.push(see());
        u.checks.slice(0, 4).forEach((c) => ans(c, true));
        out.push(see());
        ans(u.checks[4], true);
        Stumble.settle([u]);
        out.push(see());
        return out;
      });
      ok(lines[1].sub.includes('(残り5問)') && lines[2].sub.includes('(残り1問)') && lines[1].mins < lines[0].mins && lines[2].mins < lines[1].mins, '今日のメニュー: 残りの問題数を出し、残り時間が減っていく', lines);
      const count = (x) => Number(/(\d+)ユニット/.exec(x.n)[1]);
      ok(count(lines[1]) === count(lines[0]) && count(lines[2]) === count(lines[0]) && lines.every((x) => x.core.split(',').length <= lines[0].core.split(',').length), '今日のメニュー: 確認テストの途中や解き直しの途中で、やることが増えない', lines);
      await ctx.close();
    }
    {
      // 成績 › 復習「読み直すとよい論点」 → 節を読む・問題を解く・要点まとめ(つまずいた順)
      const { ctx, page } = await start({ width: 390, height: 844 });
      const order = await page.evaluate(() => {
        // よく出る順に6つおきの節で、1問ずつ間違える
        const of = (x) => AP.allQuestions.filter((q) => Order.sectionOfQ(q.qid) === x);
        Order.sections().filter((x) => of(x).length > 2).sort((a, b) => b.tags.length - a.tags.length).filter((x, i) => i % 6 === 0).slice(0, 9)
          .forEach((x) => { const q = of(x)[0]; Store.recordAnswer(q.partId, false); Store.markWrong(q.qid, true); Store.srsReview(q.qid, false); });
        App.navigate('stats', 'review');
        return Stumble.list().map((r) => r.x.sec.h);
      });
      const names = () => page.evaluate(() => [...document.querySelectorAll('#weak-panel .wu-name')].map((e) => e.firstChild.textContent.trim()));
      ok(JSON.stringify(await names()) === JSON.stringify(order) && order.length >= 9, '読み直すとよい論点: 本番で落としそうな順に並ぶ', [await names(), order]);
      ok(await page.locator('#weak-panel .weak-units > .wu-row').count() === 6 && (await txt(page, '#weak-panel .wu-more summary')).includes(`ほかの論点も見る(${order.length - 6})`), '読み直すとよい論点: はじめは6つだけ見せて、残りはたたむ');
      ok(/まだ解けていない 1問/.test(await txt(page, '#weak-panel .wu-row')) && /直近8回で \d+問/.test(await txt(page, '#weak-panel .wu-row')) && /約\d+分/.test(await txt(page, '#weak-panel [data-st-read]')) && await overflow(page) <= 0, '読み直すとよい論点: つまずいた数・出た数・読む時間が分かる', await txt(page, '#weak-panel .wu-row'));
      await page.locator('#weak-panel [data-st-read]').first().click();
      await settled(page);
      const at0 = await page.evaluate((h) => { const e = [...document.querySelectorAll('#view-lesson .lesson-section')].find((x) => x.querySelector('h3').textContent === h); return e && Math.round(e.getBoundingClientRect().top); }, order[0]);
      ok(at0 !== null && at0 >= 0 && at0 < 160, '読み直すとよい論点: 「読む」で、その節が開く', at0);
      await page.evaluate(() => App.navigate('stats', 'review'));
      await page.locator('#weak-panel [data-st-quiz]').first().click();
      await page.waitForSelector('#view-quiz .choice');
      const first = await page.evaluate(() => ({ wrong: Store.isWrong(Quiz.current().qid), sec: Order.sectionOfQ(Quiz.current().qid).sec.h }));
      ok(first.wrong && first.sec === order[0], '読み直すとよい論点: 「解く」は、その論点のまだ解けていない問題から始まる', first);
      await finishQuiz(page, () => true);
      ok((await txt(page, '#view-quiz .quiz-result')).includes('この論点は、つかめてきました'), '読み直すとよい論点: 解き終えたときに、次にすることを出す');
      await page.evaluate(() => App.navigate('stats', 'review'));
      const later = await names();
      ok(later[0] !== order[0] && later.includes(order[0]), '読み直すとよい論点: 解き直すと、順番が下がる(すぐには消さない)', [order[0], later.indexOf(order[0])]);
      await page.click('#weak-points');
      await page.waitForSelector('.rk-grid.is-weak');
      const heads = await page.evaluate(() => [...document.querySelectorAll('.rk-grid.is-weak .pt-unit-title > span')].map((e) => e.firstChild.textContent.trim()));
      ok(await hash(page) === '#cards/points/weak' && JSON.stringify(heads) === JSON.stringify(later), '要点まとめ: 「つまずいた順」で、同じ論点の要点だけを見直せる', [await hash(page), heads.slice(0, 3), later.slice(0, 3)]);
      ok(await overflow(page) <= 0, '要点まとめ(つまずいた順): 横にはみ出さない');
      await page.reload();
      await page.waitForSelector('.rk-grid.is-weak');
      ok(await hash(page) === '#cards/points/weak', '要点まとめ: 読み込み直しても、つまずいた順のまま');
      await ctx.close();
    }
    {
      // 模試の結果: 間違えた論点を、本番によく出る順にまとめる
      const { ctx, page } = await start({ width: 390, height: 844 });
      const wrong = await page.evaluate(() => {
        Quiz.start(Exam.config({ count: 40, minutes: 75 }, AP.questions.filter((q, i) => i % 10 === 3).slice(0, 40)));
        const miss = [];
        for (let n = 0; n < 40; n++) {
          const c = Quiz.current(), bad = n % 3 === 1;
          if (bad) miss.push(c.qid);
          document.querySelectorAll('#view-quiz .choice')[bad ? (c.answer + 1) % c.choices.length : c.answer].click();
          (document.getElementById('cbt-next') || document.getElementById('cbt-end')).click();
        }
        document.getElementById('cbt-submit').click();
        return Stumble.from(miss.map((id) => AP.allQuestions.find((q) => q.qid === id))).map((r) => r.x.sec.h);
      });
      await page.waitForSelector('.result-weak');
      const shown = await page.evaluate(() => [...document.querySelectorAll('.result-weak .wu-name')].map((e) => e.firstChild.textContent.trim()));
      ok(JSON.stringify(shown) === JSON.stringify(wrong) && await page.locator('.result-weak .weak-units > .wu-row').count() === 5 && await page.locator('.result-weak [data-st-quiz]').count() === 0, '模試の結果: 間違えた論点を、よく出る順に5つ見せる', [shown.length, wrong.length]);
      const y = await page.evaluate(() => ({ weak: document.querySelector('.result-weak').getBoundingClientRect().top, review: document.getElementById('review-list').getBoundingClientRect().top }));
      ok(y.weak < y.review && await overflow(page) <= 0, '模試の結果: 問題ごとの見直しより先に出す', y);
      await page.locator('.result-weak [data-st-read]').first().click();
      ok((await hash(page)).startsWith('#lesson/'), '模試の結果: 「読む」で、その節の教材が開く', await hash(page));
      await ctx.close();
    }
  });

  // ---- 3. 開きっぱなしの画面: 日付をまたぐ / 同じ端末で2つ開く / 2つ開いてリセットする / 新しい版を取り込む ----
  await section('3', async () => {
    const seed = (iso) => { const st = seeded(new Date(iso).getTime()); st.prefs.courseOrder = 'site'; st.prefs.examDate = '2027-02-13'; return st; };
    // 片方のタブの書き込みは、もう片方に数ミリ秒おくれて届く(ブラウザの動き)。人が切り替えるより速く進めないように、届くまで待つ
    const same = async (a, b) => {
      for (let i = 0; i < 100; i++) {
        const [x, y] = await Promise.all([a, b].map((pg) => pg.evaluate(() => localStorage.getItem('ap-study-v1'))));
        if (x === y) return;
        await a.waitForTimeout(20);
      }
    };
    // 今日の復習を、すべて正解で終えたことにする
    const review = (pg) => pg.evaluate(() => { Store.srsDue(AP.allQuestions.map((q) => q.qid)).forEach((q) => { Store.markWrong(q, false); Store.srsReview(q, true); }); Store.logAct('review', 6); });
    {
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seed('2026-12-28T23:40:00'), errors, 'overnight');
      await page.clock.install({ time: new Date('2026-12-28T23:40:00') });
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      const left = () => page.evaluate(() => document.querySelector('.today-card').innerText.replace(/\s+/g, ' ').match(/科目Aまで ?(\d+) ?日/)[1]);
      const done = () => page.locator('.task-row.is-done').count();
      await review(page);
      await page.evaluate(() => App.goHome());
      ok(await left() === '47' && await done() === 1, '日付をまたぐ: 夜の画面(前日の分)', [await left(), await done()]);
      await page.clock.setSystemTime(new Date('2026-12-29T07:30:00'));
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      ok(await left() === '46' && await done() === 0, '日付をまたぐ: 朝に画面へ戻ると、何も押さなくても今日の分に変わる', [await left(), await done()]);
      // 開いたまま眺めているとき(画面の切り替えがない)も、1分以内に変わる
      await page.clock.setSystemTime(new Date('2026-12-30T00:00:10'));
      await page.clock.runFor(61000);
      ok(await left() === '45', '日付をまたぐ: 開いたままでも、日付が変われば描き直す', await left());
      await ctx.close();
    }
    {
      // 同じ端末で2つ開く: 交互に解いても、どちらの記録も残る
      const { ctx, page: a } = await newPage(browser, { width: 1000, height: 900 }, seed('2026-12-28T09:00:00'), errors, 'tabs');
      await a.goto(BASE);
      await a.waitForSelector('.today-card');
      const b = await ctx.newPage();
      b.on('pageerror', (e) => errors.push(`tabs-b: ${e}`));
      await b.goto(BASE);
      await b.waitForSelector('.today-card');
      const one = (pg, id) => pg.evaluate((q) => { Store.recordAnswer('security', false); Store.markWrong(q, true); Store.srsReview(q, false); }, id);
      const has = (pg) => pg.evaluate(() => ({ n: Object.values(Store.answerStats()).reduce((m, x) => m + x.total, 0), wrong: Store.wrongIds().filter((x) => x.startsWith('security-t')).length }));
      const n0 = (await has(a)).n;
      for (let i = 0; i < 5; i++) await one(a, `security-t${i}`);
      await same(a, b);
      for (let i = 5; i < 8; i++) await one(b, `security-t${i}`);
      await same(a, b);
      await one(a, 'security-t8');
      await same(a, b);
      const [ra, rb] = [await has(a), await has(b)];
      ok(ra.n - n0 === 9 && ra.wrong === 9 && rb.n - n0 === 9 && rb.wrong === 9, '2つ開く: 交互に解いた9問が、どちらにもすべて残る', [n0, ra, rb]);
      // 片方で進めると、もう片方のホームも描き直す
      const goal = () => a.evaluate(() => document.querySelector('.task-row.is-done') !== null);
      const before = await goal();
      await review(b);
      await a.waitForFunction(() => document.querySelector('.task-row.is-done') !== null, null, { timeout: 5000 }).catch(() => {});
      ok(!before && await goal(), '2つ開く: 片方で復習を終えると、もう片方のホームにも済みの印が付く', [before, await goal()]);
      // 片方で「すべてリセット」したあと、もう片方で解いても、消した記録は戻らない
      await a.evaluate(() => Store.resetAll());
      await same(a, b);
      await one(b, 'security-t9');
      const after = await b.evaluate(() => ({ units: Object.keys(Store.snapshot().units).length, wrong: Store.wrongIds() }));
      ok(after.units === 0 && after.wrong.join() === 'security-t9', '2つ開く: 片方でリセットすると、もう片方で続けても前の記録は戻らない', after);
      await ctx.close();
    }
    {
      // 2つ開いて同期しているとき: 片方で「すべてリセット」すると、クラウドからも消えて、もう片方からも戻らない
      const cloud = fakeCloud(), ctx = await browser.newContext({ viewport: { width: 1000, height: 900 }, serviceWorkers: 'block' });
      await cloud.attach(ctx);
      const tab = async () => {
        const page = await ctx.newPage();
        page.on('pageerror', (e) => errors.push(`tabs-sync: ${e}`));
        await page.addInitScript((x) => { if (!localStorage.getItem('ap-study-v1')) localStorage.setItem('ap-study-v1', JSON.stringify(x)); }, seed('2026-12-28T09:00:00'));
        await page.goto(BASE);
        await page.waitForSelector('.today-card');
        await page.click('#sync-btn');
        await page.click('#sync-in');
        await page.waitForSelector('#sync-btn.is-on');
        return page;
      };
      const a = await tab(), b = await tab();
      const units = () => Object.keys(((cloud.docs.get('users/u1') || { data: {} }).data.state || {}).units || {}).length;
      for (let i = 0; i < 40 && units() !== 10; i++) await a.waitForTimeout(100);
      ok(units() === 10, '2つ開いて同期: 記録がクラウドに入る', units());
      await b.evaluate(() => Store.setPastExam('r05a', 44));
      await same(a, b);
      await a.evaluate(() => Sync.resetEverywhere());
      await same(a, b);
      await b.evaluate(() => Store.setPastExam('r06a', 50));
      await a.waitForTimeout(3500);
      const got = [units(), await a.evaluate(() => Object.keys(Store.snapshot().units).length), await b.evaluate(() => Object.keys(Store.snapshot().units).length)];
      ok(got.join() === '0,0,0' && !cloud.problems.length, '2つ開いて同期: リセットのあと、しばらくたっても前の記録は戻らない', [got, cloud.problems]);
      await ctx.close();
    }
    {
      // 新しい版: 一覧の画面にいるときだけ、自動で読み込み直す
      const html = fs.readFileSync(path.join(REPO, 'ap-study/index.html'), 'utf8');
      const { ctx, page } = await newPage(browser, { width: 390, height: 844 }, seed('2026-12-28T09:00:00'), errors, 'fresh');
      let served = html, loads = 0, age = 3600e3;
      await ctx.route((u) => u.pathname === '/ap-study/', (r) => {
        if (r.request().isNavigationRequest()) loads += 1;
        r.fulfill({ contentType: 'text/html; charset=utf-8', headers: { date: new Date().toUTCString(), 'last-modified': new Date(Date.now() - age).toUTCString() }, body: served });
      });
      await page.goto(BASE);
      await page.waitForSelector('.today-card');
      const release = (n) => { served = html.replace(/js\/app\.js\?v=\d+/, `js/app.js?v=${n}`); };
      // 画面から min 分離れて、戻ってきたことにする
      const back = async (min) => {
        await page.evaluate((m) => {
          if (!window.__skew) { const real = Date.now.bind(Date); window.__skew = 0; Date.now = () => real() + window.__skew; }
          window.__skew += m * 60000;
          window.dispatchEvent(new Event('focus'));
        }, min).catch(() => {});
        await page.waitForTimeout(500);
        await page.waitForSelector('#main-nav');
      };
      await back(11);
      const same = loads;
      release(9001);
      await page.evaluate(() => Course.openLesson('basics-3'));
      await back(11);
      ok(same === 1 && loads === 1 && await page.evaluate(() => location.hash) === '#lesson/basics-3', '新しい版: 変わっていないとき・教材を読んでいるときは、読み込み直さない', [same, loads]);
      await page.evaluate(() => App.goHome());
      await page.waitForSelector('.fresh-note', { timeout: 5000 }).catch(() => {});
      ok(loads === 2 && (await page.locator('.fresh-note').allInnerTexts()).join() === 'マナビットを新しい版に更新しました', '新しい版: ホームに戻ると、自動で取り込んで知らせる', loads);
      // 反映された直後は待つ。同じ版が届き続けても、くり返し読み込まない
      release(9002);
      age = 20e3;
      await back(11);
      const fresh = loads;
      age = 300e3;
      await back(3);
      ok(fresh === 2 && loads === 3, '新しい版: 反映された直後(ファイルが混ざるおそれのある間)は待ってから取り込む', [fresh, loads]);
      await ctx.close();
    }
  });

  await section('G', async () => {
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.route('**/js/firebase-config.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: NO_SYNC }));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`sw: ${e}`));
    await page.goto(BASE);
    await page.waitForSelector('.today-card');
    await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
    await page.reload();
    await page.waitForSelector('.today-card');
    const fromSw = [];
    page.on('response', (r) => { if (/\/js\/app\.js\?v=/.test(r.url())) fromSw.push(r.fromServiceWorker()); });
    await page.reload();
    await page.waitForSelector('.today-card');
    ok(fromSw.length > 0 && fromSw.every(Boolean), '2回目からは、バージョン付きのファイルをService Workerのキャッシュから読む', fromSw);
    srv.close();
    if (srv.closeAllConnections) srv.closeAllConnections();
    await page.reload().catch(() => {});
    ok(await page.waitForSelector('.today-card', { timeout: 10000 }).then(() => true).catch(() => false), 'サーバに接続できなくても(オフライン)、前回の内容で開ける');
    await ctx.close();
  }

  });

  ok(errors.length === 0, 'ページのエラーなし', errors);
  await browser.close();
  srv.close(); // 念のため(G でも止めている)
  console.log(`\n${failures ? `✗ ${failures}件の失敗` : '✓ すべて合格'}(スクリーンショット: ${OUT})`);
  process.exitCode = failures ? 1 : 0;
})();
