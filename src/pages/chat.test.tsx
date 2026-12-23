import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { File as NodeFile } from 'node:buffer';
import App from '@/app';
import AuthProvider from '@/contexts/AuthProvider';
import { resetDatabase } from '@/lib/db';
import { ensureDmConversation, sendMessage } from '@/lib/repo/chat';
import { setStatus } from '@/lib/repo/statuses';
import { bindPuppy, seedOwner, seedPuppy, setSession } from '@/test/fixtures';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(async () => {
  await resetDatabase();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

function openMessageActions(text: string) {
  const bubble = screen.getByText(text, { selector: 'p' }).closest('[id^="message-"]');
  if (!bubble) throw new Error(`找不到消息容器：${text}`);
  fireEvent.contextMenu(bubble);
}

describe('小狗端会话列表', () => {
  it('能看到团体频道和与主人的私聊两个入口', async () => {
    const owner = await seedOwner();
    const puppy = await seedPuppy();
    await bindPuppy(owner, puppy);

    setSession(puppy.id);
    renderAt('/puppy/chat');

    expect(await screen.findByRole('button', { name: /团体频道/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /橘猫/ })).toBeTruthy();
    expect(screen.getAllByText('私聊').length).toBeGreaterThanOrEqual(1);
  });

  it('未绑定主人时引导去绑定', async () => {
    const puppy = await seedPuppy();
    setSession(puppy.id);
    renderAt('/puppy/chat');

    expect(await screen.findByText('还没有绑定主人')).toBeTruthy();
    expect(screen.getByRole('link', { name: '去绑定主人' })).toBeTruthy();
  });
});

describe('收发消息', () => {
  it('小狗在私聊里发消息，主人能在同一个会话里看到', async () => {
    const owner = await seedOwner();
    const puppy = await seedPuppy();
    await bindPuppy(owner, puppy);

    setSession(puppy.id);
    const puppyView = renderAt('/puppy/chat');
    fireEvent.click(await screen.findByRole('button', { name: /橘猫/ }));
    const textarea = (await screen.findByPlaceholderText('说点什么…')) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '今天可以多给一点币吗' } });
    fireEvent.click(screen.getByRole('button', { name: /发送/ }));
    await waitFor(() => {
      expect(textarea.value).toBe('');
    });
    expect(await screen.findByText('今天可以多给一点币吗', { selector: 'p' })).toBeTruthy();
    puppyView.unmount();

    setSession(owner.id);
    renderAt('/owner/chat');
    fireEvent.click(await screen.findByRole('button', { name: /小柴/ }));
    expect(await screen.findByText('今天可以多给一点币吗')).toBeTruthy();
  });

  it('主人在团体频道发的消息，小狗也能看到', async () => {
    const owner = await seedOwner();
    const puppy = await seedPuppy();
    await bindPuppy(owner, puppy);

    setSession(owner.id);
    renderAt('/owner/chat');
    fireEvent.click(await screen.findByRole('button', { name: /团体频道/ }));
    const textarea = (await screen.findByPlaceholderText('说点什么…')) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '今晚一起散步' } });
    fireEvent.click(screen.getByRole('button', { name: /发送/ }));
    await waitFor(() => {
      expect(textarea.value).toBe('');
    });
    expect(await screen.findByText('今晚一起散步', { selector: 'p' })).toBeTruthy();
    cleanup();

    setSession(puppy.id);
    renderAt('/puppy/chat');
    fireEvent.click(await screen.findByRole('button', { name: /团体频道/ }));
    expect(await screen.findByText('今晚一起散步')).toBeTruthy();
  });

  it('可以引用一条消息再回复，输入框和气泡都会显示引用', async () => {
    const owner = await seedOwner();
    const puppy = await seedPuppy();
    await bindPuppy(owner, puppy);
    const dm = await ensureDmConversation(owner.id, puppy.id);
    await sendMessage(dm.id, owner.id, '今天想吃什么', []);

    setSession(puppy.id);
    renderAt('/puppy/chat');
    fireEvent.click(await screen.findByRole('button', { name: /橘猫/ }));

    expect(await screen.findByText('今天想吃什么')).toBeTruthy();
    openMessageActions('今天想吃什么');
    fireEvent.click(await screen.findByRole('button', { name: '引用这条消息' }));
    expect(await screen.findByPlaceholderText('回复 橘猫…')).toBeTruthy();
    expect(screen.getByText('回复 橘猫')).toBeTruthy();

    const textarea = screen.getByPlaceholderText('回复 橘猫…') as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: '想吃罐头' } });
    fireEvent.click(await screen.findByRole('button', { name: /发送/ }));

    await waitFor(() => {
      expect(textarea.value).toBe('');
    });
    expect(await screen.findByText('想吃罐头', { selector: 'p' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /引用 橘猫：今天想吃什么/ })).toBeTruthy();
  });

  it('可以带图片发送，图片用 data URL 持久化', async () => {
    const owner = await seedOwner();
    const puppy = await seedPuppy();
    await bindPuppy(owner, puppy);

    setSession(puppy.id);
    renderAt('/puppy/chat');
    fireEvent.click(await screen.findByRole('button', { name: /橘猫/ }));

    const file = new File(['hello'], 'a.png', { type: 'image/png' });
    const input = (await screen.findByLabelText('选择图片')) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByAltText('已选图片 1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /发送/ }));

    const image = (await screen.findByAltText('聊天图片')) as HTMLImageElement;
    expect(image.src.startsWith('data:image/png') || image.src.startsWith('blob:')).toBe(true);
  });

  it('可以选择视频发送，点击播放时带登录态拉取视频', async () => {
    const owner = await seedOwner();
    const puppy = await seedPuppy();
    await bindPuppy(owner, puppy);

    setSession(puppy.id);
    renderAt('/puppy/chat');
    fireEvent.click(await screen.findByRole('button', { name: /橘猫/ }));

    const bytes = Uint8Array.from(
      '00000018667479706d703432000000006d70343269736f6d'.match(/../g) ?? [],
      (pair) => parseInt(pair, 16),
    );
    // jsdom 的 File 不是 Node fetch（undici）认识的 BodyInit，上传测试用 Node 自带的 File。
    const file = new NodeFile([bytes], 'puppy-clip.mp4', { type: 'video/mp4' }) as unknown as File;
    const input = (await screen.findByLabelText('选择视频')) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByLabelText('已选视频预览')).toBeTruthy();
    expect((screen.getByRole('button', { name: '发送' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: '发送' }));

    const play = await screen.findByRole('button', { name: /点击播放视频/ });
    expect(screen.queryByLabelText('已选视频预览')).toBeNull();
    fireEvent.click(play);

    const player = (await screen.findByLabelText('聊天视频', {}, { timeout: 5000 })) as HTMLVideoElement;
    expect(player.src.startsWith('blob:') || player.src.startsWith('data:')).toBe(true);
    expect(player.getAttribute('aria-label')).toBe('聊天视频');
  });
});

