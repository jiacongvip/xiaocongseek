import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  FilePlus2,
  FolderOpen,
  Trash2,
  Download,
  Play,
  Copy,
  Check,
  RotateCcw,
  XCircle,
  Loader2,
  CheckCircle2,
  Keyboard,
  Eye,
} from 'lucide-react';
import {
  AspectRatio,
  ExportJob,
  ExportSettings,
  ProjectData,
  RecentProjectMeta,
} from '../types/editor';
import { formatDurationShort } from '../utils/timelineMath';
import { loadProjectRenderAssets, renderTimelineFrameToCanvas } from '../utils/renderer';

/* ---------------- PROJECT MANAGER MODAL ---------------- */
interface ProjectModalProps {
  isOpen: boolean;
  currentProject: ProjectData;
  recentProjects: RecentProjectMeta[];
  onClose: () => void;
  onCreateNew: (name: string, ratio: AspectRatio, fps: 24 | 30 | 60) => void;
  onOpenRecent: (projectId: string) => void;
  onDeleteRecent: (projectId: string) => void;
  onImportProjectFile: (file: File) => void;
  onSaveAs: (newName: string) => void;
}

export const ProjectModal: React.FC<ProjectModalProps> = ({
  isOpen,
  currentProject,
  recentProjects,
  onClose,
  onCreateNew,
  onOpenRecent,
  onDeleteRecent,
  onImportProjectFile,
  onSaveAs,
}) => {
  const [tab, setTab] = useState<'recent' | 'new' | 'saveAs'>('recent');
  const [newName, setNewName] = useState('新剪辑工程');
  const [newRatio, setNewRatio] = useState<AspectRatio>('16:9');
  const [newFps, setNewFps] = useState<24 | 30 | 60>(30);
  const [saveAsName, setSaveAsName] = useState(`${currentProject.name} - 副本`);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSaveAsName(`${currentProject.name} - 副本`);
  }, [currentProject.name, isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="工程管理">
      <div className="w-full max-w-xl bg-[#181A20] border border-[#2C313C] rounded-xl shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#252932] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">工程管理与最近项目</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭工程弹窗"
            className="p-1 rounded text-[#9CA3AF] hover:text-white hover:bg-[#252932]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 flex items-center gap-2 border-b border-[#252932]">
          {(
            [
              { id: 'recent', label: '最近工程 / 打开' },
              { id: 'new', label: '新建工程' },
              { id: 'saveAs', label: '另存为' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`pb-2.5 px-2 text-xs font-medium border-b-2 transition-colors ${
                tab === t.id ? 'border-[#00C4CC] text-[#00C4CC]' : 'border-transparent text-[#8B92A0] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-5">
          {tab === 'recent' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#9CA3AF]">本地自动保存的最近工程 ({recentProjects.length})</span>
                <input
                  ref={jsonInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) {
                      onImportProjectFile(e.target.files[0]);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={() => jsonInputRef.current?.click()}
                  className="px-3 py-1.5 rounded bg-[#23262F] hover:bg-[#2D323E] text-xs text-white flex items-center gap-1.5"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#00C4CC]" />
                  <span>导入 .json 工程文件</span>
                </button>
              </div>

              <div className="max-h-64 overflow-y-auto space-y-2">
                {recentProjects.length === 0 ? (
                  <p className="text-xs text-[#6B7280] py-8 text-center">暂无最近工程记录</p>
                ) : (
                  recentProjects.map((item) => (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-lg border flex items-center justify-between gap-3 ${
                        item.id === currentProject.id
                          ? 'bg-[#1D2832] border-[#00C4CC]/60'
                          : 'bg-[#121418] border-[#252932] hover:border-[#3A4150]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-white truncate flex items-center gap-2">
                          <span>{item.name}</span>
                          {item.id === currentProject.id && (
                            <span className="text-[10px] text-[#00C4CC]">当前打开</span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#8B92A0] font-mono-tabular mt-0.5">
                          {item.aspectRatio} · {item.fps}fps · {formatDurationShort(item.duration)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.id !== currentProject.id && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenRecent(item.id);
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded bg-[#00C4CC] text-[#090A0C] text-xs font-semibold"
                          >
                            打开
                          </button>
                        )}
                        {recentProjects.length > 1 && item.id !== currentProject.id && (
                          <button
                            type="button"
                            onClick={() => onDeleteRecent(item.id)}
                            aria-label={`删除工程 ${item.name}`}
                            className="p-1.5 rounded hover:bg-[#3A2024] text-[#9CA3AF] hover:text-[#FCA5A5]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'new' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newName.trim()) return;
                onCreateNew(newName.trim(), newRatio, newFps);
                onClose();
              }}
              className="space-y-4 text-xs"
            >
              <div>
                <label className="text-[#9CA3AF] block mb-1.5">新工程名称</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full bg-[#111317] border border-[#2C313C] rounded px-3 py-2 text-white focus:outline-none focus:border-[#00C4CC]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[#9CA3AF] block mb-1.5">画幅比例</label>
                  <select
                    value={newRatio}
                    onChange={(e) => setNewRatio(e.target.value as AspectRatio)}
                    className="w-full bg-[#111317] border border-[#2C313C] rounded px-3 py-2 text-white"
                  >
                    <option value="16:9">16:9 横屏</option>
                    <option value="9:16">9:16 竖屏</option>
                    <option value="1:1">1:1 方形</option>
                    <option value="4:3">4:3 复古</option>
                  </select>
                </div>
                <div>
                  <label className="text-[#9CA3AF] block mb-1.5">帧率</label>
                  <select
                    value={newFps}
                    onChange={(e) => setNewFps(Number(e.target.value) as 24 | 30 | 60)}
                    className="w-full bg-[#111317] border border-[#2C313C] rounded px-3 py-2 text-white"
                  >
                    <option value={24}>24 fps</option>
                    <option value={30}>30 fps</option>
                    <option value={60}>60 fps</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="px-4 py-2 rounded bg-[#23262F] text-[#D1D5DB]">
                  取消
                </button>
                <button type="submit" className="px-4 py-2 rounded bg-[#00C4CC] text-[#090A0C] font-semibold flex items-center gap-1.5">
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>创建工程</span>
                </button>
              </div>
            </form>
          )}

          {tab === 'saveAs' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!saveAsName.trim()) return;
                onSaveAs(saveAsName.trim());
                onClose();
              }}
              className="space-y-4 text-xs"
            >
              <div>
                <label className="text-[#9CA3AF] block mb-1.5">另存工程名称</label>
                <input
                  type="text"
                  required
                  value={saveAsName}
                  onChange={(e) => setSaveAsName(e.target.value)}
                  className="w-full bg-[#111317] border border-[#2C313C] rounded px-3 py-2 text-white focus:outline-none focus:border-[#00C4CC]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="px-4 py-2 rounded bg-[#23262F] text-[#D1D5DB]">
                  取消
                </button>
                <button type="submit" className="px-4 py-2 rounded bg-[#00C4CC] text-[#090A0C] font-semibold">
                  另存为新工程
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

/* ---------------- EXPORT & QUEUE MODAL ---------------- */
interface ExportModalProps {
  isOpen: boolean;
  project: ProjectData;
  totalDuration: number;
  exportJobs: ExportJob[];
  onClose: () => void;
  onStartExport: (settings: ExportSettings) => void;
  onCancelJob: (jobId: string) => void;
  onRetryJob: (jobId: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  project,
  totalDuration,
  exportJobs,
  onClose,
  onStartExport,
  onCancelJob,
  onRetryJob,
}) => {
  const [rangeMode, setRangeMode] = useState<'full' | 'range'>('full');
  const [resolution, setResolution] = useState<'720p' | '1080p' | '4K'>(project.resolution);
  const [bitrate, setBitrate] = useState<'6Mbps' | '15Mbps' | '35Mbps'>('15Mbps');
  const [format, setFormat] = useState<'webm' | 'mp4'>('webm');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewVideoJob, setPreviewVideoJob] = useState<ExportJob | null>(null);

  if (!isOpen) return null;

  const handleCopyPath = (job: ExportJob) => {
    navigator.clipboard?.writeText(job.outputPath).catch(() => {});
    setCopiedId(job.id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="视频导出与渲染队列">
      <div className="w-full max-w-2xl bg-[#181A20] border border-[#2C313C] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-3.5 border-b border-[#252932] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">导出视频 · 真实渲染队列</h2>
            <p className="text-[11px] text-[#8B92A0] mt-0.5">
              工程：{project.name} · {project.aspectRatio} · {project.fps}fps
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导出弹窗"
            className="p-1 rounded text-[#9CA3AF] hover:text-white hover:bg-[#252932]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* Export Parameters */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#121418] p-3.5 rounded-lg border border-[#252932]">
            <div>
              <label className="text-[11px] text-[#9CA3AF] block mb-1.5">导出范围</label>
              <select
                value={rangeMode}
                aria-label="导出范围"
                onChange={(e) => setRangeMode(e.target.value as 'full' | 'range')}
                className="w-full bg-[#1A1D24] border border-[#2C313C] rounded px-2 py-1.5 text-white"
              >
                <option value="full">整片 ({totalDuration.toFixed(1)}s)</option>
                <option value="range">
                  区间 ({project.inPoint.toFixed(1)}s - {project.outPoint.toFixed(1)}s)
                </option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-[#9CA3AF] block mb-1.5">分辨率</label>
              <select
                value={resolution}
                aria-label="导出分辨率"
                onChange={(e) => setResolution(e.target.value as '720p' | '1080p' | '4K')}
                className="w-full bg-[#1A1D24] border border-[#2C313C] rounded px-2 py-1.5 text-white"
              >
                <option value="720p">720p 高清</option>
                <option value="1080p">1080p 全高清</option>
                <option value="4K">4K 超清</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-[#9CA3AF] block mb-1.5">视频码率</label>
              <select
                value={bitrate}
                aria-label="导出码率"
                onChange={(e) => setBitrate(e.target.value as '6Mbps' | '15Mbps' | '35Mbps')}
                className="w-full bg-[#1A1D24] border border-[#2C313C] rounded px-2 py-1.5 text-white"
              >
                <option value="6Mbps">6 Mbps (轻量)</option>
                <option value="15Mbps">15 Mbps (推荐)</option>
                <option value="35Mbps">35 Mbps (母带)</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-[#9CA3AF] block mb-1.5">封装格式</label>
              <select
                value={format}
                aria-label="导出格式"
                onChange={(e) => setFormat(e.target.value as 'webm' | 'mp4')}
                className="w-full bg-[#1A1D24] border border-[#2C313C] rounded px-2 py-1.5 text-white"
              >
                <option value="webm">WebM (VP9)</option>
                <option value="mp4">MP4 (H.264/回退)</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                onStartExport({
                  rangeMode,
                  inTime: project.inPoint,
                  outTime: Math.max(project.inPoint + 0.5, project.outPoint),
                  resolution,
                  bitrate,
                  format,
                })
              }
              className="px-5 py-2 rounded-lg bg-[#00C4CC] hover:bg-[#00D6DF] text-[#090A0C] font-semibold flex items-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>加入导出队列并开始渲染</span>
            </button>
          </div>

          {/* Embedded Video Preview if user clicked Open Video */}
          {previewVideoJob?.outputUrl && (
            <div className="bg-black border border-[#2C313C] rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#00C4CC]">成片播放校验：{previewVideoJob.outputPath}</span>
                <button
                  type="button"
                  onClick={() => setPreviewVideoJob(null)}
                  className="text-[11px] text-[#9CA3AF] hover:text-white"
                >
                  关闭播放器
                </button>
              </div>
              <video src={previewVideoJob.outputUrl} controls autoPlay className="w-full max-h-64 rounded bg-black" />
            </div>
          )}

          {/* Export Queue & History */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[#E5E7EB]">导出队列与历史 ({exportJobs.length})</h3>
            {exportJobs.length === 0 ? (
              <div className="py-8 text-center text-[#6B7280] bg-[#121418] rounded-lg border border-[#22252E]">
                暂无导出任务，配置参数后点击上方按钮开始渲染
              </div>
            ) : (
              <div className="space-y-2">
                {exportJobs.map((job) => (
                  <div
                    key={job.id}
                    className="p-3 rounded-lg bg-[#121418] border border-[#252932] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {job.status === 'rendering' && <Loader2 className="w-3.5 h-3.5 text-[#00C4CC] animate-spin shrink-0" />}
                          {job.status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />}
                          {(job.status === 'cancelled' || job.status === 'failed') && (
                            <XCircle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                          )}
                          <span className="font-medium text-white truncate">{job.outputPath}</span>
                        </div>
                        <div className="text-[11px] text-[#8B92A0] font-mono-tabular mt-0.5">
                          {job.settings.resolution} · {job.settings.bitrate} · {job.settings.rangeMode === 'full' ? '整片' : '区间'}
                          {job.fileSizeBytes ? ` · ${(job.fileSizeBytes / 1024).toFixed(0)} KB` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {(job.status === 'rendering' || job.status === 'queued') && (
                          <button
                            type="button"
                            onClick={() => onCancelJob(job.id)}
                            className="px-2.5 py-1 rounded bg-[#3A2024] hover:bg-[#4C292E] text-[#FCA5A5] text-[11px]"
                          >
                            取消
                          </button>
                        )}
                        {(job.status === 'cancelled' || job.status === 'failed') && (
                          <button
                            type="button"
                            onClick={() => onRetryJob(job.id)}
                            className="px-2.5 py-1 rounded bg-[#23262F] hover:bg-[#2F3440] text-white text-[11px] flex items-center gap-1"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>重试</span>
                          </button>
                        )}
                        {job.status === 'completed' && (
                          <>
                            {job.outputUrl && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPreviewVideoJob(job)}
                                  className="px-2.5 py-1 rounded bg-[#00C4CC] text-[#090A0C] text-[11px] font-semibold flex items-center gap-1"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                  <span>打开视频</span>
                                </button>
                                <a
                                  href={job.outputUrl}
                                  download={job.outputPath.split('/').pop() || 'export.webm'}
                                  className="px-2.5 py-1 rounded bg-[#23262F] hover:bg-[#2F3440] text-white text-[11px]"
                                >
                                  下载
                                </a>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => handleCopyPath(job)}
                              className="px-2.5 py-1 rounded bg-[#23262F] hover:bg-[#2F3440] text-[#D1D5DB] text-[11px] flex items-center gap-1"
                            >
                              {copiedId === job.id ? <Check className="w-3 h-3 text-[#10B981]" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedId === job.id ? '已复制' : '复制路径'}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {(job.status === 'rendering' || job.status === 'queued') && (
                      <div className="w-full h-1.5 bg-[#20242C] rounded-full overflow-hidden">
                        <div
                          style={{ width: `${job.progress}%` }}
                          className="h-full bg-[#00C4CC] transition-all duration-150"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------- REAL RENDER RESULT INSPECTION MODAL ---------------- */
interface RealRenderModalProps {
  isOpen: boolean;
  project: ProjectData;
  currentTime: number;
  onClose: () => void;
}

export const RealRenderModal: React.FC<RealRenderModalProps> = ({
  isOpen,
  project,
  currentTime,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setRendering(true);
    loadProjectRenderAssets(project).then((loaded) => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderTimelineFrameToCanvas(ctx, canvas.width, canvas.height, project, currentTime, loaded, {
        isProxy: false,
        showSafeZones: false,
      });
      setRendering(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, project, currentTime]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="真实渲染帧查看">
      <div className="w-full max-w-3xl bg-[#181A20] border border-[#2C313C] rounded-xl overflow-hidden shadow-2xl">
        <div className="px-5 py-3 border-b border-[#252932] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-[#00C4CC]" />
            <h2 className="text-sm font-semibold text-white">真实全画质单帧渲染检查</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭渲染查看" className="p-1 rounded text-[#9CA3AF] hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 bg-[#0B0C0E] flex flex-col items-center gap-3">
          {rendering && (
            <div className="text-xs text-[#00C4CC] flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>正在以原片全精度合成渲染当前帧...</span>
            </div>
          )}
          <canvas
            ref={canvasRef}
            width={1280}
            height={project.aspectRatio === '9:16' ? 2275 : project.aspectRatio === '1:1' ? 1280 : 720}
            className="max-h-[65vh] w-auto rounded border border-[#252830]"
          />
          <p className="text-[11px] text-[#9CA3AF]">
            时间点: <span className="font-mono-tabular text-white">{currentTime.toFixed(2)}s</span> · 关闭了安全区引导线，展示最终成片合成效果
          </p>
        </div>
      </div>
    </div>
  );
};

/* ---------------- SHORTCUTS MODAL ---------------- */
export const ShortcutModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;
  const rows = [
    ['空格 Space', '播放 / 暂停预览'],
    ['← / → 方向键', '逐帧后退 / 前进'],
    ['⌘ / Ctrl + Z', '撤销上一步操作'],
    ['⌘ / Ctrl + Shift + Z', '重做操作'],
    ['⌘ / Ctrl + B', '在播放头位置分割片段'],
    ['⌘ / Ctrl + S', '保存当前工程'],
    ['V / C', '切换 选择工具 / 剃刀分割工具'],
    ['I / O', '设置区间预览/导出 入点与出点'],
    ['Delete / Backspace', '删除当前选中的片段'],
  ];
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="快捷键指南">
      <div className="w-full max-w-md bg-[#181A20] border border-[#2C313C] rounded-xl overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-[#252932] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#00C4CC]" />
            <h2 className="text-sm font-semibold text-white">全局快捷键</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭快捷键弹窗" className="p-1 rounded text-[#9CA3AF] hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 divide-y divide-[#22252E]">
          {rows.map(([key, desc]) => (
            <div key={key} className="py-2 flex items-center justify-between text-xs">
              <span className="text-[#D1D5DB]">{desc}</span>
              <kbd className="px-2 py-0.5 rounded bg-[#111317] border border-[#2C313C] font-mono-tabular text-[11px] text-[#00C4CC]">
                {key}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
