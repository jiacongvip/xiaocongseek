import React, { useMemo, useRef, useState } from 'react';
import {
  FolderKanban,
  Music2,
  Type,
  Captions,
  Sparkles,
  Upload,
  Search,
  Plus,
  AlertTriangle,
  RefreshCw,
  Volume2,
  Square,
  Scissors,
  Merge,
  Trash2,
  Wand2,
  Film,
  Image as ImageIcon,
  FileAudio,
  ArrowRight,
  Sticker,
} from 'lucide-react';
import {
  BgmPreset,
  FancyVariant,
  LeftTab,
  LutPreset,
  MediaAsset,
  SfxPreset,
  SubtitleStylePreset,
  TimelineClip,
  TransitionType,
} from '../types/editor';
import { BGM_PRESETS, SFX_PRESETS, playBgmAudition, playSfxSound, stopAudition } from '../utils/audioEngine';
import { formatDurationShort } from '../utils/timelineMath';

interface AssetSidebarProps {
  activeTab: LeftTab;
  onTabChange: (tab: LeftTab) => void;
  mediaAssets: MediaAsset[];
  clips: TimelineClip[];
  selectedClip: TimelineClip | null;
  currentTime: number;
  isLoadingMedia: boolean;
  onImportFiles: (files: FileList) => void;
  onRelinkAsset: (assetId: string, files: FileList) => void;
  onRelinkWithExisting: (missingAssetId: string, replacementAssetId: string) => void;
  onAddAssetToTimeline: (asset: MediaAsset, atPlayhead?: boolean) => void;
  onInsertBgm: (preset: BgmPreset, mode: 'auto' | 'manual') => void;
  onInsertSfx: (preset: SfxPreset) => void;
  onInsertFancyText: (variant: FancyVariant, label: string) => void;
  onAutoTranscribe: () => void;
  onAddSubtitleAtPlayhead: () => void;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>, recordHistory?: boolean) => void;
  onSplitSubtitle: (clipId: string) => void;
  onMergeSubtitle: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
  onApplySubtitleTemplateToAll: (preset: SubtitleStylePreset) => void;
  onSelectClip: (clipId: string) => void;
  onApplyTransitionToSelected: (type: TransitionType) => void;
  onApplyLutToSelected: (lut: LutPreset) => void;
}

const RAIL_ITEMS: { id: LeftTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'media', label: '素材', icon: FolderKanban },
  { id: 'audio', label: '音频', icon: Music2 },
  { id: 'text', label: '花字', icon: Type },
  { id: 'subtitle', label: '字幕', icon: Captions },
  { id: 'effects', label: '转场调色', icon: Sparkles },
];

