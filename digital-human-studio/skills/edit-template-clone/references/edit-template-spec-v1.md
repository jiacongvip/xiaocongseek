# EditTemplateSpec 协议参考手册（schemaVersion: `1.0.0` / 引擎能力 v1.1）

本手册供 `edit-template-clone` 技能在组装声明式剪辑模板 JSON 时按需查阅。核心渲染字段已与引擎（`xcy_trendy.py` / `xcy_style.py` / `xcy_audiofx.py` / `xcy_render.py` / `ai-director-plugin.ts`）对齐；文末特别标明了当前仅作元信息/预留的装饰字段。

## 1. 五套渲染引擎（`render.engineTheme`）
| engineTheme | 定位 | needsMatte | 多镜原语 | 说明 |
| :--- | :--- | :---: | :---: | :--- |
| `collage_vlog` | 裂纸拼贴多镜引擎（11 种镜头原语，全套 AI 剪辑插件） | `true` | 支持 | 适合大V混剪、多镜切换、数据大字、章节卡 |
| `serif_behind` | 思源宋 · 人后大字口播引擎 | `true` | 单镜 `studio_clean` | 招牌竖屏人像抠像压字 + 超大思源粗宋背景大字 + 烫金渐变字幕 |
| `trendy_red` | 网感高对比红黑引擎（双行反色大字 + 错落分层高亮字幕） | `false` | 单镜 `studio_clean` | 设为 `overrideTheme: true` 时按 `typography` / `palette` 覆盖 |
| `trendy_gold` | 黑金杂志权威引擎（暖白香槟金排版，适合商业数据/访谈） | `false` | 单镜 `studio_clean` | 设为 `overrideTheme: true` 时按 `typography` / `palette` 覆盖 |
| `trendy_cyan` | 极简白青/电影冷调引擎（清爽知识科普、效率工具、温暖叙事） | `false` | 单镜 `studio_clean` | 设为 `overrideTheme: true` 时按 `typography` / `palette` 覆盖 |

> 提示：普通口播引擎（`trendy_*`）若将 `typography.titleStyle.layer` 设为 `"behind_person"`（同时 `director.needsMatte: true`），也会自动开启人像抠像压字效果。

## 2. 11 种镜头原语（`director.supportedLayouts`，仅 `collage_vlog` 支持）
- `hook_sticker`：开场 0~4 秒钩子（虚化背景 + 描边贴纸人像 + 顶部标题胶囊，仅第 1 镜）
- `studio_clean`：干净口播呼吸镜（高清原景缓慢推拉，无多余贴纸，权重须 `>= 0.35`，建议 35%~45%）
- `chapter_card`：杂志风章节分点卡（暖白纸底 + 超大序号水印 + 精致白卡 + 右下角贴纸人像）
- `data_metric`：无边框悬浮杂志大字冲击（仅用于真实金额/折扣/比例数据）
- `broll_ambient`：动态流光/氛围空镜底 + 描边贴纸人像（金句/情绪升华）
- `hollow_behind`：暗调背景 + 人物背后超大镂空描边大字（2~4 字强冲击词）
- `paper_vertical`：揉皱纸张 + 竖排浅灰大字 + 荧光条胶囊 + 右上角圆形人像画中画
- `warning_split`：半调撕纸 + 黑白重影 + 避坑警示（反面案例/避坑）
- `beige_cards`：暖米白底 + 精炼卡片 + 右下角贴纸人像（轻度要点总结）
- `material_showcase`：公司素材库真实产品/门店拍立得展示卡（仅当有匹配公司素材时选用）
- `outro_brand`：结尾收口行动引导胶囊 + 点赞/关注贴纸或品牌 Logo（仅最后 1 镜）

