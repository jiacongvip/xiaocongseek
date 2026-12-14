import type { QuickBuildAudioMode } from './quick-build-audio.js'

import { pathToFileURL } from 'node:url'

export type QuickBuildTemplateId = 'T1' | 'T2' | 'T3' | 'T4' | 'T5'
export type QuickBuildThemeKey = 'dark_news' | 'warm_editorial' | 'black_gold' | 'clean_light'

export interface QuickBuildTemplateSegment {
  part: string
  visual: string
  text: string
  words: number
  estSec: number
}

export interface QuickBuildTemplateSpec {
  id: QuickBuildTemplateId
  name: string
  shortDesc: string
  route: 'animation' | 'digital_human' | 'hybrid'
  bestFor: string
  defaultAudioMode: QuickBuildAudioMode
  defaultTheme: QuickBuildThemeKey
  defaultAccent: string
  outputSpec: string
}

export const QUICK_BUILD_TEMPLATES: QuickBuildTemplateSpec[] = [
  {
    id: 'T1',
    name: 'T1 新闻大事件 · 单屏逐字播报',
    shortDesc: '单屏常驻大标题，要点逐字打出并自动防压字上滚',
    route: 'animation',
    bestFor: '平台新规、行业大事件、突发快讯、政策动态、开通通知',
    defaultAudioMode: 'bgm_only',
    defaultTheme: 'dark_news',
    defaultAccent: '#ef4444',
    outputSpec: '1080×1920 竖屏 · 单屏常驻标题 + 逐字打字机 + 自动上滚防遮挡',
  },
  {
    id: 'T2',
    name: 'T2 实操步骤 / 避坑清单',
    shortDesc: '编号步骤卡逐条高亮展开，适合第一步第二步第三步教程',
    route: 'animation',
    bestFor: '第一步第二步第三步操作教程、避坑指南、清单盘点、流程拆解',
    defaultAudioMode: 'voice_with_bgm',
    defaultTheme: 'warm_editorial',
    defaultAccent: '#d97706',
    outputSpec: '1080×1920 竖屏 · 编号步骤卡逐条高亮 + 底部安全区防遮挡',
  },
  {
    id: 'T3',
    name: 'T3 强观点 · 大字金句',
    shortDesc: '高对比杂志大字切屏，节奏紧凑、关键词强视觉冲击',
    route: 'animation',
    bestFor: '痛点反差、老板观点、认知颠覆、短平快抓停刷',
    defaultAudioMode: 'voice_with_bgm',
    defaultTheme: 'black_gold',
    defaultAccent: '#f59e0b',
    outputSpec: '1080×1920 竖屏 · 黑金杂志大字切屏 + 节奏配音与 BGM',
  },
  {
    id: 'T4',
    name: 'T4 数字人口播 + 清晰字幕',
    shortDesc: '公司默认数字人全程出镜，配合克隆/预设音色与轻柔 BGM',
    route: 'digital_human',
    bestFor: '老板人设、强信任表达、面对面干货口播、情感共鸣',
    defaultAudioMode: 'voice_with_bgm',
    defaultTheme: 'dark_news',
    defaultAccent: '#f59e0b',
    outputSpec: '1080×1920 竖屏 · 数字人全程出镜 + 清晰口播与 BGM',
  },
  {
    id: 'T5',
    name: 'T5 数字人 + 动效混剪',
    shortDesc: '数字人出镜建立信任 + 动效步骤演示增强信息密度',
    route: 'hybrid',
    bestFor: '门店获客、小程序/产品卖点拆解、多步骤商业方案演示',
    defaultAudioMode: 'voice_with_bgm',
    defaultTheme: 'warm_editorial',
    defaultAccent: '#d97706',
    outputSpec: '1080×1920 竖屏 · 数字人出镜 + 动效演示混剪 + 统一音色与 BGM',
  },
]

export function getTemplateSpec(id: string): QuickBuildTemplateSpec {
  return QUICK_BUILD_TEMPLATES.find(t => t.id === id) || QUICK_BUILD_TEMPLATES[0]
}

