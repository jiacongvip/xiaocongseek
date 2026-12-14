import React, { useState, useRef, useEffect } from 'react';
import {
  Film,
  FolderOpen,
  FilePlus2,
  Save,
  CopyPlus,
  History,
  Undo2,
  Redo2,
  Download,
  Keyboard,
  ChevronDown,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { ExportJob } from '../types/editor';

interface TopBarProps {
  projectName: string;
  aspectRatio: string;
  fps: number;
  isDirty: boolean;
  saveStatusText: string;
  canUndo: boolean;
  canRedo: boolean;
  exportJobs: ExportJob[];
  onNewProject: () => void;
  onOpenProjectModal: () => void;
  onSaveProject: () => void;
  onSaveAsProject: () => void;
  onExportJsonFile: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenExportModal: () => void;
  onOpenShortcuts: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  projectName,
  aspectRatio,
  fps,
  isDirty,
  saveStatusText,
  canUndo,
  canRedo,
  exportJobs,
  onNewProject,
  onOpenProjectModal,
  onSaveProject,
  onSaveAsProject,
  onExportJsonFile,
  onUndo,
  onRedo,
  onOpenExportModal,
  onOpenShortcuts,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, []);

  const activeRendering = exportJobs.find((j) => j.status === 'rendering' || j.status === 'queued');

  return (
    <header className="h-12 shrink-0 bg-[#16181D] border-b border-[#272B33] px-3 flex items-center justify-between gap-4 select-none z-30">
      {/* Left Zone: Brand + Project Menu */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-md bg-[#00C4CC] flex items-center justify-center text-[#090A0C]">
            <Film className="w-4 h-4" />
          </div>
          <span className="text-sm font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            映剪 Studio
          </span>
        </div>

        <div className="h-4 w-px bg-[#2A2E37] shrink-0" />

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-label="工程菜单"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium text-[#D1D5DB] hover:bg-[#23262F] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <span>工程</span>
            <ChevronDown className="w-3.5 h-3.5 text-[#9CA3AF]" />
          </button>

          {menuOpen && (
            <div className="absolute left-0 top-full mt-1 w-48 bg-[#1E2128] border border-[#2F3440] rounded-lg shadow-xl py-1 z-50">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onNewProject();
                }}
                className="w-full px-3 py-2 text-left text-xs text-[#E5E7EB] hover:bg-[#2A2E38] flex items-center gap-2.5"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-[#00C4CC]" />
                <span>新建工程</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenProjectModal();
                }}
                className="w-full px-3 py-2 text-left text-xs text-[#E5E7EB] hover:bg-[#2A2E38] flex items-center gap-2.5"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#9CA3AF]" />
                <span>打开 / 最近工程</span>
              </button>
              <div className="my-1 border-t border-[#2A2E38]" />
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSaveProject();
                }}
                className="w-full px-3 py-2 text-left text-xs text-[#E5E7EB] hover:bg-[#2A2E38] flex items-center justify-between"
              >
                <span className="flex items-center gap-2.5">
                  <Save className="w-3.5 h-3.5 text-[#9CA3AF]" />
                  <span>保存工程</span>
                </span>
                <span className="text-[11px] font-mono-tabular text-[#6B7280]">⌘S</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSaveAsProject();
                }}
                className="w-full px-3 py-2 text-left text-xs text-[#E5E7EB] hover:bg-[#2A2E38] flex items-center gap-2.5"
              >
                <CopyPlus className="w-3.5 h-3.5 text-[#9CA3AF]" />
                <span>另存为工程</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onExportJsonFile();
                }}
                className="w-full px-3 py-2 text-left text-xs text-[#E5E7EB] hover:bg-[#2A2E38] flex items-center gap-2.5"
              >
                <History className="w-3.5 h-3.5 text-[#9CA3AF]" />
                <span>下载工程文件 (.json)</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenProjectModal}
          title="查看工程信息与最近工程"
          className="text-xs font-medium text-white hover:text-[#00C4CC] transition-colors truncate max-w-[200px]"
        >
          {projectName}
        </button>

        <div className="hidden md:flex items-center gap-1.5 text-[11px] text-[#9CA3AF] whitespace-nowrap shrink-0">
          <span>{aspectRatio}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">{fps}fps</span>
        </div>
      </div>

      {/* Center Zone: Save Status + Undo/Redo */}
      <div className="flex items-center gap-3">
        <div
          data-testid="save-status"
          className={`flex items-center gap-1.5 text-xs whitespace-nowrap shrink-0 ${
            isDirty ? 'text-[#F59E0B]' : 'text-[#9CA3AF]'
          }`}
        >
          {isDirty ? (
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
          )}
          <span>{isDirty ? '有未保存改动' : saveStatusText}</span>
        </div>

        <div className="h-4 w-px bg-[#2A2E37] hidden sm:block" />

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="撤销"
            title="撤销 (⌘Z)"
            className="p-1.5 rounded text-[#D1D5DB] hover:bg-[#23262F] disabled:opacity-35 disabled:pointer-events-none transition-colors"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="重做"
            title="重做 (⌘⇧Z)"
            className="p-1.5 rounded text-[#D1D5DB] hover:bg-[#23262F] disabled:opacity-35 disabled:pointer-events-none transition-colors"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Right Zone: Shortcuts + Save + Export CTA */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenShortcuts}
          aria-label="快捷键说明"
          title="快捷键与操作指南"
          className="p-1.5 rounded text-[#9CA3AF] hover:text-white hover:bg-[#23262F] transition-colors"
        >
          <Keyboard className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onSaveProject}
          aria-label="保存"
          className="px-3 py-1.5 rounded text-xs font-medium bg-[#23262F] hover:bg-[#2D313D] text-[#E5E7EB] border border-[#323743] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
        >
          <Save className="w-3.5 h-3.5" />
          <span>保存</span>
        </button>

        <button
          type="button"
          onClick={onOpenExportModal}
          className="px-4 py-1.5 rounded text-xs font-semibold bg-[#00C4CC] hover:bg-[#00D6DF] text-[#090A0C] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
        >
          {activeRendering ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span className="font-mono-tabular">导出中 {activeRendering.progress}%</span>
            </>
          ) : (
            <>
              <Download className="w-3.5 h-3.5" />
              <span>导出</span>
            </>
          )}
        </button>
      </div>
    </header>
  );
};
