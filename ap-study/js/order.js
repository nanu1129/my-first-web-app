// 学び方: マナビットだけで学ぶ(試験範囲の順)か、Udemy講座(科目A講座)と一緒に学ぶ(講座の順)か。
// 並びと計画の組み方が変わるだけで、ユニットのIDや記録には影響しない
const Order = (() => {
  const MODES = { site: 'マナビットだけで学ぶ(試験範囲の順)', udemy: 'Udemy講座と一緒に学ぶ(講座の順)' };
  const DAY = 86400000;

  // 既定はマナビットだけで学ぶ(教材・問題・模試がそろっているため)。Udemy講座と一緒に学ぶこともできる
  function mode() { return AP.udemy ? Store.pref('courseOrder', 'site') : 'site'; }
  function setMode(m) { Store.setPref('courseOrder', m); }
  const active = () => mode() === 'udemy';

  // 基礎の教材とは別のまとまり「新しいテーマ」(trend): 直近の試験に出て、基礎の教材になかった論点。基礎を一周したあとに学ぶ。
  // 基礎の進み具合・パートの演習の解放・計画の遅れの判定には数えない(あとからユニットを足しても、学習の記録が後戻りしないように)
  // 並びは、試験に出た数の多い順(時間が足りなくなっても、効果の大きいものから学べるように)
  let trendList = null;
  function trendUnits() {
    if (!trendList) trendList = AP.lessons.filter((l) => l.trend).flatMap((l) => l.units).sort((a, b) => seenOf(b) - seenOf(a));
    return trendList;
  }
  const isTrend = (unitId) => trendUnits().some((u) => u.id === unitId);
  // そのユニットの論点が出た問題の数(直近8回の試験。節の seen: 'r07a-52 r06a-53')
  const EXAMS = 8;
  const seenOf = (u) => new Set(u.sections.flatMap((s) => (s.seen ? s.seen.split(' ') : []))).size;
  // 直近8回の試験でその分野に出た問題のうち、「新しいテーマ」の終えたユニットで学んだ論点の割合(合格予測と、模試の出題に使う)
  function trendShare(partId) {
    const asked = (AP.examWeights[partId] || 0) * 80 * EXAMS;
    const learned = trendUnits().filter((u) => partIdOf(u.id) === partId && Store.isUnitCleared(u.id)).reduce((n, u) => n + seenOf(u), 0);
    return asked ? learned / asked : 0;
  }

  // 基礎の全ユニットを学習順に並べる
  function units() {
    const base = AP.lessons.filter((l) => !l.trend).flatMap((l) => l.units);
    if (!active()) return base;
    const byId = new Map(base.map((u) => [u.id, u]));
    const ordered = AP.udemy.sections.flatMap((s) => (s.units || []).map((id) => byId.get(id)).filter(Boolean));
    return ordered.concat(base.filter((u) => !ordered.includes(u))); // 対応表にないユニットは最後に
  }
  function partIdOf(unitId) {
    const l = AP.lessons.find((x) => x.units.some((u) => u.id === unitId));
    return l ? l.partId : null;
  }
  function unitsOfPart(partId) { return units().filter((u) => partIdOf(u.id) === partId); }
  // パートの並び: 学習順で最初に出てくる順
  function parts() {
    if (!active()) return AP.parts;
    const first = (p) => units().findIndex((u) => partIdOf(u.id) === p.id);
    return AP.parts.slice().sort((a, b) => first(a) - first(b));
  }
  function sectionOf(unitId) {
    return (AP.udemy && AP.udemy.sections.find((s) => (s.units || []).includes(unitId))) || null;
  }

  // 講座の視聴チェック(セクション番号 → チェックした時刻)。端末間で同期する。
  // チェックを外したときは負の時刻を残し、同期で別の端末の古いチェックが復活しないようにする
  function watched() {
    const raw = Store.pref('udemyWatched', {}) || {};
    const w = {};
    Object.keys(raw).forEach((k) => { if (raw[k] > 0) w[k] = raw[k]; });
    return w;
  }
  function setWatched(no, on) {
    const w = Object.assign({}, Store.pref('udemyWatched', {}) || {});
    w[no] = on ? Date.now() : -Date.now();
    Store.setPref('udemyWatched', w);
  }
  const sameDay = (t) => !!t && new Date(t).toDateString() === new Date().toDateString();
  // 次に取り組む過去問(まだ解説を見ていない回)と、直近の過去問の状況
  function pastStatus() {
    const w = watched();
    const past = AP.udemy.sections.filter((s) => s.kind === 'past');
    const times = past.map((s) => w[s.no]).filter(Boolean);
    const last = times.length ? Math.max(...times) : 0;
    return {
      next: past.find((s) => !w[s.no]) || null,
      done: times.length, total: past.length,
      today: sameDay(last), recent: last && Date.now() - last < 3 * DAY,
    };
  }

  return { MODES, mode, setMode, active, units, trendUnits, isTrend, seenOf, trendShare, unitsOfPart, parts, partIdOf, sectionOf, watched, setWatched, pastStatus, sameDay };
})();
