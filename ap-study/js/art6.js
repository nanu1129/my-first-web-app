// 図解データ(教材のわかりやすさの見直しで追加した図)
(() => {
  const { C, svg, txt, box, arrow } = ArtKit;

  // ---- 仮想記憶とページング(アニメ) ----
  {
    const PY = (i) => 40 + i * 32; // 左の「ページ i+1」の上端
    const FY = (j) => 44 + j * 34; // 主記憶の枠 j の上端
    // step 0: 必要なページだけ主記憶に / 1: ページフォールト / 2: ページアウト / 3: ページイン
    function frame(step) {
      const mem = step < 3 ? [1, 2, 3] : [1, 2, 5];
      const disk = step < 3 ? [4, 5, 6] : [3, 4, 6];
      let s = txt(95, 22, 'プログラム(仮想記憶)', { fs: 12.5, w: 800, col: C.ink });
      s += txt(410, 22, '主記憶(枠は3つ)', { fs: 12.5, w: 800, col: C.ink });
      s += txt(250, 22, 'ページテーブルで対応づけ', { fs: 11, col: C.ink3 });
      for (let p = 1; p <= 6; p++) {
        const inMem = mem.includes(p);
        const fault = step === 1 && p === 5;
        s += box(40, PY(p - 1), 110, 26, `ページ${p}`, {
          fs: 12,
          fill: fault ? C.ngSoft : inMem ? C.accSoft : C.s2,
          stroke: fault ? C.ng : inMem ? C.acc : C.line,
          col: fault ? C.ng : inMem ? C.ink : C.ink3,
        });
      }
      mem.forEach((p, j) => {
        const out = step === 2 && p === 3;
        const fresh = step === 3 && p === 5;
        s += box(350, FY(j), 120, 28, `ページ${p}`, {
          fs: 12,
          fill: out ? C.ngSoft : fresh ? C.okSoft : C.surf,
          stroke: out ? C.ng : fresh ? C.ok : C.acc,
          col: out ? C.ng : C.ink,
        });
        s += arrow(152, PY(p - 1) + 13, 346, FY(j) + 14, { col: fresh ? C.ok : C.acc, sw: 1.6 });
      });
      s += box(326, 176, 168, 60, '', { fill: C.s2 });
      s += txt(410, 192, '補助記憶(ディスク)', { fs: 11.5, w: 700, col: C.ink2 });
      s += txt(410, 218, disk.map((p) => `ページ${p}`).join('  '), { fs: 11.5, col: C.ink2 });
      if (step === 1) s += txt(180, 248, 'ページ5は主記憶にない → ページフォールト', { fs: 12, w: 800, col: C.ng });
      if (step === 2) s += arrow(392, 144, 392, 174, { col: C.ng, label: 'ページアウト', dx: 52, dy: 0 });
      if (step === 3) s += arrow(428, 174, 428, 144, { col: C.ok, label: 'ページイン', dx: 46, dy: 0 });
      return svg(262, s);
    }
    AP.art['paging'] = {
      frames: [
        { svg: frame(0), cap: 'ステップ1: プログラムをページに区切り、いま使うページだけを主記憶に置く(残りは補助記憶)。どのページが主記憶のどこにあるかは、ページテーブルで管理する。' },
        { svg: frame(1), cap: 'ステップ2: ページ5を使おうとしたが、主記憶にない。これがページフォールト。補助記憶から読み込む必要がある。' },
        { svg: frame(2), cap: 'ステップ3: 主記憶に空きがないので、置換えアルゴリズムで追い出すページを選ぶ。LRUなら、いちばん長く使われていないページ(ここではページ3)を補助記憶へ書き出す(ページアウト)。' },
        { svg: frame(3), cap: 'ステップ4: 空いた枠にページ5を読み込む(ページイン)。この入れ替えばかりが起きて処理が進まなくなるのが、スラッシング。' },
      ],
    };
  }

  // ---- デッドロックと、その防ぎ方(アニメ) ----
  {
    function frame(ordered) {
      let s = box(40, 88, 120, 48, 'タスクA', { fs: 14 });
      s += box(400, 88, 120, 48, 'タスクB', { fs: 14 });
      s += box(220, 18, 120, 40, '資源1', { fs: 13, fill: C.goldSoft, stroke: C.gold });
      s += box(220, 168, 120, 40, '資源2', { fs: 13, fill: C.goldSoft, stroke: C.gold });
      // 資源 → タスク: 確保している / タスク → 資源: 待っている(破線)
      s += arrow(220, 42, 162, 92, { col: C.acc, label: '確保中', dx: -18, dy: -10 });
      if (!ordered) {
        s += arrow(162, 132, 218, 180, { col: C.ng, dash: true, label: '待っている', dx: -34, dy: 8 });
        s += arrow(340, 186, 398, 134, { col: C.acc, label: '確保中', dx: 22, dy: 10 });
        s += arrow(398, 92, 342, 44, { col: C.ng, dash: true, label: '待っている', dx: 36, dy: -8 });
        s += txt(280, 103, '待ち合いの輪ができる', { fs: 12.5, w: 800, col: C.ng });
        s += txt(280, 122, '→ 両方とも止まる', { fs: 12, w: 700, col: C.ng });
      } else {
        s += arrow(162, 132, 218, 180, { col: C.ok, label: '次に確保できる', dx: -46, dy: 8 });
        s += arrow(398, 92, 342, 44, { col: C.ink3, dash: true, label: '空くのを待つ', dx: 40, dy: -8 });
        s += txt(280, 103, '待ち合いの輪ができない', { fs: 12.5, w: 800, col: C.ok });
        s += txt(280, 122, '→ Aが終われば、Bも進める', { fs: 12, w: 700, col: C.ok });
      }
      return svg(222, s);
    }
    AP.art['deadlock'] = {
      frames: [
        { svg: frame(false), cap: 'デッドロック: タスクAは資源1を確保したまま資源2を待ち、タスクBは資源2を確保したまま資源1を待つ。待ち合いが輪になり、どちらも先へ進めない。' },
        { svg: frame(true), cap: '防ぎ方: どのタスクも「資源1 → 資源2」の順に確保すると決めておく。Bは資源1が空くまで待つだけで、資源2を先に取らないので、待ち合いの輪ができない。' },
      ],
    };
  }

  // ---- 網羅基準の強さ(静止画)。文字が主役の図なので、スマホの幅でも読めるよう縦長に描く ----
  {
    const rows = [
      ['命令網羅', '最少1ケース', 80, 0.45],
      ['判定条件網羅(分岐網羅)', '最少2ケース', 160, 0.62],
      ['判定条件/条件網羅', '最少2ケース', 240, 0.8],
      ['複数条件網羅', '最少4ケース', 324, 1],
    ];
    let s = '';
    rows.forEach(([name, min, w, op], i) => {
      const y = 16 + i * 50;
      s += txt(8, y, name, { a: 'start', fs: 14, w: 800, col: C.ink });
      s += txt(332, y, min, { a: 'end', fs: 12.5, w: 700, col: C.acc });
      s += `<rect x="8" y="${y + 13}" width="${w}" height="14" rx="7" fill="${C.acc}" opacity="${op}"/>`;
    });
    s += box(8, 214, 324, 58, '', { fill: C.surf, stroke: C.ng, dash: true, r: 10 });
    s += txt(20, 233, '条件網羅は、この並びの外', { a: 'start', fs: 13.5, w: 800, col: C.ng });
    s += txt(320, 233, '最少2ケース', { a: 'end', fs: 12.5, w: 700, col: C.ink2 });
    s += txt(20, 256, '判定条件網羅(分岐網羅)を満たすとは限らない', { a: 'start', fs: 12, col: C.ink2 });
    AP.art['coverage-ladder'] = {
      frames: [{
        svg: `<svg class="art-svg is-narrow" viewBox="0 0 340 280" role="img">${s}</svg>`,
        cap: '網羅基準の強さ。下の基準ほど強く、満たせばそれより上の基準もすべて満たす(最少のケース数は、条件が2つの「かつ」の例)。条件網羅は、分岐網羅を満たすとは限らないので、この並びに入らない。',
      }],
    };
  }

  // ---- 磁気ディスクのアクセス時間(アニメ) ----
  {
    const X = 160, Y = 128;
    const at = (r, deg) => [X + r * Math.cos(deg * Math.PI / 180), Y + r * Math.sin(deg * Math.PI / 180)].map((v) => Math.round(v * 10) / 10);
    const arc = (r, a, b, o) => { const p = at(r, a), q = at(r, b); return `<path d="M${p} A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${q}" fill="none" stroke="${o.col}" stroke-width="${o.sw}" ${o.cap ? 'stroke-linecap="round"' : ''}/>`; };
    const ROWS = [['① シーク時間', 'ヘッドを動かす'], ['② 回転待ち時間', '平均は半回転'], ['③ データ転送時間', '読み取る']];
    // step 0: ヘッドを目的のトラックへ / 1: データが回ってくるのを待つ / 2: 読み取る
    function frame(step) {
      const head = step === 0 ? 94 : 62;          // ヘッドの位置(中心からの距離)
      const from = step === 2 ? -4 : 150;         // 目的のデータがある角度
      let s = `<circle cx="${X}" cy="${Y}" r="108" fill="${C.s2}" stroke="${C.line}" stroke-width="1.5"/>`;
      [94, 78, 62, 46].forEach((r) => { s += `<circle cx="${X}" cy="${Y}" r="${r}" fill="none" stroke="${r === 62 ? C.acc : C.line}" stroke-width="${r === 62 ? 2.5 : 1.5}"/>`; });
      s += arc(62, from, from + 50, { col: C.gold, sw: 11 });
      s += `<circle cx="${X}" cy="${Y}" r="16" fill="${C.surf}" stroke="${C.ink3}" stroke-width="1.5"/>`;
      if (step > 0) { // 円盤の回る向き
        s += arc(120, 200, 262, { col: step === 1 ? C.acc : C.ink3, sw: 2.5, cap: true });
        const [tx, ty] = at(120, 264);
        s += `<polygon points="${tx + 11},${ty} ${tx - 2},${ty - 6.5} ${tx - 1},${ty + 6.5}" fill="${step === 1 ? C.acc : C.ink3}"/>`;
      }
      s += `<line x1="306" y1="226" x2="${X + head}" y2="${Y}" stroke="${C.ink2}" stroke-width="6" stroke-linecap="round"/>`;
      s += `<circle cx="306" cy="226" r="9" fill="${C.ink2}"/>`;
      s += `<circle cx="${X + head}" cy="${Y}" r="7.5" fill="${step === 2 ? C.gold : C.acc}" stroke="${C.surf}" stroke-width="2"/>`;
      s += txt(300, 252, '磁気ヘッド', { fs: 15, w: 700, col: C.ink2 });
      if (step === 0) s += arrow(X + 92, Y - 16, X + 66, Y - 16, { col: C.acc, sw: 2.5 });
      s += txt(step === 2 ? 196 : 96, 252, '読みたいデータ', { fs: 15, w: 700, col: C.gold });
      s += step === 2 ? `<line x1="196" y1="240" x2="204" y2="182" stroke="${C.gold}" stroke-width="1.5"/>` : `<line x1="92" y1="240" x2="100" y2="146" stroke="${C.gold}" stroke-width="1.5"/>`;
      ROWS.forEach(([a, b], i) => {
        const on = i === step;
        s += box(346, 14 + i * 66, 206, 56, '', { fill: on ? C.accSoft : i < step ? C.okSoft : C.surf, stroke: on ? C.acc : C.line });
        s += txt(358, 33 + i * 66, a, { a: 'start', fs: 17, w: 800, col: on || i < step ? C.ink : C.ink3 });
        s += txt(358, 55 + i * 66, b, { a: 'start', fs: 14, col: on || i < step ? C.ink2 : C.ink3 });
      });
      s += txt(450, 234, '合計がアクセス時間', { fs: 17, w: 800, col: C.ink });
      return svg(262, s);
    }
    AP.art['diskaccess'] = {
      frames: [
        { svg: frame(0), cap: 'ステップ1: 磁気ヘッドを、目的のデータがあるトラックまで動かす。これにかかるのがシーク時間。' },
        { svg: frame(1), cap: 'ステップ2: 円盤が回って、目的のデータがヘッドの下に来るのを待つ。これが回転待ち時間。すぐ来ることも、ほぼ1回転待つこともあるので、平均は半回転ぶん。' },
        { svg: frame(2), cap: 'ステップ3: ヘッドの下をデータが通りすぎる間に読み取る。これがデータ転送時間。1回転で、トラック1本ぶんを読める。' },
      ],
    };
  }
})();
