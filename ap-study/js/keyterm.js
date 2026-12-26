// 教材の本文で、大事な言葉に印(蛍光ペンのような線)を付ける。付けるのは、段落の中の次の3つ:
//   1. 「〜を○○といいます」「〜を○○と呼びます」の ○○ (意味を説明しているところ)
//   2. 文の頭の「○○は、…」「○○とは、…」の ○○ (カタカナか英字で始まる言葉だけ)
//   3. 用語カードにある言葉が、そのユニットではじめて出てきたところ
// 印だらけになると、どこが大事か分からなくなるので、同じ言葉には1回しか付けない。箇条書きの見出し(もともと太字)に
// なっている言葉と、あとで 1 の形で説明する言葉は、先に出てきても付けない。
// 本文の文字列には手を入れない(検索・読みかけの位置・★の印が、本文の文字をそのまま使うため)
const KeyTerm = (() => {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // 「変更の消失(ロストアップデート)」は、どちらの呼び方でも同じ言葉とみなす
  function names(term) {
    const m = String(term).trim().match(/^([^()]+)\(([^()]+)\)$/);
    return (m ? [m[1], ...m[2].split(/[、,/=]/)] : [String(term)]).map((x) => x.trim())
      .filter((x) => [...x].length >= 2 && !/^[\d.,]+$/.test(x));
  }

  // すぐ前か後ろに、かな以外の文字が続くときは、もっと長い言葉の一部なので拾わない
  // (「非正規化」の中の「正規化」、「MACアドレス」の中の「MAC」など)
  const inWord = (c) => !!c && /[ァ-ヶー一-龠々A-Za-z0-9.+#/-]/.test(c);

  // どの本にも出てくる普通の言葉には付けない
  const PLAIN = new Set(['テスト', 'システム', 'プログラム', 'メール', 'ソースコード', 'データ量', 'データベース', '監査', 'ポリシー',
    'セキュリティ対策', 'ITサービス', 'サイバー攻撃', 'OS', 'CPU', 'コンピュータ', 'ソフトウェア', 'ハードウェア', 'サーバ']);

  const DEFINE = /(?:を|は|が|、|。|「|^)([^をは、。「」]{2,34}?(?:\([^()、。]{1,20}\))?)と(?:いい|呼び|呼ばれ)(?=ます|、)/g;
  const LEAD = /^(?:とって|まとめて|あわせて|合わせて|略して|特に)?\s*/; // 「頭文字をとって CIA と呼びます」の「とって」は、言葉に入れない
  const TOPIC = /(?:^|。)((?:[ァ-ヶー]{3,}|[A-Z][A-Za-z0-9+./-]+)[ァ-ヶーA-Za-z0-9・一-龠々]*(?:\([^()、。]{1,20}\))?)(?:とは|は)、?/g;
  const HEAD = /^[・\u2460-\u2473]\s*([^:：。]{1,32})(?:: |：)/; // 箇条書きの「用語: 説明」

  // 1つの段落の中の、説明している言葉の場所
  function defined(line) {
    return [...line.matchAll(DEFINE)].map((m) => {
      const word = m[1].replace(LEAD, '').trimEnd();
      const at = m.index + m[0].indexOf(m[1]) + m[1].length - m[1].replace(LEAD, '').length;
      return [at, at + word.length];
    }).filter(([a, b]) => b - a >= 2 && (line.slice(a, b).match(/[()]/g) || []).length % 2 === 0); // かっこの途中から拾ったものは除く
  }

  let dict = null; // 用語カードの言葉(長いものから探す)
  const words = () => {
    if (!dict) dict = [...new Set(AP.terms.flatMap((t) => names(t.term)))].sort((a, b) => b.length - a.length);
    return dict;
  };

  // ユニットごとに作り、段落を上から順に渡す
  function marker(unit) {
    const seen = new Set();
    const lines = unit.sections.flatMap((s) => s.body.split('\n'));
    lines.forEach((line) => {
      const head = line.match(HEAD);
      if (head) names(head[1]).forEach((k) => seen.add(k));
      else defined(line).forEach(([a, b]) => names(line.slice(a, b)).forEach((k) => seen.add(k)));
    });
    const marked = new Set(); // 1 の形で、もう印を付けた言葉
    return (line) => {
      const spots = [];
      const free = (a, b) => spots.every(([x, y]) => b <= x || a >= y);
      defined(line).forEach(([a, b]) => {
        const keys = names(line.slice(a, b));
        if (keys.some((k) => marked.has(k)) || !free(a, b)) return;
        keys.forEach((k) => marked.add(k));
        spots.push([a, b]);
      });
      // はじめて出てきた言葉。前から順に見ていく。「認証局(CA)」のように、すぐ後ろのかっこの中も用語なら、まとめて1つの印にする
      const found = [...line.matchAll(TOPIC)].map((m) => { const at = m.index + m[0].indexOf(m[1]); return [at, at + m[1].length, names(m[1])]; });
      words().forEach((k) => {
        if (seen.has(k)) return;
        for (let i = line.indexOf(k); i >= 0; i = line.indexOf(k, i + 1)) {
          const end = i + k.length;
          if (!inWord(line[i - 1]) && !inWord(line[end])) { found.push([i, end, [k]]); break; }
        }
      });
      found.sort((x, y) => x[0] - y[0] || y[1] - x[1]).forEach(([from, to, keys]) => {
        if (keys.some((k) => seen.has(k) || PLAIN.has(k)) || !free(from, to)) return;
        const also = line.slice(to).match(/^\(([^()、。]{1,24})\)/);
        const wide = !!also && words().includes(also[1]) && free(from, to + also[0].length);
        [...keys, ...(wide ? [also[1]] : [])].forEach((k) => seen.add(k));
        spots.push([from, wide ? to + also[0].length : to]);
      });
      spots.sort((x, y) => x[0] - y[0]);
      let html = '', at = 0;
      spots.forEach(([a, b]) => { html += `${esc(line.slice(at, a))}<b class="kt">${esc(line.slice(a, b))}</b>`; at = b; });
      return html + esc(line.slice(at));
    };
  }
  return { marker, names };
})();
