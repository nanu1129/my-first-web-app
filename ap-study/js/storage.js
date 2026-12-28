// 学習データの保存(localStorage)と、端末間同期のためのマージ処理
// 同期を正しく行うため、加算値(解答数・学習日など)は端末ごとのバケットに記録し、
// 表示時に全端末分を合計する。これにより何度マージしても二重計上が起きない。
const Store = (() => {
  const KEY = 'ap-study-v1';
  const SRS_STEPS = [1, 3, 7, 16, 35, 60]; // 間隔反復の間隔(日)
  const CARD_STEPS = [1, 3, 7, 16, 35, 60]; // 用語カードの間隔(日)。箱(box)1〜6に対応
  const DAY = 86400000;
  // 記録の形の版。同期する項目を増やしたり形を変えたりしたら1つ上げる。
  // 同期では、自分より新しい版が書いた記録を見つけたら書き込まない(古い画面が新しい項目を消さないように)
  // 5: 間隔反復のまとめ方を「あとから解いた方」に変えた(前の版は、反復回数の多い方を採用していた)
  const DATA_VERSION = 5;

  const ymd = (t) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const fromYmd = (s) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d).getTime();
  };

  // その日を含む週の、月曜日の日付
  const mondayOf = (t) => { const d = new Date(t); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d.getTime()); };

  const defaults = () => ({
    v: 2,
    deviceId: '',
    units: {},      // unitId -> { cleared, best, total, at }
    partExams: {},  // partId -> { cleared, best(%), at }
    cases: {},      // caseId -> { cleared, best(%), at }
    cards: {},      // termKey -> true(覚えた。旧方式。cardSrs が無いカードだけ参照)
    cardSrs: {},    // termKey -> { box(0〜6), due(ms), at(最終回答ms) }
    pastExams: {},  // 本物の過去問の得点 examId -> { score, total, at }(削除は { deleted: true, at })
    pmExams: {},    // 科目B(午後)の過去問の自己採点 '試験ID-問番号' -> { score(%), at }(削除は { deleted: true, at })
    pastNotes: {},  // 過去問(科目A)の間違い直しノート examId -> { 問番号: { s: 'w'間違い | 'f'解き直して正解 | 'n'印なし, at, m: メモ } }
    srs: {},        // qid -> { reps, interval(日), due(ms) }
    lastWrong: {},  // qid -> 最後に間違えた時刻(ms)
    lastRight: {},  // qid -> 最後に正解した時刻(ms)
    drills: {},     // 計算ドリルの種類 -> { r: 直近5問の結果('1' 正解 / '0' 不正解。右が新しい), n: 解いた数, at }
    mocks: {},      // 模擬試験の記録 終えた時刻(ms) -> { at, n, s, … }(中身は mocklog.js。削除は { at, deleted: true, mt })
    history: [],    // { kind, label, score, total, pass, at }
    study: {},      // 学習時間(秒) deviceId -> { 'YYYY-MM-DD|種類': 秒, 'u:ユニット': 終えるまでの秒 }(数え方は study.js)
    counters: {},   // deviceId -> { answers: {partId:{c,t}}, reasons: {}, days: {'YYYY-MM-DD': n}, acts: {'YYYY-MM-DD|種類': n} }
    prefs: {},      // { recall, goal, examDate, planStart, ... }
    prefsAt: 0,     // prefs のいずれかを最後に変更した時刻
    prefsTs: {},    // 項目ごとの変更時刻(同期では項目ごとに新しい方を採用)
  });

  let cache = null;
  let raw = null;      // この画面が最後に読み書きした記録の文字列。保存されているものと違えば、別のタブが書いている
  let looked = false;  // 今回の処理の中で、もう確かめた
  let outside = 0;     // 別のタブの書き込みを取り込んだ回数
  const listeners = [];

  function newId() {
    return 'd' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  // 旧スキーマ(v1: answers/reasons/streak/wrong がフラット)を端末バケットへ移行
  function migrate(d) {
    if (d.v >= 2) return d;
    const legacy = { answers: {}, reasons: {}, days: {} };
    Object.entries(d.answers || {}).forEach(([p, a]) => {
      legacy.answers[p] = { c: a.correct || 0, t: a.total || 0 };
    });
    legacy.reasons = Object.assign({}, d.reasons);
    const st = d.streak || {};
    if (st.lastDay) {
      // 過去の連続記録は日数だけ復元(件数は当日分のみ判明)
      const n = Math.max(1, st.current || 1);
      for (let i = 0; i < n; i++) {
        const key = ymd(fromYmd(st.lastDay) - i * DAY);
        legacy.days[key] = i === 0 ? (st.todayCount || 1) : 1;
      }
    }
    d.counters = { legacy };
    d.lastWrong = {};
    d.lastRight = {};
    (d.wrong || []).forEach((qid) => { d.lastWrong[qid] = Date.now(); });
    if (st.goal) d.prefs = Object.assign({ goal: st.goal }, d.prefs);
    delete d.answers; delete d.reasons; delete d.streak; delete d.wrong;
    d.v = 2;
    return d;
  }

  const stored = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };

  // 記録に、この端末のバケットと、あとから増えた項目の器を用意する
  function fill(d) {
    if (!d.deviceId) d.deviceId = newId();
    if (!d.counters[d.deviceId]) d.counters[d.deviceId] = { answers: {}, reasons: {}, days: {}, acts: {} };
    if (!d.counters[d.deviceId].acts) d.counters[d.deviceId].acts = {};
    ['cardSrs', 'pastExams', 'pmExams', 'pastNotes', 'drills', 'mocks', 'study', 'prefsTs'].forEach((k) => { if (!d[k]) d[k] = {}; });
    return d;
  }

  // 保存されている文字列を、記録の形に直す。読めなければ null
  function parse(text) {
    try {
      const parsed = JSON.parse(text || '{}');
      const d = Object.assign(defaults(), parsed);
      // 保存済みデータにバージョンが無ければ旧スキーマ(v1)とみなす
      if (Object.keys(parsed).length && parsed.v === undefined) d.v = 1;
      return fill(migrate(d));
    } catch (e) {
      return null;
    }
  }

  // 1回の処理(ボタンを押したときなど)のはじめに1度だけ、保存されている記録を確かめる。
  // 同じ端末で2つ開いていて、もう一方が書いていたら読み直す(古い記録をもとに保存して、もう一方の記録を消さないように)。
  // 保存されていた記録がなくなっていたとき・読めないときは、手元の記録を使い続ける(次の保存で書き戻す)
  function load() {
    if (cache && looked) return cache;
    if (!looked) { looked = true; Promise.resolve().then(() => { looked = false; }); }
    const now = stored();
    if (cache && (now === raw || now === null)) return cache;
    const next = parse(now);
    if (cache && !next) return cache;
    // 学習時間だけの書き込みは数えない(もう一方の画面を、読んでいる間ずっと描き直さないように)
    if (cache && !sameValue(Object.assign({}, cache, { study: 0 }), Object.assign({}, next, { study: 0 }))) outside += 1;
    cache = next || fill(defaults());
    raw = now;
    return cache;
  }

  function save(silent) {
    const text = JSON.stringify(cache);
    // プライベートモード等では保存されない。そのときも、この画面を開いている間は、手元の記録を使い続ける
    try { localStorage.setItem(KEY, text); raw = text; } catch (e) { raw = stored(); }
    if (!silent) listeners.forEach((fn) => { try { fn(); } catch (e) { /* noop */ } });
  }

  // 自分の端末バケット
  function mine() {
    const d = load();
    return d.counters[d.deviceId];
  }
  // 全端末の合計を取る
  function sumBucket(field) {
    const out = {};
    Object.values(load().counters).forEach((b) => {
      Object.entries(b[field] || {}).forEach(([k, v]) => {
        if (typeof v === 'number') out[k] = (out[k] || 0) + v;
        else {
          const o = out[k] || (out[k] = { c: 0, t: 0 });
          o.c += v.c || 0; o.t += v.t || 0;
        }
      });
    });
    return out;
  }

  // 模擬試験の記録は、1回で約2KBになる。新しい方から40件だけ残す
  const MOCK_MAX = 40;
  const newestMocks = (m) => Object.fromEntries(Object.entries(m).sort((p, q) => q[0] - p[0]).slice(0, MOCK_MAX));

  // 間隔反復の記録を付けた時刻(最後に解いた時刻)。次の予定は、いつも「解いた時刻 + 間隔」なので、逆算できる
  const srsAt = (s) => (s.due || 0) - (s.interval || 0) * DAY;
  // 前の版の同期で消えてしまった「間違えた」記録を、正誤の最終時刻から戻す。
  // 間隔反復の記録より後に間違えていたら: そのあと正解していれば1回目、していなければ0回目(明日もう一度)から
  function healSrs(s, wrongAt, rightAt) {
    if (wrongAt <= srsAt(s) + 1000) return s; // 正誤と間隔反復は続けて記録するので、ずれは1秒もない
    const right = rightAt > wrongAt;
    return { reps: right ? 1 : 0, interval: 1, due: (right ? rightAt : wrongAt) + DAY };
  }

  // ---------- マージ(同期用の純粋関数) ----------
  // 同じデータに何度適用しても結果が変わらないように設計している
  function mergeStates(a, b) {
    if (!a) return b;
    if (!b) return a;
    const out = defaults();
    out.deviceId = a.deviceId || b.deviceId;

    // 達成系: クリア済みは true が勝ち、ベストスコアは大きい方
    ['units', 'partExams', 'cases'].forEach((k) => {
      const keys = new Set([...Object.keys(a[k] || {}), ...Object.keys(b[k] || {})]);
      keys.forEach((id) => {
        const x = (a[k] || {})[id], y = (b[k] || {})[id];
        if (!x || !y) { out[k][id] = x || y; return; }
        out[k][id] = {
          cleared: !!(x.cleared || y.cleared),
          best: Math.max(x.best || 0, y.best || 0),
          at: Math.max(x.at || 0, y.at || 0),
        };
        // 問題数(total)は一問一答の記録だけがもつ。本番レベル演習・午後演習には無いので、入れない
        // (undefined を入れると、Firestore が受け付けず、同期の保存がすべて失敗する)
        const total = x.total || y.total;
        if (total !== undefined) out[k][id].total = total;
        const ca = [x.clearedAt, y.clearedAt].filter(Boolean);
        if (ca.length) out[k][id].clearedAt = Math.min(...ca);
      });
    });

    // 覚えたカード: 和集合
    out.cards = Object.assign({}, a.cards, b.cards);
    // 用語カードの間隔反復: 最後に回答した方を採用(別の端末での「まだ」も正しく伝わる)
    const ck = new Set([...Object.keys(a.cardSrs || {}), ...Object.keys(b.cardSrs || {})]);
    ck.forEach((id) => {
      const x = (a.cardSrs || {})[id], y = (b.cardSrs || {})[id];
      out.cardSrs[id] = (!x || (y && (y.at || 0) > (x.at || 0))) ? y : x;
    });

    // 過去問の得点(午前・午後): 試験ごとに、あとから記録した方(削除も含む)を採用。
    // 更新時刻は mt(なければ at)。同時刻なら内容で決める(どちらの端末でマージしても同じ結果になるように)
    const newer = (x, y) => {
      const tx = (x.mt || x.at || 0), ty = (y.mt || y.at || 0);
      return ty > tx || (ty === tx && JSON.stringify(y) > JSON.stringify(x));
    };
    ['pastExams', 'pmExams'].forEach((f) => {
      const pk = new Set([...Object.keys(a[f] || {}), ...Object.keys(b[f] || {})]);
      pk.forEach((id) => {
        const x = (a[f] || {})[id], y = (b[f] || {})[id];
        out[f][id] = (!x || (y && newer(x, y))) ? y : x;
      });
    });
    // 間違い直しノート: 問題ごとに、あとから変更した方を採用(別々の端末で付けた印が両方残る)
    const nk = new Set([...Object.keys(a.pastNotes || {}), ...Object.keys(b.pastNotes || {})]);
    nk.forEach((id) => {
      const x = (a.pastNotes || {})[id] || {}, y = (b.pastNotes || {})[id] || {};
      const m = {};
      new Set([...Object.keys(x), ...Object.keys(y)]).forEach((no) => {
        m[no] = (!x[no] || (y[no] && newer(x[no], y[no]))) ? y[no] : x[no];
      });
      out.pastNotes[id] = m;
    });

    // 正誤の最終時刻: 新しい方。復習リストはこの2つから導出するので削除も正しく伝わる
    ['lastWrong', 'lastRight'].forEach((k) => {
      const keys = new Set([...Object.keys(a[k] || {}), ...Object.keys(b[k] || {})]);
      keys.forEach((id) => {
        out[k][id] = Math.max((a[k] || {})[id] || 0, (b[k] || {})[id] || 0);
      });
    });

    // 間隔反復: あとから解いた方を採用(間違えて「明日もう一度」に戻した記録が、前の「覚えた」記録に負けて消えないように)。
    // 同時刻なら反復回数の多い方、それも同じなら次回が先の方(どちらの端末でマージしても同じ結果になるように)
    const sk = new Set([...Object.keys(a.srs || {}), ...Object.keys(b.srs || {})]);
    sk.forEach((id) => {
      const x = (a.srs || {})[id], y = (b.srs || {})[id];
      let s = x || y;
      if (x && y) {
        const tx = srsAt(x), ty = srsAt(y);
        if (ty > tx || (ty === tx && (y.reps > x.reps || (y.reps === x.reps && (y.due || 0) > (x.due || 0))))) s = y;
      }
      out.srs[id] = healSrs(s, out.lastWrong[id] || 0, out.lastRight[id] || 0);
    });

    // 計算ドリルの種類ごとの結果: あとから解いた方。同時刻なら内容で決める(どちらの端末でマージしても同じになるように)
    new Set([...Object.keys(a.drills || {}), ...Object.keys(b.drills || {})]).forEach((k) => {
      const x = (a.drills || {})[k], y = (b.drills || {})[k];
      const useY = !x || (y && (y.at > x.at || (y.at === x.at && JSON.stringify(y) > JSON.stringify(x))));
      out.drills[k] = useY ? y : x;
    });

    // 模擬試験の記録: 1回ごとに、あとから変更した方(削除を含む)。新しい方から決まった件数だけ残す
    new Set([...Object.keys(a.mocks || {}), ...Object.keys(b.mocks || {})]).forEach((k) => {
      const x = (a.mocks || {})[k], y = (b.mocks || {})[k];
      out.mocks[k] = (!x || (y && newer(x, y))) ? y : x;
    });
    out.mocks = newestMocks(out.mocks);

    // 端末別カウンタ: 端末ごとに大きい方(各端末は自分のバケットしか増やさない)
    const dev = new Set([...Object.keys(a.counters || {}), ...Object.keys(b.counters || {})]);
    dev.forEach((id) => {
      const x = (a.counters || {})[id] || {}, y = (b.counters || {})[id] || {};
      const bucket = { answers: {}, reasons: {}, days: {}, acts: {} };
      const ak = new Set([...Object.keys(x.answers || {}), ...Object.keys(y.answers || {})]);
      ak.forEach((p) => {
        const p1 = (x.answers || {})[p] || { c: 0, t: 0 }, p2 = (y.answers || {})[p] || { c: 0, t: 0 };
        bucket.answers[p] = { c: Math.max(p1.c, p2.c), t: Math.max(p1.t, p2.t) };
      });
      ['reasons', 'days', 'acts'].forEach((f) => {
        const ks = new Set([...Object.keys(x[f] || {}), ...Object.keys(y[f] || {})]);
        ks.forEach((k) => { bucket[f][k] = Math.max((x[f] || {})[k] || 0, (y[f] || {})[k] || 0); });
      });
      out.counters[id] = bucket;
    });

    // 学習時間: 端末ごとに大きい方(各端末は自分の分しか増やさない)
    new Set([...Object.keys(a.study || {}), ...Object.keys(b.study || {})]).forEach((id) => {
      const x = (a.study || {})[id] || {}, y = (b.study || {})[id] || {}, m = out.study[id] = {};
      new Set([...Object.keys(x), ...Object.keys(y)]).forEach((k) => { m[k] = Math.max(x[k] || 0, y[k] || 0); });
    });

    // 履歴: 時刻で重複排除して新しい順に50件
    const seen = new Set();
    out.history = [...(a.history || []), ...(b.history || [])]
      .filter((h) => {
        const k = `${h.at}|${h.kind}|${h.label}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      // 同時刻は内容で並べる(どちらの端末でマージしても同じ並びになるように)
      .sort((x, y) => ((y.at || 0) - (x.at || 0)) || String(`${x.kind}|${x.label}`).localeCompare(`${y.kind}|${y.label}`))
      .slice(0, 50);

    // 設定: 項目ごとに、あとから変更した方を採用する(項目の時刻がない旧データは prefsAt を使う)。
    // ただし学習開始日は早い方(新しい端末を開いた日で上書きしない)、
    // Udemyの視聴チェックと、「よく出る順」で見直した節の印は、1つずつ、あとから付けた(または外した)方を採用する
    const tsOf = (s, k) => (s.prefsTs || {})[k] || s.prefsAt || 0;
    const has = (s, k) => Object.prototype.hasOwnProperty.call(s.prefs || {}, k);
    const pkeys = new Set([...Object.keys(a.prefs || {}), ...Object.keys(b.prefs || {})]);
    pkeys.forEach((k) => {
      if (!has(a, k) || !has(b, k)) {
        const s = has(a, k) ? a : b;
        out.prefs[k] = s.prefs[k];
        out.prefsTs[k] = tsOf(s, k);
        return;
      }
      const x = a.prefs[k], y = b.prefs[k], tx = tsOf(a, k), ty = tsOf(b, k);
      out.prefsTs[k] = Math.max(tx, ty);
      if (k === 'planStart' && x && y) { out.prefs[k] = x < y ? x : y; return; }
      if (k === 'udemyWatched' || k === 'secReview') { out.prefs[k] = mergeStamps(x, y); return; }
      // 同時刻なら値で決める(どちらの端末でマージしても同じ結果になるように)
      const useY = ty > tx || (ty === tx && JSON.stringify(y) > JSON.stringify(x));
      out.prefs[k] = useY ? y : x;
    });
    out.prefsAt = Math.max(a.prefsAt || 0, b.prefsAt || 0);

    // この版が知らない項目(新しい版で増えた項目)は、消さずにそのまま残す。両方にあればクラウド側(a)を採用する
    [a, b].forEach((s) => Object.keys(s).forEach((k) => { if (!(k in out) && s[k] !== undefined) out[k] = s[k]; }));
    return out;
  }

  // 2つの記録の違いを、項目ごとの [道すじ, 新しい値] で返す(なくなった項目の値は undefined)。a に当てはめると b と同じになる。
  // 同期で、記録全体ではなく、変わったところだけを送るために使う。端末IDは、端末ごとに違うので数えない
  const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  function sameValue(x, y) { // キーの順番の違いは無視する
    if (x === y) return true;
    if (!x || !y || typeof x !== 'object' || typeof y !== 'object' || Array.isArray(x) !== Array.isArray(y)) return false;
    const k = Object.keys(x);
    return k.length === Object.keys(y).length && k.every((i) => i in y && sameValue(x[i], y[i]));
  }
  function diffStates(a, b) {
    const out = [];
    const walk = (x, y, at) => new Set([...Object.keys(x), ...Object.keys(y)]).forEach((k) => {
      if (!at.length && k === 'deviceId') return;
      const p = at.concat(k);
      if (!(k in y)) out.push([p, undefined]);
      else if (isMap(x[k]) && isMap(y[k])) walk(x[k], y[k], p);
      else if (!(k in x) || !sameValue(x[k], y[k])) out.push([p, y[k]]);
    });
    walk(a, b, []);
    return out;
  }

  // ---------- 過去問の間違い直しノート ----------
  const NOTE_TOTAL = 80;
  const isMark = (v) => !!v && (v.s === 'w' || v.s === 'f');
  // 印の数(間違い + 解き直して正解)。本番で落とした問題数に当たる
  function noteMissed(id) {
    return Object.values(load().pastNotes[id] || {}).filter(isMark).length;
  }
  const liveExam = (id) => { const r = load().pastExams[id]; return r && !r.deleted ? r : null; };
  // ノートの印と得点の記録を連動させる(得点 = 80 − 印の数)。
  // 記録がまだ無いとき、または印の数と合っていた記録だけを更新する。
  // 手入力した得点が印の数と合っていないあいだは、勝手に書き換えない(印を一部だけ付ける使い方を妨げない)
  function linkScore(id, before, now) {
    const d = load();
    const rec = liveExam(id);
    const linked = rec ? (rec.auto || (rec.total === NOTE_TOTAL && rec.score === NOTE_TOTAL - before)) : before === 0;
    if (!linked) return;
    const missed = noteMissed(id);
    if (!missed && (!rec || rec.auto === 'note')) {
      // 印をすべて消したら、ノートが作った記録も消す
      if (rec) d.pastExams[id] = { deleted: true, at: now };
      return;
    }
    if (rec && rec.auto && rec.score === NOTE_TOTAL - missed) return;
    d.pastExams[id] = {
      score: NOTE_TOTAL - missed, total: NOTE_TOTAL, at: rec ? rec.at : now, mt: now,
      auto: rec && rec.auto !== 'note' ? 'link' : 'note',
    };
  }

  // { キー: 時刻 } の表を、キーごとに新しい方でまとめる。負の値は「解除した時刻」を表す
  function mergeStamps(x, y) {
    const out = {};
    const ks = new Set([...Object.keys(x || {}), ...Object.keys(y || {})]);
    ks.forEach((k) => {
      const p = (x || {})[k], q = (y || {})[k];
      if (typeof p !== 'number' || typeof q !== 'number') { out[k] = typeof p === 'number' ? p : q; return; }
      out[k] = (Math.abs(q) > Math.abs(p) || (Math.abs(q) === Math.abs(p) && q > p)) ? q : p;
    });
    return out;
  }

  return {
    CARD_STEPS,
    DATA_VERSION,
    // --- 同期用 ---
    deviceId() { return load().deviceId; },
    snapshot() { return JSON.parse(JSON.stringify(load())); },
    applyState(state) {
      const own = load().deviceId;
      cache = Object.assign(defaults(), state, { deviceId: own }); // 端末IDは常に自分のものを保つ
      fill(cache);
      save(true);
    },
    mergeStates,
    diffStates,
    // 同じ端末の別のタブが書いた記録を取り込んだ回数。増えていたら、画面を描き直す(fresh.js)
    outside() { load(); return outside; },
    onChange(fn) { listeners.push(fn); },
    // バックアップファイルの読み込み: 現在のデータに統合する(上書きしない)
    importState(obj) {
      if (!obj || typeof obj !== 'object' || !(obj.units || obj.counters || obj.answers)) {
        throw new Error('マナビットのバックアップファイルではありません');
      }
      const incoming = Object.assign(defaults(), JSON.parse(JSON.stringify(obj)));
      if (obj.v === undefined) incoming.v = 1;
      migrate(incoming);
      this.applyState(mergeStates(incoming, this.snapshot()));
      save(); // 同期が有効なら、統合結果をクラウドにも反映する
    },

    // --- ユニット進捗 ---
    unitState(unitId) { return load().units[unitId] || null; },
    isUnitCleared(unitId) {
      const s = this.unitState(unitId);
      return !!(s && s.cleared);
    },
    // at: 完了した時刻(省けば、いま)
    setUnitResult(unitId, score, total, cleared, at) {
      const d = load();
      const prev = d.units[unitId] || { cleared: false, best: 0, total };
      d.units[unitId] = {
        cleared: prev.cleared || cleared,
        best: Math.max(prev.best, score),
        total,
        at: Date.now(),
      };
      if (prev.clearedAt) d.units[unitId].clearedAt = prev.clearedAt;
      else if (cleared) d.units[unitId].clearedAt = at || Date.now();
      save();
    },

    // --- パート別 本番レベル演習 ---
    partExamState(partId) { return load().partExams[partId] || null; },
    setPartExamResult(partId, percent, cleared) {
      const d = load();
      const prev = d.partExams[partId] || { cleared: false, best: 0 };
      d.partExams[partId] = {
        cleared: prev.cleared || cleared,
        best: Math.max(prev.best, percent),
        at: Date.now(),
      };
      save();
    },

    // --- 本物の過去問(IPA公開)の得点 ---
    setPastExam(id, score, total) {
      const d = load();
      d.pastExams[id] = { score, total: total || 80, at: Date.now() };
      save();
    },
    removePastExam(id) {
      const d = load();
      if (d.pastExams[id]) { d.pastExams[id] = { deleted: true, at: Date.now() }; save(); }
    },
    // 記録した順(古い → 新しい)。削除したものは含めない。
    // 間違い直しノートと連動している記録(auto)は、印の数から計算する(端末ごとに付けた印をまとめた直後も正しい)
    pastExams() {
      return Object.entries(load().pastExams)
        .filter(([, v]) => v && !v.deleted)
        .map(([id, v]) => Object.assign({ id }, v, v.auto ? { score: Math.max(0, v.total - noteMissed(id)) } : {}))
        .sort((x, y) => x.at - y.at);
    },

    // --- 過去問(科目A)の間違い直しノート ---
    // 印: 'w' 間違い / 'f' 解き直して正解。'n' は印を消した記録(別の端末にも消したことが伝わる)
    pastNote(id) {
      const marks = {}, wrong = [], fixed = [];
      Object.entries(load().pastNotes[id] || {}).forEach(([no, v]) => {
        if (!isMark(v)) return;
        marks[no] = { s: v.s, m: v.m || '' };
        (v.s === 'w' ? wrong : fixed).push(Number(no));
      });
      const asc = (x, y) => x - y;
      return { marks, wrong: wrong.sort(asc), fixed: fixed.sort(asc), missed: wrong.length + fixed.length };
    },
    // 印のある回の一覧
    pastNoteIds() {
      return Object.keys(load().pastNotes).filter((id) => noteMissed(id) > 0);
    },
    setPastMark(id, no, s) {
      const d = load();
      const before = noteMissed(id);
      const note = d.pastNotes[id] || (d.pastNotes[id] = {});
      const prev = note[no];
      const now = Date.now();
      note[no] = s === 'w' || s === 'f'
        ? Object.assign({ s, at: now }, isMark(prev) && prev.m ? { m: prev.m } : {})
        : { s: 'n', at: now };
      linkScore(id, before, now);
      save();
    },
    setPastMemo(id, no, memo) {
      const d = load();
      const cur = (d.pastNotes[id] || {})[no];
      if (!isMark(cur)) return;
      const m = String(memo || '').trim().slice(0, 120);
      if (m === (cur.m || '')) return;
      d.pastNotes[id][no] = Object.assign({ s: cur.s, at: Date.now() }, m ? { m } : {});
      save();
    },
    clearPastNote(id) {
      const d = load();
      const before = noteMissed(id);
      const now = Date.now();
      Object.entries(d.pastNotes[id] || {}).forEach(([no, v]) => { if (isMark(v)) d.pastNotes[id][no] = { s: 'n', at: now }; });
      linkScore(id, before, now);
      save();
    },
    // 得点の記録を、ノートの印の数に合わせる(以後はノートと連動する)
    linkPastScore(id) {
      const d = load();
      const rec = liveExam(id);
      const now = Date.now();
      d.pastExams[id] = { score: NOTE_TOTAL - noteMissed(id), total: NOTE_TOTAL, at: rec ? rec.at : now, mt: now, auto: rec ? 'link' : 'note' };
      save();
    },

    // --- 科目B(午後)の過去問(IPA公開)の自己採点(%) ---
    setPmExam(id, score) {
      const d = load();
      d.pmExams[id] = { score, at: Date.now() };
      save();
    },
    removePmExam(id) {
      const d = load();
      if (d.pmExams[id]) { d.pmExams[id] = { deleted: true, at: Date.now() }; save(); }
    },
    pmExams() {
      return Object.entries(load().pmExams)
        .filter(([, v]) => v && !v.deleted)
        .map(([id, v]) => Object.assign({ id }, v))
        .sort((x, y) => x.at - y.at);
    },

    // --- 午後演習 ---
    caseState(caseId) { return load().cases[caseId] || null; },
    setCaseResult(caseId, percent, cleared) {
      const d = load();
      const prev = d.cases[caseId] || { cleared: false, best: 0 };
      d.cases[caseId] = {
        cleared: prev.cleared || cleared,
        best: Math.max(prev.best, percent),
        at: Date.now(),
      };
      save();
    },

    // --- 解答の累積(分野別正答率) ---
    // 最近の正答率も出せるように、週ごとの数も残す('月曜の日付|a:分野' = 解いた数、'月曜の日付|c:分野' = 正解した数)
    recordAnswer(partId, correct) {
      const a = mine().answers;
      const o = a[partId] || (a[partId] = { c: 0, t: 0 });
      o.t += 1;
      if (correct) o.c += 1;
      const acts = mine().acts, w = mondayOf(Date.now());
      const add = (k) => { acts[`${w}|${k}:${partId}`] = (acts[`${w}|${k}:${partId}`] || 0) + 1; };
      add('a');
      if (correct) add('c');
      save();
    },
    // 最近(今週と、その前の weeks−1 週)の分野別の正答数。全端末の合計 { 分野: { correct, total } }
    recentAnswers(weeks) {
      const from = mondayOf(Date.now() - (weeks - 1) * 7 * DAY), out = {};
      Object.entries(sumBucket('acts')).forEach(([k, n]) => {
        const m = k.match(/^(\d{4}-\d\d-\d\d)\|([ac]):(.+)$/);
        if (!m || m[1] < from) return;
        const o = out[m[3]] || (out[m[3]] = { correct: 0, total: 0 });
        o[m[2] === 'c' ? 'correct' : 'total'] += n;
      });
      return out;
    },
    answerStats() {
      const sum = sumBucket('answers');
      const out = {};
      Object.entries(sum).forEach(([p, v]) => { out[p] = { correct: v.c, total: v.t }; });
      return out;
    },

    // --- 暗記カード(間隔反復) ---
    // 状態: 新規(未学習) / 学習中(box 0) / 覚えた(box 1以上)。旧方式で「覚えた」のカードは box 1 として扱う
    cardState(key) {
      const d = load();
      const s = d.cardSrs[key];
      if (s) return s;
      return d.cards[key] ? { box: 1, due: 0, at: 0, legacy: true } : null;
    },
    isCardKnown(key) {
      const s = this.cardState(key);
      return !!(s && s.box >= 1);
    },
    cardReview(key, known) {
      const d = load();
      const prev = this.cardState(key) || { box: 0 };
      const box = known ? Math.min((prev.box || 0) + 1, CARD_STEPS.length) : 0;
      const due = known ? Date.now() + CARD_STEPS[box - 1] * DAY : Date.now();
      d.cardSrs[key] = { box, due, at: Date.now() };
      if (known) d.cards[key] = true;
      save();
      return d.cardSrs[key];
    },
    // 1枚戻す: 答える前の状態に戻す。新しい時刻を付けるので、同期しても、取り消した答えに戻らない
    cardRestore(key, prev) {
      const d = load(), now = Date.now();
      d.cardSrs[key] = { box: prev ? prev.box : 0, due: prev ? prev.due : now, at: now };
      if (!d.cardSrs[key].box) delete d.cards[key];
      save();
    },

    // --- 復習リスト(最終正誤時刻から導出) ---
    wrongIds() {
      return Object.keys(load().lastWrong).filter((q) => this.isWrong(q));
    },
    isWrong(qid) { const d = load(); return (d.lastWrong[qid] || 0) > (d.lastRight[qid] || 0); },
    wasWrong(qid) { return !!load().lastWrong[qid]; }, // 前に一度でも間違えた
    // 最後に解いた時刻(正解・不正解のどちらか新しい方。未回答は0)
    lastSeen(qid) {
      const d = load();
      return Math.max(d.lastWrong[qid] || 0, d.lastRight[qid] || 0);
    },
    markWrong(qid, wrong) {
      const d = load();
      if (wrong) d.lastWrong[qid] = Date.now();
      else d.lastRight[qid] = Date.now();
      save();
    },

    // --- 間隔反復(SRS) ---
    srsReview(qid, correct) {
      if (!qid) return;
      const d = load();
      const s = d.srs[qid] || { reps: 0, interval: 0, due: 0 };
      if (correct) {
        // 前に解いてすぐの正解では、間隔を伸ばさない(同じ日に何度も解いただけで「覚えた」ことにならないように)
        const early = s.reps > 0 && s.due - Date.now() > s.interval * DAY / 2;
        if (!early) {
          s.interval = SRS_STEPS[Math.min(s.reps, SRS_STEPS.length - 1)];
          s.reps += 1;
        }
      } else {
        s.reps = 0;
        s.interval = 1; // 明日また出す
      }
      s.due = Date.now() + s.interval * DAY;
      d.srs[qid] = s;
      save();
    },
    srsDue(qids) {
      const d = load();
      const now = Date.now();
      return qids.filter((id) => d.srs[id] && d.srs[id].due <= now);
    },
    // 正解したが自信がなかった問題: 正誤の記録はそのまま、間隔反復だけ「明日もう一度」にする
    srsUnsure(qid) {
      if (!qid) return;
      const d = load();
      d.srs[qid] = { reps: 0, interval: 1, due: Date.now() + DAY };
      save();
    },
    // 今日の復習キュー: 「忘れかけの度合い × 出やすさ」の大きい順に最大 limit 問。
    // ・忘れかけの度合い: 前に解いてからの日数が、予定の間隔の何倍たったか(1日後の予定が2日たった問題は、16日後の予定が18日たった問題より忘れている)
    // ・出やすさ(valueOf): その問題の論点が、本番にどれだけ出ているか。渡さなければ、どの問題も同じとみなす
    // 期限の来た問題は1日では解ききれないほどたまるので、本番の点につながる問題から先に出す。間違えたままの問題は、少し優先する
    reviewQueue(qids, limit, valueOf) {
      const d = load();
      const now = Date.now();
      const rank = (id) => {
        const s = d.srs[id], span = (s.interval || 1) * DAY;
        const late = Math.max(0, now - (s.due - span)) / span;
        return Math.pow(late, 0.7) * (0.1 + (valueOf ? valueOf(id) : 1) + (s.reps ? 0 : 0.2));
      };
      return qids.filter((id) => d.srs[id] && d.srs[id].due <= now)
        .map((id) => [rank(id), id]).sort((x, y) => y[0] - x[0]).map((x) => x[1])
        .slice(0, limit || qids.length);
    },
    srsState(qid) { return load().srs[qid] || null; },

    // --- 学習ストリーク・今日の目標(全端末の学習日を合算) ---
    studyTick() {
      const days = mine().days;
      const today = ymd(Date.now());
      days[today] = (days[today] || 0) + 1;
      save();
    },
    // 学習時間(秒)を足す。画面の描き直しや同期のきっかけにはしない(次に何かを記録したときか、画面を離れるときに、一緒に送られる)
    addStudy(map) {
      const d = load(), m = d.study[d.deviceId] || (d.study[d.deviceId] = {});
      Object.entries(map).forEach(([k, s]) => { const n = Math.round(s); if (n > 0) m[k] = (m[k] || 0) + n; });
      save(true);
    },
    // 全端末の学習時間の合計(秒)
    studyTimes() {
      const out = {};
      Object.values(load().study).forEach((m) => Object.entries(m).forEach(([k, s]) => { out[k] = (out[k] || 0) + s; }));
      return out;
    },
    ymd,
    dayOf: fromYmd, // その日の0時の時刻
    streakInfo() {
      const days = this.dayCounts(), today = ymd(Date.now());
      // 教材を読んだだけの日も、10分以上なら学習した日に数える
      Object.entries(this.studyTimes()).reduce((m, [k, s]) => { const [day, kind] = k.split('|'); if (kind) m.set(day, (m.get(day) || 0) + s); return m; }, new Map())
        .forEach((s, day) => { if (s >= 600 && !days[day]) days[day] = 0.1; });
      const yesterday = ymd(Date.now() - DAY);
      let current = 0;
      let cursor = days[today] ? today : (days[yesterday] ? yesterday : null);
      if (cursor) {
        let t = fromYmd(cursor);
        while (days[ymd(t)]) { current += 1; t -= DAY; }
      }
      // 最長連続日数
      const sorted = Object.keys(days).sort();
      let longest = 0, run = 0, prev = null;
      sorted.forEach((k) => {
        run = (prev !== null && fromYmd(k) - prev === DAY) ? run + 1 : 1;
        longest = Math.max(longest, run);
        prev = fromYmd(k);
      });
      return {
        current,
        longest,
        todayCount: Math.floor(days[today] || 0),
        goal: load().prefs.goal || 20,
        studiedToday: !!days[today],
      };
    },
    setGoal(n) { this.setPref('goal', n); },
    // 日ごとの学習問題数(全端末の合計) { 'YYYY-MM-DD': 件数 }
    dayCounts() { return sumBucket('days'); },
    // 今日のメニューの達成記録(種類ごとの回数。全端末の合計)
    logAct(kind, n) {
      const acts = mine().acts || (mine().acts = {});
      const key = `${ymd(Date.now())}|${kind}`;
      acts[key] = (acts[key] || 0) + (n || 1);
      save();
    },
    // 名前が prefix で始まる種類の、最後に行った日 { 残りの名前: 'YYYY-MM-DD' }('weak:' → { security: '2027-01-08', … })
    lastActDays(prefix) {
      const out = {};
      Object.entries(sumBucket('acts')).forEach(([k, n]) => {
        const day = k.slice(0, 10), kind = k.slice(11);
        if (n <= 0 || !kind.startsWith(prefix)) return;
        const id = kind.slice(prefix.length);
        if (!out[id] || out[id] < day) out[id] = day;
      });
      return out;
    },
    actsToday() {
      const prefix = `${ymd(Date.now())}|`;
      const out = {};
      Object.entries(sumBucket('acts')).forEach(([k, v]) => { if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v; });
      return out;
    },
    today() { return ymd(Date.now()); },

    // --- 間違い理由の集計 ---
    addReason(reason) {
      const r = mine().reasons;
      r[reason] = (r[reason] || 0) + 1;
      save();
    },
    reasonCounts() { return sumBucket('reasons'); },

    // --- 計算ドリルの種類ごとの結果 ---
    drillState(kind) { return load().drills[kind] || null; },
    drillResult(kind, ok) {
      const d = load().drills, s = d[kind] || { r: '', n: 0 };
      d[kind] = { r: (s.r + (ok ? '1' : '0')).slice(-5), n: s.n + 1, at: Date.now() };
      save();
    },

    // --- 教材の読みかけの位置(端末間でも同期する) ---
    // 読んでいた節の番号(0から数える)。最後まで読んだら、節の数以上の値。記録がなければ null
    readPos(unitId) {
      const v = this.pref(`read:${unitId}`, null);
      return Number.isInteger(v) ? v : null;
    },
    setReadPos(unitId, pos) {
      if (pos !== this.readPos(unitId)) this.setPref(`read:${unitId}`, pos);
    },

    // --- 要点の「見直す」印(ユニットごと。端末間でも同期する)。値は、要点の文から作った短い記号の並び ---
    pointMarks(unitId) { return this.pref(`pt:${unitId}`, null) || []; },
    setPointMark(unitId, id, on) {
      const rest = this.pointMarks(unitId).filter((x) => x !== id);
      this.setPref(`pt:${unitId}`, on ? rest.concat(id) : rest);
    },

    // --- 「よく出る順」で見直した節(端末間でも同期する)。節の記号 → 見直した時刻(負の値は、印を外した時刻) ---
    secReviewed(key) { const at = (this.pref('secReview', null) || {})[key]; return at > 0 ? at : 0; },
    // 印を付けて、今日はじめて付けた節の数を返す(付けたり外したりしても、今日の数を2回数えないように)
    setSecReviewed(keys, on) {
      const map = Object.assign({}, this.pref('secReview', null) || {}), at = Date.now();
      let fresh = 0;
      [].concat(keys).forEach((k) => {
        if (on && !(map[k] && ymd(Math.abs(map[k])) === ymd(at))) fresh += 1;
        map[k] = on ? at : -at;
      });
      this.setPref('secReview', map);
      return fresh;
    },

    // --- 設定 ---
    pref(key, def) {
      const v = load().prefs[key];
      return v === undefined ? def : v;
    },
    // 科目Bの問題(午後演習・長文)で、できなかった設問。数日後の解き直しに使う(js/redo.js)。
    // k: 設問の番号 → 0(×)か 0.5(△)。全部できたときも、空にして残す(ほかの端末の前の記録に負けないように)
    missOf(id) { return this.pref(`miss:${id}`, null); },
    setMiss(id, k, at) { this.setPref(`miss:${id}`, { at: at || Date.now(), k }); },
    missIds() { return Object.keys(load().prefs).filter((x) => x.startsWith('miss:')).map((x) => x.slice(5)); },
    setPref(key, val) {
      const d = load();
      d.prefs[key] = val;
      d.prefsAt = Date.now();
      d.prefsTs[key] = d.prefsAt;
      save();
    },

    // --- 履歴 ---
    // --- 模擬試験の記録(1回ごとの問題・答え・時間・見直しの印) ---
    addMock(rec) {
      const d = load();
      d.mocks[rec.at] = rec;
      d.mocks = newestMocks(d.mocks);
      save();
    },
    mock(at) { const r = load().mocks[at]; return r && !r.deleted ? r : null; },
    // 新しい順。記録を残すようになる前に受けた模試は、履歴から点数だけを拾う({ at, n, s } だけの項目)
    mocks() {
      const d = load();
      const old = d.history.filter((h) => h.kind === '模擬試験' && h.at && h.total && !d.mocks[h.at]).map((h) => ({ at: h.at, n: h.total, s: h.score }));
      return Object.values(d.mocks).filter((r) => !r.deleted).concat(old).sort((x, y) => y.at - x.at);
    },
    removeMock(at) {
      load().mocks[at] = { at, deleted: true, mt: Date.now() };
      save();
    },

    addHistory(entry) {
      const d = load();
      d.history.unshift(Object.assign({ at: Date.now() }, entry));
      d.history = d.history.slice(0, 50);
      save();
    },
    history() { return load().history; },

    // --- 全消去(端末IDは維持) ---
    resetAll() {
      cache = fill(Object.assign(defaults(), { deviceId: load().deviceId }));
      save();
    },
  };
})();
