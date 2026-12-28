// 課題を終えた画面に出す「今日のメニュー」の続き: どこまで終えたかと、次の課題へ1回で進むボタン。
// ホームに戻って次を探す手間をなくす。画面の側は html() を置くだけでよい(ボタンの動きは、ここでまとめて受け持つ)
const NextUp = (() => {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // when: 「次は」の前に付ける言葉(見直しが残っている画面では「見直したら、」)
  function html(when) {
    const p = Plan.compute(), tasks = p.tasks.filter((t) => !t.optional), t = p.nextTask;
    if (p.passed || !tasks.length) return '';
    const done = tasks.filter((x) => x.done).length;
    const left = tasks.reduce((n, x) => n + (x.done ? 0 : x.mins || 0), 0);
    return `
      <section class="menu-next" aria-label="今日のメニュー">
        <p class="mn-head"><b>今日のメニュー</b><span>${done}/${tasks.length} 完了${left ? ` ・ 残り 約${left}分` : ''}</span></p>
        <p class="mn-bar" aria-hidden="true">${tasks.map((x) => `<i class="${x.done ? 'is-done' : x === t ? 'is-now' : ''}"></i>`).join('')}</p>
        ${t ? `<button type="button" class="mn-go" data-next-up>
          <span class="mn-main"><small>${when || ''}次は</small>${esc(t.label)}</span><span class="mn-mins">${t.mins ? `約${t.mins}分` : ''} →</span>
        </button>` : '<p class="mn-done">今日のメニューは、すべて完了!続きは、また明日。</p>'}
      </section>`;
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-next-up]')) return;
    const t = Plan.compute().nextTask;
    Nav.replace(); // 終えた課題の画面は、戻る先に残さない
    // 申込みと、Udemyの講座の進み具合は、ホームにある
    if (!t || t.act === 'apply' || t.act === 'udemy') App.goHome();
    if (t && t.act !== 'apply') Course.runTask(t.act, t.id);
  });

  return { html };
})();
