// 与后端通信的唯一出口：统一处理 baseURL、token、客户端标识、错误和本地缓存回退。
// 服务器地址可以在运行时修改，见 src/lib/server-config.ts。
import {
  emitCacheEvent,
  hasCachedResponse,
  isCacheablePath,
  peekCachedResponse,
  readCachedResponse,
  writeCachedResponse,
} from '@/lib/local-cache';
import { notifyDataChanged } from '@/lib/live';
import { getApiBase, getClientKey } from '@/lib/server-config';

const TOKEN_KEY = 'puppy-app:token';

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // 隐私模式下忽略
  }
}

export function isOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function headers(body?: unknown): Record<string, string> {
  const token = getToken();
  const clientKey = getClientKey();
  return {
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(clientKey ? { 'X-Puppy-Client': clientKey } : {}),
  };
}

let offlineNotified = false;
let networkDownUntil = 0;
let preferFreshUntil = 0;
const backgroundRefreshes = new Map<string, Promise<void>>();

// 写操作后短时间内不要先回旧缓存，否则刚加完币、刚发完消息会闪一下旧值。
if (typeof window !== 'undefined') {
  window.addEventListener('puppy:data-changed', () => {
    preferFreshUntil = Date.now() + 3000;
  });
}

/**
 * CapacitorHttp 在安卓上不一定执行 AbortController，单靠 abort 无法结束等待。
 * 这里用 Promise.race 做硬超时，保证注册等写操作不会永远卡在“处理中”。
 */
