// 「昨日スーパーで3200円とカフェ500円」のような文章を支出の一覧に変換する。
(function (root) {
  const { CATEGORIES, CONVENIENCE_WORDS, MEAL_WORDS } = typeof module !== 'undefined' ? require('./categories.js') : root.KKategori;

  const pad = (n) => String(n).padStart(2, '0');
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (iso, n) => { const d = fromISO(iso); d.setDate(d.getDate() + n); return toISO(d); };
  const normalize = (s) => String(s).normalize('NFKC').toLowerCase().trim();

  const KANJI = '〇一二三四五六七八九';

  function parseNumber(str) {
    let total = 0, section = 0, num = '', lastUnit = 1;
    const units = { 十: 10, 百: 100, 千: 1000 };
    for (const ch of str) {
      if (KANJI.includes(ch)) num += KANJI.indexOf(ch);
      else if (/[\d.]/.test(ch)) num += ch;
      else if (units[ch]) { section += (num === '' ? 1 : Number(num)) * units[ch]; num = ''; lastUnit = units[ch]; }
      else if (ch === '万') { total += (section + Number(num || 0) || 1) * 10000; section = 0; num = ''; lastUnit = 10000; }
    }
    let tail = Number(num || 0);
    // 「2万5」「3千5」は口語で 25000 / 3500
    if (/[万千]\d$/.test(str)) tail *= lastUnit / 10;
    return Math.round(total + section + tail);
  }

  function makeDate(y, m, d) {
    const x = new Date(y, m - 1, d);
    return x.getMonth() === m - 1 && x.getDate() === d ? toISO(x) : null;
  }

  const DATE_RE = new RegExp([
    '一昨日|おととい|昨日|きのう|昨夜|昨晩|ゆうべ|今日|きょう|本日|今朝|今夜|今晩',
    '(\\d{1,2})日前',
    '(?:(\\d{4})[年/])?(\\d{1,2})(?:月|/)(\\d{1,2})(?:日(?!間)|(?![\\d/]))',
    '(\\d{1,2})日(?![間分用])',
    '(先週の?)?([月火水木金土日])曜日?',
  ].join('|'), 'g');

  function resolveDate(m, today) {
    const [w, ago, year, month, day, dayOnly, lastWeek, dow] = m;
    if (/^(一昨日|おととい)$/.test(w)) return addDays(today, -2);
    if (/^(昨日|きのう|昨夜|昨晩|ゆうべ)$/.test(w)) return addDays(today, -1);
    if (ago) return addDays(today, -Number(ago));
    const now = fromISO(today);
    if (month) {
      if (year) return makeDate(+year, +month, +day);
      const iso = makeDate(now.getFullYear(), +month, +day);
      return iso && iso > today ? makeDate(now.getFullYear() - 1, +month, +day) : iso;
    }
    if (dayOnly) {
      const iso = makeDate(now.getFullYear(), now.getMonth() + 1, +dayOnly);
      if (iso && iso <= today) return iso;
      const p = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return makeDate(p.getFullYear(), p.getMonth() + 1, +dayOnly);
    }
    if (dow) {
      const target = '月火水木金土日'.indexOf(dow);
      const cur = (now.getDay() + 6) % 7;
      if (lastWeek) return addDays(today, target - cur - 7);
      return addDays(today, -((cur - target + 7) % 7));
    }
    return today;
  }

  const N = `[\\d.${KANJI}十百千万]+`;
  const STRICT = `¥\\s*(\\d+)(?:\\s*円)?|(${N})\\s*(?:円|えん)(?:分|くらい|ぐらい|ほど)?`;
  // 「円」なしは、前後が区切られている数字だけ金額とみなす(iPhone15 や 3個 を拾わない)
  const BARE = `(?<![a-z\\d.\\-])(\\d[\\d.万千百]*)(?=\\s|$|[とで、。!])`;
  const LOOSE = `(?<![a-z\\d.\\-])(\\d[\\d.万千百]*)(?![\\d.万千百個本人回杯枚月日時分つ/:%件歳年階袋gkml])`;

  function findAmounts(text) {
    const run = (src) => [...text.matchAll(new RegExp(src, 'g'))]
      .map((m) => {
        const bare = m[1] === undefined && m[2] === undefined;
        return { start: m.index, end: m.index + m[0].length, bare, value: parseNumber(m[1] ?? m[2] ?? m[3]) };
      })
      .filter((a) => a.value > 0 && a.value <= 1e9 && (!a.bare || a.value >= 10));
    const found = run(`${STRICT}|${BARE}`);
    return found.length ? found : run(`${STRICT}|${LOOSE}`);
  }

  const VERB = '(?:お金)?(?:を|に|で|が|も)?(?:使|つか|買|払|支払|かか|食べ|飲|行|もら|入|受け取)(?:った|いました|りました|って|いまして|た|ました|て|んだ|みました|きました)(?:よ|ね|から|ので)?|(?:でした|だった|です|だよ|ね)';
  const LEAD = /^(?:と(?!んかつ|んこつ|ん汁|り|うふ|うがらし|まと|ろろ|けい)|の(?!り|ど|み)|を|で(?!んき)|は(?!さみ|ちみつ|がき|ぶらし)|が(?!む|ちゃ)|に(?!く|んじん|ゅう|っと)|も(?!やし|ち|も|つ))/;

  function cleanLabel(raw, afterAmount) {
    let s = raw.replace(/[\u0001-\u0002]/g, ' ').replace(/[、。!!??・]/g, ' ').trim();
    if (afterAmount) s = s.replace(new RegExp(`^(?:${VERB})`), '');
    s = s.replace(new RegExp(`(?:${VERB})+\\s*$`), '').trim();
    if (afterAmount && s.length > 2) s = s.replace(LEAD, '').trim();
    s = s.replace(/^(?:あと|それと|それから|そして|えっと|えーと)\s*/, '').trim();
    if (/^[とのをではがにも]$/.test(s)) return '';
    const cut = s.replace(/(?:には|では|とか|(?<![うか])に|[でをがはとのへ])$/, '').trim();
    return cut.length >= 2 ? cut : s;
  }

  const GAIN = /もらった|もらいました|受け取った|受け取りました|入った|入りました|入金|振り込まれ|売れた|売れました/;
  const incomeOr = (id) => (CATEGORIES.find((c) => c.id === id).income ? id : 'extra');

  // 英字の言葉は単語としてだけ探す(「ai」が hair や email に当たらないように)
  function findWord(text, word) {
    // 「傘1本」「日本」の「本」は書籍ではない
    if (word === '本') return text.search(/(?<![\d一二三四五六七八九十数何日])本/);
    if (!/^[a-z0-9]+$/.test(word)) return text.lastIndexOf(word);
    const hits = [...text.matchAll(new RegExp(`(?<![a-z])${word}(?![a-z])`, 'g'))];
    return hits.length ? hits.at(-1).index : -1;
  }
  const hasAny = (text, words) => words.some((w) => normalize(text).includes(w));
  const isConvenience = (memo) => hasAny(memo, CONVENIENCE_WORDS);

  function categorize(label, learned = {}, note = '') {
    const text = normalize(label);
    if (!text) return 'other';
    if (Object.hasOwn(learned, text)) return learned[text];
    // 「Uberの売上」「コンビニのバイト代」は収入なので、支出向けの優先ルールを使わない
    const income = CATEGORIES.some((c) => c.income && hasAny(text, [...c.alias, ...c.strong]));
    if (isConvenience(text) && !income) {
      return hasAny(`${text} ${note}`, MEAL_WORDS) ? 'food' : 'fun';
    }
    const known = Object.keys(learned).filter((k) => k.length >= 2 && text.includes(k)).sort((a, b) => b.length - a.length)[0];
    if (known) return learned[known];
    let best = null;
    for (const c of CATEGORIES) {
      if (normalize(c.name) === text) return c.id;
      for (const [rank, words] of [[3, (!income && c.top) || []], [2, c.strong], [2, c.alias], [1, c.weak]]) {
        for (const w of words) {
          const pos = findWord(text, w);
          if (pos < 0) continue;
          // 「スーパーで洗剤」: 品目 > 店名、長い一致 > 短い一致、後ろ > 前
          const score = [rank, w.length, pos];
          const diff = best ? score.map((v, i) => v - best.score[i]).find((v) => v !== 0) || 0 : 1;
          if (diff > 0) best = { id: c.id, score };
        }
      }
    }
    return best ? best.id : 'other';
  }

  function parse(input, { today = toISO(new Date()), learned = {}, note = '' } = {}) {
    let text = String(input).normalize('NFKC').toLowerCase().replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
    const original = String(input).normalize('NFKC').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
    const keepCase = original.length === text.length;
    const dates = [];
    const mark = (src) => src.replace(DATE_RE, (...m) => {
      const iso = resolveDate(m, today);
      if (!iso) return m[0];
      dates.push(iso);
      return `\u0001${'\u0002'.repeat(dates.length)}\u0001`;
    }).replace(/(\u0001\u0002+\u0001)(?:に(?!く|んじん)|の(?!り)|は(?!さみ|ちみつ))/g, '$1');
    text = mark(keepCase ? original : text);
    const amountsOf = (s) => findAmounts(s.toLowerCase());

    // 金額を1つ以上含むかたまりに分ける
    const chunks = [];
    let buf = '';
    for (const part of text.split(/[、。,;\n]|(?=\u0001\u0002+\u0001)/)) {
      if (amountsOf(buf).length && (amountsOf(part).length || /\u0001/.test(part))) { chunks.push(buf); buf = part; }
      else buf += (buf ? ' ' : '') + part;
    }
    if (amountsOf(buf).length) chunks.push(buf);
    else if (chunks.length) chunks[chunks.length - 1] += ' ' + buf;

    const items = [];
    let date = today;
    for (const chunk of chunks) {
      const dm = chunk.match(/\u0001(\u0002+)\u0001/);
      if (dm) date = dates[dm[1].length - 1];
      const am = amountsOf(chunk);
      const gaps = [];
      let pos = 0;
      am.forEach((a) => { gaps.push(chunk.slice(pos, a.start)); pos = a.end; });
      gaps.push(chunk.slice(pos));
      const labels = gaps.map((g, i) => cleanLabel(g, i > 0));
      const labelFirst = labels[0] !== '';
      am.forEach((a, i) => {
        let memo = labelFirst ? labels[i] : labels[i + 1];
        if (!memo && i === am.length - 1) memo = labels[i + 1];
        const gained = GAIN.test(am.length === 1 ? chunk : (gaps[i + 1].match(/^\s*(?:を)?(?:もら|受け取|入).*/) || [''])[0]);
        const category = categorize(memo || '', learned, note);
        const id = gained ? incomeOr(category) : category;
        const spent = !CATEGORIES.find((c) => c.id === id).income;
        items.push({ date, amount: a.value, memo: memo || '', category: id, waste: spent && isConvenience(memo || '') });
      });
    }
    return items;
  }

  const api = { parse, categorize, isConvenience, parseNumber, normalize, toISO, fromISO, addDays };
  if (typeof module !== 'undefined') module.exports = api;
  root.KParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
