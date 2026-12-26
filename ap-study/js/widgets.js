// さわって学ぶ: 教材内のインタラクティブ部品(ハンズオン)
// render(el, set): set は「はじめの数値」。問題を解いたあとに開くときだけ、その問題の数値を渡す(教材では渡さない)
const Widgets = (() => {
  // 渡された数値を、部品で動かせる範囲に収める。渡されていなければ def を使う
  const num = (v, lo, hi, def) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
  const bits8 = (v) => Array.from({ length: 8 }, (_, i) => (v >> (7 - i)) & 1);
  // スライダーのある部品は、枠を1回だけ書いて、動かしたときは data-o の場所だけを書き換える。
  // 枠ごと書き直すと、つかんでいるスライダーも作り直されて、1目盛りで止まってしまう
  const outputs = (el) => Object.fromEntries([...el.querySelectorAll('[data-o]')].map((x) => [x.dataset.o, x]));

  const REG = {

    // ---- 2進数メーカー: ビットをタップして10進数を作る ----
    bits: {
      render(el, set = {}) {
        let bits = bits8(num(set.v, 0, 255, 45));
        const hex = (b4) => b4.reduce((n, b) => n * 2 + b, 0).toString(16).toUpperCase();
        function paint() {
          const val = bits.reduce((n, b, i) => n + b * 2 ** (7 - i), 0);
          const terms = bits.map((b, i) => (b ? 2 ** (7 - i) : null)).filter((x) => x !== null);
          el.innerHTML = `
            <p class="widget-title">2進数メーカー: ビット(0/1)をタップして、好きな数を作ってみよう</p>
            <div class="w-bits">
              ${bits.map((b, i) => `
                <button class="w-bit ${b ? 'on' : ''}" data-i="${i}">
                  <small>${2 ** (7 - i)}</small><b>${b}</b>
                </button>`).join('')}
            </div>
            <p class="w-result">2進数 ${bits.join('')} = <span style="color:var(--accent)">${val}</span>
              <small>${terms.length ? `(${terms.join(' + ')})` : '(すべて0)'}</small><br>
              <small>16進数では ${hex(bits.slice(0, 4))}${hex(bits.slice(4))}(4桁ずつ ${bits.slice(0, 4).join('')} → ${hex(bits.slice(0, 4))}、${bits.slice(4).join('')} → ${hex(bits.slice(4))})</small></p>
            <p class="widget-note">上の小さい数字が各ビットの「重み」。1にしたビットの重みを合計すると10進数になります。255(全部1)まで作れます。</p>`;
          el.querySelectorAll('.w-bit').forEach((btn) => {
            btn.addEventListener('click', () => {
              bits[Number(btn.dataset.i)] ^= 1;
              paint();
            });
          });
        }
        paint();
      },
    },

    // ---- 論理演算ラボ: スイッチを切り替えてランプの点灯を見る ----
    logic: {
      render(el, set = {}) {
        // 問題に合わせて、出すランプ(式)を選べる
        const EXPR = {
          'A AND B': (a, b) => a & b,
          'A OR B': (a, b) => a | b,
          'A XOR B': (a, b) => a ^ b,
          'NOT A': (a) => a ^ 1,
          'A NAND B': (a, b) => (a & b) ^ 1,
          'A NOR B': (a, b) => (a | b) ^ 1,
          'A NAND A': (a) => (a & a) ^ 1,
          'NOT (A NAND B)': (a, b) => a & b,
          '(NOT A) NAND (NOT B)': (a, b) => ((a ^ 1) & (b ^ 1)) ^ 1,
          'A AND (NOT B)': (a, b) => a & (b ^ 1),
          A: (a) => a,
          'A・B': (a, b) => a & b,
          'A + B': (a, b) => a | b,
          '¬(A・B)': (a, b) => (a & b) ^ 1,
          '¬(A + B)': (a, b) => (a | b) ^ 1,
          '¬A + ¬B': (a, b) => (a ^ 1) | (b ^ 1),
          '¬A・¬B': (a, b) => (a ^ 1) & (b ^ 1),
          'A・¬B': (a, b) => a & (b ^ 1),
          'A・B + A・B̄': (a, b) => (a & b) | (a & (b ^ 1)),
          '(A + B)・(A + ¬B)': (a, b) => (a | b) & (a | (b ^ 1)),
        };
        const names = set.lamps || ['A AND B', 'A OR B', 'A XOR B', 'NOT A'];
        const note = !set.lamps ? 'AND=両方1のとき / OR=どちらかが1 / XOR=2つが「違う」とき。全部の組合せ(4通り)を試すと真理値表が頭に入ります。'
          : /[・¬]/.test(names.join('')) ? '・ は AND(両方1のとき)、+ は OR(どちらかが1)、¬ と上の線は NOT(反対)。4通りとも試して、いつも同じ値になるランプどうしが「等しい式」です。'
            : 'AND=両方1のとき / OR=どちらかが1 / XOR=2つが「違う」とき。NAND は AND の反対、NOR は OR の反対です。全部の組合せ(4通り)を試してみましょう。';
        let A = num(set.A, 0, 1, 1), B = num(set.B, 0, 1, 0);
        function paint() {
          const lamps = names.map((name) => [name, EXPR[name](A, B)]);
          el.innerHTML = `
            <p class="widget-title">論理演算ラボ: スイッチAとBを切り替えて、どのランプが点くか確かめよう</p>
            <div class="w-switch-row">
              <button class="w-switch ${A ? 'on' : ''}" data-sw="A">A = ${A}</button>
              <button class="w-switch ${B ? 'on' : ''}" data-sw="B">B = ${B}</button>
            </div>
            <div class="w-lamps">
              ${lamps.map(([name, v]) => `
                <div class="w-lamp ${v ? 'lit' : ''}">
                  <span class="wl-name">${name}</span>
                  <span class="wl-val">${v}</span>
                </div>`).join('')}
            </div>
            <p class="widget-note">${note}</p>`;
          el.querySelectorAll('.w-switch').forEach((btn) => {
            btn.addEventListener('click', () => {
              if (btn.dataset.sw === 'A') A ^= 1; else B ^= 1;
              paint();
            });
          });
        }
        paint();
      },
    },

    // ---- サブネット・スライダー: /nを動かしてホスト数の変化を見る ----
    subnet: {
      render(el, set = {}) {
        let n = num(set.n, 20, 30, 24);
        el.innerHTML = `
          <p class="widget-title">サブネット・スライダー: /(プレフィックス長)を動かしてみよう</p>
          <div class="w-slider-row">
            <span class="w-slider-val" data-o="n"></span>
            <input type="range" min="20" max="30" value="${n}" aria-label="プレフィックス長">
            <span class="w-slider-out">ホスト数 <b data-o="hosts"></b> 台</span>
          </div>
          <div class="w-bitbar">${'<span></span>'.repeat(32)}</div>
          <p class="widget-note" data-o="note"></p>`;
        const out = outputs(el);
        const cells = el.querySelectorAll('.w-bitbar span');
        function paint() {
          const hosts = (2 ** (32 - n) - 2).toLocaleString();
          const mask = n >= 24 ? `255.255.255.${256 - 2 ** (32 - n)}` : `255.255.${256 - 2 ** (24 - n)}.0`;
          out.n.textContent = `/${n}`;
          out.hosts.textContent = hosts;
          cells.forEach((c, i) => c.classList.toggle('net', i < n));
          out.note.innerHTML = `青 = ネットワーク部(${n}ビット)、残り = ホスト部(${32 - n}ビット)。サブネットマスクは ${mask}。<br>
            ネットワーク部を1ビット増やすと、ホスト数は約半分になります(2^${32 - n} − 2 = ${hosts})。`;
        }
        el.oninput = (ev) => { n = Number(ev.target.value); paint(); };
        paint();
      },
    },

    // ---- 暗号ラボ: シーザー暗号で「鍵」を体感する ----
    caesar: {
      render(el) {
        let shift = 3;
        const enc = (t, k) => t.toUpperCase().replace(/[A-Z]/g,
          (c) => String.fromCharCode((c.charCodeAt(0) - 65 + k) % 26 + 65));
        el.innerHTML = `
          <p class="widget-title">暗号ラボ: 文字を「鍵の数」だけずらす一番シンプルな暗号(シーザー暗号)</p>
          <div class="w-slider-row">
            <input class="w-text" value="HELLO" maxlength="16" placeholder="アルファベットを入力" aria-label="暗号にする文字">
            <span class="w-slider-val" data-o="key"></span>
            <input type="range" min="1" max="25" value="${shift}" aria-label="鍵(ずらす数)">
          </div>
          <div class="w-out" data-o="text"></div>
          <p class="widget-note">
            同じ「鍵(ずらす数)」を知っている人だけが元に戻せる = これが<b>共通鍵暗号</b>の原型です。
            ただし26通り試せば破られてしまうので、実際のAESなどは桁違いに複雑な計算でこれを行っています。</p>`;
        const out = outputs(el);
        const text = el.querySelector('.w-text');
        function paint() {
          out.key.textContent = `鍵=${shift}`;
          out.text.textContent = `暗号文: ${enc(text.value, shift) || '(文字を入力してね)'}`;
        }
        el.oninput = (ev) => {
          if (ev.target !== text) shift = Number(ev.target.value);
          paint();
        };
        paint();
      },
    },
    // ---- 待ち行列シミュレータ: 利用率ρを動かすと待ち時間がどう伸びるか ----
    queue: {
      render(el, set = {}) {
        let rho = num(set.rho, 0.1, 0.95, 0.5);
        const ts = set.ts || 2; // 1人あたりの平均サービス時間
        const tu = set.tu || '分';
        const W = 300, H = 120, X0 = 40, Y0 = 130, MAX = 19;
        const px = (r) => X0 + (r / 0.95) * W;
        const py = (m) => Y0 - (Math.min(m, MAX) / MAX) * H;
        const pts = [];
        for (let r = 0; r <= 0.951; r += 0.01) pts.push(`${px(r).toFixed(1)},${py(r / (1 - r)).toFixed(1)}`);
        el.innerHTML = `
          <p class="widget-title">待ち行列シミュレータ: 窓口の利用率ρを動かして、待ち時間の変化を見てみよう</p>
          <div class="w-slider-row">
            <span class="w-slider-val" style="min-width:4.6em" data-o="rho"></span>
            <input type="range" min="0.1" max="0.95" step="0.05" value="${rho}" aria-label="利用率">
          </div>
          <svg class="w-chart" viewBox="0 0 360 150" role="img" aria-label="利用率と待ち時間のグラフ">
            <line x1="${X0}" y1="${Y0}" x2="${X0 + W}" y2="${Y0}" stroke="var(--ink-3)"/>
            <line x1="${X0}" y1="${Y0}" x2="${X0}" y2="${Y0 - H}" stroke="var(--ink-3)"/>
            <text x="${X0 + W}" y="${Y0 + 14}" text-anchor="end" font-size="10" fill="var(--ink-3)">利用率 ρ → 0.95</text>
            <text x="${X0 - 4}" y="${Y0 - H}" text-anchor="end" font-size="10" fill="var(--ink-3)">19倍</text>
            <polyline points="${pts.join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>
            <circle r="6" fill="var(--gold)" data-o="dot"/>
          </svg>
          <p class="w-result">平均待ち時間 = ρ/(1−ρ) × 平均サービス時間 = <span style="color:var(--accent)" data-o="m"></span>
            <small data-o="wait"></small></p>
          <p class="widget-note">ρ=0.5 で1倍、0.8 で4倍、0.9 で9倍。利用率が1に近づくと待ち時間が急に伸びるので、窓口やサーバの利用率は余裕をもたせて設計します。</p>`;
        const out = outputs(el);
        function paint() {
          const m = rho / (1 - rho);
          out.rho.textContent = `ρ = ${rho.toFixed(2)}`;
          out.dot.setAttribute('cx', px(rho).toFixed(1));
          out.dot.setAttribute('cy', py(m).toFixed(1));
          out.m.textContent = `${m.toFixed(2)}倍`;
          out.wait.textContent = `(1人の処理が${ts}${tu}なら、平均 ${(m * ts).toFixed(1)}${tu} 待つ)`;
        }
        el.oninput = (ev) => { rho = Number(ev.target.value); paint(); };
        paint();
      },
    },

    // ---- 半加算器: 入力A・Bを切り替えて、和と桁上がりを確かめる ----
    adder: {
      render(el) {
        let A = 1, B = 1;
        function paint() {
          const S = A ^ B, Cy = A & B;
          const on = (v) => (v ? 'var(--gold)' : 'var(--line)');
          el.innerHTML = `
            <p class="widget-title">半加算器ラボ: A と B を切り替えて、1桁の足し算がどう計算されるか見てみよう</p>
            <div class="w-switch-row">
              <button class="w-switch ${A ? 'on' : ''}" data-sw="A">A = ${A}</button>
              <button class="w-switch ${B ? 'on' : ''}" data-sw="B">B = ${B}</button>
            </div>
            <svg class="w-chart" viewBox="0 0 390 130" role="img" aria-label="半加算器の回路">
              <text x="16" y="36" font-size="13" font-weight="700" fill="var(--ink)">A</text>
              <text x="16" y="96" font-size="13" font-weight="700" fill="var(--ink)">B</text>
              <polyline points="30,32 110,32 110,40 140,40" fill="none" stroke="${on(A)}" stroke-width="3"/>
              <polyline points="30,92 90,92 90,52 140,52" fill="none" stroke="${on(B)}" stroke-width="3"/>
              <polyline points="110,32 110,80 140,80" fill="none" stroke="${on(A)}" stroke-width="3"/>
              <polyline points="90,92 140,92" fill="none" stroke="${on(B)}" stroke-width="3"/>
              <circle cx="110" cy="32" r="4" fill="${on(A)}"/><circle cx="90" cy="92" r="4" fill="${on(B)}"/>
              <rect x="140" y="28" width="80" height="36" rx="8" fill="var(--surface)" stroke="var(--accent)" stroke-width="1.5"/>
              <text x="180" y="50" text-anchor="middle" font-size="12" font-weight="700" fill="var(--accent)">XOR</text>
              <rect x="140" y="70" width="80" height="36" rx="8" fill="var(--surface)" stroke="var(--accent)" stroke-width="1.5"/>
              <text x="180" y="92" text-anchor="middle" font-size="12" font-weight="700" fill="var(--accent)">AND</text>
              <line x1="220" y1="46" x2="280" y2="46" stroke="${on(S)}" stroke-width="3"/>
              <line x1="220" y1="88" x2="280" y2="88" stroke="${on(Cy)}" stroke-width="3"/>
              <circle cx="296" cy="46" r="14" fill="${S ? 'var(--gold)' : 'var(--surface-2)'}"/>
              <text x="296" y="50" text-anchor="middle" font-size="12" font-weight="700" fill="${S ? 'var(--accent-ink)' : 'var(--ink-3)'}">${S}</text>
              <circle cx="296" cy="88" r="14" fill="${Cy ? 'var(--gold)' : 'var(--surface-2)'}"/>
              <text x="296" y="92" text-anchor="middle" font-size="12" font-weight="700" fill="${Cy ? 'var(--accent-ink)' : 'var(--ink-3)'}">${Cy}</text>
              <text x="318" y="50" font-size="11" font-weight="700" fill="var(--ink-2)">和 S</text>
              <text x="318" y="92" font-size="11" font-weight="700" fill="var(--ink-2)">桁上がり C</text>
            </svg>
            <p class="w-result">${A} + ${B} = <span style="color:var(--accent)">${Cy}${S}</span><small>(2進数。桁上がり ${Cy}、和 ${S})</small></p>
            <p class="widget-note">和は「AとBが違うとき1」なので XOR、桁上がりは「両方1のとき1」なので AND。1 + 1 = 10(2進数)になるのを確かめよう。</p>`;
          el.querySelectorAll('.w-switch').forEach((btn) => {
            btn.addEventListener('click', () => { if (btn.dataset.sw === 'A') A ^= 1; else B ^= 1; paint(); });
          });
        }
        paint();
      },
    },

    // ---- 伝送時間計算機 ----
    transfer: {
      render(el, set = {}) {
        let mb = num(set.mb, 1, 5000, 1000), eff = num(set.eff, 50, 100, 80), mbps = num(set.mbps, 0.1, 10000, 100);
        // 小さいデータの問題から開いたときは、細かく動かせるようにする
        const step = mb < 100 ? 1 : mb % 100 ? 10 : 100;
        const SPEEDS = [...new Set([...(mb < 100 ? [1, 10, 100, 1000] : [10, 100, 1000, 10000]), mbps])].sort((a, b) => a - b);
        const sec = (v) => (v >= 100 ? Math.round(v) : v >= 1 ? Number(v.toFixed(1)) : Number(v.toPrecision(2))).toLocaleString();
        el.innerHTML = `
          <p class="widget-title">伝送時間計算機: データ量・回線速度・伝送効率を変えてみよう</p>
          <div class="w-slider-row">
            <span class="w-slider-val" style="min-width:7.4em" data-o="mb"></span>
            <input type="range" min="${step}" max="${step === 1 ? 100 : 5000}" step="${step}" value="${mb}" data-k="mb" aria-label="データ量">
          </div>
          <div class="w-slider-row">
            <span class="w-slider-val" style="min-width:7.4em" data-o="mbps"></span>
            <input type="range" min="0" max="${SPEEDS.length - 1}" step="1" value="${SPEEDS.indexOf(mbps)}" data-k="mbps" aria-label="回線速度">
          </div>
          <div class="w-slider-row">
            <span class="w-slider-val" style="min-width:7.4em" data-o="eff"></span>
            <input type="range" min="50" max="100" step="10" value="${eff}" data-k="eff" aria-label="伝送効率">
          </div>
          <p class="w-result">伝送時間 = <span data-o="calc"></span> = <span style="color:var(--accent)" data-o="sec"></span></p>
          <p class="widget-note">ポイントは「バイトをビットに直す(×8)」こと。回線速度はビット/秒、データ量はバイトで出題されることが多いので、単位をそろえてから割り算します。</p>`;
        const out = outputs(el);
        function paint() {
          out.mb.textContent = `${mb.toLocaleString()} Mバイト`;
          out.mbps.textContent = `${mbps.toLocaleString()} Mbps`;
          out.eff.textContent = `効率 ${eff}%`;
          out.calc.textContent = `${mb.toLocaleString()}Mバイト × 8 ÷ (${mbps.toLocaleString()}Mbps × ${eff / 100})`;
          out.sec.textContent = `${sec((mb * 8) / (mbps * eff / 100))} 秒`;
        }
        el.oninput = (ev) => {
          const v = Number(ev.target.value);
          if (ev.target.dataset.k === 'mb') mb = v; else if (ev.target.dataset.k === 'mbps') mbps = SPEEDS[v]; else eff = v;
          paint();
        };
        paint();
      },
    },

    // ---- EVMシミュレータ ----
    evm: {
      render(el, set = {}) {
        // 問題に出てこない値は null にする(PV がなければ進捗、AC がなければコストの欄を出さない)。
        // bac(完成時の総予算)を渡すと、完成時の見込み(EAC)も2通りの考え方で計算する
        const v = { pv: 100, ev: 80, ac: 90, ...set };
        const NAME = { pv: ['PV 計画価値', 'var(--ink-3)'], ev: ['EV 出来高', 'var(--accent)'], ac: ['AC 実コスト', 'var(--gold)'] };
        const keys = ['pv', 'ev', 'ac'].filter((k) => v[k] != null);
        const max = [200, 500, 1000, 2000].find((m) => m >= Math.max(...keys.map((k) => v[k]))) || 5000;
        const step = keys.every((k) => v[k] % 10 === 0) ? 10 : 1;
        const unit = set.unit || '万円';
        const yen = (n) => `${Math.round(n).toLocaleString()}${unit}`;
        const signed = (n) => (n < 0 ? `−${Math.abs(n).toLocaleString()}` : n.toLocaleString());
        const lamp = (name, key) => `<div class="w-lamp" data-o="${key}"><span class="wl-name">${name}</span><span class="wl-val"></span></div>`;
        el.innerHTML = `
          <p class="widget-title">EVMシミュレータ: 計画・出来高・実コストを動かして、進捗とコストを判定しよう</p>
          ${keys.map((k) => `
            <div class="w-slider-row">
              <span class="w-slider-val" style="min-width:3em">${k.toUpperCase()}</span>
              <input type="range" min="0" max="${max}" step="${step}" value="${v[k]}" data-k="${k}" aria-label="${k.toUpperCase()}">
            </div>`).join('')}
          ${keys.map((k) => `
            <div class="w-bar-row"><span class="w-bar-label">${NAME[k][0]}</span>
              <span class="w-bar"><span style="background:${NAME[k][1]}" data-o="bar-${k}"></span></span>
              <span class="w-bar-val" style="width:68px" data-o="val-${k}"></span></div>`).join('')}
          <div class="w-lamps">
            ${v.pv == null ? '' : lamp('SV = EV−PV', 'sv')}${v.ac == null ? '' : lamp('CV = EV−AC', 'cv')}
            ${v.pv == null ? '' : lamp('SPI = EV÷PV', 'spi')}${v.ac == null ? '' : lamp('CPI = EV÷AC', 'cpi')}
          </div>
          <p class="w-result" data-o="judge"></p>
          ${v.bac ? '<div class="av-calc" data-o="eac"></div>' : ''}
          <p class="widget-note">どれも「EV(実際に終わった仕事の価値)」が主役。${v.pv == null ? 'CVはマイナス、CPIは1未満' : v.ac == null ? 'SVはマイナス、SPIは1未満' : 'SV・CVはマイナス、SPI・CPIは1未満'}なら黄色に光ります。</p>`;
        const out = outputs(el);
        const show = (key, text, lit) => {
          if (!out[key]) return;
          out[key].classList.toggle('lit', lit);
          out[key].querySelector('.wl-val').textContent = text;
        };
        const word = (n, zero, good, bad) => `<span style="color:${n >= 0 ? 'var(--ok)' : 'var(--ng)'}">${n === 0 ? zero : n > 0 ? good : bad}</span>`;
        function paint() {
          keys.forEach((k) => {
            out[`bar-${k}`].style.width = `${(v[k] / max) * 100}%`;
            out[`val-${k}`].textContent = yen(v[k]);
          });
          const sv = v.ev - v.pv, cv = v.ev - v.ac;
          const spi = v.pv ? v.ev / v.pv : 0, cpi = v.ac ? v.ev / v.ac : 0;
          show('sv', signed(sv), sv < 0);
          show('cv', signed(cv), cv < 0);
          show('spi', spi.toFixed(2), spi < 1);
          show('cpi', cpi.toFixed(2), cpi < 1);
          const lines = [];
          if (v.pv != null) lines.push(`進捗: ${word(sv, '計画どおり', '前倒し', '遅れ')}`);
          if (v.ac != null) lines.push(`コスト: ${word(cv, '予算どおり', '予算内', '予算超過')}`);
          out.judge.innerHTML = lines.join(' ・ ');
          if (v.bac) {
            const n = (x) => x.toLocaleString();
            out.eac.innerHTML = `<div>完成したときの総コストの見込み(EAC)。総予算 BAC = ${yen(v.bac)}</div>
              <div>・今の効率が続くなら: BAC ÷ CPI = ${n(v.bac)} ÷ (${n(v.ev)} ÷ ${n(v.ac)}) = <b>${v.ev && v.ac ? yen((v.bac * v.ac) / v.ev) : '計算できない'}</b></div>
              <div>・残りは計画どおりなら: AC + (BAC − EV) = ${n(v.ac)} + (${n(v.bac)} − ${n(v.ev)}) = <b>${yen(v.ac + v.bac - v.ev)}</b></div>`;
          }
        }
        el.oninput = (ev) => { v[ev.target.dataset.k] = Number(ev.target.value); paint(); };
        paint();
      },
    },

    // ---- パリティチェック: 受信したビットを反転させて、誤りを見つけられるか試す ----
    parity: {
      render(el, set = {}) {
        let data = [1, 0, 1, 1, 0, 0, 1];
        const code = () => data.concat(data.reduce((p, b) => p ^ b, 0)); // 偶数パリティ
        let recv = set.flip ? code().map((b, i) => (set.flip.includes(i) ? b ^ 1 : b)) : null;
        function paint() {
          const sent = code();
          if (!recv) recv = sent.slice();
          const flips = recv.filter((b, i) => b !== sent[i]).length;
          const ones = recv.reduce((n, b) => n + b, 0);
          const ok = ones % 2 === 0;
          const bit = (b, i, cls, label) => `<button class="w-bit ${b ? 'on' : ''} ${cls}" data-i="${i}"><small>${label}</small><b>${b}</b></button>`;
          let verdict;
          if (!ok) verdict = `<span style="color:var(--ok)">1が${ones}個(奇数) → 誤りを検出!</span>`;
          else if (flips === 0) verdict = `1が${ones}個(偶数) → 誤りなし`;
          else verdict = `<span style="color:var(--ng)">1が${ones}個(偶数) → 誤りなしと判定…でも実は${flips}ビット反転している(見逃し)</span>`;
          el.innerHTML = `
            <p class="widget-title">パリティチェック: 通信の途中でビットが反転したら、受け取った側は気づけるか試そう</p>
            <p class="w-row-label">送る側(データ7ビットをタップで変更。最後の P はパリティで、1が偶数個になるように自動で決まる)</p>
            <div class="w-bits" data-row="send">
              ${sent.map((b, i) => bit(b, i, i === 7 ? 'is-parity' : '', i === 7 ? 'P' : `D${i + 1}`)).join('')}
            </div>
            <p class="w-row-label">受け取った側(タップすると、そのビットがノイズで反転する)</p>
            <div class="w-bits" data-row="recv">
              ${recv.map((b, i) => bit(b, i, b !== sent[i] ? 'is-flip' : '', b !== sent[i] ? '反転' : (i === 7 ? 'P' : `D${i + 1}`))).join('')}
            </div>
            <p class="w-result">${verdict}</p>
            <button class="btn-mini" data-reset>ノイズを消す</button>
            <p class="widget-note">1ビットだけ反転させると必ず見つかります。2ビット反転させると偶数に戻ってしまい、見逃すことを確かめてみましょう。どのビットが反転したかも分からないので、パリティでは訂正はできません。</p>`;
          el.querySelectorAll('[data-row="send"] .w-bit').forEach((btn) => {
            btn.addEventListener('click', () => {
              const i = Number(btn.dataset.i);
              if (i === 7) return;
              data[i] ^= 1;
              recv = null;
              paint();
            });
          });
          el.querySelectorAll('[data-row="recv"] .w-bit').forEach((btn) => {
            btn.addEventListener('click', () => { recv[Number(btn.dataset.i)] ^= 1; paint(); });
          });
          el.querySelector('[data-reset]').addEventListener('click', () => { recv = null; paint(); });
        }
        paint();
      },
    },

    // ---- SQL実行ラボ: 用意したSQLを選んで、行の絞込みと結果を見る ----
    sql: {
      render(el, set = {}) {
        const HEAD = ['商品番号', '商品名', '分類', '価格'];
        const DATA = [
          [101, 'メロンパン', 'パン', 180], [102, 'カレーパン', 'パン', 220], [103, '食パン', 'パン', 350],
          [201, '緑茶', '飲料', 150], [202, 'コーヒー', '飲料', 400],
          [301, 'ショートケーキ', '菓子', 480], [302, 'ロールケーキ', '菓子', 1200], [303, 'クッキー', '菓子', 600],
        ];
        const price = (r) => r[3];
        const avg = (rows) => rows.reduce((n, r) => n + price(r), 0) / rows.length;
        const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
        const groupsOf = (rows) => {
          const g = new Map();
          rows.forEach((r) => { if (!g.has(r[2])) g.set(r[2], []); g.get(r[2]).push(r); });
          return [...g.entries()];
        };
        const overall = avg(DATA);
        const Q = [
          {
            label: 'WHERE で行を絞る',
            sql: 'SELECT *\nFROM 商品\nWHERE 価格 >= 400',
            keep: (r) => price(r) >= 400,
            result: (rows) => ({ head: HEAD, rows }),
            note: 'WHERE は1行ずつ条件を調べ、合う行だけを残します(関係演算の「選択」)。',
          },
          {
            label: '列を選んで並べ替え',
            sql: "SELECT 商品名, 価格\nFROM 商品\nWHERE 分類 = 'パン'\nORDER BY 価格 DESC",
            keep: (r) => r[2] === 'パン',
            result: (rows) => ({ head: ['商品名', '価格'], rows: rows.slice().sort((a, b) => price(b) - price(a)).map((r) => [r[1], r[3]]) }),
            note: 'SELECT の後ろに書いた列だけが残り(射影)、ORDER BY … DESC で価格の高い順(降順)に並びます。',
          },
          {
            label: 'GROUP BY で集計',
            sql: 'SELECT 分類, COUNT(*), AVG(価格)\nFROM 商品\nGROUP BY 分類',
            group: true,
            result: (rows) => ({ head: ['分類', 'COUNT(*)', 'AVG(価格)'], rows: groupsOf(rows).map(([k, g]) => [k, g.length, fmt(avg(g))]) }),
            note: 'GROUP BY で分類ごとにまとめ、グループごとに件数と平均を1行で返します。色がグループを表しています。',
          },
          {
            label: 'HAVING でグループを絞る',
            sql: 'SELECT 分類, AVG(価格)\nFROM 商品\nGROUP BY 分類\nHAVING AVG(価格) >= 260',
            group: true,
            keepGroup: (g) => avg(g) >= 260,
            result: (rows) => ({ head: ['分類', 'AVG(価格)'], rows: groupsOf(rows).filter(([, g]) => avg(g) >= 260).map(([k, g]) => [k, fmt(avg(g))]) }),
            note: 'HAVING は、まとめたあとの「グループ」に条件をかけます。平均250円のパンのグループが外れました。1行ずつ調べる WHERE との違いに注目。',
          },
          {
            label: 'LIKE であいまい検索',
            sql: "SELECT 商品名\nFROM 商品\nWHERE 商品名 LIKE '%ケーキ'",
            keep: (r) => r[1].endsWith('ケーキ'),
            result: (rows) => ({ head: ['商品名'], rows: rows.map((r) => [r[1]]) }),
            note: "% は0文字以上の任意の文字列。'%ケーキ' は「ケーキで終わる」という意味です。",
          },
          {
            label: '副問合せ',
            sql: 'SELECT 商品名, 価格\nFROM 商品\nWHERE 価格 > (SELECT AVG(価格)\n              FROM 商品)',
            keep: (r) => price(r) > overall,
            result: (rows) => ({ head: ['商品名', '価格'], rows: rows.map((r) => [r[1], r[3]]) }),
            note: `かっこの中の SELECT(副問合せ)が先に実行され、全商品の平均 ${fmt(overall)}円 が求まります。それより高い商品だけが残ります。`,
          },
        ];
        let qi = num(set.q, 0, Q.length - 1, 0);
        const table = (head, rows, rowCls) => `
          <div class="lesson-table-wrap"><table class="lesson-table w-sql-table">
            <thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
            <tbody>${rows.length ? rows.map((r, i) => `<tr class="${rowCls ? rowCls(i) : ''}">${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')
              : `<tr><td colspan="${head.length}">(該当なし)</td></tr>`}</tbody>
          </table></div>`;
        function paint() {
          const q = Q[qi];
          const kept = q.keep ? DATA.filter(q.keep) : DATA;
          const gIndex = new Map(groupsOf(DATA).map(([k], i) => [k, i]));
          const groupOk = new Map(groupsOf(DATA).map(([k, g]) => [k, !q.keepGroup || q.keepGroup(g)]));
          const cls = (i) => {
            const r = DATA[i];
            if (q.group) return `g${gIndex.get(r[2])}${groupOk.get(r[2]) ? '' : ' is-out'}`;
            return q.keep(r) ? 'is-hit' : 'is-out';
          };
          const res = q.result(kept);
          el.innerHTML = `
            <p class="widget-title">SQL実行ラボ: SQLを選んで、どの行が残り、どんな結果になるか見てみよう</p>
            <div class="w-sql-tabs">${Q.map((x, i) => `<button class="w-sql-tab ${i === qi ? 'on' : ''}" data-q="${i}">${x.label}</button>`).join('')}</div>
            <pre class="lesson-code w-sql-code">${q.sql}</pre>
            <p class="w-row-label">元の表「商品」${q.group ? '(色 = グループ)' : '(色付き = 条件に合う行)'}</p>
            ${table(HEAD, DATA, cls)}
            <p class="w-row-label">実行結果</p>
            ${table(res.head, res.rows)}
            <p class="widget-note">${q.note}</p>`;
          el.querySelectorAll('.w-sql-tab').forEach((btn) => {
            btn.addEventListener('click', () => { qi = Number(btn.dataset.q); paint(); });
          });
        }
        paint();
      },
    },

    // ---- 索引の威力: データ件数と探す回数 ----
    'index-power': {
      render(el, set = {}) {
        let e = num(set.e, 3, 8, 6);
        const jp = (n) => (n >= 1e8 ? `${Math.round(n / 1e7) / 10}億`
          : n >= 1e4 ? `${Math.round(n / 1e4).toLocaleString()}万` : Math.round(n).toLocaleString());
        el.innerHTML = `
          <p class="widget-title">索引の威力: データの件数を増やして、探す回数を比べてみよう</p>
          <div class="w-slider-row">
            <span class="w-slider-val" style="min-width:6em" data-o="n"></span>
            <input type="range" min="3" max="8" step="1" value="${e}" aria-label="データの件数">
          </div>
          <div class="w-bar-row"><span class="w-bar-label">端から順に探す</span>
            <span class="w-bar"><span style="width:100%;background:var(--gold)"></span></span>
            <span class="w-bar-val" style="width:auto;min-width:7.5em" data-o="lin"></span></div>
          <div class="w-bar-row"><span class="w-bar-label">索引で絞り込む</span>
            <span class="w-bar"><span style="background:var(--accent)" data-o="bar"></span></span>
            <span class="w-bar-val" style="width:auto;min-width:7.5em" data-o="idx"></span></div>
          <p class="w-result">索引を使うと、比べる回数は <span style="color:var(--accent)" data-o="gain"></span></p>
          <p class="widget-note">件数が10倍になると、端から探す回数も10倍になりますが、索引で「半分ずつ絞り込む」回数は3〜4回増えるだけです。実際のB+木は1回の読込みで数百の枝から選べるので、1億件でも数回の読込みで目的の行にたどり着けます。</p>`;
        const out = outputs(el);
        function paint() {
          const n = 10 ** e;
          const lin = n / 2;
          const idx = Math.ceil(Math.log2(n));
          out.n.textContent = `${jp(n)}件`;
          out.lin.textContent = `平均 ${jp(lin)}回`;
          out.bar.style.width = `${Math.max(0.8, (idx / lin) * 100)}%`;
          out.idx.textContent = `約 ${idx}回`;
          out.gain.textContent = `約${jp(lin / idx)}分の1`;
        }
        el.oninput = (ev) => { e = Number(ev.target.value); paint(); };
        paint();
      },
    },

    // ---- 網羅チェッカー: テストする人を選んで、流れ図の通った道と、満たした網羅基準を確かめる ----
    // 例は「もし 18歳以上 かつ 会員 なら 割引する」。試験に出る if (A > 0 and B > 0) と同じ形
    coverage: {
      render(el, set = {}) {
        const CASES = [
          { n: '①', who: '20歳の会員', a: 1, b: 1 },
          { n: '②', who: '20歳の非会員', a: 1, b: 0 },
          { n: '③', who: '17歳の会員', a: 0, b: 1 },
          { n: '④', who: '17歳の非会員', a: 0, b: 0 },
        ];
        const yn = (v) => (v ? 'はい' : 'いいえ');
        const LABEL = { a1: '18歳以上? はい', a0: '18歳以上? いいえ', b1: '会員? はい', b0: '会員? いいえ' };
        // need: その基準を満たすのに通る必要があるもの(key は下の paint で集める印)
        const CRIT = [
          { k: 'stmt', name: '命令網羅', what: 'すべての命令を1回は実行する', need: [['s', '「割引する」を実行']] },
          { k: 'dec', name: '判定条件網羅', sub: '= 分岐網羅', what: '判定の「する」と「しない」を両方通す', need: [['d1', '判定: する'], ['d0', '判定: しない']] },
          { k: 'cond', name: '条件網羅', what: 'どの条件でも「はい」と「いいえ」を両方出す', need: ['a1', 'a0', 'b1', 'b0'].map((x) => [x, LABEL[x]]) },
          { k: 'dc', name: '判定条件/条件網羅', what: '上の2つを両方満たす', need: [['ok:dec', '判定条件網羅'], ['ok:cond', '条件網羅']] },
          { k: 'multi', name: '複数条件網羅', what: '条件の組合せ(2² = 4通り)をすべて試す', need: CASES.map((c, i) => ['c' + i, c.n]) },
        ];
        const PRESETS = [['①だけ', [0]], ['①+②', [0, 1]], ['②+③ 落とし穴', [1, 2]], ['①+④', [0, 3]], ['4人全部', [0, 1, 2, 3]]];
        const sel = new Set(set.sel || [1, 2]); // 最初は「条件網羅の落とし穴」の状態で見せる
        const $ = (s) => el.querySelector(s);
        el.innerHTML = `
          <p class="widget-title">網羅チェッカー: テストする人を選んで、どの網羅基準を満たすか確かめよう</p>
          <div class="cov"><div class="cov-grid">
            <div>
              <svg class="cov-flow" viewBox="0 0 352 284" role="img" aria-label="流れ図: もし 18歳以上 かつ 会員 なら 割引する。そうでなければ何もしないで、おわり">
                <g class="cv-edge" data-e="no"><path d="M290 72H336V258H206"/><polygon points="197,258 207,252 207,264"/></g>
                <g class="cv-edge" data-e="yes"><path d="M150 132V154"/><polygon points="150,163 144,153 156,153"/><path d="M150 202V234"/><polygon points="150,243 144,233 156,233"/></g>
                <polygon class="cv-dec" points="150,12 290,72 150,132 10,72"/>
                <text class="cv-tg" x="150" y="44" text-anchor="middle">判定(全体)</text>
                <rect class="cv-cond" x="44" y="57" width="90" height="30" rx="15"/>
                <text class="cv-ct" x="89" y="77" text-anchor="middle">18歳以上?</text>
                <text class="cv-cj" x="150" y="77" text-anchor="middle">かつ</text>
                <rect class="cv-cond" x="166" y="57" width="90" height="30" rx="15"/>
                <text class="cv-ct" x="211" y="77" text-anchor="middle">会員?</text>
                <text class="cv-tc" x="150" y="112" text-anchor="middle">条件(部品)</text>
                <text class="cv-lb" data-l="yes" x="158" y="152">はい</text>
                <text class="cv-lb" data-l="no" x="296" y="63">いいえ</text>
                <text class="cv-lb" x="330" y="140" text-anchor="end">何もしない</text>
                <rect class="cv-stmt" x="90" y="164" width="120" height="38" rx="9"/>
                <text class="cv-st" x="150" y="189" text-anchor="middle">割引する</text>
                <text class="cv-done" x="216" y="189" visibility="hidden">✓ 実行した</text>
                <rect class="cv-end" x="104" y="244" width="92" height="28" rx="14"/>
                <text class="cv-lb" x="150" y="263" text-anchor="middle">おわり</text>
              </svg>
              <div class="cov-cases" role="group" aria-label="テストする人(何人でも選べます)">${CASES.map((c, i) => `
                <button type="button" class="cov-case" data-i="${i}" aria-pressed="false">
                  <b>${c.n} ${c.who}</b>
                  <span class="cov-tags"><i class="cov-t is-c">18歳以上? ${yn(c.a)}</i><i class="cov-t is-c">会員? ${yn(c.b)}</i><i class="cov-t is-d">→ ${c.a && c.b ? '割引する' : 'しない'}</i></span>
                </button>`).join('')}
              </div>
              <div class="cov-presets"><span>例を見る:</span>${PRESETS.map(([t], i) => `<button type="button" class="cov-pre" data-p="${i}">${t}</button>`).join('')}</div>
            </div>
            <div>
              <p class="cov-msg" aria-live="polite"></p>
              <ul class="cov-meters"></ul>
            </div>
          </div></div>
          <p class="widget-note">試験では「if (A &gt; 0 and B &gt; 0)」のような形で出ます。A &gt; 0 が「18歳以上?」、B &gt; 0 が「会員?」に当たり、「はい/いいえ」が「真/偽」になるだけです。</p>`;

        function message(ok, got) {
          if (!sel.size) return ['', 'テストする人を選んでください。4人から何人でも選べます。'];
          if (ok.multi) return ['', '4通りの組合せをすべて試したので、<b>複数条件網羅</b>です。ほかの4つの基準もすべて満たしています。'];
          if (ok.cond && !ok.dec) {
            return ['warn', `<b>これが条件網羅の落とし穴。</b>どの条件にも「はい」と「いいえ」が出たので条件網羅は満たしますが、判定はすべて「${got.has('d1') ? 'する' : 'しない'}」です。${got.has('s') ? '' : '割引の処理は一度も実行されていません(命令網羅も満たさない)。'}`];
          }
          if (ok.dc) return ['', '判定の両方と、条件の「はい」「いいえ」がすべてそろったので、<b>判定条件/条件網羅</b>です。4通りの組合せをすべて試すと、複数条件網羅になります。'];
          if (ok.dec) {
            const miss = ['a1', 'a0', 'b1', 'b0'].filter((x) => !got.has(x)).map((x) => LABEL[x]);
            return ['', `判定の「する」「しない」を両方通ったので、<b>判定条件網羅(分岐網羅)</b>です。条件網羅には、まだ「${miss.join('」「')}」が足りません。`];
          }
          if (ok.stmt) return ['', '「割引する」を1回実行したので、<b>命令網羅</b>です。割引にならない人(②③④のどれか)を足すと、判定条件網羅(分岐網羅)になります。'];
          return ['', '判定がすべて「しない」なので、割引の処理をまだ一度も実行していません。①(20歳の会員)を足すと、命令網羅になります。'];
        }

        function paint() {
          const got = new Set();
          sel.forEach((i) => {
            const c = CASES[i];
            const d = c.a && c.b;
            if (d) got.add('s');
            got.add(d ? 'd1' : 'd0');
            got.add(c.a ? 'a1' : 'a0');
            got.add(c.b ? 'b1' : 'b0');
            got.add('c' + i);
          });
          const ok = {
            stmt: got.has('s'),
            dec: got.has('d1') && got.has('d0'),
            cond: ['a1', 'a0', 'b1', 'b0'].every((x) => got.has(x)),
            multi: CASES.every((c, i) => got.has('c' + i)),
          };
          ok.dc = ok.dec && ok.cond;
          const hit = (key) => (key.startsWith('ok:') ? ok[key.slice(3)] : got.has(key));
          el.querySelectorAll('.cov-case').forEach((b) => b.setAttribute('aria-pressed', String(sel.has(Number(b.dataset.i)))));
          $('.cov-meters').innerHTML = CRIT.map((cr) => `
            <li class="cov-meter ${ok[cr.k] ? 'is-ok' : ''}">
              <div class="cov-mh"><b>${cr.name}${cr.sub ? ` <small>${cr.sub}</small>` : ''}</b><span class="cov-badge">${ok[cr.k] ? '✓ 満たす' : 'まだ'}</span></div>
              <p class="cov-what">${cr.what}</p>
              <div class="cov-chips">${cr.need.map(([key, label]) => `<span class="cov-chip ${hit(key) ? 'is-hit' : ''}">${label}</span>`).join('')}</div>
            </li>`).join('');
          const yes = got.has('d1');
          const no = got.has('d0');
          $('[data-e="yes"]').classList.toggle('on', yes);
          $('[data-e="no"]').classList.toggle('on', no);
          $('[data-l="yes"]').classList.toggle('on', yes);
          $('[data-l="no"]').classList.toggle('on', no);
          $('.cv-stmt').classList.toggle('on', ok.stmt);
          $('.cv-done').setAttribute('visibility', ok.stmt ? 'visible' : 'hidden');
          const [kind, text] = message(ok, got);
          const msg = $('.cov-msg');
          msg.className = `cov-msg${kind ? ' is-warn' : ''}`;
          msg.innerHTML = text;
        }

        // onclick に入れるので、同じ要素で描き直しても処理が二重にならない
        el.onclick = (ev) => {
          const c = ev.target.closest('[data-i]');
          const p = ev.target.closest('[data-p]');
          if (c) {
            const i = Number(c.dataset.i);
            if (sel.has(i)) sel.delete(i); else sel.add(i);
          } else if (p) {
            sel.clear();
            PRESETS[Number(p.dataset.p)][1].forEach((i) => sel.add(i));
          } else return;
          paint();
        };
        paint();
      },
    },
    // ---- 障害回復: チェックポイントと障害の位置から、T1〜T5の回復方法を選ぶ ----
    recovery: {
      render(el) {
        const CP = 45; // チェックポイントの時刻(0〜100)
        const FAIL = 85; // システム障害の時刻
        const TX = [
          { id: 'T1', s: 4, c: 34 },
          { id: 'T2', s: 16, c: 62 },
          { id: 'T3', s: 52, c: 76 },
          { id: 'T4', s: 26, c: null },
          { id: 'T5', s: 62, c: null },
        ];
        const ANS = (t) => (t.c == null ? 'undo' : t.c < CP ? 'none' : 'redo');
        const NAME = { none: '何もしない', redo: 'ロールフォワード', undo: 'ロールバック' };
        // ボタンの文字は、狭い画面では「ロール / フォワード」の切れ目で折り返す
        const BTN = { none: NAME.none, redo: '<span class="nb">ロール</span><span class="nb">フォワード</span>', undo: '<span class="nb">ロール</span><span class="nb">バック</span>' };
        const WHY = {
          none: 'チェックポイントより前にコミット済み。更新はチェックポイントでディスクに書き出されているので、何もしなくてよい。',
          redo: 'チェックポイントの後にコミットした。その更新はディスクに書き出される前に消えたかもしれないので、ログの更新後情報でやり直して残す。',
          undo: '障害の時点でまだコミットしていない。ディスクに書き出されたかもしれない途中の更新を、ログの更新前情報で取り消す。',
        };
        const when = (t) => `${t.s < CP ? 'チェックポイントの前に開始' : 'チェックポイントの後に開始'} → ${t.c == null ? '障害の時点で未コミット' : t.c < CP ? 'チェックポイントの前にコミット' : 'チェックポイントの後にコミット'}`;
        const X = (t) => Math.round((44 + t * 2.86) * 10) / 10;
        const state = {};
        const bars = TX.map((t, i) => {
          const y = 40 + i * 28;
          const x2 = X(t.c == null ? FAIL : t.c);
          return `<text class="rc-id" x="14" y="${y + 5}">${t.id}</text>
            <g class="rc-g" data-g="${t.id}"><line x1="${X(t.s)}" y1="${y}" x2="${x2}" y2="${y}"/>${t.c == null ? '' : `<circle cx="${x2}" cy="${y}" r="5.5"/>`}</g>
            ${t.c == null ? `<text class="rc-x" x="${x2}" y="${y + 6}" text-anchor="middle">✕</text>` : ''}`;
        }).join('');
        el.innerHTML = `
          <p class="widget-title">障害回復: T1〜T5 を、それぞれどう回復すればよいか選ぼう</p>
          <svg class="hx-svg" viewBox="0 0 340 196" role="img" aria-label="時間の流れ図: チェックポイントのあとにシステム障害が起きた。T1〜T5の開始とコミットの時刻">
            <line class="rc-cp" x1="${X(CP)}" y1="24" x2="${X(CP)}" y2="166"/>
            <line class="rc-fail" x1="${X(FAIL)}" y1="24" x2="${X(FAIL)}" y2="166"/>
            <text class="rc-cpl" x="${X(CP)}" y="16" text-anchor="middle">チェックポイント</text>
            <text class="rc-faill" x="${X(FAIL)}" y="16" text-anchor="middle">障害</text>
            ${bars}
            <text x="44" y="188">● コミット　✕ 障害の時点で未完了　時間 →</text>
          </svg>
          <div class="hx-rows">${TX.map((t) => `
            <div class="hx-row" data-t="${t.id}">
              <div class="hx-row-head"><b>${t.id}</b><span>${when(t)}</span></div>
              <div class="hx-tabs is-grid is-3">${['none', 'redo', 'undo'].map((a) => `<button type="button" class="hx-tab" data-a="${a}">${BTN[a]}</button>`).join('')}</div>
              <p class="hx-why" hidden></p>
            </div>`).join('')}
          </div>
          <p class="hx-msg" aria-live="polite"></p>
          <div class="hx-tabs hx-after"><button type="button" class="hx-tab" data-reveal>答えをまとめて見る</button></div>`;

        function answer(id, a, reveal) {
          const t = TX.find((x) => x.id === id);
          const right = ANS(t) === a;
          state[id] = right;
          const row = el.querySelector(`[data-t="${id}"]`);
          row.classList.toggle('is-ok', right);
          row.classList.toggle('is-ng', !right);
          row.querySelectorAll('[data-a]').forEach((b) => {
            b.classList.toggle('is-right', right && b.dataset.a === a);
            b.classList.toggle('is-wrong', !right && b.dataset.a === a);
          });
          const why = row.querySelector('.hx-why');
          why.hidden = false;
          why.innerHTML = right
            ? `<b class="hx-good">${reveal ? '答え' : '✓ 正解'}: ${NAME[a]}</b> ${WHY[a]}`
            : '<b class="hx-bad">✗ ちがいます。</b>見るのは「始まった時刻」ではなく「コミットした時刻(●)」です。チェックポイントの線、障害の線と見比べてみよう。';
          el.querySelector(`[data-g="${id}"]`).setAttribute('class', right ? `rc-g is-${a}` : 'rc-g');
          const n = TX.filter((x) => state[x.id]).length;
          const msg = el.querySelector('.hx-msg');
          msg.classList.toggle('is-ok', n === TX.length);
          msg.innerHTML = n === TX.length
            ? '<b>全部そろいました。</b>ルールは3つだけです。チェックポイントより前にコミット → 何もしない。チェックポイントの後にコミット → ロールフォワード。障害の時点で未コミット → ロールバック。'
            : `${TX.length}つ中 ${n}つ 正解`;
        }

        el.querySelector('.hx-msg').textContent = 'T1〜T5 のそれぞれに、回復の方法を選んでください。';
        el.onclick = (ev) => {
          const b = ev.target.closest('[data-a]');
          if (b) answer(b.closest('[data-t]').dataset.t, b.dataset.a, false);
          else if (ev.target.closest('[data-reveal]')) TX.forEach((t) => answer(t.id, ANS(t), true));
        };
      },
    },

    // ---- バックアップ比べ: 差分と増分で、毎日取る中身と、元に戻すのに要るものを比べる ----
    backup: {
      render(el, set = {}) {
        const DAYS = ['日', '月', '火', '水', '木', '金', '土'];
        const FILES = ['', 'A', 'B', 'C', 'D', 'E', 'F']; // その曜日に変更したファイル
        let mode = set.mode || 'diff';
        let fail = num(set.fail, 1, 6, 4); // はじめは木曜日の夜に障害
        el.innerHTML = `
          <p class="widget-title">バックアップ比べ: 差分と増分で、毎日の中身と、元に戻すのに要るものを比べよう</p>
          <p class="widget-note bk-premise">日曜日にフルバックアップを取り、月曜日から毎日1つずつファイル(A〜F)を変更する場合で比べます。</p>
          <p class="w-row-label">月〜土に取るバックアップの方式</p>
          <div class="hx-tabs is-grid">
            <button type="button" class="hx-tab" data-m="diff">差分バックアップ</button>
            <button type="button" class="hx-tab" data-m="inc">増分バックアップ</button>
          </div>
          <p class="w-row-label">障害が起きた曜日(その日のバックアップを取った後)</p>
          <div class="hx-tabs is-grid is-6">${[1, 2, 3, 4, 5, 6].map((d) => `<button type="button" class="hx-tab" data-f="${d}" aria-label="${DAYS[d]}曜日">${DAYS[d]}</button>`).join('')}</div>
          <ol class="bk-days"></ol>
          <p class="hx-msg" aria-live="polite"></p>`;

        function paint() {
          el.querySelectorAll('[data-m]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === mode)));
          el.querySelectorAll('[data-f]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.f) === fail)));
          const kind = mode === 'diff' ? '差分' : '増分';
          el.querySelector('.bk-days').innerHTML = DAYS.map((name, d) => {
            const after = d > fail;
            const need = d === 0 || (!after && (mode === 'inc' || d === fail));
            const files = d === 0 ? ['すべて'] : mode === 'diff' ? FILES.slice(1, d + 1) : [FILES[d]];
            return `<li class="bk-day ${need ? 'is-need' : ''} ${after ? 'is-after' : ''}">
              <span class="bk-d">${name}</span>
              <span class="bk-kind">${d === 0 ? 'フル' : kind}</span>
              <span class="bk-files">${after ? '<small>障害の後なので、まだない</small>' : files.map((f) => `<i class="bk-f">${f}</i>`).join('')}</span>
              <span class="bk-tag">${need ? '復元に使う' : ''}</span>
            </li>`;
          }).join('');
          const day = DAYS[fail];
          const changed = FILES.slice(1, fail + 1).join('・');
          el.querySelector('.hx-msg').innerHTML = mode === 'diff'
            ? `${day}曜日の夜に障害 → 元に戻すのに使うのは、<b>日曜日のフル + ${day}曜日の差分の<span class="hx-nw">2つ</span></b>。${day}曜日の差分には、フルの後の変更(${changed})がすべて入っているからです。そのかわり、差分は日がたつほど1回の量が増えます。`
            : `${day}曜日の夜に障害 → 元に戻すのに使うのは、<b>日曜日のフル + ${fail === 1 ? '月曜日の増分' : `月〜${day}曜日の増分<span class="hx-nw">${fail}つ</span>`}</b>。増分には前回からの変更しか入っていないので、古い順に全部重ねます。そのかわり、1回の量は毎日少なくて済みます。`;
        }

        el.onclick = (ev) => {
          const m = ev.target.closest('[data-m]');
          const f = ev.target.closest('[data-f]');
          if (m) mode = m.dataset.m;
          else if (f) fail = Number(f.dataset.f);
          else return;
          paint();
        };
        paint();
      },
    },

    // ---- 鍵えらび: 暗号化と署名で、誰のどの鍵を使うかを選ぶ ----
    keys: {
      render(el, set = {}) {
        const KEYS = ['A-pub', 'A-sec', 'B-pub', 'B-sec'];
        const kname = (k) => `${k[0]}さんの${k.endsWith('pub') ? '公開鍵' : '秘密鍵'}`;
        const P = {
          enc: {
            tab: '<b>暗号化</b><small>秘密にして送る</small>',
            steps: [
              { who: 'A', q: 'Aさんが、メッセージを暗号化するのに使う鍵は?', ans: 'B-pub', ok: 'Bさんの公開鍵で閉じた暗号文は、ペアになるBさんの秘密鍵でしか開けられません。公開鍵なので、Aさんも手に入れられます。' },
              { who: 'B', q: 'Bさんが、受け取った暗号文を復号するのに使う鍵は?', ans: 'B-sec', ok: '開けられるのは、ペアになるBさんの秘密鍵だけ。Bさん本人しか持っていないので、ほかの人には読めません。' },
            ],
            done: '暗号化は、受け取る人(Bさん)の鍵ペアを使います。Bさんの公開鍵で閉じて、Bさんの秘密鍵で開く。',
          },
          sig: {
            tab: '<b>署名</b><small>本人だと証明する</small>',
            steps: [
              { who: 'A', q: 'Aさんが、署名を作るのに使う鍵は?', ans: 'A-sec', ok: '署名は「本人にしか作れない」ことが大事。Aさんしか持っていない、Aさんの秘密鍵で作ります。' },
              { who: 'B', q: 'Bさんが、署名を確かめる(検証する)のに使う鍵は?', ans: 'A-pub', ok: '確かめるのは誰でもできる必要があります。公開されている、Aさんの公開鍵で確かめます。' },
            ],
            done: '署名は、送る人(Aさん)の鍵ペアを使います。Aさんの秘密鍵で作って、Aさんの公開鍵で確かめる。',
          },
        };
        // まちがえた鍵を選んだときの説明
        function wrong(p, i, key) {
          const who = P[p].steps[i].who;
          if (key.endsWith('sec') && key[0] !== who) return `${kname(key)}は、${key[0]}さん本人しか持っていません。${who}さんは使えません。`;
          if (p === 'enc') {
            if (i === 0) return key === 'A-pub' ? 'Aさんの公開鍵で閉じると、開けられるのはAさんの秘密鍵だけ。受け取ったBさんが読めません。' : '自分の秘密鍵で閉じると、Aさんの公開鍵を持っている誰でも開けられてしまい、秘密になりません。';
            return key === 'B-pub' ? '公開鍵で閉じたものは、同じ公開鍵では開けられません。ペアになる秘密鍵が必要です。' : 'この暗号文は、Bさんの公開鍵で閉じてあります。Aさんの鍵では開けられません。';
          }
          if (i === 0) return '公開鍵は誰でも持っているので、それで作った署名は、誰にでも作れてしまいます。';
          return 'この署名は、Aさんの秘密鍵で作られています。確かめるには、ペアになるAさんの公開鍵が必要です。';
        }
        let cur = set.p || 'enc';
        const got = { enc: [null, null], sig: [null, null] }; // 選んだ鍵
        el.innerHTML = `
          <p class="widget-title">鍵えらび: Aさんが Bさんにメッセージを送るとき、誰のどの鍵を使う?</p>
          <div class="ky-people">
            <div class="ky-p is-a"><b>Aさん</b><span>送る人</span></div>
            <span class="ky-arrow" aria-hidden="true">→</span>
            <div class="ky-p is-b"><b>Bさん</b><span>受け取る人</span></div>
          </div>
          <p class="ky-rule">どちらも、公開鍵(みんなに配ってよい)と秘密鍵(本人だけが持つ)のペアを持っています。</p>
          <div class="hx-tabs is-grid">${Object.keys(P).map((p) => `<button type="button" class="hx-tab" data-p="${p}">${P[p].tab}</button>`).join('')}</div>
          <div class="hx-rows ky-steps"></div>
          <p class="hx-msg" aria-live="polite"></p>`;

        function paint() {
          el.querySelectorAll('[data-p]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.p === cur)));
          el.querySelector('.ky-steps').innerHTML = P[cur].steps.map((s, i) => {
            const pick = got[cur][i];
            const right = pick === s.ans;
            return `<div class="hx-row ${pick ? (right ? 'is-ok' : 'is-ng') : ''}" data-s="${i}">
              <div class="hx-row-head"><b>${i + 1}</b><span>${s.q}</span></div>
              <div class="ky-keys">${KEYS.map((k) => `<button type="button" class="ky-key is-${k[0].toLowerCase()} ${pick === k ? (right ? 'is-right' : 'is-wrong') : ''}" data-k="${k}">${kname(k)}</button>`).join('')}</div>
              ${pick ? `<p class="hx-why">${right ? `<b class="hx-good">✓ 正解。</b>${s.ok}` : `<b class="hx-bad">✗ ちがいます。</b>${wrong(cur, i, pick)}`}</p>` : ''}
            </div>`;
          }).join('');
          const ok = (p) => P[p].steps.every((s, i) => got[p][i] === s.ans);
          const msg = el.querySelector('.hx-msg');
          msg.classList.toggle('is-ok', ok(cur));
          msg.innerHTML = ok('enc') && ok('sig')
            ? '<b>両方そろいました。</b>暗号化は受け取る人の鍵ペア、署名は送る人の鍵ペア。使う鍵の持ち主が逆になる点が、試験でいちばん問われるところです。'
            : ok(cur) ? `<b>そのとおり。</b>${P[cur].done}${cur === 'enc' ? '次は「署名」も試してみよう。' : '「暗号化」とも比べてみよう。'}` : '1と2の鍵を、それぞれ選んでください。';
        }

        el.onclick = (ev) => {
          const p = ev.target.closest('[data-p]');
          const k = ev.target.closest('[data-k]');
          if (p) cur = p.dataset.p;
          else if (k) got[cur][Number(k.closest('[data-s]').dataset.s)] = k.dataset.k;
          else return;
          paint();
        };
        paint();
      },
    },

    // ---- 稼働率の計算: つなぎ方と各装置の稼働率を変えて、途中の式を確かめる ----
    availability: {
      render(el, set = {}) {
        const v = {}; // 百分率(0.80〜0.99 をスライダーで選ぶ)
        ['A', 'B', 'C'].forEach((k) => { v[k] = num(set[k], 80, 99, 90); });
        let cfg = set.cfg || 'series';
        const CFG = { series: '直列', parallel: '並列', mix: '並列のあとに直列' };
        const r4 = (x) => String(Math.round(x * 10000) / 10000);
        const f2 = (n) => (n / 100).toFixed(2);
        // 装置の箱と線(viewBox 340 × 120)
        const box = (x, y, k) => `<rect class="av-box" x="${x}" y="${y}" width="64" height="34" rx="8"/><text class="av-t" x="${x + 32}" y="${y + 22}" text-anchor="middle">${k} ${f2(v[k])}</text>`;
        function diagram() {
          if (cfg === 'series') {
            return `<path class="av-line" d="M10 60H330"/>${box(80, 43, 'A')}${box(196, 43, 'B')}`;
          }
          if (cfg === 'parallel') {
            return `<path class="av-line" d="M10 60H90M90 28V92M90 28H250M90 92H250M250 28V92M250 60H330"/>${box(138, 11, 'A')}${box(138, 75, 'B')}`;
          }
          return `<path class="av-line" d="M10 60H40M40 28V92M40 28H170M40 92H170M170 28V92M170 60H330"/>${box(73, 11, 'A')}${box(73, 75, 'B')}${box(232, 43, 'C')}`;
        }
        el.innerHTML = `
          <p class="widget-title">稼働率の計算: つなぎ方と各装置の稼働率を変えて、式を確かめよう</p>
          <div class="hx-tabs">${Object.keys(CFG).map((k) => `<button type="button" class="hx-tab" data-c="${k}">${CFG[k]}</button>`).join('')}</div>
          <svg class="hx-svg av-svg" viewBox="0 0 340 120" role="img" aria-label="装置のつなぎ方の図"></svg>
          <div class="av-sliders">${['A', 'B', 'C'].map((k) => `
            <label class="av-sl" data-sl="${k}"><span>装置${k}</span><input type="range" min="80" max="99" step="1" value="${v[k]}" data-v="${k}" aria-label="装置${k}の稼働率"><b></b></label>`).join('')}
          </div>
          <div class="av-calc"></div>
          <p class="hx-msg" aria-live="polite"></p>`;

        function paint() {
          el.querySelectorAll('[data-c]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.c === cfg)));
          el.querySelector('[data-sl="C"]').hidden = cfg !== 'mix';
          ['A', 'B', 'C'].forEach((k) => { el.querySelector(`[data-sl="${k}"] b`).textContent = f2(v[k]); });
          el.querySelector('.av-svg').innerHTML = diagram();
          const a = v.A / 100;
          const b = v.B / 100;
          const c = v.C / 100;
          const both = (1 - a) * (1 - b);
          let lines;
          let total;
          if (cfg === 'series') {
            total = a * b;
            lines = [`全体 = A × B = ${f2(v.A)} × ${f2(v.B)} = <b>${r4(total)}</b>`];
          } else if (cfg === 'parallel') {
            total = 1 - both;
            lines = [`2台とも止まる確率 = (1 − A) × (1 − B) = ${f2(100 - v.A)} × ${f2(100 - v.B)} = ${r4(both)}`, `全体 = 1 − ${r4(both)} = <b>${r4(total)}</b>`];
          } else {
            const p = 1 - both;
            total = p * c;
            lines = [`① AとBの並列部分 = 1 − (1 − A)(1 − B) = 1 − ${f2(100 - v.A)} × ${f2(100 - v.B)} = ${r4(p)}`, `② その後ろにCを直列 = ${r4(p)} × ${f2(v.C)} = <b>${r4(total)}</b>`];
          }
          el.querySelector('.av-calc').innerHTML = lines.map((l) => `<div>${l}</div>`).join('');
          el.querySelector('.hx-msg').innerHTML = cfg === 'series'
            ? `直列は1台でも止まると全体が止まるので、全体の稼働率(${r4(total)})は、どの装置よりも<b>低く</b>なります。`
            : cfg === 'parallel'
              ? `並列はどちらか1台が動けばよいので、「全部止まる確率」を1から引きます。全体の稼働率(${r4(total)})は、どの装置よりも<b>高く</b>なります。`
              : '組み合わせたときは、<b>並列の部分を先に1台とみなして計算</b>し、その値を直列の式に入れます。';
        }

        el.onclick = (ev) => {
          const b = ev.target.closest('[data-c]');
          if (!b) return;
          cfg = b.dataset.c;
          paint();
        };
        el.oninput = (ev) => {
          const k = ev.target.dataset && ev.target.dataset.v;
          if (!k) return;
          v[k] = Number(ev.target.value);
          paint();
        };
        paint();
      },
    },

    // ---- スタブとドライバ: 結合テストの順番で、どこに代役が入るかを見る ----
    stubdriver: {
      render(el, set = {}) {
        let mode = set.mode || 'top';
        let step = num(set.step, 0, 2, 0);
        const POS = { A: [170, 26], B: [95, 86], C: [245, 86], D: [45, 146], E: [150, 146] };
        const EDGES = [['A', 'B'], ['A', 'C'], ['B', 'D'], ['B', 'E']];
        // real = テストする本物 / stub = 呼ばれる側の代役 / driver = 呼ぶ側の代役 / none = まだない
        const PLAN = {
          top: [
            { A: 'real', B: 'stub', C: 'stub', D: 'none', E: 'none', text: 'まず最上位のAをテストします。Aが呼び出すBとCはまだないので、代わりに<b>スタブ(呼ばれる側の代役)</b>を置きます。' },
            { A: 'real', B: 'real', C: 'stub', D: 'stub', E: 'stub', text: 'Bができたので、Aにつなぎます。Bが呼び出すDとEはまだないので、<b>スタブ</b>を置きます。Cもまだスタブのままです。' },
            { A: 'real', B: 'real', C: 'real', D: 'real', E: 'real', text: '全部そろいました。上から下へ広げていくので、代役はいつも<b>下(呼ばれる側)のスタブ</b>です。' },
          ],
          bottom: [
            { A: 'none', B: 'driver', C: 'none', D: 'real', E: 'real', text: 'まず最下位のDとEをテストします。DとEを呼び出すBはまだないので、代わりに<b>ドライバ(呼ぶ側の代役)</b>がDとEを呼び出します。' },
            { A: 'driver', B: 'real', C: 'real', D: 'real', E: 'real', text: 'BとCができたので、D・Eとつなぎます。BとCを呼び出すAはまだないので、<b>ドライバ</b>を置きます。' },
            { A: 'real', B: 'real', C: 'real', D: 'real', E: 'real', text: '全部そろいました。下から上へ広げていくので、代役はいつも<b>上(呼ぶ側)のドライバ</b>です。' },
          ],
        };
        const LABEL = { real: (m) => m, stub: (m) => `${m}のスタブ`, driver: (m) => `${m}のドライバ`, none: (m) => m };
        el.innerHTML = `
          <p class="widget-title">スタブとドライバ: 結合テストで、まだないモジュールの代役がどこに入るか見てみよう</p>
          <div class="hx-tabs is-grid">
            <button type="button" class="hx-tab" data-m="top"><b>トップダウン</b><small>上から組む</small></button>
            <button type="button" class="hx-tab" data-m="bottom"><b>ボトムアップ</b><small>下から組む</small></button>
          </div>
          <div class="hx-tabs is-grid is-3">${[0, 1, 2].map((i) => `<button type="button" class="hx-tab" data-s="${i}">ステップ${i + 1}</button>`).join('')}</div>
          <svg class="hx-svg sd-svg" viewBox="0 0 340 172" role="img" aria-label="モジュールの呼出し関係の図: AがBとCを呼び、BがDとEを呼ぶ"></svg>
          <div class="sd-legend"><span><i class="is-real"></i>テストする本物</span><span><i class="is-stub"></i>代役(スタブ・ドライバ)</span><span><i class="is-none"></i>まだない</span></div>
          <p class="hx-msg" aria-live="polite"></p>
          <p class="widget-note">矢印の向きは「呼び出す → 呼び出される」。上のモジュールが下のモジュールを呼び出します。</p>`;

        function paint() {
          el.querySelectorAll('[data-m]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === mode)));
          el.querySelectorAll('[data-s]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.s) === step)));
          const st = PLAN[mode][step];
          // 呼び出す側(上)の下端から、呼び出される側(下)の上端へ矢印を引く
          const edges = EDGES.map(([p, c]) => {
            const [x1, y0] = POS[p];
            const [tx, y2] = POS[c];
            const y1 = y0 + 15;
            const ty = y2 - 15;
            const ang = Math.atan2(ty - y1, tx - x1);
            const hd = (d) => `${(tx - 9 * Math.cos(ang + d)).toFixed(1)},${(ty - 9 * Math.sin(ang + d)).toFixed(1)}`;
            const faint = st[p] === 'none' || st[c] === 'none' ? 'is-faint' : '';
            return `<g class="sd-edge ${faint}"><line x1="${x1}" y1="${y1}" x2="${tx}" y2="${ty}"/><polygon points="${tx},${ty} ${hd(-0.45)} ${hd(0.45)}"/></g>`;
          }).join('');
          const nodes = Object.keys(POS).map((m) => {
            const [x, y] = POS[m];
            return `<g class="sd-node is-${st[m]}" data-node="${m}"><rect x="${x - 44}" y="${y - 15}" width="88" height="30" rx="8"/><text x="${x}" y="${y + 5}" text-anchor="middle">${LABEL[st[m]](m)}</text></g>`;
          }).join('');
          el.querySelector('.sd-svg').innerHTML = edges + nodes;
          el.querySelector('.hx-msg').innerHTML = st.text;
        }

        el.onclick = (ev) => {
          const m = ev.target.closest('[data-m]');
          const s = ev.target.closest('[data-s]');
          if (m) { mode = m.dataset.m; step = 0; } else if (s) step = Number(s.dataset.s);
          else return;
          paint();
        };
        paint();
      },
    },

    // ---- ページの置換え: FIFO と LRU で、どのページを追い出すかを1歩ずつ比べる ----
    'page-replace': {
      render(el, set = {}) {
        // refs を渡すと、「この問題の並び」を選べるようにして、そこから始める
        const SEQ = { ex: [1, 2, 3, 1, 4, 1, 2], more: [2, 3, 2, 1, 5, 2, 4, 5], ...(set.refs ? { own: set.refs } : {}) };
        const SLOTS = 3; // 主記憶の枠の数
        const ALGO = {
          fifo: { tab: '<b>FIFO</b><small>先に読み込んだ順</small>', order: '読み込んだ順', out: 'いちばん前に読み込んだ' },
          lru: { tab: '<b>LRU</b><small>長く使っていない順</small>', order: '使った順', out: 'いちばん長く使われていない' },
        };
        let algo = set.algo || 'fifo';
        let seq = set.refs ? 'own' : 'ex';
        let step = 0; // いくつ目の参照まで進めたか(0 = まだ始めていない)

        // 参照の列を最初から順にたどり、各時点の枠の中身と「追い出す順番」を記録する
        function run(refs, a) {
          const slots = [];
          const order = []; // 先頭が、次に追い出されるページ
          let faults = 0;
          return refs.map((pg) => {
            const hit = slots.includes(pg);
            let out = null;
            if (hit) {
              // LRU は、使ったページを「いちばん最近使った」として列の最後へ動かす。FIFO は動かさない
              if (a === 'lru') { order.splice(order.indexOf(pg), 1); order.push(pg); }
            } else {
              faults += 1;
              if (slots.length < SLOTS) slots.push(pg);
              else { out = order.shift(); slots[slots.indexOf(out)] = pg; }
              order.push(pg);
            }
            return { pg, hit, out, faults, slots: slots.slice(), order: order.slice() };
          });
        }

        el.innerHTML = `
          <p class="widget-title">ページの置換え: 主記憶の枠は3つ。FIFO と LRU で、追い出すページを1歩ずつ比べよう</p>
          <div class="hx-tabs is-grid">${Object.keys(ALGO).map((k) => `<button type="button" class="hx-tab" data-a="${k}">${ALGO[k].tab}</button>`).join('')}</div>
          <p class="w-row-label">参照するページの順番</p>
          <div class="hx-tabs is-grid">${set.refs ? `<button type="button" class="hx-tab is-own" data-q="own"><b>この問題の並び</b> ${set.refs.join(',')}</button>` : ''}<button type="button" class="hx-tab" data-q="ex">1,2,3,1,4,1,2</button><button type="button" class="hx-tab" data-q="more">2,3,2,1,5,2,4,5</button></div>
          <table class="pr-table"></table>
          <p class="pr-legend"><span class="hx-nw"><span class="pr-f">●</span> ページフォールト(読み込む)</span>　<span class="hx-nw"><span class="pr-h">○</span> 主記憶にあった</span></p>
          <div class="pr-queue"></div>
          <div class="hx-tabs is-grid is-3">
            <button type="button" class="hx-tab" data-go="reset">最初から</button>
            <button type="button" class="hx-tab" data-go="back">◀ 戻る</button>
            <button type="button" class="hx-tab" data-go="next">進む ▶</button>
          </div>
          <p class="hx-msg" aria-live="polite"></p>`;

        function paint() {
          const refs = SEQ[seq];
          const log = run(refs, algo);
          el.querySelectorAll('[data-a]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.a === algo)));
          el.querySelectorAll('[data-q]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.q === seq)));
          el.querySelector('[data-go="back"]').disabled = step === 0;
          el.querySelector('[data-go="reset"]').disabled = step === 0;
          el.querySelector('[data-go="next"]').disabled = step === refs.length;
          // 表: 列 = 参照の順番、行 = 枠1〜3 と結果
          const head = refs.map((pg, t) => `<th scope="col" class="${t === step - 1 ? 'is-cur' : t >= step ? 'is-future' : ''}">${pg}</th>`).join('');
          const rows = [0, 1, 2].map((r) => `<tr><th scope="row">枠${r + 1}</th>${log.map((s, t) => {
            if (t >= step) return '<td></td>';
            const v = s.slots[r];
            const fresh = !s.hit && v === s.pg;
            return `<td class="${fresh ? 'is-new' : ''} ${t === step - 1 ? 'is-cur' : ''}">${v == null ? '' : v}</td>`;
          }).join('')}</tr>`).join('');
          const res = `<tr class="pr-res"><th scope="row">結果</th>${log.map((s, t) => `<td>${t >= step ? '' : s.hit ? '<span class="pr-h" aria-label="主記憶にあった">○</span>' : '<span class="pr-f" aria-label="ページフォールト">●</span>'}</td>`).join('')}</tr>`;
          el.querySelector('.pr-table').innerHTML = `<thead><tr><th scope="col">参照</th>${head}</tr></thead><tbody>${rows}${res}</tbody>`;
          // 追い出す順番(先頭が次に追い出されるページ)
          const now = step ? log[step - 1] : null;
          const order = now ? now.order : [];
          el.querySelector('.pr-queue').innerHTML = `<p class="pr-ql">追い出す順番<small>${ALGO[algo].order}に並べる</small></p>
            <ol class="pr-chips">${order.length ? order.map((pg, i) => `<li class="${i === 0 && order.length === SLOTS ? 'is-next' : ''}"><b>${pg}</b>${i === 0 && order.length === SLOTS ? '<small>次に追い出す</small>' : ''}</li>`).join('') : '<li class="is-empty">まだ空</li>'}</ol>`;
          // 説明
          const msg = el.querySelector('.hx-msg');
          msg.classList.toggle('is-ok', step === refs.length);
          if (!now) {
            msg.innerHTML = '「進む ▶」を押して、ページを1つずつ参照してみよう。主記憶の枠は3つで、最初は空です。';
            return;
          }
          let text;
          if (now.hit) {
            text = `ページ ${now.pg} は主記憶にある → フォールトは起きません。` + (algo === 'lru'
              ? `LRU では、いま使った ${now.pg} を「いちばん最近使った」として、並びの最後に動かします。`
              : 'FIFO では、使っても追い出す順番は変わりません。');
          } else if (now.out == null) {
            text = `ページ ${now.pg} は主記憶にない → <b>ページフォールト(${now.faults}回目)</b>。空いている枠に読み込みます。`;
          } else {
            text = `ページ ${now.pg} は主記憶にない → <b>ページフォールト(${now.faults}回目)</b>。枠がいっぱいなので、${ALGO[algo].out} <b>${now.out}</b> を追い出して、${now.pg} を読み込みます。`;
          }
          if (step === refs.length) {
            const fifo = run(refs, 'fifo').pop().faults;
            const lru = run(refs, 'lru').pop().faults;
            text += `<br><b>最後まで進みました。ページフォールトは FIFO で${fifo}回、LRU で${lru}回です。</b>FIFO は使ったかどうかを見ないので、よく使うページでも古ければ追い出します。LRU は使うたびに並びを入れ替えるので、よく使うページが残りやすくなります。`;
          }
          msg.innerHTML = text;
        }

        el.onclick = (ev) => {
          const a = ev.target.closest('[data-a]');
          const q = ev.target.closest('[data-q]');
          const go = ev.target.closest('[data-go]');
          if (a) algo = a.dataset.a; // 方式を変えても、同じところまで進めたまま比べられるようにする
          else if (q) { seq = q.dataset.q; step = 0; } else if (go) {
            const max = SEQ[seq].length;
            step = go.dataset.go === 'reset' ? 0 : go.dataset.go === 'back' ? Math.max(0, step - 1) : Math.min(max, step + 1);
          } else return;
          paint();
        };
        paint();
      },
    },

    // ---- 日程の計算: 作業の日数を変えて、最早開始・最遅開始・余裕とクリティカルパスを確かめる ----
    schedule: {
      render(el, set = {}) {
        const d = { A: 3, B: 4, C: 5, D: 2, E: 3, ...set.d };
        const KS = ['A', 'B', 'C', 'D', 'E'];
        const PRE = { A: [], B: ['A'], C: ['A'], D: ['B'], E: ['C', 'D'] };
        const NEXT = { A: ['B', 'C'], B: ['D'], C: ['E'], D: ['E'], E: [] };
        // アローダイアグラム: 結合点①〜⑤の位置と、作業(矢印)の両端・日数の文字の位置
        const NODE = [null, [22, 104], [100, 104], [178, 42], [252, 104], [318, 104]];
        const EDGE = { A: [1, 2], B: [2, 3], C: [2, 4], D: [3, 4], E: [4, 5] };
        const LBL = { A: [61, 96, 'middle'], B: [132, 66, 'end'], C: [176, 96, 'middle'], D: [222, 66, 'start'], E: [285, 96, 'middle'] };
        const STEPS = ['<b>① 最早開始</b><small>前から足す</small>', '<b>② 最遅開始</b><small>後ろから引く</small>', '<b>③ 余裕</b><small>最遅 − 最早</small>'];
        let step = num(set.step, 0, 2, 0);

        function calc() {
          const es = {};
          const ls = {};
          KS.forEach((k) => { es[k] = PRE[k].length ? Math.max(...PRE[k].map((p) => es[p] + d[p])) : 0; });
          const total = Math.max(...KS.map((k) => es[k] + d[k]));
          [...KS].reverse().forEach((k) => { ls[k] = (NEXT[k].length ? Math.min(...NEXT[k].map((n) => ls[n])) : total) - d[k]; });
          const fl = {};
          KS.forEach((k) => { fl[k] = ls[k] - es[k]; });
          return { es, ls, fl, total };
        }

        el.innerHTML = `
          <p class="widget-title">日程の計算: 手順どおりに最早開始・最遅開始・余裕を求め、クリティカルパスを見つけよう</p>
          <div class="hx-tabs is-grid is-3">${STEPS.map((s, i) => `<button type="button" class="hx-tab" data-s="${i}">${s}</button>`).join('')}</div>
          <svg class="hx-svg sc-svg" viewBox="0 0 340 140" role="img" aria-label="アローダイアグラム: 作業Aの後にBとCを並行して行い、Bの後にD、CとDの両方が終わったらEを行う"></svg>
          <p class="sc-total"></p>
          <table class="sc-table"></table>
          <p class="hx-msg" aria-live="polite"></p>
          <p class="widget-note">− / + で作業の日数を変えられます。クリティカルパス上の作業と、余裕のある作業(最初は C)を短くしたときで、全体の日数がどう変わるか比べてみよう。</p>`;

        function paint() {
          const { es, ls, fl, total } = calc();
          const cp = (k) => fl[k] === 0;
          el.querySelectorAll('[data-s]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.s) === step)));
          // 図: 矢印は結合点の円の縁から縁へ引く
          const R = 12;
          const edges = KS.map((k) => {
            const [a, b] = EDGE[k];
            const [x1, y1] = NODE[a];
            const [x2, y2] = NODE[b];
            const ang = Math.atan2(y2 - y1, x2 - x1);
            const sx = x1 + R * Math.cos(ang);
            const sy = y1 + R * Math.sin(ang);
            const tx = x2 - (R + 1) * Math.cos(ang);
            const ty = y2 - (R + 1) * Math.sin(ang);
            const hd = (t) => `${(tx - 9 * Math.cos(ang + t)).toFixed(1)},${(ty - 9 * Math.sin(ang + t)).toFixed(1)}`;
            const [lx, ly, anc] = LBL[k];
            const on = step === 2 && cp(k) ? 'is-cp' : '';
            return `<g class="sc-edge ${on}"><line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${tx.toFixed(1)}" y2="${ty.toFixed(1)}"/><polygon points="${tx.toFixed(1)},${ty.toFixed(1)} ${hd(-0.45)} ${hd(0.45)}"/></g>
              <text class="sc-lbl ${on}" x="${lx}" y="${ly}" text-anchor="${anc}">${k} ${d[k]}日</text>`;
          }).join('');
          // 手順1では合流点(④)、手順2では分かれ道(②)に印を付ける
          const mark = step === 0 ? [4, '合流 → 遅いほう'] : step === 1 ? [2, '分かれ道 → 早いほう'] : null;
          const nodes = NODE.map((p, i) => (p ? `<g class="sc-node ${mark && mark[0] === i ? 'is-mark' : ''}"><circle cx="${p[0]}" cy="${p[1]}" r="${R}"/><text x="${p[0]}" y="${p[1] + 4.5}" text-anchor="middle">${i}</text></g>` : '')).join('');
          const note = mark ? `<text class="sc-note" x="${NODE[mark[0]][0]}" y="134" text-anchor="middle">${mark[1]}</text>` : '';
          el.querySelector('.sc-svg').innerHTML = edges + nodes + note;
          el.querySelector('.sc-total').innerHTML = `全体の日数: <b>${total}日</b>`;
          // 表: 手順が進むにつれて、最早 → 最遅 → 余裕 の列が埋まる
          const cell = (v, need) => (step >= need ? v : '<span class="sc-q">?</span>');
          el.querySelector('.sc-table').innerHTML = `<thead><tr><th scope="col">作業</th><th scope="col">日数</th>${['最早', '最遅', '余裕'].map((h, i) => `<th scope="col" class="${i === step ? 'is-focus' : ''}">${h}</th>`).join('')}</tr></thead>
            <tbody>${KS.map((k) => `<tr class="${step === 2 && cp(k) ? 'is-cp' : ''}"><th scope="row">${k}</th>
              <td class="sc-d"><span class="sc-step"><button type="button" data-k="${k}" data-v="-1" aria-label="作業${k}を1日短くする" ${d[k] <= 1 ? 'disabled' : ''}>−</button><b>${d[k]}</b><button type="button" data-k="${k}" data-v="1" aria-label="作業${k}を1日長くする" ${d[k] >= 9 ? 'disabled' : ''}>+</button></span></td>
              <td class="${step === 0 ? 'is-focus' : ''}">${es[k]}</td><td class="${step === 1 ? 'is-focus' : ''}">${cell(ls[k], 1)}</td><td class="${step === 2 ? 'is-focus' : ''}">${cell(fl[k], 2)}</td></tr>`).join('')}</tbody>`;
          // 説明(いまの日数で計算した数字を使う)
          const msg = el.querySelector('.hx-msg');
          msg.classList.toggle('is-ok', step === 2);
          if (step === 0) {
            msg.innerHTML = `前から足していきます。B と C は、A が終わる ${es.B}日後から始められます。D は、B が終わる ${es.B}+${d.B}=${es.D}日後から。E は C(${es.C}+${d.C}=${es.C + d.C}日後に終わる)と D(${es.D}+${d.D}=${es.D + d.D}日後に終わる)の<b>両方を待つので、遅いほうの ${es.E}</b>。全体は ${es.E}+${d.E}=<b>${total}日</b>です。`;
          } else if (step === 1) {
            msg.innerHTML = `後ろから引いていきます。E は ${total}−${d.E}=${ls.E}日後までに始めればよい。D は ${ls.E}−${d.D}=${ls.D}、C は ${ls.E}−${d.C}=${ls.C}、B は ${ls.D}−${d.B}=${ls.B}。A は B(${ls.B})と C(${ls.C})の<b>両方に間に合う必要があるので、早いほうの ${Math.min(ls.B, ls.C)}</b>。そこから A の${d.A}日を引いて ${ls.A} です。`;
          } else {
            const paths = [['A', 'B', 'D', 'E'], ['A', 'C', 'E']].filter((p) => p.every(cp)).map((p) => p.join('→'));
            const slack = KS.filter((k) => !cp(k));
            msg.innerHTML = `余裕 = 最遅 − 最早。余裕が0の作業をつないだ <b>${paths.join(' と ')}</b> がクリティカルパスです(全体 ${total}日)。`
              + (slack.length
                ? `${slack.join('・')} には${fl[slack[0]]}日の余裕があり、${fl[slack[0]]}日までなら遅れても全体は遅れません。`
                : '経路が2本ともクリティカルパスなので、どの作業が遅れても全体が遅れます。');
          }
        }

        el.onclick = (ev) => {
          const s = ev.target.closest('[data-s]');
          const v = ev.target.closest('[data-v]');
          if (s) step = Number(s.dataset.s);
          else if (v) d[v.dataset.k] = Math.min(9, Math.max(1, d[v.dataset.k] + Number(v.dataset.v)));
          else return;
          paint();
          // 日数のボタンを押したあとも、キーボードの位置が失われないようにする
          if (v) { const again = el.querySelector(`[data-k="${v.dataset.k}"][data-v="${v.dataset.v}"]`); if (again && !again.disabled) again.focus(); }
        };
        paint();
      },
    },

    // ---- 契約の形: 請負・準委任・派遣で、だれが働く人に指示を出すか・完成の責任があるかを比べる ----
    contract: {
      render(el, set = {}) {
        const T = {
          ukeoi: {
            name: '請負', deal: '請負契約', left: ['注文者', '仕事を頼む会社'], right: ['請負人', '引き受ける会社'], worker: '請負人の社員', cmd: 'right',
            facts: [['指示を出す人', '請負人(引き受けた会社)'], ['完成の責任', 'ある。完成しないと報酬を請求できない'], ['報酬の対象', '仕事の完成(成果物)']],
          },
          jun: {
            name: '準委任', deal: '準委任契約', left: ['委託者', '仕事を頼む会社'], right: ['受託者', '引き受ける会社'], worker: '受託者の社員', cmd: 'right',
            facts: [['指示を出す人', '受託者(引き受けた会社)'], ['完成の責任', 'ない。ただし、専門家として注意深く作業する義務(善管注意義務)はある'], ['報酬の対象', '作業をきちんと行うこと']],
          },
          haken: {
            name: '派遣', deal: '労働者派遣契約', left: ['派遣先', '受け入れる会社'], right: ['派遣元', '送り出す会社'], worker: '派遣労働者', cmd: 'left',
            facts: [['指示を出す人', '派遣先(受け入れた会社)'], ['完成の責任', 'ない'], ['報酬の対象', '働いた時間に応じた料金']],
          },
        };
        const QS = [
          { s: '成果物が完成しなければ、報酬を請求できない', a: 'ukeoi', why: '請負は「仕事の完成」に報酬を払う契約です。完成させる責任があるのは、3つの中で請負だけです。' },
          { s: '約束した作業をきちんと行えば、システムが完成しなくても報酬を請求できる', a: 'jun', why: '準委任は「作業をきちんと行うこと」に報酬を払う契約で、完成の責任はありません。' },
          { s: '働く人を雇っている会社と、その人に作業の指示を出す会社が別々', a: 'haken', why: '派遣では、雇うのは派遣元、指示を出すのは派遣先です。請負と準委任では、雇っている会社が指示も出します。' },
          { s: '契約は請負なのに、注文者が働く人に毎日直接指示している。この働き方の実態は、どの契約と同じ?', a: 'haken', why: 'これが偽装請負です。受け入れた側が直接指示を出すのは派遣と同じ形で、派遣のルールを守らずに行うので違法になります。' },
        ];
        const HINT = {
          ukeoi: '請負は「仕事の完成」に報酬を払う契約です。働く人に指示を出すのは、引き受けた会社(請負人)です。',
          jun: '準委任は「作業をきちんと行うこと」に報酬を払う契約です。完成の責任はなく、指示を出すのは引き受けた会社です。',
          haken: '派遣は、働く人を受け入れる契約です。指示を出すのは受け入れた会社(派遣先)で、完成の責任はありません。',
        };
        let cur = set.cur || 'ukeoi';
        const got = {}; // 問題ごとに選んだ答え

        function diagram(t) {
          const box = (x, [role, sub]) => `<rect class="ct-box" x="${x}" y="8" width="110" height="50" rx="10"/><text class="ct-role" x="${x + 55}" y="31" text-anchor="middle">${role}</text><text class="ct-sub" x="${x + 55}" y="49" text-anchor="middle">${sub}</text>`;
          const arrow = (x1, y1, x2, y2, cls, head) => {
            const ang = Math.atan2(y2 - y1, x2 - x1);
            const hd = (a) => `${(x2 - 9 * Math.cos(ang + a)).toFixed(1)},${(y2 - 9 * Math.sin(ang + a)).toFixed(1)}`;
            return `<g class="${cls}"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>${head ? `<polygon points="${x2},${y2} ${hd(-0.45)} ${hd(0.45)}"/>` : ''}</g>`;
          };
          const right = t.cmd === 'right';
          return `${box(4, t.left)}${box(226, t.right)}
            <rect class="ct-box is-worker" x="112" y="120" width="116" height="48" rx="10"/>
            <text class="ct-role" x="170" y="142" text-anchor="middle">働く人</text><text class="ct-sub" x="170" y="160" text-anchor="middle">${t.worker}</text>
            <line class="ct-deal" x1="114" y1="33" x2="226" y2="33"/><text class="ct-deallbl" x="170" y="26" text-anchor="middle">${t.deal}</text>
            ${arrow(262, 58, 207, 118, right ? 'ct-cmd' : 'ct-emp', right)}
            <text class="ct-lbl" x="254" y="86">雇用</text>${right ? '<text class="ct-lbl is-cmd" x="254" y="104">指揮命令</text>' : ''}
            ${arrow(78, 58, 133, 118, right ? 'ct-ng' : 'ct-cmd', !right)}
            ${right
              ? '<text class="ct-x" x="105.5" y="94" text-anchor="middle">✕</text><text class="ct-lbl is-ng" x="78" y="78" text-anchor="end">直接の指示は</text><text class="ct-lbl is-ng" x="80" y="96" text-anchor="end">できない</text>'
              : '<text class="ct-lbl is-cmd" x="90" y="92" text-anchor="end">指揮命令</text>'}`;
        }

        el.innerHTML = `
          <p class="widget-title">契約の形: 請負・準委任・派遣で、だれが働く人に指示を出すかを見比べよう</p>
          <div class="hx-tabs is-grid is-3">${Object.keys(T).map((k) => `<button type="button" class="hx-tab" data-t="${k}">${T[k].name}</button>`).join('')}</div>
          <svg class="hx-svg ct-svg" viewBox="0 0 340 176" role="img" aria-label="契約する2つの会社と、働く人の関係の図"></svg>
          <dl class="ct-facts"></dl>
          <p class="w-row-label">この説明は、どの契約のもの?</p>
          <div class="hx-rows">${QS.map((q, i) => `
            <div class="hx-row" data-q="${i}">
              <div class="hx-row-head"><b>${i + 1}</b><span>${q.s}</span></div>
              <div class="hx-tabs is-grid is-3">${Object.keys(T).map((k) => `<button type="button" class="hx-tab" data-c="${k}">${T[k].name}</button>`).join('')}</div>
              <p class="hx-why" hidden></p>
            </div>`).join('')}
          </div>
          <p class="hx-msg" aria-live="polite"></p>`;

        function paint() {
          const t = T[cur];
          el.querySelectorAll('[data-t]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.t === cur)));
          el.querySelector('.ct-svg').innerHTML = diagram(t);
          el.querySelector('.ct-svg').setAttribute('aria-label', `${t.deal}の図: ${t.left[0]}と${t.right[0]}が契約し、働く人を雇うのは${t.right[0]}。働く人に指示を出すのは${t.cmd === 'right' ? t.right[0] : t.left[0]}`);
          el.querySelector('.ct-facts').innerHTML = t.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
          QS.forEach((q, i) => {
            const row = el.querySelector(`[data-q="${i}"]`);
            const pick = got[i];
            const right = pick === q.a;
            row.classList.toggle('is-ok', Boolean(pick) && right);
            row.classList.toggle('is-ng', Boolean(pick) && !right);
            row.querySelectorAll('[data-c]').forEach((b) => {
              b.classList.toggle('is-right', right && b.dataset.c === pick);
              b.classList.toggle('is-wrong', !right && b.dataset.c === pick);
            });
            const why = row.querySelector('.hx-why');
            why.hidden = !pick;
            if (pick) why.innerHTML = right ? `<b class="hx-good">✓ 正解。</b>${q.why}` : `<b class="hx-bad">✗ ちがいます。</b>${HINT[pick]}`;
          });
          const n = QS.filter((q, i) => got[i] === q.a).length;
          const msg = el.querySelector('.hx-msg');
          msg.classList.toggle('is-ok', n === QS.length);
          msg.innerHTML = n === QS.length
            ? '<b>全部そろいました。</b>見分けるポイントは2つです。完成の責任があるのは請負だけ。働く人に直接指示を出せるのは派遣先だけ(請負・準委任で注文者が直接指示すると、偽装請負になる)。'
            : Object.keys(got).length ? `${QS.length}つ中 ${n}つ 正解` : '上の図で3つの契約を見比べてから、1〜4の説明がどの契約のものかを選んでください。';
        }

        el.onclick = (ev) => {
          const t = ev.target.closest('[data-t]');
          const c = ev.target.closest('[data-c]');
          if (t) cur = t.dataset.t;
          else if (c) got[c.closest('[data-q]').dataset.q] = c.dataset.c;
          else return;
          paint();
        };
        paint();
      },
    },

    // ---- 意思決定の基準: 利得表を見て、考え方ごとに選ぶ案を当てる ----
    decision: {
      render(el, set = {}) {
        const EX = set.table || [[50, 30, -10], [40, 25, 10], [80, 20, -30]]; // 例題の利得表(案A〜C × 需要が多い・ふつう・少ない)
        const NAMES = set.names || ['A', 'B', 'C'];
        const COLS = set.cols || ['多い', 'ふつう', '少ない'];
        const RULE = {
          maximin: { tab: '<b>マクシミン</b><small>最悪の場合どうしを比べる</small>', col: '最悪', hint: 'マクシミンは、各案の「いちばん悪い場合」だけを見て、その中で最も大きい案を選びます。' },
          maximax: { tab: '<b>マクシマックス</b><small>最良の場合どうしを比べる</small>', col: '最良', hint: 'マクシマックスは、各案の「いちばん良い場合」だけを見て、その中で最も大きい案を選びます。' },
          regret: { tab: '<b>ミニマックスリグレット</b><small>後悔の大きさを比べる</small>', col: '後悔の<br>最大', hint: 'ミニマックスリグレットは、列ごとに「その列の最大 − その案の利得」(後悔)を出し、各案の後悔の最大値が最も小さい案を選びます。' },
        };
        let table = EX;
        let rule = set.rule || 'maximin';
        let st = set.show ? { [rule]: { shown: true, peek: true } } : {}; // 考え方ごとに { pick: 選んだ案, shown: 答えを見せたか }
        const fmt = (v) => (v < 0 ? `−${-v}` : String(v));

        // 考え方ごとに、各案の「比べる値」と、選ぶ案を求める
        function solve(tb, r) {
          const colMax = [0, 1, 2].map((j) => Math.max(...tb.map((row) => row[j])));
          const regret = tb.map((row) => row.map((v, j) => colMax[j] - v));
          const key = r === 'maximin' ? tb.map((row) => Math.min(...row))
            : r === 'maximax' ? tb.map((row) => Math.max(...row))
              : regret.map((row) => Math.max(...row));
          const best = r === 'regret' ? Math.min(...key) : Math.max(...key);
          return { colMax, regret, key, pick: key.indexOf(best), unique: key.filter((k) => k === best).length === 1 };
        }
        // 練習用の利得表を作る(考え方ごとに選ぶ案が1つに決まり、できれば3つとも違う案になるもの)
        function randomTable() {
          let fallback = null;
          for (let n = 0; n < 400; n++) {
            const tb = NAMES.map(() => [0, 1, 2].map(() => 10 * (Math.floor(Math.random() * 13) - 4)));
            const s = Object.keys(RULE).map((r) => solve(tb, r));
            if (!s.every((x) => x.unique)) continue;
            if (new Set(s.map((x) => x.pick)).size === 3) return tb;
            fallback = fallback || tb;
          }
          return fallback || EX;
        }

        el.innerHTML = `
          <p class="widget-title">意思決定の基準: 考え方ごとに、選ぶ案を当ててみよう</p>
          <div class="hx-tabs is-grid dc-rules">${Object.keys(RULE).map((r) => `<button type="button" class="hx-tab" data-r="${r}">${RULE[r].tab}</button>`).join('')}</div>
          <p class="dc-cap">利得表(単位: ${set.unit || '万円'})。将来、${set.colHead || '需要'}がどうなるかの確率は分からない</p>
          <table class="dc-table"></table>
          <p class="w-row-label">この考え方で選ぶ案は?</p>
          <div class="hx-tabs is-grid is-3">${NAMES.map((n, i) => `<button type="button" class="hx-tab" data-p="${i}">案${n}</button>`).join('')}</div>
          <p class="hx-msg" aria-live="polite"></p>
          <div class="hx-tabs hx-after">
            <button type="button" class="hx-tab" data-reveal>答えと計算を見る</button>
            <button type="button" class="hx-tab" data-new>新しい表で練習</button>
            <button type="button" class="hx-tab" data-ex>${set.table ? '問題' : '例題'}の表に戻す</button>
          </div>`;

        function paint() {
          const s = solve(table, rule);
          const my = st[rule] || {};
          const shown = Boolean(my.shown);
          el.querySelectorAll('[data-r]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.r === rule)));
          el.querySelector('[data-ex]').hidden = table === EX;
          el.querySelectorAll('[data-p]').forEach((b) => {
            const i = Number(b.dataset.p);
            b.classList.toggle('is-right', shown && i === s.pick); // 答えを見せたら、正しい案に印を付ける
            b.classList.toggle('is-wrong', my.pick === i && i !== s.pick);
          });
          // 表: 答えを見せたら、比べた値(各案の最悪・最良・後悔の最大)に印を付ける
          const isKey = (i, j) => shown && (rule === 'regret' ? s.regret[i][j] === s.key[i] : table[i][j] === s.key[i]);
          const maxRow = rule === 'regret' ? `<tr class="dc-max"><th scope="row">列の最大</th>${s.colMax.map((v) => `<td>${fmt(v)}</td>`).join('')}<td></td></tr>` : '';
          el.querySelector('.dc-table').innerHTML = `<thead>
              <tr><th scope="col" rowspan="2">案</th><th scope="colgroup" colspan="3">${set.colHead || '需要'}が</th><th scope="col" rowspan="2" class="dc-keyh">${RULE[rule].col}</th></tr>
              <tr>${COLS.map((c) => `<th scope="col">${c}</th>`).join('')}</tr>
            </thead>
            <tbody>${maxRow}${table.map((row, i) => `<tr class="${shown && i === s.pick ? 'is-pick' : ''}"><th scope="row">${NAMES[i]}</th>${row.map((v, j) => `<td class="${isKey(i, j) ? 'is-key' : ''}">${fmt(v)}${shown && rule === 'regret' ? `<small>後悔 ${s.regret[i][j]}</small>` : ''}</td>`).join('')}<td class="dc-keyv">${shown ? fmt(s.key[i]) : '<span class="sc-q">?</span>'}</td></tr>`).join('')}</tbody>`;
          // 説明
          const msg = el.querySelector('.hx-msg');
          const list = s.key.map((k, i) => `${NAMES[i]} ${fmt(k)}`).join('、');
          const how = rule === 'maximin'
            ? `各案の最悪の利得は ${list}。その中で最も大きい<b>案${NAMES[s.pick]}</b>を選びます(悪くてもこれだけは得られる、という慎重な選び方)。`
            : rule === 'maximax'
              ? `各案の最良の利得は ${list}。その中で最も大きい<b>案${NAMES[s.pick]}</b>を選びます(うまくいけばいちばん得をする、という楽観的な選び方)。`
              : `列ごとの最大(${s.colMax.map(fmt).join('・')})から各案の利得を引いて、後悔(機会損失)を出します。各案の後悔の最大は ${list}。その中で最も小さい<b>案${NAMES[s.pick]}</b>を選びます。`;
          msg.classList.toggle('is-ok', shown);
          if (shown) msg.innerHTML = (my.pick === s.pick && !my.peek ? '<b class="hx-good">✓ 正解。</b>' : '') + how;
          else if (my.pick != null) msg.innerHTML = `<b class="hx-bad">✗ ちがいます。</b>${RULE[rule].hint}もう一度選ぶか、「答えと計算を見る」を押してください。`;
          else msg.innerHTML = `${RULE[rule].hint}どの案になるか予想して、案を選んでください。`;
        }

        el.onclick = (ev) => {
          const r = ev.target.closest('[data-r]');
          const p = ev.target.closest('[data-p]');
          if (r) rule = r.dataset.r;
          else if (p) {
            const my = st[rule] || (st[rule] = {});
            if (my.shown) return; // 答えを見たあとは、選び直さない
            my.pick = Number(p.dataset.p);
            if (my.pick === solve(table, rule).pick) my.shown = true;
          } else if (ev.target.closest('[data-reveal]')) {
            const my = st[rule] || (st[rule] = {});
            if (!my.shown) { my.shown = true; my.peek = true; }
          } else if (ev.target.closest('[data-new]')) { table = randomTable(); st = {}; } else if (ev.target.closest('[data-ex]')) { table = EX; st = {}; } else return;
          paint();
        };
        paint();
      },
    },

    // ---- RAID: レベルと台数を変え、ディスクを故障させて、使える容量とデータが残るかを確かめる ----
    raid: {
      render(el, set = {}) {
        const tb = set.tb || 1; // 1台の容量(TB)
        const most = Math.max(6, set.n || 0); // 問題の台数が多いときは、そこまで増やせるようにする
        const LV = {
          0: { tab: '<b>RAID0</b><small>ストライピング</small>', min: 2, max: most, cap: (n) => n, rule: `台数 × ${tb}TB`, f: (n) => `${n} × ${tb}TB`, tol: 0,
            start: 'RAID0 は、データを分けて全部のディスクに書くので速いのですが、予備の情報(冗長性)がありません。ディスクを1台押して、故障させてみよう。' },
          1: { tab: '<b>RAID1</b><small>ミラーリング</small>', min: 2, max: 2, cap: () => 1, rule: '1台分(2台に同じデータを書く)', f: () => '', tol: 1,
            start: 'RAID1 は、2台に同じデータを書きます(ミラーリング)。片方を押して、故障させてみよう。' },
          5: { tab: '<b>RAID5</b><small>分散パリティ</small>', min: 3, max: most, cap: (n) => n - 1, rule: `(台数 − 1) × ${tb}TB`, f: (n) => `(${n} − 1) × ${tb}TB`, tol: 1,
            start: 'RAID5 は、データ(D)と復元用のパリティ(P)を全部のディスクに分散して書きます。1台を故障させてみよう。次に2台目も。' },
          6: { tab: '<b>RAID6</b><small>二重パリティ</small>', min: 4, max: most, cap: (n) => n - 2, rule: `(台数 − 2) × ${tb}TB`, f: (n) => `(${n} − 2) × ${tb}TB`, tol: 2,
            start: 'RAID6 は、2種類のパリティ(P・Q)を分散して書きます。何台まで故障に耐えられるか、試してみよう。' },
        };
        let lv = LV[set.lv] ? set.lv : 5;
        let n = num(set.n, LV[lv].min, LV[lv].max, 4);
        const broken = new Set();

        // ディスクごとに、3段分のブロック(D = データ、P・Q = パリティ)を並べる
        function layout() {
          const disks = Array.from({ length: n }, () => []);
          let no = 1;
          for (let s = 0; s < 3; s++) {
            const p = lv === 5 || lv === 6 ? (((n - 1 - s) % n) + n) % n : -1;
            const q = lv === 6 ? (((n - 2 - s) % n) + n) % n : -1;
            if (lv === 1) { disks.forEach((dk) => dk.push({ t: 'd', s: `D${s + 1}` })); continue; }
            for (let i = 0; i < n; i++) {
              if (i === p) disks[i].push({ t: 'p', s: 'P' });
              else if (i === q) disks[i].push({ t: 'p', s: 'Q' });
              else disks[i].push({ t: 'd', s: `D${no++}` });
            }
          }
          return disks;
        }

        el.innerHTML = `
          <p class="widget-title">RAID: ディスクを故障させて、データが残るか、使える容量はどれだけかを確かめよう</p>
          <p class="widget-note rd-premise">ディスク1台の容量は${tb}TBとします。ディスクを押すと故障させられます(もう一度押すと直る)。</p>
          <div class="hx-tabs is-grid">${[0, 1, 5, 6].map((k) => `<button type="button" class="hx-tab" data-l="${k}">${LV[k].tab}</button>`).join('')}</div>
          <div class="rd-count"><span>ディスク</span><button type="button" data-n="-1" aria-label="ディスクを1台減らす">−</button><b></b><button type="button" data-n="1" aria-label="ディスクを1台増やす">+</button><small></small></div>
          <div class="rd-disks"></div>
          <div class="rd-cap"></div>
          <p class="hx-msg" aria-live="polite"></p>`;

        function paint() {
          const L = LV[lv];
          el.querySelectorAll('[data-l]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.l) === lv)));
          el.querySelector('.rd-count b').textContent = `${n}台`;
          el.querySelector('[data-n="-1"]').disabled = n <= L.min;
          el.querySelector('[data-n="1"]').disabled = n >= L.max;
          el.querySelector('.rd-count small').textContent = lv === 1 ? '(RAID1 は2台で組む)' : `(${L.min}〜${L.max}台)`;
          const k = broken.size;
          const lost = k > L.tol;
          const disks = layout();
          const box = el.querySelector('.rd-disks');
          box.style.setProperty('--n', n);
          box.classList.toggle('is-lost', lost);
          box.innerHTML = disks.map((blks, i) => {
            const bad = broken.has(i);
            return `<button type="button" class="rd-disk ${bad ? 'is-broken' : ''}" data-i="${i}" aria-pressed="${bad}" aria-label="ディスク${i + 1}${bad ? '(故障中。押すと直る)' : '(押すと故障させる)'}">
              <span class="rd-no">${bad ? '故障' : `#${i + 1}`}</span>
              ${blks.map((b) => `<span class="rd-b is-${b.t}">${b.s}</span>`).join('')}
            </button>`;
          }).join('');
          const cap = L.cap(n);
          const eff = Math.round((cap / n) * 100);
          el.querySelector('.rd-cap').innerHTML = `<div>使える容量 = <span class="hx-nw">${L.rule}</span></div><div class="rd-calc">= ${L.f(n) ? `<span class="hx-nw">${L.f(n)}</span> = ` : ''}<b>${cap * tb}TB</b></div><div class="rd-eff">容量効率 ${eff === (cap / n) * 100 ? '' : '約'}${eff}%(${n}台分のうち${cap}台分)</div>`;
          const msg = el.querySelector('.hx-msg');
          msg.classList.toggle('is-ok', k > 0 && !lost);
          msg.classList.toggle('is-ng', lost);
          const which = [...broken].sort((a, b) => a - b).map((i) => `#${i + 1}`).join('・');
          if (k === 0) msg.innerHTML = L.start;
          else if (lost) {
            msg.innerHTML = '<b>データを失いました。</b>' + (lv === 0
              ? 'RAID0 には予備の情報がないので、1台壊れただけで、そのディスクにあった部分が欠けてしまいます。'
              : lv === 1 ? '2台とも壊れると、同じデータを持つディスクが残っていません。'
                : lv === 5 ? 'RAID5 で復元できるのは1台の故障まで。2台同時に壊れると、パリティだけでは計算できません。'
                  : 'RAID6 で耐えられるのは2台の故障まで。3台壊れると元に戻せません。');
          } else if (lv === 1) msg.innerHTML = `ディスク${which}が故障しても、<b>まだ無事です</b>。もう1台に同じデータがあります。`;
          else {
            const left = L.tol - k;
            msg.innerHTML = `ディスク${which}が故障しても、<b>まだ無事です</b>。失われた部分は、残りのディスクのデータとパリティから計算して復元できます。`
              + (left ? `あと${left}台までなら耐えられます。` : 'ただし、あと1台壊れるとデータを失います。');
          }
        }

        el.onclick = (ev) => {
          const l = ev.target.closest('[data-l]');
          const c = ev.target.closest('[data-n]');
          const dk = ev.target.closest('[data-i]');
          if (l) {
            lv = Number(l.dataset.l);
            n = Math.min(LV[lv].max, Math.max(LV[lv].min, n));
            broken.clear();
          } else if (c) {
            n = Math.min(LV[lv].max, Math.max(LV[lv].min, n + Number(c.dataset.n)));
            broken.clear();
          } else if (dk) {
            const i = Number(dk.dataset.i);
            if (broken.has(i)) broken.delete(i); else broken.add(i);
          } else return;
          paint();
          if (dk) { const again = el.querySelector(`[data-i="${dk.dataset.i}"]`); if (again) again.focus(); }
        };
        paint();
      },
    },

    // ---- 探索: 同じ数を線形探索と2分探索で探し、比べた回数を競争させる ----
    search: {
      render(el, set = {}) {
        const A = set.list || [3, 8, 12, 17, 21, 26, 30, 34, 39, 45, 51, 58, 63, 70, 78]; // 小さい順に整列ずみ。要素番号は1から
        const N = A.length;
        const MAXB = Math.floor(Math.log2(N)) + 1; // 2分探索の最大比較回数
        const PICKS = set.list ? [[A[0], '先頭'], [set.t, 'この問題'], [A[N - 1], '最後']] : [[3, '先頭'], [34, '真ん中'], [63, '後ろ'], [40, '表にない']];
        let t = set.t || 63; // 探す数
        let step = 0; // 何回比べたか(1回押すごとに、どちらの方法も1回ずつ比べる)

        // 線形探索: 先頭から1つずつ比べ、同じものがあればそこで終わる
        function linear() {
          const out = [];
          for (let i = 1; i <= N; i++) {
            out.push({ v: A[i - 1], eq: A[i - 1] === t });
            if (A[i - 1] === t) break;
          }
          return out;
        }
        // 2分探索: 範囲(low〜high)の真ん中と比べて、範囲を半分に絞る。low が high を超えたら「ない」
        function binary() {
          const out = [];
          let lo = 1, hi = N;
          while (lo <= hi) {
            const mid = Math.floor((lo + hi) / 2);
            const s = { lo, hi, mid, v: A[mid - 1], eq: A[mid - 1] === t };
            out.push(s);
            if (s.eq) break;
            if (s.v < t) lo = mid + 1; else hi = mid - 1;
            s.nlo = lo; s.nhi = hi;
          }
          return out;
        }
        const total = () => Math.max(linear().length, binary().length);

        el.innerHTML = `
          <p class="widget-title">探索: 同じ${N}個の数から同じ数を探して、線形探索と2分探索の「比べた回数」を競争させよう</p>
          <p class="widget-note sr-premise">${N}個の数は、小さい順に並んでいます(数の下の小さな数字は要素番号)。</p>
          <p class="w-row-label">探す数</p>
          <div class="hx-tabs is-grid sr-picks" style="--n:${PICKS.length}">${PICKS.map(([v, s]) => `<button type="button" class="hx-tab" data-t="${v}"><b>${v}</b><small>${s}</small></button>`).join('')}</div>
          <div class="sr-lane" data-lane="lin"></div>
          <div class="sr-lane" data-lane="bin"></div>
          <div class="hx-tabs is-grid is-3 sr-go">
            <button type="button" class="hx-tab" data-go="reset">最初から</button>
            <button type="button" class="hx-tab" data-go="next">1回比べる ▶</button>
            <button type="button" class="hx-tab" data-go="end">最後まで</button>
          </div>
          <p class="hx-msg" aria-live="polite"></p>`;

        // 1つの方法の欄(名前・比べた回数・15個の数・説明)
        function lane(name, desc, k, log, cls, note, extra) {
          const done = k === log.length;
          const st = !done ? '' : log[log.length - 1].eq ? '<span class="sr-st is-ok">見つけた</span>' : '<span class="sr-st is-ng">表にない</span>';
          return `<p class="sr-head"><b>${name}</b><span>${desc}</span><span class="sr-right"><em>比較 ${k}回</em>${st}</span></p>
            <div class="sr-row" style="--len:${N}">${A.map((v, i) => `<span class="sr-c ${cls(i + 1)}"><b>${v}</b><small>${i + 1}</small></span>`).join('')}${extra || ''}</div>
            <p class="sr-note">${note}</p>`;
        }

        function paint() {
          const L = linear();
          const B = binary();
          const end = Math.max(L.length, B.length);
          el.querySelectorAll('[data-t]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.t) === t)));
          el.querySelector('[data-go="reset"]').disabled = step === 0;
          el.querySelector('[data-go="next"]').disabled = step >= end;
          el.querySelector('[data-go="end"]').disabled = step >= end;

          // 線形探索
          const lk = Math.min(step, L.length);
          const ln = lk ? L[lk - 1] : null;
          let lNote;
          if (!ln) lNote = '先頭(1番目)から順に、1つずつ比べます。';
          else if (ln.eq) lNote = `${lk}番目の ${ln.v} が ${t} と同じ → <b>見つかった</b>`;
          else if (lk === L.length) lNote = `${lk}番目の ${ln.v} も ${t} ではない → 最後まで比べたので、<b>表にない</b>と分かった`;
          else lNote = `${lk}番目の ${ln.v} は ${t} ではない → 次の${lk + 1}番目へ`;
          el.querySelector('[data-lane="lin"]').innerHTML = lane('線形探索', '先頭から順に', lk, L,
            (p) => (p < lk ? 'is-done' : p === lk ? (ln.eq ? 'is-hit' : 'is-cur') : ''), lNote);

          // 2分探索(青い帯 = まだ探している範囲)
          const bk = Math.min(step, B.length);
          const bn = bk ? B[bk - 1] : null;
          let bNote;
          if (!bn) bNote = `最初の範囲は全体です(low = 1、high = ${N})。`;
          else {
            // 式の途中で改行しないように、式ごとにまとめる
            const nw = (s) => `<span class="hx-nw">${s}</span>`;
            const odd = (bn.lo + bn.hi) % 2 === 1;
            bNote = `${nw(`low ${bn.lo}・high ${bn.hi}`)} → ${nw(`mid = (${bn.lo}+${bn.hi})÷2 = <b>${bn.mid}</b>`)}${odd ? `(${(bn.lo + bn.hi) / 2} を切り捨て)` : ''}。${nw(`A[${bn.mid}] = ${bn.v}`)} は`;
            if (bn.eq) bNote += ` ${t} と同じ → <b>見つかった</b>`;
            else if (bn.v < t) bNote += ` ${t} より小さい → 右半分へ(${nw(`low = ${bn.mid}+1 = ${bn.nlo}`)})`;
            else bNote += ` ${t} より大きい → 左半分へ(${nw(`high = ${bn.mid}−1 = ${bn.nhi}`)})`;
            if (!bn.eq && bk === B.length) bNote += `。${nw(`low(${bn.nlo})`)}が${nw(`high(${bn.nhi})`)}を超えた → 探す範囲がなくなったので、<b>表にない</b>と分かった`;
          }
          const lo = bn ? bn.lo : 1;
          const hi = bn ? bn.hi : N;
          el.querySelector('[data-lane="bin"]').innerHTML = lane('2分探索', '真ん中と比べて半分に', bk, B,
            (p) => (p < lo || p > hi ? 'is-out' : bn && p === bn.mid ? (bn.eq ? 'is-hit' : 'is-cur') : ''), bNote,
            `<span class="sr-range" style="grid-column:${lo} / ${hi + 1}" aria-hidden="true"></span>`);

          const msg = el.querySelector('.hx-msg');
          msg.classList.toggle('is-ok', step >= end);
          if (step === 0) msg.innerHTML = '探す数を選んで「1回比べる ▶」を押そう。1回押すごとに、どちらの方法も1回ずつ比べます。2分探索の青い帯は、まだ探している範囲です。';
          else if (step < end) {
            if (bk === B.length) msg.innerHTML = `2分探索は${B.length}回で終わりました。線形探索はまだ続きます(「最後まで」で一気に進められます)。`;
            else if (lk === L.length) msg.innerHTML = `線形探索は${L.length}回で終わりました。2分探索はまだ続きます。`;
            else msg.innerHTML = '2分探索は、1回比べるたびに、探す範囲(青い帯)が半分になっていきます。';
          } else if (L[L.length - 1].eq) {
            msg.innerHTML = `<b>線形探索は${L.length}回、2分探索は${B.length}回で見つかりました。</b>`
              + (B.length === 1 ? `${t} はちょうど真ん中にあったので、2分探索は1回目で見つかりました。` : '')
              + (L.length < B.length ? '先頭の近くにあると、線形探索のほうが早いこともあります。' : '')
              + `比べる回数が最も多いとき(最大比較回数)は、線形探索が${N}回、2分探索は${MAXB}回です。2分探索は範囲が毎回半分になるので、データが100万個でも20回で済みます。ただし、使えるのは整列ずみのデータだけです。`;
          } else {
            msg.innerHTML = `<b>どちらも「表にない」と分かりました。</b>線形探索は、${N}個すべてと比べる必要がありました。2分探索は${B.length}回比べたところで low が high を超え、探す範囲がなくなった時点で終わります。`;
          }
        }

        el.onclick = (ev) => {
          const p = ev.target.closest('[data-t]');
          const go = ev.target.closest('[data-go]');
          if (p) { t = Number(p.dataset.t); step = 0; } else if (go) {
            const end = total();
            step = go.dataset.go === 'reset' ? 0 : go.dataset.go === 'end' ? end : Math.min(end, step + 1);
          } else return;
          paint();
        };
        paint();
      },
    },

    // ---- ハッシュ表: キーを7で割った余りの位置に入れる。衝突したときの2つのやり方を比べる ----
    hash: {
      render(el, set = {}) {
        const M = set.m || 7; // 表の大きさ(位置は0〜6)
        const KEYS = set.keys || [15, 8, 12, 22, 6, 20]; // 登録する順
        const FIND = set.find || [22, 13]; // 登録し終わってから探すキー
        const WAY = {
          open: '<b>オープンアドレス法</b><small>次の空きに入れる</small>',
          chain: '<b>チェイン法</b><small>リストでつなぐ</small>',
        };
        const NO = '①②③④⑤⑥⑦⑧⑨⑩⑪';
        let way = set.way || 'open';
        let step = 0; // 0 = まだ、1〜6 = 登録、7・8 = 探索

        // 登録と探索を最初から順に行い、各回で調べた位置(path)と、そのあとの表の中身を記録する
        function run(w) {
          const tb = Array.from({ length: M }, () => []);
          const snap = () => tb.map((c) => c.slice());
          const log = [];
          KEYS.forEach((k) => {
            const h = k % M;
            const path = []; // 使われていた位置と、そこにあったキー
            let at = h;
            if (w === 'open') {
              while (tb[at].length) { path.push({ at, key: tb[at][0] }); at = (at + 1) % M; }
            }
            tb[at].push(k);
            log.push({ add: true, k, h, at, path, before: tb[h].slice(0, -1), tb: snap() });
          });
          FIND.forEach((k) => {
            const h = k % M;
            const path = [];
            let found = false;
            if (w === 'open') {
              let at = h;
              for (let n = 0; n < M && tb[at].length; n++) {
                path.push({ at, key: tb[at][0] });
                if (tb[at][0] === k) { found = true; break; }
                at = (at + 1) % M;
              }
              if (!found && !tb[at].length) path.push({ at, key: null }); // 空きに当たった
            } else {
              for (const x of tb[h]) {
                path.push({ at: h, key: x });
                if (x === k) { found = true; break; }
              }
            }
            log.push({ add: false, k, h, path, found, tb: snap() });
          });
          return log;
        }

        el.innerHTML = `
          <p class="widget-title">ハッシュ表: キーを${M}で割った余りの位置に入れていこう。位置がぶつかる(衝突する)と、どうなる?</p>
          <div class="hx-tabs is-grid">${Object.keys(WAY).map((k) => `<button type="button" class="hx-tab" data-w="${k}">${WAY[k]}</button>`).join('')}</div>
          <div class="hs-keys"></div>
          <div class="hs-table" style="--len:${M}"></div>
          <div class="hx-tabs is-grid is-3">
            <button type="button" class="hx-tab" data-go="reset">最初から</button>
            <button type="button" class="hx-tab" data-go="back">◀ 戻る</button>
            <button type="button" class="hx-tab" data-go="next">進む ▶</button>
          </div>
          <p class="hx-msg" aria-live="polite"></p>`;

        function paint() {
          const log = run(way);
          const now = step ? log[step - 1] : null;
          const tb = now ? now.tb : Array.from({ length: M }, () => []);
          el.querySelectorAll('[data-w]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.w === way)));
          el.querySelector('[data-go="reset"]').disabled = step === 0;
          el.querySelector('[data-go="back"]').disabled = step === 0;
          el.querySelector('[data-go="next"]').disabled = step === log.length;

          // キーの並び(いま扱っているキーを強調)
          const chip = (k, i) => `<span class="hs-k ${step === i + 1 ? 'is-cur' : step > i + 1 ? '' : 'is-future'}">${k}</span>`;
          el.querySelector('.hs-keys').innerHTML = `<p><span class="hs-kl">登録する順</span>${KEYS.map((k, i) => chip(k, i)).join('')}</p>
            <p><span class="hs-kl">あとで探す</span>${FIND.map((k, i) => chip(k, KEYS.length + i)).join('')}</p>`;

          // 表: 位置0〜6。オープンアドレス法は各位置に1つ、チェイン法は同じ位置にリストでつなぐ
          el.querySelector('.hs-table').innerHTML = tb.map((items, i) => {
            let cells;
            if (way === 'open') {
              const v = items[0];
              const pi = now ? now.path.findIndex((p) => p.at === i) : -1;
              let cls = v == null ? 'is-empty' : '';
              let ord = '';
              if (now && now.add && i === now.at) { cls += ' is-new'; ord = NO[now.path.length]; } else if (pi >= 0) {
                const last = !now.add && pi === now.path.length - 1;
                cls += last ? (now.found ? ' is-hit' : ' is-stop') : ' is-pass';
                ord = NO[pi];
              }
              cells = `<span class="hs-slot ${cls}">${v == null ? '' : v}</span><span class="hs-ord">${ord}</span>`;
            } else if (!items.length) cells = '<span class="hs-slot is-empty"></span>';
            else {
              cells = items.map((x, j) => {
                let cls = '';
                if (now && now.h === i) {
                  if (now.add && j === items.length - 1) cls = 'is-new';
                  else if (!now.add && j < now.path.length) cls = now.found && j === now.path.length - 1 ? 'is-hit' : 'is-pass';
                }
                return `<span class="hs-slot ${cls}">${x}</span>`;
              }).join('<span class="hs-link" aria-hidden="true"></span>');
            }
            return `<div class="hs-col"><span class="hs-i ${now && now.h === i ? 'is-home' : ''}">${i}</span>${cells}</div>`;
          }).join('');

          const msg = el.querySelector('.hx-msg');
          msg.classList.toggle('is-ok', step === log.length);
          if (!now) {
            msg.innerHTML = `「進む ▶」で、キーを1つずつ登録しよう。入れる位置は「キー mod ${M}」(${M}で割った余り)です。`;
            return;
          }
          const calc = `<b>${now.k} mod ${M} = ${now.h}</b>`;
          let text;
          if (now.add && way === 'open') {
            text = !now.path.length
              ? `${calc} → ${now.h}番は空いている → ${now.h}番に入れる。`
              : `${calc} → ${now.path.map((p, i) => `<span class="hx-nw">${p.at}番は ${p.key} が使っている${i === 0 ? '(衝突)' : ''}</span>`).join(' → ')} → <span class="hx-nw">${now.at}番が空いている</span> → <b>${now.at}番に入れる</b>。`
                + (now.at < now.h ? `(${M - 1}番の次は、先頭の0番に戻って調べます)` : '');
          } else if (now.add) {
            text = now.before.length
              ? `${calc} → ${now.h}番にはもう ${now.before.join('・')} がある(衝突) → <b>そのリストの後ろに ${now.k} をつなぐ</b>。`
              : `${calc} → ${now.h}番は空いている → ${now.h}番に入れる。`;
          } else {
            const comps = now.path.filter((p) => p.key != null).length;
            const head = `<b>${now.k} を探す</b>: ${now.k} mod ${M} = ${now.h} → `;
            if (way === 'open') {
              text = head + now.path.map((p) => `<span class="hx-nw">${p.key == null ? `${p.at}番は空き` : p.key === now.k ? `${p.at}番の ${p.key}` : `${p.at}番の ${p.key}(違う)`}</span>`).join(' → ')
                + (now.found ? ' → <b>見つかった</b>' : '')
                + (now.found ? `(比較${comps}回)。` : ` → <b>${now.k} は表にない</b>(比較${comps}回)。登録するときは空きに入れているので、空きに当たったら、その先を探す必要はありません。`);
            } else {
              text = head + `${now.h}番のリストを順に: ` + now.path.map((p) => (p.key === now.k ? `${p.key} → <b>見つかった</b>` : `${p.key}(違う)`)).join(' → ')
                + (now.found ? `(比較${comps}回)。` : ` → リストの終わりまで比べてもない → <b>${now.k} は表にない</b>(比較${comps}回)。`);
            }
          }
          if (step === log.length) {
            text += way === 'open'
              ? `<br><b>オープンアドレス法では、衝突したキーが次の位置を順に埋めていくので、使われている位置がひと続きに並びました。</b>${set.keys ? '' : 'そのため 13 は、6番から4番まで6か所を調べることになりました。'}衝突が多いほど、探すのに時間がかかります。`
              : `<br><b>チェイン法では、同じ位置のリストだけを調べればよい${set.keys ? 'ので、ほかの位置のキーとは比べません。' : 'ので、13 は 6・20 の2つと比べるだけで済みました。'}</b>ただし、同じ位置に集まるほどリストが長くなり、探すのに時間がかかります。`;
          }
          msg.innerHTML = text;
        }

        el.onclick = (ev) => {
          const w = ev.target.closest('[data-w]');
          const go = ev.target.closest('[data-go]');
          if (w) way = w.dataset.w; // 方法を変えても、同じところまで進めたまま比べられるようにする
          else if (go) {
            const max = KEYS.length + FIND.length;
            step = go.dataset.go === 'reset' ? 0 : go.dataset.go === 'back' ? Math.max(0, step - 1) : Math.min(max, step + 1);
          } else return;
          paint();
        };
        paint();
      },
    },

    // ---- 深さ優先探索と幅優先探索: 同じ木を、スタックとキューを使ってたどる ----
    'graph-walk': {
      render(el, set = {}) {
        const KIDS = { A: ['B', 'C'], B: ['D', 'E'], C: ['F', 'G'], D: [], E: [], F: [], G: [] };
        const POS = { A: [150, 28], B: [82, 82], C: [218, 82], D: [44, 136], E: [120, 136], F: [180, 136], G: [256, 136] };
        const WAY = {
          dfs: { tab: '<b>深さ優先探索</b><small>スタックを使う</small>', box: 'スタック', how: '右端が上。上に積んで、上から取り出す' },
          bfs: { tab: '<b>幅優先探索</b><small>キューを使う</small>', box: 'キュー', how: '左端が先頭。後ろに並べて、先頭から取り出す' },
        };
        let way = set.way || 'dfs';
        let step = 0; // 何個の節を訪問したか

        // 入れ物(スタック/キュー)から1つ取り出して訪問し、その子を入れる、をくり返す
        function run(w) {
          const box = ['A'];
          const seen = [];
          const log = [{ box: ['A'], seen: [], took: null, put: [] }];
          while (box.length) {
            const n = w === 'dfs' ? box.pop() : box.shift();
            seen.push(n);
            // スタックは右の子から積むと、左の子が上に来て先に取り出される
            const put = w === 'dfs' ? KIDS[n].slice().reverse() : KIDS[n].slice();
            box.push(...put);
            log.push({ box: box.slice(), seen: seen.slice(), took: n, put });
          }
          return log;
        }

        el.innerHTML = `
          <p class="widget-title">深さ優先探索と幅優先探索: 同じ木を、スタックとキューを使ってたどる順番を比べよう</p>
          <div class="hx-tabs is-grid">${Object.keys(WAY).map((k) => `<button type="button" class="hx-tab" data-w="${k}">${WAY[k].tab}</button>`).join('')}</div>
          <div class="gw-tree"></div>
          <div class="gw-box"></div>
          <p class="gw-order"></p>
          <div class="hx-tabs is-grid is-3">
            <button type="button" class="hx-tab" data-go="reset">最初から</button>
            <button type="button" class="hx-tab" data-go="back">◀ 戻る</button>
            <button type="button" class="hx-tab" data-go="next">進む ▶</button>
          </div>
          <p class="hx-msg" aria-live="polite"></p>`;

        function paint() {
          const log = run(way);
          const s = log[step];
          const W = WAY[way];
          el.querySelectorAll('[data-w]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.w === way)));
          el.querySelector('[data-go="reset"]').disabled = step === 0;
          el.querySelector('[data-go="back"]').disabled = step === 0;
          el.querySelector('[data-go="next"]').disabled = step === log.length - 1;

          // 木: 訪問ずみ(番号つき)・いま訪問した節・入れ物の中で待っている節
          let g = '';
          Object.keys(KIDS).forEach((p) => KIDS[p].forEach((c) => {
            g += `<line class="gw-edge" x1="${POS[p][0]}" y1="${POS[p][1]}" x2="${POS[c][0]}" y2="${POS[c][1]}"/>`;
          }));
          Object.keys(POS).forEach((n) => {
            const [x, y] = POS[n];
            const no = s.seen.indexOf(n);
            const cls = n === s.took ? 'is-cur' : no >= 0 ? 'is-seen' : s.box.includes(n) ? 'is-wait' : '';
            g += `<g class="gw-node ${cls}"><circle cx="${x}" cy="${y}" r="17"/><text x="${x}" y="${y + 5}" text-anchor="middle">${n}</text>`
              + (no >= 0 ? `<circle class="gw-badge" cx="${x + 17}" cy="${y - 15}" r="9"/><text class="gw-no" x="${x + 17}" y="${y - 11}" text-anchor="middle">${no + 1}</text>` : '')
              + '</g>';
          });
          el.querySelector('.gw-tree').innerHTML = `<svg class="hx-svg gw-svg" viewBox="0 0 300 160" role="img" aria-label="Aを根とする木。訪問した順: ${s.seen.join('、') || 'まだなし'}">${g}</svg>`;

          // 入れ物の中身(次に取り出すものに印)
          const chips = s.box.map((n, i) => {
            const next = way === 'dfs' ? i === s.box.length - 1 : i === 0;
            return `<li class="${next ? 'is-next' : ''}"><b>${n}</b>${next ? '<small>次に取り出す</small>' : ''}</li>`;
          }).join('') || '<li class="is-empty">空になった</li>';
          el.querySelector('.gw-box').innerHTML = `<p class="gw-bl">${W.box}<small>${W.how}</small></p><ol class="gw-chips">${chips}</ol>`;
          el.querySelector('.gw-order').innerHTML = `訪問した順: ${s.seen.length ? s.seen.map((n, i) => (i === s.seen.length - 1 ? `<b>${n}</b>` : n)).join(' → ') : 'まだなし'}`;

          const msg = el.querySelector('.hx-msg');
          const last = step === log.length - 1;
          msg.classList.toggle('is-ok', last);
          let text;
          if (step === 0) {
            text = `出発点の A を${way === 'dfs' ? 'スタックに積みます' : 'キューに入れます'}。「進む ▶」で、「1つ取り出して訪問し、その子を入れる」をくり返そう。`;
          } else if (way === 'dfs') {
            text = `スタックの上から <b>${s.took}</b> を取り出して訪問(${step}番目)。`
              + (s.put.length ? `${s.took} の子を、右の子 ${s.put[0]} → 左の子 ${s.put[1]} の順に積む(左の子が上に来るので、先に取り出される)。`
                : `${s.took} には子がないので、何も積まない。` + (s.box.length ? `次は、スタックの上にある ${s.box[s.box.length - 1]} に進む(戻って別の道へ)。` : 'スタックが空になったので、終わり。'));
          } else {
            text = `キューの先頭から <b>${s.took}</b> を取り出して訪問(${step}番目)。`
              + (s.put.length ? `${s.took} の子 ${s.put.join('・')} を、キューの後ろに並べる。`
                : `${s.took} には子がないので、何も並べない。` + (s.box.length ? '' : 'キューが空になったので、終わり。'));
          }
          if (last) {
            text += way === 'dfs'
              ? `<br><b>訪問の順は ${s.seen.join('→')}。</b>深さ優先探索は、行けるところまで下へ進み、行き止まりになったら戻って次の道へ進みます(木では、先行順と同じ順になります)。`
              : `<br><b>訪問の順は ${s.seen.join('→')}。</b>幅優先探索は、出発点に近い段から順に調べます。最も少ない手数で着く道を見つけるのに向いています。`;
            text += 'タブを切り替えて、もう一方の順番と比べてみよう。';
          }
          msg.innerHTML = text;
        }

        el.onclick = (ev) => {
          const w = ev.target.closest('[data-w]');
          const go = ev.target.closest('[data-go]');
          if (w) way = w.dataset.w; // 方法を変えても、同じ回数だけ進めたまま比べられるようにする
          else if (go) {
            const max = Object.keys(KIDS).length;
            step = go.dataset.go === 'reset' ? 0 : go.dataset.go === 'back' ? Math.max(0, step - 1) : Math.min(max, step + 1);
          } else return;
          paint();
        };
        paint();
      },
    },

    // ---- 整列: 同じ数の並びを4つの方法で並べ替え、1回ごとの動かし方の違いを見る ----
    sort: {
      render(el, set = {}) {
        const START = set.start || [5, 2, 8, 1, 6, 3]; // 1〜8 の数(棒の高さになる)
        const N = START.length;
        const ALGO = {
          bubble: { tab: '<b>バブルソート</b><small>隣どうしを交換</small>', unit: '周目', range: '比べた範囲',
            start: '左から隣どうしを比べ、左が大きければ入れ替えます。大きい数が、泡のように右へ送られていきます。' },
          select: { tab: '<b>選択ソート</b><small>最小を選んで前へ</small>', unit: '回目', range: '探した範囲',
            start: '残りの中からいちばん小さい数を探し、残りの先頭と入れ替えます。' },
          insert: { tab: '<b>挿入ソート</b><small>正しい位置に差し込む</small>', unit: '回目', range: '整列ずみ',
            start: '左側の整列ずみの部分に、次の数を正しい位置まで差し込んでいきます。' },
          quick: { tab: '<b>クイックソート</b><small>基準値で2つに分ける</small>', unit: '回目', range: '',
            start: '基準値を決め、それより小さい数と大きい数の2つのグループに分けます。分けたグループでも同じことをくり返します。' },
        };
        let algo = set.algo || 'bubble';
        let step = 0;
        const nth = (i) => `${i + 1}番目`;

        // 各方法で、1回(1周)ごとの並びと説明を記録する
        //   fixed: 位置が確定した数 / hot: この回に動かした(注目する)数 / part: 挿入ソートの整列ずみの部分
        //   bars: 下に出す帯 [始め, 終わり, 文字]
        function bubble() {
          const a = START.slice();
          const out = [];
          for (let p = 1; p < N; p++) {
            const swaps = [];
            let comps = 0;
            for (let j = 0; j < N - p; j++) {
              comps += 1;
              if (a[j] > a[j + 1]) { swaps.push(`${a[j]}と${a[j + 1]}`); [a[j], a[j + 1]] = [a[j + 1], a[j]]; }
            }
            const end = p === N - 1;
            out.push({ a: a.slice(), comps, fixed: a.map((_, i) => end || i >= N - p), hot: end ? [0, 1] : [N - p], bars: [[0, N - p, ALGO.bubble.range]],
              text: `${p}周目: 1〜${N - p + 1}番目で、左から隣どうしを比べる。` + (swaps.length ? `${swaps.join('・')}を入れ替える。` : '入れ替えはなし。')
                + (end ? 'これで全部が確定。' : `残りの中でいちばん大きい ${a[N - p]} が、${nth(N - p)}で確定。`) });
          }
          return out;
        }
        function select() {
          const a = START.slice();
          const out = [];
          for (let r = 0; r < N - 1; r++) {
            let m = r;
            let comps = 0;
            for (let j = r + 1; j < N; j++) { comps += 1; if (a[j] < a[m]) m = j; }
            const min = a[m];
            const was = a[r];
            if (m !== r) [a[r], a[m]] = [a[m], a[r]];
            const end = r === N - 2;
            out.push({ a: a.slice(), comps, fixed: a.map((_, i) => end || i <= r), hot: [r], bars: [[r, N - 1, ALGO.select.range]],
              text: `${r + 1}回目: ${r + 1}〜${N}番目の中で最小の数は ${min}。` + (m !== r ? `${nth(r)}の ${was} と入れ替える。` : `もう${nth(r)}にあるので、入れ替えない。`)
                + (end ? 'これで全部が確定。' : `${nth(r)}が確定。`) });
          }
          return out;
        }
        function insert() {
          const a = START.slice();
          const out = [];
          for (let r = 1; r < N; r++) {
            const x = a[r];
            const moved = [];
            let j = r - 1;
            let comps = 0;
            while (j >= 0) {
              comps += 1;
              if (a[j] > x) { moved.push(a[j]); a[j + 1] = a[j]; j -= 1; } else break;
            }
            a[j + 1] = x;
            const end = r === N - 1;
            const part = r === 1 ? '1番目' : `1〜${r}番目`;
            out.push({ a: a.slice(), comps, fixed: a.map(() => end), part: a.map((_, i) => i <= r), hot: [j + 1], bars: [[0, r, ALGO.insert.range]],
              text: `${r}回目: ${nth(r)}の ${x} を取り出し、整列ずみの部分(${part})の正しい位置に差し込む。`
                + (moved.length ? `${x} より大きい ${moved.join('・')} を${moved.length > 1 ? '1つずつ' : ''}右へずらし、${nth(j + 1)}に入れる。` : `左隣の ${a[r - 1]} は ${x} より小さいので、そのままの位置。`)
                + (end ? 'これで全部が整列ずみ。' : '') });
          }
          return out;
        }
        function quick() {
          const a = START.slice();
          const out = [];
          const fixed = a.map(() => false);
          const todo = [[0, N - 1]];
          while (todo.length) {
            const [lo, hi] = todo.shift();
            const g = a.slice(lo, hi + 1);
            const pv = g[0]; // 基準値は、グループの先頭の数にする
            const small = g.slice(1).filter((v) => v < pv);
            const large = g.slice(1).filter((v) => v >= pv);
            [...small, pv, ...large].forEach((v, i) => { a[lo + i] = v; });
            const pi = lo + small.length;
            fixed[pi] = true;
            const bars = [];
            if (small.length) bars.push([lo, pi - 1, '小さい']);
            if (large.length) bars.push([pi + 1, hi, '大きい']);
            // 1つだけになったグループは、そのまま確定。2つ以上なら、あとで同じことをくり返す
            const single = [];
            if (small.length === 1) { fixed[lo] = true; single.push(small[0]); } else if (small.length > 1) todo.push([lo, pi - 1]);
            if (large.length === 1) { fixed[hi] = true; single.push(large[0]); } else if (large.length > 1) todo.push([pi + 1, hi]);
            const which = out.length === 0 ? '' : lo === 0 ? '左のグループ ' : '右のグループ ';
            const split = small.length && large.length
              ? `${pv} より小さい ${small.join('・')} を左に、大きい ${large.join('・')} を右に分ける。`
              : small.length ? `${pv} より小さい ${small.join('・')} を左に移す(${pv} より大きい数はない)。`
                : `${pv} より大きい ${large.join('・')} を右に残す(${pv} より小さい数はない)。`;
            out.push({ a: a.slice(), comps: g.length - 1, fixed: fixed.slice(), pivot: pi, hot: [], bars,
              text: `${out.length + 1}回目: ${which}${g.join(', ')} の基準値を先頭の ${pv} にして、${split}${pv} の位置(${nth(pi)})が確定。`
                + (single.length ? `1つだけになった ${single.join('・')} も確定。` : '')
                + (!todo.length ? 'これで全部が確定。' : out.length === 0 ? '分けた左右のグループでも、同じことをくり返す。' : '') });
          }
          return out;
        }
        const RUN = { bubble, select, insert, quick };
        const sum = (k) => RUN[k]().reduce((n, r) => n + r.comps, 0);

        el.innerHTML = `
          <p class="widget-title">整列: 同じ数の並び(${START.join(', ')})を、4つの方法で1回ずつ並べ替えて、動かし方を比べよう</p>
          <div class="hx-tabs is-grid so-algos">${Object.keys(ALGO).map((k) => `<button type="button" class="hx-tab" data-a="${k}">${ALGO[k].tab}</button>`).join('')}</div>
          <p class="so-head"></p>
          <div class="so-grid"></div>
          <p class="so-legend"><span class="hx-nw"><i class="so-sw is-hot"></i>この回に動かした数</span>　<span class="hx-nw"><i class="so-sw is-fixed"></i>位置が確定</span></p>
          <div class="hx-tabs is-grid is-3">
            <button type="button" class="hx-tab" data-go="reset">最初から</button>
            <button type="button" class="hx-tab" data-go="back">◀ 戻る</button>
            <button type="button" class="hx-tab" data-go="next">進む ▶</button>
          </div>
          <p class="hx-msg" aria-live="polite"></p>`;

        function paint() {
          const rounds = RUN[algo]();
          const now = step ? rounds[step - 1] : null;
          const prev = step > 1 ? rounds[step - 2].a : START;
          const a = now ? now.a : START;
          el.querySelectorAll('[data-a]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.a === algo)));
          el.querySelector('[data-go="reset"]').disabled = step === 0;
          el.querySelector('[data-go="back"]').disabled = step === 0;
          el.querySelector('[data-go="next"]').disabled = step === rounds.length;
          const comps = rounds.slice(0, step).reduce((n, r) => n + r.comps, 0);
          el.querySelector('.so-head').innerHTML = `<span>${now ? `前の並び ${prev.join(', ')}` : '最初の並び'}</span><span>比較 <b>${comps}</b>回</span>`;
          el.querySelector('.so-legend').innerHTML = algo === 'quick'
            ? '<span class="hx-nw"><i class="so-sw is-pivot"></i>基準値</span>　<span class="hx-nw"><i class="so-sw is-fixed"></i>位置が確定</span>'
            : `<span class="hx-nw"><i class="so-sw is-hot"></i>${algo === 'insert' ? '差し込んだ数' : algo === 'select' ? '選んだ最小の数' : 'この周で確定した数'}</span>　<span class="hx-nw"><i class="so-sw is-fixed"></i>位置が確定</span>`;

          // 棒(高さ = 数の大きさ)・番号・帯
          const bars = a.map((v, i) => {
            let cls = '';
            if (now) {
              if (now.part && now.part[i]) cls = 'is-part';
              if (now.fixed[i]) cls = 'is-fixed';
              if (now.pivot === i) cls = 'is-pivot';
              if (now.hot.includes(i)) cls = 'is-hot';
            }
            return `<span class="so-bar ${cls}" style="--v:${v}"><b>${v}</b></span>`;
          }).join('');
          const idx = a.map((_, i) => `<span class="so-i">${i + 1}</span>`).join('');
          const br = now ? now.bars.map(([s, e, label]) => `<span class="so-br" style="grid-column:${s + 1} / ${e + 2}">${label}</span>`).join('') : '';
          el.querySelector('.so-grid').innerHTML = bars + idx + br;

          const msg = el.querySelector('.hx-msg');
          const last = step === rounds.length;
          msg.classList.toggle('is-ok', last);
          let text = now ? now.text : `「進む ▶」で、1${ALGO[algo].unit === '周目' ? '周' : '回'}ずつ並べ替えよう。${ALGO[algo].start}`;
          if (last) {
            text += `<br><b>比較は全部で${comps}回でした。</b>`;
            if (algo === 'quick') {
              text += `同じ並びで、バブルソートは${sum('bubble')}回、挿入ソートは${sum('insert')}回です。クイックソートは平均 O(n log n) の速い方法で、データが多いほど差が大きくなります。ただし、基準値に最大値や最小値ばかりが選ばれると分割が偏り、O(n²) になります。`;
            } else {
              text += 'バブル・選択・挿入ソートは O(n²) の方法で、データが2倍になると比較の回数は約4倍になります。';
              if (algo === 'insert') text += '挿入ソートは、もともと整列に近い並びなら、比較が少なくて済みます。';
            }
          }
          msg.innerHTML = text;
        }

        el.onclick = (ev) => {
          const a = ev.target.closest('[data-a]');
          const go = ev.target.closest('[data-go]');
          if (a) { algo = a.dataset.a; step = 0; } else if (go) {
            const max = RUN[algo]().length;
            step = go.dataset.go === 'reset' ? 0 : go.dataset.go === 'back' ? Math.max(0, step - 1) : Math.min(max, step + 1);
          } else return;
          paint();
        };
        paint();
      },
    },

    // ---- 2の補数: いちばん左のビットの重みを −128 として読む。反転して1を足すと、符号が反対の数になる ----
    twos: {
      render(el, set = {}) {
        const W = [-128, 64, 32, 16, 8, 4, 2, 1]; // 2の補数で読むときの、各ビットの重み
        const PICKS = [5, -5, -10, -1, 127, -128];
        const mi = (v) => String(v).replace('-', '−'); // マイナスは「−」で表示する
        const toBits = (v) => Array.from({ length: 8 }, (_, i) => ((v & 255) >> (7 - i)) & 1);
        const sval = (b) => b.reduce((n, x, i) => n + x * W[i], 0);
        const uval = (b) => b.reduce((n, x, i) => n + x * 2 ** (7 - i), 0);
        // 1のビットの重みを足す式(例: −128 + 64 + 1)
        const terms = (b, w) => {
          const t = b.map((x, i) => (x ? w[i] : null)).filter((x) => x !== null);
          return t.length ? t.map((x, k) => (k ? ` + ${x}` : mi(x))).join('') : '0';
        };
        let bits = toBits(num(set.v, -128, 127, 5));
        let neg = null; // 直前に「符号を反対にする」を押したときの途中経過 { from, inv, to }

        el.innerHTML = `
          <p class="widget-title">2の補数: 8ビットで負の数を表そう。いちばん左のビットの重みは −128</p>
          <p class="w-row-label">数を選ぶ(ビットをタップして変えてもよい)</p>
          <div class="hx-tabs is-grid tw-picks">${PICKS.map((v) => `<button type="button" class="hx-tab" data-v="${v}">${mi(v)}</button>`).join('')}</div>
          <div class="tw-bits"></div>
          <div class="tw-read"></div>
          <div class="hx-tabs is-grid tw-go"><button type="button" class="hx-tab" data-neg>符号を反対にする(反転して +1)</button></div>
          <div class="tw-steps" hidden></div>
          <p class="hx-msg" aria-live="polite"></p>
          <p class="widget-note">8ビットの2の補数で表せるのは、−128(10000000)から 127(01111111)までです。</p>`;

        // 手順の1行(ラベル・8ビット・値)
        const row = (label, b, val, cls) => `<p class="tw-sr"><span class="tw-sl">${label}</span>`
          + `<span class="tw-sb">${b.map((x, i) => `<i class="${cls ? cls(i) : ''}">${x}</i>`).join('')}</span><span class="tw-sv">${val}</span></p>`;

        function paint() {
          const s = sval(bits), u = uval(bits);
          el.querySelectorAll('[data-v]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === s)));
          el.querySelector('.tw-bits').innerHTML = bits.map((x, i) => `
            <button type="button" class="tw-bit ${x ? 'is-on' : ''} ${i ? '' : 'is-sign'}" data-i="${i}" aria-label="重み${mi(W[i])}のビット(いまは${x})">
              <small>${mi(W[i])}</small><b>${x}</b></button>`).join('');
          el.querySelector('.tw-read').innerHTML = `
            <p class="tw-line"><span class="tw-l">2の補数として読む</span>${terms(bits, W)} = <b>${mi(s)}</b></p>
            <p class="tw-line"><span class="tw-l">符号なしの数として読む</span>${terms(bits, W.map(Math.abs))} = <b>${u}</b></p>`;

          const st = el.querySelector('.tw-steps');
          st.hidden = !neg;
          if (neg) {
            st.innerHTML = '<p class="w-row-label">反転して +1 の手順</p>'
              + row('元の数', neg.from, mi(sval(neg.from)))
              + row('① 反転', neg.inv, '', () => 'is-flip')
              + row('② +1', neg.to, mi(sval(neg.to)), (i) => (neg.to[i] !== neg.inv[i] ? 'is-add' : ''));
          }

          const msg = el.querySelector('.hx-msg');
          msg.classList.remove('is-ok', 'is-ng');
          if (neg) {
            const f = sval(neg.from);
            if (f === -128) {
              msg.classList.add('is-ng');
              msg.innerHTML = '<b>−128 は、反転して1を足しても −128 のままです。</b>+128 は8ビットの2の補数では表せない(いちばん大きいのは127)ので、あふれてしまいます。表せる範囲が負の側に1つ広いのは、このためです。';
            } else if (f === 0) {
              msg.innerHTML = '<b>0 は、反転して1を足しても 0 です。</b>11111111 に1を足すと 1 00000000 になり、8ビットに入らない先頭の1は捨てます。0 の表し方は1通りだけです。';
            } else {
              msg.classList.add('is-ok');
              msg.innerHTML = `<b>${mi(f)} の符号を反対にすると ${mi(s)} です。</b>ビットをすべて反転して1を足す、これが「2の補数をとる」操作です。もう一度押すと、元の ${mi(f)} に戻ります。`;
            }
          } else if (bits[0]) {
            msg.innerHTML = `いちばん左のビットが1なので、<b>負の数</b>です。重み −128 に、ほかの1のビットの重みを足すと ${mi(s)} になります。同じビットを符号なしの数として読むと ${u}(${mi(s)} + 256)です。`
              + (s === -128 ? '10000000 は、8ビットで表せる最も小さい数です。' : '')
              + (s === -1 ? 'すべて1の 11111111 は −1 です。' : '');
          } else {
            msg.innerHTML = `いちばん左のビットが0なので、<b>0以上の数</b>です。2の補数として読んでも、符号なしの数として読んでも、同じ ${u} です。`
              + (s === 127 ? '01111111 は、8ビットで表せる最も大きい数です。' : '');
          }
        }

        el.onclick = (ev) => {
          const v = ev.target.closest('[data-v]');
          const bit = ev.target.closest('[data-i]');
          const ng = ev.target.closest('[data-neg]');
          if (v) { bits = toBits(Number(v.dataset.v)); neg = null; } else if (bit) {
            bits = bits.slice();
            bits[Number(bit.dataset.i)] ^= 1;
            neg = null;
          } else if (ng) {
            const inv = bits.map((x) => 1 - x);
            neg = { from: bits, inv, to: toBits(uval(inv) + 1) }; // 8ビットからあふれた桁は捨てる
            bits = neg.to;
          } else return;
          paint();
        };
        paint();
      },
    },

    // ---- シフト演算: 8ビットの数を左右にずらし、はみ出すビットと、空いたところに入るビットを見る ----
    shift: {
      render(el, set = {}) {
        const PICKS = [[13, '正の数'], [-8, '負の数'], [100, '大きめの数']];
        if (set.v != null && !PICKS.some(([v]) => v === set.v)) PICKS.unshift([set.v, 'この問題']);
        const MODES = { logic: ['論理シフト', '空きに0を入れる'], arith: ['算術シフト', '符号ビットを保つ'] };
        const MAXOPS = 6;
        const mi = (v) => String(v).replace('-', '−');
        const toBits = (v) => Array.from({ length: 8 }, (_, i) => ((v & 255) >> (7 - i)) & 1);
        const uval = (b) => b.reduce((n, x, i) => n + x * 2 ** (7 - i), 0);
        const sval = (b) => uval(b) - (b[0] ? 256 : 0);
        // ops: 押した向き('L' / 'R')の並び
        let start = num(set.v, -128, 127, 13), mode = set.mode || 'logic', ops = (set.ops || '').split('').slice(0, MAXOPS);

        // 1ビットずらす。drop = はみ出す位置(ずらす前)、fill = 空いて埋めた位置(ずらした後)、out = はみ出したビット
        function shift1(b, dir) {
          if (mode === 'logic') {
            return dir === 'L' ? { b: [...b.slice(1), 0], drop: 0, fill: 7, out: b[0] }
              : { b: [0, ...b.slice(0, 7)], drop: 7, fill: 0, out: b[7] };
          }
          // 算術シフト: 符号ビット(左端)は動かさず、残りの7ビットをずらす
          return dir === 'L' ? { b: [b[0], ...b.slice(2), 0], drop: 1, fill: 7, out: b[1] }
            : { b: [b[0], b[0], ...b.slice(1, 7)], drop: 7, fill: 1, out: b[7] };
        }
        // 最初の数から、押した順にずらしていった記録
        function history() {
          const h = [{ b: toBits(start) }];
          ops.forEach((d) => h.push(Object.assign({ dir: d }, shift1(h[h.length - 1].b, d))));
          return h;
        }
        const val = (b) => (mode === 'logic' ? uval(b) : sval(b)); // 論理シフトは符号なし、算術シフトは2の補数として読む

        el.innerHTML = `
          <p class="widget-title">シフト演算: 8ビットの数を左右にずらして、はみ出すビットと、空いたところに入るビットを見よう</p>
          <p class="w-row-label">ずらす数</p>
          <div class="hx-tabs is-grid sf-picks" style="--n:${PICKS.length}">${PICKS.map(([v, s]) => `<button type="button" class="hx-tab" data-v="${v}"><b>${mi(v)}</b><small>${s}</small></button>`).join('')}</div>
          <div class="hx-tabs is-grid sf-modes">${Object.entries(MODES).map(([k, [n, s]]) => `<button type="button" class="hx-tab" data-m="${k}"><b>${n}</b><small>${s}</small></button>`).join('')}</div>
          <div class="sf-rows"></div>
          <p class="sf-cap"></p>
          <div class="hx-tabs is-grid is-3 sf-go">
            <button type="button" class="hx-tab" data-d="L">← 左シフト</button>
            <button type="button" class="hx-tab" data-d="R">右シフト →</button>
            <button type="button" class="hx-tab" data-d="reset">最初から</button>
          </div>
          <p class="sf-hist"></p>
          <p class="hx-msg" aria-live="polite"></p>`;

        const cells = (b, cls) => b.map((x, i) => `<i class="${x ? 'is-one' : ''} ${cls(i)}">${x}</i>`).join('');

        function paint() {
          const h = history();
          const now = h[h.length - 1];
          const prev = h.length > 1 ? h[h.length - 2] : null;
          const sign = (i) => (mode === 'arith' && i === 0 ? 'is-sign' : '');
          el.querySelectorAll('[data-v]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === start)));
          el.querySelectorAll('[data-m]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === mode)));
          el.querySelector('[data-d="L"]').disabled = ops.length >= MAXOPS;
          el.querySelector('[data-d="R"]').disabled = ops.length >= MAXOPS;
          el.querySelector('[data-d="reset"]').disabled = !ops.length;

          const line = (label, b, cls) => `<p class="sf-row"><span class="sf-l">${label}</span><span class="sf-bits">${cells(b, cls)}</span><span class="sf-v">${mi(val(b))}</span></p>`;
          el.querySelector('.sf-rows').innerHTML = prev
            ? line('前', prev.b, (i) => `${sign(i)} ${i === now.drop ? 'is-drop' : ''}`) + line('後', now.b, (i) => `${sign(i)} ${i === now.fill ? 'is-fill' : ''}`)
            : line('いま', now.b, sign);

          // ずらし方の説明(はみ出したビットと、空いたところに入れたビット)
          const unit = mode === 'logic' ? '符号なしの数' : '2の補数';
          let cap;
          if (!prev) cap = `右の数は、${unit}として読んだ値です。`;
          else if (mode === 'logic') {
            cap = now.dir === 'L' ? `← 左へ1ビット: 左端からはみ出した ${now.out} を捨て、空いた右端に 0 を入れた`
              : `右へ1ビット →: 右端からはみ出した ${now.out} を捨て、空いた左端に 0 を入れた`;
          } else {
            cap = now.dir === 'L' ? `← 左へ1ビット: 符号ビットは動かさない。その右隣からはみ出した ${now.out} を捨て、空いた右端に 0 を入れた`
              : `右へ1ビット →: 符号ビットは動かさない。右端からはみ出した ${now.out} を捨て、空いた左から2番目に符号と同じ ${now.b[0]} を入れた`;
          }
          el.querySelector('.sf-cap').innerHTML = cap;

          // ここまでの値の移り変わり
          const vals = h.map((x) => mi(val(x.b)));
          let hist = vals.length > 1 ? `ここまで: <b>${vals.join(' → ')}</b>` : '';
          const same = ops.length > 1 && ops.every((d) => d === ops[0]);
          const exact = h.slice(1).every((x, k) => (x.dir === 'L' ? val(x.b) === val(h[k].b) * 2 : val(h[k].b) === val(x.b) * 2));
          if (same && exact) hist += `(${ops[0] === 'L' ? '左' : '右'}へ${ops.length}ビット = ${ops[0] === 'L' ? '×' : '÷'}${2 ** ops.length})`;
          el.querySelector('.sf-hist').innerHTML = hist;

          const msg = el.querySelector('.hx-msg');
          msg.classList.remove('is-ok', 'is-ng');
          if (!prev) {
            msg.innerHTML = mode === 'logic'
              ? '論理シフトは、ビット列をそのままずらし、空いたところに0を入れます。符号のない数(0以上の数)に使います。'
                + (start < 0 ? `${mi(start)} は 2の補数で ${now.b.join('')}。論理シフトでは、符号なしの ${uval(now.b)} として扱います。` : '')
              : '算術シフトは、いちばん左の符号ビットを動かさずに、残りの7ビットをずらします。2の補数で表した、符号のある数に使います。';
          } else {
            const a = val(prev.b), b = val(now.b);
            const neg = mode === 'arith' && prev.b[0] === 1;
            if (now.dir === 'L') {
              const over = mode === 'logic' ? now.out === 1 : now.out !== prev.b[0];
              if (over) {
                msg.classList.add('is-ng');
                msg.innerHTML = mode === 'logic'
                  ? `<b>あふれ(オーバフロー)です。</b>左端から1がはみ出したので、${a} × 2 = ${a * 2} にならず、${b} になりました。8ビットの符号なしの数は、255までしか表せません。`
                  : `<b>あふれ(オーバフロー)です。</b>符号ビットの右隣からはみ出したビット(${now.out})が、符号ビット(${prev.b[0]})と違うので、${mi(a)} × 2 = ${mi(a * 2)} にならず、${mi(b)} になりました。8ビットの2の補数は −128〜127 までしか表せません。`;
              } else {
                msg.innerHTML = `左へ1ビットずらすと2倍: <b>${mi(a)} → ${mi(b)}</b>。空いた右端には0が入ります。${neg ? '負の数も、符号ビットを保ったまま2倍になります。' : ''}`;
              }
            } else if (mode === 'logic' && start < 0 && prev.b[0] === 1) {
              msg.classList.add('is-ng');
              msg.innerHTML = `<b>論理シフトは、符号を考えません。</b>${prev.b.join('')} を符号なしの ${a} として扱い、左端に0を入れたので ${b} になりました。2の補数として見ると、${mi(sval(prev.b))} が正の数 ${sval(now.b)} に変わってしまいます。符号のある数は、算術シフトでずらします。`;
            } else {
              let t = `右へ1ビットずらすと 1/2: <b>${mi(a)} → ${mi(b)}</b>。`;
              if (now.out === 1) {
                t += neg ? `${mi(a)} ÷ 2 は割り切れないので、小さいほうの整数 ${mi(b)} になります(はみ出した1は捨てる)。`
                  : `${a} ÷ 2 = ${a / 2} の小数の分は、はみ出した1として捨てられます。`;
              }
              if (neg) t += '符号と同じ1を左側に入れたので、負の数のまま半分になりました。';
              msg.innerHTML = t;
            }
          }
        }

        el.onclick = (ev) => {
          const v = ev.target.closest('[data-v]');
          const m = ev.target.closest('[data-m]');
          const d = ev.target.closest('[data-d]');
          if (v) { start = Number(v.dataset.v); ops = []; } else if (m) { mode = m.dataset.m; ops = []; } else if (d) {
            if (d.dataset.d === 'reset') ops = [];
            else if (ops.length < MAXOPS) ops.push(d.dataset.d);
          } else return;
          paint();
        };
        paint();
      },
    },

    // ---- パイプライン: 命令の段階をずらして重ねると、全部で何サイクルかかるか。分岐で先読みが無駄になる様子も見る ----
    pipeline: {
      render(el, set = {}) {
        const ST = ['取', '解', '実'];
        const STN = ['取出し', '解読', '実行'];
        const K = ST.length, N = 5; // 段数と命令数
        const RESOLVE = 4; // 分岐命令(命令2)を実行して、分岐先が分かるサイクル
        const MODES = { none: ['なし', '1命令ずつ'], pipe: ['あり', '重ねて処理'], branch: ['分岐あり', '流れが乱れる'] };
        let mode = set.mode || 'pipe', cyc = 0;

        // 命令ごとに、何サイクル目に始まり、何段進むか(捨てる命令は、捨てるまでの段の数)
        function rows() {
          if (mode === 'branch') {
            return [
              { name: '命令1', s: 1, n: K },
              { name: '命令2', tag: '分岐', s: 2, n: K },
              { name: '命令3', s: 3, n: 2, flush: true },
              { name: '命令4', s: 4, n: 1, flush: true },
              { name: '命令7', tag: '分岐先', s: 5, n: K },
              { name: '命令8', s: 6, n: K },
              { name: '命令9', s: 7, n: K },
            ];
          }
          return Array.from({ length: N }, (_, i) => ({ name: `命令${i + 1}`, s: mode === 'none' ? i * K + 1 : i + 1, n: K }));
        }
        const total = () => Math.max(...rows().map((r) => r.s + r.n - 1));

        el.innerHTML = `
          <p class="widget-title">パイプライン: 命令の3つの段階をずらして重ねると、5つの命令は何サイクルで終わる?</p>
          <p class="w-row-label">パイプライン</p>
          <div class="hx-tabs is-grid is-3 pl-modes">${Object.entries(MODES).map(([k, [n, s]]) => `<button type="button" class="hx-tab" data-m="${k}"><b>${n}</b><small>${s}</small></button>`).join('')}</div>
          <p class="pl-legend">${ST.map((c, i) => `<span><i class="pl-s${i}">${c}</i>${STN[i]}</span>`).join('')}<span>1段 = 1サイクル</span></p>
          <div class="pl-grid"></div>
          <p class="pl-count"></p>
          <div class="hx-tabs is-grid pl-go">
            <button type="button" class="hx-tab" data-go="reset">最初から</button>
            <button type="button" class="hx-tab" data-go="back">◀ 戻る</button>
            <button type="button" class="hx-tab" data-go="next">進む ▶</button>
            <button type="button" class="hx-tab" data-go="end">最後まで</button>
          </div>
          <p class="hx-msg" aria-live="polite"></p>`;

        function paint() {
          const R = rows(), T = total();
          el.querySelectorAll('[data-m]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.m === mode)));
          el.querySelector('[data-go="reset"]').disabled = cyc === 0;
          el.querySelector('[data-go="back"]').disabled = cyc === 0;
          el.querySelector('[data-go="next"]').disabled = cyc >= T;
          el.querySelector('[data-go="end"]').disabled = cyc >= T;

          // 表: 行 = 命令、列 = サイクル。進めたサイクルまでの段を表示する
          const g = el.querySelector('.pl-grid');
          g.style.setProperty('--c', T);
          let h = '<span class="pl-h pl-corner">サイクル</span>';
          for (let c = 1; c <= T; c++) h += `<span class="pl-h ${c === cyc ? 'is-now' : ''}">${c}</span>`;
          R.forEach((r) => {
            const gone = r.flush && cyc >= RESOLVE; // 分岐先が分かった時点で、先に読んでいた命令を捨てる
            h += `<span class="pl-name ${gone ? 'is-gone' : ''}">${r.name}${r.tag ? `<small>${r.tag}</small>` : ''}</span>`;
            for (let c = 1; c <= T; c++) {
              const k = c - r.s; // この命令の何段目か
              const on = k >= 0 && k < r.n && c <= cyc;
              h += `<span class="pl-c ${c === cyc ? 'is-now' : ''}">${on ? `<i class="pl-s${k} ${gone ? 'is-gone' : ''}">${ST[k]}</i>` : ''}</span>`;
            }
          });
          g.innerHTML = h;
          el.querySelector('.pl-count').innerHTML = `<b>${cyc}</b> / ${T} サイクル`;

          const msg = el.querySelector('.hx-msg');
          msg.classList.remove('is-ok', 'is-ng');
          if (cyc === 0) {
            msg.innerHTML = '「進む ▶」で、1サイクルずつ進めよう。1つの命令は「取出し → 解読 → 実行」の3段階で、1段に1サイクルかかります。';
          } else if (cyc < T) {
            const act = R.filter((r) => cyc >= r.s && cyc < r.s + r.n).map((r) => `${r.name}は${STN[cyc - r.s]}`);
            if (mode === 'branch' && cyc === RESOLVE) {
              msg.innerHTML = `サイクル${cyc}: 命令2(分岐)を実行して、次は命令7へ進むと分かりました。<b>先に読み始めていた命令3と命令4は使わないので、捨てます。</b>`;
            } else {
              let t = `サイクル${cyc}: ${act.join('、')}。`;
              if (mode === 'none') t += '前の命令が実行まで終わってから、次の命令を取り出します。ほかの段は空いています。';
              else if (act.length === K) t += `${K}つの段がすべて動いていて、${K}つの命令を同時に処理しています。`;
              else if (mode === 'branch' && cyc > RESOLVE) t += '捨てた2つの分だけ、段が空いています。';
              msg.innerHTML = t;
            }
          } else if (mode === 'none') {
            msg.classList.add('is-ok');
            msg.innerHTML = `<b>全部で${T}サイクルです。</b>1つずつ順に処理するので、段数 × 命令数 = ${K} × ${N} = ${T}サイクルかかります。`;
          } else if (mode === 'pipe') {
            msg.classList.add('is-ok');
            msg.innerHTML = `<b>全部で${T}サイクルです。</b>最初の命令が${K}段を通り抜けるのに${K}サイクル、そのあとは1サイクルごとに1命令ずつ終わります。段数 + (命令数 − 1) = ${K} + (${N} − 1) = ${T}サイクルで、パイプラインなし(${K * N}サイクル)の半分以下です。`;
          } else {
            msg.classList.add('is-ng');
            msg.innerHTML = `<b>全部で${T}サイクルです。</b>分岐先が分かるまでに読み始めていた2つの命令を捨てたので、分岐がないとき(${K + N - 1}サイクル)より${T - (K + N - 1)}サイクル遅れました。これが分岐によるハザードです。分岐先を予想して先に読んでおく分岐予測が当たれば、この遅れを減らせます。`;
          }
        }

        el.onclick = (ev) => {
          const m = ev.target.closest('[data-m]');
          const go = ev.target.closest('[data-go]');
          if (m) { mode = m.dataset.m; cyc = 0; } else if (go) {
            const T = total();
            const g = go.dataset.go;
            cyc = g === 'reset' ? 0 : g === 'end' ? T : g === 'back' ? Math.max(0, cyc - 1) : Math.min(T, cyc + 1);
          } else return;
          paint();
        };
        paint();
      },
    },

    // ---- ロック: 2つのトランザクションを1歩ずつ進めて、ロックの待ちとデッドロックを確かめる ----
    lock: {
      render(el, set = {}) {
        const X = '専有', S = '共有';
        // 各時刻: t1・t2 = その時刻の操作、w = 待っているトランザクション、db = 在庫の値、
        //         lk = その時刻のあとのロック { データ: [[持っている(T, 種類)...], [待っている...]] }、m = 説明
        const SC = {
          none: {
            group: 'same', label: ['ロックなし', 'そのまま'], items: ['在庫'], db: true,
            premise: '在庫10個の商品を、T1 が3個、T2 が5個買う。正しい結果は 10 − 3 − 5 = 2個。',
            steps: [
              { t1: '在庫を読む → 10', db: 10, m: 'T1 が在庫を読みました(10個)。ロックはかけていません。' },
              { t2: '在庫を読む → 10', db: 10, m: 'T1 が書き換える前に、T2 も在庫を読みました。T2 が読んだのも 10 です。' },
              { t1: '10 − 3 = 7 を書く', db: 7, m: 'T1 が 10 − 3 = 7 を書き込みました。' },
              { t2: '10 − 5 = 5 を書く', db: 5, bad: true },
            ],
            end: ['ng', '<b>結果は5個。正しくは2個です。</b>T2 は、T1 が書き換える前の 10 をもとに計算したので、T1 の更新(7)を上書きして消してしまいました。これが変更の消失(ロストアップデート)です。'],
          },
          x: {
            group: 'same', label: ['専有ロック', '読む前に'], items: ['在庫'], db: true,
            premise: '在庫10個の商品を、T1 が3個、T2 が5個買う。どちらも、読む前に専有ロックをかける。',
            steps: [
              { t1: '専有ロックをかける', db: 10, lk: { 在庫: [[['T1', X]], []] }, m: 'T1 が在庫に専有ロックをかけました。' },
              { t1: '在庫を読む → 10', t2: '専有ロックをかけたい → 待つ', w: ['T2'], db: 10, lk: { 在庫: [[['T1', X]], [['T2', X]]] }, m: 'T2 も専有ロックをかけようとしましたが、T1 の専有ロックがあるので待たされます。' },
              { t1: '10 − 3 = 7 を書く', t2: '(待っている)', w: ['T2'], db: 7, lk: { 在庫: [[['T1', X]], [['T2', X]]] }, m: 'T2 が待っている間に、T1 が 7 を書き込みます。' },
              { t1: 'コミットして、ロックを外す', t2: '専有ロックをかける', db: 7, lk: { 在庫: [[['T2', X]], []] }, m: 'T1 がコミットしてロックを外したので、T2 の待ちが解けて、専有ロックをかけられました。' },
              { t2: '在庫を読む → 7', db: 7, lk: { 在庫: [[['T2', X]], []] }, m: 'T2 は、T1 が書いたあとの 7 を読みます。' },
              { t2: '7 − 5 = 2 を書いて、コミット', db: 2, good: true, lk: { 在庫: [[], []] } },
            ],
            end: ['ok', '<b>結果は2個で、正しく計算できました。</b>T2 は T1 が終わるまで待たされたので、T1 が書いたあとの 7 を読めました。専有ロックがかかっている間、ほかのトランザクションは読むことも書くこともできません。'],
          },
          s: {
            group: 'same', label: ['共有ロック', '読むときに'], items: ['在庫'], db: true,
            premise: 'T1 は在庫を確かめるだけ(読むだけ)。T2 は5個買う(読んでから書き換える)。',
            steps: [
              { t1: '共有ロックをかけて、在庫を読む → 10', db: 10, lk: { 在庫: [[['T1', S]], []] }, m: 'T1 が在庫に共有ロックをかけて読みました。' },
              { t2: '共有ロックをかけて、在庫を読む → 10', db: 10, lk: { 在庫: [[['T1', S], ['T2', S]], []] }, m: 'T2 も共有ロックをかけて、待たずに読めました。<b>共有ロック同士は、同時にかけられます。</b>' },
              { t2: '書き換えるため専有ロックをかけたい → 待つ', w: ['T2'], db: 10, lk: { 在庫: [[['T1', S], ['T2', S]], [['T2', X]]] }, m: 'T2 が書き換えるには専有ロックが要りますが、T1 の共有ロックが残っているので待たされます。' },
              { t1: '読み終えてコミット(ロックを外す)', t2: '専有ロックをかける', db: 10, lk: { 在庫: [[['T2', X]], []] }, m: 'T1 がコミットして共有ロックを外したので、T2 は専有ロックをかけられました。' },
              { t2: '10 − 5 = 5 を書いて、コミット', db: 5, good: true, lk: { 在庫: [[], []] } },
            ],
            end: ['ok', '<b>結果は5個で、正しい値です。</b>読むだけの共有ロック同士は同時にかけられるので、T1 と T2 は待たずに読めました。一方、書き換えるための専有ロックは、ほかのトランザクションのロックが1つでも残っていると、待たされます。'],
          },
          dead: {
            group: 'two', label: ['デッドロック', '逆の順番でかける'], items: ['A', 'B'],
            premise: 'T1 は A → B の順に、T2 は B → A の順に、2つのデータに専有ロックをかけてから更新する。',
            steps: [
              { t1: 'A に専有ロックをかける', lk: { A: [[['T1', X]], []], B: [[], []] }, m: 'T1 が A に専有ロックをかけました。' },
              { t2: 'B に専有ロックをかける', lk: { A: [[['T1', X]], []], B: [[['T2', X]], []] }, m: 'T2 が B に専有ロックをかけました。' },
              { t1: 'B にもかけたい → T2 が持っているので待つ', w: ['T1'], lk: { A: [[['T1', X]], []], B: [[['T2', X]], [['T1', X]]] }, m: 'T1 は B も使いたいのですが、T2 が持っているので待ちます。' },
              { t1: '(待っている)', t2: 'A にもかけたい → T1 が持っているので待つ', w: ['T1', 'T2'], dead: true, lk: { A: [[['T1', X]], [['T2', X]]], B: [[['T2', X]], [['T1', X]]] } },
            ],
            end: ['ng', '<b>デッドロックです。</b>T1 は T2 が B のロックを外すのを、T2 は T1 が A のロックを外すのを待っていて、どちらも先へ進めません。DBMS はこれを見つけると、片方をロールバックして(ロックを外させて)解消します。「順番をそろえる」と比べてみよう。'],
          },
          order: {
            group: 'two', label: ['順番をそろえる', '同じ順番でかける'], items: ['A', 'B'],
            premise: 'T1 も T2 も、A → B の同じ順番で専有ロックをかけてから更新する。',
            steps: [
              { t1: 'A に専有ロックをかける', lk: { A: [[['T1', X]], []], B: [[], []] }, m: 'T1 が A に専有ロックをかけました。' },
              { t2: 'A にかけたい → T1 が持っているので待つ', w: ['T2'], lk: { A: [[['T1', X]], [['T2', X]]], B: [[], []] }, m: 'T2 も A から始めるので、T1 の専有ロックで待たされます。T2 は、まだ何もロックしていません。' },
              { t1: 'B に専有ロックをかける', t2: '(待っている)', w: ['T2'], lk: { A: [[['T1', X]], [['T2', X]]], B: [[['T1', X]], []] }, m: 'T1 は B にも専有ロックをかけられます。B を先に押さえている相手がいないからです。' },
              { t1: 'A と B を更新して、コミット(ロックを外す)', t2: 'A に専有ロックをかける', lk: { A: [[['T2', X]], []], B: [[], []] }, m: 'T1 が終わってロックを外したので、T2 の待ちが解けて、A に専有ロックをかけられました。' },
              { t2: 'B にもかけて更新し、コミット', good: true, lk: { A: [[], []], B: [[], []] } },
            ],
            end: ['ok', '<b>デッドロックは起きません。</b>T2 は最初の A で待つだけで、B を先に押さえることがないので、お互いを待ち合う形になりません。ロックをかける順番を、すべてのトランザクションでそろえるのが、デッドロックを防ぐ基本です。'],
          },
        };
        let sc = set.sc || 'none', step = 0;
        const tabs = (g) => Object.entries(SC).filter(([, c]) => c.group === g)
          .map(([k, c]) => `<button type="button" class="hx-tab" data-sc="${k}"><b>${c.label[0]}</b><small>${c.label[1]}</small></button>`).join('');

        el.innerHTML = `
          <p class="widget-title">ロック: 2つのトランザクション(T1・T2)を1歩ずつ進めて、ロックの待ちとデッドロックを確かめよう</p>
          <p class="w-row-label">同じデータ(在庫)を、2つが同時に使う</p>
          <div class="hx-tabs is-grid is-3 lk-sc">${tabs('same')}</div>
          <p class="w-row-label">2つのデータ(A・B)を、2つが同時に使う</p>
          <div class="hx-tabs is-grid lk-sc">${tabs('two')}</div>
          <p class="widget-note lk-premise"></p>
          <div class="lk-time"></div>
          <div class="lk-locks"></div>
          <div class="hx-tabs is-grid is-3 lk-go">
            <button type="button" class="hx-tab" data-go="reset">最初から</button>
            <button type="button" class="hx-tab" data-go="back">◀ 戻る</button>
            <button type="button" class="hx-tab" data-go="next">進む ▶</button>
          </div>
          <p class="hx-msg" aria-live="polite"></p>`;

        function paint() {
          const c = SC[sc];
          const n = c.steps.length;
          const now = step ? c.steps[step - 1] : null;
          el.querySelectorAll('[data-sc]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sc === sc)));
          el.querySelector('[data-go="reset"]').disabled = step === 0;
          el.querySelector('[data-go="back"]').disabled = step === 0;
          el.querySelector('[data-go="next"]').disabled = step >= n;
          el.querySelector('.lk-premise').innerHTML = c.premise;

          // 時刻ごとの操作(まだ進めていない時刻は空けておく)
          let h = `<span class="lk-h">時刻</span><span class="lk-h">T1</span><span class="lk-h">T2</span>${c.db ? '<span class="lk-h">在庫</span>' : ''}`;
          c.steps.forEach((s, i) => {
            const shown = i < step, cur = i === step - 1;
            const cell = (txt, who) => {
              if (!shown) return '<span class="lk-c is-future"></span>';
              const wait = s.w && s.w.includes(who);
              return `<span class="lk-c ${txt ? '' : 'is-idle'} ${wait ? 'is-wait' : ''} ${cur ? 'is-cur' : ''}">${txt || ''}</span>`;
            };
            h += `<span class="lk-t ${cur ? 'is-cur' : ''}">${i + 1}</span>${cell(s.t1, 'T1')}${cell(s.t2, 'T2')}`;
            if (c.db) h += `<span class="lk-c lk-db ${shown ? '' : 'is-future'} ${shown && s.bad ? 'is-bad' : ''} ${shown && s.good ? 'is-good' : ''} ${cur ? 'is-cur' : ''}">${shown ? s.db : ''}</span>`;
          });
          const tm = el.querySelector('.lk-time');
          tm.classList.toggle('is-db', !!c.db);
          tm.classList.toggle('is-dead', !!(now && now.dead));
          tm.innerHTML = h;

          // ロックの状態(データごとに、持っているトランザクションと、待っているトランザクション)
          let L = `<p class="lk-cap">ロックの状態${now ? `(時刻${step}のあと)` : ''}</p>`;
          if (sc === 'none') L += '<p class="lk-none">ロックをかけていません</p>';
          else {
            c.items.forEach((it) => {
              const [hold, wait] = (now && now.lk && now.lk[it]) || [[], []];
              L += `<p class="lk-item"><b>${it}</b>`
                + (hold.length ? hold.map(([t, k]) => `<span class="lk-chip ${k === X ? 'is-x' : 'is-s'}">${t} ${k}ロック</span>`).join('') : '<span class="lk-free">ロックなし</span>')
                + (wait.length ? `<span class="lk-wq">待ち: ${wait.map(([t, k]) => `${t}(${k})`).join('・')}</span>` : '') + '</p>';
            });
          }
          if (now && now.dead) L += '<p class="lk-dead">T1 は T2 を、T2 は T1 を待っている(お互いに待ち合い)</p>';
          el.querySelector('.lk-locks').innerHTML = L;

          const msg = el.querySelector('.hx-msg');
          msg.classList.remove('is-ok', 'is-ng');
          if (!step) msg.innerHTML = '「進む ▶」で、時刻を1つずつ進めよう。T1 と T2 の操作と、ロックの状態が変わっていきます。';
          else if (step < n) msg.innerHTML = now.m;
          else {
            msg.classList.add(c.end[0] === 'ok' ? 'is-ok' : 'is-ng');
            msg.innerHTML = c.end[1];
          }
        }

        el.onclick = (ev) => {
          const s = ev.target.closest('[data-sc]');
          const go = ev.target.closest('[data-go]');
          if (s) { sc = s.dataset.sc; step = 0; } else if (go) {
            const n = SC[sc].steps.length;
            step = go.dataset.go === 'reset' ? 0 : go.dataset.go === 'back' ? Math.max(0, step - 1) : Math.min(n, step + 1);
          } else return;
          paint();
        };
        paint();
      },
    },

    // ---- パケットフィルタリング: 届いた通信を、ルールの上から順に照合し、最初に一致したルールで通すか止めるかを決める ----
    firewall: {
      render(el, set = {}) {
        const NAME = { any: '任意', out: '外部', lan: '内部LAN', web: 'Webサーバ', mail: 'メールサーバ', dmz: 'DMZ' };
        const PORT = { any: '任意', 443: '443(HTTPS)', 25: '25(SMTP)', 22: '22(SSH)' };
        const inDmz = (h) => h === 'web' || h === 'mail';
        const BASE = [
          { src: 'any', dst: 'web', port: 443, ok: true },
          { src: 'any', dst: 'mail', port: 25, ok: true },
          { src: 'lan', dst: 'any', port: 443, ok: true },
          { src: 'any', dst: 'dmz', port: 'any', ok: false },
        ];
        // 試す通信。note = 結果の説明(順番を入れ替えて結果が変わるものは swap に)
        const PK = [
          { src: 'out', dst: 'web', port: 443, b: '外部 → Webサーバ', s: '443番・Webを見る',
            note: 'Webサーバの443番(HTTPS)は、だれでもWebページを見られるように開けてあります。' },
          { src: 'out', dst: 'web', port: 22, b: '外部 → Webサーバ', s: '22番・SSHで管理',
            note: 'ルール1はポートが違うので一致しません。外部から管理用の通信(SSH)が入ってこないように、DMZ宛てのそれ以外の通信は、最後のルールでまとめて止めています。' },
          { src: 'out', dst: 'mail', port: 25, b: '外部 → メールサーバ', s: '25番・メールを届ける',
            note: 'メールを受け取るため、メールサーバの25番(SMTP)は開けてあります。' },
          { src: 'lan', dst: 'out', port: 443, b: '内部LAN → 外部', s: '443番・Webを見る',
            note: '内部LANから外部のWebを見る通信は、ルール3で許可しています。' },
          { src: 'out', dst: 'lan', port: 443, b: '外部 → 内部LAN', s: '443番・内部へ直接',
            note: '外部から内部LANへ直接入る通信は、許可するルールがないので止まります。許可していない通信は通さないのが基本です。' },
          { src: 'web', dst: 'lan', port: 443, b: 'Webサーバ → 内部LAN', s: '443番・内部へ入る',
            note: 'Webサーバから内部LANへの通信も止まります。公開しているサーバが乗っ取られても、内部LANには入られないようにするのが、DMZを分けるねらいです。' },
        ];
        let p = num(set.p, 0, PK.length - 1, 0), swapped = Boolean(set.swap);
        const rules = () => (swapped ? [BASE[3], BASE[1], BASE[2], BASE[0]] : BASE);
        // ルールに一致しない理由(一致すれば空文字)
        function why(r, k) {
          if (r.src !== 'any' && r.src !== k.src) return '送信元が違う';
          if (r.dst !== 'any' && r.dst !== k.dst && !(r.dst === 'dmz' && inDmz(k.dst))) return '宛先が違う';
          if (r.port !== 'any' && r.port !== k.port) return 'ポートが違う';
          return '';
        }

        el.innerHTML = `
          <p class="widget-title">パケットフィルタリング: 届いた通信を、ルールの上から順に照らし合わせて、通すか止めるかを決めよう</p>
          <p class="widget-note fw-premise">DMZ には、外部に公開する Webサーバとメールサーバがあります。ルールは番号の小さい順に調べ、最初に一致したルールで「許可(通す)」か「拒否(止める)」かが決まります。</p>
          <p class="w-row-label">届いた通信を選ぶ</p>
          <div class="hx-tabs is-grid fw-picks">${PK.map((k, i) => `<button type="button" class="hx-tab" data-p="${i}"><b>${k.b}</b><small>${k.s}</small></button>`).join('')}</div>
          <p class="fw-pkt"></p>
          <p class="w-row-label">ルールの順番</p>
          <div class="hx-tabs is-grid fw-order">
            <button type="button" class="hx-tab" data-o="0">元のまま</button>
            <button type="button" class="hx-tab" data-o="1">1と4を入れ替える</button>
          </div>
          <ol class="fw-rules"></ol>
          <p class="hx-msg" aria-live="polite"></p>`;

        function paint() {
          const k = PK[p];
          const R = rules();
          el.querySelectorAll('[data-p]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.p) === p)));
          el.querySelectorAll('[data-o]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.o === '1') === swapped)));

          // 上から順に照合し、最初に一致したところで止める
          let hit = -1;
          const lines = R.map((r, i) => {
            if (hit >= 0) return { r, st: 'skip' };
            const w = why(r, k);
            if (!w) { hit = i; return { r, st: 'hit' }; }
            return { r, st: 'miss', w };
          });
          const ok = hit >= 0 && R[hit].ok;
          el.querySelector('.fw-pkt').innerHTML = `<span>送信元 <b>${NAME[k.src]}</b></span><span>宛先 <b>${NAME[k.dst]}</b></span><span>ポート <b>${PORT[k.port]}</b></span>`
            + `<span class="fw-res ${ok ? 'is-allow' : 'is-deny'}">${ok ? '許可' : '拒否'}</span>`;
          el.querySelector('.fw-rules').innerHTML = lines.map(({ r, st, w }, i) => `
            <li class="fw-rule is-${st} ${swapped && (i === 0 || i === 3) ? 'is-moved' : ''}">
              <span class="fw-no">${i + 1}</span>
              <span class="fw-cond"><span>${NAME[r.src]} → ${NAME[r.dst]}</span><span class="fw-port">ポート ${PORT[r.port]}</span></span>
              <span class="fw-act ${r.ok ? 'is-allow' : 'is-deny'}">${r.ok ? '許可' : '拒否'}</span>
              <span class="fw-why">${st === 'hit' ? `◯ 一致 → ${r.ok ? '許可' : '拒否'}` : st === 'miss' ? `× ${w}` : '(調べない)'}</span>
            </li>`).join('')
            + `<li class="fw-rule is-default ${hit < 0 ? 'is-hit' : 'is-skip'}">
              <span class="fw-no"></span>
              <span class="fw-cond"><span>どのルールにも一致しない</span></span>
              <span class="fw-act is-deny">拒否</span>
              <span class="fw-why">${hit < 0 ? '◯ ここで拒否' : '(調べない)'}</span>
            </li>`;

          const msg = el.querySelector('.hx-msg');
          msg.classList.remove('is-ok', 'is-ng');
          let t = hit >= 0 ? `ルール${hit + 1}に一致したので、<b>${ok ? '許可' : '拒否'}</b>です。` : 'どのルールにも一致しないので、最後の「どのルールにも一致しない → 拒否」で<b>拒否</b>です。';
          const changed = swapped && ok !== (why(BASE[0], k) === '' || why(BASE[1], k) === '' || why(BASE[2], k) === '');
          if (changed) {
            msg.classList.add('is-ng');
            t += '<b>順番を入れ替えたので、先に「DMZ宛ては拒否」のルール1に一致して、止まってしまいました。</b>その下にある許可のルールは調べられません。ルールは上から順に照合し、最初に一致したもので決まるので、細かい許可を上に、広く止めるルールを下に書きます。';
          } else if (swapped && hit === 0) {
            t += '順番を入れ替えても結果は同じ拒否ですが、今度は先頭のルール1で決まりました。';
          } else {
            if (ok) msg.classList.add('is-ok');
            t += k.note;
          }
          msg.innerHTML = t;
        }

        el.onclick = (ev) => {
          const b = ev.target.closest('[data-p]');
          const o = ev.target.closest('[data-o]');
          if (b) p = Number(b.dataset.p); else if (o) swapped = o.dataset.o === '1'; else return;
          paint();
        };
        paint();
      },
    },

    // ---- 損益分岐点: 固定費・変動費率・売上高を変えて、グラフと式で利益を確かめる ----
    breakeven: {
      render(el, set = {}) {
        // 固定費・変動費率(%)・売上高。k は金額の大きさ(1 なら、固定費 100〜500・売上高 0〜2,000 の範囲で動かせる)
        const k = set.k || 1;
        const unit = set.unit || '万円';
        let F = set.F || 300, V = set.V || 60, S = set.S != null ? set.S : 1000;
        const MAX = 2000 * k;
        const VMAX = Math.max(70, V);
        // 刻み: ふだんは s。はじめの数値 v がその目もりに乗らないときは、乗るところまで細かくする(つまみの位置と表示がずれないように)
        const step = (v, s) => [1, 2, 4, 5, 10, 20, 25, 50, 100].map((d) => s / d).find((x) => Number.isInteger(x) && v % x === 0) || 1;
        const lim = {
          F: `min="${Math.min(100 * k, F)}" max="${Math.min(500, 20 * (100 - VMAX)) * k}" step="${step(F, 50 * k)}"`, // 損益分岐点が、グラフからはみ出さない範囲
          V: `min="20" max="${VMAX}" step="${step(V, 10)}"`,
          S: `min="0" max="${MAX}" step="${step(S, k === 1 ? 100 : 50 * k)}"`,
        };
        const X0 = 44, X1 = 296, Y0 = 196, Y1 = 22; // グラフを描く範囲(viewBox の座標)
        const px = (x) => X0 + (x / MAX) * (X1 - X0);
        const py = (y) => Y0 - (y / MAX) * (Y0 - Y1);
        const fmt = (n) => Math.round(n).toLocaleString('ja-JP');
        const dec = (pc) => String(pc / 100); // 60 → 0.6

        el.innerHTML = `
          <p class="widget-title">損益分岐点: 固定費と変動費率を変えて、利益がちょうど0になる売上高を見つけよう</p>
          <div class="be-ctl">
            <label class="be-row"><span>固定費</span><input type="range" ${lim.F} value="${F}" data-k="F"><b data-out="F"></b></label>
            <label class="be-row"><span>変動費率</span><input type="range" ${lim.V} value="${V}" data-k="V"><b data-out="V"></b></label>
            <label class="be-row"><span>売上高</span><input type="range" ${lim.S} value="${S}" data-k="S"><b data-out="S"></b></label>
          </div>
          <svg class="hx-svg be-svg" viewBox="0 0 320 236" role="img" aria-label="売上高と総費用のグラフ"></svg>
          <p class="be-legend"><span><i class="be-k is-sales"></i>売上高</span><span><i class="be-k is-cost"></i>総費用(固定費 + 変動費)</span><span><i class="be-k is-fixed"></i>固定費</span><span><i class="be-k is-pt"></i>損益分岐点</span><span><i class="be-k is-area"></i>損失・利益</span></p>
          <div class="be-calc"></div>
          <p class="hx-msg" aria-live="polite"></p>
          <p class="widget-note">固定費を下げるか、変動費率を下げる(限界利益率を上げる)と、損益分岐点が下がって(グラフの<span class="be-dot">●</span>が左下へ動いて)、少ない売上高でも黒字になります。</p>`;

        function paint() {
          const m = 100 - V; // 限界利益率(%)
          const be = (F * 100) / m; // 損益分岐点売上高
          const cost = (x) => F + (V / 100) * x;
          const vc = (S * V) / 100; // 変動費
          const pr = S - vc - F; // 利益
          const beTxt = Number.isInteger(be) ? `${fmt(be)}${unit}` : `約${fmt(be)}${unit}`;
          el.querySelector('[data-out="F"]').textContent = `${fmt(F)}${unit}`;
          el.querySelector('[data-out="V"]').textContent = `${dec(V)}(${V}%)`;
          el.querySelector('[data-out="S"]').textContent = `${fmt(S)}${unit}`;

          let s = '';
          [0, 0.25, 0.5, 0.75, 1].map((r) => r * MAX).forEach((x) => {
            s += `<line class="be-grid" x1="${px(x)}" y1="${Y1}" x2="${px(x)}" y2="${Y0}"/><text x="${px(x)}" y="${Y0 + 15}" text-anchor="middle">${fmt(x)}</text>`;
          });
          [MAX / 2, MAX].forEach((y) => {
            s += `<line class="be-grid" x1="${X0}" y1="${py(y)}" x2="${X1}" y2="${py(y)}"/><text x="${X0 - 5}" y="${py(y) + 4}" text-anchor="end">${fmt(y)}</text>`;
          });
          s += `<line class="be-axis" x1="${X0}" y1="${Y0}" x2="${X1}" y2="${Y0}"/><line class="be-axis" x1="${X0}" y1="${Y0}" x2="${X0}" y2="${Y1}"/>`;
          s += `<text x="${X0 + 4}" y="14">金額(${unit})</text><text x="${X1}" y="${Y0 + 33}" text-anchor="end">売上高(${unit})</text>`;
          // 損失(損益分岐点より左)と利益(右)の部分
          s += `<polygon class="be-loss" points="${px(0)},${py(0)} ${px(0)},${py(F)} ${px(be)},${py(be)}"/>`;
          s += `<polygon class="be-profit" points="${px(be)},${py(be)} ${px(MAX)},${py(MAX)} ${px(MAX)},${py(cost(MAX))}"/>`;
          s += `<line class="be-fixed" x1="${px(0)}" y1="${py(F)}" x2="${px(MAX)}" y2="${py(F)}"/>`;
          s += `<line class="be-cost" x1="${px(0)}" y1="${py(F)}" x2="${px(MAX)}" y2="${py(cost(MAX))}"/>`;
          s += `<line class="be-sales" x1="${px(0)}" y1="${py(0)}" x2="${px(MAX)}" y2="${py(MAX)}"/>`;
          // いまの売上高: 売上高の線と総費用の線の差が、利益(緑)か損失(赤)
          s += `<line class="be-now" x1="${px(S)}" y1="${Y0}" x2="${px(S)}" y2="${Y1}"/>`;
          if (pr) s += `<line class="be-gap ${pr > 0 ? 'is-profit' : 'is-loss'}" x1="${px(S)}" y1="${py(S)}" x2="${px(S)}" y2="${py(cost(S))}"/>`;
          s += `<circle class="be-pt" cx="${px(be)}" cy="${py(be)}" r="5.5"/>`;
          el.querySelector('.be-svg').innerHTML = s;

          const sign = (n) => (n < 0 ? `−${fmt(-n)}` : fmt(n));
          el.querySelector('.be-calc').innerHTML = `
            <p class="be-line"><span class="be-l">限界利益率</span><span>1 − 変動費率 = 1 − ${dec(V)} = <b>${dec(m)}</b></span></p>
            <p class="be-line"><span class="be-l">損益分岐点売上高</span><span>固定費 ÷ 限界利益率 = ${fmt(F)} ÷ ${dec(m)} = <b>${beTxt}</b></span></p>
            <p class="be-line"><span class="be-l">変動費</span><span>売上高 × 変動費率 = ${fmt(S)} × ${dec(V)} = <b>${fmt(vc)}${unit}</b></span></p>
            <p class="be-line"><span class="be-l">利益</span><span>売上高 − 変動費 − 固定費 = ${fmt(S)} − ${fmt(vc)} − ${fmt(F)} = <b class="${pr > 0 ? 'is-profit' : pr < 0 ? 'is-loss' : ''}">${sign(pr)}${unit}</b></span></p>`;

          const msg = el.querySelector('.hx-msg');
          msg.classList.remove('is-ok', 'is-ng');
          if (pr > 0) {
            msg.classList.add('is-ok');
            msg.innerHTML = `<b>黒字です(利益 ${fmt(pr)}${unit})。</b>売上高が損益分岐点(${beTxt})を上回っています。売上高から変動費を引いた限界利益(${fmt(S - vc)}${unit})で固定費(${fmt(F)}${unit})をまかない、残りが利益になります。`;
          } else if (pr < 0) {
            msg.classList.add('is-ng');
            msg.innerHTML = `<b>赤字です(損失 ${fmt(-pr)}${unit})。</b>売上高が損益分岐点(${beTxt})に届かず、限界利益(${fmt(S - vc)}${unit})では固定費(${fmt(F)}${unit})をまかなえません。`;
          } else {
            msg.innerHTML = `<b>ちょうど損益分岐点です(利益 0円)。</b>限界利益(${fmt(S - vc)}${unit})と固定費(${fmt(F)}${unit})が同じ額です。`;
          }
        }

        el.oninput = (ev) => {
          const which = ev.target.dataset && ev.target.dataset.k;
          if (!which) return;
          const v = Number(ev.target.value);
          if (which === 'F') F = v; else if (which === 'V') V = v; else S = v;
          paint();
        };
        paint();
      },
    },
  };

  function html(id) {
    if (!REG[id]) return '';
    return `<div class="widget" data-widget="${id}">
      <span class="widget-tag">さわって学ぶ</span>
      <div class="widget-body"></div>
    </div>`;
  }

  // ボタンを押すと中身を書き直す部品でも、キーボードの位置(フォーカス)がボタンに残るようにする。
  // 残さないと、続けて Enter を押したときに、部品の外(「次の問題へ」など)が動いてしまう
  function keepFocus(body) {
    const buttons = () => [...body.querySelectorAll('button')];
    let at = -1;
    body.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      at = b && b === document.activeElement ? buttons().indexOf(b) : -1;
    }, true);
    body.addEventListener('click', () => {
      if (at < 0) return;
      const now = document.activeElement;
      if (body.contains(now) && !now.disabled) return;
      const again = buttons()[at];
      if (again && !again.disabled) again.focus({ preventScroll: true });
      else { body.tabIndex = -1; body.focus({ preventScroll: true }); } // 最後まで進めて、押したボタンが使えなくなったとき
    });
  }

  // スライダーの左側を塗る: いまの値の位置(%)を --p に入れる(見た目は style.css)。
  // ボタンで値が変わることもあるので、操作のたびに部品の中の全部を合わせる
  function fillRanges(body) {
    const fill = () => body.querySelectorAll('input[type="range"]').forEach((r) => {
      r.style.setProperty('--p', `${((r.value - r.min) / (r.max - r.min)) * 100}%`);
    });
    fill();
    ['input', 'click'].forEach((type) => body.addEventListener(type, fill));
  }

  // 部品を1つ描く。set は、はじめの数値(問題のあとに開くときに渡す)
  function mount(body, id, set) {
    if (!REG[id]) return false;
    REG[id].render(body, set || {});
    keepFocus(body);
    fillRanges(body);
    return true;
  }

  function init(root) {
    root.querySelectorAll('[data-widget]').forEach((w) => mount(w.querySelector('.widget-body'), w.dataset.widget));
  }

  return { html, init, mount, ids: Object.keys(REG) };
})();
