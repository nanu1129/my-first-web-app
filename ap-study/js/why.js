// 選択肢ごとのひとこと: 答え合わせのあと、不正解の選択肢に「それは何か・なぜ違うか」を添える
// 探す順: 問題ごとの説明(問題に書いた why か、AP.choiceNotes) → 用語の意味(AP.choiceGloss) → 用語カード(AP.terms)
const Why = (() => {
  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }
  const norm = (s) => String(s).normalize('NFKC').replace(/[\s・「」]/g, '').toLowerCase();
  // 「一貫性(Consistency)」のような用語は、かっこの前だけでも、かっこの中の別名でも引けるようにする
  // (1文字だけになるものと、数字だけになるものは除く。「O(1)」が「O」で別の用語に、
  //  「IN (100, 200)」の意味が計算問題の選択肢「200」に当たってしまうため)
  const PAREN = /^([^()]+)\(([^()]+)\)$/;
  const parenOf = (s) => String(s).normalize('NFKC').match(PAREN);
  const keysOf = (term) => {
    const m = parenOf(term);
    return [norm(term), ...(m ? [m[1], ...m[2].split(/[、,/=]/)].map(norm).filter((k) => k.length > 1 && !/^[\d.,]+$/.test(k)) : [])];
  };

  let maps = null; // [選択肢のために書いた意味, 用語カード]。「分野:用語」と「用語」の両方で引く
  function build() {
    const gloss = new Map(), cards = new Map();
    const put = (map, key, text) => { if (!map.has(key)) map.set(key, text); };
    Object.entries(AP.choiceGloss || {}).forEach(([term, text]) => {
      // 「security:可用性」のように分野を付けた意味は、その分野の問題でだけ使う
      const part = AP.parts.find((p) => term.startsWith(`${p.id}:`));
      const name = part ? term.slice(part.id.length + 1) : term;
      keysOf(name).forEach((k) => put(gloss, part ? `${part.id}:${k}` : k, text));
    });
    AP.terms.forEach((t) => keysOf(t.term).forEach((k) => { put(cards, `${t.partId}:${k}`, t.def); put(cards, k, t.def); }));
    maps = [gloss, cards];
  }
  function meaning(choice, partId) {
    if (!maps) build();
    const m = parenOf(choice);
    const names = [norm(choice), ...(m && norm(m[1]).length > 1 ? [norm(m[1])] : [])];
    for (const k of names) for (const map of maps) {
      const hit = map.get(`${partId}:${k}`) || map.get(k);
      if (hit) return hit;
    }
    return '';
  }

  // q: 出題中の問題(選択肢は並べ替えられていることがある) / i: 画面での選択肢の番号
  function note(q, i) {
    if (i === q.answer) return '';
    const own = q.why || (AP.choiceNotes || {})[q.qid];
    const at = q._order ? q._order[i] : i; // データ上の並びでの番号
    return (own && own[at]) || meaning(q.choices[i], q.partId);
  }

  // 「(24 ÷ 1.5 ÷ 0.8)」のような式は、途中で改行せず、ひとまとまりで次の行へ送る(狭い画面で読みにくいため)
  const html = (s) => esc(s).replace(/\((?:[^()]|\([^()]*\))*\)。?/g, (m) => (/\d.*[×÷+−]/.test(m) ? `<span class="note-calc">${m}</span>` : m));

  // 答え合わせのあと、選択肢の下に添える
  function tag(q, i) {
    const n = note(q, i);
    return n ? `<span class="choice-note">${html(n)}</span>` : '';
  }
  // 結果の見直し: 自分が選んだ選択肢が、なぜ違うのか
  function review(q, i) {
    const n = note(q, i);
    return n ? `<p class="rv-why"><b>選んだ「${esc(q.choices[i])}」は…</b> ${html(n)}</p>` : '';
  }

  return { note, tag, review };
})();
