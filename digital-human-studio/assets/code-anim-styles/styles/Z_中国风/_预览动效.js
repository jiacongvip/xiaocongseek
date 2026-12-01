// Z1–Z15 中国风实时预览样片（Canvas 2D，与 _公共函数.js 共用基础工具）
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
  function seal(c, x, y, sz, ch) {
    c.fillStyle = '#b91c1c';
    rrect(c, x, y, sz, sz, 3);
    c.fill();
    c.fillStyle = '#fdf8ef';
    c.font = `700 ${Math.max(10, sz * 0.56)}px ${SERIF}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(ch, x + sz / 2, y + sz / 2 + 1);
  }
  function xuanPaper(c, w, h, base) {
    c.fillStyle = base || '#f3ead8';
    c.fillRect(0, 0, w, h);
    const r = rng(19);
    c.fillStyle = 'rgba(110,88,55,0.05)';
    for (let i = 0; i < 200; i++) c.fillRect(r() * w, r() * h, 2, 1.5);
  }

  // Z1 水墨 · 竹林留白
  S.Z1 = (c, w, h, t) => {
    xuanPaper(c, w, h, '#f3ece0');
    const m = Math.min(w, h);
    // 远山淡墨晕染
    for (let k = 0; k < 3; k++) {
      c.fillStyle = `rgba(30,36,42,${0.08 + k * 0.06})`;
      c.beginPath();
      c.moveTo(0, h);
      for (let x = 0; x <= w; x += 18) {
        const y = h * (0.58 + k * 0.1) - Math.sin(x * 0.008 + k * 1.6) * m * 0.12 - Math.cos(x * 0.019 + k) * m * 0.04;
        c.lineTo(x, y);
      }
      c.lineTo(w, h);
      c.closePath();
      c.fill();
    }
    // 摇曳墨竹
    const sway = Math.sin(t * 1.4) * 10;
    [0.72, 0.80, 0.86].forEach((rx, idx) => {
      const bx = w * rx;
      c.strokeStyle = `rgba(22,26,30,${0.75 - idx * 0.18})`;
      c.lineWidth = Math.max(3, m * (0.015 - idx * 0.003));
      c.beginPath();
      c.moveTo(bx, h);
      c.quadraticCurveTo(bx + sway * 0.5, h * 0.52, bx + sway, h * 0.12);
      c.stroke();
      for (let j = 0; j < 4; j++) {
        const ly = h * (0.28 + j * 0.14);
        const lx = bx + sway * (1 - j * 0.2);
        c.fillStyle = `rgba(22,26,30,${0.72 - idx * 0.15})`;
        c.save();
        c.translate(lx, ly);
        c.rotate(-0.6 + Math.sin(t * 2 + j) * 0.12);
        c.beginPath(); c.ellipse(-18, 0, 18, 4, 0, 0, TAU); c.fill();
        c.restore();
      }
    });
    seal(c, w * 0.12, h * 0.16, Math.max(22, m * 0.08), '墨');
  };

  // Z2 工笔 · 牡丹
  S.Z2 = (c, w, h, t) => {
    xuanPaper(c, w, h, '#f6efe0');
    const cx = w * 0.5, cy = h * 0.52, m = Math.min(w, h);
    const bloom = 0.88 + 0.12 * Math.sin(t * 1.5);
    // 绿叶
    for (let i = 0; i < 6; i++) {
      c.save(); c.translate(cx, cy); c.rotate((i / 6) * TAU + 0.3);
      c.fillStyle = '#3d6b4f'; c.strokeStyle = '#1f3b2a'; c.lineWidth = 1.4;
      c.beginPath(); c.ellipse(m * 0.24, 0, m * 0.14, m * 0.06, 0, 0, TAU); c.fill(); c.stroke();
      c.restore();
    }
    // 牡丹花瓣多层
    [3, 2, 1].forEach((layer) => {
      const n = 5 + layer * 2;
      const rad = m * 0.085 * layer * bloom;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + layer * 0.4 + Math.sin(t * 0.8) * 0.05;
        c.save(); c.translate(cx + Math.cos(a) * rad * 0.55, cy + Math.sin(a) * rad * 0.55); c.rotate(a);
        const g = c.createRadialGradient(0, 0, 2, 0, 0, rad * 0.7);
        g.addColorStop(0, '#fbcfe8'); g.addColorStop(1, '#be185d');
        c.fillStyle = g; c.strokeStyle = '#831843'; c.lineWidth = 1.1;
        c.beginPath(); c.ellipse(0, 0, rad * 0.62, rad * 0.42, 0, 0, TAU); c.fill(); c.stroke();
        c.restore();
      }
    });
    c.fillStyle = '#facc15'; c.beginPath(); c.arc(cx, cy, m * 0.045, 0, TAU); c.fill();
    seal(c, w * 0.82, h * 0.14, Math.max(22, m * 0.075), '工');
  };

  // Z3 写意 · 大笔挥洒
  S.Z3 = (c, w, h, t) => {
    xuanPaper(c, w, h, '#f4ede0');
    const m = Math.min(w, h);
    const prog = eOut(clamp((t % 4.5) / 1.4, 0, 1));
    c.strokeStyle = 'rgba(18,22,26,0.85)';
    c.lineCap = 'round';
    c.lineWidth = m * 0.08;
    c.beginPath();
    const N = 40;
    for (let i = 0; i <= Math.floor(N * prog); i++) {
      const u = i / N;
      const x = lerp(w * 0.14, w * 0.86, u);
      const y = h * 0.52 + Math.sin(u * Math.PI * 2.2) * h * 0.22;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.stroke();
    // 飞白细丝
    c.strokeStyle = 'rgba(244,237,224,0.65)';
    c.lineWidth = 2;
    c.beginPath();
    for (let i = 0; i <= Math.floor(N * prog); i++) {
      const u = i / N;
      const x = lerp(w * 0.14, w * 0.86, u);
      const y = h * 0.50 + Math.sin(u * Math.PI * 2.2) * h * 0.22;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.stroke();
    seal(c, w * 0.14, h * 0.72, Math.max(24, m * 0.085), '意');
  };

  // Z4 山水 · 青绿千里
  S.Z4 = (c, w, h, t) => {
    c.fillStyle = vgrad(c, h, '#efe6d0', '#dfd2b5');
    c.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    // 红日
    c.fillStyle = '#c84b31';
    c.beginPath(); c.arc(w * 0.74, h * 0.26, m * 0.09, 0, TAU); c.fill();
    // 层叠青绿山峰
    const layers = [
      { y: 0.52, col: '#7c9a92', amp: 0.18, ph: 0.4 },
      { y: 0.64, col: '#407067', amp: 0.15, ph: 1.8 },
      { y: 0.76, col: '#1f4e46', amp: 0.12, ph: 3.1 },
    ];
    layers.forEach((ly, i) => {
      c.fillStyle = ly.col;
      c.beginPath(); c.moveTo(0, h);
      for (let x = 0; x <= w; x += 14) {
        const y = h * ly.y - Math.abs(Math.sin(x * 0.007 + ly.ph + t * 0.08 * (i + 1))) * h * ly.amp;
        c.lineTo(x, y);
      }
      c.lineTo(w, h); c.closePath(); c.fill();
    });
    // 飘动云雾
    c.fillStyle = 'rgba(248,243,230,0.45)';
    const cx = ((t * 22) % (w + 180)) - 90;
    c.beginPath(); c.ellipse(cx, h * 0.60, 88, 14, 0, 0, TAU); c.fill();
    seal(c, w * 0.10, h * 0.14, Math.max(22, m * 0.075), '山');
  };

  // Z5 剪纸 · 红纸镂空
  S.Z5 = (c, w, h, t) => {
    c.fillStyle = '#fdf4e3';
    c.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.5, m = Math.min(w, h);
    c.save(); c.translate(cx, cy); c.rotate(t * 0.25);
    c.fillStyle = '#c81e1e';
    const petals = 8;
    for (let i = 0; i < petals; i++) {
      c.rotate(TAU / petals);
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(m * 0.16, -m * 0.22, 0, -m * 0.36);
      c.quadraticCurveTo(-m * 0.16, -m * 0.22, 0, 0);
      c.fill();
      // 镂空菱形
      c.fillStyle = '#fdf4e3';
      c.beginPath();
      c.moveTo(0, -m * 0.14); c.lineTo(m * 0.04, -m * 0.21); c.lineTo(0, -m * 0.28); c.lineTo(-m * 0.04, -m * 0.21);
      c.closePath(); c.fill();
      c.fillStyle = '#c81e1e';
    }
    c.restore();
    c.fillStyle = '#fdf4e3'; c.beginPath(); c.arc(cx, cy, m * 0.08, 0, TAU); c.fill();
    c.fillStyle = '#c81e1e'; c.font = `900 ${Math.max(16, m * 0.09)}px ${SERIF}`;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('福', cx, cy + 1);
  };

  // Z6 年画 · 红灯笼对联
  S.Z6 = (c, w, h, t) => {
    c.fillStyle = '#7f1d1d';
    c.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    const sway = Math.sin(t * 2.2) * 0.12;
    [0.3, 0.7].forEach((rx) => {
      c.save();
      c.translate(w * rx, h * 0.14);
      c.rotate(sway);
      c.strokeStyle = '#facc15'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(0, m * 0.12); c.stroke();
      c.fillStyle = '#dc2626';
      c.beginPath(); c.ellipse(0, m * 0.30, m * 0.16, m * 0.18, 0, 0, TAU); c.fill();
      c.strokeStyle = '#facc15'; c.lineWidth = 2; c.stroke();
      c.fillStyle = '#facc15';
      c.fillRect(-m * 0.07, m * 0.11, m * 0.14, m * 0.04);
      c.fillRect(-m * 0.07, m * 0.46, m * 0.14, m * 0.04);
      c.fillStyle = '#fef08a'; c.font = `900 ${Math.max(16, m * 0.11)}px ${SERIF}`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(rx < 0.5 ? '春' : '福', 0, m * 0.30);
      c.restore();
    });
  };

  // Z7 皮影 · 光后剪影
  S.Z7 = (c, w, h, t) => {
    const g = c.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
    g.addColorStop(0, '#fde68a'); g.addColorStop(0.65, '#d97706'); g.addColorStop(1, '#451a03');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.56, m = Math.min(w, h);
    const arm = Math.sin(t * 3.2) * 0.45;
    c.save(); c.translate(cx, cy);
    c.fillStyle = '#1c0f06';
    // 人物剪影
    c.beginPath(); c.arc(0, -m * 0.22, m * 0.08, 0, TAU); c.fill();
    c.beginPath(); c.moveTo(-m * 0.12, m * 0.20); c.lineTo(-m * 0.06, -m * 0.13); c.lineTo(m * 0.06, -m * 0.13); c.lineTo(m * 0.14, m * 0.20); c.closePath(); c.fill();
    // 摆动手臂与操纵杆
    c.strokeStyle = '#1c0f06'; c.lineWidth = Math.max(5, m * 0.025); c.lineCap = 'round';
    c.beginPath(); c.moveTo(m * 0.05, -m * 0.09); c.lineTo(m * 0.24, -m * 0.08 + Math.sin(arm) * m * 0.12); c.stroke();
    c.strokeStyle = 'rgba(28,15,6,0.45)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(m * 0.24, -m * 0.08 + Math.sin(arm) * m * 0.12); c.lineTo(m * 0.24, h * 0.44); c.stroke();
    c.restore();
  };

  // Z8 敦煌 · 飞天壁画
  S.Z8 = (c, w, h, t) => {
    c.fillStyle = '#d9bfa0';
    c.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.5, m = Math.min(w, h);
    // 矿物颜料光轮
    glowDot(c, cx, cy, m * 0.42, '#f59e0b', 0.48);
    c.strokeStyle = '#0f766e'; c.lineWidth = 4;
    c.beginPath(); c.arc(cx, cy, m * 0.28, 0, TAU); c.stroke();
    c.strokeStyle = '#b91c1c'; c.lineWidth = 2;
    c.beginPath(); c.arc(cx, cy, m * 0.33, 0, TAU); c.stroke();
    // 飘动彩带
    ['#0f766e', '#b91c1c', '#d97706'].forEach((col, i) => {
      c.strokeStyle = col; c.lineWidth = Math.max(4, m * 0.02);
      c.beginPath();
      for (let x = w * 0.10; x <= w * 0.90; x += 10) {
        const u = (x - w * 0.1) / (w * 0.8);
        const y = cy + Math.sin(u * TAU * 1.5 + t * 2 + i * 1.1) * m * 0.16 + (i - 1) * 16;
        if (x === w * 0.10) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    });
  };

  // Z9 青花 · 白底蓝花
  S.Z9 = (c, w, h, t) => {
    c.fillStyle = '#f8fafc';
    c.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.5, m = Math.min(w, h);
    c.strokeStyle = '#1e3a8a'; c.lineWidth = 3;
    c.strokeRect(14, 14, w - 28, h - 28);
    c.lineWidth = 1; c.strokeRect(20, 20, w - 40, h - 40);
    c.save(); c.translate(cx, cy); c.rotate(t * 0.22);
    for (let i = 0; i < 12; i++) {
      c.rotate(TAU / 12);
      c.fillStyle = i % 2 ? '#1d4ed8' : '#3b82f6';
      c.beginPath(); c.ellipse(0, -m * 0.22, m * 0.055, m * 0.13, 0, 0, TAU); c.fill();
    }
    c.fillStyle = '#f8fafc'; c.beginPath(); c.arc(0, 0, m * 0.11, 0, TAU); c.fill();
    c.strokeStyle = '#1e3a8a'; c.lineWidth = 2.5; c.stroke();
    c.restore();
    c.fillStyle = '#1e3a8a'; c.font = `700 ${Math.max(14, m * 0.08)}px ${SERIF}`;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('青花', cx, cy + 1);
  };

  // Z10 木版画 · 套色木刻
  S.Z10 = (c, w, h, t) => {
    c.fillStyle = '#efe5d1';
    c.fillRect(0, 0, w, h);
    const m = Math.min(w, h);
    // 粗刻线海浪与山
    c.fillStyle = '#1c1917';
    c.beginPath(); c.moveTo(0, h); c.lineTo(w * 0.35, h * 0.34); c.lineTo(w * 0.68, h * 0.72); c.lineTo(w, h * 0.42); c.lineTo(w, h); c.closePath(); c.fill();
    // 套色错位朱红太阳
    c.fillStyle = '#c2410c';
    c.beginPath(); c.arc(w * 0.72 + Math.sin(t * 1.5) * 3, h * 0.28, m * 0.12, 0, TAU); c.fill();
    // 刻刀白线纹理
    c.strokeStyle = '#efe5d1'; c.lineWidth = 2;
    for (let y = h * 0.56; y < h; y += 12) {
      c.beginPath();
      for (let x = 0; x <= w; x += 18) {
        const wy = y + Math.sin(x * 0.03 + t * 2) * 5;
        if (x === 0) c.moveTo(x, wy); else c.lineTo(x, wy);
      }
      c.stroke();
    }
  };

  // Z11 京剧脸谱
  S.Z11 = (c, w, h, t) => {
    c.fillStyle = '#18181b';
    c.fillRect(0, 0, w, h);
    const cx = w * 0.5, cy = h * 0.5, m = Math.min(w, h);
    const pulse = 1 + Math.sin(t * 2.4) * 0.03;
    c.save(); c.translate(cx, cy); c.scale(pulse, pulse);
    c.fillStyle = '#dc2626';
    c.beginPath(); c.ellipse(0, 0, m * 0.28, m * 0.36, 0, 0, TAU); c.fill();
    // 对称黑白金纹样
    c.fillStyle = '#fafafa';
    c.beginPath(); c.ellipse(-m * 0.10, -m * 0.06, m * 0.07, m * 0.04, -0.3, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(m * 0.10, -m * 0.06, m * 0.07, m * 0.04, 0.3, 0, TAU); c.fill();
    c.fillStyle = '#111111';
    c.beginPath(); c.arc(-m * 0.10, -m * 0.06, m * 0.028, 0, TAU); c.fill();
    c.beginPath(); c.arc(m * 0.10, -m * 0.06, m * 0.028, 0, TAU); c.fill();
    c.strokeStyle = '#facc15'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(0, -m * 0.28); c.lineTo(0, m * 0.18); c.stroke();
    c.restore();
  };

  // Z12 书法 · 毛笔逐笔写出
  S.Z12 = (c, w, h, t) => {
    xuanPaper(c, w, h, '#f5eee0');
    const cx = w * 0.5, cy = h * 0.5, m = Math.min(w, h);
    // 米字格
    c.strokeStyle = 'rgba(185,28,28,0.22)'; c.lineWidth = 1;
    const bx = cx - m * 0.32, by = cy - m * 0.32, bs = m * 0.64;
    c.strokeRect(bx, by, bs, bs);
    c.setLineDash([5, 5]);
    c.beginPath(); c.moveTo(bx, cy); c.lineTo(bx + bs, cy); c.moveTo(cx, by); c.lineTo(cx, by + bs); c.stroke();
    c.setLineDash([]);
    const chars = ['道', '法', '自', '然'];
    const idx = Math.floor(t / 1.8) % chars.length;
    const alpha = eOut(clamp((t % 1.8) / 0.6, 0, 1));
    c.globalAlpha = alpha;
    c.fillStyle = '#141414';
    c.font = `900 ${Math.max(40, m * 0.42)}px ${SERIF}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(chars[idx], cx, cy + 4);
    c.globalAlpha = 1;
    seal(c, bx + bs + 12, by + bs - 28, 24, '书');
  };

  // Z13 水墨漫画
  S.Z13 = (c, w, h, t) => {
    xuanPaper(c, w, h, '#f2ebe0');
    const m = Math.min(w, h);
    // 漫画分镜框
    c.strokeStyle = '#18181b'; c.lineWidth = 3;
    c.strokeRect(w * 0.08, h * 0.12, w * 0.40, h * 0.76);
    c.strokeRect(w * 0.52, h * 0.12, w * 0.40, h * 0.76);
    // 左格墨晕与侠客剪影
    glowDot(c, w * 0.28, h * 0.48, m * 0.22, '#334155', 0.45);
    c.fillStyle = '#18181b';
    c.beginPath(); c.arc(w * 0.28, h * 0.44, m * 0.08, 0, TAU); c.fill();
    // 右格速度线与拟声词
    c.strokeStyle = 'rgba(24,24,27,0.5)'; c.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const y = h * (0.2 + i * 0.08);
      c.beginPath(); c.moveTo(w * 0.56, y); c.lineTo(w * (0.72 + 0.14 * Math.sin(t * 4 + i)), y); c.stroke();
    }
    c.fillStyle = '#b91c1c'; c.font = `900 ${Math.max(18, m * 0.11)}px ${SERIF}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('飒！', w * 0.72, h * 0.52);
  };

  // Z14 彩铅手绘
  S.Z14 = (c, w, h, t) => {
    xuanPaper(c, w, h, '#fbf6ec');
    const m = Math.min(w, h);
    // 彩铅排线山坡与太阳
    const cols = ['#f97316', '#facc15', '#22c55e', '#38bdf8'];
    cols.forEach((col, i) => {
      c.strokeStyle = hex(col, 0.65); c.lineWidth = 2.2;
      for (let k = 0; k < 14; k++) {
        const x0 = w * (0.12 + i * 0.20) + k * 5;
        const y0 = h * (0.34 + Math.sin(t + i) * 0.03) + k * 2;
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + m * 0.14, y0 + m * 0.24); c.stroke();
      }
    });
    c.fillStyle = '#44403c'; c.font = `600 ${Math.max(14, m * 0.065)}px ${SANS}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('彩铅排线 · 纸张肌理', w * 0.5, h * 0.82);
  };

  // Z15 温暖水彩科普卡
  S.Z15 = (c, w, h, t) => {
    xuanPaper(c, w, h, '#fcf7ef');
    const m = Math.min(w, h);
    glowDot(c, w * 0.28, h * 0.36, m * 0.38, '#fbbf24', 0.45);
    glowDot(c, w * 0.74, h * 0.60, m * 0.36, '#34d399', 0.42);
    // 科普卡片
    const cw = w * 0.72, ch = h * 0.54, cx = (w - cw) / 2, cy = (h - ch) / 2 + Math.sin(t * 1.8) * 4;
    c.fillStyle = 'rgba(255,255,255,0.88)';
    rrect(c, cx, cy, cw, ch, 16); c.fill();
    c.strokeStyle = 'rgba(180,140,90,0.35)'; c.lineWidth = 1.5; c.stroke();
    c.fillStyle = '#0f766e'; c.font = `700 ${Math.max(15, m * 0.07)}px ${SANS}`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('温暖水彩科普卡', w * 0.5, cy + ch * 0.42);
    c.fillStyle = '#57534e'; c.font = `400 ${Math.max(11, m * 0.042)}px ${SANS}`;
    c.fillText('柔和晕染 · 友好易懂的知识讲解', w * 0.5, cy + ch * 0.66);
  };
})();
