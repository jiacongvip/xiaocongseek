// @ts-nocheck — 商业图片生成工作台（场景卡 + Skill 润色出图 + 直出兜底）
import { useMemo, useState } from 'react'
import css from './DigitalHumanImageStudio.module.css'

type ImageScene = {
  id: string
  label: string
  ratio: string
  desc: string
  example: string
  directive: string
}

const IMAGE_SCENES: ImageScene[] = [
  {
    id: 'video-cover',
    label: '短视频爆款封面',
    ratio: '9:16',
    desc: '主体居中突出，顶部预留干净放字区，抓停顿',
    example: '一位专业家装顾问拿着瓷砖样板站在明亮展厅里，表情真诚，顶部留出放标题的干净背景',
    directive: '9:16 竖屏短视频封面，主体占画面中下 60%，顶部留出 25% 干净负空间放标题大字，光影质感强，画面内不要出现任何文字或水印。',
  },
  {
    id: 'xhs-note',
    label: '小红书种草图文',
    ratio: '3:4',
    desc: '自然生活实拍/杂志编辑风，支持 3 张成套出图',
    example: '奶油风客厅全屋定制实拍质感，午后自然窗光洒在木地板和布艺沙发上，高级松弛感',
    directive: '3:4 小红书高质感实拍编辑风，柔和自然光、真实材质纹理、高级生活感，不要过度塑料磨皮，画面内不要乱码文字。',
  },
  {
    id: 'product-hero',
    label: '产品场景主图',
    ratio: '1:1',
    desc: '商业棚拍与真实使用场景，突出材质与核心卖点',
    example: '一款哑光极简保温杯放在原木桌面上，旁边有柔和晨光和水珠细节，背景简洁高级',
    directive: '商业产品精修主图，主体细节清晰锐利、柔光箱布光、自然柔和阴影、背景干净不抢主体，严禁畸变或乱码文字。',
  },
  {
    id: 'before-after',
    label: '前后效果对比图',
    ratio: '9:16',
    desc: '左右/上下 50/50 强烈反差构图，直观证明效果',
    example: '老旧昏暗厨房翻新前后的对比图，左侧旧橱柜油渍斑驳，右侧焕然一新极简白色岩板台面明亮整洁',
    directive: '左右/上下 50/50 分屏对比构图（split-screen before and after），前后光线与整洁度反差强烈直观，画面中不要出现乱码文字。',
  },
  {
    id: 'store-poster',
    label: '门店活动海报底图',
    ratio: '3:4',
    desc: '高级商业视觉底图，预留上下安全文案区',
    example: '高端轻奢美甲皮肤管理门店春季焕新视觉底图，浅香槟金与暖白柔光氛围，上方留白放活动标题',
    directive: '高级商业宣传海报底图，视觉主体偏下，上方与底部留出清晰干净的文字排版安全区，色调统一克制，画面不要生成乱码汉字。',
  },
  {
    id: 'info-card',
    label: '干货信息图卡片',
    ratio: '3:4',
    desc: '清爽编辑风结构排版，适合避坑清单与科普账号',
    example: '装修选材避坑指南视觉底图，极简暖米白纸质底色搭配干净的几何分区图标感，适合做知识卡片',
    directive: '清爽编辑部信息图美学，浅暖灰或深炭黑高对比度背景、规整的模块化构图与简洁图形元素，避免复杂杂乱细节与乱码文字。',
  },
]

const RATIOS = ['9:16', '3:4', '1:1', '16:9', '4:3']

function SceneGlyph({ id }: { id: string }) {
  if (id === 'before-after') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M12 4v16" />
        <path d="M7 10h2M15 10h2M15 14h2" />
      </svg>
    )
  }
  if (id === 'xhs-note') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="3" width="12" height="16" rx="2" />
        <path d="M16 7h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2" />
      </svg>
    )
  }
  if (id === 'product-hero') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
        <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
      </svg>
    )
  }
  if (id === 'store-poster') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 8h8M8 12h5" />
        <circle cx="14.5" cy="16" r="2" />
      </svg>
    )
  }
  if (id === 'info-card') {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M7 9h10M7 13h6M7 17h4" />
      </svg>
    )
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="5" y="2.5" width="14" height="19" rx="2.5" />
      <path d="M8 7h8" />
      <circle cx="12" cy="14" r="3" />
    </svg>
  )
}

