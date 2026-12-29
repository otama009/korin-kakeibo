(function () {
  const { CATEGORIES, byId, ICONS, isIncome } = KKategori;
  const { parse, normalize, toISO, fromISO } = KParser;
  const { sanitize, newId, createStore } = KStore;
  const { korin, getLook, setLook, cleanLook, getSound, setSound, getVoice, setVoice, play, meow, meows } = KKorin;
  const { search, getPeriod, summarize, calendar, compareMonth, monthChoices, yen, sum } = KStats;
  const { letter } = KLetter;
  const receipt = KReceipt;
  const $ = (id) => document.getElementById(id);
  const today = () => toISO(new Date());

  // ---- 保存 ----
  let data = sanitize({}), ready = false;
  let calOffset = 0, calDate = today(), tab = 'record';
  let mode = 'month', offset = 0, cmpMonth = null, sheet = null, justAdded = [], editing = null;
  const STATUS = {
    loading: '記録を読み込んでいます…', saving: '保存しています…', ready: '',
    slow: '記録をまだ読み込めません。通信状況を確認してください。つながると自動で表示されます。',
    error: 'まだ保存できていません。この画面を閉じずにお待ちください。自動でやり直します。',
    off: '記録の保存先に接続できません。Claudeにログインしてから、このページを開き直してください。',
  };
  const store = createStore({
    onData(next) {
      if (JSON.stringify(next) === JSON.stringify(data)) return;
      data = next; render();
    },
    onStatus(s) {
      if (s === 'error' && !store.cloud) { message('保存できませんでした。ブラウザの保存容量や設定を確認してください。', true); return; }
      if (s === 'ready' || s === 'saving' || s === 'error') ready = true;
      if (s === 'off') ready = false;
      $('sync').textContent = store.cloud && s === 'ready' ? '保存済み' : STATUS[s];
      $('sync').classList.toggle('error', ['slow', 'error', 'off'].includes(s));
      $('record').disabled = !ready;
    },
  });
  const save = () => { data = sanitize(data); return store.save(data); };

  // 公開ページでは confirm() が使えないので、自前のダイアログで確認する
  function ask(text, okLabel) {
    return new Promise((done) => {
      const d = $('ask'); let ok = false;
      $('ask-text').textContent = text; $('ask-ok').textContent = okLabel;
      $('ask-ok').onclick = () => { ok = true; d.close(); };
      d.onclose = () => done(ok);
      d.showModal();
    });
  }

  // ---- 部品 ----
  function el(tag, props = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'class') n.className = v;
      else if (v !== undefined && v !== null) n.setAttribute(k, v);
    }
    n.append(...kids.filter((x) => x !== null && x !== undefined));
    return n;
  }
  function svg(tag, attrs = {}, text) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (text !== undefined) n.textContent = text;
    return n;
  }
  const color = (id) => `var(--c-${id})`;
  const dot = (id) => { const d = el('span', { class: 'dot' }); d.style.background = color(id); return d; };
  const pct = (x) => (x > 0 && x < 0.01 ? '<1%' : `${Math.round(x * 100)}%`);
  const dayName = (iso) => { const d = fromISO(iso); return `${d.getMonth() + 1}月${d.getDate()}日(${'日月火水木金土'[d.getDay()]})`; };

  function message(text, isError) { $('entry-msg').textContent = text; $('entry-msg').className = 'msg' + (isError ? ' error' : ''); }

  function showTip(target, text) {
    const t = $('tip'); t.textContent = text; t.hidden = false;
    const r = target.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
    t.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    t.style.top = Math.max(8, r.top - h - 6) + 'px';
  }
  const hideTip = () => { $('tip').hidden = true; };

  function categorySelect(e) {
    const s = el('select', { class: 'cat', 'aria-label': `${e.memo || '支出'}のカテゴリ`, onchange: () => setCategory(e.id, s.value) });
    s.append(...categoryOptions()); s.value = e.category;
    return s;
  }
  function categoryOptions() {
    return [['支出', (c) => !c.income], ['収入', (c) => c.income]].map(([label, f]) =>
      el('optgroup', { label }, ...CATEGORIES.filter(f).map((c) => new Option(c.name, c.id))));
  }
  function icon(id) {
    const g = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    g.append(svg('path', { d: ICONS[id] }));
    const box = el('span', { class: 'cat-icon' }, g); box.style.background = color(id);
    return box;
  }
  // 収入は + と緑、支出は - で示す
  const signed = (e) => el('span', { class: 'num amt' + (isIncome(e) ? ' down' : '') }, (isIncome(e) ? '+' : '') + yen(e.amount));

  // ---- 操作 ----
  const find = (id) => data.entries.find((e) => e.id === id);
  function learn(memo, category) {
    const k = normalize(memo);
    if (k) Object.defineProperty(data.learned, k, { value: category, enumerable: true, configurable: true, writable: true });
  }
  function setCategory(id, category) {
    const e = find(id); if (!e) return;
    e.category = category; learn(e.memo, category); save(); render();
    if (e.memo) message(`「${e.memo}」は次から${byId[category].name}に振り分けます。`);
  }
  function remove(ids) {
    data.entries = data.entries.filter((e) => !ids.includes(e.id));
    justAdded = justAdded.filter((id) => !ids.includes(id));
    save(); render();
  }
  function add(text) {
    if (!ready) { message('記録を読み込んでいます。少し待ってからもう一度押してください。', true); return false; }
    const note = $('entry-note').value.trim();
    const items = parse(text, { learned: data.learned, note });
    if (!items.length) { message('金額が見つかりませんでした。「ランチ 850円」のように入力してください。', true); return false; }
    record(items.map((i) => ({ note, ...i })));
    return true;
  }
  // tail: 記録した件数のあとに続ける案内
  function record(items, tail = 'カテゴリが違うときはここで直せます。') {
    const added = items.map((i) => ({ id: newId(), waste: false, note: '', ...i }));
    data.entries.push(...added);
    justAdded = added.map((e) => e.id);
    const part = (name, list) => (list.length ? [`${name}${list.length}件 ${yen(sum(list))}`] : []);
    if (save()) message(`${[...part('支出', added.filter((e) => !isIncome(e))), ...part('収入', added.filter(isIncome))].join('、')}を記録しました。${added.some((e) => e.waste) ? 'コンビニの出費には「無駄かも」の印をつけました。' : ''}${tail && '\n'}${tail}`);
    $('entry-note').value = '';
    cheer(added);
    if (!store.cloud) navigator.storage?.persist?.().catch(() => {}); // 端末の空きが減っても記録が消されにくくなるよう頼む
    render();
  }

  // ---- 画面の配置 ----
  const BLOCKS = { greet: 'こりんのあいさつ', entry: '支出・収入を記録', period: '週・月の切り替え', totals: '使った金額', donut: 'カテゴリ別の割合',
    insights: '見直しポイント', list: '明細', compare: '月をくらべる', days: '日ごとの支出' };
  const DEFAULT_LAYOUT = Object.keys(BLOCKS);
  const arrange = KArrange.createArrange({
    root: $('view-record'), labels: BLOCKS,
    canStart: () => ready && tab === 'record',
    onStart: () => { hideTip(); $('arrange-bar').hidden = false; },
    onChange: (layout) => { data.layout = layout; save(); },
    onEnd: () => { $('arrange-bar').hidden = true; greetKey = ''; render(); },
  });
  $('arrange-done').addEventListener('click', () => arrange.stop());
  $('arrange-reset').addEventListener('click', () => { data.layout = []; save(); arrange.apply(DEFAULT_LAYOUT); });
  $('arrange-open').addEventListener('click', () => { $('settings').close(); if (tab !== 'record') { location.hash = 'input'; showTab('record'); } if (arrange.start()) scrollTo(0, 0); });

  // ---- 描画 ----
  // 端末に保存するページで、まだ記録がない人にだけ出す
  const renderWelcome = () => { $('welcome').hidden = store.cloud || !ready || data.entries.length > 0; };
  function render() {
    hideTip();
    renderWelcome();
    if ($('sheet').open) renderSheet();
    if ($('search').open) renderSearch();
    if (tab === 'calendar') { renderCalendar(); return; }
    if (arrange.isActive()) return; // 並べ替え中は描き直さない(終わったときにまとめて描く)
    arrange.apply(data.layout.length ? data.layout : DEFAULT_LAYOUT);
    const s = summarize(data.entries, mode, offset, today(), data.budget);
    renderGreet(); renderAdded(); renderPeriod(s); renderTotals(s); renderDonut(s); renderInsights(s); renderCompare(s); renderBars(s); renderList(s);
  }

  // ---- こりん ----
  const talk = (mood, text, size, pose) => [korin(mood, size, pose), el('p', { class: 'bubble' }, text)];
  const talkBox = (...args) => el('div', { class: 'talk' }, ...talk(...args));

  // 姿は、そのときの状況に合わせて決める(ポーズの一覧は js/korin.js)
  let recorded = false; // 開いてから記録したか。記録したあとは、あいさつの代わりに件数を伝える
  let cheering = null, cheerTimer = 0, greetKey = '';
  function cheer(added) {
    const out = added.filter((e) => !isIncome(e)), got = added.filter(isIncome);
    const text = !out.length ? `${yen(sum(got))}入ったにゃ!やったにゃ〜` : !got.length ? `${yen(sum(out))}、記録したにゃ!えらいにゃ〜` : `${added.length}件まとめて記録したにゃ!えらいにゃ〜`;
    cheering = { text, key: added[0].id, pose: out.length ? 'stand' : 'wave' };
    recorded = true;
    clearTimeout(cheerTimer);
    cheerTimer = setTimeout(() => { cheering = null; if (tab === 'record') renderGreet(); }, 6000);
    play();
  }
  // 開いたときのあいさつ。[セリフ, ポーズ]
  function greeting(h, n) {
    const done = `今日は${n}件記録してあるにゃ`;
    if (h >= 4 && h < 11) return [`おはようにゃ!${n ? done : '今日もいい日にするにゃ〜'}`, 'wave'];
    if (h >= 11 && h < 17) return [`こんにちにゃ!${n ? done : '今日のお買いもの、おしえてにゃ'}`, 'side'];
    if (h >= 17 && h < 22) return [`おかえりにゃ、おつかれさま!${n ? done : '今日はなに買ったにゃ?'}`, 'peek'];
    return [`今日もおつかれさまにゃ…${n ? 'ゆっくり休むにゃ' : '寝る前に、記録するにゃ?'}`, 'sleep'];
  }
  function renderGreet() {
    if (arrange.isActive()) return;
    const n = data.entries.filter((e) => e.date === today()).length;
    const [text, pose] = cheering ? [cheering.text, cheering.pose]
      : recorded && n ? [`今日は${n}件記録したにゃ。ほかにもあるかにゃ?`, n >= 3 ? 'coin' : 'sit']
      : greeting(new Date().getHours(), n);
    const key = (cheering?.key || '') + pose + text;
    if (key === greetKey) return; // 同じ内容なら描き直さず、鈴の動きを途切れさせない
    greetKey = key;
    $('greet').replaceChildren(...talk(cheering ? 'happy' : 'normal', text, pose === 'sleep' ? 132 : 100, pose));
    $('greet').classList.toggle('ring', !!cheering);
    if (cheering) $('greet').append(el('span', { class: 'rin', 'aria-hidden': 'true' }, 'りんっ♪'));
  }
  function adviceTalk(s) {
    const kinds = s.insights.map((i) => i.kind);
    if (!s.current.length) return ['normal', '記録がたまったら、見直しのヒントを出すにゃ', 'loaf'];
    if (kinds.includes('bad')) return ['worry', '予算をこえちゃったにゃ…。ここから見直すにゃ', 'stand'];
    if (kinds.includes('warn')) return ['worry', 'ここ、ちょっと見直せそうにゃ', 'sit'];
    if (kinds.includes('good')) return ['happy', 'いい調子にゃ!このままいくにゃ〜', 'wave'];
    return ['normal', '今のところ、気になる出費はないにゃ', 'loaf'];
  }

  function renderAdded() {
    const items = justAdded.map(find).filter(Boolean);
    $('just-added').replaceChildren(...items.map((e) => el('li', { class: 'row' }, dot(e.category),
      el('span', { class: 'grow' }, `${e.memo || '(内容なし)'} `, el('span', { class: 'sub' }, e.date === today() ? '今日' : dayName(e.date)), noteOf(e)),
      signed(e), categorySelect(e),
      el('span', { class: 'btns' }, el('button', { type: 'button', onclick: () => openEdit(e) }, '直す'), ' ', el('button', { type: 'button', onclick: () => { remove([e.id]); message('記録を取り消しました。'); } }, '取り消す')))));
    if (items.length > 1) $('just-added').append(el('li', {}, el('button', { type: 'button', onclick: () => { remove(items.map((e) => e.id)); message(`${items.length}件の記録を取り消しました。`); } }, `この${items.length}件をまとめて取り消す`)));
  }

  function renderPeriod(s) {
    document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === mode));
    const a = fromISO(s.period.start), b = fromISO(s.period.end);
    $('period-label').textContent = mode === 'month' ? `${a.getFullYear()}年${a.getMonth() + 1}月`
      : `${a.getMonth() + 1}/${a.getDate()} 〜 ${b.getMonth() + 1}/${b.getDate()}`;
    $('next').disabled = offset >= 0;
  }

  function renderTotals(s) {
    const kids = [];
    let delta = null;
    if (s.hasPrev) {
      const d = s.total - s.prevTotal, prev = `${mode === 'month' ? '前の月' : '前の週'}${s.inProgress ? 'の同じ時期' : ''}`;
      delta = d === 0 ? el('span', { class: 'sub' }, `${prev}と同じ`)
        : el('span', { class: 'sub' }, `${prev}より `, el('strong', { class: d > 0 ? 'up' : 'down' }, `${d > 0 ? '▲' : '▼'} ${yen(Math.abs(d))} ${d > 0 ? '多い' : '少ない'}`));
    }
    const open = (title, pick) => ({ type: 'button', class: 'stat', 'aria-haspopup': 'dialog', onclick: () => openSheet(title, pick) });
    const head = (t) => el('span', { class: 'sub' }, t, el('span', { class: 'more', 'aria-hidden': 'true' }, ' ›'));
    kids.push(el('button', open('使った金額', (e) => !isIncome(e)), head('使った金額'), el('span', { class: 'hero' }, yen(s.total)), delta));
    kids.push(el('button', open('無駄だったかも', (e) => e.waste && !isIncome(e)), head('無駄だったかも'), el('b', {}, yen(s.wasteTotal)), el('span', { class: 'sub' }, `${s.wasteCount}件`)));
    if (s.income) {
      const net = s.income - s.total;
      kids.push(el('button', open('収入', isIncome), head('収入'), el('b', {}, yen(s.income)), el('span', { class: 'sub' }, `差し引き ${net < 0 ? '-' : '+'}${yen(Math.abs(net))}`)));
    }
    if (mode === 'month' && data.budget) {
      const r = s.total / data.budget, fill = el('i');
      fill.style.width = Math.min(100, r * 100) + '%';
      kids.push(el('div', { class: 'meter' }, el('span', { class: 'sub' }, '予算'),
        el('div', { class: 'track' + (r > 1 ? ' over' : ''), role: 'img', 'aria-label': `予算の${pct(r)}を使用` }, fill),
        el('span', { class: 'sub' }, `${yen(data.budget)}の${pct(r)}${r > 1 ? '(超過)' : ''}`)));
    }
    $('totals').replaceChildren(...kids);
  }

  function ring(a0, a1, R, r) {
    const pt = (a, q) => `${(110 + q * Math.sin(a)).toFixed(3)} ${(110 - q * Math.cos(a)).toFixed(3)}`;
    if (a1 - a0 > Math.PI * 2 - 1e-6) {
      const circle = (q, f) => `M${pt(0, q)}A${q} ${q} 0 1 ${f} ${pt(Math.PI, q)}A${q} ${q} 0 1 ${f} ${pt(0, q)}Z`;
      return circle(R, 1) + circle(r, 0);
    }
    const big = a1 - a0 > Math.PI ? 1 : 0;
    return `M${pt(a0, R)}A${R} ${R} 0 ${big} 1 ${pt(a1, R)}L${pt(a1, r)}A${r} ${r} 0 ${big} 0 ${pt(a0, r)}Z`;
  }

  function renderDonut(s) {
    const box = $('donut-wrap');
    if (!s.categories.length) { box.replaceChildren(talkBox('normal', '上の欄に金額と内容を入れると、ここに円グラフが出るにゃ', 84, 'back')); return; }
    const wrap = el('div', { class: 'donut' });
    const g = svg('svg', { viewBox: '0 0 220 220', role: 'img', 'aria-label': 'カテゴリ別の割合: ' + s.categories.map((c) => `${c.name} ${pct(c.share)}`).join('、') });
    const center1 = svg('text', { x: 110, y: 102, 'font-size': 13 }), center2 = svg('text', { x: 110, y: 126, 'font-size': 20, 'font-weight': 600 });
    const marks = {};
    const focus = (id) => {
      const c = s.categories.find((x) => x.id === id);
      wrap.classList.toggle('dim', !!c);
      for (const [k, m] of Object.entries(marks)) m.classList.toggle('on', k === id);
      center1.textContent = c ? c.name : '合計';
      center2.textContent = yen(c ? c.amount : s.total);
      center2.setAttribute('font-size', center2.textContent.length > 10 ? 15 : 20);
      if (c && c.name.length > 8) center1.setAttribute('font-size', 11); else center1.setAttribute('font-size', 13);
    };
    const pick = (id) => openSheet(byId[id].name, (e) => e.category === id);
    let a = 0;
    const labels = [];
    for (const c of s.categories) {
      const a1 = a + c.share * Math.PI * 2;
      const p = svg('path', { d: ring(a, a1, 106, 66), class: 'slice' });
      p.style.fill = color(c.id);
      p.addEventListener('pointerenter', () => { focus(c.id); showTip(p, `${c.name}\n${yen(c.amount)}(${pct(c.share)}・${c.count}件)`); });
      p.addEventListener('pointerleave', () => { focus(null); hideTip(); });
      p.addEventListener('click', () => pick(c.id));
      marks[c.id] = p; g.append(p);
      if (c.share >= 0.08) {
        const mid = (a + a1) / 2;
        labels.push(svg('text', { x: 110 + 86 * Math.sin(mid), y: 114 - 86 * Math.cos(mid), class: 'pct' }, pct(c.share)));
      }
      a = a1;
    }
    g.append(...labels, center1, center2);
    const legend = el('ul', { class: 'legend' }, ...[...s.categories].sort((x, y) => y.amount - x.amount).map((c) =>
      el('li', {}, el('button', { type: 'button', 'aria-haspopup': 'dialog',
        onclick: () => pick(c.id), onpointerenter: () => focus(c.id), onpointerleave: () => focus(null), onfocus: () => focus(c.id), onblur: () => focus(null) },
        dot(c.id), el('span', {}, c.name), el('span', { class: 'num' }, yen(c.amount)), el('span', { class: 'num sub' }, pct(c.share)), el('span', { class: 'more', 'aria-hidden': 'true' }, '›')))));
    wrap.append(g, legend);
    box.replaceChildren(wrap);
    focus(null);
  }

  const MARK = { warn: '!', bad: '!', good: '✓', info: 'i' };
  const point = (i, mark = MARK[i.kind]) => el('li', {}, el('span', { class: `badge ${i.kind}`, 'aria-hidden': 'true' }, mark),
    i.open ? el('button', { type: 'button', class: 'point-open', 'aria-haspopup': 'dialog', onclick: () => openSheet(i.open.title, i.open.pick, calOffset) }, el('b', {}, i.title), el('span', { class: 'sub' }, i.body), el('span', { class: 'more' }, '一覧を見る ›'))
      : el('div', {}, el('b', {}, i.title), el('span', { class: 'sub' }, i.body)));

  function renderInsights(s) {
    const advice = adviceTalk(s);
    $('ins-talk').replaceChildren(...talk(advice[0], advice[1], 80, advice[2]));
    const kids = s.insights.map((i) => point(i));
    if (s.current.length && !s.wasteCount) kids.push(el('li', {}, el('span', { class: 'badge info', 'aria-hidden': 'true' }, 'i'),
      el('div', {}, el('b', {}, '振り返ってみましょう'), el('span', { class: 'sub' }, '明細で「無駄かも」を押すと、削れる金額がここに集計されます。'))));
    $('insights').replaceChildren(...kids);
  }

  const change = (d) => (d === 0 ? el('span', { class: 'sub' }, '変わらず')
    : el('strong', { class: 'num ' + (d > 0 ? 'up' : 'down') }, `${d > 0 ? '▲' : '▼'} ${yen(Math.abs(d))} ${d > 0 ? '増えた' : '減った'}`));

  function renderCompare(s) {
    const isMonth = mode === 'month', shown = s.period.start.slice(0, 7), prevMonth = s.prevPeriod.start.slice(0, 7);
    const monthName = (m, long) => { const [y, n] = m.split('-').map(Number); return long || y !== Number(shown.slice(0, 4)) ? `${y}年${n}月` : `${n}月`; };
    $('cmp-h').textContent = isMonth ? '月をくらべる' : '前の週とくらべる';

    let base = { ...s.prevPeriod, has: s.hasPrev, total: s.prevTotal, rows: s.compare }, picker = null;
    if (isMonth) {
      const months = monthChoices(data.entries, s);
      if (!months.includes(cmpMonth)) cmpMonth = null; // 選んでいなければ前の月
      const month = cmpMonth || prevMonth;
      base = compareMonth(data.entries, s, month, today());
      const select = el('select', { id: 'cmp-month', 'aria-label': 'くらべる相手の月', onchange: () => { cmpMonth = select.value; renderCompare(s); $('cmp-month').focus(); } },
        ...months.map((m) => new Option(monthName(m, true) + (m === prevMonth ? '(前の月)' : ''), m)));
      select.value = month;
      picker = el('div', { class: 'cmp-pick' }, select, el('span', {}, `と ${monthName(shown, true)}`));
    }
    const was = isMonth ? monthName(base.start.slice(0, 7)) : '前の週', cur = isMonth ? monthName(shown) : 'この週';
    const kids = picker ? [picker] : [];
    if (!base.has) {
      $('compare').replaceChildren(...kids, talkBox('normal', `${was}の${s.inProgress ? '同じ時期の' : ''}記録があると、ここでくらべられるにゃ`, 84, 'back'));
      return;
    }
    const md = (iso) => { const d = fromISO(iso); return `${d.getMonth() + 1}/${d.getDate()}`; };
    const max = Math.max(...base.rows.flatMap((c) => [c.now, c.was]));
    const bar = (label, v, fill) => {
      const b = el('i'); b.style.width = v ? Math.max(1, v / max * 100) + '%' : '0'; b.style.background = fill;
      return el('div', { class: 'cmp-bar' }, el('span', { class: 'sub' }, label), el('span', { class: 'cmp-track' }, b), el('span', { class: 'num' }, yen(v)));
    };
    $('compare').replaceChildren(...kids,
      el('div', { class: 'cmp-total' }, el('span', {}, '合計'), change(s.total - base.total), el('span', { class: 'sub' }, `${yen(base.total)} → ${yen(s.total)}`)),
      el('p', { class: 'sub cmp-range' }, `${was}は${md(base.start)}〜${md(base.end)}${s.inProgress ? '。今日と同じ時期までの分です' : ''}`),
      el('ul', { class: 'cmp-list' }, ...base.rows.map((c) => el('li', {},
        el('div', { class: 'cmp-head' }, dot(c.id), el('span', { class: 'grow' }, c.name), change(c.diff)),
        bar(was, c.was, 'var(--axis)'), bar(cur, c.now, color(c.id))))));
  }

  function niceStep(max) {
    const raw = max / 3, mag = 10 ** Math.floor(Math.log10(raw));
    return Math.max(1, [1, 2, 5, 10].find((m) => m * mag >= raw) * mag);
  }
  function renderBars(s) {
    const box = $('bars');
    if (!s.total) { box.replaceChildren(el('p', { class: 'empty' }, 'この期間の記録はまだありません。')); return; }
    const W = Math.max(280, box.clientWidth), H = 190, top = 10, bottom = 26;
    const max = Math.max(...s.days.map((d) => d.amount)), step = niceStep(max), ceil = Math.ceil(max / step) * step;
    const left = yen(ceil).length * 7 + 10;
    const y = (v) => top + (H - top - bottom) * (1 - v / ceil);
    const band = (W - left) / s.days.length, bw = Math.min(24, Math.max(3, band - Math.max(2, band * 0.3)));
    const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': '日ごとの支出の棒グラフ' });
    const back = [], front = [];
    for (let v = 0; v <= ceil; v += step) {
      front.push(svg('line', { x1: left, x2: W, y1: y(v), y2: y(v), class: v ? 'grid' : 'base' }));
      front.push(svg('text', { x: left - 8, y: y(v) + 4, 'text-anchor': 'end' }, yen(v)));
    }
    s.days.forEach((d, i) => {
      const x = left + band * i, dt = fromISO(d.date), n = dt.getDate();
      const hit = svg('rect', { x, y: top, width: band, height: H - top - bottom, class: 'hit', role: 'img', 'aria-label': `${dayName(d.date)} ${yen(d.amount)}`, ...(d.amount ? { tabindex: 0 } : {}) });
      const tip = () => showTip(hit, `${dayName(d.date)}\n${yen(d.amount)}`);
      hit.addEventListener('pointerenter', tip); hit.addEventListener('focus', tip);
      hit.addEventListener('pointerleave', hideTip); hit.addEventListener('blur', hideTip);
      back.push(hit);
      if (d.amount) {
        const bx = x + (band - bw) / 2, h = Math.max(1, y(0) - y(d.amount)), r = Math.min(4, bw / 2, h), t = y(0) - h;
        front.push(svg('path', { class: 'bar', d: `M${bx} ${y(0)}V${t + r}Q${bx} ${t} ${bx + r} ${t}H${bx + bw - r}Q${bx + bw} ${t} ${bx + bw} ${t + r}V${y(0)}Z` }));
      }
      if (mode === 'week' || n === 1 || n % 5 === 0) front.push(svg('text', { x: x + band / 2, y: H - 8, 'text-anchor': 'middle' }, mode === 'week' ? `${n}(${'日月火水木金土'[dt.getDay()]})` : n));
    });
    front.forEach((f) => { if (f.tagName === 'line') f.setAttribute('pointer-events', 'none'); });
    g.append(...back, ...front);
    box.replaceChildren(g);
  }

  function renderList(s) {
    const items = s.all;
    if (!items.length) { $('list').replaceChildren(el('p', { class: 'empty' }, 'この期間の記録はまだありません。')); return; }
    const out = [];
    for (const date of [...new Set(items.map((e) => e.date))].sort().reverse()) {
      const day = items.filter((e) => e.date === date).reverse();
      const out1 = sum(day.filter((e) => !isIncome(e))), in1 = sum(day.filter(isIncome));
      out.push(el('div', { class: 'day' }, el('span', {}, dayName(date)), el('span', { class: 'num' }, [in1 && `+${yen(in1)}`, out1 && yen(out1)].filter(Boolean).join(' / '))));
      for (const e of day) {
        out.push(el('div', { class: 'row' }, dot(e.category), el('span', { class: 'grow' }, e.memo || '(内容なし)', noteOf(e)),
          signed(e), categorySelect(e),
          el('span', { class: 'btns' },
            isIncome(e) ? null : el('button', { type: 'button', class: 'wasteful', 'aria-pressed': e.waste, onclick: () => { const t = find(e.id); if (t) { t.waste = !t.waste; save(); render(); } } }, '無駄かも'), ' ',
            el('button', { type: 'button', class: 'ghost', 'aria-label': `${e.memo || '支出'}を編集`, onclick: () => openEdit(e) }, '編集'))));
      }
    }
    $('list').replaceChildren(...out);
  }

  // ---- 記録の一覧(カレンダーの詳細と、合計やカテゴリをタップしたときの画面で共用) ----
  const noteOf = (e) => (e.note ? el('span', { class: 'note-text' }, e.note) : null);
  // pick: カテゴリ名の代わりに、その場で変えられる選択欄を出す
  const itemList = (items, dateText, hideWaste, pick) => el('ul', { class: 'day-items' }, ...items.map((e) => el('li', {}, icon(e.category),
    el('div', { class: 'grow' }, el('div', {}, e.memo || '(内容なし)'),
      el('span', { class: 'sub' }, [!pick && byId[e.category].name, dateText && dateText(e.date), !hideWaste && e.waste && !isIncome(e) && '無駄かも'].filter(Boolean).join('・')), noteOf(e), pick ? pick(e) : null),
    signed(e), el('button', { type: 'button', class: 'ghost', 'aria-label': `${e.memo || '記録'}を編集`, onclick: () => openEdit(e) }, '編集'))));

  // month: おたよりから開くときの月(0 = 今月、-1 = 先月)。なければ、入力画面で表示中の期間
  function openSheet(title, pick, month) { sheet = { title, pick, month }; hideTip(); renderSheet(); $('sheet').showModal(); $('sheet').scrollTop = 0; }
  function renderSheet() {
    const fromLetter = sheet.month !== undefined;
    const s = fromLetter ? summarize(data.entries, 'month', sheet.month, today(), data.budget) : summarize(data.entries, mode, offset, today(), data.budget);
    const items = s.all.filter(sheet.pick).reverse();
    $('sheet-h').textContent = sheet.title;
    const waste = sheet.title.startsWith('無駄だったかも'), whole = sheet.title === '無駄だったかも';
    $('sheet-body').replaceChildren(
      ...(waste && (items.length || whole) ? [items.length ? talkBox('worry', '気づけたのがえらいにゃ。次はどうするかにゃ?', 76, 'peek') : talkBox('happy', '無駄だったかも、はゼロにゃ!えらいにゃ〜', 84, 'stand')] : []),
      el('p', { class: 'sheet-sum' }, el('b', {}, yen(sum(items))), el('span', { class: 'sub' }, `${$(fromLetter ? 'cal-label' : 'period-label').textContent}・${items.length}件`)),
      items.length ? itemList(items, dayName, waste) : whole ? '' : el('p', { class: 'empty' }, 'この期間の記録はありません。'));
  }

  // ---- 検索 ----
  const sf = $('search-form').elements, PAGE = 100;
  let searchMax = PAGE; // 記録が多くても重くならないよう、少しずつ出す
  sf.category.append(new Option('すべて', ''), new Option('支出すべて', 'out'), new Option('収入すべて', 'in'), ...categoryOptions());
  function searchRange() {
    const now = today(), y = Number(now.slice(0, 4)), year = (n) => ({ start: `${n}-01-01`, end: `${n}-12-31` });
    return { month: () => getPeriod('month', 0, now), 'last-month': () => getPeriod('month', -1, now), year: () => year(y), 'last-year': () => year(y - 1),
      custom: () => ({ start: sf.from.value, end: sf.to.value }) }[sf.range.value]?.() || { start: '', end: '' };
  }
  function renderSearch() {
    $('search-dates').hidden = sf.range.value !== 'custom';
    const { start, end } = searchRange(), text = sf.text.value.trim(), category = sf.category.value;
    if (!text && !category && !start && !end) {
      $('search-sum').replaceChildren();
      $('search-list').replaceChildren(talkBox('normal', '言葉やカテゴリ、期間をえらぶと、記録をさがすにゃ', 84, 'side'));
      return;
    }
    const items = search(data.entries, { text, category, from: start, to: end, sort: sf.sort.value });
    const out = items.filter((e) => !isIncome(e)), got = items.filter(isIncome);
    const total = (label, list, cls) => (list.length ? [el('span', {}, el('span', { class: 'sub' }, label + ' '), el('b', { class: cls }, yen(sum(list))))] : []);
    $('search-sum').replaceChildren(el('p', { class: 'sheet-sum' }, ...total('支出', out), ...total('収入', got, 'down'), el('span', { class: 'sub' }, `${items.length}件`)));
    const dateText = (iso) => (iso.slice(0, 4) === today().slice(0, 4) ? '' : `${iso.slice(0, 4)}年`) + dayName(iso);
    const rest = items.length - searchMax;
    $('search-list').replaceChildren(items.length ? itemList(items.slice(0, searchMax), dateText, false, searchCategory) : talkBox('normal', '見つからなかったにゃ。条件を変えてみてにゃ', 84, 'peek'),
      rest > 0 ? el('button', { type: 'button', class: 'add-day', onclick: () => { searchMax += PAGE; renderSearch(); } }, `続きを見る(あと${rest}件)`) : '');
  }
  function searchCategory(e) {
    const s = categorySelect(e);
    // 変えた結果、今の条件から外れて一覧から消えることがあるので、何をしたかを伝える
    s.addEventListener('change', () => { $('search-msg').textContent = `「${e.memo || '内容なし'}」を${byId[s.value].name}に変えました。${e.memo ? '次からも同じカテゴリに振り分けます。' : ''}`; });
    return s;
  }
  const searchAgain = () => { searchMax = PAGE; $('search-msg').textContent = ''; renderSearch(); };
  $('search-form').addEventListener('input', searchAgain);
  $('search-form').addEventListener('reset', () => setTimeout(searchAgain)); // 欄が空に戻ったあとで描き直す
  $('search-form').addEventListener('submit', (ev) => { ev.preventDefault(); sf.text.blur(); }); // スマホのキーボードを閉じて結果を見せる
  $('open-search').addEventListener('click', () => { hideTip(); searchAgain(); $('search').showModal(); $('search').scrollTop = 0; sf.text.focus(); });

  // ---- カレンダー ----
  const WEEK = '月火水木金土日';
  // 狭いマスに収まるよう、スマホでは10万円以上(PCでは100万円以上)を万単位にする(正確な額は詳細と読み上げに出す)
  const short = (n) => (n >= (innerWidth <= 720 ? 1e5 : 1e6) ? `${(Math.floor(n / 1000) / 10).toLocaleString('ja-JP')}万` : n.toLocaleString('ja-JP'));

  function renderCalendar() {
    const c = calendar(data.entries, calOffset, today());
    const first = fromISO(c.period.start), net = c.income - c.expense;
    $('cal-label').textContent = `${first.getFullYear()}年${first.getMonth() + 1}月`;
    const stat = (label, text, cls) => el('div', {}, el('span', { class: 'sub' }, label), el('b', { class: cls }, text));
    $('cal-sum').replaceChildren(stat('収入', yen(c.income), 'down'), stat('支出', yen(c.expense)), stat('差し引き', `${net < 0 ? '-' : net > 0 ? '+' : ''}${yen(Math.abs(net))}`));

    const hadFocus = $('cal-grid').contains(document.activeElement);
    const cells = [...WEEK].map((w, i) => el('span', { class: 'cal-w' + (i === 5 ? ' sat' : i === 6 ? ' sun' : ''), 'aria-hidden': 'true' }, w));
    for (let i = 0; i < (first.getDay() + 6) % 7; i++) cells.push(el('span', {}));
    for (const d of c.days) {
      const dt = fromISO(d.date), dow = dt.getDay();
      const label = [dayName(d.date), d.income && `収入${yen(d.income)}`, d.expense && `支出${yen(d.expense)}`].filter(Boolean).join(' ');
      cells.push(el('button', { type: 'button', class: 'cal-day' + (d.date === today() ? ' today' : ''), 'aria-label': label, 'aria-pressed': d.date === calDate, onclick: () => pickDay(d.date) },
        el('span', { class: 'cal-n' + (dow === 6 ? ' sat' : dow === 0 ? ' sun' : '') }, String(dt.getDate())),
        d.income ? el('span', { class: 'cal-in' }, `+${short(d.income)}`) : null,
        d.expense ? el('span', { class: 'cal-out' }, `-${short(d.expense)}`) : null));
    }
    $('cal-grid').replaceChildren(...cells);
    if (hadFocus) $('cal-grid').querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
    renderDay(c.days.find((d) => d.date === calDate));
    renderLetter(first.getMonth() + 1);
  }

  // 終わった月には、こりんのおたよりを出す。今月には、届く日と先月のおたよりへの入口を出す
  function renderLetter(month) {
    const box = $('letter'), l = letter(data.entries, calOffset, today(), data.budget);
    box.hidden = !l && calOffset !== 0;
    if (l) {
      const part = (title, list, marks) => (list.length ? [el('section', {}, el('h3', {}, title), el('ul', { class: 'insights' }, ...list.map((i, n) => point(i, marks ? String(n + 1) : undefined))))] : []);
      box.replaceChildren(el('h2', { tabindex: '-1' }, `${getLook().name}の${l.month}月だより`), talkBox(l.talk[0], l.talk[1], 96, l.talk[2]),
        l.few ? el('p', { class: 'sub' }, l.few) : '',
        el('div', { class: 'letter-parts' }, ...part('どんな月だった?', l.facts), ...part('無駄づかいしやすいとき', l.when), ...part(`${l.next}月にやってみること`, l.todo, true)));
    } else if (calOffset === 0) {
      const last = letter(data.entries, -1, today(), data.budget);
      box.replaceChildren(el('p', { class: 'letter-wait' }, `${getLook().name}の${month}月だよりは、${month % 12 + 1}月1日に届きます。`),
        last ? el('button', { type: 'button', onclick: () => { moveMonth(-1); box.querySelector('h2').focus({ preventScroll: true }); box.scrollIntoView({ block: 'start' }); } }, `${last.month}月だよりを読む`) : '');
    }
  }

  function renderDay(d) {
    if (!d) { $('cal-detail').replaceChildren(talkBox('normal', '日付をタップすると、その日の詳細が見られるにゃ', 84, 'side')); return; }
    const kids = [el('h2', {}, dayName(d.date))];
    if (d.items.length) {
      kids.push(el('div', { class: 'cal-sum' },
        ...[['収入', d.income, 'down'], ['支出', d.expense, '']].filter((x) => x[1]).map(([l, v, cls]) => el('div', {}, el('span', { class: 'sub' }, l), el('b', { class: cls }, yen(v))))));
      const order = [...d.items].sort((a, b) => isIncome(b) - isIncome(a));
      kids.push(itemList(order));
    } else {
      const [text, pose] = d.date === today() ? ['今日の記録はまだにゃ。なにか買ったかにゃ?', 'peek']
        : d.date > today() ? ['まだ先の日にゃ。予定の出費も書いておけるにゃ', 'loaf'] : ['この日の記録はないにゃ…むにゃ', 'sleep'];
      kids.push(talkBox('normal', text, pose === 'sleep' ? 116 : 84, pose));
    }
    kids.push(el('button', { type: 'button', class: 'add-day', onclick: () => {
      const t = fromISO(d.date);
      $('entry-text').value = `${t.getFullYear()}年${t.getMonth() + 1}月${t.getDate()}日 `;
      location.hash = 'input'; showTab('record'); $('entry-text').focus();
    } }, 'この日の記録を追加'));
    $('cal-detail').replaceChildren(...kids);
  }

  function pickDay(date) {
    calDate = date; renderCalendar();
    const box = $('cal-detail'), r = box.getBoundingClientRect();
    if (r.top > innerHeight - 160) box.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function moveMonth(n) {
    calOffset += n;
    calDate = calOffset === 0 ? today() : null;
    renderCalendar();
  }
  $('cal-prev').addEventListener('click', () => moveMonth(-1));
  $('cal-next').addEventListener('click', () => moveMonth(1));

  function showTab(name) {
    arrange.stop();
    tab = name;
    $('view-record').hidden = name !== 'record'; $('view-calendar').hidden = name !== 'calendar';
    document.querySelectorAll('[data-tab]').forEach((a) => (a.dataset.tab === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
    render();
  }
  const tabFromHash = () => (location.hash === '#calendar' ? 'calendar' : 'record');
  addEventListener('hashchange', () => { if (tabFromHash() !== tab) showTab(tabFromHash()); });

  // 横にスワイプすると、もう一方のタブへ。画面の端から始まる動きは、ブラウザの「戻る」に譲る
  let swipe = null;
  for (const [view, hash, next] of [[$('view-record'), 'calendar', 'calendar'], [$('view-calendar'), 'input', 'record']]) {
    view.addEventListener('touchstart', (ev) => {
      const t = ev.touches[0], edge = 24;
      swipe = ev.touches.length === 1 && !arrange.isActive() && !ev.target.closest('input, textarea, select')
        && t.clientX > edge && t.clientX < innerWidth - edge ? { x: t.clientX, y: t.clientY, at: ev.timeStamp } : null;
    }, { passive: true });
    view.addEventListener('touchcancel', () => { swipe = null; });
    view.addEventListener('touchend', (ev) => {
      const from = swipe; swipe = null;
      if (!from || arrange.isActive() || ev.timeStamp - from.at > 700) return;
      const t = ev.changedTouches[0], dx = Math.abs(t.clientX - from.x), dy = Math.abs(t.clientY - from.y);
      if (dx < 60 || dx < dy * 2) return;
      location.hash = hash; showTab(next); scrollTo(0, 0);
    });
  }

  // ---- 編集 ----
  const ef = $('edit-form');
  ef.elements.category.append(...categoryOptions());
  function openEdit(e) {
    editing = e.id;
    for (const k of ['memo', 'note', 'amount', 'date', 'category']) ef.elements[k].value = e[k];
    $('edit-dialog').showModal(); $('edit-h').focus(); // 内容の欄を選ぶと、スマホのキーボードでカテゴリが隠れる
  }
  ef.addEventListener('submit', (ev) => {
    ev.preventDefault(); $('edit-dialog').close();
    const e = find(editing); if (!e) return;
    const v = ef.elements, changed = v.category.value !== e.category;
    Object.assign(e, { memo: v.memo.value.trim(), note: v.note.value.trim(), amount: Number(v.amount.value), date: v.date.value, category: v.category.value });
    if (changed) learn(e.memo, e.category);
    save(); render();
  });
  $('edit-delete').addEventListener('click', async () => {
    const e = find(editing);
    if (e && await ask(`「${e.memo || '内容なし'}」${yen(e.amount)}を削除しますか?`, '削除する')) { remove([e.id]); $('edit-dialog').close(); }
  });
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));

  // ---- 予算とデータ ----
  const smsg = (t, bad) => { $('settings-msg').textContent = t; $('settings-msg').className = 'msg' + (bad ? ' error' : ''); };
  $('sound').addEventListener('change', (ev) => {
    if (!setSound(ev.target.value)) { ev.target.value = '0'; smsg('この画面では音の設定を保存できませんでした。', true); return; }
    $('greet').classList.toggle('can-meow', meows()); $('voice-row').hidden = !meows();
    play();
  });
  $('voice').addEventListener('change', (ev) => { setVoice(ev.target.value); meow(0, ev.target.value); });
  $('open-settings').addEventListener('click', () => { $('voice').value = getVoice(); $('voice-row').hidden = !meows(); $('sound').value = getSound(); $('budget-form').elements.budget.value = data.budget || ''; smsg(''); $('settings').showModal(); });
  $('budget-form').addEventListener('submit', (ev) => { ev.preventDefault(); $('settings').close(); data.budget = Number(ev.target.elements.budget.value) || 0; save(); render(); });
  let downloads = null;
  async function download(name, type, text) {
    if (store.cloud) {
      if (!downloads) { smsg('この画面ではファイルを保存できません。PCのブラウザで開いてお試しください。', true); return; }
      try { await downloads.save({ filename: name, data: text }); smsg('ファイルを保存しました。'); } catch (e) {
        if (e?.code !== 'declined') smsg('この画面ではファイルを保存できませんでした。PCのブラウザで開いてお試しください。', true);
      }
      return;
    }
    const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  $('export-json').addEventListener('click', () => download(`kakeibo-${today()}.json`, 'application/json', JSON.stringify(data, null, 2)));
  $('export-csv').addEventListener('click', () => {
    // 先頭の = + - @ は Excel で数式として実行されるのを防ぐ
    const q = (v) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const rows = [...data.entries].sort((a, b) => a.date.localeCompare(b.date)).map((e) => [e.date, isIncome(e) ? '収入' : '支出', byId[e.category].name, e.memo, e.amount, e.waste && !isIncome(e) ? '無駄かも' : '', e.note || ''].map(q).join(','));
    download(`kakeibo-${today()}.csv`, 'text/csv', '\ufeff' + ['日付,種類,カテゴリ,内容,金額,振り返り,詳細', ...rows].join('\r\n'));
  });
  $('import-json').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', async (ev) => {
    const file = ev.target.files[0]; ev.target.value = '';
    if (!file) return;
    if (!ready) { smsg('記録を読み込んでいます。少し待ってからお試しください。', true); return; }
    try {
      const raw = JSON.parse(await file.text());
      if (!raw || !Array.isArray(raw.entries)) throw new Error('format');
      const next = sanitize(raw);
      if (!await ask(`今の記録${data.entries.length}件を、バックアップの${next.entries.length}件に置き換えます。よろしいですか?`, '置き換える')) return;
      data = next; justAdded = []; save(); render(); smsg(`${next.entries.length}件を復元しました。`);
    } catch { smsg('このファイルは読み込めませんでした。家計簿のバックアップ(.json)を選んでください。', true); }
  });

  // ---- 入力と音声 ----
  $('entry-form').addEventListener('submit', (ev) => { ev.preventDefault(); if (add($('entry-text').value)) $('entry-text').value = ''; });

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const micState = (on) => { $('mic').setAttribute('aria-pressed', on); $('mic-label').textContent = on ? '停止' : '話す'; };
  if (store.cloud) setupDictation();
  else if (!SR) $('mic').hidden = true;
  else {
    let rec = null;
    const ERR = { 'not-allowed': 'マイクが許可されていません。ブラウザの設定で許可してください。', 'no-speech': '声が聞き取れませんでした。もう一度お試しください。',
      'audio-capture': 'マイクが見つかりません。', network: '音声認識に接続できませんでした。文字で入力してください。' };
    const state = micState;
    $('mic').addEventListener('click', () => {
      if (rec) { rec.stop(); return; }
      let final = '', failed = false;
      rec = new SR(); rec.lang = 'ja-JP'; rec.interimResults = true;
      rec.onresult = (ev) => {
        const all = [...ev.results];
        final = all.filter((r) => r.isFinal).map((r) => r[0].transcript).join('');
        $('entry-text').value = all.map((r) => r[0].transcript).join('');
      };
      rec.onerror = (ev) => { failed = true; if (ev.error !== 'aborted') message(ERR[ev.error] || '音声を認識できませんでした。文字で入力してください。', true); };
      rec.onend = () => { rec = null; state(false); if (final && !failed && add(final)) $('entry-text').value = ''; };
      try { rec.start(); state(true); message('聞いています…「ランチ 850円」のように話してください。'); } catch { rec = null; state(false); message('音声入力を始められませんでした。', true); }
    });
  }

  async function setupDictation() {
    $('mic').hidden = true;
    const d = await window.claude?.use('dictation').catch(() => null);
    if (!d) { $('mic-hint').hidden = false; return; }
    $('mic').hidden = false;
    let final = '', on = false;
    d.onPartial(({ text }) => { if (on) $('entry-text').value = final + text; });
    d.onFinal(({ text }) => { if (on) { final += text; $('entry-text').value = final; } });
    const finish = () => { if (!on) return; on = false; micState(false); if (final && add(final)) $('entry-text').value = ''; };
    d.onState(({ state }) => { if (state === 'idle') finish(); });
    $('mic').addEventListener('click', () => {
      if (on) { d.stop().then(finish, finish); return; }
      final = ''; on = true; micState(true);
      message('聞いています…話し終わったら「停止」を押してください。');
      d.start().catch((e) => {
        on = false; micState(false);
        message('音声入力を使えませんでした。文字で入力するか、キーボードのマイクで話してください。', true);
        if (e?.code !== 'dismissed') { $('mic').hidden = true; $('mic-hint').hidden = false; }
      });
    });
  }

  // ---- 写真 ----
  const PHOTO_ERR = {
    image_rejected: 'この画像は開けませんでした。写真かスクリーンショット(JPEG・PNG)を選んでください。',
    engine: '読み取りの準備ができませんでした。通信状況を確認して、もう一度お試しください。',
    rate_limited: 'Claudeの利用上限に達したか、混み合っています。時間をおいてお試しください。',
    invalid_json: '写真の内容をうまく読み取れませんでした。件数が多いときは、何枚かに分けてお試しください。',
    session_expired: 'Claudeにログインし直してから、もう一度お試しください。',
  };
  const PHOTO_OFF = ['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed', 'images_unavailable'];
  function showPhoto(on) {
    $('pick').hidden = !on;
    $('shoot').hidden = !on || !matchMedia('(pointer: coarse)').matches; // PCでは「撮る」もファイル選択になるので出さない
  }
  const MAX_PHOTOS = 20;
  // atOnce: 同時に読む枚数
  function setupPhoto(read, atOnce) {
    async function take(ev) {
      const files = [...ev.target.files]; ev.target.value = ''; // 同じ写真をもう一度選べるように空にする
      if (!files.length) return;
      if (!ready) { message('記録を読み込んでいます。少し待ってからもう一度お試しください。', true); return; }
      if (files.length > MAX_PHOTOS) { message(`一度に読み取れるのは${MAX_PHOTOS}枚までです。分けて選んでください。`, true); return; }
      $('shoot').disabled = $('pick').disabled = true;
      const pages = files.map(() => []);
      let next = 0, done = 0, failed = 0, error = null, stop = false;
      const progress = (p) => message(`写真を読み取っています…${files.length > 1 ? `(${files.length}枚中${done}枚 完了)` : ''}${p ? ` ${Math.round(p * 100)}%` : ''}${store.cloud || p || done ? '' : '初めてのときは準備に少し時間がかかります。'}`);
      progress();
      await Promise.all(Array.from({ length: atOnce }, async () => {
        while (next < files.length && !stop) {
          const i = next++;
          try { pages[i] = await read(files[i], progress); } catch (e) {
            failed++; error = e;
            // 1枚だけの問題でなければ、残りも読めないのでやめる
            if (PHOTO_OFF.includes(e?.code) || ['engine', 'rate_limited', 'session_expired'].includes(e?.code)) { stop = true; failed += files.length - next; next = files.length; }
          }
          done++; if (!stop) progress();
        }
      }));
      $('shoot').disabled = $('pick').disabled = false;
      if (PHOTO_OFF.includes(error?.code)) showPhoto(false);
      const why = !error ? '' : PHOTO_OFF.includes(error.code) ? '写真の読み取りにClaudeを使えませんでした。文字で入力してください。使うときは、ページを開き直して許可してください。'
        : PHOTO_ERR[error.code] || '写真を読み取れませんでした。もう一度お試しください。';
      if (failed === files.length) message(why, true);
      else usePhotos(pages, failed ? `${failed}枚は読み取れませんでした。${why}` : '');
    }
    for (const id of ['shoot', 'pick']) {
      $(id).addEventListener('click', () => $(`${id}-file`).click());
      $(`${id}-file`).addEventListener('change', take);
    }
    showPhoto(true);
  }
  function usePhotos(allPages, trouble) {
    const lists = allPages.map((page) => page.filter((r) => r.list)), pages = allPages.map((page) => page.filter((r) => !r.list));
    if (lists.flat().length && !pages.flat().length) { checkList(lists, trouble); return; }
    if (lists.flat().length) checkList(lists, '');
    const all = pages.flat(), skipped = all.filter((r) => r.skip), unsure = all.filter((r) => !r.skip && !r.sure);
    const note = $('entry-note').value.trim();
    const { fresh, known } = receipt.dropKnown(pages.map((page) => page.filter((r) => !r.skip && r.sure).map((r) => receipt.toEntry(r, { learned: data.learned, note }))), data.entries);
    const tail = [];
    if (fresh.some((e) => !e.date)) tail.push('日付が読み取れなかったものは、今日の日付にしました。');
    if (known) tail.push(`${known}件は、同じ日・同じ金額の記録がもうあるので入れませんでした。`);
    if (skipped.length) {
      const names = [...new Set(skipped.map((r) => r.memo || '内容なし'))];
      tail.push(`二重になりやすい${skipped.length}件(${names.slice(0, 3).join('、')}${names.length > 3 ? 'など' : ''})は入れていません。`);
    }
    if (unsure.length) {
      // 金額に自信がないものは記録せず、確かめてもらう
      const text = unsure.map(receipt.toText).join('、');
      if ($('entry-text').value.trim()) tail.push(`金額をはっきり読み取れなかったもの:「${text}」。文字で入力してください。`);
      else { $('entry-text').value = text; tail.push('金額をはっきり読み取れなかったものを入力欄に入れました。確かめて、合っていれば「記録する」を押してください。'); }
    }
    if (trouble) tail.push(trouble);
    if (fresh.length) record(fresh.map((e) => ({ ...e, date: e.date || today() })), [...tail, '金額が合っているか確かめて、違うときは「直す」を押してください。'].join('\n'));
    else message(tail.join('\n') || '金額を読み取れませんでした。全体が明るくまっすぐ写るように撮り直すか、文字で入力してください。', true);
  }
  // 端末の中で読んだ明細は読み違いがあるので、記録する前に一覧で確かめてもらう
  function checkList(pages, trouble) {
    const asEntry = (r) => ({ ...receipt.toEntry(r, { learned: data.learned }), raw: r });
    const { fresh, known } = receipt.dropKnown(pages.map((page) => page.map(asEntry)), data.entries);
    const skipNote = known ? `${known}件は、写真どうしの重なりか、もう記録があるものなので外しました。` : '';
    if (!fresh.length) { message([skipNote, trouble].filter(Boolean).join('\n')); return; }
    const rows = fresh.map(({ raw }) => {
      const on = el('input', { type: 'checkbox', 'aria-label': `${raw.memo || '内容なし'}を記録する` }); on.checked = !raw.twice;
      const memo = el('input', { type: 'text', maxlength: 100, class: 'memo', 'aria-label': '内容', placeholder: '内容' }); memo.value = raw.memo;
      const date = el('input', { type: 'date', required: '', class: 'date', 'aria-label': '日付' }); date.value = raw.date || today();
      const amount = el('input', { type: 'number', min: 1, max: 1e9, step: 1, required: '', class: 'num', 'aria-label': '金額(円)' }); amount.value = raw.amount;
      const kind = el('select', { class: 'kind', 'aria-label': '出金か入金か' }, new Option('出金', 'other'), new Option('入金', 'extra')); kind.value = raw.category;
      const why = [raw.check && 'はっきり読めていません。金額・日付・入出金を確かめてください。', raw.twice && '買い物の記録と二重になりやすいので外しています。'].filter(Boolean).join('');
      const li = el('li', {}, on, memo, date, kind, amount, why ? el('span', { class: 'why' }, why) : null);
      return { on, memo, date, amount, kind, li };
    });
    const refresh = () => {
      const n = rows.filter((r) => r.on.checked).length;
      // 外した行の入力欄は、空でも記録のじゃまをしないようにする
      rows.forEach((r) => { r.li.classList.toggle('off', !r.on.checked); r.date.required = r.amount.required = r.on.checked; });
      $('check-ok').textContent = `${n}件を記録する`; $('check-ok').disabled = !n;
    };
    rows.forEach((r) => r.on.addEventListener('change', refresh));
    $('check-h').textContent = `${rows.length}件読み取りました`;
    $('check-note').textContent = `元の明細と見比べて、違うところを直してください。${skipNote}`;
    $('check-list').replaceChildren(...rows.map((r) => r.li));
    refresh();
    $('check-form').onsubmit = (ev) => {
      ev.preventDefault();
      const items = rows.filter((r) => r.on.checked).map((r) => receipt.toEntry({ memo: r.memo.value.trim(), amount: Number(r.amount.value), date: r.date.value, category: r.kind.value }, { learned: data.learned }));
      $('check').close();
      if (items.length) record(items, trouble || undefined);
    };
    message(trouble);
    $('check').showModal(); $('check').scrollTop = 0; $('check-h').focus();
  }
  if (!store.cloud) setupPhoto((file, progress) => receipt.readOnDevice(file, today(), progress), 1);
  else (async () => {
    const sample = await window.claude?.use('sample').catch(() => null);
    const limits = await sample?.limits().catch(() => null);
    if (limits?.images) setupPhoto((file) => receipt.readWithClaude(sample, file, today()), 2);
  })();

  // あいさつのねこを押すと鳴く(鳴き声を選んでいるときだけ)
  $('greet').classList.toggle('can-meow', meows());
  $('greet').addEventListener('click', (ev) => {
    if (!meows() || arrange.isActive() || !ev.target.closest('.korin')) return;
    meow();
    $('greet').classList.remove('hop'); void $('greet').offsetWidth; $('greet').classList.add('hop');
  });

  // ---- ねこの着せかえ ----
  const lf = $('look-form').elements;
  const wearing = () => cleanLook(Object.fromEntries(['name', ...KKorin.PARTS].map((k) => [k, lf[k].value])));
  function showLook() {
    const now = wearing();
    $('look-view').replaceChildren(korin('normal', 70, 'sit', now), korin('happy', 80, 'wave', now), korin('normal', 70, 'back', now));
    [...$('look-presets').children].forEach((b, i) => b.setAttribute('aria-pressed', KKorin.PARTS.every((k) => KKorin.PRESETS[i][k] === now[k])));
  }
  const wear = (v) => { for (const k of Object.keys(v)) if (lf[k]) lf[k].value = v[k]; showLook(); };
  $('look-presets').append(...KKorin.PRESETS.map((p) => el('button', { type: 'button', onclick: () => wear(p) }, korin('normal', 48, 'stand', p), p.label)));
  $('look-form').addEventListener('input', showLook);
  $('look-open').addEventListener('click', () => { $('settings').close(); wear(getLook()); $('look').showModal(); $('look').scrollTop = 0; $('look-h').focus(); });
  $('look-reset').addEventListener('click', () => wear(KKorin.DEFAULT));
  function applyName() { const { name } = getLook(); $('cat-title').textContent = name; BLOCKS.greet = `${name}のあいさつ`; }
  $('look-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const kept = setLook(wearing());
    $('look').close(); applyName(); greetKey = ''; render();
    if (!kept) message('見た目を変えましたが、この端末に保存できませんでした。開き直すと元に戻ります。', true);
  });
  applyName();

  // ---- 期間 ----
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; offset = 0; cmpMonth = null; render(); }));
  $('prev').addEventListener('click', () => { offset--; cmpMonth = null; render(); });
  $('next').addEventListener('click', () => { if (offset < 0) offset++; cmpMonth = null; render(); });
  addEventListener('scroll', hideTip, { passive: true });
  // 開き直したら、その時間のあいさつに戻す
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !cheering) { recorded = false; if (tab === 'record') renderGreet(); } });
  let width = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; render(); } });

  if (store.cloud) {
    $('data-note').textContent = '記録はあなたのClaudeアカウント専用の場所に保存され、同じアカウントで開いたスマホとPCで共有されます。';
    $('sync').textContent = STATUS.loading;
    $('record').disabled = true;
    window.claude?.use('downloads').then((d) => { downloads = d; }, () => {});
    // ページ更新時に入力途中の文章を引き継ぐ
    const hot = window.claude?.hot;
    hot?.snapshot(() => ({ text: $('entry-text').value, note: $('entry-note').value }));
    hot?.ready?.((d) => { if (d?.text && !$('entry-text').value) $('entry-text').value = d.text; if (d?.note && !$('entry-note').value) $('entry-note').value = d.note; });
  }
  $('trial').hidden = store.cloud || !KStore.isTrial(location);
  showTab(tabFromHash());
  store.start();
  renderWelcome(); // 記録が空だと読み込み後に描き直されないので、ここで出す
})();
