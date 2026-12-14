---
name: edit-template-clone
description: 参考视频 + 提示词一键创建声明式剪辑模板（EditTemplateSpec v1.0.0）。当用户发来参考视频（本地文件或抖音/小红书/快手/B站链接）并附带风格要求，或直接用提示词描述想要的剪辑风格，要求「复刻这个视频做模板」「按参考视频建一个我的剪辑模板」「把这条爆款拆成模板」「帮我新建/微调一个剪辑模板」时触发。自动拆解视频节奏、配色、花字、字幕与镜头语言，生成标准 JSON 协议并直接入库到「模板 → 剪辑模板」与「快速构建第 7 步」。
---

# 参考视频 + 提示词 → 声明式剪辑模板（Xiaocongseek）

## 适用场景
- **参考视频复刻建模板**：客户上传/拖入本地视频（`.mp4` / `.mov`）或粘贴抖音/小红书/B站视频链接，外加一句定制要求（例如「复刻这个大V的节奏，但主色换成我们品牌深蓝，不要太花哨」）。
- **纯提示词新建模板**：客户不发视频，直接用自然语言描述目标风格（例如「帮我建一个适合财税老板的干货清单模板，黑金配色、节奏稳一点、默认去气口」）。
- **基于已有模板微调派生**：客户指定某套已有模板（如 `collage_vlog` 或 `chijin_red`），要求在其基础上调整镜头配比、字幕颜色、BGM 音量或节奏，存为新模板。

## 5 步标准执行流

### 第 1 步：拿到参考视频（无参考视频则跳过到第 3 步）
- **本地视频路径**：直接使用。
- **平台链接（抖音 / 小红书 / 快手 / B站等）**：先调 `dh_materials(action="ingest_link", url=链接)` 下载到本地，拿到本地文件路径后再进入第 2 步。
- 若用户已在具体公司空间下，可顺手调一次 `dh_brief(action="get")` 了解公司行业、品牌色、目标客群和禁忌，方便把行业标签与配色对齐公司调性。

### 第 2 步：多维拆解参考视频（视觉 + 节奏 + 音频）
按顺序调用统一工具箱提取客观特征（不要凭空猜测）：
1. **基础参数**：`dh_toolbox(action="invoke", toolId="video.probe", input={ filePath })`
   - 提取画幅比例（`9:16` / `16:9` / `3:4` / `1:1`）、分辨率、帧率、总时长。
2. **视觉与镜头语言拆解**：`dh_toolbox(action="invoke", toolId="video.analyze", input={ filePath, includeTranscript: true })`
   - 从抽帧与转写结果中重点归纳 6 个维度：
     - **主色与氛围**：背景色调、主强调色（Hex）、是否有纸张/胶片颗粒/暗角质感；
     - **开场标题花字**：单行顶部胶囊（`single_top`）还是双行反色大字（`dual_split`）还是无标题（`none`），大致停留秒数；
     - **字幕排版**：字号体感、主色/描边色/关键词高亮色、是否有关键词放大弹动（`layeredKeywords`）；
     - **镜头原语与节奏**：是否有人像抠像贴纸、章节分点卡、数据大字冲击、空镜底图、避坑警示、产品展示卡；平均几秒切一次镜头；
     - **音频与去气口**：语速是否紧凑（是否去气口）、有无 BGM 及大致音量氛围（商业/轻快/温暖/科技/无 BGM）、音效密度（`none / low / medium / high`）；
     - **素材槽位**：是否强依赖贴纸、空镜 B-Roll 或公司实拍图。
3. 如 `video.analyze` 未返回完整转写且需要判断停顿/去气口密度，可补调 `dh_toolbox(action="invoke", toolId="video.transcribe", input={ filePath })`。

### 第 3 步：读取协议约束 & 融合客户提示词
1. 调用 `dh_template(action="edit_schema")` 获取当前支持的 **5 套渲染引擎** 与 **11 种镜头原语**（详细字段定义见本技能同目录 `references/edit-template-spec-v1.md`）。
2. 若用户要求「在某套现有模板上改」，先调 `dh_template(action="edit_list", payload={ q: 关键词 })` 找到源模板 ID，再调 `dh_template(action="edit_get", payload={ id })` 读取完整协议作为底稿，并把新模板的 `parentId` 设为源模板 ID。
3. **渲染引擎选择决策**（决定 `render.engineTheme` 与 `director.needsMatte`）：
   - **多镜头混剪 / 有抠像贴纸 / 有章节卡 / 有数据大字 / 有纸张拼贴 / 有产品拍立得展示** → 选 `collage_vlog`（`tier: "精致"`，`director.needsMatte: true`），从 11 种镜头原语里挑选 5–9 种并分配权重；
   - **招牌竖屏口播「字在人后」/ 思源宋超大背景大字 + 人像抠像压字 + 烫金渐变字幕** → 选 `serif_behind`（`tier: "精致"`，`director.needsMatte: true`，`titleStyle.layer: "behind_person"`，`overrideTheme: true`）；
   - **高对比网感口播 / 强观点 / 热点速评 / 干货清单（无需抠像）** → 选 `trendy_red`；
   - **黑金商业杂志 / 老板访谈 / 数据权威（无需抠像）** → 选 `trendy_gold`；
   - **极简清爽 / 电影冷调 / 知识科普 / 温暖叙事（无需抠像）** → 选 `trendy_cyan`。
   - 若自定义模板希望覆盖内置主题的默认标题/字幕字体、字号与颜色，请显式设置 `typography.titleStyle.overrideTheme: true` 和 `typography.subtitleStyle.overrideTheme: true`。
