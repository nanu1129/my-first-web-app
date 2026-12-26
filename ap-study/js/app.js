// 画面遷移と初期化
const App = (() => {
  const VIEWS = ['home', 'lesson', 'quiz', 'practice', 'exam', 'cards', 'stats', 'search'];
  // ナビタブに対応する画面(lesson/quiz は home 配下の扱い)
  const NAV_OF = { home: 'home', lesson: 'home', quiz: null, practice: 'practice', exam: 'exam', cards: 'cards', stats: 'stats', search: null };

  let currentView = 'home';

  // tab: 下のタブで選んでおく項目(ふつうは画面から決まる)
  function show(view, tab) {
    // クイズや模試の途中で別の画面へ移るときは、時計を止める(模試は進み具合を保存する)
    if (view !== 'quiz') Quiz.leave();
    if (view !== 'practice') Afternoon.leave();
    Paper.leave();
    if (view !== 'lesson') Course.leaveLesson();
    currentView = view;
    VIEWS.forEach((v) => {
      document.getElementById(`view-${v}`).hidden = v !== view;
    });
    const nav = tab || NAV_OF[view];
    document.querySelectorAll('#main-nav .tab').forEach((t) => {
      const on = !!nav && t.dataset.nav === nav;
      t.classList.toggle('is-active', on);
      if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
  }

  function goHome() {
    Nav.at('');
    Course.renderHome();
    show('home');
  }

  function navigate(nav) {
    if (nav === 'home') { goHome(); return; }
    if (nav === 'practice') { Practice.renderMenu(); show('practice'); return; }
    if (nav === 'exam') { Exam.render(); show('exam'); return; }
    if (nav === 'cards') { Cards.render(); show('cards'); return; }
    if (nav === 'stats') { Stats.render(); show('stats'); return; }
  }

  // 場所(URLの # のあと)から画面を開く。戻る・進む・再読み込みのときに Nav が呼ぶ。開けない場所ならホームを出す
  function open(place, data) {
    const [top, a, b] = place.split('/');
    if (top === 'lesson' && Course.has(a)) { Course.openLesson(a); return; }
    if (top === 'practice') {
      navigate('practice');
      if (a === 'drill') Drill.reopen(b);
      else if (a === 'trace') { if (!b || !Trace.reopen(b)) Trace.renderMenu(); }
      else if (a === 'case' && AP.cases.some((c) => c.id === b)) Afternoon.start(b);
      else if (a === 'case' || a === 'cases') Afternoon.renderMenu();
      else if (a === 'paper' && !Paper.start(b)) Afternoon.renderMenu();
      return;
    }
    if (top === 'cards') { Cards.open(a, b); show('cards'); return; }
    if (top === 'stats' && a === 'note') { navigate('stats'); PastNote.open(b); return; }
    if (top === 'exam' && a === 'b') { navigate('exam'); Paper.openMock(); return; }
    if (top === 'exam' && a && MockLog.open(Number(a))) return;
    if (top === 'exam' || top === 'stats') { navigate(top); return; }
    if (top === 'search') { Search.open(place.slice('search/'.length)); return; }
    if (top === 'quiz') {
      if (Quiz.reopen(data)) return;
      if (/^mock/.test(data || '')) { navigate('exam'); return; } // 中断した模試は、模試の画面から再開する
    }
    goHome();
  }

  // テーマ切替(マナビットDS: data-theme。無指定はOS設定に追従)
  function initTheme() {
    const btn = document.getElementById('theme-toggle');
    const SUN = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
    const MOON = '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
    const isDark = () => {
      const t = document.documentElement.dataset.theme;
      return t ? t === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
    };
    const paint = () => {
      btn.innerHTML = isDark() ? SUN : MOON;
      // スマホの画面の上端(時刻が出る帯)の色も、画面の色に合わせる
      document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    };
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
    const saved = localStorage.getItem('ap-theme');
    if (saved) document.documentElement.dataset.theme = saved;
    btn.addEventListener('click', () => {
      const next = isDark() ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      localStorage.setItem('ap-theme', next);
      paint();
    });
    paint();
  }

  function init() {
    // すべての問題に安定IDを付与(復習リスト・間隔反復で使用)
    AP.questions.forEach((q, i) => { q.qid = `${q.partId}-${i}`; });
    AP.lessons.forEach((l) => {
      l.units.forEach((u) => {
        u.checks.forEach((c, i) => {
          c.qid = `chk-${u.id}-${i}`;
          c.partId = l.partId;
          c.unitTitle = u.title;
          c.unitId = u.id;
        });
      });
    });
    // 間隔反復・今日の復習で使う全問題の一覧
    const checks = AP.lessons.flatMap((l) => l.units.flatMap((u) => u.checks));
    AP.allQuestions = AP.questions.concat(checks);
    // 令和8年度から午前は「科目A」。出典の表記をそろえる
    AP.questions.forEach((q) => { if (q.source) q.source = q.source.replace(/^午前 /, '科目A '); });
    initTheme();

    document.querySelectorAll('#main-nav .tab').forEach((t) => {
      t.addEventListener('click', () => navigate(t.dataset.nav));
    });
    document.getElementById('logo-link').addEventListener('click', (e) => {
      e.preventDefault();
      goHome();
    });
    // 端末間同期(未設定なら何もしない)
    document.getElementById('search-btn').addEventListener('click', () => Search.open('', true));
    const syncBtn = document.getElementById('sync-btn');
    if (syncBtn) {
      syncBtn.addEventListener('click', (e) => { e.stopPropagation(); Sync.togglePanel(); });
      // パネルの外側をクリックしたら閉じる。
      // パネル内のボタンは押した直後に再描画されて DOM から外れるため、
      // クリック時点の経路(composedPath)で内外を判定する。
      document.addEventListener('click', (e) => {
        const panel = document.getElementById('sync-panel');
        if (!panel || panel.hidden) return;
        const wrap = document.querySelector('.sync-wrap');
        const path = e.composedPath ? e.composedPath() : [];
        if (path.includes(wrap) || wrap.contains(e.target)) return;
        Sync.closePanel();
      });
    }
    Sync.init();
    initKeyboard();

    // オフライン対応(対応ブラウザのみ。https または localhost で有効)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }

    Nav.start(open);
  }

  // キーボード操作: 1〜4キーで選択肢を選ぶ / Enterキーで「次へ」「選択肢を見る」
  function initKeyboard() {
    document.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.target.closest && e.target.closest('.widget')) return; // ハンズオンを操作している間は、Enter で次の問題へ進めない
      const view = document.querySelector('main .view:not([hidden])');
      if (!view || Paper.isOpen()) return; // 本番サイズの問題は、解答欄がいくつも並ぶので、数字のキーでは選ばない
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx >= 0) {
        const choices = view.querySelectorAll('.choice:not([disabled])');
        if (choices[idx]) { e.preventDefault(); choices[idx].click(); }
        return;
      }
      // ボタンにフォーカスがあるときはブラウザ標準の Enter 動作に任せる(二重実行防止)
      if (e.key === 'Enter' && tag !== 'BUTTON' && tag !== 'A') {
        const btn = view.querySelector('#recall-reveal, #quiz-next-btn, #cbt-next, #case-next, #drill-next, #trace-next, #trace-done');
        if (btn) { e.preventDefault(); btn.click(); }
      }
    });
  }

  // 同期でデータが更新されたとき、表示中の画面を描き直す
  function refresh() {
    if (currentView === 'home') Course.renderHome();
    else if (currentView === 'stats') { if (PastNote.isOpen()) PastNote.refresh(); else Stats.render(); }
    else if (currentView === 'cards') Cards.render();
    else if (currentView === 'exam' && !Paper.isOpen()) Exam.render(); // 科目Bの模試を解いている間は、描き直さない
  }

  document.addEventListener('DOMContentLoaded', init);

  return { show, goHome, navigate, refresh };
})();
