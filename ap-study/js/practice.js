// 実践タブのハブ画面(計算ドリル / アルゴリズムトレース / 午後演習)
const Practice = (() => {
  const $view = () => document.getElementById('view-practice');

  function renderMenu() {
    Afternoon.leave(); // 午後演習の途中なら、続きを保存して時計を止める
    Nav.at('practice', '実践トレーニング');
    const clearedCases = AP.cases.filter((c) => {
      const s = Store.caseState(c.id);
      return s && s.cleared;
    }).length;
    // 題数は収録している演習から数える(演習を足しても説明が古くならないように)
    const nSec = AP.cases.filter((c) => c.fieldId === 'sec').length;
    const nFields = new Set(AP.cases.map((c) => c.fieldId).filter((f) => f !== 'sec')).size;

    $view().innerHTML = `
      <h2 class="view-title">実践トレーニング</h2>
      <p class="view-lead">知識を「使える力」に変える演習です。計算は手を動かし、コードは1行ずつ追い、長文は科目B(旧午後)の形式で。</p>
      <div class="practice-menu">
        <button class="practice-card" data-go="drill">
          <span class="pc-title">計算ドリル</span>
          <span class="pc-desc">稼働率・サブネット・EVM・損益分岐点など${DrillGens.GENS.length}種類。出すたびに数値が変わるので、公式を「使える」まで練習できます。</span>
          <span class="pc-cta">できる ${Drill.masteredCount()} / ${DrillGens.GENS.length} 種類 →</span>
        </button>
        <button class="practice-card" data-go="trace">
          <span class="pc-title">アルゴリズムトレース</span>
          <span class="pc-desc">擬似言語のコードを1行ずつ実行し、変数の値を予測しながら追いかける。整列・探索・再帰・動的計画法など${Trace.total}題。科目Bのアルゴリズム問題の基礎体力に。</span>
          <span class="pc-cta">済み ${Trace.doneCount()} / ${Trace.total} 題 →</span>
        </button>
        <button class="practice-card" data-go="afternoon">
          <span class="pc-title">午後演習(科目B形式)</span>
          <span class="pc-desc">科目B(旧午後)と同じ形式の長文シナリオを読み、選択式と記述式の設問に答える演習。必須のセキュリティ${nSec}題と、選択する${nFields}分野をあわせて計${AP.cases.length}題。</span>
          <span class="pc-cta">${clearedCases} / ${AP.cases.length} 題クリア →</span>
        </button>
      </div>`;

    $view().querySelector('[data-go="drill"]').addEventListener('click', () => Drill.render());
    $view().querySelector('[data-go="trace"]').addEventListener('click', () => Trace.renderMenu());
    $view().querySelector('[data-go="afternoon"]').addEventListener('click', () => Afternoon.renderMenu());
  }

  return { renderMenu };
})();
