// EXPORTS: MAX_VIDEO_BYTES, MAX_VIDEOS, VIDEO_INPUT_ACCEPT, IVideoUpload, videoMimeOf,
//          validateVideoFile, uploadVideo

import { api } from '@/lib/api';

/** 单个视频上限 50MB，与服务端 MAX_VIDEO_BYTES 保持一致。 */
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
export const MAX_VIDEOS = 1;
export const VIDEO_INPUT_ACCEPT = '.mp4,.webm,video/mp4,video/webm';

const VIDEO_TYPES = ['video/mp4', 'video/webm'];

export interface IVideoUpload {
  url: string;
  mime: string;
  bytes: number;
}

/** 有些安卓文件管理器给不出 MIME，只能在扩展名明确时兜底；其余不认识的一律拒绝。 */
export function videoMimeOf(file: Pick<File, 'name' | 'type'>): string {
  const declared = (file.type || '').toLowerCase();
  if (VIDEO_TYPES.includes(declared)) return declared;
  if (declared && declared !== 'application/octet-stream') return '';
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  if (ext === 'mp4') return 'video/mp4';
  if (ext === 'webm') return 'video/webm';
  return '';
}

export function validateVideoFile(file: Pick<File, 'name' | 'type' | 'size'>): string | null {
  if (!videoMimeOf(file)) return '只支持 MP4 或 WebM 格式的视频';
  if (file.size <= 0) return '视频文件是空的';
  if (file.size > MAX_VIDEO_BYTES) return '视频不能超过 50MB';
  return null;
}

/** 视频选择后先上传为草稿，发送消息时只携带返回的媒体地址。 */
export async function uploadVideo(file: File): Promise<IVideoUpload> {
  const problem = validateVideoFile(file);
  if (problem) throw new Error(problem);
  const mime = videoMimeOf(file);
  const data = await api.upload<{ video: IVideoUpload }>('/api/media/videos', file, mime, 180000);
  if (!data?.video?.url || !data.video.url.startsWith('/api/media/')) {
    throw new Error('视频上传失败，请重试');
  }
  return data.video;
}
