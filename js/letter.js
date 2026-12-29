// 月が終わったあとの「こりんの〇月だより」。記録の数字だけから、決まった計算でふり返りを作る。
(function (root) {
  const isNode = typeof module !== 'undefined';
  const { fromISO, addDays, normalize } = isNode ? require('./parser.js') : root.KParser;
  const { CONVENIENCE_WORDS, byId, isIncome } = isNode ? require('./categories.js') : root.KKategori;
  const { getPeriod, summarize, yen, sum } = isNode ? require('./stats.js') : root.KStats;

  const MIN_DAYS = 5; // 記録がこの日数より少ない月は、傾向や前の月との比較を出さない
  const MIN_WASTE = 3; // 「無駄かも」がこの件数より少ないと、使いやすいときを決めつけない
  const recordedDays = (list) => new Set(list.map((e) => e.date)).size;
  const percent = (a, b) => Math.round(a / b * 100);
  const isWeekend = (date) => [0, 6].includes(fromISO(date).getDay());
  const nameOf = (e) => (CONVENIENCE_WORDS.some((w) => normalize(e.memo).includes(w)) ? 'コンビニ' : e.memo || byId[e.category].name);

  // 無駄づかいが多い時期。日数の違いをならすため「1日あたりの件数」で、ほかの日の1.5倍以上のものだけを選ぶ
  function habits(waste, salaries, days) {
    if (waste.length < MIN_WASTE) return [];
    const payday = new Set(salaries.flatMap((e) => [0, 1, 2, 3].map((n) => addDays(e.date, n))));
    const day = (date) => Number(date.slice(8));
    const groups = [
      { name: '給料日から3日以内', tip: '給料が入ったら、先に使わない分を分けておく', has: (d) => payday.has(d) },
      { name: '土日', tip: '土日に出かける前に、使う金額を決めておく', has: isWeekend },
      { name: '平日', tip: '平日の帰り道に寄り道する日を、先に決めておく', has: (d) => !isWeekend(d) },
      { name: '月のはじめ(1〜10日)', tip: '月のはじめに、10日までに使う金額を決めておく', has: (d) => day(d) <= 10 },
      { name: '月のなかば(11〜20日)', tip: '10日に残りの金額を見て、20日までに使う分を決めておく', has: (d) => day(d) > 10 && day(d) <= 20 },
      { name: '月の終わり(21日以降)', tip: '20日に残りの金額を見て、月末までに使う分を決めておく', has: (d) => day(d) > 20 },
      ...[...'日月火水木金土'].map((w, i) => ({ name: `${w}曜日`, tip: `${w}曜日は、買う前にひと呼吸おく`, has: (d) => fromISO(d).getDay() === i })),
    ];
    return groups.map((g) => {
      const inDays = days.filter(g.has).length, outDays = days.length - inDays;
      const items = waste.filter((e) => g.has(e.date)), rest = waste.length - items.length;
      const rate = inDays ? items.length / inDays : 0, other = outDays ? rest / outDays : 0;
      return { name: g.name, tip: g.tip, has: g.has, count: items.length, amount: sum(items), lift: other ? rate / other : Infinity, days: recordedDays(items) };
    }).filter((g) => g.count >= MIN_WASTE && g.days >= 2 && g.lift >= 1.5).sort((a, b) => b.lift - a.lift || b.count - a.count).slice(0, 2);
  }

  // 終わっていない月や、記録のない月は null
  function letter(entries, offset, today, budget = 0) {
    const period = getPeriod('month', offset, today);
    if (period.end >= today) return null;
    const s = summarize(entries, 'month', offset, today, budget);
    if (!s.all.length) return null;
    const month = fromISO(period.start).getMonth() + 1, next = month % 12 + 1;
    const net = s.income - s.total, count = recordedDays(s.all), enough = count >= MIN_DAYS;
    const waste = s.current.filter((e) => e.waste);
    const canCompare = enough && recordedDays(s.previous) >= MIN_DAYS;
    const facts = [], when = [], todo = [];
    // open: 押すと開く一覧の題名と、そこに出す記録の条件
    const add = (list, kind, title, body, open) => list.push({ kind, title, body, ...(open && { open }) });
    const isWaste = (e) => e.waste && !isIncome(e);
    const wasteList = (part, has) => ({ title: `無駄だったかも${part && `・${part}`}`, pick: (e) => isWaste(e) && has(e) });

    // どんな月だった?
    if (s.income && s.total) {
      if (net < 0) add(facts, 'bad', `収入より${yen(-net)}多く使いました`, `収入${yen(s.income)}に対して、支出は${yen(s.total)}です。`);
      else add(facts, 'good', net ? `${yen(net)}残せました` : '収入と支出がちょうど同じでした', `収入${yen(s.income)}のうち${percent(s.total, s.income)}%を使いました。`);
    } else if (s.income) add(facts, 'info', `収入は${yen(s.income)}でした`, '支出の記録はありませんでした。');
    else add(facts, 'info', `支出は${yen(s.total)}でした`, '収入の記録がないので、残った金額は計算していません。');
    if (budget > 0 && s.total) {
      const left = budget - s.total;
      add(facts, left < 0 ? 'bad' : 'good', left < 0 ? `予算を${yen(-left)}超えました` : `予算内におさまりました(残り${yen(left)})`, `今の設定の予算${yen(budget)}とくらべています。`);
    }
    if (canCompare && s.prevTotal) {
      const diff = s.total - s.prevTotal, top = s.compare.find((c) => c.diff * diff > 0);
      if (diff) add(facts, diff > 0 ? 'warn' : 'good', `前の月より支出が${yen(Math.abs(diff))}${diff > 0 ? '増えました' : '減りました'}`,
        `一番${diff > 0 ? '増えた' : '減った'}のは${top.name}で、${yen(top.was)}から${yen(top.now)}になりました。`);
    }
    const big = [...s.categories].sort((a, b) => b.amount - a.amount)[0];
    if (big) add(facts, 'info', `一番多かったのは${big.name}`, `${yen(big.amount)}で、支出全体の${percent(big.amount, s.total)}%です。`);

    // 無駄づかいしやすいとき
    const found = enough ? habits(waste, s.all.filter((e) => e.category === 'salary'), s.days.map((d) => d.date)) : [];
    const groups = new Map();
    for (const e of waste) groups.set(nameOf(e), [...(groups.get(nameOf(e)) || []), e]);
    const repeat = [...groups].map(([name, items]) => ({ name, count: items.length, amount: sum(items) }))
      .filter((g) => g.count >= 2).sort((a, b) => b.amount - a.amount)[0];
    if (waste.length) add(when, 'warn', `「無駄かも」は${waste.length}件で${yen(s.wasteTotal)}`, `支出全体の${percent(s.wasteTotal, s.total)}%です。`, wasteList('', () => true));
    for (const h of found) add(when, 'warn', `${h.name}に多めでした`, `${waste.length}件のうち${h.count}件、${yen(h.amount)}がこのときの支出です。`, wasteList(h.name, (e) => h.has(e.date)));
    if (repeat) add(when, 'warn', `くり返していたのは「${repeat.name}」`, `${repeat.count}回で合計${yen(repeat.amount)}です。`, wasteList(repeat.name, (e) => nameOf(e) === repeat.name));
    if (!waste.length) add(when, 'info', '「無駄かも」の印はありませんでした', '印をつけておくと、どんなときに使いすぎやすいかがわかります。');
    else if (!found.length) add(when, 'info', '曜日や時期のかたよりは見つかりませんでした', enough && waste.length >= MIN_WASTE ? '特定の日に集中してはいませんでした。' : '記録がまだ少ないので、はっきりしたことは言えません。');

    // 次の月にやってみること(効果の大きい順に3つまで)
    const goal = Math.min(...[net < 0 && s.income, budget > 0 && s.total > budget && budget].filter(Boolean));
    if (Number.isFinite(goal)) add(todo, 'info', `支出を${yen(goal)}までにする`, `${month}月より${yen(s.total - goal)}少ない金額です。1週間あたり${yen(Math.floor(goal / new Date(fromISO(period.end).getFullYear(), fromISO(period.end).getMonth() + 2, 0).getDate() * 7))}が目安です。`);
    if (repeat) {
      const cut = Math.max(1, Math.round(repeat.count / 3));
      add(todo, 'info', `「${repeat.name}」を${repeat.count - cut}回までにする`, `${cut}回減らすと、およそ${yen(repeat.amount / repeat.count * cut)}浮きます。`);
    }
    if (found[0]) add(todo, 'info', found[0].tip, `${found[0].name}は、「無駄かも」がほかの日より多かったためです。`);
    const grew = canCompare && s.compare.filter((c) => !['home', 'health'].includes(c.id) && c.was > 0 && c.diff >= 1000 && c.diff / c.was >= 0.2)[0];
    if (grew) add(todo, 'info', `${grew.name}を${yen(grew.was)}くらいに戻す`, `前の月の金額です。${month}月はそれより${yen(grew.diff)}多く使いました。`);
    if (waste.length && !repeat && !found.length) {
      const top = [...waste].sort((a, b) => b.amount - a.amount)[0];
      add(todo, 'info', `「${nameOf(top)}」のような買い物は、一晩おいてから決める`, `「無駄かも」の中で一番大きい${yen(top.amount)}の支出でした。`);
    }
    if (!waste.length && s.total) add(todo, 'info', '買ってよかったか迷ったら「無駄かも」を押す', '次のおたよりで、無駄づかいしやすいときを調べられます。');
    if (!s.income) add(todo, 'info', '収入も記録する', 'いくら残せたかがわかるようになります。');

    const kinds = facts.map((f) => f.kind);
    const talk = kinds.includes('bad') ? ['worry', `${month}月は使いすぎちゃったにゃ。${next}月に取りもどすにゃ!`, 'sit']
      : s.total && s.wasteTotal / s.total >= 0.2 ? ['worry', `${month}月おつかれさまにゃ。へらせそうなところがあったにゃ`, 'sit']
        : net > 0 && s.total ? ['happy', `${month}月おつかれさまにゃ!ちゃんと残せてえらいにゃ〜`, 'coin']
          : ['happy', `${month}月おつかれさまにゃ!いっしょにふり返るにゃ`, 'wave'];
    return { month, next, talk, facts, when, todo: todo.slice(0, 3), few: enough ? '' : `記録があるのは${count}日分だけなので、参考程度に見てください。` };
  }

  const api = { letter };
  if (isNode) module.exports = api;
  root.KLetter = api;
})(typeof window !== 'undefined' ? window : globalThis);
