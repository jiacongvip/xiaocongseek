// K1–K38 卡通与手绘画风实时预览样片（Canvas 2D，与 _公共函数.js 共用基础工具）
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

  const STYLES = {
    K1:  { bg: '#f8fafc', fg: '#0f172a', acc: '#2563eb', acc2: '#f97316', mode: 'flat', label: '扁平矢量' },
    K2:  { bg: '#fff7ed', fg: '#431407', acc: '#fb923c', acc2: '#f472b6', mode: 'chibi', label: 'Q 版角色' },
    K3:  { bg: '#fdf2f8', fg: '#831843', acc: '#f472b6', acc2: '#facc15', mode: 'kawaii', label: '卡哇伊' },
    K4:  { bg: '#ffffff', fg: '#111827', acc: '#111827', acc2: '#ef4444', mode: 'stick', label: '极简线条小人' },
    K5:  { bg: '#fefce8', fg: '#1e293b', acc: '#4f46e5', acc2: '#ec4899', mode: 'memphis', label: '孟菲斯扁平' },
    K6:  { bg: '#f0f9ff', fg: '#0f172a', acc: '#0284c7', acc2: '#f59e0b', mode: 'flat', label: '清线漫画' },
    K7:  { bg: '#0f172a', fg: '#f8fafc', acc: '#38bdf8', acc2: '#f43f5e', mode: 'anime', label: '日式动画' },
    K8:  { bg: '#fef7e6', fg: '#451a03', acc: '#f59e0b', acc2: '#34d399', mode: 'soft', label: '温暖绘本' },
    K9:  { bg: '#fafaf9', fg: '#292524', acc: '#ef4444', acc2: '#3b82f6', mode: 'doodle', label: '随性涂鸦' },
    K10: { bg: '#182b24', fg: '#f8fafc', acc: '#fde047', acc2: '#f472b6', mode: 'chalk', label: '粉笔黑板' },
    K11: { bg: '#fef9ef', fg: '#292524', acc: '#facc15', acc2: '#22c55e', mode: 'notebook', label: '手账笔记' },
    K12: { bg: '#f5f5f4', fg: '#111827', acc: '#111827', acc2: '#71717a', mode: 'fourpanel', label: '报纸四格' },
    K13: { bg: '#fde047', fg: '#111827', acc: '#dc2626', acc2: '#2563eb', mode: 'comic', label: '美漫网点' },
    K14: { bg: '#2563eb', fg: '#ffffff', acc: '#facc15', acc2: '#ef4444', mode: 'comic', label: '波普艺术' },
    K15: { bg: '#efe7d6', fg: '#1c1917', acc: '#1c1917', acc2: '#78716c', mode: 'rubber', label: '橡皮管 1930' },
    K16: { bg: '#f5efe4', fg: '#1c1917', acc: '#d97706', acc2: '#0f766e', mode: 'geo', label: '中世纪现代' },
    K17: { bg: '#f4f4f5', fg: '#18181b', acc: '#dc2626', acc2: '#1d4ed8', mode: 'geo', label: '几何图形' },
    K18: { bg: '#fcf8f2', fg: '#334155', acc: '#38bdf8', acc2: '#f472b6', mode: 'soft', label: '透明水彩' },
    K19: { bg: '#1e1b4b', fg: '#fef3c7', acc: '#f97316', acc2: '#eab308', mode: 'impasto', label: '油画厚涂' },
    K20: { bg: '#fef3c7', fg: '#7c2d12', acc: '#dc2626', acc2: '#f59e0b', mode: 'layers', label: '纸片剪纸' },
    K21: { bg: '#f0fdf4', fg: '#14532d', acc: '#22c55e', acc2: '#f97316', mode: 'layers', label: '手工纸艺' },
    K22: { bg: '#eff6ff', fg: '#1e3a8a', acc: '#3b82f6', acc2: '#60a5fa', mode: 'origami', label: '几何折纸' },
    K23: { bg: '#e7dfd3', fg: '#1c1917', acc: '#e11d48', acc2: '#eab308', mode: 'layers', label: '撕边拼贴' },
    K24: { bg: '#fff1f2', fg: '#4c0519', acc: '#fb7185', acc2: '#fbbf24', mode: 'clay', label: '手作粘土' },
    K25: { bg: '#e0f2fe', fg: '#0c4a6e', acc: '#38bdf8', acc2: '#f472b6', mode: 'clay', label: '皮克斯 3D' },
    K26: { bg: '#fef3c7', fg: '#111827', acc: '#f97316', acc2: '#2563eb', mode: 'cel3d', label: '卡通渲染 3D' },
    K27: { bg: '#0f172a', fg: '#e2e8f0', acc: '#22d3ee', acc2: '#6366f1', mode: 'origami', label: '低多边形 3D' },
    K28: { bg: '#1e1b4b', fg: '#fde047', acc: '#22c55e', acc2: '#f43f5e', mode: 'pixel', label: '像素画风' },
    K29: { bg: '#0f3460', fg: '#e0f2fe', acc: '#38bdf8', acc2: '#93c5fd', mode: 'blueprint', label: '工程蓝图' },
    K30: { bg: '#ffffff', fg: '#111827', acc: '#2563eb', acc2: '#94a3b8', mode: 'stick', label: '说明书线稿' },
    K31: { bg: '#f1f5f9', fg: '#0f172a', acc: '#10b981', acc2: '#f59e0b', mode: 'flatlay', label: '平铺整理' },
    K32: { bg: '#fef2f2', fg: '#111827', acc: '#ef4444', acc2: '#facc15', mode: 'brick', label: '乐高积木' },
    K33: { bg: '#f8fafc', fg: '#0f172a', acc: '#2563eb', acc2: '#ef4444', mode: 'metro', label: '地铁线路图' },
    K34: { bg: '#090514', fg: '#f0abfc', acc: '#00f0ff', acc2: '#ff2a85', mode: 'neon', label: '赛博霓虹' },
    K35: { bg: '#efe4cf', fg: '#3f2e1d', acc: '#92400e', acc2: '#b45309', mode: 'soft', label: '旧学院风' },
    K36: { bg: '#faf4e8', fg: '#18181b', acc: '#e11d48', acc2: '#2563eb', mode: 'riso', label: '丝网印刷' },
    K37: { bg: '#140c1c', fg: '#f5d0fe', acc: '#9333ea', acc2: '#be123c', mode: 'gothic', label: '暗黑哥特' },
    K38: { bg: '#fef08a', fg: '#111827', acc: '#f97316', acc2: '#3b82f6', mode: 'chibi', label: '情景喜剧' },
  };

  Object.keys(STYLES).forEach((id) => {
    const s = STYLES[id];
    S[id] = (c, w, h, t) => {
      const m = Math.min(w, h), cx = w * 0.5, cy = h * 0.46;
      c.fillStyle = s.bg; c.fillRect(0, 0, w, h);

      if (s.mode === 'chibi' || s.mode === 'kawaii' || s.mode === 'rubber') {
        const hop = Math.abs(Math.sin(t * 3.2)) * m * 0.08;
        c.fillStyle = s.acc;
        c.beginPath(); c.arc(cx, cy - hop, m * 0.21, 0, TAU); c.fill();
        if (s.mode === 'rubber') { c.strokeStyle = '#111'; c.lineWidth = 4; c.stroke(); }
        c.fillStyle = s.mode === 'kawaii' ? '#4c0519' : '#111827';
        c.beginPath(); c.arc(cx - m * 0.07, cy - hop - 2, m * 0.028, 0, TAU); c.fill();
        c.beginPath(); c.arc(cx + m * 0.07, cy - hop - 2, m * 0.028, 0, TAU); c.fill();
        c.fillStyle = s.acc2;
        c.beginPath(); c.arc(cx - m * 0.12, cy - hop + 10, m * 0.028, 0, TAU); c.fill();
        c.beginPath(); c.arc(cx + m * 0.12, cy - hop + 10, m * 0.028, 0, TAU); c.fill();
      } else if (s.mode === 'stick') {
        const wave = Math.sin(t * 4) * 18;
        c.strokeStyle = s.fg; c.lineWidth = 3.5; c.lineCap = 'round';
        c.beginPath(); c.arc(cx, cy - m * 0.18, m * 0.09, 0, TAU); c.stroke();
        c.beginPath(); c.moveTo(cx, cy - m * 0.09); c.lineTo(cx, cy + m * 0.14);
        c.moveTo(cx - m * 0.16, cy - m * 0.02 + wave * 0.5); c.lineTo(cx, cy - m * 0.02); c.lineTo(cx + m * 0.16, cy - m * 0.10 - wave);
        c.moveTo(cx, cy + m * 0.14); c.lineTo(cx - m * 0.11, cy + m * 0.30);
        c.moveTo(cx, cy + m * 0.14); c.lineTo(cx + m * 0.11, cy + m * 0.30); c.stroke();
      } else if (s.mode === 'chalk') {
        c.strokeStyle = s.acc; c.lineWidth = 2.5;
        c.beginPath(); c.arc(cx - m * 0.16, cy, m * 0.14, 0, TAU); c.stroke();
        c.strokeStyle = s.acc2;
        c.beginPath(); c.moveTo(cx + m * 0.04, cy + m * 0.12); c.lineTo(cx + m * 0.24, cy - m * 0.14); c.stroke();
        c.fillStyle = s.fg; c.font = `700 ${Math.max(15, m * 0.08)}px ${SANS}`;
        c.textAlign = 'center'; c.fillText('A + B = 💡', cx, cy + m * 0.28);
      } else if (s.mode === 'fourpanel') {
        const pw = w * 0.38, ph = h * 0.34;
        [[0.09, 0.10], [0.53, 0.10], [0.09, 0.52], [0.53, 0.52]].forEach(([rx, ry], i) => {
          c.strokeStyle = '#111'; c.lineWidth = 2.5; c.strokeRect(w * rx, h * ry, pw, ph);
          c.fillStyle = i === Math.floor(t) % 4 ? '#facc15' : '#e5e7eb';
          c.beginPath(); c.arc(w * rx + pw * 0.5, h * ry + ph * 0.5, m * 0.08, 0, TAU); c.fill();
        });
      } else if (s.mode === 'comic') {
        c.fillStyle = 'rgba(0,0,0,0.12)';
        for (let x = 14; x < w; x += 18) for (let y = 14; y < h; y += 18) { c.beginPath(); c.arc(x, y, 2.5, 0, TAU); c.fill(); }
        const sc = 0.92 + 0.08 * Math.sin(t * 4);
        c.save(); c.translate(cx, cy); c.scale(sc, sc);
        c.fillStyle = s.acc; c.strokeStyle = '#111'; c.lineWidth = 4;
        c.beginPath();
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * TAU, r = i % 2 ? m * 0.28 : m * 0.16;
          if (i === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r); else c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        c.closePath(); c.fill(); c.stroke(); c.restore();
      } else if (s.mode === 'pixel') {
        const px = Math.max(8, Math.round(m / 24));
        const shift = Math.floor(t * 4) % 4;
        for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
          if ((i + j + shift) % 2 === 0) {
            c.fillStyle = (i + j) % 3 === 0 ? s.acc : s.acc2;
            c.fillRect(cx - px * 3 + i * px, cy - px * 3 + j * px, px - 1, px - 1);
          }
        }
      } else if (s.mode === 'blueprint') {
        c.strokeStyle = 'rgba(224,242,254,0.18)'; c.lineWidth = 1;
        for (let x = 0; x < w; x += 22) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
        for (let y = 0; y < h; y += 22) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
        c.strokeStyle = s.fg; c.lineWidth = 2; c.strokeRect(cx - m * 0.24, cy - m * 0.18, m * 0.48, m * 0.36);
        c.beginPath(); c.arc(cx, cy, m * (0.11 + 0.02 * Math.sin(t * 2)), 0, TAU); c.stroke();
      } else if (s.mode === 'clay' || s.mode === 'cel3d') {
        const rad = m * 0.22;
        const g = c.createRadialGradient(cx - rad * 0.3, cy - rad * 0.3, 4, cx, cy, rad);
        g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, s.acc); g.addColorStop(1, s.acc2);
        c.fillStyle = g; c.beginPath(); c.arc(cx, cy + Math.sin(t * 2.5) * 6, rad, 0, TAU); c.fill();
        if (s.mode === 'cel3d') { c.strokeStyle = '#111'; c.lineWidth = 4; c.stroke(); }
      } else if (s.mode === 'brick') {
        const bw = m * 0.42, bh = m * 0.22;
        c.fillStyle = s.acc; rrect(c, cx - bw / 2, cy - bh / 2, bw, bh, 6); c.fill();
        for (let i = 0; i < 4; i++) {
          c.fillStyle = s.acc2; c.fillRect(cx - bw * 0.42 + i * (bw * 0.23), cy - bh / 2 - 12, bw * 0.15, 12);
        }
      } else if (s.mode === 'metro') {
        [s.acc, s.acc2, '#16a34a'].forEach((col, i) => {
          const y = h * (0.30 + i * 0.18);
          c.strokeStyle = col; c.lineWidth = 6; c.beginPath(); c.moveTo(w * 0.12, y); c.lineTo(w * 0.88, y); c.stroke();
          c.fillStyle = '#fff'; c.beginPath(); c.arc(lerp(w * 0.16, w * 0.84, (t * 0.3 + i * 0.33) % 1), y, 7, 0, TAU); c.fill(); c.stroke();
        });
      } else if (s.mode === 'neon') {
        glowDot(c, cx, cy, m * 0.42, s.acc, 0.45);
        c.strokeStyle = s.acc2; c.lineWidth = 3; rrect(c, w * 0.16, h * 0.24, w * 0.68, h * 0.44, 14); c.stroke();
      } else {
        // 扁平 / 几何 / 拼贴 / 水彩 / 折纸 / 丝网 / 哥特
        glowDot(c, cx - m * 0.14, cy, m * 0.34, s.acc, 0.45);
        glowDot(c, cx + m * 0.16, cy, m * 0.30, s.acc2, 0.40);
        c.save(); c.translate(cx, cy); c.rotate(Math.sin(t * 1.4) * 0.15);
        c.fillStyle = s.acc; rrect(c, -m * 0.22, -m * 0.16, m * 0.28, m * 0.28, 12); c.fill();
        c.fillStyle = s.acc2; c.beginPath(); c.arc(m * 0.14, m * 0.04, m * 0.14, 0, TAU); c.fill();
        c.restore();
      }

      // 底部清晰风格标签
      c.fillStyle = s.fg;
      c.font = `700 ${Math.max(13, m * 0.062)}px ${SANS}`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(`${id} · ${s.label}`, cx, h * 0.84);
    };
  });

  // K39 暖光水彩小店绘本 — 专属实时场景预览动效
  S.K39 = function (c, w, h, t) {
    const m = Math.min(w, h);
    const loop = t % 4.5;
    // 1. 暖米色墙面与地面
    const wg = c.createLinearGradient(0, 0, w, h);
    wg.addColorStop(0, '#ECE3D6');
    wg.addColorStop(0.6, '#E4D8C8');
    wg.addColorStop(1, '#D9CBB8');
    c.fillStyle = wg;
    c.fillRect(0, 0, w, h);

    // 2. 右侧阳光玻璃店门
    c.fillStyle = '#CFC4B6';
    c.fillRect(w * 0.72, h * 0.16, w * 0.28, h * 0.66);
    c.fillStyle = '#F7F2E8';
    c.fillRect(w * 0.75, h * 0.2, w * 0.19, h * 0.58);
    // 斜射日光
    const sg = c.createLinearGradient(w, h * 0.2, w * 0.45, h * 0.85);
    sg.addColorStop(0, 'rgba(255,249,236,0.48)');
    sg.addColorStop(1, 'rgba(255,249,236,0)');
    c.fillStyle = sg;
    c.beginPath();
    c.moveTo(w * 0.75, h * 0.2); c.lineTo(w, h * 0.18); c.lineTo(w, h * 0.85); c.lineTo(w * 0.48, h * 0.85);
    c.closePath(); c.fill();

    // 3. 后墙菜单板
    c.fillStyle = '#F6EFE4'; c.strokeStyle = '#CFC1B0'; c.lineWidth = 2;
    rrect(c, w * 0.40, h * 0.34, w * 0.24, h * 0.20, 5); c.fill(); c.stroke();
    c.fillStyle = '#EFC985'; c.fillRect(w * 0.54, h * 0.44, w * 0.04, h * 0.035);
    c.fillStyle = '#DA7E56'; c.fillRect(w * 0.59, h * 0.44, w * 0.04, h * 0.035);

    // 4. 暖色吊灯与柔光光锥
    const lampX = w * 0.47, lampY = h * 0.22;
    c.save();
    c.translate(lampX, lampY);
    c.rotate(Math.sin(t * 1.6) * 0.025);
    const lg = c.createRadialGradient(0, m * 0.06, 2, 0, m * 0.18, m * 0.52);
    lg.addColorStop(0, `rgba(255,227,155,${(0.62 + 0.1 * Math.sin(t * 2.5)).toFixed(2)})`);
    lg.addColorStop(1, 'rgba(242,184,94,0)');
    c.fillStyle = lg;
    c.beginPath();
    c.moveTo(-m * 0.03, m * 0.06); c.lineTo(m * 0.03, m * 0.06);
    c.lineTo(m * 0.34, m * 0.48); c.lineTo(-m * 0.34, m * 0.48);
    c.closePath(); c.fill();
    c.strokeStyle = '#473A32'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(0, -h * 0.1); c.lineTo(0, m * 0.04); c.stroke();
    c.fillStyle = '#FFF6DC'; c.beginPath(); c.arc(0, m * 0.075, m * 0.022, 0, TAU); c.fill();
    c.fillStyle = '#C69459'; c.strokeStyle = '#4D3E34'; c.lineWidth = 2.5;
    c.beginPath(); c.arc(0, m * 0.07, m * 0.07, Math.PI, 0); c.closePath(); c.fill(); c.stroke();
    c.restore();

    // 5. 老板（左侧，圆框眼镜 + 抬手指点）
    const bx = w * 0.30, by = h * 0.56 + Math.sin(t * 2.2) * 1.5;
    c.strokeStyle = '#221D1A'; c.fillStyle = '#EFE7DA'; c.lineWidth = Math.max(3, m * 0.015);
    c.beginPath(); c.arc(bx, by + m * 0.09, m * 0.10, Math.PI, 0); c.fill(); c.stroke();
    c.fillStyle = '#5C5049';
    c.fillRect(bx - m * 0.055, by + m * 0.02, m * 0.11, m * 0.09);
    const armRot = Math.sin(loop * 3.2) * 0.12 - 0.18;
    c.save(); c.translate(bx + m * 0.06, by + m * 0.03); c.rotate(armRot);
    c.strokeStyle = '#221D1A'; c.lineWidth = Math.max(4, m * 0.018); c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, 0); c.lineTo(m * 0.07, -m * 0.05); c.stroke();
    c.restore();
    c.fillStyle = '#EFE7DA'; c.strokeStyle = '#221D1A'; c.lineWidth = Math.max(3.5, m * 0.016);
    c.beginPath(); c.arc(bx, by - m * 0.055, m * 0.082, 0, TAU); c.fill(); c.stroke();
    c.lineWidth = Math.max(2, m * 0.008);
    c.beginPath(); c.arc(bx - m * 0.012, by - m * 0.05, m * 0.022, 0, TAU); c.stroke();
    c.beginPath(); c.arc(bx + m * 0.042, by - m * 0.054, m * 0.021, 0, TAU); c.stroke();
    c.beginPath(); c.moveTo(bx - m * 0.08, by - m * 0.052); c.lineTo(bx - m * 0.034, by - m * 0.05); c.stroke();

    // 6. 木纹吧台
    c.fillStyle = '#C89E74'; c.strokeStyle = '#755538'; c.lineWidth = 2.5;
    c.fillRect(0, h * 0.62, w * 0.86, h * 0.04); c.strokeRect(0, h * 0.62, w * 0.86, h * 0.04);
    c.fillStyle = '#B98E64';
    c.fillRect(0, h * 0.66, w * 0.86, h * 0.18);

    // 7. 店员（右侧，橘红围裙 + 点头）
    const kx = w * 0.72, ky = h * 0.64;
    const nod = Math.sin(loop * 2.8) * 0.09;
    c.fillStyle = '#EFE7DA'; c.strokeStyle = '#221D1A'; c.lineWidth = Math.max(3, m * 0.014);
    rrect(c, kx - m * 0.055, ky - m * 0.02, m * 0.11, m * 0.21, 10); c.fill(); c.stroke();
    c.fillStyle = '#D86432';
    c.fillRect(kx - m * 0.052, ky + m * 0.02, m * 0.09, m * 0.16);
    c.strokeRect(kx - m * 0.052, ky + m * 0.02, m * 0.09, m * 0.16);
    c.save(); c.translate(kx - m * 0.005, ky - m * 0.09); c.rotate(nod);
    c.fillStyle = '#EFE7DA'; c.beginPath(); c.arc(0, 0, m * 0.072, 0, TAU); c.fill(); c.stroke();
    c.restore();

    // 8. 老板对话气泡
    const bPop = Math.min(1, Math.max(0, (loop - 0.3) / 0.35));
    if (bPop > 0) {
      c.save();
      const bx0 = w * 0.16, by0 = h * 0.08, bw = w * 0.54, bh = h * 0.16;
      c.translate(bx0 + bw * 0.15, by0 + bh);
      c.scale(0.85 + 0.15 * bPop, 0.85 + 0.15 * bPop);
      c.translate(-(bx0 + bw * 0.15), -(by0 + bh));
      c.globalAlpha = bPop;
      c.fillStyle = '#FBF5EB'; c.strokeStyle = '#28221D'; c.lineWidth = 2.5;
      rrect(c, bx0, by0, bw, bh, 10); c.fill(); c.stroke();
      c.fillStyle = '#C94A2F'; c.font = `700 ${Math.max(10, m * 0.034)}px ${SANS}`;
      c.textAlign = 'left'; c.textBaseline = 'top';
      c.fillText('老板', bx0 + 12, by0 + 8);
      c.fillStyle = '#241E1A'; c.font = `700 ${Math.max(11, m * 0.044)}px ${SERIF}`;
      c.fillText('多推推套餐，别老点最便宜的。', bx0 + 12, by0 + bh * 0.44);
      c.restore();
    }

    // 底部清晰风格标签
    c.fillStyle = '#241E1A';
    c.font = `700 ${Math.max(13, m * 0.062)}px ${SANS}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('K39 · 暖光水彩小店绘本', w * 0.5, h * 0.91);
  };
})();
