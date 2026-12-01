// H1–H12 现成版式实时预览样片（Canvas 2D，与 _公共函数.js 共用基础工具）
(function () {
  function rrect(c, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + rr, y);
    c.arcTo(x + w, y, x + w, y + h, rr);
    c.arcTo(x + w, y + h, x, y + h, rr);
    c.arcTo(x, y + h, x, y, rr);
    c.arcTo(x, y, x + w, y, rr);
    c.closePath();
  }

  const LAYOUTS = {
    H1: { bg: '#f2e9d2', ink: '#1d2a68', accent: '#f6c23e', sub: '#8c7a55', title: 'BIENNALE', cn: '暖羊皮纸 · 太阳黄光晕', mode: 'halo', serif: true },
    H2: { bg: '#faf6ed', ink: '#111111', accent: '#ffde59', accent2: '#ff7eb6', sub: '#333333', title: 'BLOCKFRAME', cn: '新粗野主义 · 硬投影框', mode: 'brutal', serif: false },
    H3: { bg: '#f5f2ea', ink: '#0f172a', accent: '#1d4ed8', accent2: '#60a5fa', sub: '#475569', title: 'BLUE PRO', cn: '羊皮纸底 · 钴蓝专业版式', mode: 'split', serif: false },
    H4: { bg: '#fbf6ec', ink: '#18181b', accent: '#dc2626', sub: '#71717a', title: 'Bold Poster', cn: '杂志封面 · 倾斜衬线大字', mode: 'poster', serif: true },
    H5: { bg: '#f3ece0', ink: '#141414', accent: '#ea580c', sub: '#525252', title: 'BROADSIDE', cn: '工业报纸 · 火橙色强调', mode: 'newspaper', serif: false },
    H6: { bg: '#faf5ec', ink: '#1c1917', accent: '#f472b6', accent2: '#34d399', sub: '#57534e', title: 'Capsule', cn: '胶囊容器 · 糖果杂志风', mode: 'capsule', serif: true },
    H7: { bg: '#f6f2ea', ink: '#1c1917', accent: '#8c7e6a', sub: '#78716c', title: 'Cartesian', cn: '极简留白 · 坐标细线', mode: 'cartesian', serif: true },
    H8: { bg: '#f4f1e8', ink: '#1e3a8a', accent: '#2563eb', sub: '#475569', title: 'Cobalt Grid', cn: '钴蓝网格 · 报刊编辑感', mode: 'grid', serif: true },
    H9: { bg: '#fdf6ee', ink: '#1f2937', accent: '#f9614b', sub: '#6b7280', title: 'CORAL ISSUE', cn: '全大写标题 · 珊瑚主色', mode: 'coral', serif: false },
    H10: { bg: '#faf5ec', ink: '#111827', accent: '#2563eb', accent2: '#f43f5e', accent3: '#facc15', sub: '#374151', title: 'CREATIVE', cn: '饱和糖果色 · 粗黑大字', mode: 'creative', serif: false },
    H11: { bg: '#fff9ec', ink: '#2b2b2b', accent: '#fde047', accent2: '#fbcfe8', accent3: '#bbf7d0', sub: '#525252', title: 'Daisy Days', cn: '花园粉彩 · 炭灰描边', mode: 'daisy', serif: false },
    H12: { bg: '#f9f5eb', ink: '#1b4332', accent: '#f2c6c2', accent2: '#2d6a4f', sub: '#52796f', title: 'Editorial Forest', cn: '森林绿 · 柔和粉杂志风', mode: 'editorial', serif: true },
  };

  Object.keys(LAYOUTS).forEach((id) => {
    const cfg = LAYOUTS[id];
    S[id] = (c, w, h, t) => {
      const m = Math.min(w, h);
      const p = eOut(clamp((t % 4.5) / 0.85, 0, 1));
      c.fillStyle = cfg.bg;
      c.fillRect(0, 0, w, h);

      if (cfg.mode === 'halo') {
        glowDot(c, w * 0.72, h * 0.34, m * (0.48 + 0.05 * Math.sin(t * 1.8)), cfg.accent, 0.72);
        c.strokeStyle = cfg.ink; c.lineWidth = 1;
        c.strokeRect(w * 0.07, h * 0.1, w * 0.86, h * 0.8);
      } else if (cfg.mode === 'brutal') {
        const bx = w * 0.1, by = h * 0.14, bw = w * 0.8, bh = h * 0.72;
        c.fillStyle = '#111111'; c.fillRect(bx + 7, by + 7, bw, bh);
        c.fillStyle = '#ffffff'; c.fillRect(bx, by, bw, bh);
        c.strokeStyle = '#111111'; c.lineWidth = 3.5; c.strokeRect(bx, by, bw, bh);
        c.fillStyle = cfg.accent; c.fillRect(bx, by, bw * p, h * 0.14);
        c.strokeRect(bx, by, bw, h * 0.14);
        c.fillStyle = cfg.accent2; c.fillRect(bx + bw * 0.68, by + bh * 0.66, bw * 0.24, bh * 0.22);
        c.strokeRect(bx + bw * 0.68, by + bh * 0.66, bw * 0.24, bh * 0.22);
      } else if (cfg.mode === 'split') {
        c.fillStyle = cfg.accent; c.fillRect(0, 0, w * 0.30 * p, h);
        c.fillStyle = cfg.accent2; c.fillRect(w * 0.36, h * 0.72, w * 0.52 * p, 6);
      } else if (cfg.mode === 'poster') {
        c.fillStyle = cfg.accent;
        c.fillRect(w * 0.08, h * 0.14, w * 0.28 * p, 10);
        c.beginPath(); c.arc(w * 0.82, h * 0.28, m * 0.13 * p, 0, TAU); c.fill();
      } else if (cfg.mode === 'newspaper') {
        c.fillStyle = cfg.ink; c.fillRect(w * 0.08, h * 0.13, w * 0.84, 5);
        c.fillRect(w * 0.08, h * 0.84, w * 0.84, 3);
        c.fillStyle = cfg.accent; c.fillRect(w * 0.08, h * 0.18, w * 0.34 * p, h * 0.09);
      } else if (cfg.mode === 'capsule') {
        c.fillStyle = cfg.accent; rrect(c, w * 0.10, h * 0.18, w * 0.44 * p, h * 0.24, h * 0.12); c.fill();
        c.fillStyle = cfg.accent2; rrect(c, w * 0.44, h * 0.58, w * 0.46 * p, h * 0.22, h * 0.11); c.fill();
      } else if (cfg.mode === 'cartesian') {
        c.strokeStyle = 'rgba(140,126,106,0.35)'; c.lineWidth = 1;
        c.beginPath(); c.moveTo(w * 0.5, h * 0.08); c.lineTo(w * 0.5, h * 0.92);
        c.moveTo(w * 0.08, h * 0.5); c.lineTo(w * 0.92, h * 0.5); c.stroke();
        c.fillStyle = cfg.accent; c.beginPath(); c.arc(w * 0.5, h * 0.5, 5, 0, TAU); c.fill();
      } else if (cfg.mode === 'grid') {
        c.strokeStyle = 'rgba(37,99,235,0.18)'; c.lineWidth = 1;
        for (let x = w * 0.08; x <= w * 0.92; x += w * 0.14) { c.beginPath(); c.moveTo(x, h * 0.08); c.lineTo(x, h * 0.92); c.stroke(); }
        for (let y = h * 0.12; y <= h * 0.88; y += h * 0.19) { c.beginPath(); c.moveTo(w * 0.08, y); c.lineTo(w * 0.92, y); c.stroke(); }
      } else if (cfg.mode === 'coral') {
        c.fillStyle = cfg.accent; c.fillRect(w * 0.08, h * 0.66, w * 0.84 * p, h * 0.18);
      } else if (cfg.mode === 'creative') {
        c.fillStyle = cfg.accent; rrect(c, w * 0.08, h * 0.14, w * 0.34, h * 0.30, 14); c.fill();
        c.fillStyle = cfg.accent2; c.beginPath(); c.arc(w * 0.80, h * 0.30, m * 0.16 * p, 0, TAU); c.fill();
        c.fillStyle = cfg.accent3; rrect(c, w * 0.48, h * 0.62, w * 0.42 * p, h * 0.22, 14); c.fill();
      } else if (cfg.mode === 'daisy') {
        const bx = w * 0.10, by = h * 0.16, bw = w * 0.80, bh = h * 0.68;
        c.fillStyle = '#2b2b2b'; rrect(c, bx + 5, by + 5, bw, bh, 18); c.fill();
        c.fillStyle = cfg.accent2; rrect(c, bx, by, bw, bh, 18); c.fill();
        c.strokeStyle = '#2b2b2b'; c.lineWidth = 3; c.stroke();
        // 旋转小雏菊
        c.save(); c.translate(w * 0.78, h * 0.32); c.rotate(t * 0.8);
        c.fillStyle = '#ffffff';
        for (let i = 0; i < 6; i++) {
          c.rotate(TAU / 6);
          c.beginPath(); c.ellipse(0, -m * 0.08, m * 0.036, m * 0.065, 0, 0, TAU); c.fill(); c.stroke();
        }
        c.fillStyle = cfg.accent; c.beginPath(); c.arc(0, 0, m * 0.048, 0, TAU); c.fill(); c.stroke();
        c.restore();
      } else if (cfg.mode === 'editorial') {
        c.fillStyle = cfg.accent; c.fillRect(w * 0.56, h * 0.12, w * 0.36 * p, h * 0.76);
        c.strokeStyle = cfg.ink; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(w * 0.08, h * 0.20); c.lineTo(w * 0.92, h * 0.20); c.stroke();
      }

      // 标题排版
      const leftX = cfg.mode === 'split' ? w * 0.36 : w * 0.13;
      const titleY = h * 0.46 + (1 - p) * 14;
      const fontFamily = cfg.serif ? SERIF : SANS;
      const fs = Math.max(20, m * (cfg.mode === 'poster' ? 0.13 : 0.11));
      c.save();
      c.globalAlpha = clamp(p * 1.2, 0, 1);
      c.fillStyle = cfg.ink;
      c.font = `${cfg.mode === 'poster' ? 'italic ' : ''}800 ${fs}px ${fontFamily}`;
      c.textAlign = 'left'; c.textBaseline = 'middle';
      c.fillText(cfg.title, leftX, titleY);

      c.fillStyle = cfg.sub;
      c.font = `500 ${Math.max(12, m * 0.048)}px ${SANS}`;
      c.fillText(`${id} · ${cfg.cn}`, leftX, titleY + fs * 0.85);
      c.restore();
    };
  });
})();
