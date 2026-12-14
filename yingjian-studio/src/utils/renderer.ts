import { ExportSettings, LutPreset, MediaAsset, ProjectData, TimelineClip } from '../types/editor';
import { clamp, getCanvasDimensions } from './timelineMath';

export interface RenderContextAssets {
  images: Map<string, HTMLImageElement>;
  videos: Map<string, HTMLVideoElement>;
}

export function getLutCssFilter(lut: LutPreset, intensity: number): string {
  const t = clamp(intensity / 100, 0, 1);
  if (lut === 'none' || t <= 0) return 'none';
  switch (lut) {
    case 'cinematic':
      return `contrast(${1 + 0.18 * t}) saturate(${1 - 0.12 * t}) brightness(${1 - 0.04 * t})`;
    case 'tealOrange':
      return `contrast(${1 + 0.16 * t}) saturate(${1 + 0.25 * t}) sepia(${0.15 * t})`;
    case 'warmFilm':
      return `sepia(${0.32 * t}) saturate(${1 + 0.15 * t}) brightness(${1 + 0.05 * t})`;
    case 'mono':
      return `grayscale(${t}) contrast(${1 + 0.22 * t})`;
    default:
      return 'none';
  }
}

export function renderTimelineFrameToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  project: ProjectData,
  time: number,
  loaded: RenderContextAssets,
  options?: { isProxy?: boolean; showSafeZones?: boolean; selectedClipId?: string | null }
): { activeHeavyEffects: boolean } {
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#090A0C';
  ctx.fillRect(0, 0, width, height);

  const trackVisible = (trackId: string) => {
    const t = project.tracks.find((tr) => tr.id === trackId);
    return t ? t.visible : true;
  };

  let activeHeavyEffects = false;

  // 1. Video / Image Clips
  const videoClips = project.clips
    .filter((c) => (c.kind === 'video' || c.kind === 'image') && trackVisible(c.trackId))
    .sort((a, b) => a.startTime - b.startTime);

  const activeVideoIndex = videoClips.findIndex(
    (c) => time >= c.startTime && time < c.startTime + c.duration
  );

  if (activeVideoIndex !== -1) {
    const clip = videoClips[activeVideoIndex];
    const nextClip = videoClips[activeVideoIndex + 1];
    const asset = project.mediaAssets.find((a) => a.id === clip.assetId);
    const localProgress = (time - clip.startTime) / Math.max(0.01, clip.duration);

    if (
      clip.effects &&
      (clip.effects.lutPreset !== 'none' || clip.effects.chromaKey.enabled || clip.effects.faceAvoid.enabled)
    ) {
      activeHeavyEffects = true;
    }

    const drawVisualClip = (c: TimelineClip, a: MediaAsset | undefined, alphaMultiplier: number, offsetXRatio: number) => {
      if (!a || a.missing) {
        ctx.save();
        ctx.globalAlpha = alphaMultiplier;
        ctx.fillStyle = '#1E1B24';
        ctx.fillRect(0, 0, width, height);
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 3;
        ctx.strokeRect(24, 24, width - 48, height - 48);
        ctx.fillStyle = '#FCA5A5';
        ctx.font = `600 ${Math.round(height * 0.04)}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(`素材路径失效: ${a?.name ?? c.name}`, width / 2, height / 2 - 8);
        ctx.fillStyle = '#9CA3AF';
        ctx.font = `400 ${Math.round(height * 0.026)}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
        ctx.fillText('请在左侧素材库点击“替换素材”重新链接', width / 2, height / 2 + 28);
        ctx.restore();
        return;
      }

      const videoEl = loaded.videos.get(a.id);
      const imgEl = loaded.images.get(a.id);
      const drawable = videoEl && videoEl.readyState >= 2 ? videoEl : imgEl;
      if (!drawable) return;

      const srcW = videoEl && videoEl.videoWidth ? videoEl.videoWidth : imgEl?.naturalWidth || 1920;
      const srcH = videoEl && videoEl.videoHeight ? videoEl.videoHeight : imgEl?.naturalHeight || 1080;

      const tf = c.transform ?? { x: 0, y: 0, scale: 100, rotation: 0, opacity: 100, crop: { top: 0, right: 0, bottom: 0, left: 0 } };
      const kenBurns = c.kind === 'image' ? 1 + localProgress * 0.05 : 1 + Math.sin(localProgress * Math.PI) * 0.02;

      ctx.save();
      ctx.globalAlpha = clamp((tf.opacity / 100) * alphaMultiplier, 0, 1);

      if (c.effects && c.effects.lutPreset !== 'none') {
        ctx.filter = getLutCssFilter(c.effects.lutPreset, c.effects.lutIntensity);
      }

      // Chroma key approximate tint backdrop when enabled
      if (c.effects?.chromaKey.enabled) {
        ctx.fillStyle = '#13202A';
        ctx.fillRect(0, 0, width, height);
      }

      // Apply crop clipping rectangle in canvas coordinates
      const cropLeft = (tf.crop.left / 100) * width;
      const cropTop = (tf.crop.top / 100) * height;
      const cropW = Math.max(10, width * (1 - (tf.crop.left + tf.crop.right) / 100));
      const cropH = Math.max(10, height * (1 - (tf.crop.top + tf.crop.bottom) / 100));
      ctx.beginPath();
      ctx.rect(cropLeft + offsetXRatio * width, cropTop, cropW, cropH);
      ctx.clip();

      // Cover fit math
      const canvasRatio = width / height;
      const srcRatio = srcW / srcH;
      let drawW = width;
      let drawH = height;
      if (srcRatio > canvasRatio) {
        drawH = height;
        drawW = height * srcRatio;
      } else {
        drawW = width;
        drawH = width / srcRatio;
      }

      const cx = width / 2 + (tf.x / 100) * width + offsetXRatio * width;
      const cy = height / 2 + (tf.y / 100) * height;
      ctx.translate(cx, cy);
      ctx.rotate((tf.rotation * Math.PI) / 180);
      const scaleFactor = (tf.scale / 100) * kenBurns;
      ctx.scale(scaleFactor, scaleFactor);

      ctx.drawImage(drawable, -drawW / 2, -drawH / 2, drawW, drawH);

      // Approximate ChromaKey visual cue (soft edge vignette / tint subtraction preview)
      if (c.effects?.chromaKey.enabled) {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = `rgba(0, 196, 204, ${0.08 + (c.effects.chromaKey.similarity / 100) * 0.14})`;
        ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
      }

      ctx.restore();
    };

    // Transition calculation
    const trans = clip.transitionOut;
    const clipEnd = clip.startTime + clip.duration;
    const timeUntilEnd = clipEnd - time;

    if (trans && trans.type !== 'none' && trans.duration > 0 && timeUntilEnd <= trans.duration) {
      const p = clamp(1 - timeUntilEnd / trans.duration, 0, 1);
      if (trans.type === 'crossDissolve' && nextClip) {
        const nextAsset = project.mediaAssets.find((a) => a.id === nextClip.assetId);
        drawVisualClip(clip, asset, 1 - p, 0);
        drawVisualClip(nextClip, nextAsset, p, 0);
      } else if (trans.type === 'dipToBlack') {
        drawVisualClip(clip, asset, 1 - p, 0);
      } else if (trans.type === 'slideLeft' && nextClip) {
        const nextAsset = project.mediaAssets.find((a) => a.id === nextClip.assetId);
        drawVisualClip(clip, asset, 1, -p);
        drawVisualClip(nextClip, nextAsset, 1, 1 - p);
      } else {
        drawVisualClip(clip, asset, 1, 0);
      }
    } else {
      drawVisualClip(clip, asset, 1, 0);
    }

    // Face avoidance guide box when enabled & safe zone or clip selected
    if (clip.effects?.faceAvoid.enabled && (options?.showSafeZones || options?.selectedClipId === clip.id)) {
      const r = clip.effects.faceAvoid.region;
      const rx = ((r.x - r.w / 2) / 100) * width;
      const ry = ((r.y - r.h / 2) / 100) * height;
      const rw = (r.w / 100) * width;
      const rh = (r.h / 100) * height;
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = Math.max(1.5, width / 640);
      ctx.strokeRect(rx, ry, rw, rh);
      const labelText = '人脸避让区 (近似)';
      ctx.font = `600 ${Math.max(11, Math.round(height * 0.021))}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
      const labelW = ctx.measureText(labelText).width + 12;
      ctx.fillStyle = 'rgba(15, 16, 19, 0.82)';
      ctx.fillRect(rx, Math.max(4, ry - 22), labelW, 18);
      ctx.fillStyle = 'rgba(252, 211, 77, 0.98)';
      ctx.fillText(labelText, rx + 6, Math.max(17, ry - 8));
      ctx.restore();
    }
  }

  // 2. Fancy Text / Stickers / Arrows / Title Cards
  const fancyClips = project.clips.filter(
    (c) => c.kind === 'fancyText' && trackVisible(c.trackId) && time >= c.startTime && time < c.startTime + c.duration
  );

  for (const fc of fancyClips) {
    const elapsed = time - fc.startTime;
    const remaining = fc.startTime + fc.duration - time;
    let alpha = 1;
    if (fc.fadeIn > 0 && elapsed < fc.fadeIn) alpha = Math.min(alpha, elapsed / fc.fadeIn);
    if (fc.fadeOut > 0 && remaining < fc.fadeOut) alpha = Math.min(alpha, remaining / fc.fadeOut);

    let animOffsetY = 0;
    let animScale = 1;
    let animOffsetX = 0;
    const animP = clamp(elapsed / 0.35, 0, 1);
    if (fc.animation === 'fadeUp') animOffsetY = (1 - animP) * 18;
    if (fc.animation === 'popIn') animScale = 0.72 + animP * 0.28;
    if (fc.animation === 'slideIn') animOffsetX = (1 - animP) * -40;

    const px = ((fc.posX ?? 50) / 100) * width + animOffsetX;
    const py = ((fc.posY ?? 50) / 100) * height + animOffsetY;
    const scale = ((fc.scale ?? 100) / 100) * animScale;
    const baseFontSize = Math.round(((fc.fontSize ?? 32) / 720) * height);

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(px, py);
    ctx.rotate(((fc.rotation ?? 0) * Math.PI) / 180);
    ctx.scale(scale, scale);

    if (fc.fancyVariant === 'introCard' || fc.fancyVariant === 'outroCard') {
      if (fc.fancyVariant === 'outroCard') {
        ctx.fillStyle = 'rgba(9, 10, 12, 0.72)';
        ctx.fillRect(-width * 0.36, -baseFontSize * 1.4, width * 0.72, baseFontSize * 2.8);
      } else {
        ctx.fillStyle = 'rgba(15, 16, 19, 0.78)';
        ctx.fillRect(-baseFontSize * 6.5, -baseFontSize * 1.1, baseFontSize * 13, baseFontSize * 2.2);
        ctx.fillStyle = fc.accentColor || '#00C4CC';
        ctx.fillRect(-baseFontSize * 6.5, baseFontSize * 1.1 - 4, baseFontSize * 13, 4);
      }
      ctx.fillStyle = fc.color || '#FFFFFF';
      ctx.font = `700 ${baseFontSize}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fc.text || '标题卡片', 0, 0);
    } else if (fc.fancyVariant === 'arrow') {
      const arrowColor = fc.accentColor || '#F59E0B';
      ctx.strokeStyle = arrowColor;
      ctx.fillStyle = arrowColor;
      ctx.lineWidth = Math.max(3, baseFontSize * 0.16);
      ctx.beginPath();
      ctx.moveTo(-baseFontSize * 1.8, 0);
      ctx.lineTo(baseFontSize * 1.2, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(baseFontSize * 1.8, 0);
      ctx.lineTo(baseFontSize * 0.8, -baseFontSize * 0.55);
      ctx.lineTo(baseFontSize * 0.8, baseFontSize * 0.55);
      ctx.closePath();
      ctx.fill();
      if (fc.text) {
        ctx.font = `600 ${Math.round(baseFontSize * 0.72)}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(fc.text, -baseFontSize * 0.2, -baseFontSize * 0.75);
      }
    } else if (fc.fancyVariant === 'popBadge' || fc.fancyVariant === 'sticker') {
      ctx.font = `700 ${baseFontSize}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
      const textW = ctx.measureText(fc.text || '重点').width;
      const padX = baseFontSize * 0.8;
      const boxW = textW + padX * 2;
      const boxH = baseFontSize * 1.85;
      ctx.fillStyle = fc.accentColor || '#F59E0B';
      ctx.beginPath();
      ctx.roundRect(-boxW / 2, -boxH / 2, boxW, boxH, 8);
      ctx.fill();
      ctx.fillStyle = fc.color || '#0F1013';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fc.text || '重点', 0, 1);
    } else {
      // headline
      ctx.font = `700 ${baseFontSize}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(3, baseFontSize * 0.14);
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.strokeText(fc.text || '花字标题', 0, 0);
      ctx.fillStyle = fc.color || '#FFFFFF';
      ctx.fillText(fc.text || '花字标题', 0, 0);
    }
    ctx.restore();
  }

  // 3. Subtitles
  const subClips = project.clips.filter(
    (c) => c.kind === 'subtitle' && trackVisible(c.trackId) && time >= c.startTime && time < c.startTime + c.duration
  );

  for (const sub of subClips) {
    const px = ((sub.posX ?? 50) / 100) * width;
    const py = ((sub.posY ?? 86) / 100) * height;
    const scale = (sub.scale ?? 100) / 100;
    const fontSize = Math.round(((sub.fontSize ?? 26) / 720) * height * scale);
    const text = sub.text || '';
    if (!text) continue;

    ctx.save();
    ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const metrics = ctx.measureText(text);
    const padX = fontSize * 0.7;
    const boxW = metrics.width + padX * 2;
    const boxH = fontSize * 1.65;

    if (sub.stylePreset === 'darkBox' || sub.stylePreset === 'cleanWhite') {
      ctx.fillStyle = sub.bgColor || 'rgba(15, 16, 19, 0.72)';
      ctx.beginPath();
      ctx.roundRect(px - boxW / 2, py - boxH / 2, boxW, boxH, 6);
      ctx.fill();
    }

    if (sub.stylePreset === 'cyanOutline' || sub.stylePreset === 'cinemaYellow') {
      ctx.lineWidth = Math.max(3, fontSize * 0.14);
      ctx.strokeStyle = sub.stylePreset === 'cyanOutline' ? '#004E54' : 'rgba(0,0,0,0.85)';
      ctx.strokeText(text, px, py);
    }

    ctx.fillStyle =
      sub.stylePreset === 'cinemaYellow'
        ? '#FDE047'
        : sub.stylePreset === 'cyanOutline'
          ? '#7DF9FF'
          : sub.color || '#FFFFFF';
    ctx.fillText(text, px, py);
    ctx.restore();
  }

  // 4. Safe Zone Overlay (Broadcast 90% & Title 80%)
  if (options?.showSafeZones) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 196, 204, 0.42)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    ctx.strokeRect(width * 0.05, height * 0.05, width * 0.9, height * 0.9);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.strokeRect(width * 0.1, height * 0.1, width * 0.8, height * 0.8);
    ctx.restore();
  }

  ctx.restore();
  return { activeHeavyEffects };
}

export async function loadProjectRenderAssets(project: ProjectData): Promise<RenderContextAssets> {
  const images = new Map<string, HTMLImageElement>();
  const videos = new Map<string, HTMLVideoElement>();

  await Promise.all(
    project.mediaAssets.map(async (asset) => {
      if (asset.missing || !asset.src) return;
      const isVideoData =
        asset.type === 'video' &&
        (asset.src.startsWith('blob:') || asset.src.endsWith('.mp4') || asset.src.endsWith('.webm') || asset.src.endsWith('.mov'));

      if (isVideoData) {
        await new Promise<void>((resolve) => {
          const vid = document.createElement('video');
          vid.crossOrigin = 'anonymous';
          vid.muted = true;
          vid.playsInline = true;
          vid.preload = 'auto';
          vid.src = asset.src;
          const done = () => {
            videos.set(asset.id, vid);
            resolve();
          };
          vid.onloadeddata = done;
          vid.onerror = () => resolve();
          window.setTimeout(done, 1500);
        });
      }

      if (asset.thumbnailUrl || asset.type === 'image' || !isVideoData) {
        const imgSrc = asset.src || asset.thumbnailUrl;
        if (!imgSrc) return;
        await new Promise<void>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            images.set(asset.id, img);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = imgSrc;
        });
      }
    })
  );

  return { images, videos };
}

export async function exportTimelineToVideo(
  project: ProjectData,
  settings: ExportSettings,
  onProgress: (progress: number) => void,
  signal: AbortSignal
): Promise<{ blob: Blob; mimeType: string }> {
  const dims = getCanvasDimensions(project.aspectRatio, settings.resolution, false);
  // Keep browser canvas render responsive while honoring aspect ratio
  const maxWidth = settings.resolution === '4K' ? 1920 : settings.resolution === '1080p' ? 1280 : 854;
  const scaleDown = dims.width > maxWidth ? maxWidth / dims.width : 1;
  const renderW = Math.round(dims.width * scaleDown);
  const renderH = Math.round(dims.height * scaleDown);

  const canvas = document.createElement('canvas');
  canvas.width = renderW;
  canvas.height = renderH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法初始化 2D 渲染画布');

  const loaded = await loadProjectRenderAssets(project);
  const fps = Math.min(30, project.fps);
  const start = Math.max(0, settings.rangeMode === 'range' ? settings.inTime : 0);
  const rawEnd =
    settings.rangeMode === 'range'
      ? settings.outTime
      : Math.max(2, project.clips.reduce((m, c) => Math.max(m, c.startTime + c.duration), 0));
  const end = Math.max(start + 0.5, rawEnd);
  const totalDuration = end - start;

  const preferredMime =
    settings.format === 'mp4' && typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/mp4')
      ? 'video/mp4'
      : typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';

  const bps = settings.bitrate === '35Mbps' ? 18_000_000 : settings.bitrate === '15Mbps' ? 8_000_000 : 3_500_000;
  const stream = canvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, { mimeType: preferredMime, videoBitsPerSecond: bps });
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stoppedPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: preferredMime }));
    recorder.onerror = () => reject(new Error('视频编码器异常中断'));
  });

  recorder.start(120);

  // Render in accelerated deterministic steps (~3x faster than real-time while producing smooth frames)
  const totalFrames = Math.max(12, Math.ceil(totalDuration * fps));
  const stepMs = 16;

  for (let i = 0; i <= totalFrames; i++) {
    if (signal.aborted) {
      recorder.stop();
      throw new DOMException('已取消导出', 'AbortError');
    }
    const t = start + (i / totalFrames) * totalDuration;
    renderTimelineFrameToCanvas(ctx, renderW, renderH, project, t, loaded, {
      isProxy: false,
      showSafeZones: false,
    });
    onProgress(Math.min(98, Math.round((i / totalFrames) * 98)));
    await new Promise((r) => setTimeout(r, stepMs));
  }

  recorder.stop();
  const blob = await stoppedPromise;
  onProgress(100);
  return { blob, mimeType: preferredMime };
}
