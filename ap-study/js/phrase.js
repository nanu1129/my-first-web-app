// 言葉の途中で折り返さないようにする(iPhone・iPad の Safari や Firefox のため)。
// Chrome などは CSS の word-break: auto-phrase で、文節の切れ目で折り返せる。使えないブラウザでは、画面に出た文章を
// 文節に分けて切れ目に <wbr> を入れ、それ以外では折り返さない(style.css の .has-phrases)。文字そのものは変えない。
// 単語に分けるのはブラウザの機能(Intl.Segmenter)。それも使えないときは何もしない(いままでどおりの表示)
const Phrase = (() => {
  const LONG = 9;  // 漢字の言葉が続くとき、ここまでは「情報処理技術者」のようにひとまとまりにする(文字数)
  const KATA_LONG = 14; // カタカナだけが続くときは、もう少し長くまとめる(「エッジコンピューティング」)
  const ROW = 12;  // 文節がここまで長くなったら、「〜と / いいます」のような、補助の言葉の前でも折り返せるようにする
  const SKIP = 'table, pre, code, textarea, input, select, svg, script, style, .no-phrase';
  // 前の言葉にくっつける言葉: 助詞、助動詞、「する」「いる」などの補助の言葉、接尾語
  const TAIL = new Set(('が の を に は と も で や へ か な ね よ わ さ ぞ から まで より など ので のに のみ けど けれど だけ ほど くらい ぐらい しか さえ こそ ばかり って て ば たり ながら つつ とも には でも '
    + 'では とは への での からの までの として について によって による における ごと ずつ ものの です ですが ます でし まし ましょ ましょう でしょ でしょう ませ ん だ だっ た である であり た なら ない なく なかっ なけれ なき ぬ ず '
    + 'れる られ られる れ せる させ させる せ う よう そう らしい みたい たい たく たかっ べき まい にくい にくく やすい やすく する し した して しない すれ しろ され される せよ でき いる い いた いて いない いれ おく おき おい しまう しまっ しまい '
    + 'いく いっ くる き くれ ください くださ いい いう こと もの ため とき ところ わけ はず つもり まま うち 的 性 化 型 式 用 者 系 上 下 中 内 外 間 時 後 前 先 毎 別 方 側 率 数 量 度 値 名 図 表 書 点 費 権 法 力 器 機 部 課 社 局 省 庁 '
    + '個 件 回 台 人 本 枚 問 分 秒 日 月 年 週 円 万 億 倍 割 種類 段階').split(' '));
  const OPEN = /^[「『((〔［【〈《“‘]+$/, CLOSE = /^[、。,.，．・:：;；!！?？…」』))〕］】〉》”’%%〜~ー]+$/;
  const SMALL = /^[ぁぃぅぇぉっゃゅょんァィゥェォッャュョンー]/, KATA = /^[ァ-ヶー]+$/;
  const KANA = /[ぁ-ん]$/, LATIN = /^[A-Za-z0-90-9.,+\-−/_#&]+$/, HAS_JA = /[ぁ-んァ-ヶ一-龠々]/;

  let seg = null;
  const cache = new Map();
  // 文章の中の、折り返してよい位置(文字の番号)
  function spots(text) {
    const hit = cache.get(text);
    if (hit) return hit;
    const words = [...seg.segment(text)], out = [];
    let from = 0;
    words.forEach(({ segment: w, index }, i) => {
      if (i && breaks(words[i - 1].segment, w, index - from, i > 1 ? words[i - 2].segment : '')) { out.push(index); from = index; }
    });
    if (cache.size > 4000) cache.clear();
    cache.set(text, out);
    return out;
  }
  // 言葉 p と w の間で折り返してよいか。cur: いまの文節の、ここまでの長さ / pp: p の1つ前の言葉
  function breaks(p, w, cur, pp) {
    if (/\s$/.test(p) || /^\s/.test(w)) return false;          // 空白では、もともと折り返せる
    if (OPEN.test(p) || CLOSE.test(w) || SMALL.test(w)) return false; // かっこの内側、句読点や小さい字の前
    if (OPEN.test(w)) return true;
    if (CLOSE.test(p)) return !TAIL.has(w) || /[、。・]$/.test(p); // 「…」が のような、かっこの後ろの助詞は切らない
    if (LATIN.test(p) && LATIN.test(w)) return false;
    if (TAIL.has(w)) return cur >= ROW && w.length > 1 && KANA.test(p);
    if (LATIN.test(p)) return !/[0-90-9]$/.test(p) && cur >= LONG; // 「80問」「SQL文」は切らない
    if (KANA.test(p)) return p.length > 1 || TAIL.has(p) || KANA.test(pp); // 「使う / 記憶」。「お知らせ」の「お」の後ろは切らない
    if (KATA.test(p) && KATA.test(w)) return cur + w.length > KATA_LONG;
    return cur + w.length > LONG && !LATIN.test(w);            // 漢字やカタカナの言葉が続くところ
  }

  // ひと続きの文章(太字や色の付いた言葉をはさんでもよい)に、切れ目を入れる
  function mark(run) {
    const text = run.map((n) => n.data).join('');
    if (text.length < 4 || !HAS_JA.test(text)) return;
    const at = spots(text);
    let end = text.length, k = at.length - 1;
    for (let i = run.length - 1; i >= 0; i--) { // 後ろから入れる(前の位置がずれないように)
      const node = run[i], start = end - node.data.length;
      const fixed = node.parentElement.closest('.nb');
      for (; k >= 0 && at[k] >= start; k--) {
        if (at[k] === end || (fixed && at[k] > start)) continue;
        const rest = at[k] === start ? node : node.splitText(at[k] - start);
        rest.parentNode.insertBefore(document.createElement('wbr'), rest);
      }
      end = start;
    }
  }

  function applyIn(root) {
    if (root.nodeType === 3 ? !root.parentElement : root.nodeType !== 1) return;
    if ((root.nodeType === 3 ? root.parentElement : root).closest(SKIP)) return;
    const boxes = new Map(); // 要素 → 文章が流れ込む箱(インラインでない、いちばん近い親)
    const boxOf = (el) => {
      if (!boxes.has(el)) boxes.set(el, getComputedStyle(el).display === 'inline' && el.parentElement ? boxOf(el.parentElement) : el);
      return boxes.get(el);
    };
    const runs = [];
    let run = null, box = null;
    const add = (n) => {
      const b = boxOf(n.parentElement);
      if (!run || b !== box) { runs.push(run = []); box = b; }
      run.push(n);
    };
    if (root.nodeType === 3) add(root);
    else {
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
        (n) => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT));
      while (walk.nextNode()) {
        const n = walk.currentNode;
        if (n.nodeType === 3) add(n); else if (n.nodeName === 'BR') run = null;
      }
    }
    runs.forEach((r) => {
      const p = r[0].parentElement;
      if (/flex|grid/.test(getComputedStyle(p).display)) { // 横並びの箱にじかに置いた文字は、切れ目を入れるとばらばらに並ぶので、1つにくるむ
        if (r.length > 1 || r[0].data.trim().length <= ROW) return;
        const s = document.createElement('span');
        r[0].replaceWith(s);
        s.append(r[0]);
      }
      mark(r);
    });
  }

  // 画面に何かを出すたびに、その中の文章に切れ目を入れる(描く前に呼ばれるので、切れ目が動いて見えることはない)
  function start() {
    if (CSS.supports('word-break', 'auto-phrase') || typeof Intl === 'undefined' || !Intl.Segmenter) return;
    seg = new Intl.Segmenter('ja', { granularity: 'word' });
    document.documentElement.classList.add('has-phrases');
    applyIn(document.body);
    const watch = new MutationObserver((list) => {
      list.forEach((m) => m.addedNodes.forEach((n) => { if (n.isConnected && n.nodeName !== 'WBR') applyIn(n); }));
      watch.takeRecords(); // 自分で入れた分は、もう見なくてよい
    });
    watch.observe(document.body, { childList: true, subtree: true });
  }
  return { start };
})();
