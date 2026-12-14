import { existsSync, mkdirSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

/** 展开 ~ 开头的本地路径 */
export function expandUserPath(raw: unknown): string {
  const s = String(raw || '').trim()
  if (!s) return ''
  if (s === '~') return homedir()
  if (s.startsWith('~/')) return join(homedir(), s.slice(2))
  return s
}

/** 校验本地文件存在、是普通文件且非空 */
export function validateReadableFile(
  rawPath: unknown,
  label = '文件',
): { ok: true; path: string; sizeBytes: number } | { ok: false; message: string; suggestion?: string } {
  const resolved = expandUserPath(rawPath)
  if (!resolved) {
    return {
      ok: false,
      message: `请提供本地${label}路径`,
      suggestion: `请传入有效的本地${label}绝对路径（支持 ~ 开头）。`,
    }
  }
  if (!existsSync(resolved)) {
    return {
      ok: false,
      message: `找不到指定的${label}：${resolved}`,
      suggestion: '请确认文件路径正确且未被移动或删除。',
    }
  }
  try {
    const st = statSync(resolved)
    if (!st.isFile() || st.size <= 0) {
      return {
        ok: false,
        message: `${label}为空或不是有效文件：${resolved}`,
        suggestion: '请检查文件是否完整后重试。',
      }
    }
    return { ok: true, path: resolved, sizeBytes: st.size }
  } catch {
    return {
      ok: false,
      message: `无法读取${label}属性：${resolved}`,
      suggestion: '请检查文件读写权限。',
    }
  }
}

/** 确保输出文件的父目录存在 */
export function ensureParentDir(filePath: string): void {
  mkdirSync(dirname(filePath), { recursive: true })
}

/** 为工具产物生成默认输出路径（落在 ~/.dsh/toolbox-out 或系统临时目录） */
export function makeToolboxOutputPath(prefix: string, ext: string, customDir?: string): string {
  const cleanExt = ext.startsWith('.') ? ext : `.${ext}`
  const dir = customDir
    ? expandUserPath(customDir)
    : join(homedir(), '.dsh', 'toolbox-out')
  try {
    mkdirSync(dir, { recursive: true })
    return join(dir, `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}${cleanExt}`)
  } catch {
    const fallbackDir = join(tmpdir(), 'xiaocong-toolbox-out')
    mkdirSync(fallbackDir, { recursive: true })
    return join(fallbackDir, `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}${cleanExt}`)
  }
}
