// M 系列动态叙事风格实时预览样片（Canvas 2D，与 _公共函数.js 共用基础工具）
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

  const NARRATIVES = {
    M1:  { bg: '#ffffff', fg: '#0f172a', acc: '#2563eb', kind: 'draw', title: '白板手绘讲解' },
    M2:  { bg: '#faf6ec', fg: '#1c1917', acc: '#eab308', kind: 'highlight', title: '纸感手写笔记' },
    M3:  { bg: '#0f172a', fg: '#f8fafc', acc: '#f59e0b', kind: 'arch', title: '文字建筑 · 金句' },
    M4:  { bg: '#fafaf9', fg: '#18181b', acc: '#f97316', kind: 'dot', title: '一个元素串全片' },
    M5:  { bg: '#0b1120', fg: '#f8fafc', acc: '#38bdf8', kind: 'zoom', title: '一镜到底' },
    M6:  { bg: '#f8fafc', fg: '#0f172a', acc: '#2563eb', kind: 'apple', title: '苹果发布会风' },
    M7:  { bg: '#fafafa', fg: '#111827', acc: '#ef4444', kind: 'beat', title: '极简卡点' },
    M8:  { bg: '#ffffff', fg: '#111827', acc: '#16a34a', kind: 'caption', title: '口播 + 逐字字幕' },
    M9:  { bg: '#111827', fg: '#f8fafc', acc: '#22c55e', kind: 'arc', title: '混乱 → 掌控 → 清晰' },
    M10: { bg: '#1e1b4b', fg: '#e0e7ff', acc: '#a855f7', kind: 'mood', title: '抽象情绪可视化' },
    M11: { bg: '#fef7ea', fg: '#292524', acc: '#ea580c', kind: 'loop', title: '人生无缝循环' },
    M12: { bg: '#451a03', fg: '#fef3c7', acc: '#f59e0b', kind: 'shadow', title: '剪纸皮影' },
    M13: { bg: '#f6efe2', fg: '#1c1917', acc: '#e11d48', kind: 'draw', title: '手绘定格第一人称' },
    M18: { bg: '#0b1021', fg: '#e2e8f0', acc: '#38bdf8', kind: 'math', title: '3Blue1Brown 推导' },
    M19: { bg: '#f0fdf4', fg: '#064e3b', acc: '#16a34a', kind: 'steps', title: '零基础生活科普' },
    M20: { bg: '#0f172a', fg: '#f8fafc', acc: '#facc15', kind: 'timeline', title: '时间线 / 历史' },
    M21: { bg: '#0c192c', fg: '#e0f2fe', acc: '#38bdf8', kind: 'gear', title: '原理拆解运转' },
    M22: { bg: '#fff7ed', fg: '#431407', acc: '#f97316', kind: 'steps', title: '配方式步骤' },
    M23: { bg: '#f8fafc', fg: '#0f172a', acc: '#2563eb', kind: 'five', title: '五幕万能讲解' },
    M24: { bg: '#09090b', fg: '#fafafa', acc: '#22c55e', kind: 'four', title: '四段式发布片' },
    M25: { bg: '#18181b', fg: '#fafafa', acc: '#f43f5e', kind: 'caption', title: '歌词节奏卡点' },
    M27: { bg: '#1c1917', fg: '#f5f5f4', acc: '#d97706', kind: 'wave', title: '无对白声画短片' },
    M28: { bg: '#fce7f3', fg: '#831843', acc: '#fb7185', kind: 'sym', title: '对称暖色电影空镜' },
    M29: { bg: '#311042', fg: '#fef08a', acc: '#f97316', kind: 'sunset', title: '日落天空一句话' },
    M30: { bg: '#111827', fg: '#f5f0e6', acc: '#facc15', kind: 'moon', title: '东方意境 · 月夜' },
    M31: { bg: '#fff1f2', fg: '#4c0519', acc: '#fb7185', kind: 'mood', title: '粘土定格 MV' },
    M32: { bg: '#09090b', fg: '#ffffff', acc: '#22d3ee', kind: 'beat', title: '竖屏快节奏 POV' },
    M33: { bg: '#030712', fg: '#f8fafc', acc: '#60a5fa', kind: 'zoom', title: '从一个点拉远到宇宙' },
    M34: { bg: '#0f172a', fg: '#ffffff', acc: '#ef4444', kind: 'timeline', title: '新闻快讯盘点' },
    M36: { bg: '#faf5ec', fg: '#111827', acc: '#dc2626', kind: 'breakout', title: '冲破画框转折' },
    M37: { bg: '#0b0f19', fg: '#f8fafc', acc: '#22c55e', kind: 'logo', title: 'Logo 碎片聚拢' },
    M38: { bg: '#f1f5f9', fg: '#0f172a', acc: '#2563eb', kind: 'morph', title: '一个形状变到底' },
  };

  Object.keys(NARRATIVES).forEach((id) => {
    const n = NARRATIVES[id];
    S[id] = (c, w, h, t) => {
      const m = Math.min(w, h), cx = w * 0.5, cy = h * 0.46;
      c.fillStyle = n.bg; c.fillRect(0, 0, w, h);

      if (n.kind === 'timeline' || n.kind === 'five' || n.kind === 'four' || n.kind === 'steps') {
        const count = n.kind === 'five' ? 5 : n.kind === 'four' ? 4 : 3;
        const active = Math.floor(t * 1.1) % count;
        c.strokeStyle = hex(n.fg, 0.25); c.lineWidth = 3;
        c.beginPath(); c.moveTo(w * 0.14, cy); c.lineTo(w * 0.86, cy); c.stroke();
        for (let i = 0; i < count; i++) {
          const x = lerp(w * 0.18, w * 0.82, count === 1 ? 0.5 : i / (count - 1));
          const on = i <= active;
          c.fillStyle = on ? n.acc : hex(n.fg, 0.25);
          c.beginPath(); c.arc(x, cy, on ? m * 0.055 : m * 0.036, 0, TAU); c.fill();
        }
      } else if (n.kind === 'dot') {
        const px = lerp(w * 0.18, w * 0.82, 0.5 + 0.5 * Math.sin(t * 1.8));
        const py = cy + Math.cos(t * 3.6) * m * 0.14;
        c.strokeStyle = hex(n.acc, 0.35); c.lineWidth = 2;
        c.beginPath(); c.moveTo(w * 0.18, cy); c.quadraticCurveTo(cx, cy - m * 0.22, w * 0.82, cy); c.stroke();
        c.fillStyle = n.acc; c.beginPath(); c.arc(px, py, m * 0.075, 0, TAU); c.fill();
      } else if (n.kind === 'zoom') {
        for (let i = 0; i < 6; i++) {
          const p = ((t * 0.45 + i / 6) % 1);
          const rad = Math.pow(p, 1.8) * m * 0.65;
          c.strokeStyle = hex(n.acc, 1 - p); c.lineWidth = 2;
          c.beginPath(); c.arc(cx, cy, rad, 0, TAU); c.stroke();
        }
      } else if (n.kind === 'sunset') {
        c.fillStyle = vgrad(c, h, '#3b0764', '#f97316'); c.fillRect(0, 0, w, h);
        glowDot(c, cx, h * 0.56, m * 0.34, '#fde047', 0.85);
        c.fillStyle = 'rgba(15,23,42,0.55)'; c.fillRect(0, h * 0.62, w, h * 0.38);
      } else if (n.kind === 'moon') {
        c.fillStyle = '#fef08a'; c.beginPath(); c.arc(w * 0.72, h * 0.28, m * 0.11, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(254,240,138,0.4)'; c.lineWidth = 2;
        for (let i = 0; i < 4; i++) {
          const y = h * (0.64 + i * 0.06);
          c.beginPath(); c.moveTo(w * 0.2, y); c.lineTo(w * (0.6 + 0.18 * Math.sin(t * 2 + i)), y); c.stroke();
        }
      } else if (n.kind === 'breakout') {
        c.strokeStyle = n.fg; c.lineWidth = 3; c.strokeRect(w * 0.22, h * 0.18, w * 0.56, h * 0.54);
        const slide = eBack(clamp((t % 3) / 0.8, 0, 1));
        c.fillStyle = n.acc;
        rrect(c, w * 0.14 + slide * w * 0.18, h * 0.36, w * 0.54, h * 0.18, 10); c.fill();
      } else if (n.kind === 'logo') {
        const gather = 1 - eOut(clamp((t % 3.2) / 1.4, 0, 1));
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([dx, dy], i) => {
          const x = cx + dx * (m * 0.08 + gather * m * 0.26);
          const y = cy + dy * (m * 0.08 + gather * m * 0.22);
          c.fillStyle = i % 2 ? n.acc : '#38bdf8';
          rrect(c, x - m * 0.065, y - m * 0.065, m * 0.13, m * 0.13, 6); c.fill();
        });
      } else if (n.kind === 'morph') {
        const p = 0.5 + 0.5 * Math.sin(t * 2.4);
        const bw = lerp(m * 0.22, m * 0.54, p), bh = lerp(m * 0.22, m * 0.16, p);
        c.fillStyle = n.acc; rrect(c, cx - bw / 2, cy - bh / 2, bw, bh, bh / 2); c.fill();
        c.fillStyle = '#ffffff'; c.beginPath(); c.arc(lerp(cx - bw * 0.28, cx + bw * 0.28, p), cy, bh * 0.32, 0, TAU); c.fill();
      } else {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
        glowDot(c, cx, cy, m * (0.34 + 0.08 * pulse), n.acc, 0.35);
        c.strokeStyle = n.acc; c.lineWidth = 3;
        rrect(c, w * 0.16, h * 0.22, w * 0.68, h * 0.44, 14); c.stroke();
        c.fillStyle = n.acc;
        c.fillRect(w * 0.22, h * 0.44, w * (0.24 + 0.32 * pulse), 8);
      }

      c.fillStyle = n.fg;
      c.font = `700 ${Math.max(13, m * 0.062)}px ${SANS}`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(`${id} · ${n.title}`, cx, h * 0.84);
    };
  });
})();
