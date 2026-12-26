// 演習の経過時間。アプリを離れて画面が隠れている間は止める(午後演習・本番サイズの問題で使う)
const Clock = (() => {
  const fmt = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const duration = (ms) => {
    const s = Math.round(ms / 1000), m = Math.floor(s / 60);
    return m ? `${m}分${s % 60 ? `${s % 60}秒` : ''}` : `${s}秒`;
  };
  // draw(ms) は1秒ごとに呼ぶ。表示する場所がもうないとき(別の画面へ移った)は false を返すと、時計を止める
  function create(draw) {
    let sum = 0, since = null, tick = null; // それまでの合計と、計り直した時刻(止めているときは null)
    const pause = () => { sum = c.ms(); since = null; };
    const c = {
      ms: () => sum + (since ? Date.now() - since : 0),
      running: () => !!tick,
      start(from) {
        sum = from || 0;
        since = document.hidden ? null : Date.now();
        if (!tick) tick = setInterval(() => { if (draw(c.ms()) === false) c.stop(); }, 1000);
      },
      stop() {
        pause();
        if (tick) { clearInterval(tick); tick = null; }
      },
    };
    document.addEventListener('visibilitychange', () => {
      if (!tick) return;
      if (document.hidden) pause();
      else if (!since) since = Date.now();
    });
    return c;
  }
  return { create, fmt, duration };
})();