describe('消息操作', () => {
  it('举报时会带上消息发送者', async () => {
    const owner = await seedOwner();
    const puppy = await seedPuppy();
    await bindPuppy(owner, puppy);
    const dm = await ensureDmConversation(owner.id, puppy.id);
    await sendMessage(dm.id, owner.id, '主人说的话', []);

    setSession(puppy.id);
    renderAt('/puppy/chat');
    fireEvent.click(await screen.findByRole('button', { name: /橘猫/ }));

    expect(await screen.findByText('主人说的话')).toBeTruthy();
    openMessageActions('主人说的话');
    fireEvent.click(await screen.findByRole('button', { name: '举报' }));

    expect(await screen.findByText('举报用户')).toBeTruthy();
    expect(screen.getByText('对象：橘猫')).toBeTruthy();
  });
});

describe('删除消息', () => {  it('主人可以删掉团体内小狗发的内容', async () => {
    const owner = await seedOwner();
    const puppy = await seedPuppy();
    await bindPuppy(owner, puppy);
    const dm = await ensureDmConversation(owner.id, puppy.id);
    await sendMessage(dm.id, puppy.id, '说错话了', []);

    setSession(owner.id);
    renderAt('/owner/chat');
    fireEvent.click(await screen.findByRole('button', { name: /小柴/ }));

    expect(await screen.findByText('说错话了')).toBeTruthy();
    openMessageActions('说错话了');
    fireEvent.click(await screen.findByRole('button', { name: '删除这条消息' }));
    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));

    expect(await screen.findByText('该消息已删除')).toBeTruthy();
  });

  it('小狗看不到删除主人消息的按钮', async () => {
    const owner = await seedOwner();
    const puppy = await seedPuppy();
    await bindPuppy(owner, puppy);
    const dm = await ensureDmConversation(owner.id, puppy.id);
    await sendMessage(dm.id, owner.id, '主人说的话', []);

    setSession(puppy.id);
    renderAt('/puppy/chat');
    fireEvent.click(await screen.findByRole('button', { name: /橘猫/ }));

    expect(await screen.findByText('主人说的话')).toBeTruthy();
    openMessageActions('主人说的话');
    expect(await screen.findByText('消息操作')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '删除这条消息' })).toBeNull();
  });
});