type Props = {
  companyName: string
  text: string
  onChangeText: (value: string) => void
  ratio: string
  onChangeRatio: (value: string) => void
  modelCode: string
  modelLabel: string
  hasImageModels: boolean
  imageModelsNote?: string
  busy: boolean
  error?: string
  onPickModel: () => void
  onDirectSubmit: () => void | Promise<unknown>
  onReset: () => void
  onAskAi?: (prompt: string) => void | Promise<unknown>
}

export function DigitalHumanImageStudio({
  companyName,
  text,
  onChangeText,
  ratio,
  onChangeRatio,
  modelCode,
  modelLabel,
  hasImageModels,
  imageModelsNote,
  busy,
  error,
  onPickModel,
  onDirectSubmit,
  onReset,
  onAskAi,
}: Props) {
  const [sceneId, setSceneId] = useState<string>(IMAGE_SCENES[0].id)
  const [batchCount, setBatchCount] = useState<1 | 3>(1)
  const [aiBusy, setAiBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [notice, setNotice] = useState('')
  const [localError, setLocalError] = useState('')

  const activeScene = useMemo(
    () => IMAGE_SCENES.find((s) => s.id === sceneId) || IMAGE_SCENES[0],
    [sceneId],
  )

  const compiledSkillPrompt = useMemo(() => {
    const idea = text.trim() || activeScene.example
    const lines = [
      `请使用 commercial-image-studio 技能，结合「${companyName || '当前公司'}」的公司档案，帮我完成商业出图：`,
      '',
      `- 出图场景：${activeScene.label}`,
      `- 画面比例：${ratio}`,
      `- 出图数量：${batchCount === 3 ? '3 张成套组图（分别规划封面主图、细节卖点图、结果/转化图，保持统一色温与风格）' : '1 张精出主图'}`,
      hasImageModels && modelCode ? `- 指定图片模型：${modelCode}（${modelLabel}）` : '',
      `- 画面构图要求：${activeScene.directive}`,
      `- 我的画面想法：${idea}`,
      '',
      '请先读取公司档案（主营卖点、品牌调性与禁忌元素），把想法扩写成高质量商业视觉提示词，再直接调用 dh_avatar_create_image 生成成图并交付。',
    ].filter(Boolean)
    return lines.join('\n')
  }, [text, activeScene, companyName, ratio, batchCount, hasImageModels, modelCode, modelLabel])

  const handleSelectScene = (scene: ImageScene) => {
    setSceneId(scene.id)
    onChangeRatio(scene.ratio)
    setNotice('')
    setLocalError('')
  }

  const handleAskAiGenerate = async () => {
    if (!onAskAi || aiBusy) return
    setAiBusy(true)
    setNotice('')
    setLocalError('')
    try {
      await onAskAi(compiledSkillPrompt)
      setNotice('已携带场景与公司档案发往对话，AI 正在润色提示词并调用生图。')
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : '发送到 AI 对话失败')
    } finally {
      setAiBusy(false)
    }
  }

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(compiledSkillPrompt)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch { /* ignore */ }
  }

  return (
    <div className={css.root}>
      {/* 6 个高频商业出图场景卡 */}
      <div className={css.sceneSection}>
        <div className={css.sceneHead}>
          <strong>1. 选商业出图场景（自动匹配构图、留白与画幅）</strong>
          <span>已接入内置出图技能 commercial-image-studio</span>
        </div>
        <div className={css.sceneGrid}>
          {IMAGE_SCENES.map((scene) => {
            const on = scene.id === activeScene.id
            return (
              <button
                key={scene.id}
                type="button"
                className={on ? `${css.sceneCard} ${css.sceneCardOn}` : css.sceneCard}
                onClick={() => handleSelectScene(scene)}
              >
                <span className={css.sceneThumb} aria-hidden="true">
                  <SceneGlyph id={scene.id} />
                </span>
                <span className={css.sceneBody}>
                  <span className={css.sceneTitleRow}>
                    <b>{scene.label}</b>
                    <span className={css.sceneRatio}>{scene.ratio}</span>
                  </span>
                  <small>{scene.desc}</small>
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 主创作卡：大白话描述 + 参数 + 双轨按钮 */}
      <section className={css.composerCard} aria-label="商业图片生成">
        <div className={css.composerTop}>
          <div className={css.composerTopLeft}>
            <span className={css.sceneBadge}>{activeScene.label}</span>
            <span className={css.skillPill}>AI 自动结合「{companyName || '当前公司'}」档案扩写</span>
          </div>
          <button
            type="button"
            className={css.modelBtn}
            onClick={onPickModel}
            disabled={!hasImageModels}
          >
            {hasImageModels ? `图片模型：${modelLabel}` : '暂无可用生图模型'}
          </button>
        </div>

        {!hasImageModels && imageModelsNote ? <p className={css.bannerErr}>{imageModelsNote}</p> : null}
        {error ? <p className={css.bannerErr}>{error}</p> : null}
        {localError ? <p className={css.bannerErr}>{localError}</p> : null}
        {notice ? <p className={css.bannerOk}>{notice}</p> : null}

        <div className={css.textareaWrap}>
          <textarea
            className={css.textarea}
            value={text}
            onChange={(e) => onChangeText(e.target.value)}
            placeholder={`用大白话说你想画什么（留空也可直接按示例出图），例如：${activeScene.example}`}
            aria-label="画面描述"
          />
          <div className={css.exampleRow}>
            <span>不需要背英文提示词，写清楚主体和用途，点下方「AI 润色并出图」即可。</span>
            <button
              type="button"
              className={css.exampleBtn}
              onClick={() => onChangeText(activeScene.example)}
            >
              填入该场景示例
            </button>
          </div>
        </div>

        <div className={css.controlsRow}>
          <div className={css.controlGroup}>
            <span>画幅比例</span>
            <div className={css.toolTabs} role="tablist" aria-label="画面比例">
              {RATIOS.map((r) => (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={ratio === r}
                  className={ratio === r ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
                  onClick={() => onChangeRatio(r)}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className={css.controlGroup}>
            <span>出图张数</span>
            <div className={css.toolTabs} role="tablist" aria-label="出图张数">
              <button
                type="button"
                role="tab"
                aria-selected={batchCount === 1}
                className={batchCount === 1 ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
                onClick={() => setBatchCount(1)}
              >
                单张精出
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={batchCount === 3}
                className={batchCount === 3 ? `${css.toolTab} ${css.toolTabOn}` : css.toolTab}
                onClick={() => setBatchCount(3)}
              >
                3 张成套（AI 规划）
              </button>
            </div>
          </div>
        </div>

        <details className={css.previewDetails}>
          <summary>
            <span>查看将发给 AI 的完整 Skill 指令</span>
            <span>展开预览</span>
          </summary>
          <pre className={css.previewPre}>{compiledSkillPrompt}</pre>
        </details>

        <div className={css.bottomBar}>
          <div className={css.bottomLeft}>
            <button type="button" className={css.ghostBtn} onClick={() => void handleCopyPrompt()}>
              {copied ? '已复制完整提示词' : '复制提示词'}
            </button>
            <button type="button" className={css.ghostBtn} onClick={onReset}>
              清空
            </button>
          </div>

          <div className={css.bottomRight}>
            <button
              type="button"
              className={css.secondaryBtn}
              disabled={busy || !hasImageModels || !text.trim()}
              title={!text.trim() ? '直接生图请先输入画面描述' : '不经过 AI 润色，直接用当前文字调用生图模型'}
              onClick={() => void onDirectSubmit()}
            >
              <span className={css.btnText}>
                <span>{busy ? '生图中…' : '直接生图'}</span>
                <small>{hasImageModels ? modelLabel : '未配置模型'}</small>
              </span>
            </button>

            <button
              type="button"
              className={css.primaryBtn}
              disabled={aiBusy || !onAskAi}
              onClick={() => void handleAskAiGenerate()}
            >
              <span className={css.btnText}>
                <span>{aiBusy ? '正在发往对话…' : 'AI 润色并出图'}</span>
                <small>结合公司档案 · {batchCount === 3 ? '成套 3 张' : '单张精出'}</small>
              </span>
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}
