// 折り返しの調整。HTML にしたあとの文字列に使う(教材・問題・解説・要点・選択肢の説明)。
//   ・「1 − (1 − A)(1 − B)」「15 × 15 = 225」のような短い式は、途中で改行せず、ひとまとまりで次の行へ送る。
//     狭い画面では、式が途中で切れると読み違えやすいため
//   ・長い式は「=」の前で切る。それでも長いところは「×」や「+」の前で切る
//     (次の行が記号で始まるほうが、式の続きだと分かりやすい)
//   ・「約95%」「第3正規形」「問9」「3か月」は、数字との間で切らない。
//     文節で折り返すブラウザ(style.css の word-break: auto-phrase)が、ここを取り違えて「約 / 95%」と切ることがあるため
//   ・「E-R図」「SHA-256」「J-CSIP」のような短い名前は、ハイフンの後ろで切らない
// 文字は変えないので、検索や★の印には影響しない
const Wrap = (() => {
  const SHORT = 13.2; // ここまでは、どの画面の幅でも1行に入る(全角の文字数)
  const NAME = 8; // ハイフンでつながる名前は、ここまでをひとまとまりにする
  const WIDE = 16; // かっこの中の式は、ここまでをひとまとまりにする。入りきらない幅では、中で折り返す

  const WORD = '[A-Za-z0-9.,%!/√\\u00B2\\u00B3\\u00B9\\u2070-\\u209C\\u1D43-\\u1DBF\\u0391-\\u03C9ァ-ヶー一-龠々]';
  const PAREN = '\\((?:[^()<>]|\\([^()<>]*\\))*\\)';
  const TERM = `[−+]?(?:${WORD}|${PAREN})+`;
  const EQ = '=≦≧≒≠', OPS = `−×÷+${EQ}`;
  const NEXT = ` ?[${OPS}] ?${TERM}`;
  const SPOT = new RegExp([
    `([${OPS}] ${TERM}(?:${NEXT})*|${TERM}(?:${NEXT})+)`, // 式
    `(${PAREN})(。?)`,
    '(?:約|第|問)\\d[\\d.,]*%?|\\d+か[所月国年条]',
    '([A-Za-z0-9]+(?:-[A-Za-z0-9]+)+図?)', // ハイフンでつながる名前
  ].join('|'), 'g');
  const LEAD = new RegExp(`^[${OPS}] (?:${WORD}+(?:\\([A-Za-z0-9]+\\))?|${PAREN})(?=\\()`);
  const GROUP = new RegExp(PAREN, 'g'), HAS_OP = new RegExp(`[${OPS}]`);

  // 字の幅(全角を1とする)。本文の書体 IBM Plex Sans JP で測った値を、似た幅の字でまとめたもの
  const SIZES = [[/ /, 0.27], [/[.,!/:;|()'ijlt\u00B2\u00B3\u00B9\u2070-\u209C-]/, 0.36], [/[MWmw%]/, 0.9], [/[A-Z0-9+=]/, 0.66], [/[!-~\u0391-\u03C9]/, 0.58]];
  const width = (html) => [...html.replace(/&[a-z]+;/g, '=')].reduce((n, c) => n + (SIZES.find(([re]) => re.test(c)) || [0, 1.02])[1], 0);
  const nb = (s) => `<span class="nb">${s}</span>`;
  const isCalc = (s) => / [−×÷+=] /.test(s) || /\d.*[−×÷+]/.test(s);

  // かっこの外にある「(空白)記号」の前で分ける。間の空白は、改行できるように、分けたものの外に残す
  function split(s, ops) {
    const out = [];
    let depth = 0, from = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') depth--;
      else if (!depth && i > from && s[i] === ' ' && ops.includes(s[i + 1])) { out.push(s.slice(from, i)); from = i + 1; }
    }
    return out.concat(s.slice(from));
  }

  const group = (s, end = '') => (isCalc(s) && width(s) <= WIDE ? `<span class="calc">${s}${end}</span>` : `(${text(s.slice(1, -1))})${end}`);
  const groups = (s) => s.replace(GROUP, (m) => group(m)); // これ以上分けられない長いところは、かっこの中だけを見る
  const piece = (s) => (HAS_OP.test(s) && width(s) <= SHORT ? nb(s) : null);
  // 「÷ P(B)(Bが起きる確率)」のように、後ろのかっこの説明が長いときは、記号とその次のひとつだけをつなぐ
  const lead = (s) => { const m = s.match(LEAD); return m && piece(m[0]) ? piece(m[0]) + groups(s.slice(m[0].length)) : groups(s); };
  const formula = (s) => piece(s) || split(s, EQ).map((side) => piece(side) || split(side, OPS).map((x) => piece(x) || lead(x)).join(' ')).join(' ');

  const text = (s) => s.replace(SPOT, (m, calc, paren, end, name, at) => {
    if (paren) return group(paren, end);
    if (name) return width(name) <= NAME ? nb(name) : name;
    if (!calc) return nb(m);
    // 「待ち時間 + …」のように、ひらがなをはさむ言葉の後ろ半分から始まったときは、記号から後ろだけをつなぐ
    if (/^[一-龠々]/.test(calc) && /[ぁ-ん]/.test(s[at - 1] || '')) {
      const [head, ...rest] = split(calc, OPS);
      return [groups(head)].concat(rest.length ? formula(rest.join(' ')) : []).join(' ');
    }
    return formula(calc);
  });
  const keep = (html) => html.split(/(<[^>]*>)/).map((x) => (x[0] === '<' ? x : text(x))).join('');

  return { keep, width };
})();
