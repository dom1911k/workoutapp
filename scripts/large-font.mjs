/**
 * Android's large system font, as its web view does it: every font size and line height in px
 * times k, everything else (buttons, gaps) stays. Can be called again; it starts from the original.
 */
export const largeFont = (page, k) =>
  page.evaluate((k) => {
    const all = (list, f) => {
      for (const r of list) {
        if (r.style) f(r.style);
        if (r.cssRules) all(r.cssRules, f);
      }
    };
    window.fontBase ??= new Map();
    for (const s of document.styleSheets)
      all(s.cssRules, (st) => {
        for (const p of ['font-size', 'line-height']) {
          const now = window.fontBase.get(st)?.[p] ?? st.getPropertyValue(p);
          if (!/^[\d.]+px$/.test(now)) continue;
          window.fontBase.set(st, { ...window.fontBase.get(st), [p]: now });
          st.setProperty(p, `${parseFloat(now) * k}px`);
        }
      });
  }, k);
