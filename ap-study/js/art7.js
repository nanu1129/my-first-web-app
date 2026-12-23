// 図解データ(「新しいテーマ」の教材の図)
(() => {
  const { C, svg, txt, box, arrow } = ArtKit;
  const line = (x1, y1, x2, y2, o = {}) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${o.col || C.ink3}"
    stroke-width="${o.sw || 2}" ${o.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
  const path = (d, o = {}) => `<path d="${d}" fill="${o.fill || 'none'}" stroke="${o.col || C.ink3}" stroke-width="${o.sw || 2}"
    stroke-linejoin="round" stroke-linecap="round" ${o.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
  const dot = (x, y, r, col, o = {}) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${o.fill || col}" stroke="${o.stroke || col}" stroke-width="2"/>`;
  const person = (x, y, col = C.ink2) => dot(x, y, 7, col) + path(`M${x - 12} ${y + 24} q0 -14 12 -14 t12 14 z`, { col, fill: col, sw: 1 });
  const title = (t, col = C.ink) => txt(280, 18, t, { fs: 13.5, w: 800, col });

  // ---- RAGとファインチューニング ----
  {
    const plain = () => {
      let s = title('そのまま聞く');
      s += box(20, 96, 120, 54, '質問\n「うちの規則は?」', { fs: 11.5 });
      s += arrow(142, 123, 208, 123);
      s += box(212, 86, 130, 74, '生成AIの\nモデル', { fs: 14, fill: C.accSoft, stroke: C.acc });
      s += arrow(344, 123, 410, 123);
      s += box(414, 92, 130, 62, 'もっともらしい\n間違った答え', { fs: 13, fill: C.ngSoft, stroke: C.ng, col: C.ng });
      s += txt(280, 196, '会社の中の資料は、学習していない', { fs: 12.5, w: 700, col: C.ink2 });
      return svg(222, s);
    };
    const rag = () => {
      let s = title('RAG: 資料を探して、いっしょに渡す');
      s += box(14, 128, 88, 50, '質問');
      s += box(166, 38, 140, 44, '会社の資料', { fill: C.goldSoft, stroke: C.gold });
      s += arrow(60, 126, 162, 62, { col: C.gold, label: '①探す', dx: -26, dy: -6 });
      s += arrow(236, 84, 236, 116, { col: C.gold, label: '②見つけた内容', dx: 58, dy: 0 });
      s += box(160, 120, 152, 66, '指示文\n質問 + 見つけた内容', { fs: 12, fill: C.surf, stroke: C.gold });
      s += arrow(104, 153, 156, 153);
      s += arrow(314, 153, 344, 153);
      s += box(348, 116, 88, 74, '生成AIの\nモデル', { fs: 13, fill: C.accSoft, stroke: C.acc });
      s += arrow(438, 153, 466, 153);
      s += box(470, 122, 78, 62, '資料に\n合う答え', { fs: 12.5, fill: C.okSoft, stroke: C.ok, col: C.ok });
      s += txt(392, 208, 'モデルは変えない', { fs: 12, w: 800, col: C.acc });
      return svg(222, s);
    };
    const ft = () => {
      let s = title('ファインチューニング: モデルを追加で鍛える');
      s += box(20, 44, 150, 54, '目的に合わせた\n少量のデータ', { fs: 12.5, fill: C.goldSoft, stroke: C.gold });
      s += arrow(172, 71, 214, 71, { col: C.gold });
      s += box(218, 40, 150, 62, '追加で学習させる', { fs: 13, stroke: C.gold });
      s += arrow(293, 104, 293, 134, { col: C.acc });
      s += box(20, 146, 88, 50, '質問');
      s += arrow(110, 171, 214, 171);
      s += box(218, 138, 150, 66, '調整された\nモデル', { fs: 14, fill: C.accSoft, stroke: C.acc });
      s += arrow(370, 171, 412, 171);
      s += box(416, 140, 130, 62, '専門の言葉や\n書き方に強い答え', { fs: 12, fill: C.okSoft, stroke: C.ok, col: C.ok });
      s += txt(462, 71, 'モデルそのものが変わる', { fs: 12, w: 800, col: C.acc });
      return svg(222, s);
    };
    AP.art['ragflow'] = {
      frames: [
        { svg: plain(), cap: 'ステップ1: モデルは、事前に学習したことしか知らない。会社の中の資料のことを聞くと、事実と違う答えを、もっともらしく作ってしまうことがある(ハルシネーション)。' },
        { svg: rag(), cap: 'ステップ2: RAGでは、質問に関係する資料を先に探し、その内容を指示文に付けて渡す。モデルは変えないので、資料を入れ替えるだけで、最新の情報に対応できる。' },
        { svg: ft(), cap: 'ステップ3: ファインチューニングでは、少量のデータを追加で学習させて、モデルそのものを調整する。専門の言葉や、決まった書き方に強くなる。' },
      ],
    };
  }

  // ---- ROC曲線とAUC ----
  {
    const X = 96, Y = 236, W = 220, H = 196; // 原点と軸の長さ
    const good = `M${X} ${Y} C${X + 5} ${Y - 146} ${X + 60} ${Y - H + 8} ${X + W} ${Y - H}`;
    const axes = () => line(X, Y, X + W + 8, Y, { col: C.ink3, sw: 1.6 }) + line(X, Y, X, Y - H - 8, { col: C.ink3, sw: 1.6 })
      + txt(X, Y + 14, '0', { fs: 11 }) + txt(X + W, Y + 14, '1', { fs: 11 }) + txt(X - 12, Y - H, '1', { fs: 11 })
      + txt(X + W / 2, Y + 30, '偽陽性率(間違えて疑った割合)', { fs: 11.5, w: 700, col: C.ink2 })
      + txt(X - 6, 18, '真陽性率(見つけた割合)', { fs: 11.5, w: 700, col: C.ink2 });
    const num = (x, y, n) => dot(x, y, 10, C.gold, { fill: C.goldSoft }) + txt(x, y + 0.5, n, { fs: 12, w: 800, col: C.gold });
    const f1 = () => {
      let s = axes() + path(good, { col: C.acc, sw: 3 });
      s += num(110, 145, '1') + num(148, 86, '2') + num(232, 49, '3');
      s += txt(346, 66, '① よほど怪しいときだけ', { a: 'start', fs: 12.5, w: 800, col: C.ink });
      s += txt(362, 84, '見逃しが多い', { a: 'start', fs: 12 });
      s += txt(346, 118, '② ほどほど', { a: 'start', fs: 12.5, w: 800, col: C.ink });
      s += txt(346, 152, '③ 少しでも怪しければ', { a: 'start', fs: 12.5, w: 800, col: C.ink });
      s += txt(362, 170, '疑いすぎが多い', { a: 'start', fs: 12 });
      s += txt(346, 206, '判定の基準を変えた点を', { a: 'start', fs: 12 });
      s += txt(346, 223, '結んだ線が、ROC曲線', { a: 'start', fs: 12 });
      return svg(276, s);
    };
    const f2 = () => {
      let s = path(`${good} L${X + W} ${Y} Z`, { col: 'none', fill: C.accSoft, sw: 0 });
      s += axes() + path(good, { col: C.acc, sw: 3 }) + line(X, Y, X + W, Y - H, { col: C.ink3, dash: true });
      s += txt(238, 188, 'AUC', { fs: 15, w: 800, col: C.acc }) + txt(238, 206, '(曲線の下の面積)', { fs: 11, col: C.ink2 });
      s += arrow(160, 128, 126, 84, { col: C.ok, sw: 2.4 });
      s += txt(346, 58, '良いモデル', { a: 'start', fs: 13, w: 800, col: C.acc });
      s += txt(346, 76, '左上に近づき、AUCは1に近い', { a: 'start', fs: 12 });
      s += line(346, 122, 378, 122, { col: C.ink3, dash: true });
      s += txt(384, 122, 'でたらめな判定', { a: 'start', fs: 13, w: 800, col: C.ink2 });
      s += txt(346, 140, 'ななめの線になり、AUCは0.5', { a: 'start', fs: 12 });
      return svg(276, s);
    };
    AP.art['roc'] = {
      frames: [
        { svg: f1(), cap: 'ステップ1: 「どこから陽性とするか」の基準を変えると、見つけた割合と、間違えて疑った割合が、いっしょに動く。その点を結んだ線がROC曲線。' },
        { svg: f2(), cap: 'ステップ2: 左上に近い曲線ほど、間違えて疑うことが少ないのによく見つける、良いモデル。曲線の下の面積(AUC)が、1に近いほど良い。' },
      ],
    };
  }

  // ---- チャタリング ----
  {
    const X0 = 118, X1 = 544;
    const wave = (y, pts) => { // pts: [x, 0|1] の変わり目
      let d = `M${X0} ${y}`, v = 0;
      pts.forEach(([x, nv]) => { d += ` L${x} ${y - v * 30} L${x} ${y - nv * 30}`; v = nv; });
      return d + ` L${X1} ${y - v * 30}`;
    };
    const press = [[200, 1], [450, 0]];
    const bounce = [[200, 1], [210, 0], [218, 1], [228, 0], [237, 1], [246, 0], [254, 1], [450, 0]];
    const head = (y, a, b) => txt(12, y - 22, a, { a: 'start', fs: 12.5, w: 800, col: C.ink }) + (b ? txt(12, y - 6, b, { a: 'start', fs: 11, col: C.ink3 }) : '');
    const f1 = () => {
      let s = head(66, '指の動き', '押す → 離す') + path(wave(66, press), { col: C.ink2 });
      s += head(136, '接点の信号', '細かく跳ねる') + path(wave(136, bounce), { col: C.ng, sw: 2.4 });
      [[200, 1], [218, 2], [237, 3], [254, 4]].forEach(([x, k]) => { s += txt(x + (k === 4 ? 6 : 1), 152, k, { fs: 11.5, w: 800, col: C.ng }); });
      s += txt(330, 184, '1回しか押していないのに、4回と数えてしまう', { fs: 13, w: 800, col: C.ng });
      return svg(204, s);
    };
    const f2 = () => {
      let s = head(66, '接点の信号', '細かく跳ねる') + path(wave(66, bounce), { col: C.ink3 });
      s += head(120, '間をおいて読む', '');
      [[150, 0], [190, 0], [232, 0], [272, 1], [312, 1], [352, 1], [392, 1], [432, 1], [472, 0], [512, 0]].forEach(([x, v]) => {
        s += line(x, 40, x, 90, { col: C.line, sw: 1.2, dash: true });
        s += dot(x, 100, 10, v ? C.acc : C.line, { fill: v ? C.accSoft : C.s2 }) + txt(x, 100.5, v, { fs: 11.5, w: 800, col: v ? C.acc : C.ink3 });
      });
      s += path('M262 116 L262 122 L362 122 L362 116', { col: C.ok }) + txt(312, 134, '3回続けて1', { fs: 11.5, w: 800, col: C.ok });
      s += head(186, '決めた値', '1回だけ変わる') + path(wave(186, [[352, 1]]), { col: C.ok, sw: 2.6 });
      s += txt(440, 174, '「押された」', { fs: 12.5, w: 800, col: C.ok });
      return svg(204, s);
    };
    AP.art['chattering'] = {
      frames: [
        { svg: f1(), cap: 'ステップ1: 金属の接点は、押した瞬間に細かく跳ねる。信号が0から1へ何度も変わるので、そのまま数えると、押した回数を間違える。' },
        { svg: f2(), cap: 'ステップ2: 少し間をおいて読み、何回か続けて同じ値になったら「押された」と決める。跳ねている間の値に、だまされなくなる。' },
      ],
    };
  }

  // ---- 空きメモリの選び方 ----
  {
    const segs = [['used', 24], ['free', 50], ['used', 24], ['free', 120], ['used', 24], ['free', 80], ['used', 24], ['free', 194]];
    const size = [50, 120, 80, 200];
    function frame(pick, name, note, rest) {
      let s = title(name), x = 8, k = 0, px = 0;
      const y = 104, h = 54;
      segs.forEach(([kind, w]) => {
        if (kind === 'used') s += box(x, y, w, h, '', { r: 0, fill: C.line });
        else {
          const cap = size[k], ok = cap >= 75, sel = k === pick;
          s += box(x, y, w, h, sel ? '' : String(cap), { r: 0, fs: 14, fill: C.surf, stroke: ok ? C.acc : C.line, col: ok ? C.ink : C.ink3 });
          if (sel) {
            s += box(x, y, 75, h, '75', { r: 0, fs: 14, fill: C.okSoft, stroke: C.ok, col: C.ok });
            if (w - 75 > 30) s += txt(x + 75 + (w - 75) / 2, y + h / 2, `残り${rest}`, { fs: 11.5, w: 700, col: C.ink2 });
            px = x + 37;
          }
          s += txt(x + w / 2, y + h + 14, ok ? (sel ? `空き ${cap}` : '入る') : '入らない', { fs: 11, w: sel ? 800 : 500, col: sel ? C.ok : C.ink3 });
          k++;
        }
        x += w;
      });
      s += box(px - 60, 36, 120, 30, '75 がほしい', { fs: 12.5, fill: C.goldSoft, stroke: C.gold });
      s += arrow(px, 68, px, 101, { col: C.ok, sw: 2.4 });
      s += txt(280, 200, note, { fs: 12.5, w: 700, col: C.ink2 });
      return svg(216, s);
    }
    AP.art['memfit'] = {
      frames: [
        { svg: frame(1, 'ファーストフィット(最初適合)', '先頭から見て、最初に入ったところ', 45), cap: 'ファーストフィット: 先頭の50には入らないので、次の120を使う。最初に見つかったところで決めるので、探す時間が短い。' },
        { svg: frame(2, 'ベストフィット(最適適合)', '入るうちで、いちばん小さいところ(残りは5だけ)', 5), cap: 'ベストフィット: 入る領域は120・80・200。そのうち、いちばん小さい80を使う。残りの5は小さすぎて、使い道がなくなりやすい。' },
        { svg: frame(3, 'ワーストフィット(最悪適合)', 'いちばん大きいところ(残りも大きい)', 125), cap: 'ワーストフィット: いちばん大きい200を使う。残りが125もあるので、次に使いやすい。その代わり、大きな空きが先になくなる。' },
      ],
    };
  }

  // ---- ストレージの種類 ----
  {
    const cols = [14, 200, 386], W = 160;
    const f1 = () => {
      let s = '';
      [['ブロック', 'かたまりの番号で', 'データベース・OS'], ['ファイル', 'フォルダと名前で', 'みんなで共有'], ['オブジェクト', 'IDを指定して、HTTPで', '写真・動画・ログ']].forEach(([a, b, c], i) => {
        const x = cols[i];
        s += box(x, 8, W, 232, '', { fill: C.s2 });
        s += txt(x + W / 2, 28, a, { fs: 14.5, w: 800, col: C.acc });
        s += txt(x + W / 2, 184, b, { fs: 11.5, col: C.ink2 });
        s += box(x + 10, 202, W - 20, 28, c, { fs: 12, fill: C.okSoft, stroke: C.ok, col: C.ok });
      });
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) s += box(cols[0] + 16 + c * 33, 54 + r * 37, 29, 32, String(r * 4 + c + 1), { r: 3, fs: 12, col: C.ink2 });
      const fx = cols[1];
      s += box(fx + 14, 50, 62, 26, '営業部', { fs: 11.5, fill: C.goldSoft, stroke: C.gold });
      s += path(`M${fx + 30} 76 V153 M${fx + 30} 96 H${fx + 46} M${fx + 30} 153 H${fx + 46}`, { col: C.ink3, sw: 1.6 });
      s += box(fx + 48, 84, 62, 24, '4月', { fs: 11.5, fill: C.goldSoft, stroke: C.gold });
      s += path(`M${fx + 58} 108 V124 H${fx + 66}`, { col: C.ink3, sw: 1.6 });
      s += box(fx + 68, 113, 82, 22, '見積.xlsx', { fs: 11, r: 3 });
      s += box(fx + 48, 142, 82, 22, '名簿.xlsx', { fs: 11, r: 3 });
      const ox = cols[2];
      [['ID a7f3', '写真・京都'], ['ID b912', '動画・運動会'], ['ID c045', 'ログ・12月']].forEach(([id, m], r) => {
        s += box(ox + 12, 48 + r * 41, W - 24, 36, '', { r: 6, fill: C.surf, stroke: C.acc });
        s += txt(ox + 38, 66 + r * 41, id, { fs: 11, w: 800, col: C.acc });
        s += txt(ox + 106, 66 + r * 41, m, { fs: 11, col: C.ink2 });
      });
      return svg(248, s);
    };
    const f2 = () => {
      let s = '';
      const sv = (x, y, t = 'サーバ') => box(x, y, 62, 32, t, { fs: 11.5 });
      const st = (x, y, w, t) => box(x, y, w, 40, t, { fs: 12, fill: C.goldSoft, stroke: C.gold });
      [['DAS', '1台に直接つなぐ', 'ほかのサーバは使えない'], ['NAS', 'ふつうのLANにつなぐ', 'ファイルの単位で共有'], ['SAN', '専用のネットワーク', 'ブロックの単位で速い']].forEach(([a, b, c], i) => {
        const x = cols[i];
        s += box(x, 8, W, 232, '', { fill: C.s2 });
        s += txt(x + W / 2, 28, a, { fs: 15, w: 800, col: C.acc }) + txt(x + W / 2, 206, b, { fs: 12, w: 700, col: C.ink }) + txt(x + W / 2, 225, c, { fs: 11.5, col: C.ink2 });
      });
      s += sv(cols[0] + 49, 52) + line(cols[0] + 80, 84, cols[0] + 80, 142) + st(cols[0] + 35, 142, 90, 'ディスク');
      [1, 2].forEach((i) => {
        const x = cols[i];
        s += sv(x + 14, 52) + sv(x + 84, 52);
        s += line(x + 45, 84, x + 45, 104) + line(x + 115, 84, x + 115, 104) + line(x + 80, 128, x + 80, 142);
        s += box(x + 10, 104, W - 20, 24, i === 1 ? 'LAN(みんなと同じ道)' : 'SAN(専用の道)', { fs: 11, r: 12, fill: i === 1 ? C.surf : C.accSoft, stroke: i === 1 ? C.ink3 : C.acc });
        s += st(x + 30, 142, 100, i === 1 ? 'NAS' : 'ディスク装置');
      });
      return svg(248, s);
    };
    AP.art['storage'] = {
      frames: [
        { svg: f1(), cap: '保存のしかた: ブロックは番号の付いたかたまり、ファイルはフォルダの階層、オブジェクトは「IDと説明の付いた、まとまり」で扱う。' },
        { svg: f2(), cap: 'つなぎ方: DASは1台に直接、NASはふつうのLAN、SANはストレージ専用のネットワークでつなぐ。NASとSANは、並び方の文字が逆なので注意。' },
      ],
    };
  }

  // ---- Webページの部品 ----
  {
    const win = (x, y, w, h) => box(x, y, w, h, '', { r: 10, fill: C.surf, stroke: C.ink3 });
    const burger = (x, y, col) => [0, 6, 12].map((d) => line(x, y + d, x + 18, y + d, { col, sw: 2.6 })).join('');
    const card = (x, y, w, h, t) => box(x, y, w, h, t, { fs: 11, r: 5, fill: C.accSoft, stroke: C.acc, w: 600 });
    const f1 = () => {
      let s = win(14, 24, 340, 200);
      s += txt(48, 44, 'マナブ', { fs: 13, w: 800, col: C.ink });
      ['教材', '問題', '成績'].forEach((t, i) => { s += txt(214 + i * 50, 44, t, { fs: 12, w: 700, col: C.ink2 }); });
      s += line(14, 60, 354, 60, { col: C.line, sw: 1.4 });
      s += box(24, 68, 190, 24, 'ホーム > 教材 > ネットワーク', { fs: 11, r: 5, fill: C.goldSoft, stroke: C.gold });
      s += txt(262, 80, '← パンくず', { fs: 12, w: 800, col: C.gold });
      ['記事1', '記事2', '記事3'].forEach((t, i) => { s += card(24 + i * 108, 104, 100, 104, t); });
      s += txt(184, 240, 'パソコン(広い画面): 横に3つ並べる', { fs: 12, w: 700, col: C.ink2 });
      s += win(420, 24, 116, 200);
      s += txt(452, 44, 'マナブ', { fs: 12, w: 800, col: C.ink }) + burger(508, 37, C.ng);
      s += line(420, 60, 536, 60, { col: C.line, sw: 1.4 });
      s += box(426, 66, 104, 20, '… > ネットワーク', { fs: 10.5, r: 5, fill: C.goldSoft, stroke: C.gold });
      ['記事1', '記事2', '記事3'].forEach((t, i) => { s += card(430, 94 + i * 42, 96, 36, t); });
      s += txt(478, 240, 'スマホ: 縦に1列', { fs: 12, w: 700, col: C.ink2 });
      s += arrow(362, 126, 412, 126, { col: C.ok, sw: 2.4 }) + txt(388, 106, '幅で', { fs: 11.5, w: 800, col: C.ok }) + txt(388, 146, '切替え', { fs: 11.5, w: 800, col: C.ok });
      return svg(256, s);
    };
    const f2 = () => {
      let s = win(90, 24, 130, 200) + win(340, 24, 130, 200);
      s += txt(124, 44, 'マナブ', { fs: 12, w: 800, col: C.ink }) + burger(190, 37, C.ng);
      s += dot(199, 43, 19, C.ng, { fill: 'none' });
      s += line(90, 62, 220, 62, { col: C.line, sw: 1.4 });
      ['記事1', '記事2', '記事3'].forEach((t, i) => { s += card(100, 74 + i * 48, 110, 40, t); });
      s += arrow(230, 124, 330, 124, { col: C.ng, sw: 2.4, label: '押す', dy: -12 });
      s += txt(374, 44, 'マナブ', { fs: 12, w: 800, col: C.ink }) + txt(449, 44, '×', { fs: 18, w: 800, col: C.ng });
      s += line(340, 62, 470, 62, { col: C.line, sw: 1.4 });
      ['教材', '問題', '成績', '設定'].forEach((t, i) => { s += box(350, 70 + i * 37, 110, 32, t, { fs: 12.5, r: 5, fill: C.ngSoft, stroke: C.ng }); });
      s += txt(155, 240, 'メニューは隠れている', { fs: 12, w: 700, col: C.ink2 }) + txt(405, 240, 'メニューが開く', { fs: 12, w: 700, col: C.ink2 });
      return svg(256, s);
    };
    AP.art['webparts'] = {
      frames: [
        { svg: f1(), cap: 'レスポンシブWebデザイン: HTMLは1つのまま、画面の幅に合わせて並べ方を切り替える。黄色い部分が、いまの場所を示すパンくずリスト。' },
        { svg: f2(), cap: 'ハンバーガーメニュー: 横線3本の印(≡)を押すと、隠れていたメニューが開く。狭い画面で場所をとらない。' },
      ],
    };
  }

  // ---- MVCC ----
  {
    const lane = (y, t) => txt(14, y, t, { a: 'start', fs: 13, w: 800, col: C.ink }) + line(96, y + 24, 546, y + 24, { col: C.line, sw: 1.4 });
    const f1 = () => {
      let s = title('ロックだけのとき');
      s += lane(62, '書く人') + lane(132, '読む人');
      s += box(140, 44, 230, 36, '更新中(ロックしている)', { fs: 12.5, fill: C.goldSoft, stroke: C.gold });
      s += txt(166, 134, '読みたい →', { fs: 11.5, w: 700 });
      s += box(200, 116, 170, 36, '待たされる', { fs: 12.5, fill: C.ngSoft, stroke: C.ng, col: C.ng, dash: true });
      s += box(374, 116, 90, 36, '読む', { fs: 12.5, fill: C.okSoft, stroke: C.ok, col: C.ok });
      s += line(371, 38, 371, 160, { col: C.ink3, sw: 1.4, dash: true }) + txt(371, 172, '更新が終わる', { fs: 11.5, w: 700 });
      s += arrow(96, 194, 546, 194, { col: C.ink3, sw: 1.4 }) + txt(520, 208, '時間', { fs: 11.5 });
      return svg(220, s);
    };
    const f2 = () => {
      let s = title('MVCC(多版同時実行制御)');
      s += lane(62, '書く人') + lane(158, '読む人');
      s += box(140, 44, 230, 36, '更新中(在庫 10 → 7)', { fs: 12.5, fill: C.goldSoft, stroke: C.gold });
      s += box(150, 96, 118, 28, '前の版: 在庫10', { fs: 11.5, fill: C.accSoft, stroke: C.acc });
      s += box(392, 96, 118, 28, '新しい版: 在庫7', { fs: 11.5, fill: C.accSoft, stroke: C.acc });
      s += arrow(209, 126, 209, 140, { col: C.ok }) + arrow(451, 126, 451, 140, { col: C.ok });
      s += box(150, 142, 118, 36, '待たずに読む', { fs: 12.5, fill: C.okSoft, stroke: C.ok, col: C.ok });
      s += box(392, 142, 118, 36, '待たずに読む', { fs: 12.5, fill: C.okSoft, stroke: C.ok, col: C.ok });
      s += line(371, 38, 371, 186, { col: C.ink3, sw: 1.4, dash: true }) + txt(371, 196, '更新が確定', { fs: 11.5, w: 700 });
      return svg(220, s);
    };
    AP.art['mvcc'] = {
      frames: [
        { svg: f1(), cap: 'ステップ1: ロックだけで守ると、だれかが更新している間、読みたい人も待たされる。' },
        { svg: f2(), cap: 'ステップ2: MVCCでは、書き換える前の版を残しておく。更新中に読みに来た人には、確定済みの前の版(在庫10)を見せるので、待たせない。確定したあとに来た人は、新しい版(在庫7)を読む。' },
      ],
    };
  }

  // ---- スタースキーマ ----
  {
    function frame(snow) {
      const dim = (x, y, a, b) => box(x, y, 130, 50, '', { fill: C.accSoft, stroke: C.acc }) + txt(x + 65, y + 17, a, { fs: 13, w: 800, col: C.ink }) + txt(x + 65, y + 35, b, { fs: 11, col: C.ink2 });
      const sub = (x, y, a, b) => box(x, y, 130, 46, '', { fill: C.okSoft, stroke: C.ok }) + txt(x + 65, y + 15, a, { fs: 12.5, w: 800, col: C.ink }) + txt(x + 65, y + 32, b, { fs: 11, col: C.ink2 });
      let s = line(280, 60, 280, 108, { col: C.acc }) + line(280, 196, 280, 236, { col: C.acc }) + line(146, 150, 204, 150, { col: C.acc }) + line(356, 150, 414, 150, { col: C.acc });
      s += box(204, 106, 152, 92, '', { fill: C.goldSoft, stroke: C.gold });
      s += txt(280, 122, '売上(ファクト表)', { fs: 13, w: 800, col: C.ink });
      ['日付・店舗・商品・会員のID', '数量', '金額'].forEach((t, i) => { s += txt(280, 144 + i * 18, t, { fs: 11, w: i ? 700 : 500, col: C.ink2 }); });
      s += dim(215, 10, '日付', '年・月・曜日');
      s += dim(16, 125, '商品', snow ? '名前・分類ID' : '名前・分類');
      s += dim(414, 125, '店舗', snow ? '名前・地域ID' : '名前・地域');
      s += dim(215, 236, '会員', '年代・性別');
      if (snow) {
        s += line(81, 176, 81, 214, { col: C.ok }) + sub(16, 214, '分類', 'お菓子・飲み物…');
        s += line(479, 176, 479, 214, { col: C.ok }) + sub(414, 214, '地域', '東日本・西日本…');
      } else {
        s += txt(90, 40, 'まわり = 分析の切り口', { fs: 12, w: 800, col: C.acc }) + txt(90, 57, '(ディメンション表)', { fs: 11.5, col: C.acc });
        s += txt(466, 40, '真ん中 = 集計する数値', { fs: 12, w: 800, col: C.gold });
      }
      return svg(294, s);
    }
    AP.art['starschema'] = {
      frames: [
        { svg: frame(false), cap: 'スタースキーマ: 集計したい数値(数量・金額)を真ん中のファクト表に、「いつ・どこで・何を・だれが」の切り口を、まわりのディメンション表に置く。' },
        { svg: frame(true), cap: 'スノーフレークスキーマ: ディメンション表をさらに正規化して、分類や地域を別の表に分けた形(緑)。重複は減るが、結合の回数は増える。' },
      ],
    };
  }

  // ---- フォワードプロキシとリバースプロキシ ----
  {
    const pc = (x, y) => box(x, y, 60, 34, 'パソコン', { fs: 11.5 });
    const srv = (x, y, t) => box(x, y, 82, 34, t, { fs: 11.5, fill: C.goldSoft, stroke: C.gold });
    const net = () => `<ellipse cx="318" cy="114" rx="50" ry="40" fill="${C.s2}" stroke="${C.line}" stroke-width="1.5"/>` + txt(318, 107, 'インター', { fs: 11.5, w: 700 }) + txt(318, 122, 'ネット', { fs: 11.5, w: 700 });
    const f1 = () => {
      let s = title('フォワードプロキシ: パソコンの代わりに、外へ聞きに行く');
      s += box(10, 40, 244, 150, '', { dash: true, fill: 'none', stroke: C.acc }) + txt(40, 54, '社内', { fs: 12, w: 800, col: C.acc });
      [66, 104, 142].forEach((y) => { s += pc(24, y) + arrow(86, y + 17, 148, 118 + (y - 104) * 0.2, { col: C.ink3 }); });
      s += box(152, 86, 90, 60, 'プロキシ', { fs: 14, fill: C.accSoft, stroke: C.acc });
      s += arrow(244, 116, 266, 116, { col: C.acc }) + net() + arrow(370, 104, 424, 84, { col: C.acc }) + arrow(370, 126, 424, 146, { col: C.acc });
      s += srv(428, 66, 'Webサイト') + srv(428, 130, 'Webサイト');
      s += txt(280, 212, 'できること: 見てよいサイトを制限する・だれがどこを見たかを記録する', { fs: 12, w: 700 });
      return svg(228, s);
    };
    const f2 = () => {
      let s = title('リバースプロキシ: Webサーバの代わりに、外からの受付をする');
      [56, 98, 140].forEach((y) => { s += pc(14, y) + arrow(76, y + 17, 118, 115 + (y - 98) * 0.25, { col: C.ink3 }); });
      s += txt(44, 186, '外の利用者', { fs: 12, w: 700 });
      s += net().replace(/cx="318"/, 'cx="172"').replace(/x="318"/g, 'x="172"');
      s += box(262, 40, 288, 150, '', { dash: true, fill: 'none', stroke: C.gold }) + txt(320, 54, 'サービスの会社', { fs: 12, w: 800, col: C.gold });
      s += arrow(224, 115, 270, 115, { col: C.acc });
      s += box(274, 84, 108, 62, 'リバース\nプロキシ', { fs: 14, fill: C.accSoft, stroke: C.acc });
      [66, 104, 142].forEach((y, i) => { s += arrow(384, 115 + (y - 104) * 0.4, 446, y + 17, { col: C.acc }) + srv(450, y, `Webサーバ${i + 1}`); });
      s += txt(280, 212, 'できること: サーバを隠す・振り分ける・暗号をまとめて引き受ける・覚えて返す', { fs: 12, w: 700 });
      return svg(228, s);
    };
    AP.art['revproxy'] = {
      frames: [
        { svg: f1(), cap: 'フォワードプロキシは、社内のパソコンの側に立つ。外のWebサイトからは、プロキシがアクセスしてきたように見える。' },
        { svg: f2(), cap: 'リバースプロキシは、Webサーバの側に立つ。外の利用者からは、リバースプロキシがWebサーバそのもののように見える。' },
      ],
    };
  }

  // ---- サイバーキルチェーン ----
  {
    const names = ['偵察', '武器化', '配送', '攻撃', 'インストール', '遠隔操作', '目的の実行'];
    const X = (i) => 44 + i * 78.5;
    function frame(def) {
      let s = '';
      const cut = def ? 5 : 9; // 遠隔操作のところで鎖を切る例
      names.forEach((t, i) => {
        const dead = i > cut;
        if (i) s += line(X(i - 1) + 25, 62, X(i) - 25, 62, { col: dead ? C.line : C.ink3, sw: 5, dash: dead });
        s += dot(X(i), 62, 23, dead ? C.line : C.ng, { fill: dead ? C.s2 : C.ngSoft });
        s += txt(X(i), 62.5, i + 1, { fs: 17, w: 800, col: dead ? C.ink3 : C.ng });
        s += txt(X(i), 102, t, { fs: 12, w: 800, col: dead ? C.ink3 : C.ink });
      });
      if (!def) {
        s += txt(X(0) + 39, 24, '標的の外で準備', { fs: 12, w: 700, col: C.ink2 }) + path(`M${X(0) - 24} 34 H${X(1) + 24}`, { col: C.ink3, sw: 1.6 });
        s += txt((X(2) + X(3)) / 2, 24, '入り込む', { fs: 12, w: 700, col: C.ink2 }) + path(`M${X(2) - 24} 34 H${X(3) + 24}`, { col: C.ink3, sw: 1.6 });
        s += txt((X(4) + X(6)) / 2, 24, '中で活動する', { fs: 12, w: 700, col: C.ink2 }) + path(`M${X(4) - 24} 34 H${X(6) + 24}`, { col: C.ink3, sw: 1.6 });
        ['SNSなどで\n社員を調べる', 'わなのファイルを\n作る', 'メールに付けて\n送り付ける', '開いた人の\n弱点を突く', 'マルウェアが\n入り込む', '外から\n操る', '情報を盗む\nデータを壊す'].forEach((t, i) => {
          const y = i % 2 ? 176 : 124, w = i % 6 ? 120 : 110, x = Math.min(Math.max(X(i) - w / 2, 4), 556 - w);
          s += line(X(i), 114, X(i), y, { col: C.ink3, sw: 1.6 }) + box(x, y, w, 40, t, { fs: 11.5, w: 600, fill: C.s2, stroke: C.ink3, col: C.ink2 });
        });
        return svg(226, s);
      }
      const d = (i, y, t) => { s += line(X(i), 114, X(i), y, { col: C.ok, sw: 1.6 }) + box(X(i) - 62, y, 124, 40, t, { fs: 11.5, fill: C.okSoft, stroke: C.ok, col: C.ok }); };
      d(2, 124, 'あやしいメールを\n止める');
      d(3, 176, '弱点をふさぐ\n(更新プログラム)');
      d(4, 124, 'マルウェア対策\nソフトで見つける');
      d(5, 176, '指令サーバとの\n通信を止める');
      s += txt(X(5) + 39, 32, '✕', { fs: 22, w: 800, col: C.ok });
      s += txt(82, 160, 'どこか1か所で', { fs: 12.5, w: 800, col: C.ok }) + txt(82, 179, '鎖を切れば', { fs: 12.5, w: 800, col: C.ok }) + txt(82, 198, '攻撃は失敗する', { fs: 12.5, w: 800, col: C.ok });
      return svg(226, s);
    }
    AP.art['killchain'] = {
      frames: [
        { svg: frame(false), cap: '攻撃は、7つの段階を順番に進む。前の段階が成功しないと、次へ進めない。だから「鎖(チェーン)」と呼ばれる。' },
        { svg: frame(true), cap: '守る側は、段階ごとに対策を重ねる(多層防御)。入り込まれても、遠隔操作の通信を止められれば、目的の実行にはたどり着けない。' },
      ],
    };
  }

  // ---- コードサイニング ----
  {
    function frame(step) {
      const on = (k) => step === k;
      let s = box(214, 12, 132, 44, '認証局', { fs: 14, fill: on(0) ? C.goldSoft : C.s2, stroke: on(0) ? C.gold : C.line });
      s += box(16, 96, 150, 92, '', { fill: on(2) ? C.s2 : C.accSoft, stroke: on(2) ? C.line : C.acc }) + txt(91, 114, '作り手', { fs: 14, w: 800, col: C.ink });
      s += box(394, 96, 150, 92, '', { fill: on(2) ? C.accSoft : C.s2, stroke: on(2) ? C.acc : C.line }) + txt(469, 114, '利用者', { fs: 14, w: 800, col: C.ink });
      if (step === 0) {
        s += arrow(212, 40, 108, 92, { col: C.gold, sw: 2.4, label: '証明書を発行', dx: -40, dy: -14 });
        s += txt(91, 142, '本人かどうかの確認を', { fs: 11.5 }) + txt(91, 160, '受けている', { fs: 11.5 });
      } else {
        s += box(28, 126, 126, 24, 'プログラム', { fs: 12, r: 4 });
        s += box(28, 153, 126, 26, '署名(秘密鍵で作る)', { fs: 11, r: 4, fill: C.okSoft, stroke: C.ok, col: C.ok });
      }
      if (step === 1) s += arrow(170, 142, 390, 142, { col: C.acc, sw: 2.4, label: 'プログラム + 署名 + 証明書を配る', dy: -14 });
      if (step === 2) {
        s += arrow(170, 142, 390, 142, { col: C.ink3 });
        s += txt(280, 122, '証明書の公開鍵で', { fs: 12, w: 700, col: C.acc }) + txt(280, 164, '署名を確かめる', { fs: 12, w: 700, col: C.acc });
        s += txt(469, 140, '✓ 作り手は本物', { fs: 12, w: 800, col: C.ok }) + txt(469, 162, '✓ 改ざんなし', { fs: 12, w: 800, col: C.ok });
        s += txt(280, 210, '分からないこと: バグがないか、悪い働きをしないか', { fs: 12, w: 700, col: C.ng });
      }
      return svg(226, s);
    }
    AP.art['codesign'] = {
      frames: [
        { svg: frame(0), cap: 'ステップ1: 作り手は、認証局に本人かどうかを確認してもらい、コードサイニング証明書を発行してもらう。' },
        { svg: frame(1), cap: 'ステップ2: 作り手は、自分の秘密鍵で署名を作り、プログラムに付けて配る。秘密鍵は、作り手しか持っていない。' },
        { svg: frame(2), cap: 'ステップ3: 利用者のパソコンが、証明書の公開鍵で署名を確かめる。分かるのは「だれが作ったか」と「改ざんされていないか」だけ。' },
      ],
    };
  }

  // ---- 止めない入れ替え ----
  {
    const users = (x, y, n) => Array.from({ length: n }, (_, i) => person(x + (i % 2) * 28, y + Math.floor(i / 2) * 42, C.ink3)).join('');
    const blue = () => {
      let s = title('ブルーグリーン: 行き先を、一度に切り替える');
      s += users(34, 74, 4) + arrow(82, 110, 130, 110, { col: C.ink3 });
      s += box(134, 82, 100, 56, '行き先を\n決める装置', { fs: 12.5 });
      s += arrow(236, 98, 318, 72, { col: C.line, dash: true, label: '戻せる', lcol: C.ink3, dy: -14 });
      s += arrow(236, 122, 318, 156, { col: C.ok, sw: 3, label: '切替え', dx: -4, dy: 18 });
      s += box(322, 42, 218, 60, '青: 古い版(待機)', { fs: 13.5, fill: C.accSoft, stroke: C.acc });
      s += box(322, 124, 218, 60, '緑: 新しい版(本番)', { fs: 13.5, fill: C.okSoft, stroke: C.ok });
      s += txt(280, 208, '環境が2つ分いる。問題があれば、すぐ元に戻せる', { fs: 12, w: 700 });
      return svg(224, s);
    };
    const canary = () => {
      let s = title('カナリア: 一部の人から、少しずつ広げる');
      s += users(34, 60, 6);
      s += arrow(90, 92, 300, 78, { col: C.acc, sw: 5, label: '95%の人', dy: -14 });
      s += arrow(90, 146, 300, 158, { col: C.ok, sw: 2, label: '5%の人', dy: 16 });
      s += box(304, 48, 236, 60, '古い版', { fs: 14, fill: C.accSoft, stroke: C.acc });
      s += box(304, 130, 236, 56, '新しい版', { fs: 14, fill: C.okSoft, stroke: C.ok });
      s += txt(280, 208, '問題がなければ、5% → 20% → 100% と広げていく', { fs: 12, w: 700 });
      return svg(224, s);
    };
    const rolling = () => {
      let s = title('ローリング: 数台ずつ、順番に入れ替える');
      const st = [['新しい版', C.okSoft, C.ok], ['新しい版', C.okSoft, C.ok], ['入替え中', C.goldSoft, C.gold], ['入替え中', C.goldSoft, C.gold], ['古い版', C.accSoft, C.acc], ['古い版', C.accSoft, C.acc]];
      st.forEach(([t, f, c], i) => { s += box(16 + i * 90, 66, 78, 62, t, { fs: 12.5, fill: f, stroke: c }) + txt(55 + i * 90, 142, `${i + 1}台目`, { fs: 11.5 }); });
      s += arrow(40, 168, 520, 168, { col: C.ok, sw: 2.4 });
      s += txt(280, 48, '残りのサーバが動いているので、サービスは止まらない', { fs: 12, w: 700 });
      s += txt(280, 208, '環境は1つで済む。途中は、新旧の版が混ざって動く', { fs: 12, w: 700 });
      return svg(224, s);
    };
    AP.art['deploys'] = {
      frames: [
        { svg: blue(), cap: 'ブルーグリーンデプロイメント: 本番と同じ環境をもう1つ用意して、新しい版を確かめてから、アクセスの行き先を一度に切り替える。' },
        { svg: canary(), cap: 'カナリアリリース: はじめは一部の利用者だけに、新しい版を使ってもらう。問題がなければ、少しずつ広げる。' },
        { svg: rolling(), cap: 'ローリングアップデート: 何台もあるサーバを、数台ずつ順番に、新しい版へ入れ替えていく。' },
      ],
    };
  }

  // ---- FTA(フォールトツリー) ----
  {
    const gate = (x, y, t, on) => box(x - 30, y - 14, 60, 28, t, { fs: 13, r: 14, fill: C.goldSoft, stroke: C.gold, col: on ? C.gold : C.ink });
    function frame(prob) {
      const h = prob ? 48 : 40;
      const node = (x, y, w, t, p, o = {}) => box(x, y, w, h, prob ? `${t}\n${p}` : t, { fs: 13, ...o });
      let s = line(280, 10 + h, 280, 78) + path('M250 92 H165 V118 M310 92 H440 V118') + line(165, 118 + h, 165, 186) + path('M135 200 H85 V222 M195 200 H265 V222');
      s += node(195, 10, 170, 'サービスが止まる', '0.069', { fill: C.ngSoft, stroke: C.ng, col: C.ng });
      s += gate(280, 92, 'OR', prob);
      s += node(90, 118, 150, '電源を失う', '0.02', { fill: C.accSoft, stroke: C.acc });
      s += node(365, 118, 150, '装置が故障する', '0.05');
      s += gate(165, 200, 'AND', prob);
      s += node(20, 222, 130, '停電する', '0.1') + node(190, 222, 150, '発電機が動かない', '0.2');
      if (prob) {
        s += txt(452, 196, 'AND: 0.1 × 0.2 = 0.02', { fs: 12, w: 800, col: C.gold });
        s += txt(452, 222, 'OR: 1 − (1 − 0.02)', { fs: 12, w: 800, col: C.gold });
        s += txt(466, 240, '× (1 − 0.05) = 0.069', { fs: 12, w: 800, col: C.gold });
      } else {
        s += arrow(536, 24, 536, 262, { col: C.ink3, sw: 1.6 }) + txt(484, 34, 'なぜ起きる?', { fs: 12, w: 700 });
        s += txt(452, 196, 'AND: 両方が起きると', { fs: 12 }) + txt(452, 220, 'OR: どちらかが起きると', { fs: 12 });
      }
      return svg(278, s);
    }
    AP.art['fta'] = {
      frames: [
        { svg: frame(false), cap: 'ステップ1: 起きてほしくないこと(いちばん上)から考え始めて、「なぜ起きるのか」を下へたどる。ANDは「両方が起きると」、ORは「どちらか1つでも起きると」を表す。' },
        { svg: frame(true), cap: 'ステップ2: いちばん下の確率から、上へ向かって計算する。ANDは掛け算、ORは「1 −(どれも起きない確率)」。' },
      ],
    };
  }

  // ---- タックマンモデル ----
  {
    const P = [[64, 134], [172, 168], [282, 118], [392, 62], [500, 102]];
    const names = ['形成期', '混乱期', '統一期', '機能期', '散会期'];
    const say = ['はじめまして', 'その進め方は違う!', 'では、こう決めよう', '任せて!', 'おつかれさま!'];
    const curve = `M${P[0]} C100 134 134 169 ${P[1]} S246 141 ${P[2]} S350 62 ${P[3]} S470 77 ${P[4]}`;
    function frame(k) {
      let s = txt(14, 16, 'チームの力', { a: 'start', fs: 11.5, w: 700, col: C.ink3 }) + line(20, 28, 20, 196, { col: C.line, sw: 1.6 }) + arrow(20, 196, 548, 196, { col: C.line, sw: 1.6 });
      s += path(curve, { col: C.acc, sw: 3 });
      P.forEach(([x, y], i) => {
        const on = i === k;
        s += dot(x, y, on ? 9 : 5, on ? C.gold : C.acc, { fill: on ? C.gold : C.surf });
        s += box(x - 38, 204, 76, 28, names[i], { fs: 13, r: 14, w: on ? 800 : 600, fill: on ? C.goldSoft : C.surf, stroke: on ? C.gold : C.line, col: on ? C.ink : C.ink3 });
      });
      const [x, y] = P[k], w = say[k].length * 13 + 20, bx = Math.min(Math.max(x - w / 2, 26), 548 - w);
      s += box(bx, y - 52, w, 30, say[k], { fs: 12.5, fill: C.goldSoft, stroke: C.gold }) + line(x, y - 22, x, y - 10, { col: C.gold });
      return svg(240, s);
    }
    AP.art['tuckman'] = {
      frames: [
        { svg: frame(0), cap: '①形成期: 集まったばかり。お互いをよく知らず、遠慮がある。リーダーが目的と役割を伝える。' },
        { svg: frame(1), cap: '②混乱期: 考え方や進め方の違いが表に出て、意見がぶつかる。一時的に力は落ちるが、避けずに話し合うことが大切。' },
        { svg: frame(2), cap: '③統一期: 約束事や役割が決まり、まとまってくる。' },
        { svg: frame(3), cap: '④機能期: 信頼し合い、力を合わせて成果を出す。チームの力がいちばん高い。' },
        { svg: frame(4), cap: '⑤散会期: 目的を果たして、チームを解散する。学んだことを、次のプロジェクトへ残す。' },
      ],
    };
  }

  // ---- ビジネスモデルキャンバスと戦略マップ ----
  {
    const G = [ // x, y, w, h, 名前, 問い, 例
      [8, 8, 106, 176, 'パートナー', 'だれと組む?', '近くの\n書店'],
      [118, 8, 106, 86, '主な活動', '何をする?', '席の管理'],
      [118, 98, 106, 86, '資源', '何が必要?', '静かな場所'],
      [228, 8, 104, 176, '価値', '何を届ける?', '集中できる\n時間'],
      [336, 8, 106, 86, '顧客との関係', 'どう付き合う?', '会員アプリ'],
      [336, 98, 106, 86, 'チャネル', 'どう届ける?', '駅前の店'],
      [446, 8, 106, 176, '顧客', 'だれのため?', '試験勉強を\nする人'],
      [8, 188, 270, 60, 'コスト', 'いくらかかる?', '家賃・電気代'],
      [282, 188, 270, 60, '収益の流れ', 'どうもうける?', '月ごとの会費'],
    ];
    const canvas = (ex) => svg(256, G.map(([x, y, w, h, n, quest, e], i) => {
      const money = i > 6, core = i === 3;
      let s = box(x, y, w, h, '', { r: 6, fill: core ? C.goldSoft : money ? C.s2 : C.surf, stroke: core ? C.gold : C.ink3 });
      s += txt(x + w / 2, y + 17, n, { fs: 13, w: 800, col: core ? C.gold : C.ink });
      if (!ex) return s + txt(x + w / 2, y + (h > 100 ? h / 2 : 46), quest, { fs: 11.5, col: C.ink2 });
      return s + e.split('\n').map((t, k, a) => txt(x + w / 2, y + (h > 100 ? h / 2 : 46) + (k - (a.length - 1) / 2) * 18, t, { fs: 12.5, w: 700, col: C.acc })).join('');
    }).join(''));
    const map = () => {
      const rows = [['財務', '売上が増える', C.goldSoft, C.gold], ['顧客', 'お客さんの満足が上がる', C.accSoft, C.acc], ['業務プロセス', '注文の待ち時間が短くなる', C.okSoft, C.ok], ['学習と成長', '社員が接客とシステムを学ぶ', C.s2, C.ink3]];
      let s = '';
      rows.forEach(([a, b, f, c], i) => {
        const y = 10 + i * 61;
        s += box(10, y, 540, 46, '', { fill: 'none', stroke: C.line, dash: true }) + txt(84, y + 23, `${a}の視点`, { fs: 12.5, w: 800, col: C.ink2 });
        s += box(190, y + 5, 260, 36, b, { fs: 13, fill: f, stroke: c, r: 18 });
        if (i < 3) s += arrow(320, y + 65, 320, y + 43, { col: C.ink3, sw: 2.6 });
      });
      return svg(256, s);
    };
    AP.art['bmc'] = {
      frames: [
        { svg: canvas(false), cap: 'ビジネスモデルキャンバス: 真ん中に「価値」、右に「だれに・どう届けるか」、左に「どう作るか」、下にお金の出入りを書く。' },
        { svg: canvas(true), cap: '例: 駅前の有料自習室。9つのマスを埋めると、足りないところ(たとえば、平日の昼に来る人がいない)に気づきやすくなる。' },
        { svg: map(), cap: '戦略マップ: BSCの4つの視点の目標を、「これができると、これが良くなる」の矢印でつなぐ。下から上へ読む。' },
      ],
    };
  }

  // ---- ジョンソン法 ----
  {
    const J = { A: [5, 2, C.accSoft, C.acc], B: [1, 6, C.goldSoft, C.gold], C: [4, 5, C.okSoft, C.ok] };
    const X0 = 78, U = 25, x = (t) => X0 + t * U;
    function gantt(order, y) {
      let a = 0, b = 0, s = '';
      s += txt(8, y + 14, '切る', { a: 'start', fs: 13, w: 800, col: C.ink }) + txt(8, y + 50, '塗る', { a: 'start', fs: 13, w: 800, col: C.ink });
      [...order].forEach((n) => {
        const [p, q, f, c] = J[n];
        s += box(x(a), y, p * U, 28, n, { fs: 13, r: 3, fill: f, stroke: c }); a += p;
        const st = Math.max(a, b);
        if (st > b) s += box(x(b), y + 36, (st - b) * U, 28, st - b >= 2 ? '待ち' : '', { fs: 11, r: 3, fill: C.s2, dash: true, col: C.ink3 });
        s += box(x(st), y + 36, q * U, 28, n, { fs: 13, r: 3, fill: f, stroke: c }); b = st + q;
      });
      s += line(x(b), y - 8, x(b), y + 72, { col: C.ng, sw: 2 }) + txt(x(b), y - 15, `${b}時間`, { fs: 13, w: 800, col: C.ng });
      return s;
    }
    const f1 = () => {
      let s = txt(280, 16, '仕事の時間(切る・塗る): A は 5・2、B は 1・6、C は 4・5', { fs: 12.5, w: 700, col: C.ink });
      s += box(24, 40, 512, 56, '', { fill: C.s2 });
      s += txt(280, 58, '① いちばん短いのは、Bの「切る」の1 → Bをいちばん前に', { fs: 12.5, w: 700, col: C.ink });
      s += txt(280, 80, '② 次に短いのは、Aの「塗る」の2 → Aをいちばん後ろに', { fs: 12.5, w: 700, col: C.ink });
      ['B', 'C', 'A'].forEach((n, i) => {
        s += box(130 + i * 110, 122, 80, 48, n, { fs: 20, fill: J[n][2], stroke: J[n][3] });
        if (i) s += arrow(130 + i * 110 - 28, 146, 130 + i * 110 - 4, 146);
      });
      s += txt(170, 186, '前から', { fs: 11.5 }) + txt(280, 186, '残り', { fs: 11.5 }) + txt(390, 186, '後ろから', { fs: 11.5 });
      return svg(210, s);
    };
    const f2 = () => svg(210, gantt('ABC', 40) + gantt('BCA', 138) + txt(8, 14, 'A → B → C の順', { a: 'start', fs: 12.5, w: 800, col: C.ink2 }) + txt(8, 123, 'B → C → A の順', { a: 'start', fs: 12.5, w: 800, col: C.ok }));
    AP.art['johnson'] = {
      frames: [
        { svg: f1(), cap: 'ステップ1: すべての時間の中から、いちばん短いものを探す。1つ目の工程(切る)なら前から、2つ目の工程(塗る)なら後ろから、仕事を置いていく。' },
        { svg: f2(), cap: 'ステップ2: 同じ3つの仕事でも、終わる時刻が18時間から14時間に縮まる。「切る」が短いBを先にすると、「塗る」が早く動き始められる。' },
      ],
    };
  }

  // ---- 多段階契約 ----
  {
    const names = ['要件定義', '外部設計', '内部設計\n〜結合テスト', 'システム\nテスト', '運用テスト'];
    const Xs = (i) => 10 + i * 110;
    const step = (i, o) => {
      const x = Xs(i), y = 48, w = 108, h = 58;
      return `<path d="M${x} ${y} h${w - 14} l14 ${h / 2} l-14 ${h / 2} h${-(w - 14)} l12 ${-h / 2} z" fill="${o.fill}" stroke="${o.stroke}" stroke-width="1.5"/>`
        + names[i].split('\n').map((t, k, a) => txt(x + w / 2 + 2, y + h / 2 + (k - (a.length - 1) / 2) * 16, t, { fs: 12, w: 700, col: C.ink })).join('');
    };
    const f1 = () => {
      let s = title('全部を、1つの請負契約にすると…');
      names.forEach((_, i) => { s += step(i, { fill: C.ngSoft, stroke: C.ng }); });
      s += path('M12 118 V130 H546 V118', { col: C.ng });
      s += box(150, 142, 260, 34, '1つの請負契約(はじめに金額を決める)', { fs: 12.5, fill: C.ngSoft, stroke: C.ng, col: C.ng });
      s += txt(280, 198, '何を作るかが決まっていないのに、完成と金額を約束することになる', { fs: 12.5, w: 700, col: C.ink2 });
      return svg(216, s);
    };
    const f2 = () => {
      let s = title('多段階契約: 工程の区切りごとに、契約を結ぶ');
      const kind = [['準委任', C.goldSoft, C.gold], ['準委任\nか 請負', C.s2, C.ink3], ['請負', C.accSoft, C.acc], ['準委任\nか 請負', C.s2, C.ink3], ['準委任', C.goldSoft, C.gold]];
      kind.forEach(([t, f, c], i) => {
        s += step(i, { fill: f, stroke: c }) + line(Xs(i) + 52, 108, Xs(i) + 52, 126, { col: c, sw: 1.6 });
        s += box(Xs(i) + 8, 126, 88, 44, t, { fs: 13, fill: f, stroke: c });
      });
      s += txt(280, 196, '区切りのたびに、分かったことをもとに見積りをやり直す', { fs: 12.5, w: 700, col: C.ink2 });
      return svg(216, s);
    };
    AP.art['phases'] = {
      frames: [
        { svg: f1(), cap: '1つの請負契約にまとめると、はじめの見積りが外れたときに、どちらが費用を負担するかでもめやすい。' },
        { svg: f2(), cap: '多段階契約では、何を作るかを決める工程は準委任、作るものがはっきりした工程は請負と、型を使い分ける。' },
      ],
    };
  }
})();
