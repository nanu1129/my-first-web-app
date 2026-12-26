// 色と字の大きさの決まりごと(style.css)。ダークの色は2か所(手で選んだとき・OSに合わせるとき)に書くので、
// 片方だけ直すと、同じ「ダーク」なのに見え方が変わる。文字が読みにくい組合せも、目で見るだけでは気づきにくいので計算で見つける。
// 実行: node --test ap-study/tests/*.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const css = read('style.css').replace(/\/\*[\s\S]*?\*\//g, '');

const tokens = (block) => Object.fromEntries([...block.matchAll(/(--[\w-]+|[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const blockOf = (re) => { const m = css.match(re); assert.ok(m, `${re} が見つからない`); return tokens(m[1]); };
const light = blockOf(/^:root \{([^}]*)\}/m);
const manual = blockOf(/@media screen \{\s*\[data-theme="dark"\] \{([^}]*)\}/);
const auto = blockOf(/@media screen and \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\):not\(\[data-theme="dark"\]\) \{([^}]*)\}/);
const THEMES = { ライト: light, ダーク: Object.assign({}, light, manual) };

const lum = (hex) => {
  assert.match(hex, /^#[0-9A-F]{6}$/i, `色が #RRGGBB の形でない: ${hex}`);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('配色: 2か所に書いたダークの色が、同じ', () => {
  assert.deepEqual(auto, manual);
  assert.equal(manual['color-scheme'], 'dark');
  // ライトにある色が、ダークで抜けていない(抜けると、暗い画面にライトの色が出る)
  const color = (t) => Object.keys(t).filter((k) => /^#|^rgba|gradient/.test(t[k]));
  assert.deepEqual(color(light).filter((k) => !(k in manual)), [], 'ダークで決めていない色がある');
});

test('配色: 文字は、置かれるどの面の上でも読める(コントラスト 4.5 以上)', () => {
  const surfaces = ['--bg', '--surface', '--surface-2', '--panel', '--figure'];
  for (const [name, t] of Object.entries(THEMES)) {
    const need = (ink, face, min) => {
      const c = contrast(t[ink], t[face]);
      assert.ok(c >= min, `${name}: ${face} の上の ${ink} が読みにくい(${c.toFixed(2)}、${min} 以上にする)`);
    };
    surfaces.forEach((f) => { need('--ink', f, 7); need('--ink-2', f, 5.5); need('--ink-3', f, 4.5); });
    ['--accent', '--ok', '--ng', '--gold', '--term'].forEach((c) => need(c, '--surface', 4.5));
    [['--accent', '--accent-soft'], ['--ok', '--ok-soft'], ['--ng', '--ng-soft'], ['--gold', '--gold-soft']].forEach(([a, b]) => { need(a, b, 4.5); need('--ink', b, 7); });
    ['--accent', '--ok', '--ng', '--gold'].forEach((f) => need('--accent-ink', f, 4.5)); // 塗ったところに載せる文字
    ['--btn', '--btn-hover'].forEach((f) => need('--btn-ink', f, 4.5));
    need('--ink', '--seg', 7);
  }
});

test('配色: ダークは、まぶしすぎず、面の重なりが明るさで分かる', () => {
  const t = THEMES['ダーク'];
  // 真っ黒の地に真っ白の字は、字がにじんで見えて疲れやすい
  const c = contrast(t['--ink'], t['--surface']);
  assert.ok(c >= 11 && c <= 15, `本文のコントラストは 11〜15 にする(いま ${c.toFixed(1)})`);
  // 手前にあるものほど明るい: 地 < カード < カードの中の面 < 選んでいるところ
  const order = ['--bg', '--surface', '--surface-2', '--seg'].map((k) => lum(t[k]));
  order.slice(1).forEach((v, i) => assert.ok(v > order[i], '面の明るさの順が逆になっている'));
  // 本文の大事な言葉は、ふつうの文字と見分けられる
  assert.notEqual(t['--term'], t['--ink']);
});

test('配色: 開いた瞬間に使う色(index.html・manifest)が、style.css と合っている', () => {
  const html = read('index.html');
  assert.equal(html.match(/<meta name="theme-color" content="([^"]+)">/)[1], light['--bg']);
  assert.equal(html.match(/meta\[name="theme-color"\]'\)\.content = '([^']+)'/)[1], manual['--bg']);
  // 明暗を付けるスクリプトは、スタイルシートより前(あとだと、一瞬ライトで表示される)
  assert.ok(html.indexOf("localStorage.getItem('ap-theme')") < html.indexOf('rel="stylesheet"'));
  // アプリの起動画面は、白く光らないように、アイコンと同じ青
  const icon = read('icon.svg').match(/<rect[^>]*fill="(#[0-9A-F]{6})"/i)[1];
  assert.equal(JSON.parse(read('manifest.webmanifest')).background_color, icon);
});

test('配色: 白・黒を直接書かず、明暗で変わる色を使う', () => {
  const body = css.slice(css.indexOf('* { margin: 0;'));
  const print = body.match(/@media print \{[\s\S]*?\n\}/g) || [];
  const rest = print.reduce((s, p) => s.replace(p, ''), body);
  const bad = [...rest.matchAll(/(?:^|[;{\s])(color|background|background-color|fill|stroke):\s*(#fff(?:fff)?|#000(?:000)?|white|black)\b/gi)].map((m) => m[0].trim());
  assert.deepEqual(bad, []);
  for (const f of fs.readdirSync(path.join(ROOT, 'js'))) {
    const hits = [...read(`js/${f}`).matchAll(/(?:fill|stroke|color|background)(?:=|:\s*)["']?(#fff(?:fff)?|#000(?:000)?|white|black)\b/gi)].map((m) => m[0]);
    assert.deepEqual(hits, [], `js/${f} に、明暗で変わらない色がある`);
  }
});

test('字の大きさ: 本文は16px以上、補足でも11px以上(図の中と、記号だけの小さな印を除く)', () => {
  const size = (sel) => { const m = css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{[^}]*?font-size: (?:calc\\()?([\\d.]+)px`)); assert.ok(m, `${sel} の大きさが見つからない`); return Number(m[1]); };
  ['.lesson-section p, .hands p', '.feedback-exp', '.choice', '.q-text', '.case-text'].forEach((s) => assert.ok(size(s) >= 16, `${s} が小さい(${size(s)}px)`));
  const small = [...css.matchAll(/([^{}\n][^{}]*)\{([^{}]*)\}/g)].flatMap(([, sel, body]) => {
    const m = body.match(/font-size: (?:calc\()?([\d.]+)px/);
    return m && Number(m[1]) < 11 ? [sel.trim()] : [];
  });
  assert.ok(small.length <= 4, `11px より小さい字が増えている: ${small.join(' / ')}`);
});

test('字の大きさ: どの文字も、表示の設定で選んだ倍率(--fs)が掛かる', () => {
  const body = css.slice(css.indexOf('* { margin: 0;'));
  const fixed = [...body.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, , b]) => /font-size: [\d.]+px/.test(b)).map(([, sel]) => sel.trim());
  assert.deepEqual(fixed.filter((s) => !/^\.dp-opt/.test(s)), [], '倍率の掛からない文字がある(calc(16px * var(--fs)) のように書く)');
  ['s', 'l', 'xl'].forEach((z) => assert.match(css, new RegExp(`:root\\[data-size="${z}"\\] \\{ --fs: [\\d.]+; \\}`)));
  assert.match(css, /\.site-header, svg \{ --fs: 1; \}/); // 高さの決まったヘッダと、枠に合わせて文字を置いた図は変えない
  for (const f of fs.readdirSync(path.join(ROOT, 'js'))) assert.doesNotMatch(read(`js/${f}`), /style="[^"]*font-size:/, `js/${f} に、倍率の掛からない文字がある`);
  const html = read('index.html');
  assert.ok(html.indexOf("localStorage.getItem('ap-size')") > 0 && html.indexOf("localStorage.getItem('ap-size')") < html.indexOf('rel="stylesheet"'), '文字の大きさは、最初の表示の前に付ける');
});

test('分野の色: 8つの分野すべてに、読める濃さの色があり、隣どうしが見分けられる', () => {
  const ids = [...read('data/parts.js').matchAll(/id: '([a-z]+)'/g)].map((m) => m[1]);
  assert.equal(ids.length, 8);
  // OKLab での色の差(×100)
  const lab = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const [l, m, s] = [0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b].map(Math.cbrt);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const far = (a, b) => 100 * Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
  for (const [name, t] of Object.entries(THEMES)) {
    ids.forEach((id, i) => {
      const c = t[`--f-${id}`], soft = t[`--f-${id}-soft`];
      [soft, t['--surface'], t['--bg'], t['--surface-2']].forEach((f) => assert.ok(contrast(c, f) >= 4.5, `${name}: ${id} の色が ${f} の上で読みにくい(${contrast(c, f).toFixed(2)})`));
      if (i) assert.ok(far(c, t[`--f-${ids[i - 1]}`]) >= 15, `${name}: ${ids[i - 1]} と ${id} の色が似ている`);
      // 正解の緑・間違いの赤と紛れない
      ['--ok', '--ng'].forEach((s) => assert.ok(far(c, t[s]) >= 6, `${name}: ${id} の色が ${s} に似ている(${far(c, t[s]).toFixed(1)})`));
    });
  }
  [...ids, 'trend'].forEach((id) => assert.match(css, new RegExp(`\\[data-f="${id}"\\] \\{ --f: `), `${id} の指定がない`));
});
