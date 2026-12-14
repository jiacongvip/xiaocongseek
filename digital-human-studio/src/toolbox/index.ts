import { configureToolboxRuntime, registerTool } from './registry.js'
import { assetManageTool } from './tools/asset-manage.js'
import { audioMixTool } from './tools/audio-mix.js'
import { audioSfxTool } from './tools/audio-sfx.js'
import { audioTtsTool } from './tools/audio-tts.js'
import { avatarCloneTool } from './tools/avatar-clone.js'
import { avatarSpeakTool } from './tools/avatar-speak.js'
import { imageCoverTool } from './tools/image-cover.js'
import { imageGenerateTool } from './tools/image-generate.js'
import { renderCodeAnimTool } from './tools/render-code-anim.js'
import { renderQuickEditTool } from './tools/render-quick-edit.js'
import { renderStyledTextTool } from './tools/render-styled-text.js'
import { renderSubtitleTool } from './tools/render-subtitle.js'
import { researchCrawlTool } from './tools/research-crawl.js'
import { researchHotTool } from './tools/research-hot.js'
import { videoAnalyzeTool } from './tools/video-analyze.js'
import { videoExtractFrameTool } from './tools/video-extract-frame.js'
import { videoProbeTool } from './tools/video-probe.js'
import { videoQcTool } from './tools/video-qc.js'
import { videoTranscribeTool } from './tools/video-transcribe.js'
import type { ToolboxRuntimeContext } from './types.js'

export * from './types.js'
export * from './utils.js'
export * from './logger.js'
export * from './registry.js'
export * from './routes.js'
export { videoProbeTool, type VideoProbeInput, type VideoProbeOutput } from './tools/video-probe.js'
export {
  videoExtractFrameTool,
  type VideoExtractFrameInput,
  type VideoExtractFrameOutput,
} from './tools/video-extract-frame.js'
export { videoAnalyzeTool, type VideoAnalyzeInput, type VideoAnalyzeOutput } from './tools/video-analyze.js'
export {
  videoTranscribeTool,
  type VideoTranscribeInput,
  type VideoTranscribeOutput,
  type TranscriptSegment,
} from './tools/video-transcribe.js'
export {
  videoQcTool,
  type VideoQcInput,
  type VideoQcOutput,
  type VideoQcCheckItem,
} from './tools/video-qc.js'
export {
  audioMixTool,
  type AudioMixMode,
  type AudioMixInput,
  type AudioMixOutput,
} from './tools/audio-mix.js'
export { audioTtsTool, type AudioTtsInput, type AudioTtsOutput } from './tools/audio-tts.js'
export {
  audioSfxTool,
  type AudioSfxAction,
  type AudioSfxInput,
  type AudioSfxOutput,
} from './tools/audio-sfx.js'
export { imageCoverTool, type ImageCoverInput, type ImageCoverOutput } from './tools/image-cover.js'
export {
  imageGenerateTool,
  type ImageGenerateInput,
  type ImageGenerateOutput,
} from './tools/image-generate.js'
export {
  avatarSpeakTool,
  type AvatarSpeakInput,
  type AvatarSpeakOutput,
} from './tools/avatar-speak.js'
export {
  avatarCloneTool,
  type AvatarCloneKind,
  type AvatarCloneInput,
  type AvatarCloneOutput,
} from './tools/avatar-clone.js'
export {
  renderQuickEditTool,
  type RenderQuickEditAction,
  type RenderQuickEditInput,
  type RenderQuickEditOutput,
} from './tools/render-quick-edit.js'
export {
  renderCodeAnimTool,
  type RenderCodeAnimAction,
  type RenderCodeAnimInput,
  type RenderCodeAnimOutput,
} from './tools/render-code-anim.js'
export {
  renderStyledTextTool,
  type RenderStyledTextAction,
  type RenderStyledTextInput,
  type RenderStyledTextOutput,
} from './tools/render-styled-text.js'
export {
  renderSubtitleTool,
  type RenderSubtitleAction,
  type RenderSubtitleInput,
  type RenderSubtitleOutput,
  type SubtitleTimeRange,
} from './tools/render-subtitle.js'
export {
  researchHotTool,
  type ResearchHotAction,
  type ResearchHotInput,
  type ResearchHotOutput,
} from './tools/research-hot.js'
export {
  researchCrawlTool,
  type ResearchCrawlAction,
  type ResearchCrawlInput,
  type ResearchCrawlOutput,
} from './tools/research-crawl.js'
export {
  assetManageTool,
  type AssetManageAction,
  type AssetManageInput,
  type AssetManageOutput,
} from './tools/asset-manage.js'

let initialized = false

/**
 * 初始化统一原子工具层（幂等）。
 * 宿主插件启动时传入运行时依赖，注册全量 19 把商用原子工具。
 */
export function initToolbox(runtime?: Partial<ToolboxRuntimeContext>): void {
  if (runtime) {
    configureToolboxRuntime(runtime)
  }
  if (initialized) return
  registerTool(videoProbeTool)
  registerTool(videoExtractFrameTool)
  registerTool(videoTranscribeTool)
  registerTool(videoAnalyzeTool)
  registerTool(videoQcTool)
  registerTool(audioMixTool)
  registerTool(audioTtsTool)
  registerTool(audioSfxTool)
  registerTool(imageCoverTool)
  registerTool(imageGenerateTool)
  registerTool(avatarSpeakTool)
  registerTool(avatarCloneTool)
  registerTool(renderQuickEditTool)
  registerTool(renderCodeAnimTool)
  registerTool(renderStyledTextTool)
  registerTool(renderSubtitleTool)
  registerTool(researchHotTool)
  registerTool(researchCrawlTool)
  registerTool(assetManageTool)
  initialized = true
}
