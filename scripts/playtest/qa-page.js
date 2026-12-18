// Внедряется в страницу (addInitScript): помощники плейтеста поверх window.__game (только dev-сервер).
(() => {
  const W = 640, H = 400;
  const qa = {};

  qa.ready = () => !!(window.__game && window.__game.scene && window.__game.scene.getScenes(true).length);

  /** Активные сцены (кроме Boot). */
  qa.scenes = () => window.__game.scene.getScenes(true).map((s) => s.sys.settings.key).filter((k) => k !== 'Boot');
  qa.scene = (key) => window.__game.scene.getScene(key || qa.scenes()[0]);

  function effVisible(o) {
    let a = 1;
    for (let p = o; p; p = p.parentContainer) {
      if (p.visible === false) return 0;
      if (typeof p.alpha === 'number') a *= p.alpha;
    }
    return a;
  }

  /** Обход дисплей-листа в порядке отрисовки. */
  function walk(scene) {
    const out = [];
    const dl = scene.sys.displayList;
    dl.depthSort();
    const rec = (list, root) => {
      for (const o of list) {
        out.push({ o, root: root || o });
        if (o.list && o.type === 'Container') {
          const kids = [...o.list];
          rec(kids, root || o);
        }
      }
    };
    rec(dl.list, null);
    return out;
  }

  function screenRect(scene, o) {
    let b;
    try { b = o.getBounds(); } catch { return null; }
    const cam = scene.cameras.main;
    // scrollFactor берём у корневого контейнера/объекта
    let sf = o.scrollFactorX;
    for (let p = o.parentContainer; p; p = p.parentContainer) sf = p.scrollFactorX;
    const dx = sf === 0 ? 0 : cam.scrollX * sf;
    return { x: b.x - dx, y: b.y, w: b.width, h: b.height };
  }

  function labelOf(o) {
    if (o.type === 'Text') return o.text;
    if (o.list) {
      const t = o.list.find((c) => c.type === 'Text');
      if (t) return t.text;
    }
    return '';
  }

  /** Индекс последнего модального «затемнителя» (полноэкранный интерактивный прямоугольник). */
  function topBlocker(items) {
    let idx = -1;
    items.forEach((it, i) => {
      const o = it.o;
      if (o.type === 'Rectangle' && o.input && o.input.enabled && effVisible(o) > 0 && o.fillAlpha >= 0.3 && o.width >= W - 1 && o.height >= H - 30) idx = i;
    });
    return idx;
  }

  /** Интерактивные объекты сцены (кнопки, зоны, карты) с экранными прямоугольниками. */
  qa.targets = (key) => {
    const scene = qa.scene(key);
    const items = walk(scene);
    const blk = topBlocker(items);
    const out = [];
    items.forEach((it, i) => {
      const o = it.o;
      if (!o.input || !o.input.enabled) return;
      const a = effVisible(o);
      if (a <= 0) return;
      const r = screenRect(scene, o);
      if (!r) return;
      out.push({ i, label: labelOf(o), type: o.type, x: r.x, y: r.y, w: r.w, h: r.h, cx: r.x + r.w / 2, cy: r.y + r.h / 2, alpha: a, covered: i < blk, blocker: i === blk });
    });
    return out;
  };

  /** Найти кнопку по подстроке/регэкспу подписи (только не перекрытые модалкой и включённые). */
  qa.find = (pattern, key) => {
    const re = new RegExp(pattern, 'i');
    const list = qa.targets(key).filter((t) => !t.covered && re.test(t.label || ''));
    return list.length ? list[list.length - 1] : null;
  };

  /** Аудит экрана: тексты за 640×400, перекрытия текстов, подписи шире кнопки, тач-цели < 24. */
  qa.audit = (key) => {
    const scene = qa.scene(key);
    const items = walk(scene);
    const blk = topBlocker(items);
    const texts = [];
    const issues = [];
    items.forEach((it, i) => {
      const o = it.o;
      if (i < blk) return;
      if (o.type !== 'Text' || !o.text || !o.text.trim()) return;
      if (effVisible(o) < 0.2) return;
      const r = screenRect(scene, o);
      if (!r || r.w < 1) return;
      // мировые тексты прогулки вне камеры — пропускаем
      if (r.x > W || r.x + r.w < 0) return;
      texts.push({ text: o.text.replace(/\n/g, ' / ').slice(0, 60), r, parent: o.parentContainer ? labelOf(o.parentContainer) : null, inButton: !!(o.parentContainer && o.parentContainer.input) });
      if (r.x < -0.5 || r.y < -0.5 || r.x + r.w > W + 0.5 || r.y + r.h > H + 0.5) issues.push({ kind: 'out', text: o.text.slice(0, 60), r });
      const pc = o.parentContainer;
      if (pc && pc.input && pc.width && r.w > pc.width - 4) issues.push({ kind: 'labelWide', text: o.text.slice(0, 60), w: Math.round(r.w), btnW: pc.width });
    });
    for (let a = 0; a < texts.length; a++)
      for (let b = a + 1; b < texts.length; b++) {
        const A = texts[a].r, B = texts[b].r;
        const ix = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
        const iy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
        if (ix > 2 && iy > 2) issues.push({ kind: 'overlap', a: texts[a].text, b: texts[b].text, ix: Math.round(ix), iy: Math.round(iy) });
      }
    for (const t of qa.targets(key)) {
      if (t.covered || t.blocker) continue;
      if (t.w >= W - 1 && t.h >= H - 30) continue; // полноэкранные зоны (ускорение)
      if (t.w < 24 || t.h < 24) issues.push({ kind: 'small', label: (t.label || t.type).slice(0, 40), w: Math.round(t.w), h: Math.round(t.h) });
      if (t.x < -0.5 || t.y < -0.5 || t.x + t.w > W + 0.5 || t.y + t.h > H + 0.5) issues.push({ kind: 'targetOut', label: (t.label || t.type).slice(0, 40), r: [t.x, t.y, t.w, t.h].map(Math.round) });
    }
    return { scene: scene.sys.settings.key, texts: texts.length, issues };
  };

  window.__qa = qa;
})();
