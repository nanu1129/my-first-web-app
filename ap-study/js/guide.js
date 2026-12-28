// 本番ガイド: 申込みから結果までの流れ・持ち物・会場での流れ・画面の操作・時間の使い方を、1ページにまとめる。
// 内容は、IPAと、試験を行う会社(CBT-Solutions)の案内をもとにしている(2026年12月に確認)。変わることがあるので、公式のページへの道を必ず添える
const Guide = (() => {
  const $view = () => document.getElementById('view-exam');
  const CBT_URL = 'https://cbt-s.com/examinee/examination/ap_koudo_sc_r8cbt_kouki';
  const INFO_URL = 'https://www.ipa.go.jp/shiken/2026/ap_koudo_sc-cbt.html';
  const NEAR = 10; // 試験の何日前から、ホームに案内を出すか
  const DAY = 86400000;
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const wd = (d) => '日月火水木金土'[d.getDay()];
  const jp = (d) => `${d.getMonth() + 1}/${d.getDate()}(${wd(d)})`;
  const parse = (s) => new Date(`${s}T00:00:00`);

  // 持ち物。must: 忘れると受けられない
  const PACK = [
    { id: 'id', must: true, t: '本人確認書類の原本', d: '運転免許証・マイナンバーカード・パスポートなど、顔写真つきで、有効期限内のもの。コピーやスマホの画像では受けられません。' },
    { id: 'when', t: '予約した会場・日時の控え', d: '受験票は送られてきません。予約の内容を、紙やスマホで見られるようにしておきます。' },
    { id: 'small', t: 'ハンカチ・ポケットティッシュ・目薬', d: '使うものだけ。机の上に置けます。' },
    { id: 'water', t: '水(ペットボトル1本)', d: '色のついていない水で、1,000mlまで。ラベルをはがしておきます。お茶やジュースは机に置けません。' },
  ];
  const LOCKER = 'スマホ・腕時計・筆記用具・参考書・自分のメモ用紙は、席に持ち込めません。会場のロッカーなどに入れます。';

  const DAY_STEPS = [
    ['家を出る前', '本人確認書類を、もう一度確かめる。', '書類がないと、受付で断られます。'],
    ['開始の30分前', '会場の近くに着き、トイレを済ませる。', '始まってから席を立つと、そのぶん解く時間が減ります。'],
    ['開始の15分前まで', '受付をする。', '本人確認書類を見せ、荷物を預けます。ログインの紙・メモ用紙1枚・ボールペンを受け取ります。'],
    ['席に着いたら', '画面の説明を見て、電卓とメモを一度開いてみる。', '試験の時計が動き出す前に、ボタンの場所と文字の大きさを確かめておきます。'],
    ['試験中', '遅れて始めても、終わりの時刻は延びない。', '分からない問題も、何か答えを入れておきます。まちがえても点は引かれません。'],
  ];

  // 画面でできること・できないこと
  const SCREEN = {
    can: [
      '<b>電卓</b>: 画面のボタンで開きます。小・中・大の3つの大きさがあり、見出しをつかんで動かせます',
      '<b>メモ</b>: 画面にもメモを書けます。図や表の写しは、配られた紙のほうが速く書けます',
      '<b>見直し</b>: 答えはいつでも変えられ、前の問題にも戻れます',
      '<b>科目B</b>: はじめに、解く問題を選ぶ画面が出ます(問1は、はじめから選ばれています)',
      '<b>科目B</b>: 自分で打った文章は、コピーして貼り付けられます',
    ],
    cant: [
      '問題文に、線を引いたり書き込んだりすること',
      '問題文をコピーして、答えに貼り付けること(人名や機器名も、自分で打ちます)',
      '自分の紙・ペン・電卓を使うこと(メモ用紙は、配られる1枚だけ)',
    ],
  };

  // 時間の使い方。[分, 見出し, 説明]
  const TIME = [
    { name: '科目A', sum: '80問・150分(1問 約1分50秒)', rows: [
      [80, '1周目', '用語や知識の問題を、先に全部片づける。迷ったら1分で「後で見直す」の印を付けて、次へ'],
      [50, '2周目', '印を付けた計算問題と、迷った問題。計算は1問3分まで'],
      [20, '3周目', '答えていない問題がないかを、一覧で確かめる。自信のない問題を読み直す'],
    ] },
    { name: '科目B', sum: '5問・150分(1問 30分)', rows: [
      [5, '選ぶ', '問1のほかに、解く4問を決める。準備した分野でも、設問を先に見て、書けそうかを確かめる'],
      [135, '解く', '1問27分で5問。設問を先に読んでから本文へ。25分で手が止まったら、分かるところだけ書いて次へ'],
      [10, '見直す', '字数・単位・書きもらしを確かめる'],
    ] },
  ];
  const TIPS = [
    ['紙は1枚だけ', '計算には問題の番号を付けて、小さく書きます。科目Bでは、何度も見返すもの(IPアドレス・金額・登場人物と役割)だけを写します。'],
    ['電卓は、かけ算から先に', '2 + 3 × 4 を、書いてある順に打つと 20 になる電卓もあります。3 × 4 を先に打てば、どの電卓でも 14 です。'],
    ['けた数の少ない計算は手で', '画面の電卓は、開いて打つのに少し時間がかかります。0.9 × 0.9 くらいは、暗算か紙のほうが速く終わります。'],
    ['前の日は、いつもの復習だけ', '新しい範囲には手を付けず、要点と、取り違えやすい用語だけを見ます。脱ぎ着しやすい服と、会場までの行き方を決めて、早めに寝ます。'],
  ];

  const packed = () => Store.pref('pack', {}) || {};

  // 申込みから結果まで。日程が分かっている回のときだけ、日付を出す
  function timeline() {
    const sc = Plan.scheduleOf(Plan.examDate());
    const today = new Date(new Date().setHours(0, 0, 0, 0));
    const a = parse(Plan.examDate()), b = parse(Plan.examBDate());
    const range = (r) => `${jp(parse(r[0]))}〜${jp(parse(r[1]))}`;
    const steps = [
      { t: '申込み', when: sc ? range(sc.apply) : '', end: sc && parse(sc.apply[1]),
        d: `IPAのページから、インターネットで申し込みます。${sc && sc.last ? '1月27日は10時から、2月16日は17時までです。' : ''}会場と日時は、席が空いていれば、受けたい日の3日前まで予約できます。早く申し込むほど、希望の日を選べます。` },
      { t: '科目A', when: sc ? `${range(sc.a)}のうち1日` : '', end: a, mine: jp(a), d: '80問・150分。4つの中から1つを選びます。' },
      { t: '科目B', when: sc ? `${range(sc.b)}のうち1日` : '', end: b, mine: jp(b), d: '科目Aとは別の日に受けます。5問・150分。長い文を読んで、答えをキーボードで打ちます。' },
      { t: '結果', when: sc && sc.last ? '2027年5月の予定' : '', d: '申込みで使うマイページで確かめます。' },
    ];
    let now = false;
    return steps.map((x) => {
      const past = x.end && x.end < today;
      const cur = !past && !now;
      if (cur) now = true;
      return `<li class="${past ? 'is-past' : cur ? 'is-now' : ''}"><p class="gd-t"><b>${x.t}</b>${x.when ? `<span>${x.when}</span>` : ''}</p>
        <p>${x.d}${x.mine ? `<br><span class="gd-mine">あなたの予定: ${x.mine}</span>` : ''}</p></li>`;
    }).join('');
  }

  function packHtml() {
    const on = packed();
    return `<p class="gd-count">${PACK.filter((x) => on[x.id]).length} / ${PACK.length} 用意できた</p>
      <ul class="gd-pack">${PACK.map((x) => `<li><label class="${on[x.id] ? 'is-on' : ''}"><input type="checkbox" data-pack="${x.id}" ${on[x.id] ? 'checked' : ''}>
        <span><b>${x.t}</b>${x.must ? '<em>必ず</em>' : ''}<small>${x.d}</small></span></label></li>`).join('')}</ul>
      <p class="gd-note">${LOCKER}</p>`;
  }

  const timeHtml = (x) => {
    const sum = x.rows.reduce((n, r) => n + r[0], 0);
    return `<div class="gd-time"><p class="gd-t"><b>${x.name}</b><span>${x.sum}</span></p>
      <div class="gd-bar" aria-hidden="true">${x.rows.map(([m, t], i) => `<i class="s${i}" style="flex-grow:${m}"></i>`).join('')}</div>
      <ol>${x.rows.map(([m, t, d], i) => `<li><i class="s${i}" aria-hidden="true"></i><b>${t}<small>${m}分</small></b><span>${d}</span></li>`).join('')}</ol>
      <p class="gd-sum">合わせて${sum}分</p></div>`;
  };

  function open() {
    Nav.at('exam/guide', '本番ガイド');
    $view().innerHTML = `
      <div class="crumb"><button data-back>模擬試験</button> › 本番ガイド</div>
      <h2 class="view-title">本番ガイド</h2>
      <p class="view-lead">申込みから結果までの流れと、当日の持ち物・画面の操作・時間の使い方です。</p>
      <div class="gd">
        <section class="gd-card"><h3>申込みから結果まで</h3><ol class="gd-steps">${timeline()}</ol></section>
        <section class="gd-card"><h3>持ち物</h3><div id="gd-pack">${packHtml()}</div></section>
        <section class="gd-card"><h3>当日の流れ</h3><ol class="gd-day">${DAY_STEPS.map(([w, t, d]) => `<li><span class="gd-when">${w}</span><p><b>${t}</b>${d}</p></li>`).join('')}</ol></section>
        <section class="gd-card"><h3>画面の操作</h3>
          <p class="gd-h ok">できること</p><ul class="gd-list ok">${SCREEN.can.map((x) => `<li>${x}</li>`).join('')}</ul>
          <p class="gd-h ng">できないこと</p><ul class="gd-list ng">${SCREEN.cant.map((x) => `<li>${x}</li>`).join('')}</ul>
          <p class="gd-note">マナビットの模試でも、電卓・メモ・見直しの印・問題の一覧を使えます。見た目やボタンの場所は、本番と少し違います。本番の画面は、<a href="${CBT_URL}" target="_blank" rel="noopener">試験を行う会社のページ</a>の説明で確かめておきましょう。</p>
          <p class="gd-act"><button class="btn-mini" data-go-exam>模試で練習する →</button></p></section>
        <section class="gd-card is-wide"><h3>時間の使い方</h3><div class="gd-times">${TIME.map(timeHtml).join('')}</div></section>
        <section class="gd-card is-wide"><h3>点を落とさないコツ</h3><dl class="gd-tips">${TIPS.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl>
          <p class="gd-act"><button class="btn-mini" data-go-weak>つまずいた論点の要点を見る →</button></p></section>
      </div>
      <p class="gd-src">2026年12月に確かめた内容です。変わることがあるので、申込みの前と受験の前の日に、公式の案内(<a href="${INFO_URL}" target="_blank" rel="noopener">IPA</a>・<a href="${CBT_URL}" target="_blank" rel="noopener">CBT-Solutions</a>)を必ず確かめてください。</p>`;
    $view().querySelector('[data-back]').addEventListener('click', () => App.navigate('exam'));
    $view().querySelector('[data-go-exam]').addEventListener('click', () => App.navigate('exam'));
    $view().querySelector('[data-go-weak]').addEventListener('click', () => { Cards.open('points', 'weak'); App.show('cards'); });
    document.getElementById('gd-pack').addEventListener('change', (e) => {
      const on = packed();
      Store.setPref('pack', Object.assign({}, on, { [e.target.dataset.pack]: e.target.checked }));
      const at = e.target.dataset.pack;
      document.getElementById('gd-pack').innerHTML = packHtml();
      document.querySelector(`[data-pack="${at}"]`).focus({ preventScroll: true });
    });
    App.show('exam');
  }

  const left = () => PACK.filter((x) => !packed()[x.id]).length;
  const ready = () => !left(); // 持ち物がそろった
  // ホームに出す1行。科目A・科目Bの日が近づいたら出す(前日と当日は、今日のメニューの先頭に入る)
  function nearHtml(p) {
    if (p.stage === 'done' || p.daysLeft > NEAR || p.daysLeft <= 1) return '';
    return `<button class="near-line" data-guide><b>試験まであと${p.daysLeft}日</b><span>${left() ? `持ち物(あと${left()}つ)と、当日の流れを確かめる` : '当日の流れと、時間の使い方を確かめる'} →</span></button>`;
  }

  if (typeof document !== 'undefined') document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-guide]')) open(); });
  return { open, nearHtml, ready, TIME, PACK, NEAR };
})();
