// 図解データ(2025〜2026年に始まった制度・広まってきた技術の図)
(() => {
  const { C, svg, txt, box, arrow } = ArtKit;
  const line = (x1, y1, x2, y2, o = {}) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${o.col || C.line}" stroke-width="${o.sw || 2}" ${o.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
  const bar = (x, y, w, h, fill, r = 4) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
  const title = (t, col = C.ink) => txt(280, 18, t, { fs: 13.5, w: 800, col });

  // ---- 言語モデルが、続きの言葉を1つずつ選ぶ ----
  {
    // read: それまでの文章 / cand: 続きの候補と、選ばれやすさ(説明のための例)
    const step = (words, focus, cand, added) => {
      let s = title('ここまでの文章を読んで、続きの言葉を予想する');
      const w = words.map((t) => t.length * 15 + 22), total = w.reduce((a, b) => a + b + 8, -8);
      let x = 280 - (total + 78) / 2;
      const at = [];
      words.forEach((t, i) => {
        const on = focus.includes(i), last = added && i === words.length - 1;
        s += box(x, 74, w[i], 34, t, { fs: 14, fill: last ? C.okSoft : on ? C.accSoft : C.surf, stroke: last ? C.ok : on ? C.acc : C.line, col: last ? C.ok : on ? C.acc : C.ink });
        at.push(x + w[i] / 2); x += w[i] + 8;
      });
      s += box(x, 74, 70, 34, '?', { fs: 15, dash: true, stroke: C.gold, col: C.gold });
      const q = x + 35;
      // 注目する言葉からの線(太いほど、強く注目)
      focus.forEach((i, k) => { s += `<path d="M ${q} 72 Q ${(q + at[i]) / 2} ${38 + k * 6} ${at[i]} 72" fill="none" stroke="${C.acc}" stroke-width="${k ? 1.5 : 3}"/>`; });
      s += txt(280, 130, '線: どの言葉に注目しているか(太いほど強い)', { fs: 11.5, col: C.ink3 });
      cand.forEach(([t, p], i) => {
        const y = 156 + i * 26;
        s += txt(196, y, t, { a: 'end', fs: 13, w: i ? 500 : 800, col: i ? C.ink2 : C.ok });
        s += bar(208, y - 8, 240, 16, C.s2) + bar(208, y - 8, Math.max(4, p * 2.4), 16, i ? C.ink3 : C.ok);
        s += txt(458, y, `${p}%`, { a: 'start', fs: 12, w: i ? 500 : 800, col: i ? C.ink2 : C.ok });
      });
      return svg(262, s);
    };
    AP.art['llmnext'] = {
      frames: [
        { svg: step(['日本', 'の', '首都', 'は'], [2, 0], [['東京', 92], ['京都', 4], ['大阪', 2], ['その他', 2]]),
          cap: '「日本の首都は」の続きを予想する。注意機構が「首都」と「日本」に強く注目し、いちばんありそうな「東京」を選ぶ(数字は、説明のための例)。' },
        { svg: step(['日本', 'の', '首都', 'は', '東京'], [4, 3], [['です', 64], ['で', 21], ['に', 9], ['その他', 6]], true),
          cap: '選んだ「東京」を文章に足して、また続きを予想する。これをくり返すと、文章ができる。「正しいか」ではなく「ありそうか」で選ぶので、間違いも自然な文章で出てくる。' },
      ],
    };
  }

  // ---- ランサムウェアの手口の変化 ----
  {
    const X = [20, 206, 392], W = 148;
    const col = (i, name, enc, leak, back, on) => {
      const x = X[i], c = x + W / 2, dim = on ? {} : { col: C.ink3 };
      let s = box(x, 38, W, 34, name, { fs: 12.5, fill: on ? C.ngSoft : C.s2, stroke: on ? C.ng : C.line, col: on ? C.ng : C.ink3 });
      s += box(x, 84, W, 44, enc ? 'データを暗号化\n(業務が止まる)' : '暗号化しない\n(業務は動いたまま)', { fs: 11.5, fill: enc && on ? C.goldSoft : C.surf, stroke: enc && on ? C.gold : C.line, dash: !enc, ...(on ? { col: enc ? C.gold : C.ink2 } : dim) });
      s += box(x, 140, W, 44, leak ? 'データを盗み出す\n(公開するとおどす)' : '盗み出さない', { fs: 11.5, fill: leak && on ? C.goldSoft : C.surf, stroke: leak && on ? C.gold : C.line, dash: !leak, ...(on ? { col: leak ? C.gold : C.ink2 } : dim) });
      s += arrow(c, 188, c, 206, { col: on ? C.ink2 : C.line });
      s += box(x, 210, W, 44, back[0], { fs: 11.5, fill: on ? (back[1] ? C.okSoft : C.ngSoft) : C.surf, stroke: on ? (back[1] ? C.ok : C.ng) : C.line, col: on ? (back[1] ? C.ok : C.ng) : C.ink3 });
      return s;
    };
    const draw = (k) => svg(266, title('おどしの材料が変わり、バックアップだけでは足りなくなった')
      + col(0, 'これまでの手口', true, false, ['バックアップが\nあれば元に戻せる', true], k >= 0)
      + col(1, '二重脅迫', true, true, ['元に戻せても、\n公開は止められない', false], k >= 1)
      + col(2, 'ノーウェアランサム', false, true, ['バックアップは\n役に立たない', false], k >= 2));
    AP.art['extort'] = {
      frames: [
        { svg: draw(0), cap: 'これまでのランサムウェア: データを暗号化して業務を止め、「戻してほしければ払え」とおどす。バックアップがあれば、払わずに元に戻せる。' },
        { svg: draw(1), cap: '二重脅迫: 暗号化する前にデータを盗み出し、「払わなければ公開する」ともおどす。バックアップで業務は戻せても、公開は止められない。' },
        { svg: draw(2), cap: 'ノーウェアランサム: 暗号化はせず、盗んだデータの公開だけでおどす。業務が止まらないので、気付きにくい。侵入を防ぐことと、早く気付くことが大切になる。' },
      ],
    };
  }

  // ---- カーボンフットプリント(シャツ1枚の例) ----
  {
    const parts = [['原料', 1.6], ['製造', 2.4], ['輸送', 0.3], ['使用', 1.2], ['廃棄', 0.5]];
    const sum = parts.reduce((a, [, v]) => a + v, 0), X0 = 30, U = 500 / sum;
    const top = parts.reduce((m, p, i) => (p[1] > parts[m][1] ? i : m), 0); // いちばん多い所だけを目立たせる
    let s = title('シャツ1枚のカーボンフットプリント(例)');
    parts.forEach(([t], i) => { s += box(22 + i * 106, 42, 92, 36, t, i === top ? { fs: 13, fill: C.accSoft, stroke: C.acc, col: C.acc } : { fs: 13 }); if (i < 4) s += arrow(115 + i * 106, 60, 127 + i * 106, 60); });
    let x = X0;
    parts.forEach(([t, v], i) => {
      const w = v * U, c = x + w / 2;
      s += line(68 + i * 106, 80, c, 116, { col: C.line, sw: 1.5 }) + `<g opacity="${i === top ? 1 : i % 2 ? 0.45 : 0.65}">${bar(x + 1, 118, w - 2, 34, i === top ? C.acc : C.ink3, 3)}</g>`;
      s += txt(c, 168, `${v}`, { fs: 12.5, w: 800, col: i === top ? C.acc : C.ink }) + txt(c, 184, t, { fs: 11, col: C.ink2 });
      x += w;
    });
    s += line(X0, 200, X0 + 500, 200, { col: C.ink3 }) + line(X0, 194, X0, 206, { col: C.ink3 }) + line(X0 + 500, 194, X0 + 500, 206, { col: C.ink3 });
    s += txt(280, 222, `合計 ${sum.toFixed(1)} kg(二酸化炭素に直した量)`, { fs: 13.5, w: 800, col: C.ink });
    AP.art['cfp'] = {
      frames: [{ svg: svg(238, s), cap: '製品の一生(原料から廃棄まで)で出る温室効果ガスを、すべて足して二酸化炭素の量で表す。どこを減らすと効くかも分かる。この例では、いちばん多い「製造」から取り組む(数字は、説明のための例)。' }],
    };
  }

  // ---- 可観測性: メトリクス → トレース → ログ ----
  {
    const tabs = (k) => ['メトリクス', 'トレース', 'ログ'].map((t, i) => box(40 + i * 166, 34, 148, 30, `${['①', '②', '③'][i]} ${t}`, { fs: 12.5, fill: i === k ? C.accSoft : C.surf, stroke: i === k ? C.acc : C.line, col: i === k ? C.acc : C.ink3 })).join('')
      + [0, 1].map((i) => arrow(189 + i * 166, 49, 204 + i * 166, 49)).join('');
    // ① 数値のグラフ
    const pts = [[60, 190], [100, 188], [140, 192], [180, 187], [220, 190], [260, 186], [300, 189], [340, 150], [380, 112], [420, 104], [460, 108], [500, 102]];
    const m = tabs(0) + line(50, 206, 520, 206, { col: C.ink3 }) + line(50, 84, 50, 206, { col: C.ink3 })
      + `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${C.ng}" stroke-width="3" stroke-linejoin="round"/>`
      + line(320, 84, 320, 206, { col: C.gold, dash: true }) + txt(312, 96, '14:02 から遅くなった', { a: 'end', fs: 12, w: 700, col: C.gold })
      + txt(58, 78, '応答の時間', { a: 'start', fs: 11.5, w: 700, col: C.ink2 }) + txt(520, 222, '時刻', { a: 'end', fs: 11.5, w: 700, col: C.ink2 });
    // ② 1つの要求が通った道すじ
    const spans = [['画面', 0, 100, C.ink3], ['注文', 4, 92, C.ink3], ['会員', 8, 9, C.ink3], ['在庫', 20, 72, C.ng], ['支払い', 93, 3, C.ink3]];
    const t = tabs(1) + txt(130, 82, '0秒', { a: 'start', fs: 11, col: C.ink3 }) + txt(530, 82, '5秒', { a: 'end', fs: 11, col: C.ink3 })
      + spans.map(([n, a, w, c], i) => { const y = 94 + i * 25, hot = c === C.ng; return txt(118, y + 9, n, { a: 'end', fs: 12.5, w: hot ? 800 : 500, col: hot ? C.ng : C.ink2 }) + bar(130, y, 400, 18, C.s2) + bar(130 + a * 4, y, Math.max(6, w * 4), 18, c); }).join('')
      + txt(280, 226, '在庫のサービスで、時間がかかっている', { fs: 12.5, w: 800, col: C.ng });
    // ③ 文字の記録
    const rows = [['14:02:01', '在庫: 要求を受け付けました', 0], ['14:02:01', '在庫: DBに接続します', 0], ['14:02:04', '在庫: DBに接続できません(時間切れ)', 1], ['14:02:04', '在庫: もう一度接続します', 0]];
    const l = tabs(2) + rows.map(([h, s, hot], i) => {
      const y = 82 + i * 31;
      return `<rect x="40" y="${y}" width="480" height="26" rx="5" fill="${hot ? C.ngSoft : C.s2}" ${hot ? `stroke="${C.ng}" stroke-width="1.5"` : ''}/>`
        + txt(54, y + 13, h, { a: 'start', fs: 12, w: 700, col: C.ink3 }) + txt(130, y + 13, s, { a: 'start', fs: 12.5, w: hot ? 800 : 500, col: hot ? C.ng : C.ink });
    }).join('') + txt(280, 224, '原因は、在庫のデータベースにつながらないこと', { fs: 12.5, w: 800, col: C.ng });
    AP.art['o11y'] = {
      frames: [
        { svg: svg(240, title('応答が遅い原因を、3つのデータでしぼり込む') + m), cap: '① メトリクス(数値)で気付く: 応答の時間のグラフが、14:02から急に上がっている。ただし、どこが遅いのかは分からない。' },
        { svg: svg(240, title('応答が遅い原因を、3つのデータでしぼり込む') + t), cap: '② トレース(通った道すじ)で場所をしぼる: 1つの要求が通ったサービスを、時間の順に並べると、在庫のサービスでほとんどの時間を使っている。' },
        { svg: svg(240, title('応答が遅い原因を、3つのデータでしぼり込む') + l), cap: '③ ログ(文字の記録)で原因を調べる: 在庫のサービスの記録を読むと、データベースに接続できずに待っていたことが分かる。' },
      ],
    };
  }
})();
