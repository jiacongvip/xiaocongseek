// V1–V15 MG 动效实时预览样片（Canvas 2D，与 _公共函数.js 共用基础工具）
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

  // V1 逐帧手绘 / 抖动线条（Line Boil）
  S.V1 = (c, w, h, t) => {
    const step = Math.floor(t * 12); // 12fps 一拍二
    const r = rng(101 + (step % 4) * 97);
    const j = (amp) => (r() - 0.5) * amp;
    c.fillStyle = '#f6efe2';
    c.fillRect(0, 0, w, h);
    // 纸纹点
    c.fillStyle = 'rgba(110,90,60,0.06)';
    const pr = rng(7);
    for (let i = 0; i < 240; i++) c.fillRect(pr() * w, pr() * h, 2, 2);

    const cx = w * 0.5, cy = h * 0.46, sc = Math.min(w, h) * 0.24;
    const bounce = Math.abs(Math.sin(t * 3.4));
    const sx = 1 + (1 - bounce) * 0.14, sy = 1 - (1 - bounce) * 0.12;

    // 错位平涂火焰色块
    c.save();
    c.translate(cx, cy - bounce * sc * 0.25);
    c.scale(sx, sy);
    c.fillStyle = '#e54836';
    c.beginPath();
    c.moveTo(j(3), -sc * 0.95 + j(3));
    c.bezierCurveTo(sc * 0.8 + j(4), -sc * 0.2, sc * 0.65 + j(4), sc * 0.7, j(3), sc * 0.72);
    c.bezierCurveTo(-sc * 0.65 + j(4), sc * 0.7, -sc * 0.8 + j(4), -sc * 0.2, j(3), -sc * 0.95);
    c.fill();
    c.fillStyle = '#f7c948';
    c.beginPath();
    c.arc(6 + j(3), sc * 0.16 + j(3), sc * 0.36, 0, TAU);
    c.fill();

    // 抖动墨线轮廓
    c.strokeStyle = '#1b1a18';
    c.lineWidth = Math.max(2.5, sc * 0.048);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(j(4), -sc + j(4));
    c.bezierCurveTo(sc * 0.82 + j(5), -sc * 0.24, sc * 0.64 + j(5), sc * 0.72, j(4), sc * 0.74);
    c.bezierCurveTo(-sc * 0.64 + j(5), sc * 0.72, -sc * 0.82 + j(5), -sc * 0.24, j(4), -sc + j(4));
    c.stroke();

    // 可爱豆豆眼
    c.fillStyle = '#1b1a18';
    c.beginPath(); c.arc(-sc * 0.16 + j(2), sc * 0.1 + j(2), sc * 0.065, 0, TAU); c.fill();
    c.beginPath(); c.arc(sc * 0.16 + j(2), sc * 0.1 + j(2), sc * 0.065, 0, TAU); c.fill();
    c.restore();

    // Cel 手绘烟圈与火星
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * TAU + t * 0.8;
      const rad = sc * (1.2 + 0.28 * Math.sin(t * 2.5 + i));
      const px = cx + Math.cos(ang) * rad + j(3);
      const py = cy + Math.sin(ang) * rad * 0.78 + j(3);
      c.strokeStyle = i % 2 ? '#e54836' : '#1b1a18';
      c.lineWidth = 2.2;
      c.beginPath();
      c.moveTo(px - 6, py); c.lineTo(px + 6, py);
      c.moveTo(px, py - 6); c.lineTo(px, py + 6);
      c.stroke();
    }

    // 手写感标题
    const fs = Math.max(18, Math.min(w, h) * 0.075);
    c.font = `900 ${fs}px ${SANS}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#1b1a18';
    c.fillText('手作 · LINE BOIL', cx + j(2.5), h * 0.83 + j(2.5));
  };

  // V2 等距 2.5D（Isometric 2.5D）
  S.V2 = (c, w, h, t) => {
    c.fillStyle = vgrad(c, h, '#eef4ff', '#dce7f8');
    c.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.54;
    const u = Math.min(w, h) * 0.088;

    function isoBox(gx, gy, gz, bh, topCol, leftCol, rightCol) {
      const sx = cx + (gx - gy) * u * 0.92;
      const sy = cy + (gx + gy) * u * 0.46 - gz * u;
      const topY = sy - bh * u;
      // 阴影
      c.fillStyle = 'rgba(30,58,138,0.10)';
      c.beginPath();
      c.moveTo(sx, sy + 6);
      c.lineTo(sx + u * 0.92, sy + u * 0.46 + 6);
      c.lineTo(sx, sy + u * 0.92 + 6);
      c.lineTo(sx - u * 0.92, sy + u * 0.46 + 6);
      c.closePath();
      c.fill();
      // 左面
      c.fillStyle = leftCol;
      c.beginPath();
      c.moveTo(sx - u * 0.92, topY + u * 0.46);
      c.lineTo(sx, topY + u * 0.92);
      c.lineTo(sx, sy + u * 0.92);
      c.lineTo(sx - u * 0.92, sy + u * 0.46);
      c.closePath();
      c.fill();
      // 右面
      c.fillStyle = rightCol;
      c.beginPath();
      c.moveTo(sx + u * 0.92, topY + u * 0.46);
      c.lineTo(sx, topY + u * 0.92);
      c.lineTo(sx, sy + u * 0.92);
      c.lineTo(sx + u * 0.92, sy + u * 0.46);
      c.closePath();
      c.fill();
      // 顶面
      c.fillStyle = topCol;
      c.beginPath();
      c.moveTo(sx, topY);
      c.lineTo(sx + u * 0.92, topY + u * 0.46);
      c.lineTo(sx, topY + u * 0.92);
      c.lineTo(sx - u * 0.92, topY + u * 0.46);
      c.closePath();
      c.fill();
    }

    const blocks = [
      [-1, -1, 1.3, '#60a5fa', '#2563eb', '#3b82f6'],
      [0, -1, 2.0, '#34d399', '#059669', '#10b981'],
      [1, -1, 1.1, '#fbbf24', '#d97706', '#f59e0b'],
      [-1, 0, 1.7, '#f87171', '#dc2626', '#ef4444'],
      [0, 0, 2.5, '#818cf8', '#4338ca', '#6366f1'],
      [1, 0, 1.4, '#38bdf8', '#0284c7', '#0ea5e9'],
      [-1, 1, 0.9, '#a7f3d0', '#10b981', '#34d399'],
      [0, 1, 1.6, '#fde68a', '#d97706', '#f59e0b'],
      [1, 1, 1.0, '#c4b5fd', '#6d28d9', '#8b5cf6'],
    ];
    blocks.forEach((b, i) => {
      const wave = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2.1 - i * 0.45));
      isoBox(b[0], b[1], 0, b[2] * wave, b[3], b[4], b[5]);
    });
  };

  // V3 扁平矢量（Flat Vector）
  S.V3 = (c, w, h, t) => {
    c.fillStyle = '#faf5eb';
    c.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    const tm = t % 4;
    const p1 = eBack(clamp(tm / 0.8, 0, 1));
    const p2 = eBack(clamp((tm - 0.35) / 0.8, 0, 1));
    const p3 = eBack(clamp((tm - 0.7) / 0.8, 0, 1));

    // 左色块
    c.fillStyle = '#2563eb';
    rrect(c, w * 0.1, h * 0.18, w * 0.34 * p1, h * 0.64, 18);
    c.fill();
    // 右上珊瑚圆
    c.fillStyle = '#f95d47';
    c.beginPath();
    c.arc(w * 0.69, h * 0.36, m * 0.17 * p2, 0, TAU);
    c.fill();
    // 右下亮黄胶囊
    c.fillStyle = '#f5b82e';
    rrect(c, w * 0.52, h * 0.58, w * 0.36 * p3, h * 0.22, h * 0.11);
    c.fill();
    // 动态白色指示点
    const dotX = lerp(w * 0.58, w * 0.82, 0.5 + 0.5 * Math.sin(t * 2.6));
    c.fillStyle = '#faf5eb';
    c.beginPath(); c.arc(dotX, h * 0.69, m * 0.055, 0, TAU); c.fill();

    // 左侧简洁文字
    c.fillStyle = '#faf5eb';
    c.font = `800 ${Math.max(16, m * 0.068)}px ${SANS}`;
    c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText('FLAT', w * 0.15, h * 0.44);
    c.fillText('VECTOR', w * 0.15, h * 0.56);
  };

  // V4 线条画（Line Art）
  S.V4 = (c, w, h, t) => {
    c.fillStyle = '#111318';
    c.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    const cx = w * 0.5, cy = h * 0.52;
    const pts = [];
    const N = 160;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const a = u * TAU * 2;
      const x = cx + Math.sin(a * 0.5) * w * 0.34 + Math.cos(a * 1.5) * m * 0.09;
      const y = cy + Math.cos(a) * h * 0.24 - Math.sin(a * 2) * m * 0.06;
      pts.push([x, y]);
    }
    const prog = (t % 5) / 5;
    const head = Math.floor(prog * N);

    // 淡参考轨迹
    c.strokeStyle = 'rgba(248,250,252,0.10)';
    c.lineWidth = 1.5;
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.stroke();

    // 正在生长的纯白单线
    c.strokeStyle = '#f8fafc';
    c.lineWidth = Math.max(2.5, m * 0.008);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    for (let i = 0; i <= head; i++) {
      if (i === 0) c.moveTo(pts[i][0], pts[i][1]);
      else c.lineTo(pts[i][0], pts[i][1]);
    }
    c.stroke();

    // 发光笔尖
    const tip = pts[head];
    glowDot(c, tip[0], tip[1], m * 0.055, '#38bdf8', 0.9);
    c.fillStyle = '#ffffff';
    c.beginPath(); c.arc(tip[0], tip[1], 4, 0, TAU); c.fill();
  };

  // V5 3D 渲染（3D Render）
  S.V5 = (c, w, h, t) => {
    const bg = c.createRadialGradient(w * 0.5, h * 0.42, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    bg.addColorStop(0, '#f3f4f8');
    bg.addColorStop(1, '#cfd7e6');
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    const cx = w * 0.5, cy = h * 0.5;

    // 地面柔影
    c.fillStyle = 'rgba(30,41,59,0.14)';
    c.beginPath();
    c.ellipse(cx, cy + m * 0.30, m * 0.25, m * 0.055, 0, 0, TAU);
    c.fill();

    // 环绕小球
    const orbs = [
      { ang: t * 1.1, rx: m * 0.30, ry: m * 0.11, r: m * 0.075, c1: '#ffe2d1', c2: '#fb7185', c3: '#881337' },
      { ang: t * 1.1 + TAU / 3, rx: m * 0.30, ry: m * 0.11, r: m * 0.068, c1: '#dcfce7', c2: '#34d399', c3: '#065f46' },
      { ang: t * 1.1 + TAU * 2 / 3, rx: m * 0.30, ry: m * 0.11, r: m * 0.062, c1: '#e0e7ff', c2: '#818cf8', c3: '#312e81' },
    ];
    function drawSphere(x, y, rad, c1, c2, c3) {
      const g = c.createRadialGradient(x - rad * 0.32, y - rad * 0.34, rad * 0.08, x, y, rad);
      g.addColorStop(0, c1);
      g.addColorStop(0.55, c2);
      g.addColorStop(1, c3);
      c.fillStyle = g;
      c.beginPath(); c.arc(x, y, rad, 0, TAU); c.fill();
    }
    orbs.filter((o) => Math.sin(o.ang) < 0).forEach((o) => {
      drawSphere(cx + Math.cos(o.ang) * o.rx, cy + Math.sin(o.ang) * o.ry, o.r, o.c1, o.c2, o.c3);
    });
    // 主球体（柔光粘土/陶瓷材质）
    drawSphere(cx, cy - Math.sin(t * 2) * m * 0.03, m * 0.22, '#ffffff', '#93c5fd', '#1d4ed8');
    orbs.filter((o) => Math.sin(o.ang) >= 0).forEach((o) => {
      drawSphere(cx + Math.cos(o.ang) * o.rx, cy + Math.sin(o.ang) * o.ry, o.r, o.c1, o.c2, o.c3);
    });
  };

  // V6 形变（Shape Morph）
  S.V6 = (c, w, h, t) => {
    c.fillStyle = '#0f172a';
    c.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    const cx = w * 0.5, cy = h * 0.48, rad = m * 0.24;
    const per = 1.8;
    const idx = Math.floor(t / per) % 4;
    const nxt = (idx + 1) % 4;
    const e = eBack(clamp(((t % per) - 0.95) / 0.75, 0, 1));
    const cols = ['#f97316', '#22c55e', '#38bdf8', '#f43f5e'];
    const labels = ['圆 · 起点', '星 · 灵感', '盾 · 信任', '心 · 共鸣'];

    function sampleShape(kind, a) {
      if (kind === 0) return [Math.cos(a), Math.sin(a)];
      if (kind === 1) {
        const k = 0.62 + 0.38 * Math.cos(a * 5);
        return [Math.cos(a) * k, Math.sin(a) * k];
      }
      if (kind === 2) {
        const x = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.55);
        const y = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.55);
        return [x * 0.9, y * 0.9];
      }
      const hx = 16 * Math.pow(Math.sin(a), 3) / 16;
      const hy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16;
      return [hx, hy];
    }

    c.fillStyle = mixHex(cols[idx], cols[nxt], clamp(e, 0, 1));
    c.beginPath();
    const N = 72;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * TAU;
      const pA = sampleShape(idx, a);
      const pB = sampleShape(nxt, a);
      const px = cx + lerp(pA[0], pB[0], e) * rad;
      const py = cy + lerp(pA[1], pB[1], e) * rad;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath();
    c.fill();

    c.fillStyle = 'rgba(248,250,252,0.82)';
    c.font = `600 ${Math.max(14, m * 0.055)}px ${SANS}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(labels[e > 0.5 ? nxt : idx], cx, h * 0.84);
  };

  // V7 贴纸讲解（Sticker Explainer）
  S.V7 = (c, w, h, t) => {
    c.fillStyle = '#fdf8ef';
    c.fillRect(0, 0, w, h);
    // 点阵底纹
    c.fillStyle = 'rgba(15,23,42,0.08)';
    for (let x = 20; x < w; x += 24) for (let y = 20; y < h; y += 24) c.fillRect(x, y, 2, 2);

    const m = Math.min(w, h);
    const stickers = [
      { x: w * 0.28, y: h * 0.34, rot: -0.10, bg: '#facc15', fg: '#111827', txt: 'STEP 01', delay: 0.0 },
      { x: w * 0.68, y: h * 0.36, rot: 0.08, bg: '#fb7185', fg: '#ffffff', txt: '核心卖点', delay: 0.45 },
      { x: w * 0.48, y: h * 0.68, rot: -0.04, bg: '#34d399', fg: '#064e3b', txt: '✓ 一键搞定', delay: 0.9 },
    ];
    const tm = t % 4.2;
    stickers.forEach((st) => {
      const sc = eBack(clamp((tm - st.delay) / 0.55, 0, 1));
      if (sc <= 0.02) return;
      c.save();
      c.translate(st.x, st.y);
      c.rotate(st.rot + Math.sin(t * 2.2 + st.delay * 5) * 0.02);
      c.scale(sc, sc);
      const bw = m * 0.46, bh = m * 0.18;
      // 投影
      c.fillStyle = 'rgba(15,23,42,0.16)';
      rrect(c, -bw / 2 + 4, -bh / 2 + 6, bw, bh, bh / 2);
      c.fill();
      // 白边贴纸底
      c.fillStyle = '#ffffff';
      rrect(c, -bw / 2 - 6, -bh / 2 - 6, bw + 12, bh + 12, (bh + 12) / 2);
      c.fill();
      // 主色贴纸
      c.fillStyle = st.bg;
      rrect(c, -bw / 2, -bh / 2, bw, bh, bh / 2);
      c.fill();
      c.fillStyle = st.fg;
      c.font = `800 ${Math.max(14, m * 0.068)}px ${SANS}`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(st.txt, 0, 1);
      c.restore();
    });
  };

  // V8 赛博朋克界面（Cyberpunk HUD / FUI）
  S.V8 = (c, w, h, t) => {
    c.fillStyle = '#050811';
    c.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    const cx = w * 0.5, cy = h * 0.5;

    // 细网格
    c.strokeStyle = 'rgba(0,240,255,0.08)';
    c.lineWidth = 1;
    for (let x = 0; x < w; x += 28) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    for (let y = 0; y < h; y += 28) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }

    // 旋转 HUD 准星环
    c.save();
    c.translate(cx, cy);
    c.rotate(t * 0.7);
    c.strokeStyle = '#00f0ff';
    c.lineWidth = 2;
    c.setLineDash([18, 10, 6, 10]);
    c.beginPath(); c.arc(0, 0, m * 0.30, 0, TAU); c.stroke();
    c.setLineDash([]);
    c.rotate(-t * 1.6);
    c.strokeStyle = '#ff2a85';
    c.lineWidth = 2.5;
    c.beginPath(); c.arc(0, 0, m * 0.21, 0, Math.PI * 1.4); c.stroke();
    c.restore();

    // 扫描扇形
    const sweep = t * 1.8;
    c.fillStyle = 'rgba(0,240,255,0.14)';
    c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, m * 0.29, sweep, sweep + 0.65); c.closePath(); c.fill();

    // 左上遥测读数
    c.fillStyle = '#00f0ff';
    c.font = `600 ${Math.max(10, m * 0.036)}px ${MONO}`;
    c.textAlign = 'left'; c.textBaseline = 'top';
    c.fillText(`SYS.HUD // ${(98.4 + Math.sin(t * 3) * 1.2).toFixed(1)}%`, 16, 14);
    c.fillStyle = '#ff2a85';
    c.fillText(`LOCK: ${Math.floor(t * 30) % 999}`, 16, 32);

    // 底部波形
    c.strokeStyle = '#00f0ff';
    c.lineWidth = 1.8;
    c.beginPath();
    for (let i = 0; i <= 48; i++) {
      const px = w * 0.12 + (w * 0.76 * i) / 48;
      const py = h * 0.87 + Math.sin(i * 0.55 + t * 6) * m * 0.032;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.stroke();
  };

  // V9 拼贴 / 剪贴（Collage / Cut-out）
  S.V9 = (c, w, h, t) => {
    c.fillStyle = '#e9e1d2';
    c.fillRect(0, 0, w, h);
    const step = Math.floor(t * 6); // 6fps 定格感
    const m = Math.min(w, h);
    const jitter = Math.sin(step * 1.7) * 0.04;

    // 拼贴彩纸条
    c.save();
    c.translate(w * 0.5, h * 0.52);
    c.rotate(-0.08 + jitter);
    c.fillStyle = '#1f2937';
    c.fillRect(-w * 0.36, -h * 0.22, w * 0.72, h * 0.44);
    c.restore();

    // 撕纸白框卡
    c.save();
    c.translate(w * 0.48, h * 0.48);
    c.rotate(0.05 - jitter * 0.8);
    c.fillStyle = '#fffdf8';
    c.fillRect(-w * 0.30, -h * 0.24, w * 0.60, h * 0.48);
    // 半调圆
    c.fillStyle = '#ef4444';
    c.beginPath(); c.arc(-w * 0.12, -h * 0.04, m * 0.12, 0, TAU); c.fill();
    c.fillStyle = '#eab308';
    c.beginPath(); c.arc(w * 0.10, h * 0.06, m * 0.10, 0, TAU); c.fill();
    c.fillStyle = '#111827';
    c.font = `900 ${Math.max(16, m * 0.075)}px ${SERIF}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('剪贴拼贴', 0, h * 0.02);
    c.restore();

    // 半透明胶带
    c.save();
    c.translate(w * 0.24, h * 0.22);
    c.rotate(-0.35);
    c.fillStyle = 'rgba(250,204,21,0.68)';
    c.fillRect(-34, -10, 68, 20);
    c.restore();
  };

  // V10 极光与毛玻璃（Aurora & Glassmorphism）
  S.V10 = (c, w, h, t) => {
    c.fillStyle = '#090d1a';
    c.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    // 流动极光光斑
    glowDot(c, w * (0.28 + 0.16 * Math.sin(t * 0.7)), h * (0.35 + 0.12 * Math.cos(t * 0.6)), m * 0.55, '#22c55e', 0.58);
    glowDot(c, w * (0.72 + 0.14 * Math.cos(t * 0.55)), h * (0.42 + 0.14 * Math.sin(t * 0.8)), m * 0.58, '#38bdf8', 0.55);
    glowDot(c, w * (0.52 + 0.18 * Math.sin(t * 0.5 + 2)), h * (0.72 + 0.10 * Math.cos(t * 0.7)), m * 0.52, '#a855f7', 0.52);

    // 居中毛玻璃卡片
    const cw = w * 0.66, ch = h * 0.48, cx = (w - cw) / 2, cy = (h - ch) / 2;
    c.fillStyle = 'rgba(255,255,255,0.12)';
    rrect(c, cx, cy, cw, ch, 18);
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.28)';
    c.lineWidth = 1.5;
    c.stroke();

    c.fillStyle = '#f8fafc';
    c.font = `700 ${Math.max(16, m * 0.072)}px ${SANS}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('AURORA GLASS', w * 0.5, cy + ch * 0.42);
    c.fillStyle = 'rgba(226,232,240,0.78)';
    c.font = `400 ${Math.max(11, m * 0.04)}px ${SANS}`;
    c.fillText('柔和发光 · 毛玻璃呼吸质感', w * 0.5, cy + ch * 0.64);
  };

  // V11 包豪斯几何（Geometric Bauhaus）
  S.V11 = (c, w, h, t) => {
    c.fillStyle = '#f4efe4';
    c.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    const rot = Math.sin(t * 1.4) * 0.25;
    // 红圆
    c.fillStyle = '#d93829';
    c.beginPath(); c.arc(w * 0.32, h * 0.42, m * 0.22, 0, TAU); c.fill();
    // 蓝方
    c.save();
    c.translate(w * 0.64, h * 0.36);
    c.rotate(rot);
    c.fillStyle = '#1d4ed8';
    c.fillRect(-m * 0.16, -m * 0.16, m * 0.32, m * 0.32);
    c.restore();
    // 黄三角
    c.fillStyle = '#eab308';
    c.beginPath();
    c.moveTo(w * 0.50, h * 0.44);
    c.lineTo(w * 0.78, h * 0.84);
    c.lineTo(w * 0.22, h * 0.84);
    c.closePath();
    c.fill();
    // 黑色结构线
    c.strokeStyle = '#141414';
    c.lineWidth = Math.max(3, m * 0.014);
    c.beginPath();
    c.moveTo(w * 0.12, h * 0.22); c.lineTo(w * 0.88, h * 0.22);
    c.moveTo(w * 0.50, h * 0.12); c.lineTo(w * 0.50, h * 0.90);
    c.stroke();
  };

  // V12 80 年代合成波 / VHS（80s Synthwave / VHS）
  S.V12 = (c, w, h, t) => {
    c.fillStyle = vgrad(c, h, '#14082b', '#3a0c58');
    c.fillRect(0, 0, w, h);
    const hy = h * 0.54, m = Math.min(w, h);

    // 条纹落日
    const sunR = m * 0.24;
    const sg = c.createLinearGradient(0, hy - sunR * 1.4, 0, hy + sunR * 0.2);
    sg.addColorStop(0, '#fde047');
    sg.addColorStop(0.55, '#fb7185');
    sg.addColorStop(1, '#c026d3');
    c.save();
    c.beginPath(); c.arc(w * 0.5, hy - sunR * 0.35, sunR, 0, TAU); c.clip();
    c.fillStyle = sg; c.fillRect(w * 0.5 - sunR, hy - sunR * 1.4, sunR * 2, sunR * 2);
    c.fillStyle = '#260a42';
    for (let i = 0; i < 6; i++) {
      const sy = hy - sunR * 0.2 + i * (sunR * 0.15);
      c.fillRect(w * 0.5 - sunR, sy, sunR * 2, 2 + i * 1.4);
    }
    c.restore();

    // 地平线透视霓虹网格
    c.fillStyle = '#0d061c';
    c.fillRect(0, hy, w, h - hy);
    c.strokeStyle = '#f472b6';
    c.lineWidth = 1.5;
    for (let i = -8; i <= 8; i++) {
      c.beginPath();
      c.moveTo(w * 0.5 + i * w * 0.04, hy);
      c.lineTo(w * 0.5 + i * w * 0.24, h);
      c.stroke();
    }
    const scroll = (t * 0.65) % 1;
    for (let i = 0; i < 8; i++) {
      const p = Math.pow((i + scroll) / 8, 1.9);
      const y = lerp(hy, h, p);
      c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
    }
    // VHS 扫描线与时间戳
    c.fillStyle = 'rgba(255,255,255,0.04)';
    for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1);
    c.fillStyle = '#67e8f9';
    c.font = `700 ${Math.max(11, m * 0.04)}px ${MONO}`;
    c.textAlign = 'left'; c.textBaseline = 'top';
    c.fillText('PLAY ▶ 1986  VHS', 16, 14);
  };

  // V13 像素（Pixel Art）
  S.V13 = (c, w, h, t) => {
    const px = Math.max(6, Math.round(Math.min(w, h) / 36));
    const cols = Math.ceil(w / px), rows = Math.ceil(h / px);
    const fillCell = (gx, gy, col) => { c.fillStyle = col; c.fillRect(gx * px, gy * px, px + 0.5, px + 0.5); };
    // 像素天空
    c.fillStyle = '#38bdf8'; c.fillRect(0, 0, w, h);
    // 像素云
    const shift = Math.floor(t * 5) % (cols + 8);
    [[4, 5], [18, 8], [30, 4]].forEach(([bx, by]) => {
      const cx = (bx + shift) % (cols + 6) - 3;
      for (let dx = 0; dx < 5; dx++) fillCell(cx + dx, by, '#ffffff');
      for (let dx = 1; dx < 4; dx++) fillCell(cx + dx, by - 1, '#ffffff');
    });
    // 草地与泥土
    const gy0 = Math.floor(rows * 0.72);
    for (let x = 0; x < cols; x++) {
      fillCell(x, gy0, '#22c55e');
      fillCell(x, gy0 + 1, '#16a34a');
      for (let y = gy0 + 2; y < rows; y++) fillCell(x, y, (x + y) % 2 ? '#92400e' : '#78350f');
    }
    // 跳跃像素小人 + 金币
    const hop = Math.round(Math.abs(Math.sin(t * 4.5)) * 4);
    const hx = Math.floor(cols * 0.35), hy = gy0 - 4 - hop;
    const sprite = [
      [0, 1, 1, 0],
      [1, 2, 2, 1],
      [0, 3, 3, 0],
      [3, 0, 0, 3],
    ];
    const pal = ['', '#ef4444', '#fde68a', '#1d4ed8'];
    sprite.forEach((row, ry) => row.forEach((v, rx) => { if (v) fillCell(hx + rx, hy + ry, pal[v]); }));
    const coinY = gy0 - 7 + Math.round(Math.sin(t * 5) * 1);
    for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 3; dy++) fillCell(Math.floor(cols * 0.65) + dx, coinY + dy, '#facc15');
  };

  // V14 液态流动（Liquid Motion）
  S.V14 = (c, w, h, t) => {
    c.fillStyle = vgrad(c, h, '#1e1b4b', '#311042');
    c.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    const waves = [
      { col: 'rgba(244,63,94,0.72)', amp: h * 0.10, freq: 2.2, spd: 1.4, base: h * 0.56 },
      { col: 'rgba(251,146,60,0.68)', amp: h * 0.08, freq: 3.1, spd: -1.8, base: h * 0.64 },
      { col: 'rgba(56,189,248,0.62)', amp: h * 0.09, freq: 1.8, spd: 1.1, base: h * 0.72 },
    ];
    waves.forEach((wv) => {
      c.fillStyle = wv.col;
      c.beginPath();
      c.moveTo(0, h);
      for (let x = 0; x <= w; x += 12) {
        const y = wv.base + Math.sin((x / w) * TAU * wv.freq + t * wv.spd) * wv.amp + Math.cos((x / w) * TAU + t * 0.9) * (wv.amp * 0.4);
        c.lineTo(x, y);
      }
      c.lineTo(w, h);
      c.closePath();
      c.fill();
    });
    // 液态漂浮球
    for (let i = 0; i < 4; i++) {
      const bx = w * (0.22 + i * 0.19) + Math.sin(t * 1.3 + i) * 16;
      const by = h * 0.34 + Math.cos(t * 1.6 + i * 1.4) * 20;
      const br = m * (0.065 + 0.015 * Math.sin(t * 2 + i));
      glowDot(c, bx, by, br * 1.8, i % 2 ? '#fb7185' : '#38bdf8', 0.65);
    }
  };

  // V15 综艺花字（Variety Captions）
  S.V15 = (c, w, h, t) => {
    c.fillStyle = vgrad(c, h, '#ff5f6d', '#ffc371');
    c.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.5, m = Math.min(w, h);
    // 旋转漫画射线
    c.save();
    c.translate(cx, cy);
    c.rotate(t * 0.35);
    c.fillStyle = 'rgba(255,255,255,0.16)';
    for (let i = 0; i < 12; i++) {
      c.beginPath();
      c.moveTo(0, 0);
      const a0 = (i / 12) * TAU, a1 = a0 + TAU / 24;
      c.arc(0, 0, Math.max(w, h), a0, a1);
      c.closePath();
      c.fill();
    }
    c.restore();

    const words = ['高能预警！', '直接封神！', '太绝了吧！'];
    const idx = Math.floor(t / 1.6) % words.length;
    const sc = eBack(clamp((t % 1.6) / 0.35, 0, 1));
    c.save();
    c.translate(cx, cy);
    c.rotate(-0.06 + Math.sin(t * 5) * 0.02);
    c.scale(sc, sc);
    const fs = Math.max(26, m * 0.18);
    c.font = `900 ${fs}px ${SANS}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    // 硬阴影 + 粗黑描边 + 粗白边 + 亮黄填充
    c.fillStyle = '#111827';
    c.fillText(words[idx], 5, 7);
    c.lineJoin = 'round';
    c.lineWidth = fs * 0.24;
    c.strokeStyle = '#111827';
    c.strokeText(words[idx], 0, 0);
    c.lineWidth = fs * 0.12;
    c.strokeStyle = '#ffffff';
    c.strokeText(words[idx], 0, 0);
    c.fillStyle = '#fde047';
    c.fillText(words[idx], 0, 0);
    c.restore();
  };
})();
