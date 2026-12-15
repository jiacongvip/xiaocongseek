// @ts-nocheck
// 小葱设置与环境面板（从旧版剪辑台抽离保留：模型与素材路由、本地引擎控制、12项环境巡检、基础设置与能力清单）
import React from 'react'

const { useState, useEffect, useCallback, useRef } = React
const h = React.createElement

    // 能力清单离线快照：由 scripts/list-capabilities.mjs 生成填入。
    // 作用只有一个 —— 后端还没重启（/capabilities 404）时，主页也有东西可看。
    // Xiaocongcut 引擎自己的接口：抄自 ~/XiaocongcutAPI/capcut_server.py 的实际 @app.route，
    // 不是插件包装出来的东西。分组只影响展示。
    const VECTCUT_API = [
      // ── 本次新增（xcy_ext.py 旁挂扩展，官方代码未改）──
      ['本项目新增', '/xcy/add_styled_text', '参数化花字：一句文字 + 样式名 → 画图并写进草稿，可带入场动画', true],
      ['本项目新增', '/xcy/add_local_audio', '本地音效直加：自动转 mp3、可淡入淡出 → 写进音频轨', true],
      ['本项目新增', '/xcy/build', '模板出片：选模板，按模板字幕/大字规则直接出片', true],
      ['本项目新增', '/xcy/build_file', '按配方文件路径出片，支持 videos 批量', true],
      ['本项目新增', '/xcy/person_alpha', '抠出人像，输出带透明通道的 mov', true],
      ['本项目新增', '/xcy/render', '配方直接渲染成 mp4（异步，返回 task_id）', true],
      ['本项目新增', '/xcy/render/<task_id>', '查渲染进度与结果', true],
      ['本项目新增', '/xcy/render/<task_id>/cancel', '取消渲染', true],
      ['本项目新增', '/xcy/renders', '最近 30 个渲染任务', true],
      ['本项目新增', '/xcy/render_batch', '批量渲染：多条配方并发出片', true],
      ['本项目新增', '/xcy/render_batch/<batch_id>', '查批量进度与每条结果', true],
      ['本项目新增', '/xcy/qc', '成片质检：黑帧/静音/响度/时长', true],
      ['本项目新增', '/xcy/transcribe', '本地转写口播 → 带时间的字幕句', true],
      ['本项目新增', '/xcy/styles', '查花字预设、位置、当前字体', true],
      ['本项目新增', '/xcy', '能力索引：列出所有扩展接口', true],
      // ── 以下是 Xiaocongcut 官方自带的 31 个接口 ──
      ['草稿', '/list_projects', '列出剪映草稿工程'],
      ['草稿', '/read_project', '读一个草稿的完整内容'],
      ['草稿', '/create_draft', '新建草稿'],
      ['草稿', '/save_draft', '把内容写回草稿目录'],
      ['草稿', '/generate_draft_url', '生成草稿预览地址'],
      ['草稿', '/query_draft_status', '查草稿状态'],
      ['草稿', '/get_duration', '算时长'],
      ['草稿', '/reload_desktop', '通知剪映重新加载'],
      ['时间线', '/add_video', '加视频轨'],
      ['时间线', '/add_video_keyframe', '视频关键帧'],
      ['时间线', '/add_audio', '加音频轨'],
      ['时间线', '/add_image', '加图片'],
      ['时间线', '/add_sticker', '加贴纸（花字图也走这里）'],
      ['时间线', '/add_text', '加文字'],
      ['时间线', '/add_subtitle', '加字幕'],
      ['时间线', '/add_effect', '加特效'],
      ['字典', '/get_font_types', '字体列表'],
      ['字典', '/get_transition_types', '转场列表'],
      ['字典', '/get_mask_types', '蒙版列表'],
      ['字典', '/get_intro_animation_types', '入场动画'],
      ['字典', '/get_outro_animation_types', '出场动画'],
      ['字典', '/get_combo_animation_types', '组合动画'],
      ['字典', '/get_text_intro_types', '文字入场'],
      ['字典', '/get_text_outro_types', '文字出场'],
      ['字典', '/get_text_loop_anim_types', '文字循环动画'],
      ['字典', '/get_video_scene_effect_types', '画面特效'],
      ['字典', '/get_video_character_effect_types', '人物特效'],
      ['字典', '/get_audio_effect_types', '音频特效'],
      ['其他', '/query_script', '查脚本'],
      ['其他', '/stream', '流式返回'],
      ['其他', '/uploads/<path>', '取已上传文件'],
    ]

    /* @capabilities:begin */
    const CAPABILITY_SNAPSHOT = {"generatedAt":"2026-11-16T16:10:20.098Z","stats":{"skills":9,"tools":55,"styles":23,"sfx":33},"skills":[{"title":"digital-human-video","brief":"数字人口播视频","origin":"插件包","rules":0,"internal":false,"synced":true},{"title":"jiancai-viral","brief":"建材家装（瓷砖/装修/门窗/卫浴门店）短视频爆款","origin":"插件包","rules":6,"internal":true,"synced":true},{"title":"xiaocongcut-local","brief":"本机混剪工作台（Digital Human Studio + 本地 Xiaocongcut 9001）","origin":"插件包","rules":3,"internal":false,"synced":true},{"title":"xie-shi-packaging","brief":"写实包装口播（v4 风格）","origin":"插件包","rules":5,"internal":true,"synced":true},{"title":"auto-cut","brief":"用 Concat MCP 把口播/素材自动剪成可导出成片（导入→处理→导出）","origin":"桌面已装","rules":0,"internal":false,"synced":null},{"title":"copywriter","brief":"营销文案大师","origin":"桌面已装","rules":0,"internal":false,"synced":null},{"title":"daihuo-fanpai","brief":"复刻/仿拍爆款带货短视频 —— 反推目标视频分镜,用即梦(Seedance)重新生成镜头,配音拼接成片","origin":"桌面已装","rules":0,"internal":false,"synced":null},{"title":"lengyi-shotlist","brief":"设计电影级分镜视频提示词","origin":"桌面已装","rules":0,"internal":false,"synced":null},{"title":"video-style-analysis","brief":"完美复刻原视频的完整内容（画面+声音），通过智能体分析原视频的视觉风格和音频特征，生成风格提示词，使用TTS复刻配音，基于原画面重新生成相似视频并合成","origin":"桌面已装","rules":0,"internal":false,"synced":null}],"tools":[{"name":"dh_get_workspace","desc":"Digital Human Studio: return the current company space, Jianying folder, draft_id, the short client brief, and that company's mixcut materials (产品/门店/Logo) with local paths.","group":"引擎 / 草稿"},{"name":"dh_list_materials","desc":"列出当前公司素材目录卡（产品/门店/Logo）。混剪只读 ready 条目的 path、时长、useFor 和详细维度 environment/lighting/quality/speaker/speech，按这些挑素材，不要凭文件名猜内容。pending 只看 coverPath 封面，再 dh_label_materials 逐项详细标注。用户给了本地文件夹时必须先 dh_ingest_local_folder 入库，禁止直接去原目录读全部视频。","group":"素材入库"},{"name":"dh_ingest_local_folder","desc":"把用户指出的本地文件夹（视频/图片）拷进当前公司素材库。用户说「这个目录有几个视频，帮我混剪」时必须先调用本工具，禁止直接 dh_add_video 原路径。可按文件名猜产品/门店/Logo。入库后看 pending 封面，用 dh_label_materials 按环境/光线/画质/说话人/说话内容逐项详细标注，不要只写一句用途。","group":"素材入库"},{"name":"dh_label_materials","desc":"给素材写详细目录卡。视频必须逐项描述：环境（在哪拍、背景有什么）、光线（自然光/灯光、明暗、色温、是否逆光）、质量（清晰度、抖动、构图、能不能用）、说话人（谁出镜、穿着、是否露脸、人数）、说话内容（尽量逐字写清说了什么、语气、关键词；无对白写「无对白」，听不清写「听不清」）。只看 coverPath 封面/首帧和已知的字幕/转写，不要通读整段视频；不知道的维度写「未识别」，不要编造。已标注过的素材也可以重新调用补充维度，只传要补的字段即可，不会丢原内容。混剪之后只读这些卡片。","group":"素材入库"},{"name":"dh_mediacrawler_capability","desc":"Alias of dh_platform_media_capability: MediaCrawler documented-CLI adapter status (not a claim of live crawl).","group":"平台抓取 / 分析"},{"name":"dh_ingest_media_link","desc":"Local-only media ingest (fixture: or 127.0.0.1/localhost). NOT MediaCrawler and NOT platform download. For 小红书/抖音/快手/B站/微博 use dh_platform_media_download.","group":"素材入库"},{"name":"dh_media_ingest_status","desc":"List or get media-link ingest tasks for the current company space (independent of MediaCrawler).","group":"素材入库"},{"name":"dh_platform_media_capability","desc":"MediaCrawler documented-CLI adapter capability: which platforms support media download (xhs/dy/ks/bili/wb), CLI argv shape, isolation save_data_path, login gap (needs_login), runner=fake|live. Does not read cookies or run live by default.","group":"平台抓取 / 分析"},{"name":"dh_platform_media_download","desc":"Download platform media into company materials via MediaCrawler CLI (login window then HTTP, same as original MC). Chrome CDP page-media only if browserMode=cdp_existing. No cookie-file reads, no captcha/DRM bypass, no publish-session reuse.","group":"平台抓取 / 分析"},{"name":"dh_platform_media_status","desc":"List or get MediaCrawler-adapter download tasks for the current company space (fake or live).","group":"平台抓取 / 分析"},{"name":"dh_platform_keyword_search","desc":"Keyword search via MediaCrawler --type search (NOT a platform hot-board). Returns metadata hits with sourceKind=keyword_search, collectedAt, and sample like/comment counts when present. No media/comment download. Cap <=10. Does not read cookies or reuse publish sessions.","group":"平台抓取 / 分析"},{"name":"dh_comment_wordcloud","desc":"Import existing comments (UTF-8 txt/json/jsonl) and run MediaCrawler AsyncWordCloudGenerator locally. Reuses MC tools/words.py. Does NOT crawl new comments, NOT hot-board, NOT AI sentiment. Strips author/PII; output is word frequency + wordcloud PNG only.","group":"平台抓取 / 分析"},{"name":"dh_platform_media_cancel","desc":"Cancel a running MediaCrawler platform-media download task for the current company space.","group":"平台抓取 / 分析"},{"name":"dh_get_brief","desc":"Digital Human Studio: read the current company-space client brief (identity, offer, audience, tone, forbid, sample). Use this when writing 口播/文案 if the injected context is not enough.","group":"引擎 / 草稿"},{"name":"dh_update_brief","desc":"把当前公司的客户档案写进去或改一处。从对话里归纳对外身份、主营/卖点、对谁说、口吻、不要说、范例口播立刻存上。客户不专业：用人话问，不要让他们填工作台或说行话。目的可以用「想来店 / 想私信 / 想记住店」记进对谁说。只传有内容的字段，短句即可。","group":"引擎 / 草稿"},{"name":"dh_engine_status","desc":"Digital Human Studio: check whether local Xiaocongcut (default http://127.0.0.1:9001) is online, and whether this plugin manages its PID. If offline, returns a start_command / use dh_engine_start.","group":"引擎 / 草稿"},{"name":"dh_render_batch","desc":"Digital Human Studio: 批量渲染。传一份含 videos[] 的配方文件路径（或 recipes 数组），一次出多条 mp4，默认并发 2 且每条出完自动质检。返回 batch_id，用 dh_render_status 传 batch_id 也能查（同一接口）。","group":"其他"},{"name":"dh_qc_video","desc":"Digital Human Studio: 给成片做质检（黑帧 / 静音 / 响度 / 时长 / 分辨率），返回 pass / warn / fail 与逐项原因。","group":"其他"},{"name":"dh_render_status","desc":"Digital Human Studio: 查配方渲染进度。传 task_id；返回 status（queued/running/done/error）、progress、stage、out 路径。","group":"其他"},{"name":"dh_render_recipe","desc":"Digital Human Studio: 把配方直接渲染成 mp4（不经过剪映，也不写草稿）。传 recipe 对象或 path（~/XiaocongcutAPI/recipes 下的文件）。异步任务，返回 task_id；wait_sec 内会等到出片（默认 90 秒，长片建议传 0 只要 task_id 再用 dh_render_status 轮询）。","group":"其他"},{"name":"dh_engine_start","desc":"Digital Human Studio: start the local Xiaocongcut server (capcut_server.py) if it is down. No-op success when already online. Logs to /tmp/xiaocongcut.log and tracks PID in ~/.dsh/digital-human-studio.json.","group":"引擎 / 草稿"},{"name":"dh_engine_stop","desc":"Digital Human Studio: stop the Xiaocongcut process previously started by this plugin (tracked enginePid only). Refuses to kill unrelated processes.","group":"引擎 / 草稿"},{"name":"dh_list_drafts","desc":"Digital Human Studio: scan a local Jianying/Xiaocongcut project folder for drafts. Pass folder or omit to use the last selected folder. Remembers the folder for later chat/panel use.","group":"引擎 / 草稿"},{"name":"dh_load_draft","desc":"Digital Human Studio: load a draft by absolute path or by name inside the selected folder. Sets it as the active draft for subsequent add/save/export tools.","group":"引擎 / 草稿"},{"name":"dh_create_draft","desc":"Digital Human Studio: create a new Xiaocongcut draft (default 1080x1920). Returns draft_id used by later tools.","group":"引擎 / 草稿"},{"name":"dh_add_video","desc":"Digital Human Studio: add one local clip into the active draft. Mixcut must pass start/end in seconds (source in/out). Do not dump whole files with paths[] unless the user asked to concatenate full clips.","group":"时间线"},{"name":"dh_add_audio","desc":"把本地音频挂到当前草稿。混剪口播优先用 dh_add_narration（文案直接合成并上轨）。已有 wav/mp3 才用本工具。","group":"时间线"},{"name":"dh_list_voices","desc":"列出混剪配音选项：热心老板、避坑提醒、稳重师傅、带看效果，以及这家已经克隆的声音。做口播前先给客户选。","group":"配音"},{"name":"dh_set_voice","desc":"记下客户选的配音。voice 用热心老板 / 避坑提醒 / 稳重师傅 / 带看效果 / 用我的声音，或已克隆音色的 id。选「用我的声音」但还没克隆时，改走 dh_clone_voice。不要把中文名当 voice_id 去查公模，合成只走 dh_add_narration。","group":"时间线"},{"name":"dh_clone_voice","desc":"客户要自己的声音时：把对话里的本地录音上传并克隆成这家店的配音，之后 dh_add_narration 用这个声音。录音大约十到三十秒，安静、正常说话。","group":"配音"},{"name":"dh_add_narration","desc":"混剪口播：用客户已选的配音合成并挂到草稿。没选过会返回选项，先问客户。不要本机 say。垫的画面 volume 设 0。","group":"时间线"},{"name":"dh_list_music","desc":"列出混剪垫乐：热闹一点、稳一点、先不要。做视频时先问客户要不要垫音乐。","group":"时间线"},{"name":"dh_find_music","desc":"按气氛在内置垫乐、~/.dsh/music 曲库、当前公司素材柜的音频里自己找曲子。做视频时按这条片子的气氛传 query（热闹、稳、轻快、无歌词），用 recommended.path 调 dh_add_music。不要去网上搜歌或下载。没有合适的就用 recommended 为空时的内置热闹一点 / 稳一点。","group":"时间线"},{"name":"dh_set_music","desc":"记下客户选的垫乐。music 用热闹一点 / 稳一点 / 先不要。","group":"时间线"},{"name":"dh_add_music","desc":"把已选垫乐挂到草稿的 audio_bed。默认音量已经能听见、又在人声下面。不要测分贝，不要改音乐文件，不要自己重渲。没选过会先返回选项。客户丢了自己的曲子就传 path。","group":"时间线"},{"name":"dh_list_sfx","desc":"查可用的音效（本地合成，无版权）。返回 id / 时长 / 用途 / 默认音量。配音效前先查这张表，不要凭名字猜——同名不同用途的声音差很远。","group":"花字 / 包装"},{"name":"dh_add_sfx","desc":"把音效按时间点铺进草稿的音效轨（audio_sfx）。不改画面、不动原音轨、不动垫乐。at 是时间线秒数，对齐到动作落点；元素出现可提前 0.02~0.05s。一次可传多个点，按需挑重点，不要整片铺满。","group":"时间线"},{"name":"dh_list_local_text_styles","desc":"List local offline styled-text (花字-like) presets: gradient/emboss/multi-stroke/glow. These are self-rendered raster overlays, NOT Xiaocongcut cloud Effect IDs.","group":"花字 / 包装"},{"name":"dh_render_local_styled_text","desc":"Render Chinese text with a local style preset into the current company folder (transparent PNG + optional preview mp4). Does not call Xiaocongcut cloud.","group":"花字 / 包装"},{"name":"dh_add_local_styled_text","desc":"混剪花字：把一句短字画成花字或图形叠到草稿上，渲染器内置 23 种样式。设计款：基础描边 / 手写笔刷 / 斜体字幕 / 粗斜字幕 / 蓝白科技 / 暖金标题 / 红白标题 / 薄荷纸签 / 金色斜体字幕 / 渐变金 / 立体字 / 多重描边 / 霓虹字 / 渐变青。功能款：黄底大字 / 白字黑边 / 店招红金 / 橙色提醒。包装图形：印章 / 深色卡片 / 对勾 / 数字放大 / 银灰金属字。按场合挑，一条片子 2–3 种、3–5 个，不要全片只用一种黄底大字。字不超过 8 个。位置和时间有默认，不要手填编号。","group":"花字 / 包装"},{"name":"dh_own_text_add","desc":"【自有可编辑文字引擎】添加一层参数化文字（text/style/position/timing/entrance），持久化稳定 id+revision。可改字再渲。底层可栅格化导出，但不是剪映原生 text_effect，也不冒充剪映内可改字花字。","group":"时间线"},{"name":"dh_own_text_update","desc":"【自有可编辑文字】按 id + expected_revision 改文字/样式/位置/时序/动画。源参数持久化，改字后可再导出。revision 冲突会拒绝，不破坏旧产物。非剪映原生编辑。","group":"时间线"},{"name":"dh_own_text_list","desc":"查询本公司自有可编辑文字层（源参数 id/revision/text/style/位置/时序）。非剪映草稿文字列表。","group":"时间线"},{"name":"dh_own_text_export","desc":"【自有文字双路】同一源参数：local_mp4=自有栅格FFmpeg；jianying_native=Xiaocongcut /add_text 明文 materials.texts（非PNG、非原生花字特效包）。target=local_mp4|jianying_native|both。渐变/霓虹等原生侧仅为近似，需 accept_native_approx=true，否则 needs_confirmation，禁止静默降级。","group":"时间线"},{"name":"dh_list_native_text_effects","desc":"列出可供 AI 选用的【原生花字/气泡】公开数字ID与中文名（开源 demo/元数据核实）。给 dh_add_text 的 flower_style 用。不是 PNG 样式列表（PNG 见 dh_list_local_text_styles）。不下载资源；本机缓存/VIP 打开剪映前未知。","group":"花字 / 包装"},{"name":"dh_add_text","desc":"【原生可改字文字/花字】经本地9001 /add_text 写入 materials.texts（剪映可改字）。要用花字请传 flower_style（推荐「默认花字」或 dh_list_native_text_effects 里的中文名），也可传纯数字 effect_effect_id。效果资源可能需剪映联网下载；VIP/缓存未保证。绝不是 PNG：PNG 请用 dh_add_local_styled_text。","group":"时间线"},{"name":"dh_save_draft","desc":"Digital Human Studio: save the active Xiaocongcut draft into a local Jianying/CapCut draft folder (auto_deploy).","group":"引擎 / 草稿"},{"name":"dh_export_draft","desc":"【本地FFmpeg导出MP4】默认 engine=local_ffmpeg：解析已保存隔离草稿（draft_dir/lastDraftPath），渲染视频剪切/音轨/基础文字/透明PNG。本机Xiaocongcut无云导出端点。含原生text_effect等无法保真时预检 needs_confirmation，需 confirm_downgrade_unsupported=true（基础文字降级，不假装花字1:1）。非剪映会员导出、非云端Xiaocongcut。","group":"引擎 / 草稿"},{"name":"dh_export_status","desc":"Digital Human Studio: poll Xiaocongcut /export_status for an export task. Returns a clear error if the endpoint is missing.","group":"引擎 / 草稿"},{"name":"dh_avatar_create_video","desc":"Digital Human Studio: create a digital human talking video through XiaocongAPI (xdh-avatar-video). Pass the narration text; omitted avatar/voice ids use the workbench default.","group":"数字人"},{"name":"dh_avatar_create_audio","desc":"Digital Human Studio: synthesize speech through XiaocongAPI (xdh-audio). Pass the text and an optional voice selection.","group":"数字人"},{"name":"dh_avatar_create_image","desc":"Digital Human Studio: generate an image through XiaocongAPI POST /v1/images/generations. Pass the prompt and a XiaocongAPI image model id.","group":"数字人"},{"name":"dh_avatar_clone_avatar","desc":"Digital Human Studio: clone an avatar from a video or image sample through XiaocongAPI (xdh-avatar-clone).","group":"数字人"},{"name":"dh_avatar_clone_voice","desc":"Digital Human Studio: clone a voice from an audio sample through XiaocongAPI (xdh-voice-clone).","group":"数字人"},{"name":"dh_avatar_task","desc":"Digital Human Studio: read one XiaocongAPI digital human task by id. Returns status, progress, result URLs, and failure reason.","group":"数字人"}],"styles":[{"id":"basic_stroke","label":"基础描边","note":"白芯+单色描边；原生草稿可接近保真（solid+border）","calls":["基础描边"]},{"id":"cream_brush_title","label":"奶白毛笔标题","note":"开源毛笔字+近实心奶黄填充+细棕描边；对齐参考片标题，非剪映原生","calls":["手写笔刷","毛笔标题","奶白毛笔标题"]},{"id":"cream_italic_subtitle","label":"奶白斜体字幕","note":"黑体斜切+近实心奶黄+中等棕描边；对齐参考片底字幕","calls":["斜体字幕","奶白斜体字幕"]},{"id":"cream_pop_italic","label":"奶油粗斜短视频","note":"原创：亮奶油填充+粗斜切+足量棕描边，短视频字幕感","calls":["粗斜字幕","奶油粗斜"]},{"id":"tech_cyan_white","label":"清爽蓝白科技","note":"原创：白芯+青描边+淡青外发光，科技感","calls":["蓝白科技","科技蓝白"]},{"id":"warm_gold_solid","label":"暖金厚实标题","note":"原创：字框局部亮金填充+深棕厚描边，标题感（非灰黑填色）","calls":["暖金标题","暖金厚实"]},{"id":"energy_red_white","label":"红白活力标题","note":"原创：白芯+朱红描边，活力标题（非促销话术）","calls":["红白标题","活力标题"]},{"id":"mint_paper_tag","label":"薄荷纸签黑字","note":"原创：薄荷色纸签底+黑体字，标签感","calls":["薄荷纸签","薄荷标签"]},{"id":"gold_italic_subtitle","label":"金色斜体字幕(已修正为奶白斜体别名)","note":"历史名保留；实现已改为 cream_italic_subtitle，避免旧调用继续出灰黑填色","calls":["金色斜体字幕"]},{"id":"gradient_gold","label":"渐变金","note":"金色纵向渐变填充 + 深色描边","calls":["渐变金"]},{"id":"emboss_3d","label":"立体浮雕","note":"多层偏移阴影做出立体感","calls":["立体字","3D 立体字"]},{"id":"multi_stroke","label":"多层描边","note":"白芯 + 多层彩色描边","calls":["多重描边"]},{"id":"glow_neon","label":"霓虹发光","note":"外发光 + 亮色描边","calls":["霓虹字"]},{"id":"gradient_cyan","label":"渐变青","note":"青蓝渐变 + 描边","calls":["渐变青"]},{"id":"hook_yellow","label":"黄底大字","note":"黄底黑字，前三秒钩子。客户就说黄底大字。","calls":["黄底大字"]},{"id":"subtitle_white","label":"白字黑边","note":"白字粗黑边，贴在画面下方。客户就说白字黑边。","calls":["白字黑边"]},{"id":"shop_sign","label":"店招红金","note":"红字金边，适合店名。客户就说店招红金。","calls":["店招红金"]},{"id":"warn_orange","label":"橙色提醒","note":"橙字深边，适合提醒一句。客户就说橙色提醒。","calls":["橙色提醒"]},{"id":"stamp_seal","label":"印章","note":"红色双线印章框+字+轻微旋转，配 stamp 音效砸下。客户就说「盖个章」。","calls":["印章"]},{"id":"info_card","label":"深色卡片","note":"深色圆角卡+左侧黄条+白字，配 whoosh 滑入。讲解片的承载单元。","calls":["深色卡片"]},{"id":"check_mark","label":"对勾","note":"绿圆+白勾，纯图形（忽略传入文字），配 check 音效。","calls":["对勾"]},{"id":"big_number","label":"数字放大","note":"超大数字+极粗描边，配 count 音效滚动。只放数字或极短词。","calls":["数字放大"]},{"id":"sheen_text","label":"银灰金属字","note":"上亮下暗的银灰金属字，和白字有明显区分。配 sparkle 音效。注意：静态图做不出横扫光，别承诺。","calls":["银灰金属字","高光字"]}],"sfx":[{"id":"whoosh","use":"卡片滑入、版面整体切走","dur":0.42,"gain":0.28},{"id":"swoosh","use":"轻量滑动、标签掠过","dur":0.28,"gain":0.22},{"id":"suck","use":"吸进/收拢，元素被吸走","dur":0.5,"gain":0.26},{"id":"send","use":"信息发出、推送","dur":0.25,"gain":0.28},{"id":"hit","use":"重音落地，强调一句话","dur":0.7,"gain":0.32},{"id":"pop","use":"小元素弹出、数字跳动","dur":0.09,"gain":0.2},{"id":"blip","use":"轻提示、计数器变化","dur":0.05,"gain":0.16},{"id":"tick","use":"计时、进度推进","dur":0.006,"gain":0.14},{"id":"type","use":"打字、代码逐字出现","dur":0.02,"gain":0.18},{"id":"cut","use":"切断、切换镜头","dur":0.03,"gain":0.22},{"id":"click","use":"点击、选中","dur":0.015,"gain":0.18},{"id":"clap","use":"拍手、收尾强调","dur":0.12,"gain":0.3},{"id":"stamp","use":"印章砸下、结论定版","dur":0.35,"gain":0.34},{"id":"rip","use":"撕开、揭晓前后对比","dur":0.4,"gain":0.24},{"id":"ding","use":"正确答案、达成","dur":0.9,"gain":0.22},{"id":"sparkle","use":"闪光、亮点强调","dur":0.5,"gain":0.18},{"id":"error","use":"报错、否定、踩坑","dur":0.28,"gain":0.26},{"id":"glitch","use":"故障、数据异常","dur":0.2,"gain":0.22},{"id":"riser","use":"蓄势、进入高潮前 1 秒","dur":0.6,"gain":0.26},{"id":"rewind","use":"倒回、重来一次","dur":0.45,"gain":0.2},{"id":"door","use":"开门、进入场景","dur":0.5,"gain":0.24},{"id":"outro","use":"结尾收束，全片只用一次","dur":1.5,"gain":0.3},{"id":"n1","use":"正面提示，音阶第 1 级","dur":0.7,"gain":0.18},{"id":"n2","use":"正面提示，音阶第 2 级","dur":0.7,"gain":0.18},{"id":"n3","use":"正面提示，音阶第 3 级","dur":0.7,"gain":0.18},{"id":"n4","use":"正面提示，音阶第 4 级","dur":0.7,"gain":0.18},{"id":"n5","use":"正面提示，音阶第 5 级","dur":0.7,"gain":0.18},{"id":"count","use":"数字滚动上升，讲数据/统计","dur":0.55,"gain":0.22},{"id":"progress","use":"进度条走满、从 A 走到 B","dur":0.92,"gain":0.24},{"id":"check","use":"打勾、清单逐项完成","dur":0.32,"gain":0.2},{"id":"toggle","use":"开关切换、参数开关","dur":0.17,"gain":0.18},{"id":"pad_low","use":"低频垫音，讲解板满屏时压场（可循环）","dur":2,"gain":0.14},{"id":"loading","use":"等待提示（可循环）","dur":1.5,"gain":0.16}]}
    /* @capabilities:end */
    /* @capabilities:end */

    const NS = 'digital-human-studio'
    const PANEL_ID = 'digital-human-studio'

    const zh = {
      nav: '剪辑台',
      title: '剪辑台',
      subtitle: '模型分配 · 环境检测 · 本地引擎控制台',
      loading: '加载中…',
      error: '宿主未响应',
      online: '宿主已连接',
      offline: '宿主未响应',
      hint: '选择/填写项目文件夹 → 扫描草稿 → 点选加载；对话里可用 dh_list_drafts / dh_load_draft 等工具。引擎离线时点「启动引擎」，或按下方命令手动启动。',
      settingsHint: 'Xiaocongcut 服务地址；默认本机 9001。完整工作台请用侧栏「数字人生成」。',
      folder: '项目文件夹',
      folderPlaceholder: '/Users/…/Movies/JianyingPro/User Data/Projects/com.lveditor.draft',
      scan: '扫描草稿',
      drafts: '草稿列表',
      noDrafts: '未找到草稿（需含 draft_content / draft_info）',
      load: '加载',
      selected: '已选中',
      paths: '本地视频路径',
      pathsPlaceholder: '/Users/…/a.mp4\n/Users/…/b.mp4',
      create: '新建草稿',
      add: '添加片段',
      save: '保存草稿',
      export: '导出视频',
      exportStatus: '导出状态',
      draftId: '草稿 ID',
      draftPath: '草稿路径',
      draftUrl: '预览链接',
      lastMsg: '最近结果',
      summary: '摘要',
      xiaocongcut: 'Xiaocongcut',
      vcOnline: '在线',
      vcOffline: '离线',
      reachable: '可达',
      unreachable: '不可达',
      baseUrl: '服务地址',
      saveCfg: '保存地址',
      width: '宽',
      height: '高',
      busy: '处理中…',
      needDraft: '请先新建或加载草稿',
      needPaths: '请填写至少一个视频路径',
      needFolder: '请填写项目文件夹路径',
      openUrl: '打开预览',
      none: '—',
      videos: '视频',
      audios: '音频',
      texts: '文字',
      tracks: '轨道',
      duration: '时长',
      startHint: '启动命令',
      copyStart: '复制启动命令',
      startEngine: '启动引擎',
      installEngine: '一键安装引擎',
      installing: '正在安装剪辑引擎，可能要几分钟，别关窗口…',
      installDone: '引擎装好了',
      installStarted: '引擎已启动',
      installFail: '安装没成功',
      installHint: '这台机器还没装剪辑引擎。点下面按钮，自动下载并装好，装完直接能剪。',
      settings: '设置',
      tabHome: '主页',
      tabDrafts: '剪映草稿',
      capSkills: '技能',
      capToolbox: '原子工具箱',
      capTools: '兼容旧工具',
      capEngine: '引擎（Xiaocongcut）',
      capAvatar: '数字人',
      capStyles: '花字',
      capSfx: '音效',
      capSearch: '搜名字 / 说明…',
      capEmpty: '没有匹配的条目',
      capFail: '读不到能力清单。插件服务可能还是旧版本，重启软件；还不行告诉我。',
      retry: '重试',
      capOffline: '离线快照；重启软件后转为实时数据',
      capGenerated: '清单生成于',
      capStale: '旧数据，改了插件记得重新生成',
      capUnsynced: '未同步到桌面',
      tabClips: '加片段',
      tabExport: '导出',
      tabSettings: '设置与环境',
      tabRender: '模板出片',
      renderTitle: '选模板做视频',
      renderHint: '选一份剪辑配方直接渲染成 mp4，无需打开剪映；也可在「剪辑」时间线里可视化微调。',
      renderStart: '开始渲染',
      renderCancel: '取消',
      renderNoRecipes: 'recipes 目录里还没有配方',
      renderOut: '成片',
      renderStage: '当前步骤',
      renderPresetFinal: '正式',
      renderPresetPreview: '预览（快）',
      renderBatch: '批量（videos[]）',
      renderQc: '质检',
      renderItems: '批次结果',
      qcPass: '通过',
      qcWarn: '留意',
      qcFail: '不通过',
      hintDrafts: '点「扫描」把项目文件夹里的剪映草稿列出来，选一条直接加载到引擎。',
      hintClips: '一行一个本地视频路径。可以先新建草稿再往里加片段，加完记得保存。',
      hintExport: '导出由本机引擎渲染，长片子要多等一会儿；点「导出状态」看进度。',
      engineTitle: '剪辑引擎',
      engineHint: '引擎跑在本机 9001，剪辑、渲染、导出都靠它。没装就点「一键安装引擎」。',
      canvasTitle: '画布与服务地址',
      pickFolder: '改文件夹',
      draftsTitle: '剪映草稿',
      stopEngine: '停止引擎',
      refresh: '刷新状态',
      toolsHint: '对话工具：dh_get_workspace / dh_list_drafts / dh_load_draft / dh_create_draft / dh_add_video / dh_save_draft / dh_export_draft / dh_engine_status / dh_engine_start / dh_engine_stop',
    }
    const en = {
      nav: 'Clip Desk',
      title: 'Mixcut Console',
      subtitle: 'Xiaocongcut · local draft console (chat tools live)',
      loading: 'Loading…',
      error: 'Host not responding',
      online: 'Host connected',
      offline: 'Host offline',
      hint: 'Pick a project folder → scan drafts → click to load. Chat can use dh_list_drafts / dh_load_draft. If Xiaocongcut is offline, click Start engine (or run the command below).',
      settingsHint: 'Xiaocongcut base URL (default localhost:9001). Use the sidebar for the full console.',
      folder: 'Project folder',
      folderPlaceholder: '/Users/…/Movies/JianyingPro/User Data/Projects/com.lveditor.draft',
      scan: 'Scan drafts',
      drafts: 'Drafts',
      noDrafts: 'No drafts found (need draft_content / draft_info)',
      load: 'Load',
      selected: 'Selected',
      paths: 'Local video paths',
      pathsPlaceholder: '/Users/…/a.mp4\n/Users/…/b.mp4',
      create: 'Create draft',
      add: 'Add clips',
      save: 'Save draft',
      export: 'Export video',
      exportStatus: 'Export status',
      draftId: 'Draft ID',
      draftPath: 'Draft path',
      draftUrl: 'Preview URL',
      lastMsg: 'Last result',
      summary: 'Summary',
      xiaocongcut: 'Xiaocongcut',
      vcOnline: 'online',
      vcOffline: 'offline',
      reachable: 'reachable',
      unreachable: 'unreachable',
      baseUrl: 'Base URL',
      saveCfg: 'Save URL',
      width: 'W',
      height: 'H',
      busy: 'Working…',
      needDraft: 'Create or load a draft first',
      needPaths: 'Enter at least one video path',
      needFolder: 'Enter a project folder path',
      openUrl: 'Open preview',
      none: '—',
      videos: 'videos',
      audios: 'audios',
      texts: 'texts',
      tracks: 'tracks',
      duration: 'duration',
      startHint: 'Start command',
      copyStart: 'Copy start command',
      startEngine: 'Start engine',
      installEngine: 'Install engine',
      installing: 'Installing the editor engine, this can take a few minutes…',
      installDone: 'Engine installed',
      installStarted: 'Engine started',
      installFail: 'Install failed',
      installHint: 'This machine has no editor engine yet. Install it here — download and setup are automatic.',
      settings: 'Settings',
      tabHome: 'Home',
      tabDrafts: 'CapCut Drafts',
      capSkills: 'Skills',
      capTools: 'Plugin tools',
      capEngine: 'Engine (Xiaocongcut)',
      capAvatar: 'Digital human',
      capStyles: 'Text styles',
      capSfx: 'SFX',
      capSearch: 'Search name / description…',
      capEmpty: 'Nothing matched',
      capFail: 'Capability list unavailable. The plugin service may still be on the old build — restart the app.',
      retry: 'Retry',
      capOffline: 'offline snapshot; restart the app for live data',
      capGenerated: 'Generated',
      capStale: 'stale data, regenerate after changing the plugin',
      capUnsynced: 'not synced to desktop',
      tabClips: 'Clips',
      tabExport: 'Export',
      tabSettings: 'Settings & Setup',
      tabRender: 'Templates',
      renderTitle: 'Pick a template',
      renderHint: 'Render a recipe straight to mp4 — no CapCut involved.',
      renderStart: 'Render',
      renderCancel: 'Cancel',
      renderNoRecipes: 'No recipes yet',
      renderOut: 'Output',
      renderStage: 'Stage',
      renderPresetFinal: 'Final',
      renderPresetPreview: 'Preview',
      renderBatch: 'Batch (videos[])',
      renderQc: 'QC',
      renderItems: 'Batch results',
      qcPass: 'Pass',
      qcWarn: 'Warn',
      qcFail: 'Fail',
      hintDrafts: 'Scan lists the CapCut drafts in your project folder — pick one to load.',
      hintClips: 'One local video path per line. Create a draft first, add clips, then save.',
      hintExport: 'Exporting renders locally, longer cuts take a while. Use "Export status" to poll.',
      engineTitle: 'Editor engine',
      engineHint: 'The engine runs on localhost:9001 and does all cutting, rendering and export. Install it here if missing.',
      canvasTitle: 'Canvas & service address',
      pickFolder: 'Change folder',
      draftsTitle: 'CapCut drafts',
      stopEngine: 'Stop engine',
      refresh: 'Refresh status',
      toolsHint: 'Chat tools: dh_get_workspace / dh_list_drafts / dh_load_draft / dh_create_draft / dh_add_video / dh_save_draft / dh_export_draft / dh_engine_status / dh_engine_start / dh_engine_stop',
    }

    let t = (k) => k
    const setT = (fn) => { t = fn }

    const C = {
      text: 'var(--dsw-alias-label-primary, #f2f4f7)',
      text2: 'var(--dsw-alias-label-secondary, #8b93a1)',
      text3: 'var(--dsw-alias-label-tertiary, #5c6573)',
      bg0: 'var(--dsw-alias-bg-base, #0b0d10)',
      bg1: 'var(--dsw-alias-bg-layer-1, #111418)',
      bg2: 'var(--dsw-alias-bg-layer-2, #161a20)',
      bg3: 'var(--dsw-alias-bg-layer-3, #1c2129)',
      border: 'var(--dsw-alias-border-l1, rgba(255,255,255,0.08))',
      accent: 'var(--dsw-alias-accent-primary, #6ea8ff)',
      accentSoft: 'var(--dsw-alias-accent-soft, rgba(110,168,255,0.14))',
      ok: 'var(--dsw-alias-state-success-primary, #3ecf8e)',
      err: 'var(--dsw-alias-state-error-primary, #f85149)',
      warn: 'var(--dsw-alias-state-warning-primary, #f0b429)',
      btnFill: 'var(--dsw-alias-button-primary-fill, #6ea8ff)',
      btnFg: 'var(--dsw-alias-label-primary-foreground, #0b0d10)',
    }
    const font = 'var(--dsh-font-family-ui, Inter, "PingFang SC", "Noto Sans SC", system-ui, sans-serif)'
    const mono = 'ui-monospace, SFMono-Regular, Menlo, monospace'

    if (typeof document !== 'undefined') {
      const st = document.createElement('style')
      st.textContent = '@keyframes xcToastIn{from{opacity:0;transform:translateY(-10px) scale(0.98)}to{opacity:1;transform:translateY(0) scale(1)}}'
      document.head.appendChild(st)
    }

    async function api(path, opts) {
      const res = await fetch(path, {
        headers: { 'content-type': 'application/json', ...(opts && opts.headers) },
        ...opts,
      })
      const data = await res.json().catch(() => ({}))
      return { res, data }
    }

    function Pill({ tone, children }) {
      const tones = {
        ok: { bg: 'rgba(62,207,142,0.14)', fg: C.ok },
        err: { bg: 'rgba(248,81,73,0.14)', fg: C.err },
        warn: { bg: 'rgba(240,180,41,0.14)', fg: C.warn },
        info: { bg: C.accentSoft, fg: C.accent },
        mute: { bg: C.bg3, fg: C.text2 },
      }
      const s = tones[tone] || tones.mute
      return h('span', {
        style: {
          display: 'inline-flex', alignItems: 'center', gap: 6,
          padding: '2px 10px', borderRadius: 999, fontSize: 12,
          background: s.bg, color: s.fg, whiteSpace: 'nowrap',
        },
      }, children)
    }

    function Btn({ children, onClick, disabled, primary, style }) {
      return h('button', {
        type: 'button',
        disabled,
        onClick,
        style: {
          padding: '8px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600,
          border: primary ? 'none' : `1px solid ${C.border}`,
          background: primary ? C.btnFill : C.bg3,
          color: primary ? C.btnFg : C.text,
          opacity: disabled ? 0.55 : 1,
          cursor: disabled ? 'not-allowed' : 'pointer',
          ...style,
        },
      }, children)
    }

    function Field({ label, children }) {
      return h('label', {
        style: { display: 'grid', gap: 6, fontSize: 12, color: C.text2 },
      },
        h('span', null, label),
        children,
      )
    }

    function inputStyle(extra) {
      return {
        width: '100%', boxSizing: 'border-box',
        background: '#111317', color: '#F1F3F5', border: '1px solid #2A2E38',
        borderRadius: 4, padding: '8px 10px', fontFamily: font, fontSize: 13,
        outline: 'none',
        ...extra,
      }
    }

    function consoleInputStyle(extra) {
      return {
        width: '100%', boxSizing: 'border-box',
        background: C.bg2, color: C.text, border: `1px solid ${C.border}`,
        borderRadius: 8, padding: '8px 11px', fontFamily: font, fontSize: 13,
        outline: 'none',
        ...extra,
      }
    }

    function useConsoleState() {
      const [hostOk, setHostOk] = useState(null)
      const [xiaocongcut, setVectcut] = useState(null)
      const [baseUrl, setBaseUrl] = useState('http://127.0.0.1:9001')
      const [folder, setFolder] = useState('')
      const [width, setWidth] = useState(1080)
      const [height, setHeight] = useState(1920)
      const [busy, setBusy] = useState(false)
      const [last, setLast] = useState({ ok: null, text: '' })

      const refresh = useCallback(async () => {
        try {
          const ping = await api('/digital-human-studio/ping')
          setHostOk(!!ping.data?.ok)
          const cfg = await api('/digital-human-studio/config')
          if (cfg.data?.config?.xiaocongcutBaseUrl) setBaseUrl(cfg.data.config.xiaocongcutBaseUrl)
          if (cfg.data?.config?.lastProjectFolder) {
            setFolder((prev) => prev || cfg.data.config.lastProjectFolder)
          }
          const st = await api('/digital-human-studio/status')
          setVectcut(st.data?.xiaocongcut || null)
        } catch {
          setHostOk(false)
        }
      }, [])

      useEffect(() => { refresh() }, []) // eslint-disable-line react-hooks/exhaustive-deps
      useEffect(() => {
        const id = setInterval(() => { refresh() }, 8000)
        return () => clearInterval(id)
      }, [refresh])

      const run = async (fn) => {
        setBusy(true)
        try {
          await fn()
        } finally {
          setBusy(false)
        }
      }

      const scanDrafts = () => run(async () => {
        if (!folder.trim()) {
          setLast({ ok: false, text: t('needFolder') })
          return
        }
        const { data } = await api('/digital-human-studio/list_drafts', {
          method: 'POST',
          body: JSON.stringify({ folder: folder.trim() }),
        })
        if (data?.success) {
          if (data.folder) setFolder(data.folder)
          setLast({ ok: true, text: `found ${data.count || 0} draft(s)` })
        } else {
          setLast({ ok: false, text: data?.error || JSON.stringify(data) })
        }
      })

      const saveBaseUrl = () => run(async () => {
        const { data } = await api('/digital-human-studio/config', {
          method: 'POST',
          body: JSON.stringify({
            xiaocongcutBaseUrl: baseUrl,
            lastProjectFolder: folder || undefined,
          }),
        })
        if (data?.success) {
          setLast({ ok: true, text: `Xiaocongcut → ${data.config.xiaocongcutBaseUrl}` })
          await refresh()
        } else {
          setLast({ ok: false, text: data?.error || 'config failed' })
        }
      })

      const copyStart = async () => {
        const cmd = xiaocongcut?.start?.start_command
        if (!cmd) return
        try {
          await navigator.clipboard.writeText(cmd)
          setLast({ ok: true, text: 'start command copied' })
        } catch {
          setLast({ ok: false, text: cmd })
        }
      }

      const startEngine = () => run(async () => {
        const { data } = await api('/digital-human-studio/engine_start', {
          method: 'POST',
          body: JSON.stringify({}),
        })
        if (data?.success) {
          setLast({
            ok: true,
            text: data.already_running
              ? `engine already online${data.enginePid ? ` (pid ${data.enginePid})` : ''}`
              : `engine started pid ${data.enginePid || '?'}`,
          })
        } else {
          setLast({ ok: false, text: data?.error || JSON.stringify(data) })
        }
        await refresh()
      })

      const [installMsg, setInstallMsg] = useState('')
      const installEngine = () => run(async () => {
        setInstallMsg(t('installing'))
        const { data } = await api('/digital-human-studio/engine/install', {
          method: 'POST',
          body: JSON.stringify({ confirm: true }),
        })
        if (!data || data.success !== true) {
          const bad = (data?.steps || []).filter(x => x && x.ok === false)
          const detail = bad.length
            ? bad.map(x => `${x.label}：${x.detail}`).join(' / ')
            : (data?.hint || data?.error || '')
          setInstallMsg(`${t('installFail')}${detail ? ` — ${detail}` : ''}`)
          await refresh()
          return
        }
        setInstallMsg(t('installDone'))
        const { data: started } = await api('/digital-human-studio/engine_start', {
          method: 'POST',
          body: JSON.stringify({}),
        })
        if (started?.success) setInstallMsg(t('installStarted'))
        await refresh()
      })

      const stopEngine = () => run(async () => {
        const { data } = await api('/digital-human-studio/engine_stop', {
          method: 'POST',
          body: JSON.stringify({}),
        })
        if (data?.success) {
          setLast({
            ok: true,
            text: data.already_stopped ? 'engine already stopped' : 'engine stopped',
          })
        } else {
          setLast({ ok: false, text: data?.error || JSON.stringify(data) })
        }
        await refresh()
      })

      return {
        hostOk, xiaocongcut, baseUrl, setBaseUrl,
        folder, setFolder, scanDrafts,
        width, setWidth, height, setHeight,
        busy, last,
        saveBaseUrl, refresh, copyStart, startEngine, stopEngine,
        installEngine, installMsg,
      }
    }

    function tabItemStyle(on) {
      return {
        appearance: 'none', background: 'transparent', border: 0,
        borderBottom: `2px solid ${on ? C.accent : 'transparent'}`,
        color: on ? C.accent : C.text2,
        font: 'inherit', fontSize: 13, fontWeight: on ? 600 : 500,
        padding: '11px 12px', marginBottom: -1, cursor: 'pointer',
        display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap',
      }
    }

    function TabBar({ active, onChange, items }) {
      return h('div', {
        style: {
          display: 'flex', gap: 2, padding: '0 16px',
          borderBottom: `1px solid ${C.border}`, background: C.bg1,
          flexShrink: 0, overflowX: 'auto',
        },
        'data-dsh-part': 'tabs',
      }, items.map((it) => {
        const on = it.id === active
        return h('button', {
          key: it.id, type: 'button', onClick: () => onChange(it.id),
          style: tabItemStyle(on), 'data-tab': it.id,
        },
          it.label,
          it.badge ? h('span', {
            style: {
              fontSize: 11, fontVariantNumeric: 'tabular-nums', lineHeight: '16px',
              color: it.tone === 'err' ? C.err : (on ? C.accent : C.text3),
              background: it.tone === 'err' ? 'rgba(248,81,73,0.14)' : (on ? C.accentSoft : C.bg2),
              borderRadius: 20, padding: '0 6px',
            },
          }, it.badge) : null)
      }))
    }

    // 「主页」：把 capability 清单（脚本生成的结构化 JSON）渲染成卡片 + 分栏列表，
    // 花字/音效由后端现读，改了样式表或音效库不用重新生成。
    function CapabilitiesPanel(props) {
      const [data, setData] = useState(null)
      const [err, setErr] = useState('')
      const [view, setView] = useState('toolbox')
      const [q, setQ] = useState('')
      const [tick, setTick] = useState(0)
      const [engineLive, setEngineLive] = useState(null)
      const [tpls, setTpls] = useState([])
      const [toolboxCatalog, setToolboxCatalog] = useState([])
      const [toolboxHealth, setToolboxHealth] = useState(null)
      const [showDevDetail, setShowDevDetail] = useState(false)

      useEffect(() => {
        let alive = true
        ;(async () => {
          try {
            const r = await api('/digital-human-studio/capabilities')
            if (!alive) return
            if (r.res.ok && r.data && r.data.success !== false) { setData(r.data); return }
            const snap = CAPABILITY_SNAPSHOT
            if (snap && (snap.tools || []).length) { setData({ ...snap, offline: true }); return }
            setErr(t('capFail'))
          } catch (e) {
            if (alive) setErr(t('capFail'))
          }
        })()
        return () => { alive = false }
      }, [tick])

      // 引擎接口清单现读（/xcy 能力索引）。读不到就退回硬编码那份，不影响其它分栏。
      useEffect(() => {
        let alive = true
        ;(async () => {
          try {
            const r = await api('/digital-human-studio/engine_capabilities')
            if (!alive) return
            const caps = (r.data && r.data.capabilities) || []
            if (r.res.ok && caps.length) setEngineLive(caps)
          } catch (e) { /* 后端旧版没有这个路由，保持兜底 */ }
        })()
        return () => { alive = false }
      }, [tick])

      // 工程模板（剪辑台一键套片用的那批）：现读 ~/.dsh/.../templates
      useEffect(() => {
        let alive = true
        ;(async () => {
          try {
            const r = await api('/digital-human-studio/templates')
            if (!alive) return
            if (r.res.ok && r.data && Array.isArray(r.data.items)) setTpls(r.data.items)
          } catch (e) { /* 老版本插件没有这个路由，保持空列表 */ }
        })()
        return () => { alive = false }
      }, [tick])

      // 统一原子工具箱（Toolbox）：现读 /toolbox/catalog 与 /toolbox/health
      useEffect(() => {
        let alive = true
        ;(async () => {
          try {
            const [catRes, healthRes] = await Promise.all([
              api('/digital-human-studio/toolbox/catalog'),
              api('/digital-human-studio/toolbox/health'),
            ])
            if (!alive) return
            if (catRes.res.ok && catRes.data && Array.isArray(catRes.data.tools)) {
              setToolboxCatalog(catRes.data.tools)
            }
            if (healthRes.res.ok && healthRes.data && healthRes.data.ok) {
              setToolboxHealth(healthRes.data)
            }
          } catch (e) { /* 旧版后端无 toolbox 路由时保持空列表 */ }
        })()
        return () => { alive = false }
      }, [tick])

      if (err) {
        return h('div', { style: { display: 'grid', gap: 10, justifyItems: 'start' } },
          h('div', { style: { fontSize: 13, color: C.text2, lineHeight: 1.6 } }, err),
          h(Btn, { onClick: () => { setErr(''); setTick((n) => n + 1) } }, t('retry')))
      }
      if (!data) return h('div', { style: { fontSize: 13, color: C.text3 } }, t('loading'))

      const k = q.trim().toLowerCase()
      const hit = (...parts) => !k || parts.filter(Boolean).join(' ').toLowerCase().includes(k)
      const skills = data.skills || []
      const tools = data.tools || []
      const styles = data.styles || []
      const sfx = data.sfx || []
      const avatar = tools.filter((x) => /^dh_avatar/.test(x.name))
      const st = data.stats || {}

      // 引擎清单：优先用引擎自己报的（含以后新加的），读不到才用硬编码
      const GROUP_OF = {}
      VECTCUT_API.forEach(([g, pp]) => { GROUP_OF[pp] = g })
      const engineRows = engineLive
        ? (() => {
          const rows = []
          // 引擎自报的只有扩展接口；官方 31 个还从兜底清单里补，两边合并才是全量
          engineLive.forEach((c) => {
            const pp = String(c.path || '')
            if (!pp.startsWith('/xcy')) return
            rows.push(['本项目新增', pp, String(c.summary || ''), true])
          })
          VECTCUT_API.forEach(([g, pp]) => {
            if (pp.startsWith('/xcy')) return
            rows.push([g, pp, (VECTCUT_API.find(([, p2]) => p2 === pp) || [])[2] || '', false])
          })
          const order = ['本项目新增', '草稿', '时间线', '字典', '其他']
          rows.sort((a, b) => {
            const ia = order.indexOf(a[0])
            const ib = order.indexOf(b[0])
            return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
          })
          return rows
        })()
        : VECTCUT_API

      const tbHealthMap = new Map(((toolboxHealth && toolboxHealth.tools) || []).map((x) => [x.toolId, x]))
      const tbDeps = (toolboxHealth && toolboxHealth.dependencies) || null

      const views = [
        { id: 'toolbox', label: t('capToolbox'), n: toolboxCatalog.length },
        { id: 'templates', label: '模板', n: tpls.length },
        { id: 'skills', label: t('capSkills'), n: skills.length },
        { id: 'avatar', label: t('capAvatar'), n: avatar.length },
        ...(showDevDetail ? [
          { id: 'engine', label: t('capEngine'), n: engineRows.length },
          { id: 'tools', label: t('capTools'), n: tools.length },
          { id: 'styles', label: t('capStyles'), n: styles.length },
          { id: 'sfx', label: t('capSfx'), n: sfx.length },
        ] : []),
      ]
      const cards = [
        [toolboxCatalog.length, t('capToolbox')],
        [tpls.length, '模板'],
        [st.skills != null ? st.skills : skills.length, t('capSkills')],
        [avatar.length, t('capAvatar')],
        ...(showDevDetail ? [
          [engineRows.length, t('capEngine')],
          [st.tools != null ? st.tools : tools.length, t('capTools')],
          [st.styles != null ? st.styles : styles.length, t('capStyles')],
          [st.sfx != null ? st.sfx : sfx.length, t('capSfx')],
        ] : []),
      ]

      const row = { display: 'grid', gap: 3, padding: '9px 12px', borderTop: `1px solid ${C.border}` }
      const tag = { fontSize: 11, color: C.text3, border: `1px solid ${C.border}`, borderRadius: 20, padding: '0 6px' }
      let list = []

      if (view === 'toolbox') {
        const filteredTb = toolboxCatalog.filter((tb) => hit(tb.toolId, tb.name, tb.category, tb.description, tb.fallbackStrategy))
        const readyCount = toolboxCatalog.filter((tb) => {
          const stItem = tbHealthMap.get(tb.toolId)
          return !stItem || stItem.ready
        }).length
        const depBadges = tbDeps
          ? Object.values(tbDeps).map((d) => h('span', {
              key: d.key,
              title: d.detail || '',
              style: {
                fontSize: 11,
                padding: '1px 7px',
                borderRadius: 20,
                border: `1px solid ${d.ok ? C.border : C.err}`,
                color: d.ok ? C.ok : C.err,
                background: C.bg2,
              },
            }, `${d.ok ? '●' : '○'} ${d.key}`))
          : null

        const headerBar = h('div', {
          key: 'tb-kernel-bar',
          style: { padding: '9px 12px', background: C.bg2, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
        },
          h('span', { style: { fontSize: 12, fontWeight: 600, color: C.text } },
            `插件内核 · ${readyCount}/${toolboxCatalog.length} 把原子工具已就绪`),
          depBadges,
          h('div', { style: { flex: 1 } }),
          h('button', {
            type: 'button',
            onClick: () => setTick((n) => n + 1),
            style: {
              fontSize: 11, padding: '2px 8px', borderRadius: 6, cursor: 'pointer',
              border: `1px solid ${C.border}`, background: C.bg1, color: C.text2,
            },
          }, '刷新状态'))

        const tbRows = filteredTb.map((tb) => {
          const hItem = tbHealthMap.get(tb.toolId)
          const isReady = !hItem || hItem.ready
          const missing = (hItem && hItem.missingRequires) || []
          const stats = hItem && hItem.stats
          return h('div', { key: tb.toolId, style: row },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' } },
              h('span', {
                style: {
                  fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 4,
                  color: '#fff', background: isReady ? C.ok : C.err,
                },
              }, isReady ? '就绪' : '缺依赖'),
              h('code', { style: { fontSize: 12.5, fontWeight: 650, color: C.accent } }, tb.toolId),
              h('strong', { style: { fontSize: 12.5, color: C.text } }, tb.name),
              h('span', { style: tag }, `v${tb.version}`),
              h('span', { style: tag }, tb.category),
              stats ? h('span', { style: tag }, `调用 ${stats.calls} 次 · 成功率 ${stats.successRate}% · 均耗 ${stats.avgDurationMs}ms`) : null),
            h('div', { style: { fontSize: 12, color: C.text2, lineHeight: 1.5, marginTop: 2 } }, tb.description),
            h('div', { style: { fontSize: 11.5, color: C.text3, lineHeight: 1.5, display: 'flex', gap: 10, flexWrap: 'wrap' } },
              h('span', null, `必需依赖：${(tb.requires && tb.requires.length) ? tb.requires.join(', ') : '无'}`),
              (tb.optionalRequires && tb.optionalRequires.length)
                ? h('span', null, `可选增强：${tb.optionalRequires.join(', ')}`)
                : null,
              h('span', null, `兜底：${tb.fallbackStrategy}`)),
            !isReady && missing.length
              ? h('div', { style: { fontSize: 11.5, color: C.err, marginTop: 2 } },
                  `缺少依赖：${missing.map((m) => `${m.key}（${m.suggestion || m.detail}）`).join('；')}`)
              : null)
        })

        list = toolboxCatalog.length
          ? [headerBar, ...tbRows]
          : [h('div', { key: 'tb-empty', style: { padding: 18, fontSize: 12, color: C.text3 } },
              '暂未读取到原子工具箱清单，请确认已重启 Xiaocongseek 加载最新插件内核')]
      } else

      if (view === 'templates') {
        list = tpls.length ? tpls.map((tp, i) => h('div', { key: String(tp.slug || i), style: row },
          h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' } },
            h('strong', { style: { fontSize: 13 } }, String(tp.name || tp.slug || '')),
            h('span', { style: tag }, `${Number(tp.slots) || 1} 槽`),
            h('span', { style: tag }, `${Number(tp.duration) || 0}s`),
            tp.from ? h('span', { style: tag }, String(tp.from)) : null),
          h('div', { style: { fontSize: 12, color: C.text2, lineHeight: 1.5, marginTop: 2 } },
            '剪辑页左侧「模板」面板 → 一键套片；套完字幕全是真文字层，可逐条改字重渲'),
          props && props.onGoEditor ? h('div', { style: { marginTop: 7 } },
            h('button', {
              type: 'button',
              onClick: props.onGoEditor,
              style: {
                fontSize: 12, padding: '4px 10px', borderRadius: 6, cursor: 'pointer',
                border: `1px solid ${C.border}`, background: C.bg2, color: C.text,
              },
            }, '去剪辑页套用')) : null
        )) : h('div', { style: { padding: 18, fontSize: 12, color: C.text3 } }, '还没有工程模板')
      } else if (view === 'engine') {
        const order = []
        const buckets = new Map()
        engineRows.filter(([g, path, label]) => hit(path, label, g)).forEach((entry) => {
          const g = entry[0]
          if (!buckets.has(g)) { buckets.set(g, []); order.push(g) }
          buckets.get(g).push(entry)
        })
        list = order.map((g, gi) => h('div', { key: `sec-${gi}` },
          h('div', {
            style: { padding: '7px 12px', fontSize: 11.5, fontWeight: 600, color: C.text3, background: C.bg2, borderTop: `1px solid ${C.border}` },
          }, g),
          buckets.get(g).map(([, path, label, mine], i) => h('div', { key: `r-${gi}-${i}`, style: row },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
              mine ? h('span', {
                style: {
                  fontSize: 10, fontWeight: 700, lineHeight: '15px', padding: '0 5px',
                  borderRadius: 4, color: '#fff', background: C.accent,
                },
              }, '新增') : null,
              h('code', { style: { fontSize: 12, color: C.accent } }, path)),
            h('div', { style: { fontSize: 12, color: C.text2 } }, label)))))
      } else if (view === 'skills') {
        list = skills
          .filter((s) => hit(s.title, s.brief, s.origin))
          .map((s) => h('div', { key: s.title, style: row },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
              h('code', { style: { fontSize: 12.5 } }, s.title),
              h('span', { style: tag }, s.origin),
              s.rules ? h('span', { style: tag }, `${s.rules} 规则`) : null,
              s.synced === false ? h('span', { style: { fontSize: 11, color: C.err } }, t('capUnsynced')) : null),
            h('div', { style: { fontSize: 12, color: C.text2, lineHeight: 1.5 } }, s.brief)))
      } else if (view === 'tools' || view === 'avatar') {
        const src = (view === 'avatar' ? avatar : tools).filter((x) => hit(x.name, x.desc, x.group))
        // 分组包成一个 section：标题和它的行永远在一起，不会出现"一排标题没有行"。
        const order = []
        const buckets = new Map()
        src.forEach((x) => {
          const g = x.group || '其他'
          if (!buckets.has(g)) { buckets.set(g, []); order.push(g) }
          buckets.get(g).push(x)
        })
        list = order.map((g, gi) => h('div', { key: `sec-${gi}` },
          view === 'tools'
            ? h('div', { style: { padding: '7px 12px', fontSize: 11.5, fontWeight: 600, color: C.text3, background: C.bg2, borderTop: `1px solid ${C.border}` } }, g)
            : null,
          buckets.get(g).map((x, i) => h('div', { key: `r-${gi}-${i}`, style: row },
            h('code', { style: { fontSize: 12, color: C.accent } }, x.name),
            h('div', { style: { fontSize: 12, color: C.text2, lineHeight: 1.5 } }, x.desc)))))
      } else if (view === 'styles') {
        list = styles
          .filter((s) => hit(s.id, s.label, s.note, (s.calls || []).join(' ')))
          .map((s) => h('div', { key: s.id, style: row },
            h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' } },
              h('strong', { style: { fontSize: 13 } }, s.label),
              h('code', { style: { fontSize: 11, color: C.text3 } }, s.id),
              (s.calls || []).length ? h('span', { style: tag }, s.calls.join(' / ')) : null),
            s.note ? h('div', { style: { fontSize: 12, color: C.text2, lineHeight: 1.5 } }, s.note) : null))
      } else {
        list = sfx
          .filter((x) => hit(x.id, x.use))
          .map((x) => h('div', { key: x.id, style: row },
            h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 8 } },
              h('code', { style: { fontSize: 12 } }, x.id),
              h('span', { style: { fontSize: 11, color: C.text3 } }, `${x.dur}s · gain ${x.gain}`)),
            h('div', { style: { fontSize: 12, color: C.text2 } }, x.use || '')))
      }

      return h('div', { style: { display: 'grid', gap: 12 } },
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(88px,1fr))', gap: 8 } },
          cards.map(([n, label]) => h('div', {
            key: label,
            style: { padding: '9px 10px', borderRadius: 10, background: C.bg1, border: `1px solid ${C.border}` },
          },
            h('div', { style: { fontSize: 19, fontWeight: 650, lineHeight: 1.1 } }, n),
            h('div', { style: { fontSize: 11, color: C.text2, marginTop: 2, lineHeight: 1.3 } }, label)))),
        h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' } },
          views.map((v) => h('button', {
            key: v.id, type: 'button', onClick: () => setView(v.id), style: tabItemStyle(view === v.id),
          },
            v.label,
            h('span', { style: { fontSize: 11, color: C.text3 } }, v.n))),
          h('div', { style: { flex: 1 } }),
          h('button', {
            type: 'button',
            onClick: () => {
              setShowDevDetail((prev) => {
                const next = !prev
                if (!next && (view === 'engine' || view === 'tools' || view === 'styles' || view === 'sfx')) setView('toolbox')
                return next
              })
            },
            style: {
              fontSize: 11, padding: '4px 8px', borderRadius: 6, cursor: 'pointer',
              border: `1px solid ${C.border}`, background: showDevDetail ? C.bg2 : 'transparent',
              color: C.text3, whiteSpace: 'nowrap',
            },
          }, showDevDetail ? '收起底层明细 ▾' : `底层明细 (${engineRows.length + tools.length + styles.length + sfx.length}) ▸`),
          h('input', {
            value: q, onChange: (e) => setQ(e.target.value), placeholder: t('capSearch'),
            style: inputStyle({ width: 190, fontSize: 12 }),
          })),
        h('div', { key: view, style: { border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden', background: C.bg1 } },
          list.length ? list : h('div', { style: { padding: 18, fontSize: 12, color: C.text3 } }, t('capEmpty'))),
        h('div', { style: { fontSize: 11, color: C.text3 } },
          data.generatedAt
            ? `${t('capGenerated')} ${String(data.generatedAt).replace('T', ' ').slice(0, 16)}${data.offline ? ' · ' + t('capOffline') : ''}`
            : ''),
      )
    }


    function SetupPanel(props) {
      const [data, setData] = useState(null)
      const [busy, setBusy] = useState('')
      const [msg, setMsg] = useState('')
      const [loading, setLoading] = useState(false)
      const [progressMap, setProgressMap] = useState({})
      const [nowTick, setNowTick] = useState(() => Date.now())
      const [aiGuideBusy, setAiGuideBusy] = useState('')
      const [copiedTip, setCopiedTip] = useState(false)

      const refresh = async () => {
        setLoading(true)
        try {
          const { data: d } = await api('/digital-human-studio/setup/status')
          if (d && d.success) {
            setData(d)
            if (props && typeof props.onStatus === 'function') props.onStatus(d)
          }
          else setMsg('检测没返回结果')
        } catch (e) {
          setMsg('检测失败：' + ((e && e.message) || e))
        } finally {
          setLoading(false)
        }
      }
      const pollProgress = async () => {
        try {
          const { data: d } = await api('/digital-human-studio/setup/progress')
          if (d && d.success && d.jobs) {
            setProgressMap(d.jobs)
            setNowTick(Date.now())
          }
        } catch { /* ignore transient poll errors */ }
      }
      useEffect(() => {
        refresh()
        pollProgress()
      }, [])

      const hasRunningJob = !!busy || Object.values(progressMap).some((j) => j && j.running)
      useEffect(() => {
        if (!hasRunningJob) return
        const timer = setInterval(() => {
          void pollProgress()
        }, 800)
        return () => clearInterval(timer)
      }, [hasRunningJob])

      const install = async (key) => {
        setBusy(key)
        setMsg('')
        setProgressMap((prev) => ({
          ...prev,
          [key]: { key, running: true, percent: 3, kind: 'install', stage: '正在启动安装…', detail: '', startedAt: Date.now(), updatedAt: Date.now() },
        }))
        try {
          const { data: d } = await api('/digital-human-studio/setup/install', {
            method: 'POST', body: JSON.stringify({ key }),
          })
          if (!d || !d.success) throw new Error((d && d.detail) || '安装失败')
          setMsg((d.detail || '已装好') + '，正在重新检测…')
        } catch (e) {
          setMsg('安装失败：' + ((e && e.message) || e))
        } finally {
          setBusy('')
          await pollProgress()
          await refresh()
        }
      }

      const fetchInstallGuide = async () => {
        const { data: d } = await api('/digital-human-studio/setup/install-guide')
        if (!d || !d.success) throw new Error((d && d.error) || '获取环境安装指南失败')
        return d
      }

      const copyGuideText = async (text) => {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text)
          return
        }
        throw new Error('当前环境不支持剪贴板写入')
      }

      const openAiInstallDialog = async () => {
        setAiGuideBusy('ask')
        setMsg('')
        try {
          const guide = await fetchInstallGuide()
          const prompt = guide.inAppPrompt || guide.aiPrompt || ''
          if (!prompt) throw new Error('未生成安装提示词')
          const askFn = window.__xiaocongAskAi
          if (typeof askFn === 'function') {
            await askFn(prompt)
          } else {
            await copyGuideText(prompt)
            setCopiedTip(true)
            setTimeout(() => setCopiedTip(false), 2400)
            setMsg('当前窗口不支持直接跳转对话，已把安装提示词复制到剪贴板，可直接粘贴到 AI 对话框。')
          }
        } catch (e) {
          setMsg('打开 AI 对话失败：' + ((e && e.message) || e))
        } finally {
          setAiGuideBusy('')
        }
      }

      const copyExternalAiPrompt = async () => {
        setAiGuideBusy('copy')
        setMsg('')
        try {
          const guide = await fetchInstallGuide()
          const prompt = guide.externalPrompt || guide.aiPrompt || ''
          if (!prompt) throw new Error('未生成外部 AI 提示词')
          await copyGuideText(prompt)
          setCopiedTip(true)
          setTimeout(() => setCopiedTip(false), 2400)
          const mcpInfo = (guide.endpoints && guide.endpoints.mcpUrl) ? `，MCP 地址 ${guide.endpoints.mcpUrl}` : ''
          setMsg(`已复制环境安装提示词（含本机路径与实时检测结果${mcpInfo}），直接粘贴给豆包 / WorkBuddy 即可。`)
        } catch (e) {
          setMsg('复制提示词失败：' + ((e && e.message) || e))
        } finally {
          setAiGuideBusy('')
        }
      }

      const items = (data && data.items) || []
      const installable = items.filter((i) => !i.ok && i.action)
      const blocking = (data && data.blockingMissing) || []
      const okCount = (data && data.okCount) || 0
      const total = (data && data.total) || items.length

      const fmtElapsed = (startedAt) => {
        if (!startedAt) return ''
        const sec = Math.max(0, Math.floor((nowTick - startedAt) / 1000))
        if (sec < 60) return `${sec}s`
        return `${Math.floor(sec / 60)}分${sec % 60}秒`
      }

      const btn = (label, onClick, opts) => h('button', {
        type: 'button', onClick, disabled: !!(opts && opts.disabled),
        style: {
          height: 30, padding: '0 12px', borderRadius: 7, fontSize: 11.5,
          cursor: (opts && opts.disabled) ? 'default' : 'pointer',
          border: `1px solid ${C.border}`,
          background: (opts && opts.primary) ? "#00C4CC" : 'transparent',
          color: (opts && opts.primary) ? '#fff' : C.text,
          opacity: (opts && opts.disabled) ? 0.5 : 1,
        },
      }, label)

      const itemView = (it) => {
        const prog = progressMap[it.key]
        const installing = busy === it.key || !!(prog && prog.running)
        const color = it.ok ? '#3fb950' : (installing ? '#22c55e' : (it.blocking ? '#f85149' : '#d29922'))
        const pct = prog && typeof prog.percent === 'number' ? Math.max(0, Math.min(100, Math.round(prog.percent))) : null
        const kindLabel = prog && prog.kind === 'download' ? '下载中' : (prog && prog.kind === 'verify' ? '校验中' : '安装中')
        const elapsed = prog && prog.startedAt ? fmtElapsed(prog.startedAt) : ''
        return h('div', {
          key: it.key,
          style: {
            display: 'grid', gridTemplateColumns: '10px 1fr auto', gap: 12, alignItems: 'center',
            background: C.bg1, border: `1px solid ${installing ? 'rgba(34,197,94,0.45)' : C.border}`, borderRadius: 10, padding: '11px 13px',
          },
        },
          h('div', { style: { width: 8, height: 8, borderRadius: 4, background: color, boxShadow: installing ? '0 0 0 3px rgba(34,197,94,0.22)' : 'none' } }),
          h('div', { style: { minWidth: 0, display: 'grid', gap: 4 } },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
              h('div', { style: { fontSize: 12.5, fontWeight: 600, color: C.text } }, it.label),
              (!it.ok && it.blocking)
                ? h('span', { style: { fontSize: 9.5, color: '#f85149', border: '1px solid #f85149', borderRadius: 4, padding: '0 4px' } }, '必须')
                : null,
              it.sizeHint ? h('span', { style: { fontSize: 10, color: C.text3 } }, it.sizeHint) : null),
            h('div', { style: { fontSize: 11, color: C.text3, lineHeight: 1.55 } }, it.detail),
            installing ? h('div', { style: { display: 'grid', gap: 5, marginTop: 3 } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 } },
                h('span', {
                  style: {
                    fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 999,
                    background: prog && prog.kind === 'download' ? 'rgba(34,197,94,0.14)' : 'rgba(56,189,248,0.14)',
                    color: prog && prog.kind === 'download' ? '#22c55e' : '#38bdf8',
                  },
                }, kindLabel),
                h('span', { style: { color: C.text, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 } },
                  (prog && prog.stage) || '正在准备安装…'),
                elapsed ? h('span', { style: { color: C.text3, fontSize: 10.5, fontVariantNumeric: 'tabular-nums' } }, `已用 ${elapsed}`) : null,
                h('span', { style: { color: '#22c55e', fontWeight: 600, fontVariantNumeric: 'tabular-nums', minWidth: 34, textAlign: 'right' } },
                  pct !== null ? `${pct}%` : '…')),
              h('div', {
                style: {
                  height: 6, borderRadius: 999, overflow: 'hidden',
                  background: C.bg2, border: `1px solid ${C.border}`,
                },
              },
                h('div', {
                  style: {
                    height: '100%',
                    width: pct !== null ? `${Math.max(4, pct)}%` : '38%',
                    borderRadius: 999,
                    background: prog && prog.kind === 'download' ? '#22c55e' : "#00C4CC",
                    transition: 'width 0.28s ease',
                  },
                })),
              (prog && prog.detail)
                ? h('div', { style: { fontSize: 10.5, color: C.text3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: prog.detail }, prog.detail)
                : null
            ) : null,
            (it.hint && !it.ok && !installing) ? h('div', { style: { fontSize: 10.5, color: '#d29922', lineHeight: 1.5 } }, it.hint) : null),
          h('div', null,
            installing
              ? h('span', { style: { fontSize: 11.5, fontWeight: 600, color: '#22c55e', fontVariantNumeric: 'tabular-nums' } }, pct !== null ? `${pct}%` : `${kindLabel}…`)
              : (it.ok
                ? h('span', { style: { fontSize: 11, color: '#3fb950' } }, '已就绪')
                : (it.action ? btn('安装', () => install(it.key), { primary: true, disabled: !!busy }) : null)))
        )
      }

      return h('div', {
        style: {
          display: 'grid',
          borderRadius: 12,
          overflow: 'hidden',
          border: `1px solid ${C.border}`,
          background: C.bg1,
        },
      },
        h('div', {
          style: {
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', minHeight: 44, flexWrap: 'wrap',
            borderBottom: `1px solid ${C.border}`, background: C.bg1,
          },
        },
          h('div', { style: { fontSize: 13, fontWeight: 700, color: C.text } }, '运行环境检测'),
          h('div', {
            style: {
              fontSize: 11, padding: '2px 8px', borderRadius: 20,
              color: blocking.length ? '#f85149' : '#3fb950',
              border: `1px solid ${blocking.length ? '#f85149' : '#3fb950'}`,
            },
          }, blocking.length ? `${blocking.length} 项必须项未就绪` : '核心功能可运行'),
          h('div', { style: { fontSize: 10.5, color: C.text3 } }, `已就绪 ${okCount}/${total}`),
          h('div', { style: { flex: 1 } }),
          btn(aiGuideBusy === 'ask' ? '正在打开对话…' : '让 AI 帮我装', () => openAiInstallDialog(), { disabled: !!aiGuideBusy }),
          btn(copiedTip ? '已复制提示词' : (aiGuideBusy === 'copy' ? '生成中…' : '复制给外部 AI'), () => copyExternalAiPrompt(), { disabled: !!aiGuideBusy }),
          btn(loading ? '检测中…' : '重新检测', () => refresh(), { disabled: loading || !!busy }),
          installable.length ? btn(`安装缺失（${installable.length}）`, async () => {
            for (const it of installable) { await install(it.key) }
          }, { primary: true, disabled: !!busy }) : null
        ),
        h('div', { style: { padding: 14, display: 'grid', gap: 10, alignContent: 'start' } },
          h('div', {
            style: { fontSize: 11, color: C.text3, lineHeight: 1.7, marginBottom: 2 },
          },
            '把「跑起来需要的东西」逐项查一遍：绿色可直接用，红色是必须项（缺了剪片/导出不能用），黄色是可选功能（采集、转写、发布）。',
            '装完约占磁盘：渲染环境约 200MB、采集约 500MB、转写模型约 480MB、发布 Chromium 约 613MB —— 都是一次性安装。'),
          (data && data.footprint) ? h('div', {
            style: { fontSize: 10.5, color: C.text3, marginBottom: 2 },
          },
            `当前已占 ${(Object.values(data.footprint).reduce((a, b) => a + (Number(b) || 0), 0) / 1073741824).toFixed(2)} GB`,
            h('span', { style: { color: C.text2 } },
              `（渲染 ${Math.round(((data.footprint.xiaocongcut ?? data.footprint.veccut) || 0) / 1048576)}MB · 采集 ${Math.round((data.footprint.crawler || 0) / 1048576)}MB · 解释器 ${Math.round((data.footprint.runtime || 0) / 1048576)}MB · 字体 ${Math.round((data.footprint.fonts || 0) / 1048576)}MB）`)
          ) : null,
          msg ? h('div', {
            style: { fontSize: 11, color: msg.indexOf('失败') >= 0 ? '#f85149' : "#00C4CC", background: C.bg2, border: `1px solid ${C.border}`, borderRadius: 8, padding: '8px 12px' } },
            msg) : null,
          items.length ? items.map(itemView) : h('div', { style: { fontSize: 11.5, color: C.text3 } }, loading ? '正在检测…' : '点右上角「重新检测」开始')
        )
      )
    }


    const QB_MODEL_NODES = [
      { key: 'topic', label: '选题与热词衍生', desc: 'Step 4 搜索关键词扩展、候选选题生成', kind: 'chat' },
      { key: 'copy', label: '口播与多平台文案', desc: 'Step 4 爆款仿写、5 种原创文案、抖音/小红书/视频号正文', kind: 'chat' },
      { key: 'legal', label: '广告法合规审核', desc: 'Step 4 AI 语义合规检查与违禁词替换建议', kind: 'chat' },
      { key: 'planDirector', label: '方案策划与改稿导演', desc: 'Step 3/6 母版路由选择与用户打回改稿方案', kind: 'chat' },
      { key: 'editDirector', label: '剪辑分镜与素材导演', desc: 'Step 7 AI 导演编排镜头版式、贴纸、空镜与在线素材检索词', kind: 'chat' },
      { key: 'visionTagger', label: '公司图片视觉打标', desc: 'Step 7 识别公司实拍图内容，需选择支持视觉识图的模型（如 gpt-4o / gemini / qwen-vl）', kind: 'chat' },
      { key: 'coverTitle', label: '标题与多平台发布文案', desc: 'Step 8 生成抖音/小红书/视频号标题、发布正文、话题标签与封面大字', kind: 'chat' },
      { key: 'coverImage', label: '封面图片生成模型', desc: 'Step 8 AI 生成封面图与作品库重画封面，需选择生图模型（如 gpt-image / seedream / flux）', kind: 'image' },
    ]

    function QuickBuildModelRoutingPanel() {
      const [loading, setLoading] = useState(true)
      const [refreshing, setRefreshing] = useState(false)
      const [savingScope, setSavingScope] = useState('') // '' | 'models' | 'reset' | 'stock'
      const [savedModels, setSavedModels] = useState(false)
      const [savedStock, setSavedStock] = useState(false)
      const [models, setModels] = useState([])
      const [imageModels, setImageModels] = useState([])
      const [imageModelsNote, setImageModelsNote] = useState('')
      const [defaultModel, setDefaultModel] = useState('')
      const [routing, setRouting] = useState({})
      const [savedRouting, setSavedRouting] = useState({})
      const [pexelsKey, setPexelsKey] = useState('')
      const [pixabayKey, setPixabayKey] = useState('')
      const [savedStockKeys, setSavedStockKeys] = useState({ pexels: '', pixabay: '' })
      const [showPexels, setShowPexels] = useState(false)
      const [showPixabay, setShowPixabay] = useState(false)
      const [err, setErr] = useState('')
      const [toast, setToast] = useState(null)

      const toastTimerRef = useRef(null)
      const modelsSavedTimerRef = useRef(null)
      const stockSavedTimerRef = useRef(null)

      const showToast = useCallback((tone, title, detail) => {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
        setToast({ id: Date.now(), tone, title, detail })
        toastTimerRef.current = setTimeout(() => setToast(null), 3000)
      }, [])

      useEffect(() => () => {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
        if (modelsSavedTimerRef.current) clearTimeout(modelsSavedTimerRef.current)
        if (stockSavedTimerRef.current) clearTimeout(stockSavedTimerRef.current)
      }, [])

      const load = async (forceRefresh = false) => {
        if (forceRefresh) setRefreshing(true)
        else setLoading(true)
        setErr('')
        try {
          const { data } = await api(`/digital-human-studio/quick-build/model-routing${forceRefresh ? '?refresh=1' : ''}`)
          if (data && data.success) {
            const list = Array.isArray(data.availableModels) ? data.availableModels : []
            const imgList = Array.isArray(data.availableImageModels) ? data.availableImageModels : []
            const nextRouting = data.routing && typeof data.routing === 'object' ? data.routing : {}
            const nextPexels = String(data.stockKeys?.pexelsApiKey || '')
            const nextPixabay = String(data.stockKeys?.pixabayApiKey || '')
            setModels(list)
            setImageModels(imgList)
            setImageModelsNote(String(data.imageModelsNote || ''))
            setDefaultModel(String(data.defaultModel || ''))
            setRouting(nextRouting)
            setSavedRouting(nextRouting)
            setPexelsKey(nextPexels)
            setPixabayKey(nextPixabay)
            setSavedStockKeys({ pexels: nextPexels, pixabay: nextPixabay })
            if (forceRefresh) {
              const srcLabel = data.source === 'dsh-settings'
                ? '已同步「设置 → 模型」目录'
                : (data.source === 'live' ? '已从账号实时同步' : '已读取本地配置')
              showToast('info', '模型列表已刷新', `${srcLabel}，共 ${list.length} 个文本模型、${imgList.length} 个生图模型`)
            }
          } else {
            const msg = String(data?.error || '读取模型路由配置失败')
            setErr(msg)
            if (forceRefresh) showToast('err', '刷新失败', msg)
          }
        } catch (e) {
          const msg = e?.message || '读取模型路由配置失败'
          setErr(msg)
          if (forceRefresh) showToast('err', '刷新失败', msg)
        } finally {
          setLoading(false)
          setRefreshing(false)
        }
      }

      useEffect(() => { void load(false) }, [])

      const saveModels = async (nextRouting = routing, isReset = false) => {
        setSavingScope(isReset ? 'reset' : 'models')
        setErr('')
        try {
          const { data } = await api('/digital-human-studio/quick-build/model-routing', {
            method: 'POST',
            body: JSON.stringify({ routing: nextRouting }),
          })
          if (data && data.success) {
            const confirmed = data.routing && typeof data.routing === 'object' ? data.routing : {}
            setRouting(confirmed)
            setSavedRouting(confirmed)
            if (!isReset) {
              if (modelsSavedTimerRef.current) clearTimeout(modelsSavedTimerRef.current)
              setSavedModels(true)
              modelsSavedTimerRef.current = setTimeout(() => setSavedModels(false), 2400)
              showToast('ok', '保存成功', 'AI 节点模型分配已保存，下次快速构建立即生效')
            } else {
              setSavedModels(false)
              showToast('ok', '已恢复默认', `全部 ${QB_MODEL_NODES.length} 个节点已恢复跟随默认模型`)
            }
          } else {
            const msg = String(data?.error || '保存失败')
            setErr(msg)
            showToast('err', '保存失败', msg)
          }
        } catch (e) {
          const msg = e?.message || '保存失败'
          setErr(msg)
          showToast('err', '保存失败', msg)
        } finally {
          setSavingScope('')
        }
      }

      const saveStock = async () => {
        setSavingScope('stock')
        setErr('')
        try {
          const nextPexels = pexelsKey.trim()
          const nextPixabay = pixabayKey.trim()
          const { data } = await api('/digital-human-studio/quick-build/model-routing', {
            method: 'POST',
            body: JSON.stringify({
              pexelsApiKey: nextPexels,
              pixabayApiKey: nextPixabay,
            }),
          })
          if (data && data.success) {
            const confirmedPexels = String(data.stockKeys?.pexelsApiKey || '')
            const confirmedPixabay = String(data.stockKeys?.pixabayApiKey || '')
            setPexelsKey(confirmedPexels)
            setPixabayKey(confirmedPixabay)
            setSavedStockKeys({ pexels: confirmedPexels, pixabay: confirmedPixabay })
            if (stockSavedTimerRef.current) clearTimeout(stockSavedTimerRef.current)
            setSavedStock(true)
            stockSavedTimerRef.current = setTimeout(() => setSavedStock(false), 2400)
            showToast('ok', '素材源配置已保存', '免费素材库 Key 已更新，下次剪辑补位自动生效')
          } else {
            const msg = String(data?.error || '保存素材源配置失败')
            setErr(msg)
            showToast('err', '保存失败', msg)
          }
        } catch (e) {
          const msg = e?.message || '保存素材源配置失败'
          setErr(msg)
          showToast('err', '保存失败', msg)
        } finally {
          setSavingScope('')
        }
      }

      const busy = Boolean(savingScope)
      const customCount = QB_MODEL_NODES.filter((n) => Boolean(String(routing[n.key] || '').trim())).length
      const modelsDirty = QB_MODEL_NODES.some((n) => String(routing[n.key] || '').trim() !== String(savedRouting[n.key] || '').trim())
      const stockDirty = pexelsKey.trim() !== savedStockKeys.pexels || pixabayKey.trim() !== savedStockKeys.pixabay
      const configuredStockList = [
        savedStockKeys.pexels ? 'Pexels' : '',
        savedStockKeys.pixabay ? 'Pixabay' : '',
      ].filter(Boolean)

      const selectStyle = consoleInputStyle({ width: '100%', height: 32, padding: '0 8px', fontSize: 12, fontFamily: mono })
      const cardBase = {
        display: 'grid', gap: 10, padding: 14, borderRadius: 12,
        background: C.bg1, border: `1px solid ${C.border}`,
      }
      const hintStyle = { fontSize: 12, color: C.text3, lineHeight: 1.6 }
      const savedBtnStyle = {
        background: C.ok,
        color: '#06150e',
        border: 'none',
        transition: 'background 0.18s ease, color 0.18s ease',
      }
      const eyeBtnStyle = {
        position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
        background: 'transparent', border: 'none', color: C.text3, cursor: 'pointer',
        fontSize: 11, padding: '2px 6px', borderRadius: 4,
      }

      const toastPalette = toast
        ? (toast.tone === 'ok'
          ? { border: 'rgba(62,207,142,0.42)', badgeBg: 'rgba(62,207,142,0.18)', badgeFg: C.ok, icon: '✓' }
          : toast.tone === 'err'
            ? { border: 'rgba(248,81,73,0.45)', badgeBg: 'rgba(248,81,73,0.18)', badgeFg: C.err, icon: '!' }
            : { border: 'rgba(110,168,255,0.42)', badgeBg: C.accentSoft, badgeFg: C.accent, icon: 'i' })
        : null

      return h('div', { style: { display: 'grid', gap: 12 } },
        toast && h('div', {
          key: toast.id,
          role: 'status',
          'aria-live': 'polite',
          style: {
            position: 'fixed', top: 20, right: 24, zIndex: 9999,
            display: 'flex', alignItems: 'flex-start', gap: 10,
            minWidth: 270, maxWidth: 400, padding: '12px 14px', borderRadius: 12,
            background: 'rgba(20, 24, 31, 0.96)', backdropFilter: 'blur(12px)',
            border: `1px solid ${toastPalette.border}`,
            boxShadow: '0 12px 32px rgba(0,0,0,0.48)',
            animation: 'xcToastIn 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
          },
        },
          h('span', {
            style: {
              width: 22, height: 22, borderRadius: 999, flexShrink: 0, marginTop: 1,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 12, fontWeight: 700,
              background: toastPalette.badgeBg, color: toastPalette.badgeFg,
            },
          }, toastPalette.icon),
          h('div', { style: { flex: 1, minWidth: 0, display: 'grid', gap: 2 } },
            h('div', { style: { fontSize: 13, fontWeight: 600, color: C.text, lineHeight: 1.4 } }, toast.title),
            toast.detail && h('div', { style: { fontSize: 12, color: C.text2, lineHeight: 1.45 } }, toast.detail),
          ),
          h('button', {
            type: 'button',
            'aria-label': '关闭提示',
            onClick: () => setToast(null),
            style: {
              background: 'transparent', border: 'none', color: C.text3,
              cursor: 'pointer', fontSize: 15, lineHeight: 1, padding: '2px 4px', flexShrink: 0,
            },
          }, '×'),
        ),
        h('div', { style: cardBase },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' } },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
              h('strong', { style: { fontSize: 13 } }, '快速构建 AI 节点模型分配'),
              h(Pill, { tone: customCount > 0 ? 'info' : 'ok' },
                customCount > 0 ? `已自定义 ${customCount}/${QB_MODEL_NODES.length} 节点` : `全部跟随默认（${defaultModel || '自动'}）`),
              modelsDirty && h(Pill, { tone: 'warn' }, '有未保存更改'),
            ),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
              h(Btn, { disabled: loading || refreshing || busy, onClick: () => void load(true) },
                refreshing ? '刷新中…' : `刷新模型${models.length ? `（${models.length}）` : ''}`),
              h(Btn, {
                disabled: busy || loading || refreshing || (customCount === 0 && !modelsDirty),
                onClick: () => {
                  setRouting({})
                  void saveModels({}, true)
                },
              }, savingScope === 'reset' ? '恢复中…' : '恢复自动默认'),
              h(Btn, {
                primary: true,
                disabled: busy || loading || refreshing,
                onClick: () => void saveModels(routing, false),
                style: savedModels ? { ...savedBtnStyle, minWidth: 88 } : { minWidth: 88, transition: 'background 0.18s ease, color 0.18s ease' },
              }, savingScope === 'models' ? '保存中…' : (savedModels ? '✓ 已保存' : '保存配置')),
            ),
          ),
          h('div', { style: hintStyle },
            `可为快速构建里的 ${QB_MODEL_NODES.length} 个 AI 节点分别指定调用模型（文本模型同步自「设置 → 模型」，生图模型同步自小葱 API 生图渠道）；留空则自动跟随默认模型。`),
          err && h('div', {
            role: 'alert',
            style: {
              fontSize: 12, color: C.err, padding: '8px 10px', borderRadius: 8,
              background: 'rgba(248,81,73,0.1)', border: '1px solid rgba(248,81,73,0.28)',
            },
          }, err),
          loading
            ? h('div', { style: hintStyle }, '正在读取可用模型列表…')
            : h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 10 } },
                QB_MODEL_NODES.map((node) => {
                  const isImg = node.kind === 'image'
                  const pool = isImg ? imageModels : models
                  const cur = String(routing[node.key] || '')
                  const opts = cur && !pool.includes(cur) ? [cur, ...pool] : pool
                  return h('div', {
                    key: node.key,
                    style: {
                      display: 'grid', gap: 6,
                      padding: '10px 12px', borderRadius: 10, background: C.bg2, border: `1px solid ${C.border}`,
                    },
                  },
                    h('div', { style: { display: 'grid', gap: 2 } },
                      h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
                        h('span', { style: { fontSize: 12.5, fontWeight: 600, color: C.text } }, node.label),
                        isImg && h(Pill, { tone: imageModels.length ? 'info' : 'warn' }, imageModels.length ? `${imageModels.length} 个生图模型` : '未检测到生图模型'),
                      ),
                      h('span', { style: { fontSize: 11, color: C.text2 } }, node.desc),
                    ),
                    h('select', {
                      value: cur,
                      onChange: (e) => {
                        setSavedModels(false)
                        setRouting((prev) => ({ ...prev, [node.key]: e.target.value }))
                      },
                      style: selectStyle,
                    },
                      h('option', { value: '' }, isImg
                        ? (imageModels[0] ? `自动（首选生图：${imageModels[0]}）` : '自动（暂未检测到生图模型）')
                        : `自动（跟随默认：${defaultModel || '系统推荐'}）`),
                      opts.map((m) => h('option', { key: m, value: m }, m)),
                    ),
                    isImg && !imageModels.length && imageModelsNote && h('span', { style: { fontSize: 11, color: C.warn } }, imageModelsNote),
                  )
                }),
              ),
        ),
        h('div', { style: cardBase },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' } },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
              h('strong', { style: { fontSize: 13 } }, '免费在线素材库 Key（选填）'),
              h(Pill, { tone: configuredStockList.length > 0 ? 'ok' : 'mute' },
                configuredStockList.length > 0 ? `已配置 ${configuredStockList.join(' + ')}` : '未配置（仅使用 Openverse）'),
              stockDirty && h(Pill, { tone: 'warn' }, '有未保存更改'),
            ),
            h(Btn, {
              primary: true,
              disabled: busy || loading,
              onClick: () => void saveStock(),
              style: savedStock ? { ...savedBtnStyle, minWidth: 120 } : { minWidth: 120, transition: 'background 0.18s ease, color 0.18s ease' },
            }, savingScope === 'stock' ? '保存中…' : (savedStock ? '✓ 已保存' : '保存素材源配置')),
          ),
          h('div', { style: hintStyle },
            '严格遵循「本地素材优先 → 免费图库 API 其次」，不使用付费 AI 生图。不填 Key 也可零成本使用 Openverse 免费商用图库；填写 Pexels / Pixabay 免费 Key 后可额外检索 1080P 免费实拍视频空镜。'),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 } },
            h(Field, { label: 'Pexels API Key（免费）' },
              h('div', { style: { position: 'relative' } },
                h('input', {
                  type: showPexels ? 'text' : 'password',
                  value: pexelsKey,
                  placeholder: '留空则跳过 Pexels',
                  onChange: (e) => {
                    setSavedStock(false)
                    setPexelsKey(e.target.value)
                  },
                  style: consoleInputStyle({ width: '100%', paddingRight: 48, fontFamily: mono, fontSize: 12 }),
                }),
                pexelsKey && h('button', {
                  type: 'button',
                  onClick: () => setShowPexels((v) => !v),
                  style: eyeBtnStyle,
                }, showPexels ? '隐藏' : '显示'),
              ),
            ),
            h(Field, { label: 'Pixabay API Key（免费）' },
              h('div', { style: { position: 'relative' } },
                h('input', {
                  type: showPixabay ? 'text' : 'password',
                  value: pixabayKey,
                  placeholder: '留空则跳过 Pixabay',
                  onChange: (e) => {
                    setSavedStock(false)
                    setPixabayKey(e.target.value)
                  },
                  style: consoleInputStyle({ width: '100%', paddingRight: 48, fontFamily: mono, fontSize: 12 }),
                }),
                pixabayKey && h('button', {
                  type: 'button',
                  onClick: () => setShowPixabay((v) => !v),
                  style: eyeBtnStyle,
                }, showPixabay ? '隐藏' : '显示'),
              ),
            ),
          ),
        ),
      )
    }


    function ConsoleBody() {
      const s = useConsoleState()
      const [tab, setTab] = useState(() => {
        try {
          const flag = sessionStorage.getItem('xcOpenSetupTab')
          if (flag === 'env') {
            sessionStorage.removeItem('xcOpenSetupTab')
            return 'env'
          }
          if (flag === '1') {
            sessionStorage.removeItem('xcOpenSetupTab')
            return 'models'
          }
        } catch {}
        return 'models'
      })
      const [setupBlockingCount, setSetupBlockingCount] = useState(0)
      const [advSettingsOpen, setAdvSettingsOpen] = useState(true)
      const [capsOpen, setCapsOpen] = useState(false)

      // 响应工作台「设置」或启动弹窗「前往安装环境」事件
      useEffect(() => {
        const onOpenSetup = () => {
          try { sessionStorage.removeItem('xcOpenSetupTab') } catch {}
          setTab('models')
        }
        window.addEventListener('xiaocong:open-setup', onOpenSetup)
        return () => window.removeEventListener('xiaocong:open-setup', onOpenSetup)
      }, [])

      // 首次进入：环境缺必须项时自动落到「环境检测」页，并标红提醒
      useEffect(() => {
        let stop = false
        ;(async () => {
          try {
            const { data: d } = await api('/digital-human-studio/setup/status')
            if (stop || !d || !d.success) return
            const blocking = Array.isArray(d.blockingMissing) ? d.blockingMissing.length : 0
            setSetupBlockingCount(blocking)
            if (d.ready) return
            try {
              if (sessionStorage.getItem('xcSetupJumped') === '1') return
              sessionStorage.setItem('xcSetupJumped', '1')
            } catch {}
            setTab('env')
          } catch {}
        })()
        return () => { stop = true }
      }, [])

      const vcOnline = !!(s.xiaocongcut && (s.xiaocongcut.online || s.xiaocongcut.reachable))
      const vcTone = s.xiaocongcut ? (s.xiaocongcut.online ? 'ok' : 'err') : 'mute'
      const startCmd = s.xiaocongcut && s.xiaocongcut.start && s.xiaocongcut.start.start_command
      const cardBase = {
        display: 'grid', gap: 10, padding: 14, borderRadius: 12,
        background: C.bg1, border: `1px solid ${C.border}`,
      }
      const hintStyle = { fontSize: 12, color: C.text3, lineHeight: 1.6 }

      const canvasPresets = [
        { label: '9:16 竖屏', w: 1080, h: 1920 },
        { label: '16:9 横屏', w: 1920, h: 1080 },
        { label: '3:4 小红书', w: 1080, h: 1440 },
        { label: '1:1 方形', w: 1080, h: 1080 },
      ]

      const tabs = [
        { id: 'models', label: '模型与素材' },
        {
          id: 'env',
          label: '环境检测',
          badge: setupBlockingCount > 0 ? `缺 ${setupBlockingCount} 项` : '',
          tone: setupBlockingCount > 0 ? 'err' : undefined,
        },
        { id: 'settings', label: '基础设置' },
      ]

      const panelModels = h(QuickBuildModelRoutingPanel)

      const panelEnv = h('div', { style: { display: 'grid', gap: 12 } },
        h('div', { style: cardBase },
          h('strong', { style: { fontSize: 13 } }, t('engineTitle')),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } },
            h(Pill, { tone: vcTone }, s.xiaocongcut?.online ? t('vcOnline') : (s.xiaocongcut ? t('vcOffline') : t('loading'))),
            h(Btn, { primary: !vcOnline, onClick: s.startEngine, disabled: s.busy || vcOnline }, t('startEngine')),
            h(Btn, { onClick: s.stopEngine, disabled: s.busy || !vcOnline }, t('stopEngine')),
            !vcOnline && h(Btn, { onClick: s.installEngine, disabled: s.busy }, t('installEngine')),
            startCmd && h(Btn, { onClick: s.copyStart }, t('copyStart')),
          ),
          h('div', { style: hintStyle }, t('engineHint')),
          s.installMsg && h('div', { style: { fontSize: 12, color: C.text2, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } },
            s.installMsg),
          startCmd && h('code', {
            style: {
              display: 'block', padding: 10, borderRadius: 8,
              background: C.bg2, color: C.text, fontFamily: mono, fontSize: 12,
              whiteSpace: 'pre-wrap', wordBreak: 'break-all',
            },
          }, startCmd),
        ),
        h(SetupPanel, {
          onStatus: (d) => {
            if (d && Array.isArray(d.blockingMissing)) setSetupBlockingCount(d.blockingMissing.length)
          },
        }),
      )

      const panelSettings = h('div', { style: { display: 'grid', gap: 12 } },
        h('div', { style: cardBase },
          h('strong', { style: { fontSize: 13 } }, '默认画布尺寸'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            canvasPresets.map((p) => {
              const active = Number(s.width) === p.w && Number(s.height) === p.h
              return h(Btn, {
                key: p.label,
                onClick: () => { s.setWidth(p.w); s.setHeight(p.h) },
                style: active ? { borderColor: C.accent, color: C.accent, background: C.accentSoft } : undefined,
              }, `${p.label}（${p.w}×${p.h}）`)
            }),
          ),
          h('div', { style: { display: 'flex', gap: 10, flexWrap: 'wrap' } },
            h(Field, { label: t('width') },
              h('input', {
                type: 'number', value: s.width,
                onChange: (e) => s.setWidth(Number(e.target.value) || 1080),
                style: consoleInputStyle({ width: 112 }),
              }),
            ),
            h(Field, { label: t('height') },
              h('input', {
                type: 'number', value: s.height,
                onChange: (e) => s.setHeight(Number(e.target.value) || 1920),
                style: consoleInputStyle({ width: 112 }),
              }),
            ),
          ),
        ),
        h('div', { style: cardBase },
          h('div', {
            style: { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' },
            onClick: () => setAdvSettingsOpen((v) => !v),
          },
            h('strong', { style: { fontSize: 13 } }, '高级设置（服务地址与剪映目录）'),
            h('span', { style: { fontSize: 11, color: C.text3 } }, advSettingsOpen ? '· 收起' : '· 展开'),
          ),
          advSettingsOpen && h('div', { style: { display: 'grid', gap: 10, paddingTop: 4 } },
            h(Field, { label: t('baseUrl') },
              h('div', { style: { display: 'flex', gap: 8 } },
                h('input', {
                  value: s.baseUrl,
                  onChange: (e) => s.setBaseUrl(e.target.value),
                  style: consoleInputStyle({ flex: 1, fontFamily: mono, fontSize: 12 }),
                }),
                h(Btn, { onClick: s.saveBaseUrl, disabled: s.busy }, t('saveCfg')),
              ),
            ),
            h(Field, { label: t('folder') },
              h('div', { style: { display: 'flex', gap: 8 } },
                h('input', {
                  value: s.folder,
                  onChange: (e) => s.setFolder(e.target.value),
                  placeholder: t('folderPlaceholder'),
                  style: consoleInputStyle({ flex: 1, fontFamily: mono, fontSize: 12 }),
                }),
                h(Btn, { primary: true, onClick: s.scanDrafts, disabled: s.busy },
                  s.busy ? t('busy') : t('scan')),
              ),
            ),
          ),
        ),
        h('div', { style: cardBase },
          h('div', {
            style: { display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' },
            onClick: () => setCapsOpen((v) => !v),
          },
            h('strong', { style: { fontSize: 13 } }, '能力与接口清单（原子工具箱 / 模板 / 技能 / 数字人）'),
            h('span', { style: { fontSize: 11, color: C.text3 } }, capsOpen ? '· 收起' : '· 展开'),
          ),
          capsOpen && h('div', { style: { paddingTop: 6 } },
            h(CapabilitiesPanel),
          ),
        ),
      )

      const panel = tab === 'models' ? panelModels
        : tab === 'env' ? panelEnv
          : panelSettings

      return h('div', {
        style: {
          height: '100%',
          display: 'flex', flexDirection: 'column',
          background: C.bg0, color: C.text, fontFamily: font,
          paddingTop: 'var(--dsh-frame-top-clearance, 0px)',
          boxSizing: 'border-box', overflow: 'auto',
        },
        'data-dsh-plugin': 'digital-human-studio',
        'data-dsh-surface': 'main-panel',
      },
        h('header', {
          style: {
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '12px 20px', borderBottom: `1px solid ${C.border}`,
            background: C.bg1, flexShrink: 0, flexWrap: 'wrap',
          },
          'data-dsh-part': 'topbar',
        },
          h(Btn, {
            onClick: () => window.dispatchEvent(new CustomEvent('xiaocong:open-workbench')),
            style: { marginRight: 2 },
          }, '← 返回工作台'),
          h('div', {
            style: {
              width: 32, height: 32, borderRadius: 8, display: 'grid', placeItems: 'center',
              background: C.accentSoft, color: C.accent, fontWeight: 700,
            },
          }, '设'),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 } },
            h('strong', { style: { fontSize: 14 } }, t('title')),
            h('span', { style: { fontSize: 12, color: C.text2 } }, t('subtitle')),
          ),
          h('div', { style: { flex: 1 } }),
          h(Pill, { tone: vcTone },
            `${t('xiaocongcut')} · ${s.xiaocongcut?.online ? t('vcOnline') : (s.xiaocongcut ? t('vcOffline') : t('loading'))}`),
          !vcOnline && h(Btn, { onClick: s.startEngine, disabled: s.busy }, t('startEngine')),
          h(Btn, { onClick: () => s.refresh(), disabled: s.busy }, t('refresh')),
        ),

        h(TabBar, { active: tab, onChange: setTab, items: tabs }),

        h('div', {
          style: { padding: 18, display: 'grid', gap: 12, maxWidth: 980, width: '100%', boxSizing: 'border-box' },
          'data-dsh-part': 'workbench',
        },
          panel,
        ),
      )
    }

    function StudioPage() {
      return h(ConsoleBody)
    }

export function applyDigitalHumanStudioSettings(ctx: any) {
  try {
    ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'digital-human-studio: dicts')
    const bound = ctx.locale.bind(NS)
    setT(bound)

    ctx.slots.inject('main', () => ctx.slots.register({
      name: 'main',
      key: PANEL_ID,
      locale: NS,
    }, StudioPage))
  } catch (e) {
    console.error('[digital-human-studio] apply failed:', e)
  }
}
