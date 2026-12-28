// 暗記タブの「公式集」と「要点まとめ」
const Notes = (() => {
  function esc(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  // 科目Aの計算問題で使う公式。drill は計算ドリルの種類(同じ形の問題を数値を変えて練習できる)
  const FORMULAS = [
    { part: 'basics', name: '必要なビット数', f: '2ᵇ ≧ n となる最小の b', note: 'n通りを区別するのに必要なビット数', ex: '26文字なら 2⁵ = 32 ≧ 26 なので 5ビット', drill: 'bits' },
    { part: 'basics', name: '2の補数で表せる範囲', f: '−2ⁿ⁻¹ 〜 2ⁿ⁻¹ − 1', note: 'nビットの2の補数', ex: '8ビットなら −128 〜 127', drill: 'comp' },
    { part: 'basics', name: '待ち行列(M/M/1)', f: 'ρ = 平均サービス時間 ÷ 平均到着間隔\n平均待ち時間 = ρ ÷ (1 − ρ) × 平均サービス時間', note: 'ρ(利用率)は到着率 ÷ サービス率でも同じ。応答時間 = 待ち時間 + サービス時間', ex: 'サービス4分・到着間隔5分 → ρ = 0.8 → 待ち 0.8 ÷ 0.2 × 4 = 16分', drill: 'queue' },
    { part: 'basics', name: '期待値', f: '期待値 = Σ(値 × その確率)', note: 'デシジョンツリーでも同じ考え方', ex: '確率0.3で100万円・0.7で−20万円 → 30 − 14 = 16万円', drill: 'expect' },
    { part: 'basics', name: '組合せ', f: 'nCr = n! ÷ (r! × (n − r)!)', note: '並べる順序を区別するなら順列 nPr = n! ÷ (n − r)!', ex: '5人から2人 → 5C2 = 10通り', drill: 'combi' },
    { part: 'basics', name: '音声・画像のデータ量', f: '音声(1秒) = 標本化周波数 × 量子化ビット数 × チャンネル数\n画像 = 横の画素数 × 縦の画素数 × 1画素のビット数', note: '標本化周波数は、最高周波数の2倍以上が必要(標本化定理)。バイトにするには8で割る', ex: '8kHz・8ビット・モノラル → 64kビット/秒', drill: 'media' },
    { part: 'computer', name: 'CPUの性能', f: '1命令の実行時間 = CPI ÷ クロック周波数\nMIPS = クロック周波数 ÷ CPI ÷ 10⁶', note: 'CPI: 1命令あたりのクロック数', ex: '1GHz・CPI 5 → 1秒に 2億命令 = 200MIPS', drill: 'cpu' },
    { part: 'computer', name: '実効アクセス時間', f: 'キャッシュ × h + 主記憶 × (1 − h)', note: 'h: ヒット率', ex: '10ns・60ns・h = 0.9 → 9 + 6 = 15ns', drill: 'cache' },
    { part: 'computer', name: '稼働率', f: '稼働率 = MTBF ÷ (MTBF + MTTR)\n直列 = A × B\n並列 = 1 − (1 − A)(1 − B)', note: 'MTBF: 平均故障間隔 / MTTR: 平均修理時間', ex: '0.9 の装置2台: 直列 0.81・並列 0.99', drill: 'avail' },
    { part: 'computer', name: 'アムダールの法則', f: '全体の速度向上 = 1 ÷ ((1 − P) + P ÷ N)', note: 'P: 並列化できる処理の割合 / N: プロセッサ数', ex: 'P = 0.8・N = 4 → 1 ÷ (0.2 + 0.2) = 2.5倍', drill: 'amdahl' },
    { part: 'computer', name: 'RAIDの使える容量', f: 'RAID1 = 全体の半分\nRAID5 = (台数 − 1)台分\nRAID6 = (台数 − 2)台分', note: 'RAID0 は全台数分(冗長性なし)', ex: '1TB × 4台の RAID5 → 3TB', drill: 'raid' },
    { part: 'computer', name: '磁気ディスクのアクセス時間', f: '平均シーク時間 + 平均回転待ち時間 + データ転送時間\n平均回転待ち時間 = 1回転の時間 ÷ 2', note: '1回転の時間 = 60,000ミリ秒 ÷ 毎分の回転数。1回転で1トラックぶんを読める', ex: '6,000回転/分・シーク8ミリ秒・転送2ミリ秒 → 8 + 5 + 2 = 15ミリ秒', drill: 'disk' },
    { part: 'network', name: '伝送時間', f: 'データ量(ビット)÷(回線速度 × 伝送効率)', note: '1バイト = 8ビット。まず単位をそろえる', ex: '1Gバイト・100Mbps・効率80% → 8,000 ÷ 80 = 100秒', drill: 'transfer' },
    { part: 'network', name: '割り当てられるホスト数', f: '2^(ホスト部のビット数) − 2', note: 'ネットワークアドレスとブロードキャストアドレスの2つを除く', ex: '/26 → 2⁶ − 2 = 62台', drill: 'subnet' },
    { part: 'security', name: '必要な鍵の数', f: '共通鍵暗号 = n(n − 1) ÷ 2\n公開鍵暗号 = 2n(n組の鍵ペア)', note: 'n人が互いに暗号通信する場合', ex: '10人 → 共通鍵 45個・公開鍵 20個', drill: 'keys' },
    { part: 'security', name: '年間予想損失額', f: '1回の損失額 × 年間の発生回数', note: '対策費が妥当かの判断に使う', ex: '2,000万円 × 0.1回 = 200万円', drill: 'risk' },
    { part: 'dev', name: 'バグ埋込み法', f: '元からのバグの総数 = 見つかった元のバグ × 埋め込んだ数 ÷ 見つかった埋込みバグ', note: '埋め込んだバグが見つかった割合で、全体を推定する', ex: '50個埋込み・40個発見・元のバグ32個発見 → 32 × 50 ÷ 40 = 40個', drill: 'bug' },
    { part: 'dev', name: '複数条件網羅のケース数', f: '2^(条件の数)', note: '条件ごとに真と偽があるため', ex: '条件3つ → 8通り', drill: 'cov' },
    { part: 'management', name: 'EVM', f: 'SV = EV − PV / CV = EV − AC\nSPI = EV ÷ PV / CPI = EV ÷ AC', note: '負(1未満)なら、遅れ・予算超過', ex: 'PV 200・EV 160 → SV −40・SPI 0.8', drill: 'evm' },
    { part: 'management', name: '完成時の総コスト(EAC)', f: '今の効率が続く: EAC = BAC ÷ CPI\nずれは一時的: EAC = AC + (BAC − EV)', note: 'BAC: 完成時の総予算。BAC − EV は、残りの作業の予算', ex: 'BAC 1,000・EV 500・AC 625 → CPI 0.8 → 1,000 ÷ 0.8 = 1,250', drill: 'eac' },
    { part: 'management', name: '日程計算', f: '最短の日数 = いちばん長い経路の日数の合計\n余裕日数 = 最遅開始日 − 最早開始日', note: '余裕が0の作業をつないだ経路が、クリティカルパス', ex: 'A3日 → C4日 と B5日 → D6日 が並行 → 長いほうの 5 + 6 = 11日', drill: 'cpm' },
    { part: 'management', name: '三点見積(PERT)', f: '期待値 = (楽観値 + 4 × 最可能値 + 悲観値) ÷ 6', note: '最可能値(いちばんありそうな値)に4倍の重みを付けて平均する', ex: '楽観3日・最可能5日・悲観13日 → 36 ÷ 6 = 6日', drill: 'pert3' },
    { part: 'management', name: '工数と期間', f: '工数(人月) = 開発規模 ÷ 生産性\n期間 = 工数 ÷ 人数', note: '人月: 1人が1か月働く量', ex: '40kステップ・2kステップ/人月・4人 → 20人月 → 5か月', drill: 'effort' },
    { part: 'management', name: '許される停止時間(SLA)', f: '運用時間 × (1 − 稼働率)', note: '1か月30日・24時間運用なら 43,200分', ex: '99.9% → 43,200 × 0.001 ≒ 43分', drill: 'sla' },
    { part: 'strategy', name: '損益分岐点売上高', f: '固定費 ÷ (1 − 変動費率)\n変動費率 = 変動費 ÷ 売上高', note: '利益 = 売上高 − 変動費 − 固定費', ex: '固定費600万円・変動費率0.6 → 1,500万円', drill: 'cvp' },
    { part: 'strategy', name: 'ROI(投資利益率)', f: '利益 ÷ 投資額 × 100(%)', note: '大きいほど効率のよい投資', ex: '投資500万円で利益100万円 → 20%', drill: 'roi' },
    { part: 'strategy', name: '現在価値', f: '将来の金額 ÷ (1 + 割引率)ⁿ', note: 'NPV = 効果の現在価値の合計 − 投資額', ex: '1年後の110万円・10% → 100万円', drill: 'npv' },
    { part: 'strategy', name: '減価償却', f: '定額法 = (取得価額 − 残存価額) ÷ 耐用年数\n定率法 = まだ償却していない残り × 償却率', note: '定額法は毎年同じ額。定率法は、はじめの年ほど大きい', ex: '500万円・残存0・5年の定額法 → 毎年100万円', drill: 'depr' },
    { part: 'strategy', name: '発注点', f: '1日の平均使用量 × 調達期間 + 安全在庫', note: '定量発注方式で使う', ex: '20個/日・5日・安全在庫40 → 140個', drill: 'order' },
    { part: 'strategy', name: '財務指標', f: '流動比率 = 流動資産 ÷ 流動負債\n自己資本比率 = 自己資本 ÷ 総資本\nROE = 当期純利益 ÷ 自己資本', note: '流動比率は高いほど短期の支払能力が高い', ex: '流動資産300・流動負債200 → 150%', drill: 'fin' },
  ];

  // 公式集: 分野で絞り込める。「隠して思い出す」では公式と例を隠し、説明から思い出してからめくる
  let formulaPart = 'all';
  let formulaQuiz = false;

  function formulasHtml() {
    const parts = Order.parts().filter((p) => FORMULAS.some((f) => f.part === p.id));
    const shown = parts.filter((p) => formulaPart === 'all' || p.id === formulaPart);
    return `
      <p class="view-lead">科目Aの計算問題でよく使う公式です。「隠して思い出す」にすると公式が隠れるので、説明を見て思い出してからめくりましょう。形を覚えたら、数値が毎回変わる計算ドリルで「使える」状態に。</p>
      <div class="pt-tools">
        <button class="btn ${formulaQuiz ? 'btn-primary' : 'btn-ghost'} fc-quiz-btn" id="fc-quiz" aria-pressed="${formulaQuiz}">${formulaQuiz ? '公式をすべて表示' : '隠して思い出す'}</button>
        <button class="btn btn-ghost" id="pt-print">印刷する</button>
      </div>
      <div class="chip-row pt-chips">
        <button class="chip ${formulaPart === 'all' ? 'is-active' : ''}" data-fpart="all">すべて(${FORMULAS.length})</button>
        ${parts.map((p) => `<button class="chip ${formulaPart === p.id ? 'is-active' : ''}" data-fpart="${p.id}">${Field.label(p.id)}</button>`).join('')}
      </div>
      ${shown.map((p) => `
        <section class="formula-group">
          <h3 class="fg-title" data-f="${p.id}">${esc(p.name)}</h3>
          ${FORMULAS.filter((f) => f.part === p.id).map((f) => `
            <div class="formula-card ${formulaQuiz ? 'is-quiz' : ''}">
              <div class="fc-head">
                <span class="fc-name">${esc(f.name)}</span>
                ${f.drill ? `<button class="btn-mini" data-drill="${f.drill}">ドリルで練習 →</button>` : ''}
              </div>
              <button class="fc-reveal" type="button">思い出したらタップ → 公式を見る</button>
              <pre class="fc-formula">${esc(f.f)}</pre>
              <p class="fc-note">${esc(f.note)}</p>
              <p class="fc-ex"><span>例</span>${esc(f.ex)}</p>
            </div>`).join('')}
        </section>`).join('')}`;
  }

  // ---------- 要点の「隠して思い出す」 ----------
  // 要点を「見せるところ」と「隠すところ」に分ける: [{ t: 文字, hide: 隠すか }]
  // 「用語: 説明」「A = B」「A → B」は後ろを隠す(「 / 」や「 → 」で並んでいれば、1つずつ)。かっこの中は区切りとみなさない。
  // この形でないものは、隠すところを data/point-hides.js で決めておく
  let marked = null;
  const SPLIT = / ?\/ /y, STEP = / ?→ /y;
  const HEADS = [/: /y, / [=≠≒⇔] ?|[=≠≒⇔] /y, / [→↔] ?|[→↔] /y];
  function find(text, re) {
    let depth = 0;
    for (let i = 0; i < text.length; i++) {
      if ('(「『'.includes(text[i])) depth++;
      else if (')」』'.includes(text[i])) depth--;
      if (depth || !i) continue;
      re.lastIndex = i;
      const m = re.exec(text);
      if (m) return [i, i + m[0].length];
    }
    return null;
  }
  // 区切り re で分ける。区切りの文字も、見せるところとして残す: [文, 区切り, 文, …]
  function pieces(text, re) {
    const at = find(text, re);
    return at ? [text.slice(0, at[0]), text.slice(...at), ...pieces(text.slice(at[1]), re)] : [text];
  }
  function cut(text) {
    if (!marked) marked = new Map(AP.pointHides.map((m) => [m.replace(/[〔〕]/g, ''), m]));
    const own = marked.get(text);
    const out = [];
    const add = (t, hide) => { if (t) out.push({ t, hide }); };
    if (own) {
      own.split(/[〔〕]/).forEach((t, i) => add(t, i % 2 === 1));
      return out;
    }
    let asked = false; // 「配列: 参照が速い / 挿入・削除が遅い」のように、続きだけの部分は全体を隠す
    pieces(text, SPLIT).forEach((seg, i) => {
      if (i % 2) { add(seg, false); return; }
      const at = HEADS.reduce((r, re) => r || find(seg, re), null);
      if (at) { asked = true; add(seg.slice(0, at[1]), false); }
      pieces(at ? seg.slice(at[1]) : seg, STEP).forEach((t, j) => add(t, asked && j % 2 === 0));
    });
    return out;
  }
  // 要点の記号。文から作るので、要点が増えたり並びが変わったりしても、印がずれない
  function pointId(text) {
    let h = 5381;
    for (const c of text) h = ((h * 33) ^ c.codePointAt(0)) >>> 0;
    return h.toString(36);
  }
  const HIDDEN = 'role="button" tabindex="0" aria-expanded="false" aria-label="隠れています。押すと見えます"';
  function pointItem(text, marks, quiz) {
    const id = pointId(text), on = marks.includes(id);
    const body = quiz
      ? cut(text).map((x) => (x.hide ? `<span class="pt-hide" ${HIDDEN}>${esc(x.t)}</span>` : esc(x.t))).join('')
      : Wrap.keep(esc(text));
    const star = quiz || on
      ? `<button class="pt-star" type="button" aria-pressed="${on}" aria-label="あとで見直す印" title="あとで見直す印">${on ? '★' : '☆'}</button>` : '';
    return `<li class="${on ? 'is-marked' : ''}" data-pt="${id}"><span>${body}</span>${star}</li>`;
  }
  // 1つの節の要点の並び。keep: 出す要点を選ぶ(文字と印の記号の並びを渡す)
  function sectionPoints(unit, sec, quiz, keep) {
    const marks = Store.pointMarks(unit.id);
    const pts = (sec.points || []).filter((t) => !keep || keep(t, marks));
    return pts.length ? `<ul class="pt-list ${quiz ? 'is-quiz' : ''}" data-unit-points="${unit.id}">${pts.map((t) => pointItem(t, marks, quiz)).join('')}</ul>` : '';
  }
  // 1ユニットの要点を、節ごとに並べる
  function unitPoints(unit, quiz, keep) {
    return unit.sections.map((s) => {
      const list = sectionPoints(unit, s, quiz, keep);
      return list && `<p class="pt-sec">${esc(s.h)}</p>${list}`;
    }).join('');
  }
  // 隠れているところを押すと見える(もう一度押すと隠れる)。行のどこを押しても、まだ隠れている次の1つが見える
  function flip(el) {
    const open = el.classList.toggle('is-open');
    el.setAttribute('aria-expanded', String(open));
    if (open) el.removeAttribute('aria-label'); else el.setAttribute('aria-label', '隠れています。押すと見えます');
    const li = el.closest('li');
    li.classList.toggle('is-seen', !li.querySelector('.pt-hide:not(.is-open)'));
  }
  // root の中の要点を、押して使えるようにする。onMark: 印が変わったとき
  function bindPoints(root, onMark) {
    root.addEventListener('click', (e) => {
      const li = e.target.closest('.pt-list li');
      if (!li) return;
      const star = e.target.closest('.pt-star');
      if (star) {
        const on = star.getAttribute('aria-pressed') !== 'true';
        Store.setPointMark(li.parentElement.dataset.unitPoints, li.dataset.pt, on);
        star.setAttribute('aria-pressed', String(on));
        star.textContent = on ? '★' : '☆';
        li.classList.toggle('is-marked', on);
        if (onMark) onMark();
        return;
      }
      const el = e.target.closest('.pt-hide') || li.querySelector('.pt-hide:not(.is-open)');
      if (el) flip(el);
    });
    root.addEventListener('keydown', (e) => {
      if ((e.key !== 'Enter' && e.key !== ' ') || !e.target.classList.contains('pt-hide')) return;
      e.preventDefault();
      flip(e.target);
    });
  }

  // 要点まとめ: 全ユニットのPOINTを、学習の順に分野ごとに並べる
  let pointQuery = '';
  let pointPart = 'all'; // 'all' | 'rank'(よく出る順)| 'weak'(つまずいた順)| 'marked'(見直しの印を付けたものだけ)| 分野
  let pointQuiz = false;
  const norm = (s) => String(s || '').normalize('NFKC').toLowerCase();
  // 分野(パート)と、そのユニット。「新しいテーマ」は、分野の並びの最後に1つのまとまりとして出す
  const groups = () => [...Order.parts(), { id: 'trend', name: '新しいテーマ' }];
  const unitsOf = (id) => (id === 'trend' ? [...Order.trendUnits(), ...Order.freshUnits()] : Order.unitsOfPart(id));
  const allUnits = () => groups().flatMap((p) => unitsOf(p.id));
  // いまある要点に付いている印の数(文を直した要点の古い印は、数えない)
  const markCount = () => allUnits().reduce((n, u) => {
    const marks = Store.pointMarks(u.id);
    return marks.length ? n + u.sections.flatMap((s) => s.points || []).filter((t) => marks.includes(pointId(t))).length : n;
  }, 0);

  function pointsHtml() {
    const parts = groups(), rank = pointPart === 'rank', weak = pointPart === 'weak';
    const q = norm(pointQuery).trim();
    const stars = markCount();
    if (pointPart === 'marked' && !stars) pointPart = 'all';
    let total = 0;
    const keep = (t, marks) => {
      const ok = (!q || norm(t).includes(q)) && (pointPart !== 'marked' || marks.includes(pointId(t)));
      if (ok) total++;
      return ok;
    };
    const blocks = rank ? Rank.html({ quiz: pointQuiz, keep, searching: !!q }) : weak ? Rank.weakHtml({ quiz: pointQuiz, keep }) : parts.filter((p) => pointPart === 'all' || pointPart === 'marked' || p.id === pointPart).map((p) => {
      const units = unitsOf(p.id).map((u) => {
        const list = unitPoints(u, pointQuiz, keep);
        if (!list) return '';
        return `
          <div class="pt-unit">
            <div class="pt-unit-head">
              <span class="pt-unit-title">${Store.isUnitCleared(u.id) ? '<span class="pt-done" title="完了">✓</span>' : ''}${esc(u.title)}</span>
              <button class="btn-mini pt-open" data-unit="${u.id}">教材 →</button>
            </div>
            ${list}
          </div>`;
      }).join('');
      return units ? `<section class="pt-part"><h3 class="fg-title" data-f="${p.id}">${esc(p.name)}</h3>${units}</section>` : '';
    }).join('');
    return `
      <p class="view-lead">${pointQuiz
        ? '色の付いたところを思い出してから押すと、答えが見えます。思い出せなかったものは ☆ を押しておくと、あとでそれだけを見直せます。'
        : rank ? '令和4〜7年の8回(640問)の出題を、教材の節に1問ずつ対応付けて、多く出た順に並べました。時間が限られているときは、上の段から見直しましょう。'
          : weak ? '間違えた問題の論点を、本番で点につながりやすい順に並べました(多くて30節)。解き直して正解が続くと、ここから消えます。'
            : '全ユニットの「POINT」を1か所にまとめました。読むだけより、「隠して思い出す」で確かめるほうが記憶に残ります。印刷して持ち歩くこともできます。'}</p>
      <div class="pt-tools">
        <button class="btn ${pointQuiz ? 'btn-primary' : 'btn-ghost'} fc-quiz-btn" id="pt-quiz" aria-pressed="${pointQuiz}">${pointQuiz ? '答えをすべて表示' : '隠して思い出す'}</button>
        <button class="btn btn-ghost" id="pt-print">印刷する</button>
        <input type="search" id="pt-search" class="search-input" placeholder="要点を絞り込む(例: RAID、SQL、稼働率)" value="${esc(pointQuery)}" aria-label="要点を絞り込む">
      </div>
      <div class="chip-row pt-chips">
        <button class="chip ${pointPart === 'all' ? 'is-active' : ''}" data-ppart="all">すべて</button>
        <button class="chip ${rank ? 'is-active' : ''}" data-ppart="rank">よく出る順</button>
        <button class="chip ${weak ? 'is-active' : ''}" data-ppart="weak">つまずいた順</button>
        <button class="chip pt-marked ${pointPart === 'marked' ? 'is-active' : ''}" data-ppart="marked"${stars ? '' : ' hidden'}>★ 見直す(<b>${stars}</b>)</button>
        ${parts.map((p) => `<button class="chip ${pointPart === p.id ? 'is-active' : ''}" data-ppart="${p.id}">${Field.label(p.id)}</button>`).join('')}
      </div>
      ${rank || (weak && !total) ? '' : `<p class="pt-count">${total}個の要点</p>`}
      <div class="pt-body">${blocks || '<p class="chart-empty">見つかりませんでした。別の言葉で絞り込んでみよう。</p>'}</div>`;
  }

  // イベントの割り当て(rerender: 自分の部分を描き直す関数)
  function bind(root, rerender) {
    root.querySelectorAll('[data-drill]').forEach((b) => b.addEventListener('click', () => {
      App.navigate('practice');
      Drill.render(b.dataset.drill);
    }));
    root.querySelectorAll('.pt-open').forEach((b) => b.addEventListener('click', () => Course.openLesson(b.dataset.unit, b.dataset.sec === undefined ? undefined : Number(b.dataset.sec))));
    root.querySelectorAll('[data-ppart]').forEach((b) => b.addEventListener('click', () => { pointPart = b.dataset.ppart; Rank.reset(); rerender(); }));
    Rank.bind(root, rerender);
    root.querySelectorAll('[data-fpart]').forEach((b) => b.addEventListener('click', () => { formulaPart = b.dataset.fpart; rerender(); }));
    root.querySelectorAll('.fc-reveal').forEach((b) => b.addEventListener('click', () => b.closest('.formula-card').classList.add('is-open')));
    const quiz = root.querySelector('#fc-quiz');
    if (quiz) quiz.addEventListener('click', () => { formulaQuiz = !formulaQuiz; rerender(); });
    const hide = root.querySelector('#pt-quiz');
    if (hide) hide.addEventListener('click', () => { pointQuiz = !pointQuiz; rerender(); });
    const body = root.querySelector('.pt-body');
    if (body) bindPoints(body, () => {
      const chip = root.querySelector('.pt-marked'), n = markCount();
      chip.hidden = !n && pointPart !== 'marked';
      chip.querySelector('b').textContent = n;
    });
    const search = root.querySelector('#pt-search');
    if (search) {
      let t = null;
      search.addEventListener('input', () => {
        clearTimeout(t);
        t = setTimeout(() => { pointQuery = search.value; rerender(); const s2 = document.getElementById('pt-search'); if (s2) { s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); } }, 200);
      });
    }
    // スマホでは分野のボタンが横に流れるので、選んでいるボタンが見える位置にしておく
    const chips = root.querySelector('.pt-chips'), on = chips && chips.querySelector('.is-active');
    if (on) chips.scrollLeft = on.offsetLeft - chips.offsetLeft - 70;
    const pr = root.querySelector('#pt-print');
    if (pr) pr.addEventListener('click', () => { root.querySelectorAll('.rk-old').forEach((d) => { d.open = true; }); window.print(); });
  }

  // 並べ方を指定して開く(場所(URL)や、今日のメニュー・成績から)。by: 'rank'(よく出る順)/ 'weak'(つまずいた順)/ なし。
  // quiz: 隠して思い出す(今日のメニューから)。
  // 教材を見てから戻ったときは、見ていた段のまま。今日のメニューからは、まだ見直していない段から始める
  const ORDERS = ['rank', 'weak'];
  const orderBy = () => (ORDERS.includes(pointPart) ? pointPart : '');
  function openBy(by, quiz) {
    if (!ORDERS.includes(by)) { if (orderBy()) pointPart = 'all'; return; }
    if (quiz || orderBy() !== by) { pointQuery = ''; Rank.reset(); }
    if (quiz) pointQuiz = true;
    pointPart = by;
  }

  return { FORMULAS, formulasHtml, pointsHtml, bind, cut, pointId, sectionPoints, unitPoints, bindPoints, orderBy, openBy };
})();
