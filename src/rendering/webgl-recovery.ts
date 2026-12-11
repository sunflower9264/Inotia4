import type Phaser from 'phaser';
import { phaserGameRendererInternals, phaserRendererInternals } from './phaser-internals.ts';

/**
 * Phaser 的 WebGL 丢失/恢复事件名。
 *
 * 值必须与 `Phaser.Renderer.Events.LOSE_WEBGL` / `RESTORE_WEBGL` 一致。这里不运行时导入 Phaser：
 * 本模块会被 Node 单元测试间接加载，Phaser 的浏览器入口在 Node 下没有 `window`。
 */
const LOSE_WEBGL_EVENT = 'losewebgl';
const RESTORE_WEBGL_EVENT = 'restorewebgl';

export interface WebGLDisplayHealth {
  readonly rendererContextLost: boolean;
  readonly glContextLost: boolean;
  readonly drawingBufferWidth: number | null;
  readonly drawingBufferHeight: number | null;
  readonly canvasWidth: number | null;
  readonly canvasHeight: number | null;
  readonly glError: number | null;
  readonly healthy: boolean;
}

function onGameRendererEvent(game: Phaser.Game | undefined, event: string, listener: () => void): () => void {
  const renderer = phaserGameRendererInternals(game);
  if (typeof renderer?.on !== 'function') return () => {};
  renderer.on(event, listener);
  return () => renderer.off?.(event, listener);
}

export function onGameWebGLLost(game: Phaser.Game | undefined, listener: () => void): () => void {
  return onGameRendererEvent(game, LOSE_WEBGL_EVENT, listener);
}

export function onGameWebGLRestore(game: Phaser.Game | undefined, listener: () => void): () => void {
  return onGameRendererEvent(game, RESTORE_WEBGL_EVENT, listener);
}

export function isWebGLContextLost(scene: Phaser.Scene): boolean {
  const renderer = phaserRendererInternals(scene);
  return renderer?.contextLost === true || renderer?.gl?.isContextLost?.() === true;
}

export function probeWebGLDisplay(game: Phaser.Game | undefined): WebGLDisplayHealth {
  const renderer = phaserGameRendererInternals(game);
  const gl = renderer?.gl;
  const canvas = game?.canvas;
  const rendererContextLost = renderer?.contextLost === true;
  const glContextLost = gl?.isContextLost?.() === true;
  const drawingBufferWidth = typeof gl?.drawingBufferWidth === 'number' ? gl.drawingBufferWidth : null;
  const drawingBufferHeight = typeof gl?.drawingBufferHeight === 'number' ? gl.drawingBufferHeight : null;
  const canvasWidth = typeof canvas?.width === 'number' ? canvas.width : null;
  const canvasHeight = typeof canvas?.height === 'number' ? canvas.height : null;
  const glError = gl && !glContextLost && typeof gl.getError === 'function' ? gl.getError() : null;
  const drawingBufferZero = (canvasWidth ?? 0) > 0 && (canvasHeight ?? 0) > 0
    && ((drawingBufferWidth !== null && drawingBufferWidth <= 0) || (drawingBufferHeight !== null && drawingBufferHeight <= 0));
  return {
    rendererContextLost,
    glContextLost,
    drawingBufferWidth,
    drawingBufferHeight,
    canvasWidth,
    canvasHeight,
    glError,
    healthy: !rendererContextLost && !glContextLost && !drawingBufferZero,
  };
}

export function markSilentWebGLContextLost(game: Phaser.Game | undefined): boolean {
  const renderer = phaserGameRendererInternals(game);
  if (!renderer || renderer.gl?.isContextLost?.() !== true || renderer.contextLost === true) return false;
  renderer.contextLost = true;
  return true;
}

/**
 * 切回前台时强制重建默认绘图缓冲与 WebGL 状态机，并轻触 CSS 合成层触发浏览器重新挂载表面。
 * 对上下文已丢失的画布只补齐 `renderer.contextLost` 标记并返回 `false`，交由后续恢复流程接管。
 */
export function refreshWebGLSurface(game: Phaser.Game | undefined): boolean {
  const renderer = phaserGameRendererInternals(game);
  const canvas = game?.canvas;
  if (renderer?.contextLost === true || renderer?.gl?.isContextLost?.() === true) {
    markSilentWebGLContextLost(game);
    return false;
  }
  if (!canvas) return false;
  const width = Math.round(game?.scale?.width ?? canvas.width);
  const height = Math.round(game?.scale?.height ?? canvas.height);
  if (width > 0 && height > 0) {
    canvas.width = width;
    canvas.height = height;
    renderer?.resize?.(width, height);
    renderer?.glWrapper?.update?.(undefined, true);
  }
  if (canvas.style) {
    const prevTransform = canvas.style.transform;
    canvas.style.transform = prevTransform ? `${prevTransform} translateZ(0)` : 'translateZ(0)';
    canvas.getBoundingClientRect?.();
    canvas.style.transform = prevTransform;
  }
  return true;
}

/** 等引擎重建资源后再合成；超时和场景取消都结束等待。 */
export function waitForWebGLRestore(scene: Phaser.Scene, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (!isWebGLContextLost(scene)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); off(); signal.removeEventListener('abort', abort); };
    const abort = () => { cleanup(); reject(signal.reason); };
    const restored = () => { if (!isWebGLContextLost(scene)) { cleanup(); resolve(); } };
    const off = onWebGLRestore(scene, restored);
    const timer = setTimeout(() => {
      cleanup(); reject(new Error('绘图服务未能恢复，请重新打开游戏后读取存档。'));
    }, 15000);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort(); else restored();
  });
}

/** 合成纹理同时受纹理和绘图缓冲的边长限制。 */
export function webGLTextureLimit(scene: Phaser.Scene): number {
  const renderer = phaserRendererInternals(scene);
  const gl = renderer?.gl;
  if (!gl) return 2048;
  const limits = [gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)]
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0);
  return Math.min(2048, ...limits);
}

/**
 * 监听 Phaser 的 WebGL 恢复事件。
 *
 * Phaser 会自己重建着色器、缓冲区和已加载图片的纹理；但衣柜用 DynamicTexture
 * 合成的人工外观、滚动区的动态遮罩都只有显存副本，必须由持有者在恢复后重画。
 * 事件名集中在 `RESTORE_WEBGL_EVENT`，别在调用处手写字符串。
 */
export function onWebGLRestore(scene: Phaser.Scene, listener: () => void): () => void {
  return onGameWebGLRestore(scene.game, listener);
}
