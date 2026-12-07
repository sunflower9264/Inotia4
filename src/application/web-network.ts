/**
 * Web 资源包同步用的网络读写助手：请求、响应体读取与超时取消。
 *
 * 超时不仅让 Promise 落空，还会 abort 底层请求或 cancel 读流。
 * 服务器返回响应头后卡住响应体时，连接不会被一直晾着。
 */

export interface TimedFetch {
  readonly response: Response;
  /** abort 底层请求与响应体；超时或外部取消时调用。 */
  abort(reason?: unknown): void;
  /** 释放请求级监听与计时器，但不 abort。 */
  release(): void;
}

interface ReadBodyOptions {
  label: string;
  idleTimeoutMs: number;
  signal?: AbortSignal;
  expectedBytes?: number;
  onChunk?: (loaded: number) => void;
  onStall?: () => void;
}

/**
 * 给 Promise 加超时与外部取消。
 *
 * 超时触发时先调用 `onTimeout`（用于 abort 底层请求或 cancel 读流），再拒绝。
 */
export function withTimeout<T>(
  work: Promise<T>,
  timeoutMs: number,
  label: string,
  signal?: AbortSignal,
  onTimeout?: () => void,
): Promise<T> {
  if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException('已取消', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const cleanup = (): void => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(signal?.reason ?? new DOMException('已取消', 'AbortError'));
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        onTimeout?.();
      } catch {
        /* 取消失败时超时仍要生效 */
      }
      reject(new Error(`${label}超时`));
    }, timeoutMs);
    (timer as { unref?: () => void }).unref?.();
    signal?.addEventListener('abort', onAbort, { once: true });
    work.then(
      value => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      error => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      },
    );
  });
}

/**
 * 带超时的 fetch。
 *
 * 超时只覆盖到响应头。返回的 `abort` 会连响应体一起取消，
 * 调用方读完响应体后再 `release()` 释放监听。
 */
export function fetchWithTimeout(
  fetchImpl: (input: string, init?: RequestInit) => Promise<Response>,
  input: string,
  init: RequestInit,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  label: string,
): Promise<TimedFetch> {
  if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException('已取消', 'AbortError'));
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;
  let fail: ((error: unknown) => void) | undefined;
  const cleanup = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    signal?.removeEventListener('abort', onExternalAbort);
  };
  const onExternalAbort = (): void => {
    controller.abort(signal?.reason);
    fail?.(signal?.reason ?? new DOMException('已取消', 'AbortError'));
  };
  return new Promise<TimedFetch>((resolve, reject) => {
    fail = (error: unknown): void => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    timer = setTimeout(() => {
      const reason = new DOMException(`${label}超时`, 'TimeoutError');
      controller.abort(reason);
      fail?.(reason);
    }, timeoutMs);
    (timer as { unref?: () => void }).unref?.();
    signal?.addEventListener('abort', onExternalAbort, { once: true });
    fetchImpl(input, { ...init, signal: controller.signal }).then(
      response => {
        if (settled) return;
        settled = true;
        // 响应头已到，头部超时计时器退役；controller 保留到 release，用来取消响应体。
        if (timer !== undefined) {
          clearTimeout(timer);
          timer = undefined;
        }
        resolve({
          response,
          abort: (reason?: unknown) => controller.abort(reason),
          release: cleanup,
        });
      },
      fail,
    );
  });
}

async function readBodyBytes(response: Response, options: ReadBodyOptions): Promise<Uint8Array<ArrayBuffer>> {
  const reader = response.body?.getReader();
  if (!reader) {
    const buffer = await withTimeout(
      response.arrayBuffer(),
      options.idleTimeoutMs,
      options.label,
      options.signal,
      () => {
        options.onStall?.();
        try {
          void response.body?.cancel().catch(() => { /* 尽力取消响应体 */ });
        } catch {
          /* 流已锁定，交给 request abort 处理 */
        }
      },
    );
    const bytes = new Uint8Array(buffer);
    options.onChunk?.(bytes.byteLength);
    return bytes;
  }
  const chunks: Uint8Array[] = [];
  let received = 0;
  try {
    while (true) {
      options.signal?.throwIfAborted();
      const { done, value } = await withTimeout(
        reader.read(),
        options.idleTimeoutMs,
        options.label,
        options.signal,
        options.onStall,
      );
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        received += value.byteLength;
        if (options.expectedBytes !== undefined && received > options.expectedBytes) {
          throw new Error(`资源包体积超出清单声明（期望 ${options.expectedBytes}，已收 ${received}）`);
        }
        options.onChunk?.(received);
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      /* 流已关闭或已出错时忽略 */
    }
    try {
      reader.releaseLock();
    } catch {
      /* 读请求尚未清空时忽略 */
    }
  }
  const combined = new Uint8Array(received);
  let cursor = 0;
  for (const chunk of chunks) {
    combined.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  return combined;
}

export interface StreamResponseOptions {
  expectedBytes: number;
  idleTimeoutMs: number;
  label: string;
  signal?: AbortSignal;
  onChunk?: (loaded: number) => void;
  onStall?: () => void;
}

/** 分包响应体读取：每个 chunk 有独立空闲超时，超时取消读流。 */
export function streamResponseBytes(response: Response, options: StreamResponseOptions): Promise<Uint8Array<ArrayBuffer>> {
  return readBodyBytes(response, options);
}

export interface ReadJsonOptions {
  idleTimeoutMs: number;
  label: string;
  signal?: AbortSignal;
  onStall?: () => void;
}

/** 清单响应体读取：响应头已到但 body 卡住时同样受空闲超时约束。 */
export async function readResponseJson(response: Response, options: ReadJsonOptions): Promise<unknown> {
  const bytes = await readBodyBytes(response, options);
  return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
}
