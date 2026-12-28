// 端末間同期: Googleログイン + Firestore に学習データを保存し、PC/スマホで共有する
// 設定(js/firebase-config.js)が空のときは自動同期は使えないが、記録をファイルで送って移すことはできる。
// 通信の失敗やほかの端末との書き込みの競合は、自動でやり直す(失敗のたびに間隔を延ばす)。
const Sync = (() => {
  const SDK = 'https://www.gstatic.com/firebasejs/10.12.5';
  const GUIDE = 'https://github.com/nanu1129/my-first-web-app/blob/main/ap-study/SYNC-SETUP.md';
  const DEBOUNCE = 1500;
  const PATCH_MAX = 300;           // 変わった項目がこれより多いときは、記録全体を送る
  const RETRY_MIN = 5000;          // 失敗したあと、最初にやり直すまでの時間
  const RETRY_MAX = 5 * 60000;     // やり直す間隔の上限
  const QUOTA_WAIT = 30 * 60000;   // 無料枠の上限に達したときに待つ時間

  let state = 'off';   // off(未設定) | ready(ログイン前) | signing | on(同期中) | error(準備できない)
  let user = null;
  let db = null, auth = null;
  let started = false; // Firebase の準備ができた
  let starting = null; // 準備中(同時に2回準備しないように)
  let unsub = null;    // 受信(onSnapshot)の解除。null なら受信していない
  let timer = null;
  let lastPushed = '';  // 最後にクラウドと一致させた記録の中身(content)
  let dirty = false;   // まだクラウドに送れていない変更がある
  let message = '';
  let notice = '';     // 利用者に必ず伝えたいこと(ほかの端末でのリセットなど)。パネルを閉じるまで表示する
  let fileMsg = '';
  let problem = '';    // いま起きている問題の詳しい情報(エラーコード)。空なら問題なし
  let problemNote = ''; // 原因の手がかり(どの項目が書けなかったか など)
  let lastOk = 0;      // 最後にクラウドとやり取りできた時刻
  let inflight = null; // 送信中の処理(同時に2つ送って、自分どうしでぶつからないように)
  let again = false;   // 送信中に新しい変更があった → 送信が終わったら、もう一度送る
  let retryTimer = null, retryDelay = 0;
  let watchTimer = null, watchDelay = 0;
  let newerApp = false; // ほかの端末が、この画面より新しい版で書き込んでいる
  const restores = [];  // クラウドから消えた記録を戻した時刻(食い違いが続くときに、戻し合いを止めるため)
  const RESTORE_LIMIT = 4, RESTORE_WINDOW = 10 * 60000;

  const cfg = () => window.AP_FIREBASE_CONFIG || {};
  const configured = () => !!(cfg().apiKey && cfg().projectId && cfg().appId);
  const clock = (t) => new Date(t).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
  const now = () => clock(Date.now());
  const after = (ms) => (ms < 60000 ? `約${Math.max(1, Math.round(ms / 1000))}秒後` : `約${Math.round(ms / 60000)}分後`);

  // 中身の比較用: キーの順番と端末IDの違いは無視する
  function stable(v) {
    if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
    if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
    return JSON.stringify(v);
  }
  const content = (st) => (st ? stable(Object.assign({}, st, { deviceId: '' })) : '');
  // 画面に出る中身。学習時間が増えただけなら、画面は描き直さない(解いている途中のカードや一覧が、急に先頭に戻らないように)
  const shown = () => content(Object.assign(Store.snapshot(), { study: null }));

  const codeOf = (e) => String((e && e.code) || '').replace(/^firestore\//, '');
  // Firestore に書けない値(undefined・関数・空のキー・__x__ のキー)を取り除く。
  // 記録の一部に紛れ込んでも、同期全体が止まらないようにするための最後の守り
  function storable(v) {
    if (Array.isArray(v)) return v.map((x) => (x === undefined || typeof x === 'function' ? null : storable(x)));
    if (v && typeof v === 'object') {
      const o = {};
      Object.keys(v).forEach((k) => {
        const x = v[k];
        if (k === '' || /^__.*__$/.test(k) || x === undefined || typeof x === 'function') return;
        o[k] = storable(x);
      });
      return o;
    }
    return typeof v === 'number' && !Number.isFinite(v) ? null : v; // NaN・Infinity は、端末の記録(JSON)と同じく null にそろえる
  }
  // つまずきやすい失敗の理由を、直し方が分かる言葉にする
  function errText(e) {
    const code = codeOf(e);
    const msg = String((e && e.message) || '');
    // failed-precondition は「データベースがない」場合と、書き込みの競合(トランザクション)の両方で返る
    if (code === 'failed-precondition') {
      return /does not exist|does not contain an active|not available/i.test(msg)
        ? 'データベース(Firestore)がまだ作られていません'
        : 'ほかの端末と同時に保存しようとして、ぶつかりました';
    }
    const map = {
      'auth/unauthorized-domain': 'このサイトのドメインがFirebaseで許可されていません(Authenticationの承認済みドメインに nanu1129.github.io を追加)',
      'auth/operation-not-allowed': 'FirebaseでGoogleログインが有効になっていません(Authenticationのログイン方法でGoogleを有効に)',
      'auth/popup-blocked': 'ログイン画面(ポップアップ)がブロックされました。ブラウザでこのサイトのポップアップを許可して、もう一度押してください',
      'auth/popup-closed-by-user': 'ログインが途中で閉じられました',
      'auth/cancelled-popup-request': 'ログインが途中で閉じられました',
      'auth/network-request-failed': '通信できませんでした。インターネット接続を確認してください',
      'auth/web-storage-unsupported': 'このブラウザの設定(プライベートモードなど)ではログインできません',
      'auth/invalid-api-key': 'Firebaseの設定値(apiKey)が正しくありません',
      'permission-denied': 'データベースに拒否されました(ログインし直すと直ることがあります。続くときはFirestoreのルールを手順書のとおりに設定)',
      'unauthenticated': 'ログインを確認できませんでした(続くときは、ログアウトしてもう一度ログイン)',
      'aborted': 'ほかの端末と同時に保存しようとして、ぶつかりました',
      'resource-exhausted': 'Firebaseの無料枠の、1日の上限に達しました(日本時間の17時ごろに回復します)',
      'unavailable': '通信できませんでした',
      'deadline-exceeded': '通信に時間がかかりすぎました',
      'internal': 'Firebase側で一時的なエラーが起きました',
      'not-found': 'データベース(Firestore)がまだ作られていません',
      'invalid-argument': 'クラウドに保存できない形の記録がありました(マナビットの不具合です)',
    };
    return map[code] || `うまくいきませんでした${code ? `(${code})` : ''}`;
  }

  // LINEなどアプリの中のブラウザでは、Googleがログインを受け付けない
  function inAppBrowser() {
    const ua = navigator.userAgent || '';
    if (/ Line\//i.test(ua)) return 'line';
    if (/FBAN|FBAV|Instagram|MicroMessenger|Twitter/i.test(ua)) return 'other';
    return '';
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => { s.remove(); reject(new Error(`読み込み失敗: ${src}`)); };
      document.head.appendChild(s);
    });
  }

  // まだ読み込めていないものだけを読み込む(途中で失敗しても、やり直せるように)
  async function loadSdk() {
    if (!window.firebase || !window.firebase.initializeApp) await loadScript(`${SDK}/firebase-app-compat.js`);
    await Promise.all([
      window.firebase.auth ? null : loadScript(`${SDK}/firebase-auth-compat.js`),
      window.firebase.firestore ? null : loadScript(`${SDK}/firebase-firestore-compat.js`),
    ]);
  }

  // この端末だけに置くメモ: 同期したアカウント(uid)、反映済みのリセット時刻(resetSeen)、
  // この端末で行ってまだクラウドに送れていないリセット(pendingReset)
  const META_KEY = 'ap-sync-meta';
  function loadMeta() {
    try { return JSON.parse(localStorage.getItem(META_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function saveMeta(m) {
    try {
      if (m) localStorage.setItem(META_KEY, JSON.stringify(m)); else localStorage.removeItem(META_KEY);
    } catch (e) { /* 保存できない環境では、毎回「初めての端末」として扱われる(記録はまとめるだけで消えない) */ }
  }

  const docRef = () => db.collection('users').doc(user.uid);
  // 変わったところだけを書き込む。1問答えるたびに記録全体(数百KB)を送り直さないように。
  // 問題や用語の番号には「.」や記号が入ることがあるので、道すじは文字列でなく FieldPath で渡す
  function patch(tx, diff, rest) {
    const fs = firebase.firestore, args = [];
    const put = (path, v) => args.push(new fs.FieldPath(...path), v === undefined ? fs.FieldValue.delete() : v);
    diff.forEach(([path, v]) => put(['state', ...path], v));
    Object.keys(rest).forEach((k) => put([k], rest[k]));
    tx.update(docRef(), ...args);
  }
  // App は const で定義されているため window.App では参照できない
  const refresh = () => { if (typeof App !== 'undefined' && App.refresh) App.refresh(); };

  // ---------- うまくいったとき・失敗したとき ----------
  function succeeded() {
    lastOk = Date.now();
    problemNote = '';
    // 新しい版の問題と、受信が止まったままの問題は、送れただけでは解決しない
    if (problem !== 'version' && !(problem === 'listen' && !unsub)) problem = '';
    retryDelay = 0;
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  // 送れなかった: 自動でやり直す(失敗が続くほど間隔を延ばす。上限に達した日は長めに待つ)
  function pushFailed(e) {
    dirty = true;
    problem = codeOf(e) || 'unknown';
    // 「found in field state.xxx」のような手がかりがあれば添える(不具合の報告に役立つ)
    const m = /found in field ([^\s)]+)/.exec(String((e && e.message) || ''));
    problemNote = m ? m[1].replace(/^state\./, '') : (problem === 'unknown' ? String((e && e.message) || '').slice(0, 80) : '');
    message = `保存できませんでした: ${errText(e)}`;
    retryDelay = problem === 'resource-exhausted' ? QUOTA_WAIT : Math.min(RETRY_MAX, retryDelay ? retryDelay * 2 : RETRY_MIN);
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { retryTimer = null; push(true); }, retryDelay);
  }
  // ほかの端末が新しい版で書き込んでいる: この画面からは書き込まない(新しい項目を消してしまわないように)
  function markNewer() {
    if (newerApp) return;
    newerApp = true;
    problem = 'version';
    message = 'ほかの端末で、新しいバージョンのマナビットが使われています。この画面を再読み込みしてください(この端末の記録は消えません)';
    render();
    Fresh.update(); // 一覧の画面にいれば、自動で読み込み直す
  }

  // クラウドの最新の記録とこの端末の記録をまとめてから書き込む(トランザクション)。
  // 2台で同時に勉強しても、どちらかの記録が上書きで消えることはない。
  // 「すべてリセット」だけは別扱い: リセットした端末はクラウドを置き換え、同期していたほかの端末は記録を消して合わせる
  // (まとめてしまうと、消したはずの記録がほかの端末から戻ってきてしまうため)
  function push(force) {
    if (state !== 'on' || !user || newerApp) return Promise.resolve();
    if (inflight) { again = true; return inflight; } // 送信が終わってから、もう一度送る
    clearTimeout(timer);
    const meta = loadMeta();
    if (!force && !dirty && !meta.pendingReset && content(Store.snapshot()) === lastPushed) return Promise.resolve();
    inflight = pushNow(meta).finally(() => {
      inflight = null;
      render();
      if (again) { again = false; schedulePush(); }
    });
    return inflight;
  }

  async function pushNow(meta) {
    const mine = meta.uid === user.uid; // この端末は、このアカウントと同期したことがある
    const before = shown();
    try {
      let next = null, used = null, wiped = false, newMeta = null, newer = false;
      await db.runTransaction(async (tx) => {
        const doc = await tx.get(docRef());
        const d = doc.exists ? (doc.data() || {}) : {};
        const remoteReset = d.resetAt || 0;
        wiped = false;
        used = null;
        newer = (d.dataVersion || 0) > Store.DATA_VERSION;
        if (newer) return; // 新しい版が書いた記録は、この画面ではまとめない
        const info = (resetAt) => ({ writer: Store.deviceId(), updatedAt: Date.now(), dataVersion: Store.DATA_VERSION, resetAt });
        if (mine && meta.pendingReset && meta.pendingReset > remoteReset) {
          // この端末でリセットした: クラウドをこの端末の(空になった)記録で置き換える
          used = Store.snapshot();
          next = storable(used);
          tx.set(docRef(), Object.assign({ state: next }, info(meta.pendingReset)));
          newMeta = { uid: user.uid, resetSeen: meta.pendingReset };
        } else if (mine && d.state && remoteReset > (meta.resetSeen || 0)) {
          // ほかの端末でリセットされた: この端末の記録は送らず、クラウドの記録に合わせる
          next = d.state;
          wiped = true;
          newMeta = { uid: user.uid, resetSeen: remoteReset };
        } else {
          used = Store.snapshot();
          next = storable(Store.mergeStates(d.state || null, used));
          next.deviceId = Store.deviceId();
          // クラウドの中身と変わらなければ書き込まない(無駄な書き込みで、無料枠を使わないように)
          const diff = d.state ? Store.diffStates(d.state, next) : null;
          if (!diff || diff.length > PATCH_MAX) tx.set(docRef(), Object.assign({ state: next }, info(remoteReset)));
          else if (diff.length) patch(tx, diff, info(remoteReset));
          newMeta = { uid: user.uid, resetSeen: remoteReset };
        }
      });
      if (newer) { markNewer(); return; }
      // 送っているあいだに、同じ端末の別のタブで「すべてリセット」が行われた: 消した記録を戻さないように、いまの記録でやり直す
      const seen = loadMeta();
      if ((seen.pendingReset || 0) !== (meta.pendingReset || 0) || (seen.resetSeen || 0) !== (meta.resetSeen || 0)) { again = true; return; }
      // 送っているあいだにこの端末で増えた記録は、消さずに残して、もう一度送る(中身が同じなら送らない)
      const cur = Store.snapshot();
      Store.applyState(next);
      lastPushed = content(Store.snapshot());
      if (used && content(cur) !== content(used)) {
        Store.applyState(Store.mergeStates(Store.snapshot(), cur));
        if (content(Store.snapshot()) !== lastPushed) again = true;
      }
      saveMeta(newMeta);
      dirty = false;
      succeeded();
      message = `同期済み ${now()}`;
      if (wiped) announceReset();
      if (shown() !== before) refresh();
    } catch (e) {
      pushFailed(e);
    }
  }

  // ほかの端末でのリセットを反映したことを知らせる(急に記録が消えたように見えるので、パネルを開いて理由を示す)
  function announceReset() {
    notice = `ほかの端末で「すべてリセット」が行われたため、この端末の記録も消しました(${now()})`;
    const panel = document.getElementById('sync-panel');
    if (panel) panel.hidden = false;
  }

  // すべてリセット(同期中): この端末を空にして、クラウドとほかの端末にも伝える。
  // 送信中のものがあれば終わるのを待つ(送信前の記録で、リセットした記録が上書きされないように)
  async function resetEverywhere() {
    if (state !== 'on' || !user) { Store.resetAll(); return; }
    if (inflight) await inflight.catch(() => {});
    const meta = loadMeta();
    saveMeta({ uid: user.uid, resetSeen: meta.uid === user.uid ? (meta.resetSeen || 0) : 0, pendingReset: Date.now() });
    Store.resetAll();
    await push(true);
  }

  function schedulePush() {
    if (state !== 'on') return;
    clearTimeout(timer);
    timer = setTimeout(() => push(false), DEBOUNCE);
  }

  // クラウドから消えた記録を戻してよいか。短い間に何度も消える(端末どうしで戻し合いになる)ときは、止めて知らせる
  function allowRestore() {
    const t = Date.now();
    while (restores.length && t - restores[0] > RESTORE_WINDOW) restores.shift();
    if (restores.length >= RESTORE_LIMIT) {
      if (problem !== 'conflict' && problem !== 'version') {
        problem = 'conflict';
        message = 'ほかの端末との食い違いが続いています。ほかの端末で開いたままの画面があれば、再読み込みしてください(この端末の記録は残っています)';
        render();
      }
      return false;
    }
    restores.push(t);
    return true;
  }

  // ほかの端末の書き込みを受け取ったら、この端末の記録とまとめる。
  // 受信が止まったら、自動でつなぎ直す(失敗が続くほど間隔を延ばす)
  function watch() {
    clearTimeout(watchTimer);
    watchTimer = null;
    if (unsub) { unsub(); unsub = null; }
    if (state !== 'on' || !user) return;
    let stop = null;
    stop = docRef().onSnapshot((snap) => {
      watchDelay = 0;
      if (problem === 'listen') { problem = ''; message = `同期済み ${now()}`; render(); }
      const d = snap.data();
      if (d && (d.dataVersion || 0) > Store.DATA_VERSION) { markNewer(); return; }
      if (!d || !d.state || d.writer === Store.deviceId()) { if (dirty) schedulePush(); return; }
      lastOk = Date.now();
      const meta = loadMeta();
      const remoteReset = d.resetAt || 0;
      if (meta.uid === user.uid && remoteReset > (meta.resetSeen || 0) && !(meta.pendingReset > remoteReset)) {
        Store.applyState(d.state);
        saveMeta({ uid: user.uid, resetSeen: remoteReset });
        lastPushed = content(Store.snapshot());
        dirty = false;
        clearTimeout(timer);
        message = `同期済み ${now()}`;
        announceReset();
        render();
        refresh();
        return;
      }
      const before = shown();
      Store.applyState(Store.mergeStates(d.state, Store.snapshot()));
      const after = content(Store.snapshot());
      if (problem === 'conflict' && after === content(d.state)) { problem = ''; message = `同期済み ${now()}`; render(); } // 食い違いが解消した
      if (shown() !== before) {
        message = `ほかの端末の学習を取り込みました ${now()}`;
        render();
        refresh();
      }
      if (after !== content(d.state)) {
        // この端末で増えた記録がある → いつもどおり送る
        if (after !== lastPushed) schedulePush();
        // 送ったはずの記録がクラウドから消えている(古い画面が消した場合など)→ 戻す。ただし食い違いが続くときは止めて知らせる
        else if (allowRestore()) { dirty = true; schedulePush(); }
      }
    }, (e) => {
      if (unsub === stop) unsub = null;
      problem = 'listen';
      message = `同期の受信が止まりました: ${errText(e)}。自動でつなぎ直します`;
      watchDelay = Math.min(RETRY_MAX, watchDelay ? watchDelay * 2 : RETRY_MIN);
      watchTimer = setTimeout(watch, watchDelay);
      render();
    });
    unsub = stop;
  }

  // 通信が戻ったとき・画面に戻ったとき: 準備やログインに失敗していればやり直し、送れなかった分を送り、受信が止まっていればつなぎ直す
  function resume() {
    if (!configured()) return;
    if (!started) { start(); return; }
    if (state !== 'on') return;
    if (!unsub) watch();
    if (dirty) push(true);
  }

  function start() {
    if (started) return Promise.resolve();
    if (!starting) starting = startNow().finally(() => { starting = null; });
    return starting;
  }

  async function startNow() {
    try {
      await loadSdk();
      const app = firebase.apps && firebase.apps.length ? firebase.app() : firebase.initializeApp(cfg());
      auth = firebase.auth(app);
      db = firebase.firestore(app);
      // ログイン状態を端末に保存する。保存できない環境では、ページを開いているあいだだけログインを保つ
      try { await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL); } catch (e) { /* noop */ }
      started = true;
      if (state === 'error') { problem = ''; message = ''; }
      state = 'ready';
      auth.onAuthStateChanged(async (u) => {
        user = u;
        if (u) {
          state = 'on';
          message = '同期しています…';
          render();
          await push(true);
          watch();
        } else {
          state = 'ready';
          if (unsub) { unsub(); unsub = null; }
          clearTimeout(watchTimer);
          clearTimeout(retryTimer);
          render();
        }
      });
      // 以前のリダイレクト方式でのログイン結果を回収
      if (auth.getRedirectResult) auth.getRedirectResult().catch((e) => { message = errText(e); render(); });
    } catch (e) {
      state = 'error';
      problem = 'sdk';
      message = 'Firebaseを読み込めませんでした。通信が戻ると自動でやり直します';
    }
    render();
  }

  function init() {
    if (!configured()) { state = 'off'; render(); return; }
    // ローカルの変更を検知して自動保存。通信が戻ったとき・画面に戻ったときは、止まっていたものを再開する
    Store.onChange(schedulePush);
    window.addEventListener('online', resume);
    window.addEventListener('pageshow', (e) => { if (e.persisted) resume(); });
    // 画面を離れるときは、待たずに送る(スマホで答えてすぐに閉じ、PCを開いても、最後の答えまで届いているように)
    document.addEventListener('visibilitychange', () => { if (document.hidden) { Study.flush(); push(false); } else resume(); });
    start();
  }

  // ポップアップでログインする(GitHub Pages ではリダイレクト方式は最近のブラウザで使えないため)
  async function signIn() {
    if (state !== 'ready') return;
    if (!auth) return;
    state = 'signing';
    message = '';
    render();
    try {
      await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());
    } catch (e) {
      state = 'ready';
      message = errText(e);
      render();
    }
  }

  async function signOut() {
    if (!auth) return;
    await push(true).catch(() => {});
    await auth.signOut();
    saveMeta(null);
    problem = '';
    message = 'ログアウトしました。この端末の記録はそのまま残っています';
    render();
  }

  // ---------- 記録をファイルで送る・受け取る(自動同期を設定する前でも使える) ----------
  async function sendFile() {
    const r = await Backup.share();
    fileMsg = r.how === 'shared' ? '送りました。受け取った端末で「受け取った記録を読み込む」を押してください'
      : r.how === 'cancelled' ? '' : `「${r.name}」を保存しました。もう一方の端末に移して読み込んでください`;
    render();
  }
  function receiveFile(file) {
    Backup.read(file).then(() => {
      fileMsg = '読み込みました。2台の記録を1つにまとめています(二重には数えません)';
      render();
      refresh();
    }).catch((e) => { fileMsg = `読み込めませんでした: ${e.message}`; render(); });
  }

  // ---------- 画面表示 ----------
  const ICON = {
    off: '<svg viewBox="0 0 24 24"><path d="M4 4l16 16"/><path d="M17.5 17.5H7a4 4 0 0 1-.7-7.94"/><path d="M8.6 5.3A5.5 5.5 0 0 1 17.5 9.5a3.5 3.5 0 0 1 2.9 5.4"/></svg>',
    on: '<svg viewBox="0 0 24 24"><path d="M17.5 18H7A4 4 0 0 1 7 10a5.5 5.5 0 0 1 10.5 1.5 3.5 3.5 0 0 1 0 6.5z"/><path d="M9.5 14.5l1.8 1.8 3.4-3.6"/></svg>',
    ready: '<svg viewBox="0 0 24 24"><path d="M17.5 18H7A4 4 0 0 1 7 10a5.5 5.5 0 0 1 10.5 1.5 3.5 3.5 0 0 1 0 6.5z"/></svg>',
  };

  function render() {
    const btn = document.getElementById('sync-btn');
    if (!btn) return;
    const key = state === 'on' ? 'on' : (state === 'off' ? 'off' : 'ready');
    const warn = !!problem && (state === 'on' || state === 'error');
    btn.innerHTML = ICON[key];
    btn.classList.toggle('is-on', state === 'on' && !warn);
    btn.classList.toggle('is-warn', warn);
    const label = warn ? '端末間の同期(うまくいっていません)' : (state === 'on' ? `同期中: ${user ? user.email : ''}` : '端末間の同期');
    btn.setAttribute('title', label);
    btn.setAttribute('aria-label', label);
    const panel = document.getElementById('sync-panel');
    if (panel && !panel.hidden) renderPanel(panel);
  }

  const esc = (s) => { const d = document.createElement('div'); d.textContent = s || ''; return d.innerHTML; };

  function fileBlock(lead) {
    return `
      <p class="sync-sub">${lead}</p>
      <div class="sync-actions">
        <button class="btn-mini" id="sync-send">この端末の記録を送る</button>
        <button class="btn-mini ghost" id="sync-recv">受け取った記録を読み込む</button>
        <input type="file" id="sync-file" accept="application/json,.json,text/plain,.txt" hidden>
      </div>
      ${fileMsg ? `<p class="sync-note sync-msg" role="status">${esc(fileMsg)}</p>` : ''}`;
  }
  function bindFileBlock(panel) {
    const send = panel.querySelector('#sync-send');
    if (!send) return;
    send.addEventListener('click', sendFile);
    const input = panel.querySelector('#sync-file');
    panel.querySelector('#sync-recv').addEventListener('click', () => input.click());
    input.addEventListener('change', () => { if (input.files && input.files[0]) receiveFile(input.files[0]); });
  }

  function renderPanel(panel) {
    if (state === 'off') {
      panel.innerHTML = `
        <p class="sync-title">端末間の同期</p>
        <p class="sync-note">いまは、この端末の中だけに記録しています。PCとスマホで<b>自動で共有</b>するには、最初に一度だけFirebaseの設定(約10分)が必要です。
          <a href="${GUIDE}" target="_blank" rel="noopener">設定のしかた</a></p>
        ${fileBlock('設定する前でも、記録をファイルで送って、もう一方の端末で読み込めば1つにまとまります。')}`;
      bindFileBlock(panel);
      return;
    }
    if (state === 'on') {
      const warn = !!problem;
      panel.innerHTML = `
        <p class="sync-title">${warn ? '同期がうまくいっていません' : '同期中'}</p>
        <p class="sync-note">${esc(user ? user.email : '')}</p>
        <p class="sync-note ${warn ? 'sync-warn' : ''}" role="status">${esc(message)}</p>
        ${warn && lastOk ? `<p class="sync-note">最後に同期できた時刻: ${clock(lastOk)}。この端末の記録は、この端末に残っています。</p>` : ''}
        ${warn ? `<p class="sync-note sync-code">詳しい情報: ${esc(problem)}${problemNote ? `(${esc(problemNote)})` : ''}${retryTimer && retryDelay ? ` ・ ${after(retryDelay)}に自動でやり直します` : ''}</p>` : ''}
        ${notice ? `<p class="sync-note sync-warn" role="status">${esc(notice)}</p>` : ''}
        <p class="sync-note">ほかの端末でも同じGoogleアカウントでログインすると、記録が自動で共有されます。</p>
        <div class="sync-actions">
          ${newerApp ? '<button class="btn-mini" id="sync-reload">再読み込みする</button>' : '<button class="btn-mini" id="sync-now">今すぐ同期</button>'}
          <button class="btn-mini ghost" id="sync-out">ログアウト</button>
        </div>`;
      const nowBtn = panel.querySelector('#sync-now');
      if (nowBtn) nowBtn.addEventListener('click', () => {
        if (problem === 'conflict') { problem = ''; restores.length = 0; }
        if (!unsub) watch();
        dirty = true;
        push(true);
      });
      const reload = panel.querySelector('#sync-reload');
      if (reload) reload.addEventListener('click', () => location.reload());
      panel.querySelector('#sync-out').addEventListener('click', signOut);
      return;
    }
    if (state === 'error') {
      panel.innerHTML = `
        <p class="sync-title">同期の準備ができませんでした</p>
        <p class="sync-note sync-warn" role="status">${esc(message)}</p>
        <p class="sync-note">広告ブロックなどの機能で、Firebase(gstatic.com・googleapis.com)への通信が止められていることもあります。</p>
        <div class="sync-actions"><button class="btn-mini" id="sync-retry">もう一度試す</button></div>
        ${fileBlock('この端末の記録は、この端末に残っています。ファイルで送って、もう一方の端末で読み込むこともできます。')}`;
      panel.querySelector('#sync-retry').addEventListener('click', () => { message = '準備しています…'; renderPanel(panel); start(); });
      bindFileBlock(panel);
      return;
    }
    const app = inAppBrowser();
    const external = `${location.origin}${location.pathname}?openExternalBrowser=1`;
    panel.innerHTML = `
      <p class="sync-title">端末間の同期</p>
      <p class="sync-note">Googleでログインすると、PCとスマホで進捗・復習の予定・成績を自動で共有できます。どの端末でも同じGoogleアカウントでログインしてください。</p>
      ${app ? `<p class="sync-note sync-warn">${app === 'line'
        ? `LINEの中のブラウザではGoogleログインができません。<a href="${external}">Safari・Chromeで開く</a>`
        : 'アプリの中のブラウザではGoogleログインができません。メニューの「ブラウザで開く」から開き直してください。'}</p>` : ''}
      ${message ? `<p class="sync-note sync-warn" role="status">${esc(message)}</p>` : ''}
      <div class="sync-actions">
        <button class="btn-mini" id="sync-in" ${state === 'signing' ? 'disabled' : ''}>
          ${state === 'signing' ? 'ログイン中…' : 'Googleでログイン'}</button>
      </div>`;
    const b = panel.querySelector('#sync-in');
    if (b) b.addEventListener('click', signIn);
  }

  function togglePanel() {
    const panel = document.getElementById('sync-panel');
    if (!panel) return;
    panel.hidden = !panel.hidden;
    if (!panel.hidden) { fileMsg = ''; renderPanel(panel); } else notice = '';
  }

  function closePanel() {
    const panel = document.getElementById('sync-panel');
    if (panel) panel.hidden = true;
    notice = '';
  }

  return { init, togglePanel, closePanel, signIn, signOut, configured, resetEverywhere, status: () => state };
})();
