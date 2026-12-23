// 図解データ(直近8回の過去問から補った論点の図)
(() => {
  const { C, svg, txt, box, arrow } = ArtKit;
  const line = (x1, y1, x2, y2, o = {}) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${o.col || C.ink3}"
    stroke-width="${o.sw || 2}" ${o.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
  const path = (d, o = {}) => `<path d="${d}" fill="${o.fill || 'none'}" stroke="${o.col || C.ink3}" stroke-width="${o.sw || 2}"
    stroke-linejoin="round" stroke-linecap="round" ${o.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
  const circle = (x, y, r, fill, stroke, o = {}) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2" ${o.dash ? 'stroke-dasharray="4 4"' : ''}/>`;
  const title = (t, col = C.ink) => txt(280, 18, t, { fs: 13.5, w: 800, col });

  // ---- 2分探索木から、子が2つある節を消す ----
  {
    const N = { 50: [280, 56], 30: [160, 112], 70: [400, 112], 20: [100, 168], 40: [220, 168], 60: [340, 168], 80: [460, 168] };
    const node = (v, at, fill, stroke, o = {}) => circle(...N[at], 19, fill, stroke, o) + txt(...N[at], v, { fs: 13.5, w: 700, col: o.col || C.ink });
    const edge = (a, b, o) => line(...N[a], ...N[b], { col: C.line, ...o });
    const all = [[50, 30], [50, 70], [30, 20], [30, 40], [70, 60], [70, 80]];
    const zone = (x, label, col) => `<rect x="${x}" y="84" width="200" height="112" rx="14" fill="none" stroke="${col}" stroke-width="1.5" stroke-dasharray="5 4"/>`
      + txt(x + 100, 210, label, { fs: 12, w: 700, col });
    const order = (marks) => [20, 30, 40, 50, 60, 70, 80].map((v, i) => {
      const x = 130 + i * 50, m = marks[v];
      return txt(x, 236, v, { fs: 14, w: m ? 800 : 500, col: m || C.ink3 });
    }).join('') + txt(76, 236, '小さい順', { fs: 11.5, w: 700, col: C.ink3 });
    const f1 = () => {
      let s = title('根の50を取り除きたい') + all.map(([a, b]) => edge(a, b)).join('');
      s += zone(60, '左の部分木(50より小さい)', C.acc) + zone(300, '右の部分木(50より大きい)', C.gold);
      [30, 70, 20, 40, 60, 80].forEach((v) => { s += node(v, v, C.surf, C.ink3); });
      s += node(50, 50, C.ngSoft, C.ng, { dash: true, col: C.ng });
      return svg(252, s + order({ 50: C.ng }));
    };
    const f2 = () => {
      let s = title('移してもよいのは、すぐ前の40か、すぐ後ろの60') + all.map(([a, b]) => edge(a, b)).join('');
      s += zone(60, 'いちばん大きいのは 40', C.ok) + zone(300, 'いちばん小さいのは 60', C.ok);
      [30, 70, 20, 80].forEach((v) => { s += node(v, v, C.surf, C.ink3); });
      s += node(50, 50, C.ngSoft, C.ng, { dash: true, col: C.ng });
      s += node(40, 40, C.okSoft, C.ok, { col: C.ok }) + node(60, 60, C.okSoft, C.ok, { col: C.ok });
      return svg(252, s + order({ 40: C.ok, 50: C.ng, 60: C.ok }));
    };
    const f3 = () => {
      let s = title('40を根に移すと、大小の関係はそのまま') + all.filter(([, b]) => b !== 40).map(([a, b]) => edge(a, b)).join('');
      s += node(40, 50, C.okSoft, C.ok, { col: C.ok });
      [30, 70, 20, 60, 80].forEach((v) => { s += node(v, v, C.surf, C.ink3); });
      s += circle(...N[40], 19, 'none', C.line, { dash: true });
      s += txt(110, 210, '20・30 は40より小さい', { fs: 12, w: 700, col: C.acc }) + txt(410, 210, '60・70・80 は40より大きい', { fs: 12, w: 700, col: C.gold });
      return svg(252, s + [20, 30, 40, 60, 70, 80].map((v, i) => txt(150 + i * 50, 236, v, { fs: 14, w: v === 40 ? 800 : 500, col: v === 40 ? C.ok : C.ink3 })).join('')
        + txt(76, 236, '小さい順', { fs: 11.5, w: 700, col: C.ink3 }));
    };
    AP.art['bst-delete'] = {
      frames: [
        { svg: f1(), cap: 'ステップ1: 左右に子がある節をただ消すと、木がばらばらになってしまう。だれかを、消した位置に移す必要がある。' },
        { svg: f2(), cap: 'ステップ2: 移せるのは、左の部分木でいちばん大きい40か、右の部分木でいちばん小さい60。小さい順に並べると、50のすぐ前と、すぐ後ろに当たる。' },
        { svg: f3(), cap: 'ステップ3: 40を根に移した木。左には40より小さいものだけ、右には40より大きいものだけが残るので、「左の子 < 親 < 右の子」が保たれている。' },
      ],
    };
  }

  // ---- 二分法 ----
  {
    const X = (v) => 90 + (v - 1) * 400;
    const steps = [
      { lo: 1, hi: 2, mid: 1.5, sq: '2.25', big: true },
      { lo: 1, hi: 1.5, mid: 1.25, sq: '1.5625', big: false },
      { lo: 1.25, hi: 1.5, mid: 1.375, sq: '1.890625', big: false },
    ];
    const draw = (n) => {
      let s = title('√2(2乗すると2になる数)を、はさみ撃ちにする');
      s += line(X(Math.SQRT2), 54, X(Math.SQRT2), 36 + n * 52, { col: C.gold, dash: true }) + txt(X(Math.SQRT2), 43, '√2', { fs: 13, w: 800, col: C.gold });
      steps.slice(0, n).forEach((t, i) => {
        const y = 74 + i * 52, keep = t.big ? [t.lo, t.mid] : [t.mid, t.hi];
        s += `<rect x="${X(t.lo)}" y="${y - 9}" width="${X(t.hi) - X(t.lo)}" height="18" rx="5" fill="${C.s2}" stroke="${C.line}" stroke-width="1.5"/>`;
        s += `<rect x="${X(keep[0])}" y="${y - 9}" width="${X(keep[1]) - X(keep[0])}" height="18" rx="5" fill="${C.accSoft}" stroke="${C.acc}" stroke-width="2"/>`;
        s += line(X(t.mid), y - 14, X(t.mid), y + 14, { col: C.ink, sw: 2.5 });
        s += txt(X(t.lo), y + 22, t.lo, { fs: 11.5, col: C.ink3 }) + txt(X(t.hi), y + 22, t.hi, { fs: 11.5, col: C.ink3 });
        s += txt(X(t.mid), y + 22, t.mid, { fs: 12, w: 800, col: C.ink });
        s += txt(44, y, `${i + 1}回目`, { fs: 12.5, w: 700, col: C.ink2 });
      });
      const t = steps[n - 1];
      s += txt(280, 90 + n * 52, `真ん中の ${t.mid} を2乗すると ${t.sq} で、2より${t.big ? '大きい' : '小さい'} → ${t.big ? '左' : '右'}の半分を残す`, { fs: 12.5, w: 700, col: C.acc });
      return svg(106 + n * 52, s);
    };
    AP.art['bisect'] = {
      frames: [
        { svg: draw(1), cap: 'ステップ1: 1から2の間で、真ん中の1.5を調べる。2乗すると2より大きいので、答えは1.5より左にある。残す区間の幅は0.5。' },
        { svg: draw(2), cap: 'ステップ2: 1から1.5の間で、真ん中の1.25を調べる。2乗すると2より小さいので、答えは右にある。残す区間の幅は0.25。' },
        { svg: draw(3), cap: 'ステップ3: 1.25から1.5の間で、真ん中の1.375を調べる。答えは右にある。3回で、幅は最初の8分の1の0.125になった。' },
      ],
    };
  }

  // ---- ジョブの時間割(CPUとディスク) ----
  {
    const X = (t) => 66 + t * 24, ROW = { cpu: 40, disk: 98 };
    const base = (t) => {
      let s = title(t) + txt(34, ROW.cpu + 17, 'CPU', { fs: 12.5, w: 700, col: C.ink }) + txt(34, ROW.disk + 17, 'ディスク', { fs: 11.5, w: 700, col: C.ink });
      Object.values(ROW).forEach((y) => { s += `<rect x="${X(0)}" y="${y}" width="${X(20) - X(0)}" height="34" fill="${C.s2}"/>`; });
      for (let i = 0; i <= 20; i++) {
        s += line(X(i), ROW.cpu, X(i), ROW.disk + 34, { col: C.line, sw: i % 5 ? 0.6 : 1.4 });
        if (i % 5 === 0) s += txt(X(i), ROW.disk + 48, i, { fs: 12, w: 600, col: C.ink3 });
      }
      return s + txt(34, ROW.disk + 48, '秒', { fs: 12, w: 600, col: C.ink3 });
    };
    const job = (who, row, a, b) => box(X(a), ROW[row], X(b) - X(a), 34, `${who} ${b - a}秒`, { fs: 12, r: 4, fill: who === 'A' ? C.accSoft : C.goldSoft, stroke: who === 'A' ? C.acc : C.gold });
    const A = () => job('A', 'cpu', 0, 2) + job('A', 'disk', 2, 7) + job('A', 'cpu', 7, 11);
    const legend = () => txt(20, 178, 'A: CPU 2秒 → ディスク 5秒 → CPU 4秒', { a: 'start', fs: 12, w: 700, col: C.acc })
      + txt(290, 178, 'B: CPU 4秒 → ディスク 8秒 → CPU 5秒', { a: 'start', fs: 12, w: 700, col: C.gold });
    const f1 = () => svg(196, base('① 優先するAを、先に埋める') + A() + legend());
    const f2 = () => {
      let s = base('② 空いているところに、Bを埋める') + A() + job('B', 'cpu', 2, 6) + job('B', 'disk', 7, 15) + legend();
      s += arrow(X(6), ROW.cpu + 36, X(7) - 1, ROW.disk - 1, { col: C.ng, sw: 1.8 }) + txt(X(7) + 10, ROW.cpu + 46, 'Bは6秒に使いたいが、空くのは7秒', { fs: 11.5, w: 700, col: C.ng, a: 'start' });
      return svg(196, s);
    };
    const f3 = () => svg(196, base('③ 最後まで埋めると、20秒で終わる') + A() + job('B', 'cpu', 2, 6) + job('B', 'disk', 7, 15) + job('B', 'cpu', 15, 20)
      + line(X(20), 34, X(20), ROW.disk + 40, { col: C.ok, sw: 3 }) + legend());
    const f4 = () => {
      let s = base('④ 使用率は、動いていた時間 ÷ 全体の時間') + A() + job('B', 'cpu', 2, 6) + job('B', 'disk', 7, 15) + job('B', 'cpu', 15, 20);
      s += txt(X(6.5), ROW.cpu + 17, '空', { fs: 11, w: 700, col: C.ng }) + txt(X(13), ROW.cpu + 17, '空き', { fs: 11.5, w: 700, col: C.ng })
        + txt(X(1), ROW.disk + 17, '空き', { fs: 11.5, w: 700, col: C.ng }) + txt(X(17.5), ROW.disk + 17, '空き', { fs: 11.5, w: 700, col: C.ng });
      s += txt(20, 178, 'CPU: (2 + 4 + 4 + 5) ÷ 20 = 75%', { a: 'start', fs: 12.5, w: 700, col: C.ink });
      s += txt(300, 178, 'ディスク: (5 + 8) ÷ 20 = 65%', { a: 'start', fs: 12.5, w: 700, col: C.ink });
      return svg(196, s);
    };
    AP.art['job-chart'] = {
      frames: [
        { svg: f1(), cap: 'ステップ1: 2つのジョブを同時に始め、CPUはAが先に使うとする。まず、Aが使うところを、左から順に埋める。' },
        { svg: f2(), cap: 'ステップ2: Bは、AがCPUを使い終わった2秒から始める。6秒にディスクを使いたくなるが、Aが7秒まで使っているので、1秒待ってから使い始める。' },
        { svg: f3(), cap: 'ステップ3: Bの残りのCPUを埋めると、20秒で全部が終わる。1つずつ順番に動かすと28秒かかるので、同時に動かして8秒早くなった。' },
        { svg: f4(), cap: 'ステップ4: 埋まっているところの長さを足して、全体の20秒で割れば、使用率になる。空いているところが少ないほど、装置をむだなく使えている。' },
      ],
    };
  }

  // ---- タイミングチャートの読み方 ----
  {
    const wave = (vals, x0, w, y, h, col) => {
      const Y = (v) => (v ? y : y + h);
      let d = `M${x0} ${Y(vals[0])}`;
      vals.forEach((v, i) => { d += ` L${x0 + i * w} ${Y(v)} L${x0 + (i + 1) * w} ${Y(v)}`; });
      return path(d, { col, sw: 3 });
    };
    const NO = ['①', '②', '③', '④', '⑤'];
    const X0 = 96, W = 104;
    const sig = { A: [0, 1, 1, 0], B: [0, 0, 1, 1], Y: [1, 1, 0, 1] };
    const YS = { A: 48, B: 98, Y: 148 };
    const chart = (t, digits) => {
      let s = title(t);
      Object.entries(sig).forEach(([k, vals]) => {
        const col = k === 'Y' ? C.gold : C.acc;
        s += txt(46, YS[k] + 14, k === 'Y' ? '出力 Y' : `入力 ${k}`, { fs: 13, w: 700, col });
        s += line(X0, YS[k] + 28, X0 + 4 * W, YS[k] + 28, { col: C.line, sw: 1 });
        s += wave(vals, X0, W, YS[k], 28, col);
        if (digits) vals.forEach((v, i) => { s += txt(X0 + (i + 0.5) * W, YS[k] + (v ? 14 : 15), v, { fs: 14, w: 800, col: C.ink }); });
      });
      if (digits) {
        for (let i = 0; i <= 4; i++) s += line(X0 + i * W, 34, X0 + i * W, 184, { col: C.ink3, dash: true, sw: 1.2 });
        NO.slice(0, 4).forEach((x, i) => { s += txt(X0 + (i + 0.5) * W, 194, x, { fs: 14, w: 700, col: C.ink2 }); });
      } else s += arrow(X0, 194, X0 + 4 * W, 194, { sw: 1.5 }) + txt(X0 - 24, 194, '時間', { fs: 11.5, col: C.ink3 });
      return svg(210, s);
    };
    const table = () => {
      let s = title('③ 表にして、真理値表と見比べる');
      ['', 'A', 'B', 'Y'].forEach((h, r) => {
        s += txt(40, 52 + r * 34, h, { fs: 14, w: 800, col: r === 3 ? C.gold : C.acc });
        NO.slice(0, 4).forEach((x, i) => {
          const v = r === 0 ? x : sig[h][i], on = r === 3 && v === 0;
          s += box(66 + i * 52, 36 + r * 34, 48, 30, String(v), { fs: 14, r: 4, fill: r === 0 ? C.s2 : on ? C.ngSoft : C.surf, col: on ? C.ng : C.ink });
        });
      });
      s += arrow(284, 104, 324, 104, { col: C.ok });
      s += box(334, 40, 206, 128, '', { fill: C.okSoft, stroke: C.ok });
      s += txt(437, 62, 'NAND(ANDの反対)', { fs: 13, w: 800, col: C.ok });
      s += txt(437, 92, 'AもBも1 → 出力は0', { fs: 13, w: 700, col: C.ng }) + txt(437, 116, 'それ以外 → 出力は1', { fs: 13, w: 700, col: C.ink });
      s += txt(437, 146, '4つの区間が、全部合う', { fs: 12, w: 700, col: C.ok });
      s += txt(170, 194, '出力が0になるのは、AもBも1の区間だけ', { fs: 12.5, w: 700, col: C.ink2 });
      return svg(210, s);
    };
    const sr = () => {
      const w = 84, v = { S: [0, 1, 0, 0, 0], R: [0, 0, 0, 1, 0], Q: [0, 1, 1, 0, 0] };
      let s = title('同じ入力なのに出力が違ったら、順序回路');
      [0, 2].forEach((i) => { s += `<rect x="${X0 + i * w}" y="34" width="${w}" height="150" fill="${C.goldSoft}"/>`; });
      Object.entries(v).forEach(([k, vals], r) => {
        const y = 48 + r * 50, col = k === 'Q' ? C.gold : C.acc;
        s += txt(46, y + 14, k === 'Q' ? '出力 Q' : `入力 ${k}`, { fs: 13, w: 700, col });
        s += line(X0, y + 28, X0 + 5 * w, y + 28, { col: C.line, sw: 1 }) + wave(vals, X0, w, y, 28, col);
        vals.forEach((d, i) => { s += txt(X0 + (i + 0.5) * w, y + 15, d, { fs: 14, w: 800, col: C.ink }); });
      });
      for (let i = 0; i <= 5; i++) s += line(X0 + i * w, 34, X0 + i * w, 184, { col: C.ink3, dash: true, sw: 1.2 });
      NO.forEach((x, i) => { s += txt(X0 + (i + 0.5) * w, 196, x, { fs: 14, w: 700, col: i === 0 || i === 2 ? C.gold : C.ink2 }); });
      return svg(212, s);
    };
    AP.art['timing-chart'] = {
      frames: [
        { svg: chart('① 線の上下を読む', false), cap: 'ステップ1: 横が時間で、線が上にあれば1、下にあれば0。このまま眺めていても、どの回路かは分かりにくい。' },
        { svg: chart('② 変わるところで区切り、0と1を書きこむ', true), cap: 'ステップ2: どれかの線が変わるところに縦の線を引き、区間ごとに0と1を読み取る。' },
        { svg: table(), cap: 'ステップ3: 読み取った値を表にすると、AもBも1のときだけ出力が0になる。真理値表と見比べて、NANDだと分かる。' },
        { svg: sr(), cap: 'ステップ4: SRフリップフロップの例。①と③は、SもRも0で同じなのに、出力が違う。S(セット)で1になったことを、覚えているからである。' },
      ],
    };
  }

  // ---- 画素の番地 ----
  {
    const cell = (r, c, t, o = {}) => box(24 + c * 52, 44 + r * 42, 48, 38, t, { fs: 14, r: 4, ...o });
    const grid = (style) => {
      let s = '';
      for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) s += cell(r, c, String(r * 5 + c), style(r, c));
      return s;
    };
    const f1 = () => {
      let s = title('主記憶には、左上から1行ずつ続けて並べる') + grid(() => ({}));
      s += arrow(300, 63, 330, 63, { col: C.acc }) + txt(336, 63, '右へ進み、', { a: 'start', fs: 13, w: 700, col: C.acc });
      s += arrow(300, 105, 330, 105, { col: C.acc }) + txt(336, 105, '行の終わりまで来たら次の行へ', { a: 'start', fs: 13, w: 700, col: C.acc });
      s += txt(336, 150, '横5画素、縦3画素の例', { a: 'start', fs: 12.5, w: 600, col: C.ink3 });
      return svg(190, s);
    };
    const f2 = () => {
      const col = (r, c) => (r < 2 ? { fill: C.accSoft, stroke: C.acc } : c < 3 ? { fill: C.goldSoft, stroke: C.gold } : c === 3 ? { fill: C.okSoft, stroke: C.ok, col: C.ok } : {});
      let s = title('上から3行目、左から4列目の画素の番地は?') + grid(col);
      s += txt(300, 66, '上の行: 2 × 5 = 10個', { a: 'start', fs: 13.5, w: 700, col: C.acc });
      s += txt(300, 94, '同じ行の左: 3個', { a: 'start', fs: 13.5, w: 700, col: C.gold });
      s += txt(300, 122, '前にあるのは 10 + 3 = 13個', { a: 'start', fs: 13.5, w: 800, col: C.ink });
      s += txt(300, 152, '番地 = 先頭 + 13 × 1画素のバイト数', { a: 'start', fs: 13, w: 800, col: C.ok });
      return svg(190, s);
    };
    AP.art['pixel-address'] = {
      frames: [
        { svg: f1(), cap: 'ステップ1: 画素を並べる順番。左上を0番として、右へ数えていき、行の終わりまで来たら次の行の左へ続ける。' },
        { svg: f2(), cap: 'ステップ2: 求めたい画素より前に、何個の画素があるかを数える。上の行の分と、同じ行の左の分を足して、1画素のバイト数を掛ければよい。' },
      ],
    };
  }

  // ---- 同時に残っているファイルの大きさ ----
  {
    const X = (i) => 108 + i * 110;
    const bars = [['ファイル1', 40, 0, 2, C.accSoft, C.acc], ['ファイル2', 50, 1, 3, C.goldSoft, C.gold], ['ファイル3', 30, 2, 4, C.okSoft, C.ok]];
    const draw = (sum) => {
      let s = title(sum ? '縦に足して、いちばん大きいところを探す' : 'ファイルが、いつからいつまで残るかを線にする');
      ['ジョブ1', 'ジョブ2', 'ジョブ3', '終わったあと'].forEach((t, i) => {
        if (sum && i === 1) s += `<rect x="${X(i)}" y="34" width="110" height="174" fill="${C.ngSoft}"/>`;
        s += txt(X(i) + 55, 46, t, { fs: 12.5, w: 700, col: C.ink });
      });
      for (let i = 0; i <= 4; i++) s += line(X(i), 34, X(i), sum ? 208 : 172, { col: C.line, sw: 1.2 });
      bars.forEach(([name, g, a, b, fill, stroke], r) => {
        s += txt(54, 76 + r * 36, name, { fs: 12, w: 700, col: C.ink2 }) + box(X(a) + 3, 62 + r * 36, X(b) - X(a) - 6, 28, `${g}G`, { fs: 13, r: 5, fill, stroke });
      });
      if (sum) {
        s += txt(54, 190, '合計', { fs: 13, w: 800, col: C.ink });
        ['40G', '40 + 50 = 90G', '50 + 30 = 80G', '30G'].forEach((t, i) => { s += txt(X(i) + 55, 190, t, { fs: 12.5, w: 800, col: i === 1 ? C.ng : C.ink2 }); });
      }
      return svg(sum ? 216 : 180, s);
    };
    AP.art['file-peak'] = {
      frames: [
        { svg: draw(false), cap: 'ステップ1: ファイル1はジョブ2が終わると消せる。ファイル2はジョブ3が終わると消せる。いつまで残すかを、横の線で表す。' },
        { svg: draw(true), cap: 'ステップ2: ジョブごとに縦に足すと、いちばん大きいのはジョブ2のときの90G。3つの合計の120Gを用意しなくても、90Gあれば足りる。' },
      ],
    };
  }
})();
