// X1–X31 现代代码视频实时预览样片（Canvas 2D，与 _公共函数.js 共用基础工具）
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

  const PROFILES = {
    X1: { kind: 'sketch', bg: '#fbf7ee', fg: '#1c1917', acc: '#e11d48', title: '手绘讲解', sub: 'Hand-drawn' },
    X2: { kind: 'brand', bg: '#0b1020', fg: '#f8fafc', acc: '#22c55e', title: 'BRAND MOTION', sub: '品牌动态图形' },
    X3: { kind: 'sand', bg: '#2b1e12', fg: '#f3d5a5', acc: '#d99b52', title: '沙画流光', sub: 'Sand Art' },
    X4: { kind: 'lyric', bg: '#111827', fg: '#f8fafc', acc: '#f43f5e', title: '每一句歌词都在发光', sub: 'Lyric MV' },
    X5: { kind: 'beat', bg: '#09090b', fg: '#fafafa', acc: '#facc15', title: 'BEAT SYNC', sub: '卡点快剪' },
    X6: { kind: 'ui', bg: '#f1f5f9', fg: '#0f172a', acc: '#2563eb', title: 'UI MORPH', sub: '界面丝滑形变' },
    X7: { kind: 'comic', bg: '#facc15', fg: '#111827', acc: '#ef4444', title: 'HERO!', sub: '英雄漫画' },
    X8: { kind: 'paper', bg: '#efe6d5', fg: '#292524', acc: '#f59e0b', title: '手账剪贴本', sub: 'Scrapbook' },
    X9: { kind: 'paper', bg: '#e5ddd0', fg: '#18181b', acc: '#dc2626', title: '撕纸拼贴', sub: 'Torn-paper' },
    X10: { kind: 'particles', bg: '#060812', fg: '#e2e8f0', acc: '#38bdf8', title: 'PARTICLES', sub: '光尘粒子' },
    X11: { kind: 'flap', bg: '#18181b', fg: '#fef08a', acc: '#f59e0b', title: 'FLIGHT 2026', sub: '翻牌显示板' },
    X12: { kind: 'neon', bg: '#090514', fg: '#f0abfc', acc: '#22d3ee', title: 'OPEN 24H', sub: '霓虹灯牌' },
    X13: { kind: 'arcade', bg: '#111127', fg: '#fde047', acc: '#22c55e', title: 'STAGE 01', sub: '16-BIT ARCADE' },
    X14: { kind: 'crt', bg: '#04120a', fg: '#4ade80', acc: '#22c55e', title: '> RUN_AI.SH', sub: 'CRT 终端' },
    X15: { kind: 'receipt', bg: '#e2e8f0', fg: '#0f172a', acc: '#16a34a', title: '小葱账单', sub: '热敏小票' },
    X16: { kind: 'transit', bg: '#f8fafc', fg: '#0f172a', acc: '#2563eb', title: '地铁线路图', sub: 'Transit Map' },
    X17: { kind: 'blueprint', bg: '#0f3460', fg: '#e0f2fe', acc: '#38bdf8', title: 'BLUEPRINT', sub: '工程蓝图' },
    X18: { kind: 'comic', bg: '#fef3c7', fg: '#111827', acc: '#2563eb', title: 'ISSUE #01', sub: '漫画书分格' },
    X19: { kind: 'docu', bg: '#141414', fg: '#f5f5f4', acc: '#d97706', title: 'DOCUMENTARY', sub: '纪实访谈' },
    X20: { kind: 'museum', bg: '#f5f0e6', fg: '#1c1917', acc: '#92400e', title: 'EXHIBIT 04', sub: '博物馆展览' },
    X21: { kind: 'news', bg: '#0f172a', fg: '#ffffff', acc: '#dc2626', title: '突发快讯', sub: 'BREAKING NEWS' },
    X22: { kind: 'board', bg: '#29221c', fg: '#fef3c7', acc: '#ef4444', title: '线索关联板', sub: 'Detective Board' },
    X23: { kind: 'story', bg: '#fef7ea', fg: '#422006', acc: '#f97316', title: '温暖绘本', sub: 'Storybook' },
    X24: { kind: 'rpg', bg: '#17153b', fg: '#fef08a', acc: '#38bdf8', title: 'QUEST CLEAR', sub: 'RPG 任务' },
    X25: { kind: 'weather', bg: '#0c4a6e', fg: '#f0f9ff', acc: '#facc15', title: '26° 晴转多云', sub: '天气预报' },
    X26: { kind: 'shop', bg: '#991b1b', fg: '#fef08a', acc: '#facc15', title: '限时特惠 ¥99', sub: '电视购物' },
    X27: { kind: 'sports', bg: '#064e3b', fg: '#ffffff', acc: '#facc15', title: 'LIVE 3 : 2', sub: '体育直播' },
    X28: { kind: 'manual', bg: '#ffffff', fg: '#111827', acc: '#2563eb', title: 'STEP 1 → 2', sub: '组装说明书' },
    X29: { kind: 'sketch', bg: '#f8fafc', fg: '#0f172a', acc: '#2563eb', title: '白板讲课', sub: 'Whiteboard' },
    X30: { kind: 'trailer', bg: '#050507', fg: '#f8fafc', acc: '#f59e0b', title: 'COMING SOON', sub: '电影预告片' },
    X31: { kind: 'math', bg: '#0b1021', fg: '#e2e8f0', acc: '#38bdf8', title: 'e^(iπ) + 1 = 0', sub: '数学证明讲课' },
  };

  Object.keys(PROFILES).forEach((id) => {
    const p = PROFILES[id];
    S[id] = (c, w, h, t) => {
      const m = Math.min(w, h);
      const cx = w * 0.5, cy = h * 0.5;
      c.fillStyle = p.bg;
      c.fillRect(0, 0, w, h);

      if (p.kind === 'flap') {
        const chars = 'XIAOCONG';
        const cw = (w * 0.78) / chars.length;
        chars.split('').forEach((ch, i) => {
          const x = w * 0.11 + i * cw;
          const flip = Math.abs(Math.cos(t * 2.4 + i * 0.4));
          c.fillStyle = '#27272a';
          rrect(c, x + 2, cy - m * 0.14, cw - 4, m * 0.28, 6); c.fill();
          c.fillStyle = p.fg;
          c.font = `800 ${Math.max(14, cw * 0.65)}px ${MONO}`;
          c.textAlign = 'center'; c.textBaseline = 'middle';
          c.save(); c.translate(x + cw / 2, cy); c.scale(1, Math.max(0.15, flip));
          c.fillText(ch, 0, 1); c.restore();
          c.strokeStyle = '#09090b'; c.lineWidth = 2;
          c.beginPath(); c.moveTo(x + 2, cy); c.lineTo(x + cw - 2, cy); c.stroke();
        });
      } else if (p.kind === 'neon') {
        const flicker = Math.sin(t * 17) > -0.85 ? 1 : 0.45;
        glowDot(c, cx, cy, m * 0.42, p.acc, 0.35 * flicker);
        c.strokeStyle = p.acc; c.lineWidth = 3;
        rrect(c, w * 0.16, h * 0.28, w * 0.68, h * 0.44, 16); c.stroke();
        c.fillStyle = hex(p.fg, flicker);
        c.font = `900 ${Math.max(22, m * 0.14)}px ${SANS}`;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(p.title, cx, cy);
      } else if (p.kind === 'crt') {
        const lines = ['$ init_studio --mode=fast', '> loading 341 styles... OK', '> render: 60fps lossless', `> frame=${Math.floor(t * 60)}`];
        c.fillStyle = p.fg; c.font = `500 ${Math.max(11, m * 0.048)}px ${MONO}`;
        c.textAlign = 'left'; c.textBaseline = 'top';
        lines.forEach((ln, i) => c.fillText(ln, w * 0.1, h * (0.22 + i * 0.14)));
        if (Math.floor(t * 2.5) % 2 === 0) c.fillRect(w * 0.1, h * 0.78, 10, 18);
        c.fillStyle = 'rgba(0,0,0,0.22)';
        for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);
      } else if (p.kind === 'receipt') {
        const rw = w * 0.56, rh = h * 0.76, rx = (w - rw) / 2, ry = (h - rh) / 2;
        c.fillStyle = '#ffffff'; c.fillRect(rx, ry, rw, rh);
        c.fillStyle = p.fg; c.font = `700 ${Math.max(12, m * 0.055)}px ${MONO}`;
        c.textAlign = 'center'; c.fillText('*** RECEIPT ***', cx, ry + 26);
        c.textAlign = 'left'; c.font = `400 ${Math.max(10, m * 0.04)}px ${MONO}`;
        ['脚本策划 ........ ¥0', '代码动画 ........ ¥0', '无损渲染 ........ ¥0', '合计 ............ ¥0'].forEach((ln, i) => {
          c.fillText(ln, rx + 18, ry + 62 + i * 26);
        });
      } else if (p.kind === 'transit') {
        const lines = [
          { col: '#2563eb', y: h * 0.36 },
          { col: '#ef4444', y: h * 0.52 },
          { col: '#16a34a', y: h * 0.68 },
        ];
        lines.forEach((ln, i) => {
          c.strokeStyle = ln.col; c.lineWidth = 6; c.lineCap = 'round';
          c.beginPath(); c.moveTo(w * 0.10, ln.y); c.lineTo(w * 0.90, ln.y); c.stroke();
          const dotX = lerp(w * 0.14, w * 0.86, (t * 0.28 + i * 0.33) % 1);
          c.fillStyle = '#ffffff'; c.beginPath(); c.arc(dotX, ln.y, 8, 0, TAU); c.fill();
          c.strokeStyle = ln.col; c.lineWidth = 3; c.stroke();
        });
      } else if (p.kind === 'blueprint') {
        c.strokeStyle = 'rgba(224,242,254,0.16)'; c.lineWidth = 1;
        for (let x = 0; x < w; x += 24) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
        for (let y = 0; y < h; y += 24) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
        c.strokeStyle = '#e0f2fe'; c.lineWidth = 2;
        c.strokeRect(w * 0.22, h * 0.24, w * 0.56, h * 0.44);
        c.beginPath(); c.arc(cx, h * 0.46, m * (0.12 + 0.02 * Math.sin(t * 2)), 0, TAU); c.stroke();
        c.fillStyle = '#e0f2fe'; c.font = `600 ${Math.max(12, m * 0.048)}px ${MONO}`;
        c.textAlign = 'center'; c.fillText(p.title, cx, h * 0.80);
      } else if (p.kind === 'news') {
        c.fillStyle = p.acc; c.fillRect(0, h * 0.64, w, h * 0.16);
        c.fillStyle = '#ffffff'; c.font = `900 ${Math.max(16, m * 0.075)}px ${SANS}`;
        c.textAlign = 'left'; c.textBaseline = 'middle';
        const scrollX = w - ((t * 90) % (w + 260));
        c.fillText('LIVE · 行业热点实时速递 · 静音也能看懂', scrollX, h * 0.72);
        c.fillStyle = '#ffffff'; c.textAlign = 'center';
        c.font = `800 ${Math.max(20, m * 0.11)}px ${SANS}`;
        c.fillText(p.title, cx, h * 0.36);
      } else if (p.kind === 'board') {
        const nodes = [[w * 0.24, h * 0.32], [w * 0.74, h * 0.30], [w * 0.50, h * 0.68]];
        c.strokeStyle = '#ef4444'; c.lineWidth = 2.5;
        c.beginPath(); c.moveTo(nodes[0][0], nodes[0][1]); c.lineTo(nodes[1][0], nodes[1][1]); c.lineTo(nodes[2][0], nodes[2][1]); c.closePath(); c.stroke();
        nodes.forEach(([nx, ny], i) => {
          c.fillStyle = '#fef3c7'; c.fillRect(nx - 42, ny - 26, 84, 52);
          c.fillStyle = '#dc2626'; c.beginPath(); c.arc(nx, ny - 20, 5, 0, TAU); c.fill();
          c.fillStyle = '#1c1917'; c.font = `700 12px ${SANS}`; c.textAlign = 'center'; c.fillText(`线索 0${i + 1}`, nx, ny + 4);
        });
      } else if (p.kind === 'math') {
        c.strokeStyle = 'rgba(56,189,248,0.28)'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(w * 0.1, cy); c.lineTo(w * 0.9, cy); c.moveTo(cx, h * 0.12); c.lineTo(cx, h * 0.88); c.stroke();
        c.strokeStyle = '#38bdf8'; c.lineWidth = 2.5;
        c.beginPath();
        for (let x = w * 0.12; x <= w * 0.88; x += 6) {
          const u = (x - cx) / (w * 0.12);
          const y = cy - Math.sin(u + t * 1.6) * h * 0.22;
          if (x === w * 0.12) c.moveTo(x, y); else c.lineTo(x, y);
        }
        c.stroke();
        c.fillStyle = '#f8fafc'; c.font = `700 ${Math.max(16, m * 0.075)}px ${SERIF}`;
        c.textAlign = 'center'; c.fillText(p.title, cx, h * 0.22);
      } else {
        // 通用高辨识度动态卡片（按每款独立配色与动态元素）
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
        glowDot(c, w * (0.3 + 0.4 * pulse), h * 0.36, m * 0.44, p.acc, 0.34);
        c.strokeStyle = hex(p.acc, 0.75);
        c.lineWidth = 3;
        rrect(c, w * 0.10, h * 0.16, w * 0.80, h * 0.68, 14);
        c.stroke();
        c.fillStyle = p.acc;
        rrect(c, w * 0.16, h * 0.24, w * (0.28 + 0.22 * pulse), 8, 4);
        c.fill();
        c.fillStyle = p.fg;
        c.font = `800 ${Math.max(18, m * 0.10)}px ${SANS}`;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(p.title, cx, h * 0.50);
        c.fillStyle = hex(p.fg, 0.72);
        c.font = `500 ${Math.max(11, m * 0.046)}px ${SANS}`;
        c.fillText(`${id} · ${p.sub}`, cx, h * 0.68);
      }
    };
  });
})();
