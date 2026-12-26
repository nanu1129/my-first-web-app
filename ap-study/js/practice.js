// 実践タブのハブ画面(条件を選んで解く / 計算ドリル / アルゴリズムトレース / 午後演習)
const Practice = (() => {
  const $view = () => document.getElementById('view-practice');

  function renderMenu() {
    Afternoon.leave(); // 午後演習の途中なら、続きを保存して時計を止める
    Nav.at('practice', '実践トレーニング');
    const clearedCases = AP.cases.filter((c) => {
      const s = Store.caseState(c.id);
      return s && s.cleared;
    }).length;
    const clearedPapers = AP.papers.filter((x) => (Store.caseState(x.id) || {}).cleared).length;

    $view().innerHTML = `
      <h2 class="view-title">実践トレーニング</h2>
      <p class="view-lead">知識を「使える力」に変える演習です。計算は手を動かし、コードは1行ずつ追い、長文は<span class="nb">科目B(旧午後)</span>の形式で。</p>
      <div class="practice-menu">
        <button class="practice-card" data-go="pick">
          <span class="pc-title">条件を選んで解く</span>
          <span class="pc-desc">科目Aの${AP.allQuestions.length.toLocaleString()}問を、分野・計算問題・まだ解いていない問題・よく出る論点などでしぼって、10〜40問ずつ解けます。</span>
          <span class="pc-cta">${Pick.summary()}</span>
        </button>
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
          <span class="pc-desc">科目B(旧午後)と同じように、文章を読んで選択式と記述式の設問に答えます。短い文章で解き方をつかむ演習${AP.cases.length}題と、本番に近い長さの「科目Bの長文」${AP.papers.length}問。どちらも全11分野。</span>
          <span class="pc-cta">演習 ${clearedCases} / ${AP.cases.length} 題 ・ 長文 ${clearedPapers} / ${AP.papers.length} 問クリア →</span>
        </button>
      </div>`;

    $view().querySelector('[data-go="pick"]').addEventListener('click', () => Pick.render());
    $view().querySelector('[data-go="drill"]').addEventListener('click', () => Drill.render());
    $view().querySelector('[data-go="trace"]').addEventListener('click', () => Trace.renderMenu());
    $view().querySelector('[data-go="afternoon"]').addEventListener('click', () => Afternoon.renderMenu());
  }

  return { renderMenu };
})();