4. **镜头配比硬约束**（选用 `collage_vlog` 时必须遵守；非 `collage_vlog` 引擎固定单镜 `studio_clean`）：
   - `studio_clean`（干净呼吸口播镜）权重必须保持在 **0.35–0.48**（校验器强制下限 `0.35`），避免满屏特效造成观众视觉疲劳；
   - `hook_sticker` 仅用于开场第 1 镜（权重约 `0.08–0.12`）；
   - `outro_brand` 仅用于结尾最后 1 镜（权重约 `0.05–0.08`）；
   - 只有当参考视频或客户明确提到「展示产品/门店实拍」时才把 `material_showcase` 加入 `supportedLayouts`。
5. **融合客户提示词（优先级：客户明确要求 > 参考视频拆解 > 默认值）**：

| 客户常见提示词表达 | 对应 `EditTemplateSpec` 字段映射 |
| :--- | :--- |
| 「节奏快一点 / 紧凑 / 爽感」 | `audio.removeSilenceDefault: true`，`director.pacing.targetShotSec: 4.5~5.5`，`audio.sfxDensity: "high"` |
| 「节奏慢一点 / 高级克制 / 呼吸感」 | `director.pacing.targetShotSec: 7.0~8.5`，`breathingRatio: 0.45~0.55`，`audio.sfxDensity: "low"` |
| 「不要太花哨 / 极简 / 干净」 | 引擎选 `trendy_cyan` 或 `trendy_gold`，或 `collage_vlog` 仅保留 4–5 个克制原语且提高 `studio_clean` 到 `0.50` |
| 「重点突出价格 / 数据 / 转化」 | `supportedLayouts` 加入 `data_metric`（权重 `0.15~0.20`）和 `chapter_card` |
| 「避坑 / 揭秘 / 反转风格」 | `supportedLayouts` 加入 `warning_split` 和 `hollow_behind`，配色偏暗红/高对比 |
| 「换成我们品牌色 #XXXXXX」 | 同步更新 `preview.accentColor`、`preview.bgGradient`、`visual.palette.primary/accent/highlight`、`typography.subtitleStyle.highlightColor` |
| 「不要 BGM / 原声直出」 | `audio.bgmDefault: false`，`audio.bgmMode: "off"`，`audio.bgmVolume: 0` |
| 「保留自然气口 / 别剪太碎」 | `audio.removeSilenceDefault: false` |
| 「只给当前公司用」 | `visibility: "space"`（会自动绑定当前 `spaceId`）；否则默认 `visibility: "public"` |

### 第 4 步：校验并写入剪辑模板协议库
1. 为新模板生成语义化英文 `id`（小写字母+数字+下划线，如 `boss_tax_split_pro`，**不要覆盖 13 个内置种子 ID**，完整避让清单见 `references/edit-template-spec-v1.md`）。
2. 标注准确来源：
   - 由参考视频拆解生成：`source: "ai_cloned"`；
   - 由纯提示词/人工定制生成：`source: "custom"`。
3. 调用 `dh_template(action="edit_save", payload={ spec: { ... } })` 入库。工具会自动做协议标准化、计算 `contentHash`、原子写入 `specs/<id>.json` 并更新轻量索引 `index.json`。

### 第 5 步：简洁交付与引导验证
入库成功后，用清晰简洁的中文向用户汇报：
- **新模板信息**：名称、ID、档位、渲染引擎与来源标记；
- **核心风格摘要**：配色主色、节奏（平均单镜时长 + 是否去气口）、选用的核心镜头原语、字幕与 BGM 设定；
- **使用入口**：告知已自动同步到左侧 **「模板 → 剪辑模板」**（可随时点开查看/微调 JSON 协议或复制派生）以及 **「快速构建第 7 步」**；
- 顺手问一句：是否现在直接拿一条口播视频套用这个新模板试剪看效果，或继续微调其中某项参数。
