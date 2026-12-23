import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_VIDEO_BYTES, uploadVideo, validateVideoFile, videoMimeOf } from '@/lib/video';

afterEach(() => {
  vi.unstubAllGlobals();
});

function fakeFile(overrides: Partial<Pick<File, 'name' | 'type' | 'size'>> = {}) {
  return { name: 'clip.mp4', type: 'video/mp4', size: 1024, ...overrides };
}

describe('发送前的视频校验', () => {
  it('接受 MP4 和 WebM', () => {
    expect(validateVideoFile(fakeFile())).toBeNull();
    expect(validateVideoFile(fakeFile({ name: 'clip.webm', type: 'video/webm' }))).toBeNull();
  });

  it('安卓文件管理器给不出 MIME 时，按明确的扩展名兜底', () => {
    expect(videoMimeOf(fakeFile({ type: '' }))).toBe('video/mp4');
    expect(videoMimeOf(fakeFile({ name: 'clip.webm', type: 'application/octet-stream' }))).toBe('video/webm');
    expect(videoMimeOf(fakeFile({ name: 'clip.mov', type: 'video/quicktime' }))).toBe('');
  });

  it('拒绝其他格式、空文件和超过 50MB 的视频', () => {
    expect(validateVideoFile(fakeFile({ name: 'clip.mov', type: 'video/quicktime' }))).toBe(
      '只支持 MP4 或 WebM 格式的视频',
    );
    expect(validateVideoFile(fakeFile({ size: 0 }))).toBe('视频文件是空的');
    expect(validateVideoFile(fakeFile({ size: MAX_VIDEO_BYTES + 1 }))).toBe('视频不能超过 50MB');
    expect(validateVideoFile(fakeFile({ size: MAX_VIDEO_BYTES }))).toBeNull();
  });

  it('上传时把 File 直接作为 fetch body，走安卓 CapacitorHttp 的原生文件分支', async () => {
    const file = new File(['fake-mp4-bytes'], 'clip.mp4', { type: 'video/mp4' });
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(
      JSON.stringify({ video: { url: '/api/media/med_test/original', mime: 'video/mp4', bytes: file.size } }),
      { status: 201, headers: { 'content-type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);

    const uploaded = await uploadVideo(file);
    expect(uploaded.url).toBe('/api/media/med_test/original');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/api/media/videos');
    expect(init?.body).toBe(file);
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('video/mp4');
  });
});
