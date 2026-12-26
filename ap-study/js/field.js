// 分野(8つ)と「新しいテーマ」の、名前と色。同じ分野は、どの画面でも同じ色にする(色は style.css の --f-*)。
// 色だけで見分けさせない: かならず、分野の名前か頭文字と一緒に出す
const Field = (() => {
  const name = (id) => (id === 'trend' ? '新しいテーマ' : (AP.parts.find((p) => p.id === id) || {}).name || '');
  // 名前の入った札
  const tag = (id) => (name(id) ? `<span class="f-tag" data-f="${id}">${name(id)}</span>` : '');
  // 名前の前に置く、小さな四角
  const dot = (id) => `<i class="f-dot" data-f="${id}" aria-hidden="true"></i>`;
  // 四角と名前。幅の狭いところでは「コンピュータ / システム」の間で折り返す
  const label = (id) => `${dot(id)}${name(id).replace('コンピュータシ', 'コンピュータ<wbr>シ')}`;
  return { name, tag, dot, label };
})();
