// 記述式の答え方(科目B): 設問の言葉から「何を聞かれているか」を見分けて、答え方のヒントを出し、
// 書いた答案の形(字数・文の終わり方)を確かめる。内容の採点はしない(解答例と比べて、自分で採点する)
const Write = (() => {
  const len = (s) => [...String(s || '')].length;
  const BECAUSE = /(から|ため|ので)$/;
  const plain = (t) => !BECAUSE.test(t);
  // word: 設問に出てくる言葉。いくつも出てくるときは、いちばん後ろの言葉を採る
  // (「…の問題を防ぐために、行うべきことを述べよ」で聞かれているのは、行うべきこと)
  // ok: 終わり方が合っているか(なければ調べない) / table: 答え方の表に載せる [聞かれ方, 終わり方, 例]
  const KINDS = [
    { ask: '理由', word: /理由/g, end: '「〜から」か「〜ため」で終える', ok: (t) => BECAUSE.test(t),
      table: ['理由', '〜から・〜ため', '予備の機器がなく、1台の故障で全体が止まるから'] },
    { ask: '目的', word: /目的/g, end: '「〜ため」で終える', ok: (t) => /(ため|こと)$/.test(t),
      table: ['目的', '〜ため', '担当者の入力の誤りを、登録の前に見つけるため'] },
    { ask: 'すること', word: /対策|改善策|手続|行動|仕組み|方法|べきこと/g, end: '「〜する」のように、することで終える', ok: (t) => plain(t) && /([うくぐすつぬぶむる]|こと)$/.test(t),
      table: ['対策・方法・すべきこと', '〜する', '変更の前に、影響を受ける機能を洗い出す'] },
    { ask: '良くなること', word: /利点|効果/g, end: '「〜できる」「〜が減る」のように、良くなることで終える', ok: plain,
      table: ['利点・効果', '〜できる・〜が減る', '問合せの件数が減り、ほかの仕事に時間を使える'] },
    { ask: '困ること', word: /問題|課題/g, end: '「〜てしまう」「〜できない」のように、困ることで終える', ok: plain,
      table: ['問題点', '〜てしまう・〜できない', '同じ番号が、2人の会員に割り当てられてしまう'] },
    { ask: '条件', word: /条件/g, end: '「〜こと」で終える', ok: (t) => /(こと|いる|ある)$/.test(t),
      table: ['条件', '〜こと', '配列の要素が、小さい順に並んでいること'] },
    { ask: '名前', word: /(名称|名前|用語)を/g, end: '名前だけを書く', ok: (t) => plain(t) && !/(する|こと)$/.test(t), name: true },
  ];
  const BOTH = { ask: '判断と、その理由', end: '「〜なので、〜といえる」のように、理由と判断の両方を書く', ok: (t) => /ので|から|ため/.test(t) };
  const CALC = { ask: '計算の過程と答え', end: '式を書いてから、単位を付けて答えを書く' };
  const OTHER = { ask: '', end: '聞かれたことに、そのまま続く形で終える' };

  function kindOf(q) {
    if (/計算過程/.test(q.q)) return CALC;
    if (/理由とともに/.test(q.q)) return BOTH;
    let best = OTHER, at = -1;
    KINDS.forEach((k) => { for (const m of q.q.matchAll(k.word)) if (m.index > at) { best = k; at = m.index; } });
    return best;
  }

  // 書く前のヒント(開いた人にだけ見せる)
  function hint(q) {
    const k = kindOf(q);
    const row = (h, t) => `<li><b>${h}</b> ${t}</li>`;
    return `
      <details class="write-hint">
        <summary>答え方のヒント</summary>
        <ul>
          ${k.ask ? row('問われること', k.ask) : ''}
          ${row('書き方', k.end)}
          ${q.limit && !k.name && k !== CALC ? row('字数', `${Math.round(q.limit * 0.8)}字くらいを目安に、${q.limit}字以内で`) : ''}
          ${k.name ? '' : row('材料', '本文に出てくる言葉を、そのまま使う')}
        </ul>
      </details>`;
  }

  // 書いた答案の形。[{ ok, text }]。何も書いていなければ空
  function check(q, text) {
    const t = String(text || '').trim();
    if (!t) return [];
    const k = kindOf(q), n = len(t), body = t.replace(/[。.]$/, '');
    const out = [];
    if (q.limit) {
      if (n > q.limit) out.push({ ok: false, text: `字数: ${n}字。${q.limit}字を超えています。なくても意味が通じる言葉を削りましょう` });
      else if (n < q.limit * 0.6 && !k.name) out.push({ ok: false, text: `字数: ${n}字。${q.limit}字以内にしては短めです。書くべきことが抜けていないか、解答例と比べましょう` });
      else out.push({ ok: true, text: `字数: ${n}字(${q.limit}字以内)` });
    }
    if (/(です|ます|でした|ました|ません)(から|ので)?$/.test(body)) out.push({ ok: false, text: '書き方: 「です・ます」は使わず、短く言い切りましょう' });
    else if (k.ok) {
      out.push(k.ok(body) ? { ok: true, text: `書き方: 「${k.ask}」の答え方に合っています` }
        : { ok: false, text: `書き方: 聞かれているのは「${k.ask}」です。${k.end}と、設問に合います` });
    }
    return out;
  }
  // 解答例といっしょに出す(何も書かずに解答例を見たときは出さない)
  function checkBox(q, text) {
    const list = check(q, text);
    return list.length ? `
      <div class="form-check">
        <p class="model-label">答案の形(自動チェック)</p>
        <ul>${list.map((x) => `<li class="${x.ok ? 'ok' : 'ng'}">${x.text}</li>`).join('')}</ul>
      </div>` : '';
  }

  // 科目Bのページに置く、答え方の説明
  const HEAD = ['聞かれ方', '文の終わり方', '例'];
  function guide() {
    return `
      <details class="guide-box" id="write-guide">
        <summary>記述式の答え方(聞かれ方で、文の終わり方が決まる)</summary>
        <ol class="guide-list">
          <li>設問の最後を読み、<b>何を聞かれているか</b>(理由・目的・対策など)を確かめる。</li>
          <li>答えの<b>根拠になる文を、本文から探す</b>。本文に書かれていない思いつきは、答えにならない。</li>
          <li><b>本文の言葉をそのまま使って</b>、短くまとめる。字数は、制限の8割くらいが目安。</li>
          <li>文の終わりを、聞かれ方に合わせる(下の表)。「です・ます」は使わない。</li>
          <li>設問に続けて自分の答えを読み、<b>受け答えになっているか</b>を確かめる。</li>
        </ol>
        <div class="lesson-table-wrap"><table class="lesson-table is-stack write-table">
          <thead><tr>${HEAD.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
          <tbody>${KINDS.filter((k) => k.table).map((k) => `<tr>${k.table.map((c, i) => `<td data-label="${HEAD[i]}">${c}</td>`).join('')}</tr>`).join('')}</tbody>
        </table></div>
        <p class="guide-foot">午後演習の記述式では、書いた答案の字数と文の終わり方を、自動で確かめます。</p>
      </details>`;
  }

  return { kindOf, hint, check, checkBox, guide };
})();
