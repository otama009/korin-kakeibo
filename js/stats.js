// 週・月の集計と、見直しポイントの算出。
(function (root) {
  const isNode = typeof module !== 'undefined';
  const { toISO, fromISO, addDays, normalize } = isNode ? require('./parser.js') : root.KParser;
  const { CATEGORIES, byId, isIncome } = isNode ? require('./categories.js') : root.KKategori;

  const yen = (n) => '¥' + Math.round(n).toLocaleString('ja-JP');
  const sum = (list) => list.reduce((t, e) => t + e.amount, 0);
  const daysBetween = (a, b) => Math.round((fromISO(b) - fromISO(a)) / 86400000);

  // 週は月曜始まり。offset: 0 = 今週/今月、-1 = 先週/先月
  function getPeriod(mode, offset, today) {
    const now = fromISO(today);
    if (mode === 'week') {
      const start = addDays(today, -((now.getDay() + 6) % 7) + offset * 7);
      return { mode, start, end: addDays(start, 6) };
    }
    const y = now.getFullYear(), m = now.getMonth() + offset;
    return { mode, start: toISO(new Date(y, m, 1)), end: toISO(new Date(y, m + 1, 0)) };
  }

  const inRange = (entries, start, end) => entries.filter((e) => e.date >= start && e.date <= end);

  function byCategory(list) {
    const total = sum(list);
    return CATEGORIES.map((c) => {
      const items = list.filter((e) => e.category === c.id);
      const amount = sum(items);
      return { id: c.id, name: c.name, amount, count: items.length, share: total ? amount / total : 0 };
    }).filter((c) => c.amount > 0);
  }

  function daily(list, period) {
    const out = [];
    for (let d = period.start; d <= period.end; d = addDays(d, 1)) out.push({ date: d, amount: sum(list.filter((e) => e.date === d)) });
    return out;
  }

  // カレンダー用: 1か月分の日ごとの収入と支出
  function calendar(entries, offset, today) {
    const period = getPeriod('month', offset, today);
    const days = [];
    for (let date = period.start; date <= period.end; date = addDays(date, 1)) {
      const items = entries.filter((e) => e.date === date);
      days.push({ date, items, income: sum(items.filter(isIncome)), expense: sum(items.filter((e) => !isIncome(e))) });
    }
    return { period, days, income: days.reduce((t, d) => t + d.income, 0), expense: days.reduce((t, d) => t + d.expense, 0) };
  }

  function summarize(allEntries, mode, offset, today, budget) {
    const entries = allEntries.filter((e) => !isIncome(e)); // 集計と見直しは支出だけが対象
    const period = getPeriod(mode, offset, today);
    const prevPeriod = getPeriod(mode, offset - 1, today);
    const current = inRange(entries, period.start, period.end);
    const all = inRange(allEntries, period.start, period.end);
    const inProgress = period.start <= today && today <= period.end;
    // 途中の期間は、前の期間の同じ日数分と比べる
    let prevEnd = prevPeriod.end;
    if (inProgress) {
      const same = addDays(prevPeriod.start, daysBetween(period.start, today));
      if (same < prevEnd) prevEnd = same;
    }
    const previous = inRange(entries, prevPeriod.start, prevEnd);
    const total = sum(current), prevTotal = sum(previous);
    const waste = current.filter((e) => e.waste);
    const s = {
      period, inProgress, all, income: sum(all.filter(isIncome)), current, previous, total, prevTotal,
      hasPrev: previous.length > 0, prevPeriod: { ...prevPeriod, end: prevEnd }, compare: compare(current, previous),
      categories: byCategory(current), days: daily(current, period),
      wasteTotal: sum(waste), wasteCount: waste.length,
    };
    s.insights = insights(s, budget, today);
    return s;
  }

  // カテゴリごとの前の期間との差。変化の大きい順
  function compare(now, was) {
    const a = byCategory(now), b = byCategory(was), of = (list, id) => list.find((c) => c.id === id)?.amount || 0;
    return CATEGORIES.map((c) => ({ id: c.id, name: c.name, now: of(a, c.id), was: of(b, c.id) }))
      .filter((c) => c.now || c.was).map((c) => ({ ...c, diff: c.now - c.was }))
      .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff) || y.now - x.now);
  }

  // 表示中の月 s を、好きな月(YYYY-MM)とくらべる。月の途中なら相手も同じ日付までにそろえる
  function compareMonth(allEntries, s, month, today) {
    const entries = allEntries.filter((e) => !isIncome(e)), first = fromISO(month + '-01');
    const start = month + '-01';
    let end = toISO(new Date(first.getFullYear(), first.getMonth() + 1, 0));
    if (s.inProgress) { const same = addDays(start, daysBetween(s.period.start, today)); if (same < end) end = same; }
    const base = inRange(entries, start, end);
    return { start, end, has: base.length > 0, total: sum(base), rows: compare(s.current, base) };
  }
  // くらべる相手に選べる月。記録のある月と、表示中の月の前の月(新しい順)
  function monthChoices(allEntries, s) {
    const prev = s.prevPeriod.start.slice(0, 7), shown = s.period.start.slice(0, 7);
    return [...new Set([prev, ...allEntries.filter((e) => !isIncome(e)).map((e) => e.date.slice(0, 7))])].filter((m) => m !== shown).sort().reverse();
  }

  function insights(s, budget, today) {
    const out = [];
    if (!s.current.length) return out;
    const isMonth = s.period.mode === 'month';
    const prevName = `${isMonth ? '前の月' : '前の週'}${s.inProgress ? 'の同じ時期' : ''}`;

    if (isMonth && budget > 0) {
      const left = budget - s.total;
      if (left < 0) out.push({ kind: 'bad', title: `予算を${yen(-left)}超えています`, body: `予算${yen(budget)}に対して${yen(s.total)}使いました。` });
      else if (s.inProgress) {
        const days = daysBetween(today, s.period.end) + 1;
        out.push({ kind: 'info', title: `予算の残りは${yen(left)}`, body: `今日を含めて残り${days}日。1日あたり${yen(Math.floor(left / days))}までなら予算内です。` });
      }
    }
    if (s.wasteTotal > 0) {
      const top = [...s.current].filter((e) => e.waste).sort((a, b) => b.amount - a.amount)[0];
      out.push({ kind: 'warn', title: `「無駄だったかも」が${yen(s.wasteTotal)}`,
        body: `全体の${Math.round(s.wasteTotal / s.total * 100)}%、${s.wasteCount}件です。一番大きいのは「${top.memo || byId[top.category].name}」${yen(top.amount)}。` });
    }
    const groups = new Map();
    for (const e of s.current) {
      const k = normalize(e.memo);
      if (!k || e.category === 'home') continue;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(e);
    }
    [...groups.values()].filter((g) => g.length >= 3).sort((a, b) => sum(b) - sum(a)).slice(0, 2).forEach((g) => {
      const cut = Math.max(1, Math.round(g.length / 3));
      out.push({ kind: 'warn', title: `「${g[0].memo}」が${g.length}回で合計${yen(sum(g))}`,
        body: `${cut}回減らすと、およそ${yen(sum(g) / g.length * cut)}浮きます。` });
    });
    if (s.hasPrev) {
      const prev = Object.fromEntries(byCategory(s.previous).map((c) => [c.id, c.amount]));
      const cur = Object.fromEntries(s.categories.map((c) => [c.id, c.amount]));
      const diffs = CATEGORIES.map((c) => ({ c, now: cur[c.id] || 0, was: prev[c.id] || 0 })).map((d) => ({ ...d, diff: d.now - d.was }));
      diffs.filter((d) => d.was > 0 && d.diff >= 1000 && d.diff / d.was >= 0.2).sort((a, b) => b.diff - a.diff).slice(0, 2)
        .forEach((d) => out.push({ kind: 'warn', title: `${d.c.name}が${yen(d.diff)}増えています`, body: `${prevName}は${yen(d.was)}、今回は${yen(d.now)}です。` }));
      const down = diffs.filter((d) => d.diff <= -1000 && d.diff / d.was <= -0.2).sort((a, b) => a.diff - b.diff)[0];
      if (down) out.push({ kind: 'good', title: `${down.c.name}を${yen(-down.diff)}減らせています`, body: `${prevName}は${yen(down.was)}、今回は${yen(down.now)}です。` });
    }
    return out;
  }

  // ひらがなとカタカナ、全角と半角、大文字と小文字を区別しない
  const fold = (s) => normalize(s).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  // 記録の検索。言葉は空白で区切ると、すべてを含むものだけになる。from と to はその日を含み、空なら制限なし
  // category: カテゴリの id、または 'out'(支出すべて)・'in'(収入すべて)
  function search(entries, { text = '', category = '', from = '', to = '', sort = 'new' } = {}) {
    if (from && to && from > to) [from, to] = [to, from];
    const words = fold(text).split(/\s+/).filter(Boolean);
    const found = entries.filter((e) => {
      if ((from && e.date < from) || (to && e.date > to)) return false;
      if (category === 'out' ? isIncome(e) : category === 'in' ? !isIncome(e) : category && e.category !== category) return false;
      // カテゴリ名は全体が一致したときだけ。「カフェ」で外食がすべて出てしまわないようにする
      const body = fold(`${e.memo}\n${e.note || ''}`), name = fold(byId[e.category].name);
      return words.every((w) => body.includes(w) || name === w);
    });
    const newer = (a, b) => (a.date + a.id < b.date + b.id ? 1 : -1);
    const order = { new: newer, old: (a, b) => newer(b, a), high: (a, b) => b.amount - a.amount || newer(a, b), low: (a, b) => a.amount - b.amount || newer(a, b) };
    return found.sort(order[sort] || newer);
  }

  const api = { search, summarize, compareMonth, monthChoices, calendar, getPeriod, byCategory, yen, sum };
  if (isNode) module.exports = api;
  root.KStats = api;
})(typeof window !== 'undefined' ? window : globalThis);