## 3. 枚举白名单、生效开关与预留字段
- **分类 `category`**：`vlog_collage` | `mouth_broadcast` | `data_authority` | `hot_comment` | `list_dry_goods` | `narrative_film` | `minimal_clean` | `custom`
- **来源 `source`**：`builtin` | `custom` | `ai_cloned` | `cloud` | `imported`
- **可见性 `visibility`**：`public` | `space` | `private`
- **渲染预设 `render.preset`**：`draft` | `final`
- **素材槽位 `assets.slots[].kind`**：`sticker` | `broll` | `sfx` | `font` | `bgm` | `lut` | `overlay` | `company_image`
- **人声效果 `audio.voiceFx`**：`off` | `clean` | `strong` | `broadcast` | `warm`（引擎全部原生支持）
- **标题位置 `typography.titleStyle.position`**：`top_right`（简模板默认右上角）| `top_capsule`（拼贴顶部胶囊）| `top_center` | `center_overlay`（人后大字默认居中）
- **标题图层 `typography.titleStyle.layer`**：`front`（默认前景）| `behind_person`（人像抠像压字，字在人后）
- **样式覆写开关 `overrideTheme`**：`titleStyle.overrideTheme` 与 `subtitleStyle.overrideTheme` 默认 `false`（保留引擎内置主题样式，`serif_behind` 默认 `true`）；仅当自定义模板要接管字体/字号/颜色/烫金渐变时显式设为 `true`。
- **内置字体白名单（`fontFamily`，确保 libass 与渲染引擎 100% 命中）**：
  - `Source Han Serif SC Bold`（思源粗宋，标题与正文均推荐）
  - `Lantinghei SC Demibold`（兰亭黑，网感标题/现代口播推荐）
  - `Noto Sans SC`（思源黑体重字重，强冲击标题推荐）
  - `Songti SC Bold`（宋体粗体，人文/复古口播）
  - `Helvetica Neue Light`（英文字幕）
- **帧率与分辨率**：引擎默认**继承底片源帧率**（数字人底片通常为 `25fps`），模板 `visual.resolution` 缺省填 `{"width": 1080, "height": 1920, "fps": 25}`，避免 25fps 底片硬拉 30fps 产生抖动。
- **权重校验**：非 `collage_vlog` 引擎自动收敛为单镜 `studio_clean`；多镜 `collage_vlog` 中 `studio_clean` 强制 `>= 0.35` 且总权重自动归一化为 `1.0`。
- **渐变高亮**：若需烫金等渐变高亮，在 `subtitleStyle.overrideTheme: true` 下配置 `subtitleStyle.highlightGradient: {"colors": ["#FFF4D4", "#FCE8B4", "#E2B45C", "#B97C24", "#9C6420"], "angle": 90}`，渲染引擎会用 PIL 多色标渐变通道精准绘制关键词。
- **当前预留/装饰字段（入库校验与展示用，暂不进入 FFmpeg 渲染管线）**：`visual.paperTexture`、`visual.vignette`、`visual.grainOpacity`、`typography.titleStyle.weight`、`typography.subtitleStyle.animation`、`audio.bgmTags`、`audio.sfxDensity`、`assets.slots`。
- **内置模板 ID 避让清单（新模板 `id` 严禁与以下 13 个内置 ID 撞车）**：
  `collage_vlog`、`chijin_red`、`jiaopian_cyan`、`liezhi_red`、`mojin_gold`、`shishi_red`、`xinghuan_cyan`、`shanhe_gold`、`juhao_red`、`wucheng_cyan`、`liubai_gold`、`jiujian_cyan`、`koubo_serif_behind`

