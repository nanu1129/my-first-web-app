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
})();
