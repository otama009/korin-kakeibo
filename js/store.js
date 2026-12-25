// 記録の保存先。みんなに配るページ(GitHub Pages)とPCで直接開いたファイルではブラウザ内、claude.ai のページではアカウント専用の保存領域を使う。
(function (root) {
  const isNode = typeof module !== 'undefined';
  const { byId } = isNode ? require('./categories.js') : root.KKategori;
  const { toISO, fromISO } = isNode ? require('./parser.js') : root.KParser;

  let seq = 0;
  // 時刻順に並ぶID
  const newId = () => Date.now().toString(36) + (seq++ % 1296).toString(36).padStart(2, '0') + Math.random().toString(36).slice(2, 6);

  function sanitize(d) {
    const okDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(fromISO(s)) === s;
    const src = d && typeof d === 'object' ? d : {};
    const seen = new Set();
    const entries = (Array.isArray(src.entries) ? src.entries : [])
      .filter((e) => e && okDate(e.date) && Number.isInteger(e.amount) && e.amount > 0 && e.amount <= 1e9)
      .map((e) => {
        let id = String(e.id || '');
        if (!/^[a-z0-9]{1,40}$/.test(id) || seen.has(id)) id = newId();
        seen.add(id);
        return { id, date: e.date, amount: e.amount, memo: String(e.memo || '').slice(0, 200), note: String(e.note || '').slice(0, 500),
          category: Object.hasOwn(byId, e.category) ? e.category : 'other', waste: e.waste === true };
      })
      .sort((a, b) => (a.date + a.id < b.date + b.id ? -1 : 1));
    const pairs = Array.isArray(src.learned) ? src.learned : Object.entries(src.learned || {});
    const learned = Object.fromEntries(pairs.filter((p) => Array.isArray(p) && typeof p[0] === 'string' && Object.hasOwn(byId, p[1])));
    const layout = [...new Set(Array.isArray(src.layout) ? src.layout : [])].filter((x) => typeof x === 'string' && /^[a-z]{1,20}$/.test(x)).slice(0, 30);
    return { entries, learned, layout, budget: Number(src.budget) > 0 ? Math.round(Number(src.budget)) : 0 };
  }

  function localStore({ onData, onStatus }) {
    const KEY = isTrial(location) ? 'kakeibo.meisai.v1' : 'kakeibo.v1';
    function load() {
      const raw = localStorage.getItem(KEY);
      if (!raw) return sanitize({});
      try { return sanitize(JSON.parse(raw)); } catch {
        localStorage.setItem(`${KEY}.broken.${Date.now()}`, raw); // 読めないデータも消さずに残す
        return sanitize({});
      }
    }
    return {
      cloud: false,
      start() {
        onStatus('ready'); onData(load());
        addEventListener('storage', (ev) => { if (ev.key === KEY) onData(load()); });
      },
      save(data) {
        try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch { onStatus('error'); return false; }
      },
    };
  }

  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  function merge(base, patch) {
    const out = { ...base };
    for (const [k, v] of Object.entries(patch)) out[k] = isObj(v) ? merge(isObj(out[k]) ? out[k] : {}, v) : v;
    return out;
  }

  // 月ごとの文書 m-YYYY-MM = { entries: { id: {...} または null(削除済み) } } と settings に分けて保存する。
  // 変えた項目だけを送るので、スマホとPCで別々に記録しても消し合わない。
  function cloudStore({ onData, onStatus, claude, retryMs = 8000 }) {
    let docs = {}, col = null, ready = false, retry = null;
    const queued = {}, sending = {};

    const view = () => [sending, queued].reduce((d, layer) => merge(d, layer), docs);
    function toData(all) {
      const entries = [];
      for (const [id, body] of Object.entries(all)) {
        if (id.startsWith('m-')) for (const [eid, e] of Object.entries(body.entries || {})) if (e) entries.push({ ...e, id: eid });
      }
      return sanitize({ entries, ...(all.settings || {}) });
    }
    const status = () => { if (ready && !retry) onStatus(Object.keys(sending).length || Object.keys(queued).length ? 'saving' : 'ready'); };

    async function send(id) {
      if (sending[id] || !queued[id]) return;
      const patch = sending[id] = queued[id];
      delete queued[id];
      status();
      const ref = col.doc(id);
      try {
        if (docs[id]) await ref.update(patch).catch((e) => { if (e?.code === 'invalid_argument') return ref.set(merge(docs[id] || {}, patch)); throw e; });
        else await ref.set(patch);
        docs = { ...docs, [id]: merge(docs[id] || {}, patch) };
        delete sending[id];
      } catch {
        delete sending[id];
        queued[id] = merge(patch, queued[id] || {});
        onStatus('error');
        retry ||= setTimeout(() => { retry = null; Object.keys(queued).forEach(send); }, retryMs);
        return;
      }
      if (queued[id]) send(id); else status();
    }

    return {
      cloud: true,
      async start() {
        const slow = setTimeout(() => onStatus('slow'), 10000);
        const stop = () => { clearTimeout(slow); ready = false; onStatus('off'); };
        try {
          const [db, user] = await Promise.all([claude?.use('db'), claude?.use('user')]);
          const uid = await user?.id();
          if (!db || !uid) return stop();
          col = db.collection('data/users/' + uid);
          col.onSnapshot((snap) => {
            docs = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
            if (!snap.metadata.fromCache) { clearTimeout(slow); ready = true; status(); }
            onData(toData(view()));
          }, stop);
        } catch { stop(); }
      },
      save(data) {
        if (!ready) return false;
        const old = view(), next = {}, patches = {};
        for (const { id, ...e } of data.entries) (next['m-' + e.date.slice(0, 7)] ||= {})[id] = e;
        for (const month of new Set([...Object.keys(old).filter((k) => k.startsWith('m-')), ...Object.keys(next)])) {
          const was = old[month]?.entries || {}, now = next[month] || {}, diff = {};
          const same = (a, b) => a && ['date', 'amount', 'memo', 'note', 'category', 'waste'].every((k) => (a[k] ?? '') === (b[k] ?? ''));
          for (const id of Object.keys(now)) if (!same(was[id], now[id])) diff[id] = now[id];
          for (const id of Object.keys(was)) if (was[id] && !now[id]) diff[id] = null;
          if (Object.keys(diff).length) patches[month] = { entries: diff };
        }
        const settings = { budget: data.budget, learned: Object.entries(data.learned), layout: data.layout || [] };
        const before = { budget: old.settings?.budget || 0, learned: old.settings?.learned || [], layout: old.settings?.layout || [] };
        if (JSON.stringify(settings) !== JSON.stringify(before)) patches.settings = settings;
        for (const [id, p] of Object.entries(patches)) { queued[id] = merge(queued[id] || {}, p); send(id); }
        return true;
      },
    };
  }

  // 知らない場所では端末に保存しない。claude.ai で接続に失敗したとき、黙って別の場所に記録してしまうのを防ぐ
  const isLocal = ({ protocol, hostname }) => protocol === 'file:' || hostname === 'localhost' || hostname.endsWith('.github.io');
  // お試し版(…/meisai/)は同じサイトに置くので、いつもの記録と混ざらないように保存場所を分ける
  const isTrial = ({ pathname }) => /\/meisai\//.test(pathname || '');
  function createStore(handlers) {
    return root.claude?.use || !isLocal(location) ? cloudStore({ ...handlers, claude: root.claude }) : localStore(handlers);
  }

  const api = { sanitize, newId, createStore, cloudStore, isLocal, isTrial };
  if (isNode) module.exports = api;
  root.KStore = api;
})(typeof window !== 'undefined' ? window : globalThis);
