import React from 'react';
import {
  Sliders,
  Volume2,
  VolumeX,
  Scissors,
  Merge,
  Sparkles,
  Download,
  Save,
  SplitSquareVertical,
} from 'lucide-react';
import {
  AspectRatio,
  FancyAnimation,
  LutPreset,
  ProjectData,
  SubtitleStylePreset,
  TimelineClip,
  TransitionType,
} from '../types/editor';
import { BGM_PRESETS, SFX_PRESETS } from '../utils/audioEngine';
import { computeProjectDuration, defaultEffects, defaultTransform } from '../utils/timelineMath';

interface InspectorPanelProps {
  project: ProjectData;
  selectedClip: TimelineClip | null;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>, commit?: boolean) => void;
  onUpdateProjectMeta: (patch: Partial<ProjectData>) => void;
  onSplitSubtitle: (clipId: string) => void;
  onMergeSubtitle: (clipId: string) => void;
  onDetachAudioFromVideo: (clipId: string) => void;
  onSaveProject: () => void;
  onOpenExportModal: () => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  project,
  selectedClip,
  onUpdateClip,
  onUpdateProjectMeta,
  onSplitSubtitle,
  onMergeSubtitle,
  onDetachAudioFromVideo,
  onSaveProject,
  onOpenExportModal,
}) => {
  const totalDuration = computeProjectDuration(project.clips);

  if (!selectedClip) {
    return (
      <aside aria-label="工程检查器" className="w-[310px] shrink-0 bg-[#16181D] border-l border-[#272B33] flex flex-col h-full overflow-y-auto select-none">
        <div className="px-3.5 py-2.5 border-b border-[#242830] flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[#00C4CC]" />
          <h2 className="text-xs font-semibold text-white">工程属性</h2>
        </div>

        <div className="p-3.5 space-y-4 text-xs">
          <div className="space-y-1.5">
            <label className="text-[11px] text-[#9CA3AF] block">工程名称</label>
            <input
              type="text"
              value={project.name}
              aria-label="工程名称"
              onChange={(e) => onUpdateProjectMeta({ name: e.target.value })}
              className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#00C4CC]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] text-[#9CA3AF] block">画幅比例</label>
            <div className="grid grid-cols-4 gap-1.5">
              {(['16:9', '9:16', '1:1', '4:3'] as AspectRatio[]).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => onUpdateProjectMeta({ aspectRatio: ratio })}
                  className={`py-1.5 rounded text-[11px] font-mono-tabular border transition-colors ${
                    project.aspectRatio === ratio
                      ? 'bg-[#00C4CC]/15 border-[#00C4CC] text-[#00C4CC] font-semibold'
                      : 'bg-[#1C1F26] border-[#2A2E38] text-[#D1D5DB] hover:border-[#3E4554]'
                  }`}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <label className="text-[11px] text-[#9CA3AF] block">帧率 (FPS)</label>
              <select
                value={project.fps}
                aria-label="工程帧率"
                onChange={(e) => onUpdateProjectMeta({ fps: Number(e.target.value) as 24 | 30 | 60 })}
                className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-[#00C4CC]"
              >
                <option value={24}>24 fps</option>
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] text-[#9CA3AF] block">工程分辨率</label>
              <select
                value={project.resolution}
                aria-label="工程分辨率"
                onChange={(e) => onUpdateProjectMeta({ resolution: e.target.value as '720p' | '1080p' | '4K' })}
                className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-[#00C4CC]"
              >
                <option value="720p">720p HD</option>
                <option value="1080p">1080p FHD</option>
                <option value="4K">4K UHD</option>
              </select>
            </div>
          </div>

          <div className="p-3 rounded bg-[#1B1E25] border border-[#272B33] space-y-1.5 text-[11px] text-[#9CA3AF]">
            <div className="flex justify-between">
              <span>时间线总时长</span>
              <span className="font-mono-tabular text-white">{totalDuration.toFixed(2)}s</span>
            </div>
            <div className="flex justify-between">
              <span>轨道片段总数</span>
              <span className="font-mono-tabular text-white">{project.clips.length}</span>
            </div>
            <div className="flex justify-between">
              <span>素材库资源数</span>
              <span className="font-mono-tabular text-white">{project.mediaAssets.length}</span>
            </div>
          </div>

          <div className="pt-2 space-y-2">
            <button
              type="button"
              onClick={onSaveProject}
              className="w-full py-2 rounded bg-[#23262F] hover:bg-[#2E323E] text-white font-medium flex items-center justify-center gap-1.5 border border-[#323743]"
            >
              <Save className="w-3.5 h-3.5" />
              <span>立即保存工程</span>
            </button>
            <button
              type="button"
              onClick={onOpenExportModal}
              className="w-full py-2 rounded bg-[#00C4CC] hover:bg-[#00D6DF] text-[#090A0C] font-semibold flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>导出成片视频</span>
            </button>
          </div>
        </div>
      </aside>
    );
  }

  const tf = selectedClip.transform ?? defaultTransform();
  const fx = selectedClip.effects ?? defaultEffects();

  return (
    <aside aria-label="片段属性检查器" className="w-[310px] shrink-0 bg-[#16181D] border-l border-[#272B33] flex flex-col h-full overflow-y-auto select-none">
      <div className="px-3.5 py-2.5 border-b border-[#242830] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sliders className="w-4 h-4 text-[#00C4CC] shrink-0" />
          <h2 className="text-xs font-semibold text-white truncate">{selectedClip.name}</h2>
        </div>
        <span className="text-[10px] text-[#8B92A0] shrink-0">
          {selectedClip.kind === 'video'
            ? '视频片段'
            : selectedClip.kind === 'image'
              ? '图片片段'
              : selectedClip.kind === 'subtitle'
                ? '字幕'
                : selectedClip.kind === 'fancyText'
                  ? '花字/包装'
                  : selectedClip.kind === 'bgm'
                    ? 'BGM'
                    : selectedClip.kind === 'sfx'
                      ? '音效'
                      : '口播'}
        </span>
      </div>

      <div className="p-3.5 space-y-4 text-xs">
        {/* VIDEO / IMAGE INSPECTOR */}
        {(selectedClip.kind === 'video' || selectedClip.kind === 'image') && (
          <>
            {/* Speed & Trim */}
            <section className="space-y-2.5 pb-3 border-b border-[#242830]">
              <h3 className="text-[11px] font-semibold text-[#D1D5DB]">变速与裁切</h3>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                  <span>播放速度</span>
                  <span className="font-mono-tabular text-white">{selectedClip.speed.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  aria-label="播放速度"
                  min={0.25}
                  max={4}
                  step={0.25}
                  value={selectedClip.speed}
                  onChange={(e) => {
                    const nextSpeed = parseFloat(e.target.value);
                    const sourceSpan = selectedClip.sourceOut - selectedClip.sourceIn;
                    const nextDur = Math.max(0.3, Math.round((sourceSpan / nextSpeed) * 100) / 100);
                    onUpdateClip(selectedClip.id, { speed: nextSpeed, duration: nextDur }, true);
                  }}
                  className="studio-slider w-full"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-[#8B92A0] block mb-1">素材入点 (s)</label>
                  <input
                    type="number"
                    step={0.1}
                    min={0}
                    max={Math.max(0, selectedClip.sourceOut - 0.3)}
                    value={Number(selectedClip.sourceIn.toFixed(2))}
                    onChange={(e) => {
                      const v = Math.max(0, parseFloat(e.target.value) || 0);
                      const dur = Math.max(0.3, (selectedClip.sourceOut - v) / selectedClip.speed);
                      onUpdateClip(selectedClip.id, { sourceIn: v, duration: dur }, true);
                    }}
                    className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2 py-1 text-xs font-mono-tabular text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[#8B92A0] block mb-1">片段时长 (s)</label>
                  <input
                    type="number"
                    step={0.1}
                    min={0.3}
                    max={120}
                    value={Number(selectedClip.duration.toFixed(2))}
                    onChange={(e) => {
                      const dur = Math.max(0.3, parseFloat(e.target.value) || 1);
                      onUpdateClip(
                        selectedClip.id,
                        { duration: dur, sourceOut: selectedClip.sourceIn + dur * selectedClip.speed },
                        true
                      );
                    }}
                    className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2 py-1 text-xs font-mono-tabular text-white"
                  />
                </div>
              </div>
            </section>

            {/* Volume & Detach Audio */}
            {selectedClip.kind === 'video' && (
              <section className="space-y-2.5 pb-3 border-b border-[#242830]">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold text-[#D1D5DB]">原声音频</h3>
                  <button
                    type="button"
                    onClick={() => onUpdateClip(selectedClip.id, { muted: !selectedClip.muted }, true)}
                    className={`px-2 py-0.5 rounded text-[11px] flex items-center gap-1 ${
                      selectedClip.muted ? 'bg-[#3A2024] text-[#FCA5A5]' : 'bg-[#23262F] text-[#D1D5DB]'
                    }`}
                  >
                    {selectedClip.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                    <span>{selectedClip.muted ? '已静音' : '开启'}</span>
                  </button>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                    <span>音量增益</span>
                    <span className="font-mono-tabular text-white">{selectedClip.volume}%</span>
                  </div>
                  <input
                    type="range"
                    aria-label="原声音量"
                    min={0}
                    max={200}
                    value={selectedClip.volume}
                    onChange={(e) => onUpdateClip(selectedClip.id, { volume: Number(e.target.value) }, false)}
                    className="studio-slider w-full"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onDetachAudioFromVideo(selectedClip.id)}
                  className="w-full py-1.5 rounded bg-[#23262F] hover:bg-[#2D323E] border border-[#323743] text-[11px] text-[#E5E7EB] flex items-center justify-center gap-1.5"
                >
                  <SplitSquareVertical className="w-3.5 h-3.5 text-[#00C4CC]" />
                  <span>分离原声到口播轨</span>
                </button>
              </section>
            )}

            {/* Transform & Crop */}
            <section className="space-y-2.5 pb-3 border-b border-[#242830]">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold text-[#D1D5DB]">画面变换与裁剪</h3>
                <button
                  type="button"
                  onClick={() => onUpdateClip(selectedClip.id, { transform: defaultTransform() }, true)}
                  className="text-[10px] text-[#00C4CC] hover:underline"
                >
                  重置
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-[#8B92A0] block">缩放 ({tf.scale}%)</label>
                  <input
                    type="range"
                    min={20}
                    max={250}
                    value={tf.scale}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, { transform: { ...tf, scale: Number(e.target.value) } }, false)
                    }
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[#8B92A0] block">旋转 ({tf.rotation}°)</label>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={tf.rotation}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, { transform: { ...tf, rotation: Number(e.target.value) } }, false)
                    }
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[#8B92A0] block">位置 X ({tf.x}%)</label>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    value={tf.x}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, { transform: { ...tf, x: Number(e.target.value) } }, false)
                    }
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[#8B92A0] block">位置 Y ({tf.y}%)</label>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    value={tf.y}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, { transform: { ...tf, y: Number(e.target.value) } }, false)
                    }
                    className="studio-slider w-full"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="text-[10px] text-[#8B92A0] block">上裁剪 ({tf.crop.top}%)</label>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    value={tf.crop.top}
                    onChange={(e) =>
                      onUpdateClip(
                        selectedClip.id,
                        { transform: { ...tf, crop: { ...tf.crop, top: Number(e.target.value) } } },
                        false
                      )
                    }
                    className="studio-slider w-full"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[#8B92A0] block">下裁剪 ({tf.crop.bottom}%)</label>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    value={tf.crop.bottom}
                    onChange={(e) =>
                      onUpdateClip(
                        selectedClip.id,
                        { transform: { ...tf, crop: { ...tf.crop, bottom: Number(e.target.value) } } },
                        false
                      )
                    }
                    className="studio-slider w-full"
                  />
                </div>
              </div>
            </section>

            {/* Heavy Effects: LUT, Chroma Key, Face Avoid */}
            <section className="space-y-2.5 pb-3 border-b border-[#242830]">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold text-[#D1D5DB]">重效果参数</h3>
                <span className="text-[10px] text-[#FCD34D] flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  近似预览
                </span>
              </div>
              <p className="text-[10px] text-[#FCD34D] bg-[#231F16] border border-[#5C4318] rounded px-2 py-1">
                实时为近似，最终以渲染为准
              </p>

              <div className="space-y-1.5">
                <label className="text-[10px] text-[#8B92A0] block">LUT 调色预设</label>
                <select
                  value={fx.lutPreset}
                  aria-label="LUT 调色预设"
                  onChange={(e) =>
                    onUpdateClip(
                      selectedClip.id,
                      { effects: { ...fx, lutPreset: e.target.value as LutPreset } },
                      true
                    )
                  }
                  className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2 py-1 text-xs text-white"
                >
                  <option value="none">无 LUT（原片）</option>
                  <option value="cinematic">电影清冷 Cinematic</option>
                  <option value="tealOrange">青橙大片 Teal & Orange</option>
                  <option value="warmFilm">暖阳胶片 Warm Film</option>
                  <option value="mono">黑白纪实 Mono</option>
                </select>
                {fx.lutPreset !== 'none' && (
                  <input
                    type="range"
                    aria-label="LUT 强度"
                    min={0}
                    max={100}
                    value={fx.lutIntensity}
                    onChange={(e) =>
                      onUpdateClip(
                        selectedClip.id,
                        { effects: { ...fx, lutIntensity: Number(e.target.value) } },
                        false
                      )
                    }
                    className="studio-slider w-full"
                  />
                )}
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-[#D1D5DB]">色度抠像 (绿幕/蓝幕)</span>
                <input
                  type="checkbox"
                  checked={fx.chromaKey.enabled}
                  aria-label="启用色度抠像"
                  onChange={(e) =>
                    onUpdateClip(
                      selectedClip.id,
                      { effects: { ...fx, chromaKey: { ...fx.chromaKey, enabled: e.target.checked } } },
                      true
                    )
                  }
                  className="accent-[#00C4CC]"
                />
              </div>
              {fx.chromaKey.enabled && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-[#8B92A0] block">抠像取色</label>
                    <input
                      type="color"
                      value={fx.chromaKey.color}
                      onChange={(e) =>
                        onUpdateClip(
                          selectedClip.id,
                          { effects: { ...fx, chromaKey: { ...fx.chromaKey, color: e.target.value } } },
                          true
                        )
                      }
                      className="w-full h-6 bg-transparent border border-[#2A2E38] rounded cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[#8B92A0] block">容差 ({fx.chromaKey.similarity}%)</label>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      value={fx.chromaKey.similarity}
                      onChange={(e) =>
                        onUpdateClip(
                          selectedClip.id,
                          { effects: { ...fx, chromaKey: { ...fx.chromaKey, similarity: Number(e.target.value) } } },
                          false
                        )
                      }
                      className="studio-slider w-full"
                    />
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-[#D1D5DB]">智能避脸保护区</span>
                <input
                  type="checkbox"
                  checked={fx.faceAvoid.enabled}
                  aria-label="启用避脸保护区"
                  onChange={(e) =>
                    onUpdateClip(
                      selectedClip.id,
                      { effects: { ...fx, faceAvoid: { ...fx.faceAvoid, enabled: e.target.checked } } },
                      true
                    )
                  }
                  className="accent-[#00C4CC]"
                />
              </div>
            </section>

            {/* Transition Out */}
            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold text-[#D1D5DB]">结尾转场</h3>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={selectedClip.transitionOut?.type ?? 'none'}
                  aria-label="结尾转场类型"
                  onChange={(e) =>
                    onUpdateClip(
                      selectedClip.id,
                      {
                        transitionOut: {
                          type: e.target.value as TransitionType,
                          duration: selectedClip.transitionOut?.duration ?? 0.5,
                        },
                      },
                      true
                    )
                  }
                  className="bg-[#111317] border border-[#2A2E38] rounded px-2 py-1 text-xs text-white"
                >
                  <option value="none">无转场</option>
                  <option value="crossDissolve">交叉淡化</option>
                  <option value="dipToBlack">黑场过渡</option>
                  <option value="slideLeft">左滑切入</option>
                </select>
                <input
                  type="number"
                  step={0.1}
                  min={0.2}
                  max={2}
                  value={selectedClip.transitionOut?.duration ?? 0.5}
                  onChange={(e) =>
                    onUpdateClip(
                      selectedClip.id,
                      {
                        transitionOut: {
                          type: selectedClip.transitionOut?.type ?? 'crossDissolve',
                          duration: Number(e.target.value) || 0.5,
                        },
                      },
                      true
                    )
                  }
                  className="bg-[#111317] border border-[#2A2E38] rounded px-2 py-1 text-xs font-mono-tabular text-white"
                />
              </div>
            </section>
          </>
        )}

        {/* SUBTITLE INSPECTOR */}
        {selectedClip.kind === 'subtitle' && (
          <div className="space-y-3.5">
            <div>
              <label className="text-[11px] text-[#9CA3AF] block mb-1">字幕内容</label>
              <textarea
                rows={3}
                value={selectedClip.text ?? ''}
                aria-label="字幕内容编辑"
                onChange={(e) =>
                  onUpdateClip(
                    selectedClip.id,
                    { text: e.target.value, name: e.target.value.slice(0, 12) },
                    false
                  )
                }
                className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#00C4CC]"
              />
              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => onSplitSubtitle(selectedClip.id)}
                  className="flex-1 py-1.5 rounded bg-[#23262F] hover:bg-[#2E323E] text-[11px] text-white flex items-center justify-center gap-1"
                >
                  <Scissors className="w-3 h-3" />
                  <span>拆句</span>
                </button>
                <button
                  type="button"
                  onClick={() => onMergeSubtitle(selectedClip.id)}
                  className="flex-1 py-1.5 rounded bg-[#23262F] hover:bg-[#2E323E] text-[11px] text-white flex items-center justify-center gap-1"
                >
                  <Merge className="w-3 h-3" />
                  <span>合并下一句</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-[#8B92A0] block mb-1">开始时间 (s)</label>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  value={Number(selectedClip.startTime.toFixed(2))}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, { startTime: Math.max(0, parseFloat(e.target.value) || 0) }, true)
                  }
                  className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2 py-1 text-xs font-mono-tabular text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#8B92A0] block mb-1">持续时长 (s)</label>
                <input
                  type="number"
                  step={0.1}
                  min={0.3}
                  value={Number(selectedClip.duration.toFixed(2))}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, { duration: Math.max(0.3, parseFloat(e.target.value) || 1) }, true)
                  }
                  className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2 py-1 text-xs font-mono-tabular text-white"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] text-[#9CA3AF] block">样式模板</label>
              <select
                value={selectedClip.stylePreset ?? 'cleanWhite'}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, { stylePreset: e.target.value as SubtitleStylePreset }, true)
                }
                className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2 py-1.5 text-xs text-white"
              >
                <option value="cleanWhite">简洁白字底框</option>
                <option value="cinemaYellow">电影黄字黑边</option>
                <option value="darkBox">高对比暗底条</option>
                <option value="cyanOutline">映剪青色描边</option>
              </select>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                <span>字号大小</span>
                <span className="font-mono-tabular text-white">{selectedClip.fontSize ?? 26}px</span>
              </div>
              <input
                type="range"
                min={16}
                max={54}
                value={selectedClip.fontSize ?? 26}
                onChange={(e) => onUpdateClip(selectedClip.id, { fontSize: Number(e.target.value) }, false)}
                className="studio-slider w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-[#8B92A0] block">水平位置 ({selectedClip.posX ?? 50}%)</label>
                <input
                  type="range"
                  min={10}
                  max={90}
                  value={selectedClip.posX ?? 50}
                  onChange={(e) => onUpdateClip(selectedClip.id, { posX: Number(e.target.value) }, false)}
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#8B92A0] block">垂直位置 ({selectedClip.posY ?? 86}%)</label>
                <input
                  type="range"
                  min={10}
                  max={92}
                  value={selectedClip.posY ?? 86}
                  onChange={(e) => onUpdateClip(selectedClip.id, { posY: Number(e.target.value) }, false)}
                  className="studio-slider w-full"
                />
              </div>
            </div>
          </div>
        )}

        {/* FANCY TEXT / STICKER / ARROW / TITLE CARD INSPECTOR */}
        {selectedClip.kind === 'fancyText' && (
          <div className="space-y-3.5">
            <div>
              <label className="text-[11px] text-[#9CA3AF] block mb-1">花字 / 卡片文本</label>
              <input
                type="text"
                value={selectedClip.text ?? ''}
                aria-label="花字文本"
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, { text: e.target.value, name: e.target.value.slice(0, 12) }, false)
                }
                className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#00C4CC]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-[#8B92A0] block mb-1">出场动画</label>
                <select
                  value={selectedClip.animation ?? 'fadeUp'}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, { animation: e.target.value as FancyAnimation }, true)
                  }
                  className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2 py-1 text-xs text-white"
                >
                  <option value="none">无动画</option>
                  <option value="fadeUp">上浮淡入</option>
                  <option value="popIn">弹性弹出</option>
                  <option value="slideIn">左侧滑入</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] text-[#8B92A0] block mb-1">主题强调色</label>
                <input
                  type="color"
                  value={selectedClip.accentColor ?? '#00C4CC'}
                  onChange={(e) => onUpdateClip(selectedClip.id, { accentColor: e.target.value }, true)}
                  className="w-full h-7 bg-transparent border border-[#2A2E38] rounded cursor-pointer"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                <span>字号 ({selectedClip.fontSize ?? 32}px)</span>
              </div>
              <input
                type="range"
                min={16}
                max={64}
                value={selectedClip.fontSize ?? 32}
                onChange={(e) => onUpdateClip(selectedClip.id, { fontSize: Number(e.target.value) }, false)}
                className="studio-slider w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-[#8B92A0] block">位置 X ({selectedClip.posX ?? 50}%)</label>
                <input
                  type="range"
                  min={10}
                  max={90}
                  value={selectedClip.posX ?? 50}
                  onChange={(e) => onUpdateClip(selectedClip.id, { posX: Number(e.target.value) }, false)}
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#8B92A0] block">位置 Y ({selectedClip.posY ?? 50}%)</label>
                <input
                  type="range"
                  min={10}
                  max={90}
                  value={selectedClip.posY ?? 50}
                  onChange={(e) => onUpdateClip(selectedClip.id, { posY: Number(e.target.value) }, false)}
                  className="studio-slider w-full"
                />
              </div>
            </div>
          </div>
        )}

        {/* AUDIO / BGM / SFX / VOICEOVER INSPECTOR */}
        {(selectedClip.kind === 'voiceover' || selectedClip.kind === 'bgm' || selectedClip.kind === 'sfx') && (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#D1D5DB]">音频电平</span>
              <button
                type="button"
                onClick={() => onUpdateClip(selectedClip.id, { muted: !selectedClip.muted }, true)}
                className={`px-2 py-0.5 rounded text-[11px] flex items-center gap-1 ${
                  selectedClip.muted ? 'bg-[#3A2024] text-[#FCA5A5]' : 'bg-[#23262F] text-[#D1D5DB]'
                }`}
              >
                {selectedClip.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                <span>{selectedClip.muted ? '已静音' : '正常'}</span>
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[#9CA3AF]">
                <span>音量</span>
                <span className="font-mono-tabular text-white">{selectedClip.volume}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                value={selectedClip.volume}
                onChange={(e) => onUpdateClip(selectedClip.id, { volume: Number(e.target.value) }, false)}
                className="studio-slider w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-[#8B92A0] block">淡入 ({selectedClip.fadeIn.toFixed(1)}s)</label>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={0.1}
                  value={selectedClip.fadeIn}
                  onChange={(e) => onUpdateClip(selectedClip.id, { fadeIn: parseFloat(e.target.value) }, false)}
                  className="studio-slider w-full"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#8B92A0] block">淡出 ({selectedClip.fadeOut.toFixed(1)}s)</label>
                <input
                  type="range"
                  min={0}
                  max={4}
                  step={0.1}
                  value={selectedClip.fadeOut}
                  onChange={(e) => onUpdateClip(selectedClip.id, { fadeOut: parseFloat(e.target.value) }, false)}
                  className="studio-slider w-full"
                />
              </div>
            </div>

            {selectedClip.kind === 'bgm' && (
              <div className="space-y-2.5 pt-2 border-t border-[#242830]">
                <label className="text-[11px] text-[#9CA3AF] block">BGM 选曲模式</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateClip(selectedClip.id, { bgmMode: 'auto' }, true)}
                    className={`py-1.5 rounded text-[11px] border ${
                      selectedClip.bgmMode !== 'manual'
                        ? 'bg-[#00C4CC]/15 border-[#00C4CC] text-[#00C4CC]'
                        : 'bg-[#1C1F26] border-[#2A2E38] text-[#D1D5DB]'
                    }`}
                  >
                    自动选曲
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateClip(selectedClip.id, { bgmMode: 'manual' }, true)}
                    className={`py-1.5 rounded text-[11px] border ${
                      selectedClip.bgmMode === 'manual'
                        ? 'bg-[#00C4CC]/15 border-[#00C4CC] text-[#00C4CC]'
                        : 'bg-[#1C1F26] border-[#2A2E38] text-[#D1D5DB]'
                    }`}
                  >
                    手动指定
                  </button>
                </div>
                <select
                  value={selectedClip.bgmTrackId ?? BGM_PRESETS[0].id}
                  onChange={(e) => {
                    const preset = BGM_PRESETS.find((b) => b.id === e.target.value);
                    if (preset) {
                      onUpdateClip(
                        selectedClip.id,
                        {
                          bgmMode: 'manual',
                          bgmTrackId: preset.id,
                          name: preset.name,
                          waveformPeaks: preset.waveformPeaks,
                        },
                        true
                      );
                    }
                  }}
                  className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2 py-1.5 text-xs text-white"
                >
                  {BGM_PRESETS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.bpm} BPM)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {selectedClip.kind === 'sfx' && (
              <div className="space-y-2.5 pt-2 border-t border-[#242830]">
                <div>
                  <label className="text-[10px] text-[#8B92A0] block mb-1">音效触发时间 (s)</label>
                  <input
                    type="number"
                    step={0.1}
                    min={0}
                    value={Number(selectedClip.startTime.toFixed(2))}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, { startTime: Math.max(0, parseFloat(e.target.value) || 0) }, true)
                    }
                    className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2 py-1 text-xs font-mono-tabular text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[#8B92A0] block mb-1">更换音效</label>
                  <select
                    value={selectedClip.sfxId ?? SFX_PRESETS[0].id}
                    onChange={(e) => {
                      const sfx = SFX_PRESETS.find((s) => s.id === e.target.value);
                      if (sfx) {
                        onUpdateClip(
                          selectedClip.id,
                          {
                            sfxId: sfx.id,
                            name: sfx.name,
                            duration: sfx.duration,
                            waveformPeaks: sfx.waveformPeaks,
                          },
                          true
                        );
                      }
                    }}
                    className="w-full bg-[#111317] border border-[#2A2E38] rounded px-2 py-1 text-xs text-white"
                  >
                    {SFX_PRESETS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.duration}s)
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