function fetchWithTimeout(url: string, init: RequestInit, timeout: number) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ApiError(0, '连接超时，请检查网络后重试'));
    }, timeout);
  });
  return Promise.race([
    fetch(url, { ...init, signal: controller.signal }),
    timeoutPromise,
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function cachedFallback<T>(path: string): Promise<T | null> {
  if (!isCacheablePath(path)) return null;
  const cached = await readCachedResponse<T>(path);
  if (cached === null) return null;
  if (!offlineNotified) {
    offlineNotified = true;
    emitCacheEvent('puppy:offline');
  }
  return cached;
}

/** 缓存先返回；后台再拉最新，只有内容真的变了才通知页面重绘。 */
function refreshCacheInBackground(base: string, path: string, timeout: number) {
  if (isOffline() || Date.now() < networkDownUntil) return;
  const key = path;
  if (backgroundRefreshes.has(key)) return;
  const task = (async () => {
    try {
      const response = await fetchWithTimeout(
        `${base}${path}`,
        { method: 'GET', headers: headers() },
        timeout,
      );
      if (response.status === 401) {
        setToken(null);
        return;
      }
      if (!response.ok) return;
      const data = (await response.json()) as unknown;
      const changed = await writeCachedResponse(path, data);
      networkDownUntil = 0;
      if (offlineNotified) {
        offlineNotified = false;
        emitCacheEvent('puppy:online');
      }
      if (changed) notifyDataChanged();
    } catch (error) {
      console.error('[api] 后台刷新失败', path, error);
      networkDownUntil = Date.now() + 15000;
      if (!offlineNotified) {
        offlineNotified = true;
        emitCacheEvent('puppy:offline');
      }
    }
  })();
  backgroundRefreshes.set(key, task);
  void task.finally(() => backgroundRefreshes.delete(key));
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const base = getApiBase();
  if (!base) throw new ApiError(0, '请先在“服务器设置”里填写服务器地址');
  const cacheable = method === 'GET' && isCacheablePath(path);
  const timeout = cacheable ? 8000 : 15000;

  if (method !== 'GET' && isOffline()) {
    throw new ApiError(0, '离线状态只能查看，联网后再操作');
  }

  // 所有可缓存 GET 默认先把本地内容交给页面，再在后台换成最新数据。
  // 刚写完数据的 3 秒内改走网络优先，保证余额、会话排序等不会先闪旧值。
  if (cacheable && (isOffline() || Date.now() >= preferFreshUntil)) {
    const memory = peekCachedResponse<T>(path);
    if (memory !== null) {
      refreshCacheInBackground(base, path, timeout);
      return memory;
    }
    const cached = await readCachedResponse<T>(path);
    if (cached !== null) {
      refreshCacheInBackground(base, path, timeout);
      return cached;
    }
  }

  if (cacheable && isOffline()) {
    throw new ApiError(0, '当前没有网络，这部分内容还没有缓存');
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${base}${path}`,
      {
        method,
        headers: headers(body),
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      timeout,
    );
  } catch (error) {
    console.error('[api] 请求失败', method, path, error);
    networkDownUntil = Date.now() + 15000;
    if (cacheable) {
      const cached = await cachedFallback<T>(path);
      if (cached !== null) return cached;
    }
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, '连不上服务器，请检查手机网络后重试');
  }

  if (!response.ok) {
    let message = '网络不太顺，稍后再试';
    try {
      const data = (await response.json()) as { message?: string };
      if (data.message) message = data.message;
    } catch {
      // 非 JSON 错误体，保留兜底文案
    }
    if (response.status === 401) setToken(null);
    // 401/403/404 等确定性错误不回退缓存，避免把过期权限当成离线。
    throw new ApiError(response.status, message);
  }

  if (offlineNotified) {
    offlineNotified = false;
    emitCacheEvent('puppy:online');
  }
  networkDownUntil = 0;

  if (response.status === 204) return undefined as T;
  const data = (await response.json()) as T;
  if (cacheable) void writeCachedResponse(path, data);
  return data;
}

/** 图片、视频等二进制资源：必须带登录态，不能走 <img src> 直接访问。 */
async function requestBlob(path: string, timeout = 20000): Promise<Blob> {
  if (isOffline()) throw new ApiError(0, '当前没有网络');
  const base = getApiBase();
  if (!base) throw new ApiError(0, '请先在“服务器设置”里填写服务器地址');
  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${base}${path}`,
      {
        method: 'GET',
        headers: headers(),
      },
      timeout,
    );
  } catch {
    throw new ApiError(0, '媒体加载失败');
  }
  if (!response.ok) {
    if (response.status === 401) setToken(null);
    let message = '媒体加载失败';
    try {
      const data = (await response.json()) as { message?: string };
      if (data.message) message = data.message;
    } catch {
      // 二进制错误体忽略
    }
    throw new ApiError(response.status, message);
  }
  const blob = await response.blob();
  if (!blob.size) throw new ApiError(0, '媒体为空');
  return blob;
}

/** 上传视频草稿：直接发送原始二进制，不经过 JSON / base64。 */
async function uploadBinary<T>(
  path: string,
  body: Blob,
  contentType: string,
  timeout = 180000,
): Promise<T> {
  const base = getApiBase();
  if (!base) throw new ApiError(0, '请先在“服务器设置”里填写服务器地址');
  if (isOffline()) throw new ApiError(0, '当前离线，联网后才能上传视频');
  let response: Response;
  try {
    response = await fetchWithTimeout(
      `${base}${path}`,
      {
        method: 'POST',
        headers: { ...headers(), 'Content-Type': contentType },
        // 必须直接传 Blob/File：安卓 CapacitorHttp 的 fetch 补丁只对 File 走原生二进制上传，
        // 转成 ArrayBuffer / Uint8Array 会被它当成 JSON / 文本处理，视频文件会损坏。
        body,
      },
      timeout,
    );
  } catch (error) {
    console.error('[api] 上传失败', path, error);
    networkDownUntil = Date.now() + 15000;
    if (error instanceof ApiError) throw error;
    throw new ApiError(0, '视频上传失败，请检查网络后重试');
  }
  if (!response.ok) {
    let message = '视频上传失败，请稍后再试';
    try {
      const data = (await response.json()) as { message?: string };
      if (data.message) message = data.message;
    } catch {
      // 非 JSON 错误体，保留兜底文案
    }
    if (response.status === 401) setToken(null);
    throw new ApiError(response.status, message);
  }
  if (offlineNotified) {
    offlineNotified = false;
    emitCacheEvent('puppy:online');
  }
  networkDownUntil = 0;
  return (await response.json()) as T;
}

export function hasCachedGet(path: string) {
  return hasCachedResponse(path).catch(() => false);
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  getBlob: (path: string, timeout?: number) => requestBlob(path, timeout),
  upload: <T>(path: string, body: Blob, contentType: string, timeout?: number) =>
    uploadBinary<T>(path, body, contentType, timeout),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return '网络不太顺，稍后再试';
}

/** 让用户点“重试”时真正探测一次服务器，而不是只等下一次心跳。 */
export async function probeServer(): Promise<boolean> {
  const base = getApiBase();
  if (!base) return false;
  try {
    const response = await fetchWithTimeout(
      `${base}/api/health`,
      { method: 'GET', headers: { ...(getClientKey() ? { 'X-Puppy-Client': getClientKey() } : {}) } },
      6000,
    );
    if (!response.ok) throw new ApiError(response.status, '服务器暂时没有响应');
    networkDownUntil = 0;
    if (offlineNotified) {
      offlineNotified = false;
      emitCacheEvent('puppy:online');
    }
    notifyDataChanged();
    return true;
  } catch {
    networkDownUntil = Date.now() + 15000;
    if (!offlineNotified) {
      offlineNotified = true;
      emitCacheEvent('puppy:offline');
    }
    return false;
  }
}