export const AssetSidebar: React.FC<AssetSidebarProps> = ({
  activeTab,
  onTabChange,
  mediaAssets,
  clips,
  selectedClip,
  currentTime,
  isLoadingMedia,
  onImportFiles,
  onRelinkAsset,
  onRelinkWithExisting,
  onAddAssetToTimeline,
  onInsertBgm,
  onInsertSfx,
  onInsertFancyText,
  onAutoTranscribe,
  onAddSubtitleAtPlayhead,
  onUpdateClip,
  onSplitSubtitle,
  onMergeSubtitle,
  onDeleteClip,
  onApplySubtitleTemplateToAll,
  onSelectClip,
  onApplyTransitionToSelected,
  onApplyLutToSelected,
}) => {
  const [mediaCategory, setMediaCategory] = useState<'all' | 'video' | 'image' | 'audio' | 'missing'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [auditioningBgmId, setAuditioningBgmId] = useState<string | null>(null);
  const [sfxFilter, setSfxFilter] = useState<'全部' | SfxPreset['category']>('全部');
  const [relinkTargetId, setRelinkTargetId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const relinkInputRef = useRef<HTMLInputElement>(null);

  const filteredAssets = useMemo(() => {
    return mediaAssets.filter((asset) => {
      if (mediaCategory === 'missing') {
        if (!asset.missing) return false;
      } else if (mediaCategory !== 'all' && asset.type !== mediaCategory) {
        return false;
      }
      if (searchQuery.trim()) {
        return asset.name.toLowerCase().includes(searchQuery.trim().toLowerCase());
      }
      return true;
    });
  }, [mediaAssets, mediaCategory, searchQuery]);

  const missingCount = useMemo(() => mediaAssets.filter((a) => a.missing).length, [mediaAssets]);

  const subtitleClips = useMemo(
    () => clips.filter((c) => c.kind === 'subtitle').sort((a, b) => a.startTime - b.startTime),
    [clips]
  );

  const healthyVisualAssets = useMemo(
    () => mediaAssets.filter((a) => !a.missing && (a.type === 'video' || a.type === 'image')),
    [mediaAssets]
  );

  const filteredSfx = useMemo(
    () => SFX_PRESETS.filter((s) => sfxFilter === '全部' || s.category === sfxFilter),
    [sfxFilter]
  );

  return (
    <aside className="flex h-full shrink-0 bg-[#14161A] border-r border-[#272B33] select-none">
      {/* Left Vertical Rail */}
      <nav aria-label="功能模块" className="w-[60px] shrink-0 bg-[#111317] border-r border-[#242830] flex flex-col items-center py-2 gap-1">
        {RAIL_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              className={`w-12 py-2.5 rounded-lg flex flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? 'bg-[#20242D] text-[#00C4CC]'
                  : 'text-[#8B92A0] hover:text-white hover:bg-[#1B1E25]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[11px] font-medium leading-none whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Expandable Panel Content */}
      <div className="w-[316px] flex flex-col h-full overflow-hidden bg-[#16181D]">
        {/* Hidden file inputs */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="video/*,image/*,audio/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onImportFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <input
          ref={relinkInputRef}
          type="file"
          accept="video/*,image/*,audio/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0 && relinkTargetId) {
              onRelinkAsset(relinkTargetId, e.target.files);
              setRelinkTargetId(null);
              e.target.value = '';
            }
          }}
        />

        {/* TAB 1: MEDIA LIBRARY */}
        {activeTab === 'media' && (
          <div className="flex flex-col h-full">
            <div className="p-3 border-b border-[#242830] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-[#E5E7EB]">本地素材库</h2>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded bg-[#00C4CC] hover:bg-[#00D6DF] text-[#090A0C] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>导入素材</span>
                </button>
              </div>

              {missingCount > 0 && (
                <div className="px-2.5 py-2 rounded bg-[#2D1B1E] border border-[#7F1D1D] flex items-center justify-between gap-2 text-xs text-[#FCA5A5]">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                    <span className="truncate">{missingCount} 个素材路径失效</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setMediaCategory('missing')}
                    className="text-[11px] font-medium text-white underline shrink-0"
                  >
                    查看修复
                  </button>
                </div>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索素材文件名..."
                  aria-label="搜索素材"
                  className="w-full bg-[#1E2128] border border-[#2C303A] rounded pl-8 pr-2.5 py-1.5 text-xs text-white placeholder-[#6B7280] focus:outline-none focus:border-[#00C4CC]"
                />
              </div>

              <div className="flex items-center gap-1 bg-[#111317] p-1 rounded">
                {(
                  [
                    { id: 'all', label: '全部' },
                    { id: 'video', label: '视频' },
                    { id: 'image', label: '图片' },
                    { id: 'audio', label: '音频' },
                    { id: 'missing', label: missingCount > 0 ? `缺失(${missingCount})` : '缺失' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMediaCategory(tab.id)}
                    className={`flex-1 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                      mediaCategory === tab.id
                        ? 'bg-[#262A34] text-white'
                        : 'text-[#8B92A0] hover:text-[#D1D5DB]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {isLoadingMedia ? (
                <div className="grid grid-cols-2 gap-2.5">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="h-24 rounded bg-[#1E2128] animate-pulse" />
                  ))}
                </div>
              ) : filteredAssets.length === 0 ? (
                <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center px-4">
                  <FolderKanban className="w-8 h-8 text-[#4B5563] mb-2" />
                  <p className="text-xs text-[#9CA3AF] mb-3">
                    {searchQuery ? '没有匹配的素材文件' : '当前分类暂无素材'}
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded bg-[#23262F] hover:bg-[#2E323E] text-xs text-white"
                  >
                    导入视频 / 图片 / 音频
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {filteredAssets.map((asset) => (
                    <div
                      key={asset.id}
                      draggable={!asset.missing}
                      onDragStart={(e) => {
                        if (asset.missing) {
                          e.preventDefault();
                          return;
                        }
                        e.dataTransfer.setData('application/x-yingjian-asset', asset.id);
                      }}
                      onDoubleClick={() => {
                        if (!asset.missing) onAddAssetToTimeline(asset, false);
                      }}
                      className={`group rounded-md overflow-hidden border transition-colors ${
                        asset.missing
                          ? 'bg-[#21171A] border-[#7F1D1D]'
                          : 'bg-[#1D2027] border-[#292D37] hover:border-[#00C4CC]'
                      }`}
                    >
                      <div className="relative aspect-video bg-[#0D0E11] overflow-hidden flex items-center justify-center">
                        {asset.missing ? (
                          <div className="flex flex-col items-center justify-center text-[#FCA5A5] px-2 text-center">
                            <AlertTriangle className="w-5 h-5 mb-1 text-[#EF4444]" />
                            <span className="text-[10px]">路径失效</span>
                          </div>
                        ) : asset.type === 'audio' ? (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-[#18222B] px-2">
                            <FileAudio className="w-5 h-5 text-[#00C4CC] mb-1" />
                            <div className="flex items-end gap-[2px] h-4 w-full justify-center">
                              {(asset.waveformPeaks ?? [0.4, 0.8, 0.5, 0.9, 0.3, 0.7]).slice(0, 16).map((p, idx) => (
                                <span
                                  key={idx}
                                  style={{ height: `${Math.round(p * 100)}%` }}
                                  className="w-1 bg-[#00C4CC]/70 rounded-t-[1px]"
                                />
                              ))}
                            </div>
                          </div>
                        ) : (
                          <img
                            src={asset.thumbnailUrl}
                            alt={asset.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}

                        {!asset.missing && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAddAssetToTimeline(asset, true);
                            }}
                            aria-label={`添加 ${asset.name} 到时间线`}
                            title="添加到播放头位置 (双击末尾追加)"
                            className="absolute right-1.5 bottom-1.5 w-6 h-6 rounded bg-[#00C4CC] text-[#090A0C] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="p-2 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-medium text-[#E5E7EB] truncate" title={asset.name}>
                            {asset.name}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-[#8B92A0]">
                          <span className="flex items-center gap-1">
                            {asset.type === 'video' && <Film className="w-3 h-3" />}
                            {asset.type === 'image' && <ImageIcon className="w-3 h-3" />}
                            {asset.type === 'audio' && <FileAudio className="w-3 h-3" />}
                            <span>{asset.type === 'video' ? '视频' : asset.type === 'image' ? '图片' : '音频'}</span>
                          </span>
                          <span className="font-mono-tabular">{formatDurationShort(asset.duration)}</span>
                        </div>

                        {asset.missing && (
                          <div className="pt-1 space-y-1 border-t border-[#4B1D24]">
                            <p className="text-[10px] text-[#9CA3AF] truncate" title={asset.originalPath}>
                              原路径: {asset.originalPath}
                            </p>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setRelinkTargetId(asset.id);
                                  relinkInputRef.current?.click();
                                }}
                                className="flex-1 py-1 rounded bg-[#DC2626] hover:bg-[#EF4444] text-white text-[10px] font-medium flex items-center justify-center gap-1"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>替换素材</span>
                              </button>
                              {healthyVisualAssets[0] && (
                                <button
                                  type="button"
                                  onClick={() => onRelinkWithExisting(asset.id, healthyVisualAssets[0].id)}
                                  title="使用工程内置备用素材修复"
                                  className="px-1.5 py-1 rounded bg-[#2B303C] hover:bg-[#373E4D] text-[#E5E7EB] text-[10px]"
                                >
                                  备选修复
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: AUDIO (BGM + SFX) */}
        {activeTab === 'audio' && (
          <div className="flex flex-col h-full overflow-y-auto p-3 space-y-4">
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[#E5E7EB]">背景音乐 BGM</h2>
                <button
                  type="button"
                  onClick={() => onInsertBgm(BGM_PRESETS[0], 'auto')}
                  className="px-2 py-1 rounded bg-[#00C4CC]/15 hover:bg-[#00C4CC]/25 text-[#00C4CC] text-[11px] font-medium transition-colors"
                >
                  自动配乐
                </button>
              </div>
              <div className="space-y-1.5">
                {BGM_PRESETS.map((bgm) => {
                  const isPlaying = auditioningBgmId === bgm.id;
                  return (
                    <div
                      key={bgm.id}
                      className="p-2 rounded bg-[#1D2027] border border-[#292D37] flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (isPlaying) {
                            stopAudition();
                            setAuditioningBgmId(null);
                          } else {
                            setAuditioningBgmId(bgm.id);
                            playBgmAudition(bgm, () => setAuditioningBgmId(null));
                          }
                        }}
                        aria-label={`试听 ${bgm.name}`}
                        className="w-7 h-7 rounded bg-[#262A34] hover:bg-[#313643] flex items-center justify-center text-[#00C4CC] shrink-0"
                      >
                        {isPlaying ? <Square className="w-3 h-3 fill-current" /> : <Volume2 className="w-3.5 h-3.5" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-white truncate">{bgm.name}</div>
                        <div className="text-[10px] text-[#8B92A0] flex items-center gap-1.5">
                          <span>{bgm.mood}</span>
                          <span>·</span>
                          <span className="font-mono-tabular">{bgm.bpm} BPM</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onInsertBgm(bgm, 'manual')}
                        className="px-2 py-1 rounded bg-[#262A34] hover:bg-[#00C4CC] hover:text-[#090A0C] text-[11px] text-[#E5E7EB] font-medium transition-colors shrink-0"
                      >
                        使用
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="space-y-2 border-t border-[#242830] pt-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[#E5E7EB]">音效库 SFX</h2>
                <span className="text-[11px] text-[#8B92A0]">试听后插入播放头</span>
              </div>

              <div className="flex items-center gap-1 bg-[#111317] p-1 rounded">
                {(['全部', '转场', '提示', '拟音', '氛围'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSfxFilter(cat)}
                    className={`flex-1 py-1 rounded text-[11px] font-medium transition-colors ${
                      sfxFilter === cat ? 'bg-[#262A34] text-white' : 'text-[#8B92A0] hover:text-[#D1D5DB]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                {filteredSfx.map((sfx) => (
                  <div
                    key={sfx.id}
                    className="p-2 rounded bg-[#1D2027] border border-[#292D37] flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => playSfxSound(sfx)}
                      aria-label={`试听音效 ${sfx.name}`}
                      className="w-7 h-7 rounded bg-[#262A34] hover:bg-[#313643] flex items-center justify-center text-[#F59E0B] shrink-0"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-white truncate">{sfx.name}</div>
                      <div className="text-[10px] text-[#8B92A0] flex items-center gap-1.5">
                        <span>{sfx.category}</span>
                        <span>·</span>
                        <span className="font-mono-tabular">{sfx.duration}s</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        playSfxSound(sfx, 0.35);
                        onInsertSfx(sfx);
                      }}
                      className="px-2 py-1 rounded bg-[#262A34] hover:bg-[#00C4CC] hover:text-[#090A0C] text-[11px] text-[#E5E7EB] font-medium transition-colors shrink-0"
                    >
                      插入
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 3: FANCY TEXT, STICKERS, ARROWS & TITLE CARDS */}
        {activeTab === 'text' && (
          <div className="flex flex-col h-full overflow-y-auto p-3 space-y-4">
            <section className="space-y-2">
              <h2 className="text-xs font-semibold text-[#E5E7EB]">花字与标题模板</h2>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { variant: 'headline', title: '醒目大标题', desc: '白色粗体描边' },
                    { variant: 'popBadge', title: '重点角标卡', desc: '高对比底色块' },
                    { variant: 'sticker', title: '创作贴纸标签', desc: 'VLOG 标记贴纸' },
                    { variant: 'arrow', title: '重点指示箭头', desc: '带文字说明箭头' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.variant}
                    type="button"
                    onClick={() => onInsertFancyText(item.variant, item.title)}
                    className="p-2.5 rounded bg-[#1D2027] hover:bg-[#252933] border border-[#292D37] hover:border-[#00C4CC] text-left transition-colors space-y-1"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      {item.variant === 'arrow' ? (
                        <ArrowRight className="w-3.5 h-3.5 text-[#F59E0B]" />
                      ) : item.variant === 'sticker' ? (
                        <Sticker className="w-3.5 h-3.5 text-[#EC4899]" />
                      ) : (
                        <Type className="w-3.5 h-3.5 text-[#00C4CC]" />
                      )}
                      <span>{item.title}</span>
                    </div>
                    <p className="text-[10px] text-[#8B92A0]">{item.desc}</p>
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-2 border-t border-[#242830] pt-3">
              <h2 className="text-xs font-semibold text-[#E5E7EB]">片头片尾包装卡</h2>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => onInsertFancyText('introCard', '第 01 章 · 开篇序言')}
                  className="w-full p-3 rounded bg-[#1D2027] hover:bg-[#252933] border border-[#292D37] hover:border-[#00C4CC] text-left transition-colors"
                >
                  <div className="text-xs font-semibold text-white">片头主题卡 · 左侧色条</div>
                  <div className="text-[11px] text-[#8B92A0] mt-0.5">插入到播放头 {formatDurationShort(currentTime)}</div>
                </button>
                <button
                  type="button"
                  onClick={() => onInsertFancyText('outroCard', '感谢观看 · 欢迎订阅')}
                  className="w-full p-3 rounded bg-[#1D2027] hover:bg-[#252933] border border-[#292D37] hover:border-[#00C4CC] text-left transition-colors"
                >
                  <div className="text-xs font-semibold text-white">片尾落版卡 · 居中收尾</div>
                  <div className="text-[11px] text-[#8B92A0] mt-0.5">插入到播放头 {formatDurationShort(currentTime)}</div>
                </button>
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: SUBTITLES */}
        {activeTab === 'subtitle' && (
          <div className="flex flex-col h-full overflow-hidden">
            <div className="p-3 border-b border-[#242830] space-y-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onAutoTranscribe}
                  className="flex-1 py-1.5 px-2.5 rounded bg-[#00C4CC] hover:bg-[#00D6DF] text-[#090A0C] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>自动转写字幕</span>
                </button>
                <button
                  type="button"
                  onClick={onAddSubtitleAtPlayhead}
                  className="py-1.5 px-2.5 rounded bg-[#23262F] hover:bg-[#2E323E] text-white text-xs font-medium flex items-center gap-1 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>新增</span>
                </button>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-[#8B92A0]">一键套用字幕样式</span>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'cleanWhite', label: '白字底框' },
                      { id: 'cinemaYellow', label: '电影黄' },
                      { id: 'darkBox', label: '黑底条' },
                      { id: 'cyanOutline', label: '青描边' },
                    ] as const
                  ).map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => onApplySubtitleTemplateToAll(tpl.id)}
                      className="py-1 rounded bg-[#1E2128] hover:bg-[#292E38] border border-[#2C303A] text-[10px] text-[#E5E7EB]"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
              {subtitleClips.length === 0 ? (
                <div className="py-12 text-center px-3">
                  <Captions className="w-8 h-8 text-[#4B5563] mx-auto mb-2" />
                  <p className="text-xs text-[#9CA3AF] mb-3">暂无字幕，点击上方“自动转写字幕”或“新增”生成</p>
                </div>
              ) : (
                subtitleClips.map((sub, idx) => {
                  const isSel = selectedClip?.id === sub.id;
                  return (
                    <div
                      key={sub.id}
                      onClick={() => onSelectClip(sub.id)}
                      className={`p-2 rounded border transition-colors ${
                        isSel
                          ? 'bg-[#222832] border-[#00C4CC]'
                          : 'bg-[#1B1E25] border-[#272B33] hover:border-[#3A404D]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] text-[#8B92A0] mb-1.5">
                        <span className="font-mono-tabular">
                          #{idx + 1} · {formatDurationShort(sub.startTime)} - {formatDurationShort(sub.startTime + sub.duration)}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSplitSubtitle(sub.id);
                            }}
                            title="拆分为两句"
                            aria-label={`拆句 ${idx + 1}`}
                            className="p-1 rounded hover:bg-[#2C313C] text-[#D1D5DB]"
                          >
                            <Scissors className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMergeSubtitle(sub.id);
                            }}
                            title="与下一句合并"
                            aria-label={`合并 ${idx + 1}`}
                            className="p-1 rounded hover:bg-[#2C313C] text-[#D1D5DB]"
                          >
                            <Merge className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteClip(sub.id);
                            }}
                            title="删除字幕"
                            aria-label={`删除字幕 ${idx + 1}`}
                            className="p-1 rounded hover:bg-[#3A2024] text-[#FCA5A5]"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={sub.text ?? ''}
                        aria-label={`字幕文本 ${idx + 1}`}
                        onChange={(e) =>
                          onUpdateClip(sub.id, { text: e.target.value, name: e.target.value.slice(0, 12) }, false)
                        }
                        className="w-full bg-[#121418] border border-[#2B303A] rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-[#00C4CC]"
                      />
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 5: TRANSITIONS & COLOR LUTS */}
        {activeTab === 'effects' && (
          <div className="flex flex-col h-full overflow-y-auto p-3 space-y-4">
            <div className="p-2.5 rounded bg-[#231F16] border border-[#785315] text-[11px] text-[#FCD34D]">
              重效果提示：抠像 / 调色 / 避脸实时预览为近似效果，最终画质以导出渲染为准。
            </div>

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[#E5E7EB]">视频转场（作用于选中视频片段尾端）</h2>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'none', label: '无转场', desc: '硬切衔接' },
                    { id: 'crossDissolve', label: '交叉淡化', desc: '柔和叠化' },
                    { id: 'dipToBlack', label: '黑场过渡', desc: '段落呼吸感' },
                    { id: 'slideLeft', label: '左滑切入', desc: '动感推进' },
                  ] as const
                ).map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => onApplyTransitionToSelected(tr.id)}
                    className="p-2.5 rounded bg-[#1D2027] hover:bg-[#262B35] border border-[#292D37] hover:border-[#00C4CC] text-left transition-colors"
                  >
                    <div className="text-xs font-semibold text-white">{tr.label}</div>
                    <div className="text-[10px] text-[#8B92A0] mt-0.5">{tr.desc}</div>
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-2 border-t border-[#242830] pt-3">
              <h2 className="text-xs font-semibold text-[#E5E7EB]">LUT 风格调色（作用于选中片段）</h2>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'none', label: '原片色彩', swatch: '#4B5563' },
                    { id: 'cinematic', label: '电影清冷', swatch: '#3B82F6' },
                    { id: 'tealOrange', label: '青橙大片', swatch: '#00C4CC' },
                    { id: 'warmFilm', label: '暖阳胶片', swatch: '#F59E0B' },
                    { id: 'mono', label: '黑白纪实', swatch: '#9CA3AF' },
                  ] as const
                ).map((lut) => (
                  <button
                    key={lut.id}
                    type="button"
                    onClick={() => onApplyLutToSelected(lut.id)}
                    className="p-2.5 rounded bg-[#1D2027] hover:bg-[#262B35] border border-[#292D37] hover:border-[#00C4CC] text-left transition-colors flex items-center gap-2"
                  >
                    <span className="w-3.5 h-3.5 rounded-sm shrink-0" style={{ backgroundColor: lut.swatch }} />
                    <span className="text-xs font-medium text-white">{lut.label}</span>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </aside>
  );
};