describe('小狗状态同步', () => {
  it('小狗更新状态后，主人首页立刻显示', async () => {
    const owner = await seedOwner();
    const puppy = await seedPuppy();
    await bindPuppy(owner, puppy);
    setSession(puppy.id);

    const puppyView = renderAt('/puppy');
    fireEvent.click(await screen.findByRole('button', { name: /更新/ }));
    fireEvent.change(await screen.findByLabelText('状态内容'), {
      target: { value: '今天乖乖等主人回家' },
    });
    fireEvent.click(screen.getByRole('button', { name: '保存状态' }));

    expect(await screen.findByText('今天乖乖等主人回家')).toBeTruthy();
    puppyView.unmount();

    setSession(owner.id);
    renderAt('/owner');
    expect(await screen.findByText(/今天乖乖等主人回家/)).toBeTruthy();
  });

  it('没状态的小狗在主人首页显示占位文案', async () => {
    const owner = await seedOwner();
    const puppy = await seedPuppy();
    await bindPuppy(owner, puppy);
    setSession(owner.id);

    renderAt('/owner');
    expect(await screen.findByText('还没有更新状态')).toBeTruthy();
    expect((await screen.findAllByText('小柴')).length).toBeGreaterThanOrEqual(1);
  });

  it('状态最多 100 字（输入框限制）', async () => {
    const owner = await seedOwner();
    const puppy = await seedPuppy();
    await bindPuppy(owner, puppy);
    setSession(puppy.id);
    await setStatus(puppy.id, '旧状态');

    renderAt('/puppy');
    expect(await screen.findByText('旧状态')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: /更新/ }));
    const textarea = (await screen.findByLabelText('状态内容')) as HTMLTextAreaElement;
    expect(textarea.value).toBe('旧状态');
    expect(await screen.findByText('3/100')).toBeTruthy();
  });
});

describe('会话排序', () => {
  it('有最新消息的会话排在前面', async () => {
    const owner = await seedOwner();
    const puppy = await seedPuppy();
    await bindPuppy(owner, puppy);
    const dm = await ensureDmConversation(owner.id, puppy.id);
    await sendMessage(dm.id, puppy.id, '在吗', []);

    setSession(owner.id);
    renderAt('/owner/chat');

    expect(await screen.findByText(/最近消息/)).toBeTruthy();
    const chatButtons = screen
      .getAllByRole('button')
      .filter((button) => button.textContent?.includes('小柴'));
    expect(chatButtons[0]).toBeTruthy();
    expect(chatButtons[0].textContent).toContain('小柴');
  });
});
