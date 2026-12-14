import { ExportJob, ProjectData, RecentProjectMeta } from '../types/editor';
import { computeProjectDuration } from './timelineMath';

const PROJECTS_INDEX_KEY = 'yingjian_recent_projects_v1';
const PROJECT_PREFIX = 'yingjian_project_v1_';
const ACTIVE_PROJECT_ID_KEY = 'yingjian_active_project_id_v1';
const EXPORT_HISTORY_KEY = 'yingjian_export_history_v1';

const DB_NAME = 'yingjian_studio_db';
const DB_VERSION = 1;
const BLOB_STORE = 'blobs';

function openStudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BLOB_STORE)) {
        db.createObjectStore(BLOB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveBlobToDb(key: string, blob: Blob): Promise<void> {
  try {
    const db = await openStudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readwrite');
      tx.objectStore(BLOB_STORE).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // fallback silently when IDB unavailable
  }
}

export async function loadBlobFromDb(key: string): Promise<Blob | null> {
  try {
    const db = await openStudioDb();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(BLOB_STORE, 'readonly');
      const req = tx.objectStore(BLOB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export function listRecentProjects(): RecentProjectMeta[] {
  try {
    const raw = localStorage.getItem(PROJECTS_INDEX_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as RecentProjectMeta[];
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveProjectToStorage(project: ProjectData): void {
  const updated: ProjectData = {
    ...project,
    updatedAt: Date.now(),
  };

  // Strip transient object URLs if indexedDbKey exists so reload rehydrates cleanly
  const serializable: ProjectData = {
    ...updated,
    mediaAssets: updated.mediaAssets.map((a) => ({
      ...a,
      src: a.indexedDbKey ? '' : a.src,
      proxySrc: a.indexedDbKey ? '' : a.proxySrc,
      thumbnailUrl: a.indexedDbKey && a.type !== 'image' ? a.thumbnailUrl : a.indexedDbKey ? '' : a.thumbnailUrl,
    })),
  };

  try {
    localStorage.setItem(`${PROJECT_PREFIX}${updated.id}`, JSON.stringify(serializable));
    localStorage.setItem(ACTIVE_PROJECT_ID_KEY, updated.id);

    const meta: RecentProjectMeta = {
      id: updated.id,
      name: updated.name,
      aspectRatio: updated.aspectRatio,
      fps: updated.fps,
      duration: computeProjectDuration(updated.clips),
      updatedAt: updated.updatedAt,
      thumbnailUrl: updated.mediaAssets.find((a) => a.thumbnailUrl && !a.missing)?.thumbnailUrl,
    };
    const recent = listRecentProjects().filter((p) => p.id !== updated.id);
    recent.unshift(meta);
    localStorage.setItem(PROJECTS_INDEX_KEY, JSON.stringify(recent.slice(0, 12)));
  } catch {
    // ignore quota exceeded
  }
}

export async function loadProjectFromStorage(projectId: string): Promise<ProjectData | null> {
  try {
    const raw = localStorage.getItem(`${PROJECT_PREFIX}${projectId}`);
    if (!raw) return null;
    const project = JSON.parse(raw) as ProjectData;

    // Rehydrate blobs from IndexedDB if present
    const rehydratedAssets = await Promise.all(
      project.mediaAssets.map(async (asset) => {
        if (!asset.indexedDbKey) return asset;
        const blob = await loadBlobFromDb(asset.indexedDbKey);
        if (!blob) {
          return { ...asset, missing: true, src: '', proxySrc: '' };
        }
        const url = URL.createObjectURL(blob);
        return {
          ...asset,
          src: url,
          proxySrc: url,
          thumbnailUrl: asset.type === 'image' ? url : asset.thumbnailUrl,
          missing: false,
        };
      })
    );

    localStorage.setItem(ACTIVE_PROJECT_ID_KEY, project.id);
    return { ...project, mediaAssets: rehydratedAssets };
  } catch {
    return null;
  }
}

export function getLastActiveProjectId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_PROJECT_ID_KEY);
  } catch {
    return null;
  }
}

export function deleteProjectFromStorage(projectId: string): void {
  try {
    localStorage.removeItem(`${PROJECT_PREFIX}${projectId}`);
    const recent = listRecentProjects().filter((p) => p.id !== projectId);
    localStorage.setItem(PROJECTS_INDEX_KEY, JSON.stringify(recent));
    if (getLastActiveProjectId() === projectId) {
      localStorage.removeItem(ACTIVE_PROJECT_ID_KEY);
    }
  } catch {
    // ignore
  }
}

export function loadExportHistory(): ExportJob[] {
  try {
    const raw = localStorage.getItem(EXPORT_HISTORY_KEY);
    if (!raw) return [];
    const items = JSON.parse(raw) as ExportJob[];
    // Strip stale blob URLs from previous page sessions, keep metadata & path
    return items.map((item) => ({
      ...item,
      status: item.status === 'rendering' || item.status === 'queued' ? 'failed' : item.status,
      outputUrl: undefined,
    }));
  } catch {
    return [];
  }
}

export function saveExportHistory(jobs: ExportJob[]): void {
  try {
    const serializable = jobs.slice(0, 20).map((j) => ({
      ...j,
      outputUrl: undefined,
    }));
    localStorage.setItem(EXPORT_HISTORY_KEY, JSON.stringify(serializable));
  } catch {
    // ignore
  }
}
