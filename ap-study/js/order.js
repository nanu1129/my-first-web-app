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
  let trendList = null, freshList = null;
  const inTrend = (fresh) => AP.lessons.filter((l) => l.trend).flatMap((l) => l.units).filter((u) => !!u.fresh === fresh);
  function trendUnits() {
    if (!trendList) trendList = inTrend(false).sort((a, b) => seenOf(b) - seenOf(a));
    return trendList;
  }
  // 「新しいテーマ」のうち、2025〜2026年の制度や技術で、まだ試験に出ていないもの。計画の数には入れず、時間があるときにすすめる
  function freshUnits() {
    if (!freshList) freshList = inTrend(true);
    return freshList;
  }
  const isTrend = (unitId) => [...trendUnits(), ...freshUnits()].some((u) => u.id === unitId);

  // ---- 直近8回の試験(640問)と、教材の節の対応 ----
  // 節の seen: その節の論点が出た問題(新しい順。'r07a-52 r06a-53' = 令和7年秋 問52・令和6年秋 問53)。1問は1つの節にだけ対応する
  const EXAMS = 8;
  const tagsOf = (sec) => (sec.seen ? sec.seen.split(' ') : []);
  // そのユニットの論点が出た問題の数
  const seenOf = (u) => new Set(u.sections.flatMap(tagsOf)).size;
  // すべての節(教材の並び順): { unit, sec, i(ユニットの中での番号), partId, trend, tags }
  let secList = null;
  function sections() {
    if (!secList) secList = AP.lessons.flatMap((l) => l.units.flatMap((unit) => unit.sections.map((sec, i) => ({ unit, sec, i, partId: l.partId, trend: !!l.trend, tags: tagsOf(sec) }))));
    return secList;
  }
  // 過去問に出た節の一覧(教材の並び順)
  let seenList = null, seenMap = null;
  function seenSections() {
    if (!seenList) {
      seenList = sections().filter((x) => x.tags.length);
      seenMap = new Map(seenList.flatMap((x) => x.tags.map((t) => [t, x])));
    }
    return seenList;
  }
  // 過去問の番号(r07a-52)から、その論点を教えている節を引く。直近8回より前の回なら null
  function sectionAt(tag) { seenSections(); return seenMap.get(tag) || null; }
  // その分野の問題(問題番号で分ける)のうち、条件に合う節で教えている割合
  function share(partId, test) {
    const [from, to] = AP.examRange[partId];
    let n = 0;
    seenSections().forEach((x) => { if (test(x)) n += x.tags.filter((t) => { const no = Number(t.split('-')[1]); return no >= from && no <= to; }).length; });
    return n / ((to - from + 1) * EXAMS);
  }
  // 基礎の教材で学べる割合と、「新しいテーマ」の終えたユニットで学んだ割合(合格予測と、模試の出題に使う)
  const baseShare = (partId) => share(partId, (x) => !x.trend);
  const trendShare = (partId) => share(partId, (x) => x.trend && Store.isUnitCleared(x.unit.id));

  // ---- 問題ごとの「本番での出やすさ」と、論点を教えている節(data/weights.js。tests/weights.cjs が前もって計算したもの) ----
  // 問題の番号は、本番レベルの問題が「分野-通し番号」、一問一答が「chk-ユニット-番号」。len: 1問あたりの文字数
  function weight(qid, k, len = 1) {
    const cut = qid.lastIndexOf('-'), list = (AP.qWeight || {})[qid.startsWith('chk-') ? qid.slice(4, cut) : 'bank'];
    const at = Number(qid.slice(cut + 1)) * len;
    return parseInt(list ? list[k].slice(at, at + len) : '', 36);
  }
  // その問題の論点が、直近8回に出た数
  const askedOf = (qid) => weight(qid, 0) || 0;
  // それを、同じ論点の問題の数で割った値。1問解くことが、本番の点にどれだけつながるかの目安
  const valueOf = (qid) => (weight(qid, 1) || 0) / 10;
  // その問題の論点を教えている節。対応する節がなければ null
  const sectionOfQ = (qid) => sections()[weight(qid, 2, 2)] || null;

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
      done: times.length, total: past.length, last,
      today: sameDay(last), recent: last && Date.now() - last < 3 * DAY,
    };
  }

  return { MODES, EXAMS, mode, setMode, active, units, trendUnits, freshUnits, isTrend, tagsOf, seenOf, askedOf, valueOf, sectionOfQ, sections, seenSections, sectionAt, baseShare, trendShare, unitsOfPart, parts, partIdOf, sectionOf, watched, setWatched, pastStatus, sameDay };
})();
