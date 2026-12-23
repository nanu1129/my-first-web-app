// 応用情報技術者試験 学習サイト - データコンテナとパート定義
window.AP = window.AP || {};
AP.lessons = [];   // 各 lessons-*.js が push する
AP.questions = []; // 各 questions-*.js が push する
AP.terms = [];     // terms.js が push する

// パート(章)の定義。表示順もこの順。
// icon はパートを表す1文字(マナビットDS: 絵文字は使わず文字を円形バッジに)
AP.parts = [
  { id: 'basics',   name: '基礎理論',
    desc: '基数変換・論理演算・データ構造とアルゴリズム', icon: '基' },
  { id: 'computer', name: 'コンピュータシステム',
    desc: 'プロセッサ・メモリ・システム構成と信頼性・OS', icon: 'コ' },
  { id: 'database', name: 'データベース',
    desc: '関係モデル・正規化・SQL・トランザクション', icon: 'デ' },
  { id: 'network',  name: 'ネットワーク',
    desc: 'TCP/IP・IPアドレス・ルーティング・プロトコル', icon: 'ネ' },
  { id: 'security', name: 'セキュリティ',
    desc: '暗号・認証・PKI・攻撃手法と対策', icon: 'セ' },
  { id: 'dev',      name: '開発技術',
    desc: '開発プロセス・設計手法・テスト技法', icon: '開' },
  { id: 'management', name: 'マネジメント',
    desc: 'プロジェクトマネジメント・サービスマネジメント・監査', icon: 'マ' },
  { id: 'strategy', name: 'ストラテジ',
    desc: '経営戦略・システム戦略・企業会計と法務', icon: 'ス' },
];

// 本番(科目A・80問)の、分野ごとの問題番号。並びは毎回同じ(令和4〜7年の8回で確かめた。境目は回によって1〜2問ずれる)
AP.examRange = {
  basics: [1, 7], computer: [8, 25], database: [26, 30], network: [31, 35],
  security: [36, 45], dev: [46, 50], management: [51, 60], strategy: [61, 80],
};
// 模擬試験の出題配分と、合格予測の重み(80問に占める割合)
AP.examWeights = Object.fromEntries(Object.entries(AP.examRange).map(([id, [from, to]]) => [id, (to - from + 1) / 80]));

// ユニット完了に必要な一問一答の正答率
AP.PASS_RATE = 0.8;
