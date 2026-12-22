// アルゴリズムトレースの題材。画面(trace.js)から切り離してあり、DOMは使わない。
//   code: 擬似言語のプログラム(書き方は科目Bの問題にそろえる。字下げは半角2つ)
//   run:  同じアルゴリズムを実際に動かして、見せたい瞬間を t(行, 変数, {…}) で記録する。値を手で書かないので、写し間違いが起きない
//         行は、画面と同じ1始まり。続けて実行する行は [6, 7] のようにまとめる
//         ask: 値を聞く変数('A[3]' のように配列の要素も書ける) / q: 質問文 / ans: 変数にない値を聞くときの答え / note: 解説
//   ptr:  配列の下に、番号を表す変数の名前を置く(例: { A: ['lo', 'mid', 'hi'] })
//   from: 配列の先頭の番号(ふつうは1) / list: 番号のない並び(キューなど) / fig: 図の種類(trace.js の FIG) / hide: 図の中で見せるので、変数の欄には出さないもの
//   unit, sec: 関係する教材の節
// 書いてあるコードをそのまま実行した結果と、記録が合うことは tests/trace.test.cjs で確かめている
const TraceSet = (() => {
  const NONE = '—'; // まだ値が入っていない
  const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

  const GROUPS = [
    { id: 'basic', name: '基本の動き', desc: 'まずはここから。代入・繰返し・条件分岐' },
    { id: 'calc', name: '計算と探索', desc: '割り算の余り・探す範囲の動き' },
    { id: 'sort', name: '並べ替え(整列)', desc: '配列の中身がどう動くか' },
    { id: 'data', name: 'データ構造', desc: 'スタック・リスト・キュー' },
    { id: 'rec', name: '再帰と動的計画法', desc: '科目Bで差がつくところ' },
  ];

  const LIST = [
    // ---------- 基本の動き ----------
    {
      id: 'swap', group: 'basic', title: '値の入れ替え', level: 'やさしい', sub: 'tmp に逃がしてから入れ替える',
      desc: '変数 a と b の値を入れ替えます。変数に新しい値を入れると、前の値は消えます。消える前に、tmp に写しておくのがポイントです。',
      code: ['a ← 3', 'b ← 8', 'tmp ← a', 'a ← b', 'b ← tmp'],
      run(t) {
        let a = NONE, b = NONE, tmp = NONE;
        const s = (line, o) => t(line, { a, b, tmp }, o);
        a = 3; s(1);
        b = 8; s(2);
        tmp = a; s(3, { ask: 'tmp', note: 'a の値 3 を tmp に写す。a は 3 のまま変わらない' });
        a = b; s(4, { ask: 'a', note: 'a に b の値 8 が入る。a に入っていた 3 は消えるが、tmp に残してある' });
        b = tmp; s(5, { ask: 'b', note: 'tmp に残しておいた 3 が b に入って、入れ替え完了。tmp を使わずに「a ← b」「b ← a」と書くと、どちらも 8 になってしまう' });
      },
    },
    {
      id: 'sum', group: 'basic', title: '合計を求めるループ', level: 'やさしい', sub: '1 から 5 までを足す',
      desc: '1から5までの整数の合計を求めるプログラムです。goukei の値を追いかけましょう。',
      code: ['goukei ← 0', 'for (i を 1 から 5 まで 1 ずつ増やす)', '  goukei ← goukei + i', 'endfor', 'goukei を出力する'],
      run(t) {
        let goukei = 0, i = NONE;
        const s = (line, o) => t(line, { goukei, i }, o);
        s(1, { note: '合計を入れる変数を、先に 0 にしておく' });
        for (const x of range(1, 5)) {
          const before = goukei;
          i = x; goukei += x;
          s(3, { ask: x === 1 || x === 3 || x === 5 ? 'goukei' : null, note: `i が ${x} なので、${before} + ${x} = ${goukei}` });
        }
        s(5, { note: `繰返しが終わり、${goukei} が出力される` });
      },
    },
    {
      id: 'nest', group: 'basic', title: 'ループの中のループ', level: 'やさしい', sub: '内側は何回まわる?', unit: 'basics-3', sec: 1,
      desc: 'ループの中にループがあると、外側が1回進むたびに、内側は最初から最後まで回ります。内側の始まりが「i から」になっているところに注意しましょう。',
      code: ['kaisu ← 0', 'for (i を 1 から 3 まで 1 ずつ増やす)', '  for (j を i から 3 まで 1 ずつ増やす)', '    kaisu ← kaisu + 1', '  endfor', 'endfor'],
      run(t) {
        let kaisu = 0, i = NONE, j = NONE;
        const s = (line, o) => t(line, { i, j, kaisu }, o);
        s(1);
        for (const x of range(1, 3)) {
          i = x;
          for (const y of range(x, 3)) {
            j = y; kaisu += 1;
            if (x === 1 && y === 3) s(4, { ask: 'kaisu', note: 'i が 1 の間に、j は 1・2・3 と進む。内側は3回まわった' });
            else if (x === 2 && y === 2) s(4, { ask: 'j', q: 'i が 2 に進み、内側のループが始まった。j の値は?', note: '内側は「j を i から」なので、i が 2 のときは 2 から始まる(1 からではない)' });
            else if (x === 3) s(4, { ask: 'kaisu', note: 'i が 3 のとき、j は 3 の1回だけ。全部で 3 + 2 + 1 = 6回' });
            else s(4, { note: `i = ${x}、j = ${y} で1回ぶん増える` });
          }
        }
      },
    },
    {
      id: 'max', group: 'basic', title: '配列の最大値', level: 'やさしい', sub: 'max が書き換わるのはいつ?', ptr: { A: ['i'] },
      desc: '配列 A の中で、いちばん大きい値を求めます。max がいつ書き換わるかがポイントです。',
      code: ['A ← {3, 8, 5, 9, 2}', 'max ← A[1]', 'for (i を 2 から 5 まで 1 ずつ増やす)', '  if (A[i] > max)', '    max ← A[i]', '  endif', 'endfor', 'max を出力する'],
      run(t) {
        const A = [null, 3, 8, 5, 9, 2];
        let max = A[1], i = NONE;
        const s = (line, o) => t(line, { max, i, A }, o);
        s([1, 2], { note: '先頭の値を、とりあえずの最大値にする' });
        for (const x of range(2, 5)) {
          i = x;
          const hit = A[x] > max;
          s(4, { ask: x === 3 ? 'max' : null, q: 'この if を調べたあと、max の値は?', note: `A[${x}]=${A[x]} は、いまの max=${max} より${hit ? '大きい → 次の行へ' : '大きくない → max は変わらない'}` });
          if (hit) { max = A[x]; s(5, { ask: 'max', note: `max が ${max} に書き換わる` }); }
        }
        s(8, { note: '最大値 9 が出力される' });
      },
    },

    // ---------- 計算と探索 ----------
    {
      id: 'base2', group: 'calc', title: '10進数を2進数に直す', level: 'ふつう', sub: '2で割った余りを並べる', unit: 'basics-1', sec: 0, ptr: { B: ['k'] },
      desc: '13 を2進数に直します。2で割った余りを順に B に入れ、商が 0 になるまで続けます。余りは、下の桁から順に出てきます。',
      code: ['n ← 13', 'k ← 0', 'while (n > 0)', '  k ← k + 1', '  B[k] ← n mod 2', '  n ← n ÷ 2 の商', 'endwhile'],
      run(t) {
        let n = 13, k = 0;
        const B = [null, NONE, NONE, NONE, NONE];
        const s = (line, o) => t(line, { n, k, B }, o);
        s([1, 2]);
        while (n > 0) {
          k += 1; B[k] = n % 2;
          s([4, 5], { ask: k === 1 || k === 2 || k === 4 ? `B[${k}]` : null, note: `${n} ÷ 2 = ${Math.floor(n / 2)} 余り ${n % 2}。余りを B[${k}] に入れる` });
          const before = n;
          n = Math.floor(n / 2);
          s(6, { ask: k === 1 || k === 4 ? 'n' : null, note: `n は、${before} ÷ 2 の商 ${n} になる${k === 4 ? '。0 になったので、繰返しを抜ける' : ''}` });
        }
        s(7, { note: 'B[4] から B[1] へ、後ろから読むと 1101。これが 13 の2進数(8 + 4 + 1)' });
      },
    },
    {
      id: 'gcd', group: 'calc', title: 'ユークリッドの互除法', level: 'ふつう', sub: '最大公約数を、余りで求める',
      desc: '48 と 18 の最大公約数を求めます。「割った余りで置き換える」を、b が 0 になるまで繰り返します(mod は割り算の余り)。',
      code: ['a ← 48', 'b ← 18', 'while (b ≠ 0)', '  r ← a mod b', '  a ← b', '  b ← r', 'endwhile', 'a を出力する'],
      run(t) {
        let a = 48, b = 18, r = NONE, k = 0;
        const s = (line, o) => t(line, { a, b, r }, o);
        s([1, 2]);
        while (b !== 0) {
          k += 1;
          r = a % b; s(4, { ask: 'r', note: `${a} ÷ ${b} = ${Math.floor(a / b)} 余り ${r}${r === 0 ? '(割り切れた)' : ''}` });
          a = b; b = r;
          s([5, 6], { ask: k === 1 ? 'b' : null, note: r === 0 ? 'b が 0 になったので、繰返しを抜ける' : `a に前の b(${a})、b に余り(${r})が入る` });
        }
        s(8, { ans: a, q: '48 と 18 の最大公約数はいくつ?', note: '割り切れたときの a が最大公約数。48 = 6 × 8、18 = 6 × 3' });
      },
    },
    {
      id: 'bsearch', group: 'calc', title: '2分探索', level: 'ふつう', sub: '探す範囲を半分ずつにする', unit: 'basics-3', sec: 1, ptr: { A: ['lo', 'mid', 'hi'] },
      desc: '小さい順に並んだ配列 A から x = 29 を探します。真ん中の値と比べて、探す範囲(lo から hi まで)を半分にしていきます。mid の動きを追いましょう。',
      code: ['A ← {2, 5, 9, 13, 21, 29, 35, 41, 50}', 'x ← 29', 'lo ← 1', 'hi ← 9', 'while (lo ≤ hi)', '  mid ← (lo + hi) ÷ 2 の商', '  if (A[mid] = x)', '    return mid', '  elseif (A[mid] < x)', '    lo ← mid + 1', '  else', '    hi ← mid − 1', '  endif', 'endwhile', 'return −1'],
      run(t) {
        const A = [null, 2, 5, 9, 13, 21, 29, 35, 41, 50], x = 29;
        let lo = 1, hi = 9, mid = NONE, k = 0;
        const s = (line, o) => t(line, { x, lo, hi, mid, A }, o);
        s([1, 2, 3, 4], { note: 'はじめは、配列全体が探す範囲' });
        while (lo <= hi) {
          const sum = lo + hi;
          k += 1;
          mid = Math.floor(sum / 2);
          s(6, { ask: 'mid', note: `(${lo} + ${hi}) ÷ 2 = ${sum / 2}${sum % 2 ? ` → 商は ${mid}(切捨て)` : ''}` });
          if (A[mid] === x) { s(8, { note: `A[${mid}]=${A[mid]} が x と等しいので、${mid} を返して終わる。9個の中から、${k}回調べただけで見つかった` }); return; }
          if (A[mid] < x) { lo = mid + 1; s(10, { ask: 'lo', note: `A[${mid}]=${A[mid]} は x=29 より小さい。29 は右側にしかないので、下端 lo を mid + 1 = ${lo} にする` }); }
          else { hi = mid - 1; s(12, { ask: 'hi', note: `A[${mid}]=${A[mid]} は x=29 より大きい。29 は左側にしかないので、上端 hi を mid − 1 = ${hi} にする` }); }
        }
      },
    },
    {
      id: 'match', group: 'calc', title: '文字列の照合', level: '本番レベル', sub: '1文字ずつずらして比べる', fig: 'match', hide: ['T', 'P'],
      desc: '文章 T = ABABC の中から、言葉 P = ABC を探します。P を T の i 文字目にそろえて、先頭から1文字ずつ比べます。違う文字が出たら、P を1文字ぶん右へずらして、また先頭から比べます。',
      code: ['T ← {"A", "B", "A", "B", "C"}', 'P ← {"A", "B", "C"}', 'i ← 1', 'j ← 1', 'while (i ≤ 3 and j ≤ 3)', '  if (T[i + j − 1] = P[j])', '    j ← j + 1', '  else', '    i ← i + 1', '    j ← 1', '  endif', 'endwhile', 'i を出力する'],
      run(t) {
        const T = [null, 'A', 'B', 'A', 'B', 'C'], P = [null, 'A', 'B', 'C'];
        let i = 1, j = 1, k = 0;
        const s = (line, o) => t(line, { i, j, T, P }, o);
        s([1, 2, 3, 4], { note: 'P の先頭を、T の1文字目にそろえて始める' });
        while (i <= 3 && j <= 3) {
          const p = i + j - 1, jj = j;
          k += 1;
          if (T[p] === P[j]) {
            j += 1;
            const note = `T[${p}] と P[${jj}] は、どちらも ${T[p]}。${j > 3 ? 'j が 3 を超えたので、3文字とも一致した' : '次の文字へ進む'}`;
            if (k === 6) s(7, { ans: p, q: `これから比べる P[${jj}] の相手は、T の何番目の文字?`, note: `${note}。T の位置は i + j − 1 = ${i} + ${jj} − 1 = ${p}` });
            else s(7, { ask: k === 2 ? 'j' : null, note });
          } else {
            i += 1; j = 1;
            s([9, 10], { ask: k === 3 ? 'j' : k === 4 ? 'i' : null, note: `T[${p}] は ${T[p]}、P[${jj}] は ${P[jj]}。違うので、i を ${i} に進め、j は 1 に戻す(また先頭から比べる)` });
          }
        }
        s(13, { ans: i, q: 'P は、T の何文字目から見つかった?', note: `i = ${i} なので、${i}文字目から始まる ABC が見つかった` });
      },
    },
    {
      id: 'prime', group: 'calc', title: 'エラトステネスのふるい', level: '本番レベル', sub: '倍数を消して素数を残す', from: { S: 2 }, ptr: { S: ['p', 'j'] },
      desc: '2 から 10 までの整数から、素数だけを残します。S[x] が 1 なら「素数の候補」、0 なら「消した」という印です。小さい方から順に、その数の倍数を消していきます。',
      code: ['S[2] から S[10] までを、すべて 1 にする', 'for (p を 2 から 3 まで 1 ずつ増やす)', '  if (S[p] = 1)', '    j ← p × p', '    while (j ≤ 10)', '      S[j] ← 0', '      j ← j + p', '    endwhile', '  endif', 'endfor'],
      run(t) {
        const S = [null, null, 1, 1, 1, 1, 1, 1, 1, 1, 1];
        let p = NONE, j = NONE;
        const s = (line, o) => t(line, { p, j, S }, o);
        s(1);
        for (const x of [2, 3]) {
          p = x;
          j = p * p;
          s(4, { ask: 'j', note: x === 2 ? '2 × 2 = 4。2 そのものは素数なので消さず、4 から消していく' : '3 × 3 = 9。3 の倍数の 6 は、2 の倍数としてもう消えている' });
          while (j <= 10) {
            const at = j;
            S[at] = 0; j += p;
            s([6, 7], { ask: at === 6 ? 'j' : null, note: `S[${at}] を 0 にして(${at} を消して)、j を ${j} に進める${j > 10 ? '。10 を超えたので、内側の繰返しを抜ける' : ''}` });
          }
        }
        s(10, { ans: S.filter((v) => v === 1).length, q: 'S に 1 が残った数(素数)は、いくつある?', note: '残ったのは 2・3・5・7 の4つ。4 × 4 = 16 は 10 より大きいので、p は 3 まで調べれば十分' });
      },
    },

    // ---------- 並べ替え ----------
    {
      id: 'bubble', group: 'sort', title: 'バブルソート(1回目の走査)', level: 'ふつう', sub: '隣どうしを比べて入れ替える', unit: 'basics-3', sec: 2, ptr: { A: ['j'] },
      desc: '隣どうしを比べて、大きい方を後ろへ送ります。1回目の走査で何が起きるかを追いましょう。',
      code: ['A ← {5, 2, 4, 1}', 'for (j を 1 から 3 まで 1 ずつ増やす)', '  if (A[j] > A[j + 1])', '    A[j] と A[j + 1] の値を入れ替える', '  endif', 'endfor'],
      run(t) {
        const A = [null, 5, 2, 4, 1];
        let j = NONE;
        const s = (line, o) => t(line, { j, A }, o);
        s(1);
        for (const x of range(1, 3)) {
          j = x;
          const hit = A[x] > A[x + 1];
          s(3, { note: `A[${x}]=${A[x]} は A[${x + 1}]=${A[x + 1]} より${hit ? '大きい → 入れ替える' : '大きくない → そのまま'}` });
          if (hit) {
            [A[x], A[x + 1]] = [A[x + 1], A[x]];
            s(4, { ask: `A[${x === 1 ? 1 : x === 2 ? 3 : 4}]`, note: x === 3 ? 'いちばん大きい 5 が、最後まで運ばれた。2回目の走査では、残りの3つを同じように並べる' : `${A[x + 1]} が1つ後ろへ動いた` });
          }
        }
      },
    },
    {
      id: 'selsort', group: 'sort', title: '選択ソート', level: 'ふつう', sub: 'いちばん小さい値を選んで前へ', unit: 'basics-3', sec: 2, ptr: { A: ['i', 'j', 'k'] },
      desc: '残りの中からいちばん小さい値を選び、前から順に決めていきます。k は「いま見つかっている、いちばん小さい値の場所」です。',
      code: ['A ← {7, 3, 9, 1}', 'for (i を 1 から 3 まで 1 ずつ増やす)', '  k ← i', '  for (j を i + 1 から 4 まで 1 ずつ増やす)', '    if (A[j] < A[k])', '      k ← j', '    endif', '  endfor', '  A[i] と A[k] の値を入れ替える', 'endfor'],
      run(t) {
        const A = [null, 7, 3, 9, 1];
        let i = NONE, j = NONE, k = NONE;
        const s = (line, o) => t(line, { i, j, k, A }, o);
        s(1);
        for (const x of range(1, 3)) {
          i = x; k = x;
          s(3, { note: `まず A[${x}]=${A[x]} を、いちばん小さいことにしておく` });
          for (const y of range(x + 1, 4)) {
            j = y;
            if (A[y] < A[k]) {
              const old = k;
              k = y;
              s(6, { ask: (x === 1 && y === 4) || x === 3 ? 'k' : null, note: `A[${y}]=${A[y]} は A[${old}]=${A[old]} より小さい。k に ${y} を覚える` });
            } else {
              s(5, { ask: x === 2 && y === 4 ? 'k' : null, note: `A[${y}]=${A[y]} は A[${k}]=${A[k]} より小さくない。k は ${k} のまま` });
            }
          }
          [A[i], A[k]] = [A[k], A[i]];
          s(9, { ask: x === 1 ? 'A[1]' : null, note: i === k ? '自分自身と入れ替えるので、並びは変わらない' : `A[${i}] に ${A[i]} が決まる${x === 3 ? '。最後の1つも自動的に決まり、整列が終わる' : ''}` });
        }
      },
    },
    {
      id: 'inssort', group: 'sort', title: '挿入ソート', level: '本番レベル', sub: 'ずらして、すき間に入れる', unit: 'basics-3', sec: 2, ptr: { A: ['i', 'j'] },
      desc: '左側を「並べ終わった列」と考えて、次の値を正しい場所に差し込みます。tmp に取り出し、大きい値を1つずつ右へずらして、すき間を作ります。',
      code: ['A ← {4, 7, 2, 5}', 'for (i を 2 から 4 まで 1 ずつ増やす)', '  tmp ← A[i]', '  j ← i − 1', '  while (j ≥ 1 and A[j] > tmp)', '    A[j + 1] ← A[j]', '    j ← j − 1', '  endwhile', '  A[j + 1] ← tmp', 'endfor'],
      run(t) {
        const A = [null, 4, 7, 2, 5];
        let i = NONE, j = NONE, tmp = NONE;
        const s = (line, o) => t(line, { i, j, tmp, A }, o);
        s(1);
        for (const x of range(2, 4)) {
          i = x; tmp = A[x]; j = x - 1;
          s([3, 4], { ask: x === 3 ? 'tmp' : null, note: `A[${x}]=${tmp} を tmp に取り出し、その左隣 j = ${j} から比べ始める` });
          while (j >= 1 && A[j] > tmp) {
            const y = j;
            A[y + 1] = A[y]; j -= 1;
            s([6, 7], { ask: x === 3 && y === 2 ? 'A[3]' : x === 3 && y === 1 ? 'j' : null, note: `A[${y}]=${A[y]} は ${tmp} より大きいので、1つ右へずらす${j === 0 ? '。j が 0 になり、もう左には何もない' : x === 3 ? '(同じ値が2つ並ぶが、2 は tmp にあるので消えない)' : ''}` });
          }
          A[j + 1] = tmp;
          s(9, { ask: x === 4 ? 'A[3]' : null, note: x === 2 ? 'A[1]=4 は 7 より大きくないので、ずらさない。7 は元の場所に戻る' : x === 3 ? 'すき間になった先頭に、tmp の 2 を入れる' : 'A[2]=4 は 5 より大きくないので、そこで止まる。その右隣の A[3] に 5 を入れて、整列が終わる' });
        }
      },
    },

    // ---------- データ構造 ----------
    {
      id: 'rpn', group: 'data', title: 'スタックで式を計算する', level: 'ふつう', sub: '逆ポーランド記法「8 3 − 2 ×」', unit: 'basics-3', sec: 0, ptr: { T: ['i'], S: ['top'] },
      desc: '逆ポーランド記法の式「8 3 − 2 ×」を計算します。数値はスタック S に積み、演算子が来たら、上の2つを取り出して計算した答えを積み直します。top は、いちばん上の場所です。',
      code: ['T ← {8, 3, "−", 2, "×"}', 'top ← 0', 'for (i を 1 から 5 まで 1 ずつ増やす)', '  if (T[i] が数値)', '    top ← top + 1', '    S[top] ← T[i]', '  else', '    top ← top − 1', '    S[top] ← S[top] と S[top + 1] を T[i] で計算した値', '  endif', 'endfor', 'S[1] を出力する'],
      run(t) {
        const T = [null, 8, 3, '−', 2, '×'], S = [null, NONE, NONE];
        let top = 0, i = NONE;
        const s = (line, o) => t(line, { i, top, T, S }, o);
        s([1, 2], { note: 'スタックは空。top は 0' });
        for (const x of range(1, 5)) {
          i = x;
          if (typeof T[x] === 'number') {
            top += 1; S[top] = T[x];
            s([5, 6], { ask: x === 2 ? 'top' : x === 4 ? 'S[2]' : null, note: `${T[x]} は数値なので、top を ${top} にして、そこに積む${x === 4 ? '(残っていた 3 は上書きされる)' : ''}` });
          } else {
            const a = S[top - 1], b = S[top];
            top -= 1; S[top] = T[x] === '−' ? a - b : a * b;
            s([8, 9], { ask: 'S[1]', note: `上の2つを使って ${a} ${T[x]} ${b} = ${S[top]}。先に積んだ方が左側になる。S[2] はもう使わない` });
          }
        }
        s(12, { note: `(8 − 3) × 2 = ${S[1]} が求められた` });
      },
    },
    {
      id: 'list', group: 'data', title: '連結リストに入れる', level: '本番レベル', sub: 'つなぐ順番をまちがえない', unit: 'basics-3', sec: 0, fig: 'chain', ptr: { N: ['p'] },
      desc: '箱を番号でつないだ「連結リスト」に、新しい箱を入れます。V は箱の中の値、N は次の箱の番号です(0 は終わり)。1番の箱から 10 → 20 → 30 とつながっていて、4番の新しい箱(25)を、小さい順になる場所に入れます。',
      code: ['V ← {10, 20, 30, 25}', 'N ← {2, 3, 0, 0}', 'new ← 4', 'p ← 1', 'while (N[p] ≠ 0 and V[N[p]] < V[new])', '  p ← N[p]', 'endwhile', 'N[new] ← N[p]', 'N[p] ← new'],
      run(t) {
        const V = [null, 10, 20, 30, 25], N = [null, 2, 3, 0, 0], neu = 4;
        let p = 1;
        const s = (line, o) => t(line, { p, new: neu, V, N }, o);
        s([1, 2, 3, 4], { note: 'p は、いま見ている箱の番号。先頭の1番から始める' });
        while (N[p] !== 0 && V[N[p]] < V[neu]) {
          const nx = N[p];
          p = nx;
          s(6, { ask: 'p', note: `次の箱(${nx}番)の値は ${V[nx]}。25 より小さいので、そこへ進む` });
        }
        s(5, { note: `次の箱(${N[p]}番)の値は ${V[N[p]]}。25 より大きいので、ここで止まる。新しい箱は ${p}番と ${N[p]}番の間に入る` });
        N[neu] = N[p];
        s(8, { ask: 'N[4]', note: '先に、新しい箱(4番)から 3番(30)へつなぐ' });
        N[p] = neu;
        s(9, { ask: 'N[2]', note: '次に、2番(20)から 4番(25)へつなぐ。これで 10 → 20 → 25 → 30 とつながった。V の並びは変えていない' });
        s(9, { ans: 4, q: 'もし8行目と9行目の順番が逆で、先に N[2] を 4 に書き換えていたら、そのあとの「N[new] ← N[p]」で N[4] に入る値は?', note: 'N[2] はもう 4 なので、N[4] にも 4 が入り、4番の箱が自分自身を指してしまう。30 の箱には、二度とたどり着けない。だから「新しい箱を先につなぐ」' });
      },
    },
    {
      id: 'bfs', group: 'data', title: 'キューで幅優先探索', level: '本番レベル', sub: '近い頂点から順に訪れる', unit: 'basics-3', sec: 3, fig: 'graph', list: ['Q'],
      graph: { 1: [2, 3], 2: [1, 4], 3: [1, 4], 4: [2, 3, 5], 5: [4] },
      desc: '図の1番から、近い順に頂点を訪れます。D[x] は1番からの距離です(−1 は、まだ訪れていない)。enqueue(Q, x) は行列 Q の後ろに x を並べること、dequeue(Q) は先頭を取り出すことを表します。',
      code: ['D ← {0, −1, −1, −1, −1}', 'enqueue(Q, 1)', 'while (Q が空でない)', '  v ← dequeue(Q)', '  for (w に、v の隣の頂点を小さい順に入れる)', '    if (D[w] = −1)', '      D[w] ← D[v] + 1', '      enqueue(Q, w)', '    endif', '  endfor', 'endwhile'],
      run(t) {
        const D = [null, 0, -1, -1, -1, -1], Q = [1];
        let v = NONE, w = NONE;
        const s = (line, o) => t(line, { v, w, Q, D }, o);
        s([1, 2], { note: '出発する1番を、行列に並べる' });
        while (Q.length) {
          v = Q.shift();
          s(4, { ask: v === 2 || v === 3 ? 'v' : null, note: v === 2 ? '先に並んだ 2 が、先に出てくる(先入れ先出し)' : v === 3 ? '4 より先に並んだ 3 が出てくる。だから、近い頂点から順になる' : `先頭の ${v} を取り出す` });
          for (const x of this.graph[v]) {
            w = x;
            if (D[x] === -1) {
              D[x] = D[v] + 1; Q.push(x);
              s([7, 8], { ask: x >= 4 ? `D[${x}]` : null, note: `${x}番ははじめて。D[${v}] + 1 = ${D[x]} を距離にして、行列の後ろに並べる` });
            } else if (v === 2 || (v === 3 && x === 4)) {
              s(6, { note: `${x}番は、もう訪れている(D[${x}]=${D[x]})。二度は並ばない` });
            }
          }
        }
        s(11, { note: '行列が空になって終わり。1 → 2 → 3 → 4 → 5 と、1番に近い順に訪れた' });
      },
    },

    // ---------- 再帰と動的計画法 ----------
    {
      id: 'fact', group: 'rec', title: '再帰で階乗を求める', level: 'ふつう', sub: '呼び出しが積み重なって、戻る', unit: 'basics-3', sec: 5,
      desc: '自分自身を呼び出す「再帰」です。fact(4) を呼び出すと、答えが出るまでの「待ち」が積み重なり、いちばん奥の fact(0) から順に答えが戻ってきます。',
      code: ['○整数型: fact(整数型: n)', '  if (n = 0)', '    return 1', '  endif', '  return n × fact(n − 1)'],
      run(t) {
        const got = { 4: NONE, 3: NONE, 2: NONE, 1: NONE, 0: NONE };
        const s = (line, n, o) => t(line, { n, 'fact(4)': got[4], 'fact(3)': got[3], 'fact(2)': got[2], 'fact(1)': got[1], 'fact(0)': got[0] }, o);
        const fact = (n) => {
          if (n === 0) { got[0] = 1; s(3, n, { ask: 'fact(0)', note: 'n が 0 なので、1 を返す。ここで折り返して、待っていた計算が逆の順に進む' }); return 1; }
          got[n] = '待ち';
          if (n === 2) s(5, n, { ans: 1, q: 'fact(2) の答えを出すために、次に呼び出されるのは fact(?) の「?」は?', note: '2 × fact(1) なので、fact(1) の答えが出るまで待つ' });
          else s(5, n, { note: `${n} × fact(${n - 1}) を計算したい。fact(${n - 1}) の答えが出るまで待つ` });
          const r = fact(n - 1);
          got[n] = n * r;
          s(5, n, { ask: n === 1 ? null : `fact(${n})`, note: `fact(${n - 1}) が ${r} だったので、${n} × ${r} = ${got[n]}${n === 4 ? '。これが答え(4 × 3 × 2 × 1)' : ' を返す'}` });
          return got[n];
        };
        fact(4);
      },
    },
    {
      id: 'inorder', group: 'rec', title: '木を再帰でたどる', level: '本番レベル', sub: '左 → 自分 → 右の順(中間順)', unit: 'basics-3', sec: 3, fig: 'tree', list: ['待っている v', '出力'],
      tree: { L: [null, 2, 4, 0, 0, 0], R: [null, 3, 5, 0, 0, 0] },
      desc: '図の木を「左の子 → 自分 → 右の子」の順にたどる、再帰のプログラムです。L[v] は左の子、R[v] は右の子の番号で、0 は子がないことを表します。walk(1) を呼び出すと、どの順に出力されるでしょう。',
      code: ['○walk(整数型: v)', '  if (v ≠ 0)', '    walk(L[v])', '    v を出力する', '    walk(R[v])', '  endif'],
      run(t) {
        const { L, R } = this.tree;
        const path = [], out = [];
        const s = (line, v, o) => t(line, { v, '待っている v': path.slice(0, -1), 出力: out }, o);
        const walk = (v) => {
          if (v === 0) return;
          path.push(v);
          s(3, v, { note: L[v] ? `自分を出力する前に、左の子 ${L[v]} をたどりに行く。${v} は待つ` : `${v} には左の子がない。walk(0) は何もせずに戻る` });
          walk(L[v]);
          out.push(v);
          s(4, v, {
            ans: v === 3 ? null : v, q: out.length === 1 ? '最初に出力される番号は?' : '次に出力される番号は?',
            note: { 4: 'いちばん左の奥にある 4 が、最初に出力される', 2: '4 が終わったので、待っていた 2 に戻る。左がすんだので、自分を出力する', 5: '2 の次は、2 の右の子 5。5 にも左の子はないので、すぐに出力する', 1: '1 の左側(2・4・5)がすべて終わったので、やっと 1 を出力する', 3: '最後に、1 の右の子 3 を出力する' }[v],
          });
          if (R[v]) s(5, v, { note: `次は、右の子 ${R[v]} をたどりに行く` });
          walk(R[v]);
          path.pop();
        };
        walk(1);
        t(6, { v: 1, '待っている v': [], 出力: out }, { note: '出力は 4 → 2 → 5 → 1 → 3(中間順)。「v を出力する」の行を先頭に移すと先行順(1・2・4・5・3)、最後に移すと後行順(4・5・2・3・1)になる' });
      },
    },
    {
      id: 'coin', group: 'rec', title: '動的計画法: コインの枚数', level: '本番レベル', sub: '小さい答えを表に残して使う', unit: 'basics-3', sec: 5, from: { dp: 0 }, ptr: { dp: ['i'] },
      desc: '1円・3円・4円のコインで、ちょうど6円を払うときの、いちばん少ない枚数を求めます。dp[i] は「i円を払う、いちばん少ない枚数」です。小さい金額の答えを表に残しておき、次の金額の計算に使います。',
      code: ['dp[0] ← 0', 'for (i を 1 から 6 まで 1 ずつ増やす)', '  dp[i] ← dp[i − 1] + 1', '  if (i ≥ 3 and dp[i − 3] + 1 < dp[i])', '    dp[i] ← dp[i − 3] + 1', '  endif', '  if (i ≥ 4 and dp[i − 4] + 1 < dp[i])', '    dp[i] ← dp[i − 4] + 1', '  endif', 'endfor', 'dp[6] を出力する'],
      run(t) {
        const dp = [0, NONE, NONE, NONE, NONE, NONE, NONE];
        let i = NONE;
        const s = (line, o) => t(line, { i, dp }, o);
        s(1, { note: '0円を払うのは0枚' });
        for (const x of range(1, 6)) {
          i = x;
          dp[x] = dp[x - 1] + 1;
          s(3, {
            ask: x === 2 || x === 5 ? `dp[${x}]` : null,
            note: `1円玉を使うなら、${x - 1}円ぶんの ${dp[x - 1]}枚 に1枚足して ${dp[x]}枚${x === 5 ? '。このあと3円玉・4円玉でも試すが、3枚・2枚なので、これより少なくならない' : ''}`,
          });
          for (const [c, line] of [[3, 5], [4, 8]]) {
            if (x >= c && dp[x - c] + 1 < dp[x]) {
              const old = dp[x];
              dp[x] = dp[x - c] + 1;
              s(line, { ask: `dp[${x}]`, note: `${c}円玉を使うなら、${x - c}円ぶんの ${dp[x - c]}枚 に1枚足して ${dp[x]}枚。${old}枚より少ないので書き換える` });
            }
          }
        }
        s(11, { note: '3 + 3 の2枚。大きいコインから順に使うと 4 + 1 + 1 で3枚になってしまうが、表を使うと、いちばん少ない2枚が見つかる' });
      },
    },
  ];

  // 実行の記録を作る。配列は、先頭の番号(from)からの並びに写しておく
  function steps(ex) {
    const out = [];
    const copy = (vars) => Object.fromEntries(Object.entries(vars).map(([k, v]) => {
      if (!Array.isArray(v)) return [k, v];
      return [k, (ex.list || []).includes(k) ? v.slice() : v.slice(ex.from && k in ex.from ? ex.from[k] : 1)];
    }));
    ex.run((line, vars, o = {}) => out.push({
      lines: [].concat(line), vars: copy(vars), ask: o.ask || null, q: o.q || '', ans: o.ans == null ? null : o.ans, note: o.note || '',
    }));
    return out;
  }
  // 聞いている値。'A[3]' は配列 A の3番目
  function answerOf(ex, step) {
    if (step.ans !== null) return step.ans;
    if (!step.ask) return null;
    const m = step.ask.match(/^(.+)\[(\d+)\]$/);
    if (!m) return step.vars[step.ask];
    return step.vars[m[1]][Number(m[2]) - (ex.from && m[1] in ex.from ? ex.from[m[1]] : 1)];
  }

  return { GROUPS, LIST, NONE, steps, answerOf, find: (id) => LIST.find((e) => e.id === id) || null };
})();