## 4. 完整 JSON 范例（参考视频复刻 · 多镜商业拆解）
```json
{
  "schemaVersion": "1.0.0",
  "id": "boss_logic_blue_pro",
  "displayNo": "AI",
  "name": "深蓝商业逻辑拆解",
  "subtitle": "参考视频复刻 · 强数据 + 章节卡",
  "description": "由参考视频拆解并融合品牌深蓝要求：节奏利落去气口，突出数据大字与分点章节卡，中段保留 40% 呼吸口播镜。",
  "tier": "精致",
  "category": "data_authority",
  "tags": ["参考复刻", "商业拆解", "品牌蓝", "数据大字", "去气口"],
  "industries": ["企业服务", "商业财经"],
  "source": "ai_cloned",
  "visibility": "public",
  "preview": {
    "posterBig": "商业拆解",
    "posterSub": "品牌蓝 · 数据大字 + 章节卡",
    "bgGradient": "linear-gradient(155deg, #0b192c 0%, #1e3a5f 48%, #090d16 100%)",
    "accentColor": "#38bdf8",
    "badge": "AI 拆解"
  },
  "visual": {
    "aspectRatio": "9:16",
    "resolution": { "width": 1080, "height": 1920, "fps": 25 },
    "palette": {
      "primary": "#38bdf8",
      "secondary": "#1e3a5f",
      "accent": "#38bdf8",
      "background": "#0b192c",
      "surface": "#132238",
      "textPrimary": "#ffffff",
      "textSecondary": "#cbd5e1",
      "highlight": "#38bdf8"
    },
    "paperTexture": "crumpled_light",
    "grainOpacity": 0.08,
    "vignette": 0.16,
    "safeArea": { "topRatio": 0.12, "bottomRatio": 0.22, "leftRatio": 0.06, "rightRatio": 0.14 }
  },
  "typography": {
    "titleStyle": {
      "mode": "single_top",
      "topMaxChars": 16,
      "bottomMaxChars": 0,
      "durationSec": 4.5,
      "fontFamily": "Lantinghei SC Demibold",
      "weight": "heavy",
      "position": "top_capsule",
      "layer": "front"
    },
    "subtitleStyle": {
      "enabled": true,
      "fontFamily": "Source Han Serif SC Bold",
      "fontSize": 54,
      "color": "#ffffff",
      "strokeColor": "#0b192c",
      "strokeWidth": 4,
      "highlightColor": "#38bdf8",
      "maxCharsPerLine": 13,
      "positionYRatio": 0.76,
      "animation": "pop",
      "layeredKeywords": true
    }
  },
  "director": {
    "needsAsr": true,
    "needsMatte": true,
    "supportedLayouts": [
      "hook_sticker",
      "studio_clean",
      "chapter_card",
      "data_metric",
      "broll_ambient",
      "warning_split",
      "outro_brand"
    ],
    "layoutWeights": {
      "hook_sticker": 0.1,
      "studio_clean": 0.4,
      "chapter_card": 0.16,
      "data_metric": 0.14,
      "broll_ambient": 0.08,
      "warning_split": 0.06,
      "outro_brand": 0.06
    },
    "pacing": {
      "minShotSec": 4.2,
      "maxShotSec": 7.8,
      "targetShotSec": 5.8,
      "breathingRatio": 0.4,
      "hookDurationSec": 3.5
    },
    "styleHint": "深蓝商业逻辑风：遇到真实数字优先触发 data_metric，分点论据走 chapter_card，避坑反例走 warning_split，其余保持干净口播呼吸感。",
    "rules": [
      "每条 headline 严格 4~10 字且语义完整",
      "不连续两镜使用同一种特效布局"
    ]
  },
  "audio": {
    "bgmDefault": true,
    "bgmMode": "auto",
    "bgmVolume": 0.12,
    "bgmTags": ["商业", "轻科技", "节奏感"],
    "removeSilenceDefault": true,
    "voiceFx": "broadcast",
    "duckingEnabled": true,
    "sfxDensity": "medium"
  },
  "assets": {
    "slots": [
      { "slotId": "hook_sticker", "role": "开场焦点贴纸", "kind": "sticker", "required": false, "tagQuery": ["商业", "增长"], "fallbackBehavior": "skip" },
      { "slotId": "ambient_broll", "role": "金句氛围空镜", "kind": "broll", "required": false, "tagQuery": ["城市", "科技", "深蓝"], "fallbackBehavior": "online_stock" }
    ],
    "allowCompanyAssets": true,
    "allowOnlineStock": true,
    "allowAiImageFallback": false
  },
  "render": {
    "engineTheme": "collage_vlog",
    "preset": "final",
    "exportJianyingDraftDefault": true
  }
}
```
