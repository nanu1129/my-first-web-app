// 用語から、それを教えている教材の節を探す(用語カードと「くらべる」から教材へ飛ぶために使う)。
// 見出し → 要点 → 本文 → 表・計算例 の順に重く見て、いちばんよく当てはまる節を1つ選ぶ
const TermLink = (() => {
  const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s・]/g, '');
  // 教材では別の言い方で書いている用語
  const ALSO = {
    'パイプライン処理': 'パイプライン', '逆ポーランド表記法': '逆ポーランド', 'コンテナ型仮想化': 'コンテナ', '第1〜第3正規形': '第3正規形', '保守の4分類': '是正保守',
    'ブルックスの法則': '連絡の経路', 'ライトスルー方式': 'ライトスルー', 'ライトバック方式': 'ライトバック', 'プリエンプション': 'プリエンプティブ', 'CHECK制約': 'CHECK(数量',
    'トランザクションの分離レベル': '分離レベル', 'ファントムリード': 'ファントム', 'キーバリューストア': 'NoSQL', 'ドキュメント指向データベース': 'NoSQL', 'グラフ指向データベース': 'NoSQL',
    'MXレコード': 'MX', 'スプリントレトロスペクティブ': 'レトロスペクティブ', 'オーバーライド': '継承', 'オーバーロード': '継承', 'V字モデル': 'ウォーターフォール',
    'マイクロサービスアーキテクチャ': 'マイクロサービス', 'スコープクリープ': 'スコープ', '三点見積法': '三点見積', 'クラス図の多重度': 'クラス図', '類似性と依拠性': '依拠', 'A/Bテスト': 'ユーザビリティテスト',
    '更新可能なビュー': '更新できるビュー', 'リピータハブ': 'リピータ', 'IMAP4': 'IMAP', 'ブルートフォース攻撃': 'ブルートフォース', 'モジュール強度': '凝集度', 'モジュール結合度': '結合度',
    '労働者派遣契約': '派遣契約',
  };
  let secs = null;
  const cache = new Map();
  function index() {
    if (secs) return secs;
    secs = AP.lessons.flatMap((l) => l.units.flatMap((unit) => unit.sections.map((sec, idx) => ({
      partId: l.partId, unit, sec, idx, h: norm(sec.h), body: norm(sec.body), points: norm((sec.points || []).join(' ')), rest: norm(JSON.stringify([sec.table, sec.tables, sec.example, sec.code || ''])),
    }))));
    return secs;
  }
  // 名前の候補と重み。「公開鍵暗号方式 / 公開鍵暗号」「メッセージ認証符号(MAC)」は、分けた名前でも探す
  function names(term) {
    const all = [[term, 1], ...term.split(/[/()()]/).map((x, i) => [x, i ? 0.6 : 0.9])];
    if (ALSO[term]) all.push([ALSO[term], 0.9]);
    return all.map(([x, w]) => [norm(x), w]).filter(([x]) => x.length >= 2);
  }
  // 戻り値: { unit, sec, idx } または null。partId・unitId が分かるときは、同じ分野・同じユニットを優先する
  function find(term, partId, unitId) {
    const key = `${term}|${partId || ''}|${unitId || ''}`;
    if (cache.has(key)) return cache.get(key);
    // 英数字だけの名前は、前後に英数字が続かないものだけを当てはまりとする(PV が IPv6 に当てはまらないように)
    const list = names(term).map(([n, w]) => [/^[a-z0-9.+/-]+$/.test(n) ? new RegExp(`(^|[^a-z0-9])${n.replace(/[.+]/g, '\\$&')}(?![a-z0-9])`) : { test: (x) => x.includes(n) }, w]);
    let best = null;
    index().forEach((s) => {
      let score = 0;
      list.forEach(([n, w]) => {
        const hit = n.test(s.h) ? 10 : n.test(s.points) ? 6 : n.test(s.body) ? 4 : n.test(s.rest) ? 2 : 0;
        score = Math.max(score, hit * w);
      });
      if (!score) return;
      if (unitId ? s.unit.id === unitId : s.partId === partId) score += 3;
      if (!best || score > best.score) best = { unit: s.unit, sec: s.sec, idx: s.idx, score };
    });
    cache.set(key, best);
    return best;
  }
  return { find };
})();
