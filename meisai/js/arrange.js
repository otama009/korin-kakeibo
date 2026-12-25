// 画面の配置換え。欄を長押しすると並べ替えモードになり、そのままドラッグで動かせる。
// モード中は各欄を見出しだけの帯に縮める(CSS の .arranging)。↑↓ボタンでも動かせる。
(function () {
  const HOLD = 500, SLOP = 10;

  function createArrange({ root, labels, canStart, onStart, onChange, onEnd }) {
    const blocks = () => [...root.querySelectorAll(':scope > [data-block]')];
    const order = () => blocks().map((b) => b.dataset.block);
    let active = false, press = null, drag = null;

    function apply(saved) {
      const known = Object.keys(labels), want = saved.filter((id) => known.includes(id));
      const next = [...want, ...known.filter((id) => !want.includes(id))];
      if (next.join() !== order().join()) next.forEach((id) => root.append(root.querySelector(`:scope > [data-block="${id}"]`)));
    }

    function button(text, label, onclick) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = text; b.setAttribute('aria-label', label); b.addEventListener('click', onclick);
      return b;
    }
    function grip(block) {
      const name = labels[block.dataset.block], g = document.createElement('div'), t = document.createElement('span');
      g.className = 'grip'; t.className = 'grow'; t.textContent = `≡ ${name}`;
      const step = (dir) => (ev) => {
        const list = blocks(), to = list[list.indexOf(block) + dir];
        if (!to) return;
        if (dir < 0) to.before(block); else to.after(block);
        ev.currentTarget.focus(); onChange(order());
      };
      g.append(t, button('↑', `${name}を上へ`, step(-1)), button('↓', `${name}を下へ`, step(1)));
      return g;
    }

    function start() {
      if (active || !canStart()) return false;
      active = true; onStart();
      blocks().forEach((b) => b.append(grip(b)));
      root.classList.add('arranging');
      return true;
    }
    function stop() {
      if (!active) return;
      drop(); active = false;
      root.classList.remove('arranging');
      root.querySelectorAll('.grip').forEach((g) => g.remove());
      onEnd();
    }

    function pick(block, y) {
      const ghost = document.createElement('div');
      ghost.className = 'drag-ghost'; ghost.textContent = `≡ ${labels[block.dataset.block]}`;
      document.body.append(ghost);
      drag = { block, ghost, y, before: order().join() };
      block.classList.add('dragging');
      place(y); requestAnimationFrame(edge);
      try { navigator.vibrate?.(15); } catch { /* 振動しない端末 */ }
    }
    function place(y) {
      drag.y = y;
      const r = root.getBoundingClientRect(), g = drag.ghost.style;
      g.left = r.left + 'px'; g.width = r.width + 'px'; g.top = y - 28 + 'px';
      const rest = blocks().filter((b) => b !== drag.block);
      const next = rest.find((b) => { const q = b.getBoundingClientRect(); return y < q.top + q.height / 2; });
      if (next) { if (drag.block.nextElementSibling !== next) next.before(drag.block); } else if (root.lastElementChild !== drag.block) root.append(drag.block);
    }
    // 画面の端では自動でスクロールする
    function edge() {
      if (!drag) return;
      const d = drag.y < 90 ? -7 : drag.y > innerHeight - 60 ? 7 : 0;
      if (d) { scrollBy(0, d); place(drag.y); }
      requestAnimationFrame(edge);
    }
    function drop() {
      clearTimeout(press?.timer); press = null;
      if (!drag) return;
      const { block, ghost, before } = drag;
      drag = null; ghost.remove(); block.classList.remove('dragging');
      if (order().join() !== before) onChange(order());
      // 指を離したときに、下のボタンが押されないようにする
      const eat = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
      addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', eat, { capture: true }), 350);
    }

    root.addEventListener('pointerdown', (ev) => {
      const block = ev.target.closest('[data-block]');
      if (!block || !ev.isPrimary || ev.button || drag) return;
      if (active) { if (!ev.target.closest('button')) { ev.preventDefault(); pick(block, ev.clientY); } return; }
      if (ev.target.closest('input, textarea, select, #entry-form')) return;
      clearTimeout(press?.timer);
      press = { x: ev.clientX, y: ev.clientY, touch: ev.pointerType !== 'mouse' };
      press.timer = setTimeout(() => { const y = press.y; press = null; if (start()) { getSelection()?.removeAllRanges(); pick(block, y); } }, HOLD);
    });
    addEventListener('pointermove', (ev) => {
      if (drag) { place(ev.clientY); return; }
      if (press && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > SLOP) { clearTimeout(press.timer); press = null; }
    });
    addEventListener('pointerup', drop);
    addEventListener('pointercancel', drop);
    addEventListener('touchmove', (ev) => { if (drag && ev.cancelable) ev.preventDefault(); }, { passive: false });
    root.addEventListener('contextmenu', (ev) => { if (drag || press?.touch) ev.preventDefault(); });

    return { apply, start, stop, isActive: () => active };
  }

  window.KArrange = { createArrange };
})();