const THEME_PALETTES: Record<QuickBuildThemeKey, {
  bgCss: string
  fg: string
  subFg: string
  cardBg: string
  cardBorder: string
  cardActiveBg: string
}> = {
  dark_news: {
    bgCss: 'radial-gradient(circle at 86% 10%, rgba(239,68,68,0.22), transparent 40%), radial-gradient(circle at 12% 88%, rgba(245,158,11,0.14), transparent 42%), linear-gradient(180deg, #10131a 0%, #090b10 100%)',
    fg: '#f8fafc',
    subFg: 'rgba(248,250,252,0.58)',
    cardBg: 'rgba(255,255,255,0.04)',
    cardBorder: 'rgba(255,255,255,0.09)',
    cardActiveBg: 'rgba(255,255,255,0.09)',
  },
  warm_editorial: {
    bgCss: 'radial-gradient(circle at 82% 14%, rgba(217,119,6,0.18), transparent 44%), radial-gradient(circle at 14% 85%, rgba(251,191,36,0.10), transparent 42%), linear-gradient(170deg, #181411 0%, #0f0d0b 100%)',
    fg: '#fafaf9',
    subFg: 'rgba(250,250,249,0.58)',
    cardBg: 'rgba(255,251,235,0.045)',
    cardBorder: 'rgba(255,251,235,0.11)',
    cardActiveBg: 'rgba(255,251,235,0.095)',
  },
  black_gold: {
    bgCss: 'radial-gradient(circle at 50% 18%, rgba(245,158,11,0.20), transparent 48%), linear-gradient(180deg, #0b0b0e 0%, #050507 100%)',
    fg: '#ffffff',
    subFg: 'rgba(255,255,255,0.56)',
    cardBg: 'rgba(255,255,255,0.04)',
    cardBorder: 'rgba(245,158,11,0.22)',
    cardActiveBg: 'rgba(245,158,11,0.11)',
  },
  clean_light: {
    bgCss: 'radial-gradient(circle at 88% 10%, rgba(217,119,6,0.10), transparent 38%), linear-gradient(180deg, #fafaf9 0%, #f3f2ee 100%)',
    fg: '#111827',
    subFg: 'rgba(17,24,39,0.56)',
    cardBg: 'rgba(255,255,255,0.82)',
    cardBorder: 'rgba(17,24,39,0.09)',
    cardActiveBg: '#ffffff',
  },
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function buildTimeline(segments: QuickBuildTemplateSegment[], totalDurationSec: number) {
  const safeSegs = (segments.length ? segments : [{ part: '要点', visual: '', text: '内容', words: 2, estSec: 6 }]).slice(0, 8)
  const rawTotal = safeSegs.reduce((s, item) => s + Math.max(2.4, item.estSec), 0)
  const scale = totalDurationSec / Math.max(1, rawTotal)
  let cursor = 0
  return safeSegs.map((seg, idx) => {
    const dur = Math.max(2, seg.estSec * scale)
    const start = cursor
    cursor += dur
    return {
      idx,
      part: seg.part,
      visual: seg.visual,
      text: seg.text,
      start,
      end: idx === safeSegs.length - 1 ? totalDurationSec : cursor,
    }
  })
}

/**
 * Render safe-area-protected 1080x1920 HTML for T1 (news typewriter), T2 (step checklist), T3 (bold statement).
 */
export function renderTemplateHtml(opts: {
  templateId: QuickBuildTemplateId
  theme: QuickBuildThemeKey
  accent: string
  companyName: string
  title: string
  segments: QuickBuildTemplateSegment[]
  totalDurationSec: number
  customPalette?: { bg: string; surface: string; text: string; accent: string }
  fontFilePath?: string
  fontUrl?: string
  fontFamily?: string
}): string {
  const { templateId, theme, companyName, title, segments, totalDurationSec, customPalette, fontFilePath, fontUrl, fontFamily } = opts
  const basePal = THEME_PALETTES[theme] || THEME_PALETTES.dark_news
  const accent = customPalette?.accent || opts.accent
  const pal = customPalette
    ? {
        ...basePal,
        bgCss: customPalette.bg,
        fg: customPalette.text,
        subFg: `${customPalette.text}b8`,
        cardBg: customPalette.surface,
        cardActiveBg: customPalette.surface,
        cardBorder: `${customPalette.text}24`,
      }
    : basePal
  const resolvedFontSrc = fontUrl || (fontFilePath ? pathToFileURL(fontFilePath).href : '')
  const customFontCss = resolvedFontSrc
    ? `@font-face { font-family: "DshPublicFont"; src: url("${resolvedFontSrc}"); font-display: block; }`
    : ''
  const fontFamilyStack = resolvedFontSrc
    ? '"DshPublicFont", -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
    : fontFamily
      ? `${fontFamily}, -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`
      : '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
  const timeline = buildTimeline(segments, totalDurationSec)
  const timelineJson = JSON.stringify(timeline)
  const brandDisplay = companyName && companyName !== '默认' ? companyName : (templateId === 'T1' ? '热点快讯' : templateId === 'T2' ? '实操手册' : '深度观点')

  // T3: Black-Gold Luxury Magazine Kinetic Statement (黑金杂志大片)
  if (templateId === 'T3') {
    const bgStage = customPalette?.bg
      ? customPalette.bg
      : `radial-gradient(ellipse 85% 45% at 50% 18%, ${accent}38 0%, transparent 65%), radial-gradient(circle at 82% 84%, ${accent}18 0%, transparent 45%), linear-gradient(180deg, #0b0a0e 0%, #050507 100%)`
    const fgMain = customPalette?.text || '#ffffff'
    const subFg = customPalette ? `${customPalette.text}99` : 'rgba(255,255,255,0.58)'
    const cardBg = customPalette?.surface || 'linear-gradient(155deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.02) 100%)'

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1080, initial-scale=1.0" />
<style>
  ${customFontCss}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px; height: 1920px; overflow: hidden;
    background: ${customPalette?.bg || '#050507'}; color: ${fgMain};
    font-family: ${fontFamilyStack};
  }
  .stage {
    position: relative; width: 1080px; height: 1920px;
    background: ${bgStage};
    padding: 92px 76px 176px;
    display: flex; flex-direction: column; justify-content: space-between;
    overflow: hidden;
  }
  .watermark {
    position: absolute; right: 24px; top: 380px;
    font-size: 460px; font-weight: 900; line-height: 1;
    color: ${accent}; opacity: 0.08; letter-spacing: -0.05em;
    pointer-events: none; font-variant-numeric: tabular-nums;
  }
  .masthead {
    position: relative; z-index: 2;
    display: flex; align-items: center; justify-content: space-between;
    padding-bottom: 26px; border-bottom: 1.5px solid ${accent}55;
  }
  .mastLeft { display: flex; align-items: center; gap: 16px; }
  .goldBar { width: 10px; height: 34px; border-radius: 999px; background: ${accent}; }
  .brand { font-size: 30px; font-weight: 800; letter-spacing: 0.08em; color: ${fgMain}; }
  .issue {
    padding: 8px 22px; border-radius: 999px;
    border: 1.5px solid ${accent}88; background: ${accent}1a;
    font-size: 24px; font-weight: 800; color: ${accent}; letter-spacing: 0.1em;
    font-variant-numeric: tabular-nums;
  }
  .hero { position: relative; z-index: 2; display: flex; flex-direction: column; gap: 42px; margin-top: -20px; }
  .topicTag {
    font-size: 46px; line-height: 1.3; font-weight: 700; color: ${subFg};
    padding-left: 22px; border-left: 4px solid ${accent}99;
  }
  .kickerWrap { display: flex; align-items: center; gap: 18px; }
  .kicker {
    display: inline-block; padding: 12px 30px; border-radius: 6px;
    background: ${accent}; color: #0b0a0e;
    font-size: 30px; font-weight: 900; letter-spacing: 0.08em;
  }
  .kickerLine { flex: 1; height: 2px; background: linear-gradient(90deg, ${accent}88, transparent); }
  .quoteCard {
    position: relative; padding: 68px 56px 64px; border-radius: 28px;
    background: ${cardBg};
    border: 2px solid ${accent}cc;
    box-shadow: 0 36px 90px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.16);
    overflow: hidden;
  }
  .quoteMark {
    position: absolute; top: 14px; left: 36px;
    font-size: 130px; line-height: 1; font-weight: 900;
    color: ${accent}; opacity: 0.28; font-family: Georgia, serif;
  }
  .quoteText {
    position: relative; z-index: 2;
    font-size: 70px; line-height: 1.36; font-weight: 900;
    color: ${fgMain}; letter-spacing: -0.015em; word-break: break-word;
  }
  .bottom { position: relative; z-index: 2; display: flex; flex-direction: column; gap: 18px; }
  .dots { display: flex; gap: 12px; }
  .dotItem { height: 8px; flex: 1; border-radius: 999px; background: rgba(255,255,255,0.14); overflow: hidden; }
  .dotFill { height: 100%; width: 0%; background: ${accent}; }
  .foot { display: flex; justify-content: space-between; font-size: 24px; font-weight: 600; color: ${subFg}; letter-spacing: 0.06em; }
</style>
</head>
<body>
  <div class="stage">
    <div class="watermark" id="wm">01</div>
    <div class="masthead">
      <div class="mastLeft"><span class="goldBar"></span><span class="brand">${escapeHtml(brandDisplay)}</span></div>
      <div class="issue" id="counter">01 / ${String(timeline.length).padStart(2, '0')}</div>
    </div>
    <div class="hero">
      <div class="topicTag">${escapeHtml(title)}</div>
      <div class="kickerWrap"><div class="kicker" id="kicker">${escapeHtml(timeline[0].part)}</div><div class="kickerLine"></div></div>
      <div class="quoteCard" id="card">
        <div class="quoteMark">“</div>
        <div class="quoteText" id="quoteText">${escapeHtml(timeline[0].text)}</div>
      </div>
    </div>
    <div class="bottom">
      <div class="dots" id="dots"></div>
      <div class="foot"><span>VIEWPOINT · 黑金大字金句</span><span id="timeLabel">00:00</span></div>
    </div>
  </div>
<script>
  const TIMELINE = ${timelineJson};
  const TOTAL = ${Math.max(1, totalDurationSec)};
  const wmEl = document.getElementById('wm');
  const counterEl = document.getElementById('counter');
  const kickerEl = document.getElementById('kicker');
  const quoteTextEl = document.getElementById('quoteText');
  const cardEl = document.getElementById('card');
  const dotsEl = document.getElementById('dots');
  const timeLabelEl = document.getElementById('timeLabel');
  const dotFills = TIMELINE.map(() => {
    const wrap = document.createElement('div');
    wrap.className = 'dotItem';
    const f = document.createElement('div');
    f.className = 'dotFill';
    wrap.appendChild(f);
    dotsEl.appendChild(wrap);
    return f;
  });
  function fmt(sec) {
    const s = Math.max(0, Math.floor(sec));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }
  function renderAt(t) {
    const clamped = Math.max(0, Math.min(TOTAL, t));
    timeLabelEl.textContent = fmt(clamped) + ' / ' + fmt(TOTAL);
    let active = TIMELINE[TIMELINE.length - 1];
    for (const seg of TIMELINE) {
      if (clamped >= seg.start && clamped <= seg.end) { active = seg; break; }
    }
    const numStr = String(active.idx + 1).padStart(2, '0');
    wmEl.textContent = numStr;
    counterEl.textContent = numStr + ' / ' + String(TIMELINE.length).padStart(2, '0');
    kickerEl.textContent = active.part;
    quoteTextEl.textContent = active.text;
    for (let i = 0; i < TIMELINE.length; i++) {
      const seg = TIMELINE[i];
      if (clamped < seg.start) dotFills[i].style.width = '0%';
      else if (clamped >= seg.end) dotFills[i].style.width = '100%';
      else dotFills[i].style.width = (((clamped - seg.start) / Math.max(0.2, seg.end - seg.start)) * 100).toFixed(1) + '%';
    }
    const rawP = Math.min(1, Math.max(0, (clamped - active.start) / 0.34));
    const ease = 1 - Math.pow(1 - rawP, 3);
    cardEl.style.opacity = String(0.2 + 0.8 * ease);
    cardEl.style.transform = 'scale(' + (0.94 + 0.06 * ease).toFixed(3) + ') translateY(' + ((1 - ease) * 32).toFixed(1) + 'px)';
  }
  window.__setFrameTime = renderAt;
  let startTs = performance.now();
  function loop(now) { renderAt(((now - startTs) / 1000) % TOTAL); requestAnimationFrame(loop); }
  renderAt(0);
  requestAnimationFrame(loop);
</script>
</body>
</html>`
  }

  // T2: Warm Archival Editorial Checklist (小红书/商业杂志暖纸手账风 — 明亮高转化)
  if (templateId === 'T2') {
    const bgStage = customPalette?.bg || '#f7f3ea'
    const fgMain = customPalette?.text || '#161618'
    const subFg = customPalette ? `${customPalette.text}99` : '#6b675f'
    const cardBg = customPalette?.surface || '#ffffff'
    const inkBorder = customPalette ? `${customPalette.text}33` : '#161618'
    const totalChars = timeline.reduce((s, item) => s + String(item.text || '').length, 0)
    const compact = timeline.length >= 5 || totalChars > 180
    const textPx = compact ? 32 : 37
    const headlinePx = title.length > 18 ? 60 : 68

    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1080, initial-scale=1.0" />
<style>
  ${customFontCss}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px; height: 1920px; overflow: hidden;
    background: ${bgStage}; color: ${fgMain};
    font-family: ${fontFamilyStack};
  }
  .stage {
    position: relative; width: 1080px; height: 1920px;
    background-color: ${bgStage};
    background-image: radial-gradient(${customPalette ? `${customPalette.text}14` : 'rgba(22,22,24,0.08)'} 2px, transparent 2px);
    background-size: 32px 32px;
    padding: 80px 66px 168px;
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .topRow { display: flex; align-items: center; justify-content: space-between; margin-bottom: 24px; }
  .stamp {
    display: inline-flex; align-items: center; gap: 12px;
    padding: 10px 24px; border-radius: 10px;
    background: ${accent}; color: #ffffff;
    font-size: 26px; font-weight: 900; letter-spacing: 0.06em;
    box-shadow: 5px 5px 0 ${inkBorder};
  }
  .brand { font-size: 26px; font-weight: 700; color: ${subFg}; }
  .headline {
    font-size: ${headlinePx}px; line-height: 1.2; font-weight: 900; color: ${fgMain};
    letter-spacing: -0.025em; margin-bottom: 30px;
    padding-bottom: 24px; border-bottom: 4px solid ${inkBorder};
  }
  .board { flex: 1; min-height: 0; position: relative; overflow: hidden; }
  .boardInner { display: flex; flex-direction: column; gap: 24px; padding: 4px 8px 28px 0; will-change: transform; }
  .card {
    padding: ${compact ? '24px 28px' : '30px 34px'}; border-radius: 20px;
    background: ${cardBg}; border: 3px solid ${inkBorder};
    box-shadow: 6px 6px 0 ${customPalette ? `${customPalette.text}1a` : 'rgba(22,22,24,0.12)'};
    opacity: 0; transform: translateY(22px);
  }
  .cardVisible { opacity: 0.72; transform: translateY(0); }
  .cardActive {
    opacity: 1; transform: translateY(0);
    border-color: ${accent};
    box-shadow: 10px 10px 0 ${accent};
  }
  .cardHead { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
  .stepBadge {
    display: inline-flex; align-items: center; gap: 12px;
    font-size: 28px; font-weight: 900; color: ${fgMain};
  }
  .stepNum {
    padding: 4px 16px; border-radius: 8px;
    background: ${inkBorder}; color: #ffffff;
    font-size: 24px; font-weight: 900; font-variant-numeric: tabular-nums;
  }
  .cardActive .stepNum { background: ${accent}; color: #ffffff; }
  .check {
    width: 34px; height: 34px; border-radius: 50%;
    border: 3px solid ${inkBorder}; display: flex; align-items: center; justify-content: center;
    font-size: 20px; font-weight: 900; color: transparent;
  }
  .cardVisible .check { background: ${inkBorder}; color: #ffffff; }
  .cardActive .check { background: ${accent}; border-color: ${accent}; color: #ffffff; }
  .cardText { font-size: ${textPx}px; line-height: 1.48; font-weight: 700; color: ${fgMain}; word-break: break-word; }
  .bottom { display: flex; flex-direction: column; gap: 14px; padding-top: 20px; }
  .foot { display: flex; justify-content: space-between; font-size: 24px; font-weight: 700; color: ${subFg}; }
  .track { width: 100%; height: 10px; border-radius: 999px; background: ${customPalette ? `${customPalette.text}22` : 'rgba(22,22,24,0.12)'}; overflow: hidden; }
  .fill { height: 100%; width: 0%; background: ${accent}; }
</style>
</head>
<body>
  <div class="stage">
    <div>
      <div class="topRow">
        <div class="stamp">实操清单 · 照着做</div>
        <div class="brand">${escapeHtml(brandDisplay)}</div>
      </div>
      <div class="headline">${escapeHtml(title)}</div>
    </div>
    <div class="board" id="board"><div class="boardInner" id="boardInner"></div></div>
    <div class="bottom">
      <div class="foot"><span>建议收藏 · 逐条对照</span><span id="timeLabel">00:00</span></div>
      <div class="track"><div class="fill" id="fill"></div></div>
    </div>
  </div>
<script>
  const TIMELINE = ${timelineJson};
  const TOTAL = ${Math.max(1, totalDurationSec)};
  const board = document.getElementById('board');
  const boardInner = document.getElementById('boardInner');
  const fill = document.getElementById('fill');
  const timeLabel = document.getElementById('timeLabel');
  const rows = TIMELINE.map((seg, i) => {
    const el = document.createElement('div');
    el.className = 'card';
    el.innerHTML = '<div class="cardHead"><div class="stepBadge"><span class="stepNum">STEP ' + String(i + 1).padStart(2, '0') + '</span><span class="stepPart"></span></div><span class="check">✓</span></div><div class="cardText"></div>';
    el.querySelector('.stepPart').textContent = seg.part;
    el.querySelector('.cardText').textContent = seg.text;
    boardInner.appendChild(el);
    return { el, seg };
  });
  function fmt(sec) {
    const s = Math.max(0, Math.floor(sec));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }
  function renderAt(t) {
    const clamped = Math.max(0, Math.min(TOTAL, t));
    fill.style.width = ((clamped / TOTAL) * 100).toFixed(2) + '%';
    timeLabel.textContent = fmt(clamped) + ' / ' + fmt(TOTAL);
    let lastVisibleEl = null;
    for (const r of rows) {
      if (clamped < r.seg.start) {
        r.el.className = 'card';
      } else if (clamped >= r.seg.end) {
        r.el.className = 'card cardVisible';
        lastVisibleEl = r.el;
      } else {
        r.el.className = 'card cardVisible cardActive';
        lastVisibleEl = r.el;
      }
    }
    if (lastVisibleEl) {
      const viewH = board.clientHeight || 1150;
      const bottomY = lastVisibleEl.offsetTop + lastVisibleEl.offsetHeight + 28;
      boardInner.style.transform = 'translateY(-' + Math.max(0, bottomY - viewH).toFixed(1) + 'px)';
    } else {
      boardInner.style.transform = 'translateY(0px)';
    }
  }
  window.__setFrameTime = renderAt;
  let startTs = performance.now();
  function loop(now) { renderAt(((now - startTs) / 1000) % TOTAL); requestAnimationFrame(loop); }
  renderAt(0);
  requestAnimationFrame(loop);
</script>
</body>
</html>`
  }

  // T1: High-Impact Financial / Breaking News Broadcast (央视财经 / 晚点快讯视觉)
  const bgStage = customPalette?.bg
    ? customPalette.bg
    : `radial-gradient(circle at 88% 8%, ${accent}38 0%, transparent 42%), linear-gradient(180deg, #0d121d 0%, #07090f 100%)`
  const fgMain = customPalette?.text || '#f8fafc'
  const subFg = customPalette ? `${customPalette.text}99` : 'rgba(248,250,252,0.62)'
  const totalChars = timeline.reduce((s, item) => s + String(item.text || '').length, 0)
  const compact = timeline.length >= 5 || totalChars > 180
  const textPx = compact ? 33 : 38
  const headlinePx = title.length > 18 ? 60 : 68

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1080, initial-scale=1.0" />
<style>
  ${customFontCss}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px; height: 1920px; overflow: hidden;
    background: ${customPalette?.bg || '#07090f'}; color: ${fgMain};
    font-family: ${fontFamilyStack};
  }
  .stage {
    position: relative; width: 1080px; height: 1920px;
    background: ${bgStage};
    padding: 0 64px 168px;
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .gridBg {
    position: absolute; inset: 0; pointer-events: none;
    background-image: linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px);
    background-size: 60px 60px;
  }
  .tickerBar {
    position: relative; z-index: 2; margin: 0 -64px 44px;
    padding: 58px 64px 24px;
    background: linear-gradient(90deg, ${accent} 0%, ${accent}cc 55%, transparent 100%);
    display: flex; align-items: center; justify-content: space-between;
  }
  .tickerLeft { display: flex; align-items: center; gap: 16px; color: #ffffff; font-size: 28px; font-weight: 900; letter-spacing: 0.1em; }
  .liveDot { width: 14px; height: 14px; border-radius: 50%; background: #ffffff; box-shadow: 0 0 14px #ffffff; }
  .tickerRight { font-size: 26px; font-weight: 700; color: ${fgMain}; opacity: 0.85; }
  .headlineWrap {
    position: relative; z-index: 2;
    padding-left: 28px; border-left: 10px solid ${accent};
    margin-bottom: 36px;
  }
  .headline {
    font-size: ${headlinePx}px; line-height: 1.2; font-weight: 900; color: ${fgMain};
    letter-spacing: -0.025em;
  }
  .rule { position: relative; z-index: 2; height: 2px; background: linear-gradient(90deg, ${accent}, rgba(255,255,255,0.12)); margin-bottom: 30px; }
  .board { position: relative; z-index: 2; flex: 1; min-height: 0; overflow: hidden; }
  .boardInner { display: flex; flex-direction: column; gap: 26px; padding-bottom: 30px; will-change: transform; }
  .row {
    position: relative; padding: 26px 32px 26px 36px;
    background: ${customPalette?.surface || 'rgba(255,255,255,0.035)'};
    border-left: 6px solid rgba(255,255,255,0.16);
    border-radius: 0 18px 18px 0;
    opacity: 0; transform: translateX(-18px);
  }
  .rowVisible { opacity: 0.72; transform: translateX(0); }
  .rowActive {
    opacity: 1; transform: translateX(0);
    background: ${customPalette?.surface || 'linear-gradient(90deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0.03) 100%)'};
    border-left-color: ${accent};
    box-shadow: 0 16px 40px rgba(0,0,0,0.34);
  }
  .rowHead { display: flex; align-items: baseline; gap: 16px; margin-bottom: 12px; }
  .rowNum { font-size: 38px; font-weight: 900; color: ${accent}; font-variant-numeric: tabular-nums; line-height: 1; }
  .rowPart { font-size: 30px; font-weight: 800; color: ${fgMain}; letter-spacing: 0.02em; }
  .rowText { font-size: ${textPx}px; line-height: 1.48; font-weight: 600; color: ${fgMain}; word-break: break-word; }
  .caret { display: inline-block; width: 10px; height: ${textPx}px; background: ${accent}; margin-left: 6px; vertical-align: -5px; box-shadow: 0 0 12px ${accent}; }
  .bottom { position: relative; z-index: 2; display: flex; flex-direction: column; gap: 14px; padding-top: 22px; }
  .foot { display: flex; justify-content: space-between; align-items: center; font-size: 24px; font-weight: 700; color: ${subFg}; }
  .bars { display: flex; align-items: flex-end; gap: 7px; height: 28px; }
  .bar { width: 7px; border-radius: 999px; background: ${accent}; }
  .track { width: 100%; height: 6px; border-radius: 999px; background: rgba(255,255,255,0.14); overflow: hidden; }
  .fill { height: 100%; width: 0%; background: ${accent}; }
</style>
</head>
<body>
  <div class="stage">
    <div class="gridBg"></div>
    <div>
      <div class="tickerBar">
        <div class="tickerLeft"><span class="liveDot"></span>BREAKING · 热点快讯</div>
        <div class="tickerRight">${escapeHtml(brandDisplay)}</div>
      </div>
      <div class="headlineWrap"><div class="headline">${escapeHtml(title)}</div></div>
      <div class="rule"></div>
    </div>
    <div class="board" id="board"><div class="boardInner" id="boardInner"></div></div>
    <div class="bottom">
      <div class="foot">
        <div class="bars" id="bars"></div>
        <span id="timeLabel">00:00</span>
      </div>
      <div class="track"><div class="fill" id="fill"></div></div>
    </div>
  </div>
<script>
  const TIMELINE = ${timelineJson};
  const TOTAL = ${Math.max(1, totalDurationSec)};
  const board = document.getElementById('board');
  const boardInner = document.getElementById('boardInner');
  const fill = document.getElementById('fill');
  const timeLabel = document.getElementById('timeLabel');
  const barsEl = document.getElementById('bars');
  const barNodes = [];
  for (let i = 0; i < 18; i++) {
    const b = document.createElement('div');
    b.className = 'bar';
    b.style.height = '10px';
    barsEl.appendChild(b);
    barNodes.push(b);
  }
  const rows = TIMELINE.map((seg, i) => {
    const el = document.createElement('div');
    el.className = 'row';
    el.innerHTML = '<div class="rowHead"><span class="rowNum">' + String(i + 1).padStart(2, '0') + '</span><span class="rowPart"></span></div><div class="rowText"></div>';
    el.querySelector('.rowPart').textContent = seg.part;
    boardInner.appendChild(el);
    return { el, textEl: el.querySelector('.rowText'), seg };
  });
  function fmt(sec) {
    const s = Math.max(0, Math.floor(sec));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }
  function renderAt(t) {
    const clamped = Math.max(0, Math.min(TOTAL, t));
    fill.style.width = ((clamped / TOTAL) * 100).toFixed(2) + '%';
    timeLabel.textContent = fmt(clamped) + ' / ' + fmt(TOTAL);
    for (let i = 0; i < barNodes.length; i++) {
      const h = 6 + Math.abs(Math.sin(clamped * 5.6 + i * 0.65)) * 22;
      barNodes[i].style.height = h.toFixed(1) + 'px';
    }
    let lastVisibleEl = null;
    for (const r of rows) {
      const { start, end, text } = r.seg;
      if (clamped < start) {
        r.el.className = 'row';
        r.textEl.textContent = '';
      } else if (clamped >= end) {
        r.el.className = 'row rowVisible';
        r.textEl.textContent = text;
        lastVisibleEl = r.el;
      } else {
        r.el.className = 'row rowVisible rowActive';
        const dur = Math.max(0.5, end - start);
        const progress = Math.min(1, Math.max(0, (clamped - start) / (dur * 0.85)));
        const chars = Math.max(1, Math.ceil(text.length * progress));
        r.textEl.innerHTML = '';
        r.textEl.appendChild(document.createTextNode(text.slice(0, chars)));
        if (chars < text.length || Math.floor(clamped * 3) % 2 === 0) {
          const c = document.createElement('span');
          c.className = 'caret';
          r.textEl.appendChild(c);
        }
        lastVisibleEl = r.el;
      }
    }
    if (lastVisibleEl) {
      const viewH = board.clientHeight || 1150;
      const bottomY = lastVisibleEl.offsetTop + lastVisibleEl.offsetHeight + 24;
      boardInner.style.transform = 'translateY(-' + Math.max(0, bottomY - viewH).toFixed(1) + 'px)';
    } else {
      boardInner.style.transform = 'translateY(0px)';
    }
  }
  window.__setFrameTime = renderAt;
  let startTs = performance.now();
  function loop(now) { renderAt(((now - startTs) / 1000) % TOTAL); requestAnimationFrame(loop); }
  renderAt(0);
  requestAnimationFrame(loop);
</script>
</body>
</html>`
}

const PREVIEW_SAMPLES: Record<QuickBuildTemplateId, { title: string; company: string; segments: QuickBuildTemplateSegment[] }> = {
  T1: {
    title: '视频号最新流量规则变化：这 3 类内容正在被重点推荐',
    company: '热点快讯',
    segments: [
      { part: '核心动态', visual: '单屏逐字播报', text: '官方最新调整推荐权重，完播率与真实互动成为首要指标，搬运混剪流量明显收紧。', words: 38, estSec: 4 },
      { part: '利好方向', visual: '要点高亮', text: '带有清晰观点、实操步骤和本地真实场景的原创短视频，冷启动推荐时长明显延长。', words: 37, estSec: 4 },
      { part: '立刻调整', visual: '行动提示', text: '把前 3 秒直接改成结果或反差，正文控制在 40 秒内，每条视频只讲透一个问题。', words: 37, estSec: 4 },
    ],
  },
  T2: {
    title: '实体门店拍短视频获客，照着这 3 步做最省心',
    company: '实操清单',
    segments: [
      { part: '先定精准人群', visual: '步骤卡 01', text: '只拍周边 3 公里真正会进店的客户关心的问题，别追跟生意无关的大众娱乐热点。', words: 37, estSec: 4 },
      { part: '套用固定结构', visual: '步骤卡 02', text: '前 3 秒抛痛点，中段给 3 条具体做法或避坑点，结尾自然引导领资料或到店体验。', words: 37, estSec: 4 },
      { part: '单点批量复用', visual: '步骤卡 03', text: '跑通一条高咨询脚本后，保留结构和视觉样式，每周换 3 个细分场景持续更新。', words: 36, estSec: 4 },
    ],
  },
  T3: {
    title: '同样发短视频，为什么别人一条就能来客户？',
    company: '老板观点',
    segments: [
      { part: '反差开场', visual: '大字切屏', text: '流量少不是因为拍得不够好，而是前 3 秒没戳中客户真痛点。', words: 28, estSec: 3.5 },
      { part: '核心逻辑', visual: '大字切屏', text: '客户刷视频不是看你自我介绍，是看你能不能帮他省钱省时间。', words: 29, estSec: 3.5 },
      { part: '一句话记住', visual: '大字切屏', text: '把自嗨换成客户视角，一条 30 秒真干货胜过百条硬广告。', words: 27, estSec: 3.5 },
    ],
  },
  T4: {
    title: '老板做短视频，不用每天硬背稿',
    company: '数字人口播',
    segments: [
      { part: '开场共鸣', visual: '数字人出镜', text: '很多老板一面对镜头就忘词，拍一条折腾一下午。', words: 22, estSec: 4 },
      { part: '轻松解法', visual: '清晰字幕', text: '提前录好一次数字人，输入想法直接生成口播成片。', words: 23, estSec: 4 },
      { part: '自然收口', visual: '行动引导', text: '省出时间专心做业务，账号依然稳定日更获客。', words: 21, estSec: 4 },
    ],
  },
  T5: {
    title: '3 个动作让门店老客主动帮你转介绍',
    company: '数字人 + 动效混剪',
    segments: [
      { part: '体验峰值递福利', visual: '动效步骤卡', text: '在客户最满意的那一刻递上专属礼遇卡，转化率翻倍。', words: 24, estSec: 4 },
      { part: '双边真实激励', visual: '动效步骤卡', text: '老客推荐好友双方都能拿实惠，分享毫无心理负担。', words: 23, estSec: 4 },
      { part: '自动复购闭环', visual: '动效步骤卡', text: '配合企业微信自动提醒，让老客每个月自然回店。', words: 22, estSec: 4 },
    ],
  },
}

/**
 * Render live 1080x1920 animated HTML preview for any template T1-T5.
 */
export function renderTemplatePreviewHtml(opts: {
  templateId: QuickBuildTemplateId
  companyName?: string
  title?: string
  customPalette?: { bg: string; surface: string; text: string; accent: string }
  fontUrl?: string
  fontFamily?: string
}): string {
  const spec = getTemplateSpec(opts.templateId)
  const sample = PREVIEW_SAMPLES[spec.id] || PREVIEW_SAMPLES.T1
  const title = (opts.title || '').trim() || sample.title
  const companyName = (opts.companyName || '').trim() || sample.company

  if (spec.id === 'T1' || spec.id === 'T2' || spec.id === 'T3') {
    return renderTemplateHtml({
      templateId: spec.id,
      theme: spec.defaultTheme,
      accent: opts.customPalette?.accent || spec.defaultAccent,
      companyName,
      title,
      segments: sample.segments,
      totalDurationSec: 12,
      customPalette: opts.customPalette,
      fontUrl: opts.fontUrl,
      fontFamily: opts.fontFamily,
    })
  }

  // T4 (Studio Talking-Head) & T5 (PiP Business Breakdown Mixcut) — cinematic studio framing, no generic stick-figure!
  const accent = opts.customPalette?.accent || spec.defaultAccent
  const fg = opts.customPalette?.text || '#ffffff'
  const isHybrid = spec.id === 'T5'
  const bgCss = opts.customPalette?.bg
    ? opts.customPalette.bg
    : isHybrid
      ? `radial-gradient(circle at 18% 12%, ${accent}33 0%, transparent 44%), linear-gradient(168deg, #12151f 0%, #090b10 100%)`
      : `radial-gradient(ellipse 80% 55% at 50% 42%, ${accent}2e 0%, transparent 66%), radial-gradient(circle at 16% 18%, rgba(56,189,248,0.16), transparent 45%), linear-gradient(180deg, #141925 0%, #090b10 100%)`
  const customFontCss = opts.fontUrl
    ? `@font-face { font-family: "DshPublicFont"; src: url("${opts.fontUrl}"); font-display: block; }`
    : ''
  const fontFamilyStack = opts.fontUrl
    ? '"DshPublicFont", -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
    : opts.fontFamily
      ? `${opts.fontFamily}, -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`
      : '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
  const timelineJson = JSON.stringify(buildTimeline(sample.segments, 12))

  if (!isHybrid) {
    // T4: Cinematic Talking-Head Studio Frame + Bold Viral Hook Title + Crisp Outline Subtitles
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1080, initial-scale=1.0" />
<style>
  ${customFontCss}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px; height: 1920px; overflow: hidden;
    background: ${opts.customPalette?.bg || '#090b10'}; color: ${fg};
    font-family: ${fontFamilyStack};
  }
  .stage {
    position: relative; width: 1080px; height: 1920px;
    background: ${bgCss};
    padding: 84px 66px 176px;
    display: flex; flex-direction: column; justify-content: space-between;
    overflow: hidden;
  }
  .bokeh1 {
    position: absolute; top: 380px; left: -120px; width: 520px; height: 520px;
    border-radius: 50%; background: radial-gradient(circle, ${accent}33 0%, transparent 70%);
    filter: blur(20px);
  }
  .bokeh2 {
    position: absolute; bottom: 420px; right: -100px; width: 460px; height: 460px;
    border-radius: 50%; background: radial-gradient(circle, rgba(96,165,250,0.22) 0%, transparent 70%);
    filter: blur(24px);
  }
  .camTop {
    position: relative; z-index: 2;
    display: flex; align-items: center; justify-content: space-between;
    font-size: 24px; font-weight: 700; color: rgba(255,255,255,0.72); letter-spacing: 0.08em;
  }
  .rec { display: inline-flex; align-items: center; gap: 12px; color: #ffffff; }
  .recDot { width: 14px; height: 14px; border-radius: 50%; background: #ef4444; box-shadow: 0 0 14px #ef4444; }
  .viralHeader {
    position: relative; z-index: 2; margin-top: 34px; text-align: center;
    display: flex; flex-direction: column; align-items: center; gap: 18px;
  }
  .hookBadge {
    padding: 10px 28px; border-radius: 999px;
    background: ${accent}; color: #0b0c10;
    font-size: 28px; font-weight: 900; letter-spacing: 0.06em;
  }
  .viralTitle {
    font-size: 76px; line-height: 1.18; font-weight: 900; color: #ffffff;
    text-shadow: 0 10px 32px rgba(0,0,0,0.65);
    letter-spacing: -0.02em;
  }
  .studioCenter {
    position: relative; z-index: 2; flex: 1;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 36px;
  }
  .lensRing {
    position: relative; width: 420px; height: 420px; border-radius: 50%;
    border: 2px solid ${accent}88;
    background: radial-gradient(circle at 50% 42%, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.02) 68%);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px;
    box-shadow: 0 0 90px ${accent}33, inset 0 0 40px rgba(255,255,255,0.08);
  }
  .lensInner {
    width: 344px; height: 344px; border-radius: 50%;
    border: 1.5px dashed rgba(255,255,255,0.28);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px;
  }
  .voiceWave { display: flex; align-items: center; gap: 10px; height: 84px; }
  .vBar { width: 10px; border-radius: 999px; background: ${accent}; box-shadow: 0 0 16px ${accent}99; }
  .lensLabel { font-size: 28px; font-weight: 800; color: #ffffff; letter-spacing: 0.04em; }
  .lensSub { font-size: 22px; color: rgba(255,255,255,0.68); }
  .subWrap {
    position: relative; z-index: 2; text-align: center;
    display: flex; flex-direction: column; align-items: center; gap: 22px;
  }
  .subText {
    font-size: 54px; line-height: 1.38; font-weight: 900; color: #ffffff;
    text-shadow: 0 4px 0 #000, 0 -2px 0 #000, 3px 0 0 #000, -3px 0 0 #000, 0 10px 28px rgba(0,0,0,0.85);
    padding: 0 16px;
  }
  .subPill {
    display: inline-block; padding: 8px 24px; border-radius: 999px;
    background: rgba(0,0,0,0.52); border: 1px solid ${accent}88;
    font-size: 24px; font-weight: 700; color: ${accent};
  }
  .track { width: 100%; height: 6px; border-radius: 999px; background: rgba(255,255,255,0.16); overflow: hidden; }
  .fill { height: 100%; width: 0%; background: ${accent}; }
</style>
</head>
<body>
  <div class="stage">
    <div class="bokeh1"></div>
    <div class="bokeh2"></div>
    <div>
      <div class="camTop">
        <span class="rec"><span class="recDot"></span>STUDIO 4K · 9:16</span>
        <span>${escapeHtml(companyName)}</span>
      </div>
      <div class="viralHeader">
        <div class="hookBadge">真人口播 · 强信任人设</div>
        <div class="viralTitle">${escapeHtml(title)}</div>
      </div>
    </div>
    <div class="studioCenter">
      <div class="lensRing">
        <div class="lensInner">
          <div class="voiceWave" id="wave"></div>
          <div class="lensLabel">数字人全程出镜</div>
          <div class="lensSub">自动匹配公司默认形象与克隆音色</div>
        </div>
      </div>
    </div>
    <div class="subWrap">
      <div class="subPill" id="partLabel">开场共鸣</div>
      <div class="subText" id="subText"></div>
      <div class="track"><div class="fill" id="fill"></div></div>
    </div>
  </div>
<script>
  const TIMELINE = ${timelineJson};
  const TOTAL = 12;
  const subEl = document.getElementById('subText');
  const partEl = document.getElementById('partLabel');
  const fillEl = document.getElementById('fill');
  const waveEl = document.getElementById('wave');
  const bars = [];
  for (let i = 0; i < 11; i++) {
    const b = document.createElement('div');
    b.className = 'vBar';
    waveEl.appendChild(b);
    bars.push(b);
  }
  function renderAt(t) {
    const clamped = Math.max(0, Math.min(TOTAL, t));
    fillEl.style.width = ((clamped / TOTAL) * 100).toFixed(2) + '%';
    for (let i = 0; i < bars.length; i++) {
      const centerWeight = 1 - Math.abs(i - 5) / 6;
      const h = 16 + Math.abs(Math.sin(clamped * 6.5 + i * 0.7)) * 68 * centerWeight;
      bars[i].style.height = h.toFixed(1) + 'px';
    }
    let active = TIMELINE[TIMELINE.length - 1];
    for (const seg of TIMELINE) {
      if (clamped >= seg.start && clamped <= seg.end) { active = seg; break; }
    }
    partEl.textContent = active.part;
    subEl.textContent = active.text;
  }
  let startTs = performance.now();
  function loop(now) { renderAt(((now - startTs) / 1000) % TOTAL); requestAnimationFrame(loop); }
  renderAt(0);
  requestAnimationFrame(loop);
</script>
</body>
</html>`
  }

  // T5: Hybrid PiP Presenter + Kinetic Infographic Card (画中画商业拆解大片)
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1080, initial-scale=1.0" />
<style>
  ${customFontCss}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px; height: 1920px; overflow: hidden;
    background: ${opts.customPalette?.bg || '#090b10'}; color: ${fg};
    font-family: ${fontFamilyStack};
  }
  .stage {
    position: relative; width: 1080px; height: 1920px;
    background: ${bgCss};
    padding: 82px 64px 172px;
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .pipHeader {
    display: grid; grid-template-columns: 270px minmax(0, 1fr); gap: 32px; align-items: center;
  }
  .pipBox {
    position: relative; width: 270px; height: 320px; border-radius: 30px;
    background: linear-gradient(155deg, rgba(255,255,255,0.12), rgba(255,255,255,0.03));
    border: 2.5px solid ${accent};
    box-shadow: 0 20px 50px rgba(0,0,0,0.45);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px;
    padding: 20px; text-align: center;
  }
  .pipWave { display: flex; align-items: center; gap: 6px; height: 48px; }
  .pipBar { width: 7px; border-radius: 999px; background: ${accent}; }
  .pipTag { font-size: 24px; font-weight: 800; color: #ffffff; }
  .pipSub { font-size: 20px; color: rgba(255,255,255,0.64); }
  .titleCol { display: flex; flex-direction: column; gap: 16px; }
  .eyebrow {
    width: fit-content; padding: 8px 20px; border-radius: 8px;
    background: ${accent}; color: #090b10;
    font-size: 24px; font-weight: 900; letter-spacing: 0.06em;
  }
  .title { font-size: 58px; line-height: 1.22; font-weight: 900; color: ${fg}; letter-spacing: -0.02em; }
  .heroCard {
    position: relative; flex: 1; margin: 44px 0 38px;
    padding: 58px 52px; border-radius: 34px;
    background: ${opts.customPalette?.surface || 'linear-gradient(160deg, rgba(255,255,255,0.09) 0%, rgba(255,255,255,0.03) 100%)'};
    border: 2px solid ${accent}99;
    box-shadow: 0 32px 80px rgba(0,0,0,0.45);
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .cardTop { display: flex; align-items: center; justify-content: space-between; }
  .bigNum { font-size: 112px; font-weight: 900; line-height: 1; color: ${accent}; font-variant-numeric: tabular-nums; }
  .stepTotal { font-size: 30px; font-weight: 700; opacity: 0.56; }
  .cardPart { font-size: 46px; font-weight: 900; color: ${fg}; margin-bottom: 24px; }
  .cardText { font-size: 50px; line-height: 1.44; font-weight: 700; color: ${fg}; opacity: 0.94; }
  .metricRow { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; padding-top: 28px; border-top: 1.5px solid rgba(255,255,255,0.12); }
  .metricPill {
    padding: 18px 20px; border-radius: 18px;
    background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1);
    font-size: 24px; font-weight: 700; text-align: center; opacity: 0.55;
  }
  .metricPillOn { background: ${accent}22; border-color: ${accent}; color: ${accent}; opacity: 1; }
  .footSub {
    padding: 26px 34px; border-radius: 20px;
    background: rgba(0,0,0,0.56); border: 1.5px solid rgba(255,255,255,0.14);
    font-size: 36px; line-height: 1.4; font-weight: 800; color: #ffffff; text-align: center;
  }
  .track { width: 100%; height: 6px; border-radius: 999px; background: rgba(255,255,255,0.14); overflow: hidden; margin-top: 20px; }
  .fill { height: 100%; width: 0%; background: ${accent}; }
</style>
</head>
<body>
  <div class="stage">
    <div class="pipHeader">
      <div class="pipBox">
        <div class="pipWave" id="wave"></div>
        <div class="pipTag">数字人画中画</div>
        <div class="pipSub">真人讲解 + 动效</div>
      </div>
      <div class="titleCol">
        <div class="eyebrow">${escapeHtml(companyName)} · 混剪拆解</div>
        <div class="title">${escapeHtml(title)}</div>
      </div>
    </div>
    <div class="heroCard" id="heroCard">
      <div class="cardTop">
        <div class="bigNum" id="bigNum">01</div>
        <div class="stepTotal" id="stepTotal">STAGE 01 / 03</div>
      </div>
      <div>
        <div class="cardPart" id="cardPart"></div>
        <div class="cardText" id="cardText"></div>
      </div>
      <div class="metricRow" id="metricRow"></div>
    </div>
    <div>
      <div class="footSub" id="subText"></div>
      <div class="track"><div class="fill" id="fill"></div></div>
    </div>
  </div>
<script>
  const TIMELINE = ${timelineJson};
  const TOTAL = 12;
  const bigNumEl = document.getElementById('bigNum');
  const stepTotalEl = document.getElementById('stepTotal');
  const cardPartEl = document.getElementById('cardPart');
  const cardTextEl = document.getElementById('cardText');
  const heroCardEl = document.getElementById('heroCard');
  const subEl = document.getElementById('subText');
  const fillEl = document.getElementById('fill');
  const metricRowEl = document.getElementById('metricRow');
  const waveEl = document.getElementById('wave');
  const bars = [];
  for (let i = 0; i < 7; i++) {
    const b = document.createElement('div');
    b.className = 'pipBar';
    waveEl.appendChild(b);
    bars.push(b);
  }
  const pills = TIMELINE.map((seg, i) => {
    const p = document.createElement('div');
    p.className = 'metricPill';
    p.textContent = '0' + (i + 1) + ' ' + seg.part.slice(0, 6);
    metricRowEl.appendChild(p);
    return p;
  });
  function renderAt(t) {
    const clamped = Math.max(0, Math.min(TOTAL, t));
    fillEl.style.width = ((clamped / TOTAL) * 100).toFixed(2) + '%';
    for (let i = 0; i < bars.length; i++) {
      bars[i].style.height = (10 + Math.abs(Math.sin(clamped * 6.2 + i * 0.8)) * 36).toFixed(1) + 'px';
    }
    let active = TIMELINE[TIMELINE.length - 1];
    for (const seg of TIMELINE) {
      if (clamped >= seg.start && clamped <= seg.end) { active = seg; break; }
    }
    const n = String(active.idx + 1).padStart(2, '0');
    bigNumEl.textContent = n;
    stepTotalEl.textContent = 'STAGE ' + n + ' / 0' + TIMELINE.length;
    cardPartEl.textContent = active.part;
    cardTextEl.textContent = active.text;
    subEl.textContent = active.text;
    for (let i = 0; i < pills.length; i++) {
      pills[i].className = i === active.idx ? 'metricPill metricPillOn' : 'metricPill';
    }
    const p = Math.min(1, Math.max(0, (clamped - active.start) / 0.32));
    const ease = 1 - Math.pow(1 - p, 3);
    heroCardEl.style.transform = 'translateY(' + ((1 - ease) * 20).toFixed(1) + 'px)';
    heroCardEl.style.opacity = String(0.45 + 0.55 * ease);
  }
  let startTs = performance.now();
  function loop(now) { renderAt(((now - startTs) / 1000) % TOTAL); requestAnimationFrame(loop); }
  renderAt(0);
  requestAnimationFrame(loop);
</script>
</body>
</html>`
}
