// 折り返しの調整。HTML にしたあとの文字列に使う(教材・問題・解説・要点・選択肢の説明)。
//   ・「(1 − A)」「(24 ÷ 1.5 ÷ 0.8)」のような、かっこの中の短い式は、途中で改行せず、ひとまとまりで次の行へ送る。
//     狭い画面では、式が途中で切れると読み違えやすいため
//   ・「約95%」「第3正規形」「問9」「3か月」は、数字との間で切らない。
//     文節で折り返すブラウザ(style.css の word-break: auto-phrase)が、ここを取り違えて「約 / 95%」と切ることがあるため
// 文字は変えないので、検索や★の印には影響しない
const Wrap = (() => {
  const NUM = '(?:約|第|問)\\d[\\d.,]*%?|\\d+か[所月国年条]';
  const SPOT = new RegExp(`(\\((?:[^()<>]|\\([^()<>]*\\))*\\)。?)|${NUM}`, 'g');
  const LIMIT = 16; // これより長い式は、まとめて送ると前の行の右側が大きく空くので、ふつうに折り返す(全角の文字数)

  const width = (html) => [...html.replace(/&[a-z]+;/g, '&')].reduce((n, c) => n + (/[ -~]/.test(c) ? 0.55 : 1), 0);
  const isCalc = (s) => / [−×÷+=] /.test(s) || /\d.*[−×÷+]/.test(s);
  const nums = (s) => s.replace(new RegExp(NUM, 'g'), (m) => `<span class="nb">${m}</span>`);

  const keep = (html) => html.replace(SPOT, (m, paren) => (paren && isCalc(m) && width(m) <= LIMIT ? `<span class="calc">${m}</span>` : nums(m)));

  return { keep };
})();
