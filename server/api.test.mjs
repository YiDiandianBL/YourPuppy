// 后端接口测试：真实 HTTP + 内存 SQLite，覆盖账号、绑定、积分、商店、状态、聊天、动态、备份规则。
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from './app.mjs';
import { openDb, resetDb } from './db.mjs';

const db = openDb(':memory:');
let server;
let base;
let apkDir;
let mediaDir;
let staticDir;

const request = async (method, path, { token, body, admin } = {}) => {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(admin ? { 'x-admin-token': admin } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  return { status: response.status, data };
};

const MP4_BYTES = Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex');
const uploadVideo = async (token, bytes, mime = 'video/mp4') => {
  const response = await fetch(`${base}/api/media/videos`, {
    method: 'POST',
    headers: {
      'content-type': mime,
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: bytes,
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
};

let counter = 0;
async function register(role, overrides = {}) {
  counter += 1;
  const username = overrides.username ?? `${role}${counter}`;
  const { status, data } = await request('POST', '/api/auth/register', {
    body: {
      username,
      password: 'secret123',
      nickname: overrides.nickname ?? username,
      gender: 'female',
      birthDate: '2000-01-01',
      role,
      acceptedAgreements: true,
      agreementVersion: '2026-12-14',
      ...overrides,
    },
  });
  assert.equal(status, 201, JSON.stringify(data));
  return { token: data.token, user: data.user, username };
}

async function bind(owner, puppy) {
  const sent = await request('POST', '/api/pair-requests', {
    token: owner.token,
    body: { username: puppy.username },
  });
  assert.equal(sent.status, 201, JSON.stringify(sent.data));
  const incoming = await request('GET', '/api/pair-requests/incoming', { token: puppy.token });
  const requestId = incoming.data.requests[0].id;
  const accepted = await request('POST', `/api/pair-requests/${requestId}/respond`, {
    token: puppy.token,
    body: { accept: true },
  });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.data));
}

async function adminLogin() {
  const login = await request('POST', '/api/admin/login', { body: { password: 'test-admin-pass' } });
  assert.equal(login.status, 200, JSON.stringify(login.data));
  return login.data.token;
}

beforeEach(() => {
  resetDb(db);
  counter = 0;
});

before(async () => {
  apkDir = await mkdtemp(join(tmpdir(), 'puppy-apk-'));
  mediaDir = await mkdtemp(join(tmpdir(), 'puppy-media-'));
  staticDir = await mkdtemp(join(tmpdir(), 'puppy-static-'));
  await writeFile(
    join(staticDir, 'admin.html'),
    '<!doctype html><a id="source-link" href="__SOURCE_URL__">source</a>',
  );
  await writeFile(join(apkDir, 'puppy.apk'), Buffer.from('FAKE-APK-BYTES'));
  await writeFile(
    join(apkDir, 'version.json'),
    JSON.stringify({ versionCode: 99, versionName: '9.9.9', notes: '测试版本' }),
  );
  server = createApp({
    db,
    allowTestReset: true,
    apkDir,
    mediaDir,
    staticDir,
    sourceUrl: 'https://example.com/your-fork',
    adminPassword: 'test-admin-pass',
    allowImport: true,
    requireClient: false,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
});

describe('账号', () => {
  it('注册成功返回 token，且不返回密码', async () => {
    const { user } = await register('owner');
    assert.equal(user.role, 'owner');
    assert.equal(user.passwordHash, undefined);
  });

  it('未满 18 岁被拒绝', async () => {
    const { status, data } = await request('POST', '/api/auth/register', {
      body: {
        username: 'young_one',
        password: 'secret123',
        nickname: '小孩',
        gender: 'male',
        birthDate: new Date().getFullYear() - 10 + '-01-01',
        role: 'puppy',
        acceptedAgreements: true,
        agreementVersion: '2026-12-14',
      },
    });
    assert.equal(status, 400);
    assert.match(data.message, /18/);
  });

  it('账户名重复被拒绝', async () => {
    const first = await register('owner');
    const { status, data } = await request('POST', '/api/auth/register', {
      body: {
        username: first.username,
        password: 'secret123',
        nickname: '重复',
        gender: 'male',
        birthDate: '2000-01-01',
        role: 'owner',
        acceptedAgreements: true,
        agreementVersion: '2026-12-14',
      },
    });
    assert.equal(status, 400);
    assert.match(data.message, /已被使用/);
  });

  it('密码错误与账户不存在给出不同提示', async () => {
    const owner = await register('owner');
    const wrong = await request('POST', '/api/auth/login', {
      body: { username: owner.username, password: 'bad-pass' },
    });
    assert.equal(wrong.status, 401);
    assert.match(wrong.data.message, /密码不正确/);

    const missing = await request('POST', '/api/auth/login', {
      body: { username: 'nobody_here', password: 'secret123' },
    });
    assert.equal(missing.status, 401);
    assert.match(missing.data.message, /账户不存在/);
  });

  it('没有 token 时访问受保护接口返回 401', async () => {
    const { status } = await request('GET', '/api/auth/me');
    assert.equal(status, 401);
  });
});

describe('绑定', () => {
  it('一只小狗只能绑定一个主人', async () => {
    const ownerA = await register('owner');
    const ownerB = await register('owner');
    const puppy = await register('puppy');
    await bind(ownerA, puppy);

    const second = await request('POST', '/api/pair-requests', {
      token: ownerB.token,
      body: { username: puppy.username },
    });
    assert.equal(second.status, 400);
    assert.match(second.data.message, /已经有主人/);
  });

  it('一个主人可以绑定多只小狗', async () => {
    const owner = await register('owner');
    const puppyA = await register('puppy');
    const puppyB = await register('puppy');
    await bind(owner, puppyA);
    await bind(owner, puppyB);

    const list = await request('GET', '/api/puppies', { token: owner.token });
    assert.equal(list.status, 200);
    assert.equal(list.data.puppies.length, 2);
  });

  it('小狗不能绑定小狗', async () => {
    const puppyA = await register('puppy');
    const puppyB = await register('puppy');
    const { status } = await request('POST', '/api/pair-requests', {
      token: puppyA.token,
      body: { username: puppyB.username },
    });
    assert.equal(status, 400);
  });
});

describe('puppy 币', () => {
  it('新小狗余额为 0，主人加币后流水正确', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);

    const before = await request('GET', `/api/puppies/${puppy.user.id}/coins`, {
      token: puppy.token,
    });
    assert.equal(before.status, 200);
    assert.equal(before.data.account.balance, 0);

    const added = await request('POST', '/api/coins/adjust', {
      token: owner.token,
      body: { puppyId: puppy.user.id, amount: 30, type: 'add', note: '表现好' },
    });
    assert.equal(added.status, 200);
    assert.equal(added.data.balance, 30);

    const tx = await request('GET', `/api/puppies/${puppy.user.id}/coin-tx`, {
      token: puppy.token,
    });
    assert.equal(tx.data.transactions.length, 1);
    assert.equal(tx.data.transactions[0].note, '表现好');
  });

  it('扣币不能扣成负数', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    await request('POST', '/api/coins/adjust', {
      token: owner.token,
      body: { puppyId: puppy.user.id, amount: 10, type: 'add' },
    });
    const { status, data } = await request('POST', '/api/coins/adjust', {
      token: owner.token,
      body: { puppyId: puppy.user.id, amount: 11, type: 'deduct' },
    });
    assert.equal(status, 400);
    assert.match(data.message, /余额不足/);

    const account = await request('GET', `/api/puppies/${puppy.user.id}/coins`, {
      token: puppy.token,
    });
    assert.equal(account.data.account.balance, 10);
  });

  it('小狗不能给别人加币', async () => {
    const owner = await register('owner');
    const puppyA = await register('puppy');
    const puppyB = await register('puppy');
    await bind(owner, puppyA);
    await bind(owner, puppyB);
    const { status } = await request('POST', '/api/coins/adjust', {
      token: puppyA.token,
      body: { puppyId: puppyB.user.id, amount: 5, type: 'add' },
    });
    assert.equal(status, 403);
  });
});

describe('商店', () => {
  async function shopFixture() {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    await request('POST', '/api/coins/adjust', {
      token: owner.token,
      body: { puppyId: puppy.user.id, amount: 50, type: 'add' },
    });
    const item = await request('POST', '/api/items', {
      token: owner.token,
      body: { name: '看电影', price: 30, expiresAt: '2099-12-31' },
    });
    return { owner, puppy, item: item.data.item };
  }

  it('兑换后扣币并生成快照', async () => {
    const { owner, puppy, item } = await shopFixture();
    const bought = await request('POST', `/api/items/${item.id}/purchase`, { token: puppy.token });
    assert.equal(bought.status, 200);
    assert.equal(bought.data.balance, 20);
    assert.equal(bought.data.redemption.itemName, '看电影');
    assert.equal(bought.data.redemption.price, 30);

    const records = await request('GET', '/api/redemptions', { token: owner.token });
    assert.equal(records.data.redemptions.length, 1);
    assert.equal(records.data.redemptions[0].status, 'pending');
    assert.equal(records.data.redemptions[0].ownerNickname.length > 0, true);
  });

  it('主人确认使用后变已使用，不能重复使用或取消', async () => {
    const { owner, puppy, item } = await shopFixture();
    const bought = await request('POST', `/api/items/${item.id}/purchase`, { token: puppy.token });
    const id = bought.data.redemption.id;

    const puppyTry = await request('POST', `/api/redemptions/${id}/use`, { token: puppy.token });
    assert.equal(puppyTry.status, 403);

    const used = await request('POST', `/api/redemptions/${id}/use`, { token: owner.token });
    assert.equal(used.status, 200);
    assert.equal(used.data.redemption.status, 'used');
    assert.equal(Boolean(used.data.redemption.usedAt), true);

    const again = await request('POST', `/api/redemptions/${id}/use`, { token: owner.token });
    assert.equal(again.status, 400);
    const cancel = await request('POST', `/api/redemptions/${id}/cancel`, { token: owner.token });
    assert.equal(cancel.status, 400);

    const account = await request('GET', `/api/puppies/${puppy.user.id}/coins`, { token: owner.token });
    assert.equal(account.data.account.balance, 20);
  });

  it('主人取消待使用票会全额退币，且只能取消一次', async () => {
    const { owner, puppy, item } = await shopFixture();
    const bought = await request('POST', `/api/items/${item.id}/purchase`, { token: puppy.token });
    const id = bought.data.redemption.id;

    const cancelled = await request('POST', `/api/redemptions/${id}/cancel`, { token: owner.token });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.data.redemption.status, 'cancelled');
    assert.equal(cancelled.data.balance, 50);

    const again = await request('POST', `/api/redemptions/${id}/cancel`, { token: owner.token });
    assert.equal(again.status, 400);
    const use = await request('POST', `/api/redemptions/${id}/use`, { token: owner.token });
    assert.equal(use.status, 400);

    const account = await request('GET', `/api/puppies/${puppy.user.id}/coins`, { token: owner.token });
    assert.equal(account.data.account.balance, 50);
  });

  it('库存为 0 后显示售罄，取消会恢复库存', async () => {
    const { owner, puppy } = await shopFixture();
    const created = await request('POST', '/api/items', {
      token: owner.token,
      body: { name: '限量骨头', price: 10, expiresAt: '2099-12-31', stock: 1 },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.item.stock, 1);
    const item = created.data.item;

    const first = await request('POST', `/api/items/${item.id}/purchase`, { token: puppy.token });
    assert.equal(first.status, 200);
    const store = await request('GET', '/api/store', { token: puppy.token });
    assert.equal(store.data.items.find((row) => row.id === item.id).soldOut, true);

    const second = await request('POST', `/api/items/${item.id}/purchase`, { token: puppy.token });
    assert.equal(second.status, 400);
    assert.match(second.data.message, /售罄/);

    await request('POST', `/api/redemptions/${first.data.redemption.id}/cancel`, { token: owner.token });
    const after = await request('GET', '/api/store', { token: puppy.token });
    const restored = after.data.items.find((row) => row.id === item.id);
    assert.equal(restored.stock, 1);
    assert.equal(restored.soldOut, false);
  });

  it('每人限兑按待使用和已使用计算，取消后释放名额', async () => {
    const { owner, puppy } = await shopFixture();
    const created = await request('POST', '/api/items', {
      token: owner.token,
      body: { name: '每日摸摸', price: 10, expiresAt: '2099-12-31', perPuppyLimit: 1 },
    });
    const item = created.data.item;

    const first = await request('POST', `/api/items/${item.id}/purchase`, { token: puppy.token });
    assert.equal(first.status, 200);
    const second = await request('POST', `/api/items/${item.id}/purchase`, { token: puppy.token });
    assert.equal(second.status, 400);
    assert.match(second.data.message, /最多兑换 1 次/);

    await request('POST', `/api/redemptions/${first.data.redemption.id}/cancel`, { token: owner.token });
    const third = await request('POST', `/api/items/${item.id}/purchase`, { token: puppy.token });
    assert.equal(third.status, 200);
  });

  it('余额不足不能兑换', async () => {
    const { puppy, item } = await shopFixture();
    await request('POST', `/api/items/${item.id}/purchase`, { token: puppy.token });
    const { status, data } = await request('POST', `/api/items/${item.id}/purchase`, {
      token: puppy.token,
    });
    assert.equal(status, 400);
    assert.match(data.message, /币不够/);
  });

  it('下架物品不能兑换', async () => {
    const { owner, puppy, item } = await shopFixture();
    await request('PATCH', `/api/items/${item.id}`, {
      token: owner.token,
      body: { status: 'removed' },
    });
    const { status, data } = await request('POST', `/api/items/${item.id}/purchase`, {
      token: puppy.token,
    });
    assert.equal(status, 400);
    assert.match(data.message, /下架/);
  });

  it('主人可以修改名称、价格和有效期', async () => {
    const { owner, item } = await shopFixture();
    const updated = await request('PATCH', `/api/items/${item.id}`, {
      token: owner.token,
      body: { name: '一起散步', price: 12, expiresAt: '2099-06-30' },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.data.item.name, '一起散步');
    assert.equal(updated.data.item.price, 12);
    assert.equal(updated.data.item.expiresAt, '2099-06-30');
    assert.equal(updated.data.item.status, 'active');

    const list = await request('GET', '/api/items', { token: owner.token });
    assert.equal(list.data.items[0].name, '一起散步');
  });

  it('删除物品后兑换历史保留，且不能再兑换', async () => {
    const { owner, puppy, item } = await shopFixture();
    const bought = await request('POST', `/api/items/${item.id}/purchase`, { token: puppy.token });
    assert.equal(bought.status, 200);

    const removed = await request('DELETE', `/api/items/${item.id}`, { token: owner.token });
    assert.equal(removed.status, 200);
    assert.equal(removed.data.ok, true);

    const list = await request('GET', '/api/items', { token: owner.token });
    assert.equal(list.data.items.length, 0);

    const records = await request('GET', '/api/redemptions', { token: owner.token });
    assert.equal(records.data.redemptions.length, 1);
    assert.equal(records.data.redemptions[0].itemName, '看电影');
    assert.equal(records.data.redemptions[0].price, 30);

    const again = await request('POST', `/api/items/${item.id}/purchase`, { token: puppy.token });
    assert.equal(again.status, 404);
  });

  it('不能编辑或删除别人的物品', async () => {
    const { item } = await shopFixture();
    const other = await register('owner');
    const edited = await request('PATCH', `/api/items/${item.id}`, {
      token: other.token,
      body: { name: '不该改' },
    });
    assert.equal(edited.status, 403);
    const removed = await request('DELETE', `/api/items/${item.id}`, { token: other.token });
    assert.equal(removed.status, 403);
  });
});

describe('状态与消息', () => {
  it('小狗更新状态后主人能看到最新一条', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);

    await request('PUT', '/api/status', { token: puppy.token, body: { text: '今天很乖' } });
    await request('PUT', '/api/status', { token: puppy.token, body: { text: '想吃罐头' } });

    const list = await request('GET', '/api/statuses', { token: owner.token });
    assert.equal(list.data.statuses.length, 1);
    assert.equal(list.data.statuses[0].text, '想吃罐头');
  });

  it('团体内有团体会话和私聊会话两条', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);

    const conversations = await request('GET', '/api/conversations', { token: puppy.token });
    assert.equal(conversations.status, 200);
    assert.equal(conversations.data.views.length, 2);
    const types = conversations.data.views.map((row) => row.conversation.type).sort();
    assert.deepEqual(types, ['dm', 'group']);
  });

  it('私聊消息双方都能看到，删除后变成已删除', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const conversations = await request('GET', '/api/conversations', { token: owner.token });
    const dm = conversations.data.views.find((row) => row.conversation.type === 'dm').conversation;

    const sent = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: puppy.token,
      body: { text: '在吗', images: [] },
    });
    assert.equal(sent.status, 201);

    const list = await request('GET', `/api/conversations/${dm.id}/messages`, { token: owner.token });
    assert.equal(list.data.messages.length, 1);
    assert.equal(list.data.messages[0].text, '在吗');

    const removed = await request('DELETE', `/api/messages/${sent.data.message.id}`, {
      token: puppy.token,
    });
    assert.equal(removed.status, 200);
    const afterDelete = await request('GET', `/api/conversations/${dm.id}/messages`, {
      token: owner.token,
    });
    assert.equal(afterDelete.data.messages[0].deleted, true);
  });

  it('消息支持游标分页，旧客户端不带 limit 仍拿到全部', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const conversations = await request('GET', '/api/conversations', { token: owner.token });
    const dm = conversations.data.views.find((row) => row.conversation.type === 'dm').conversation;

    for (let index = 1; index <= 6; index += 1) {
      const sent = await request('POST', `/api/conversations/${dm.id}/messages`, {
        token: puppy.token,
        body: { text: `第${index}条`, images: [] },
      });
      assert.equal(sent.status, 201, JSON.stringify(sent.data));
    }

    const all = await request('GET', `/api/conversations/${dm.id}/messages`, { token: owner.token });
    assert.equal(all.data.messages.length, 6);
    assert.equal(all.data.hasMore, false);

    const latest = await request('GET', `/api/conversations/${dm.id}/messages?limit=2`, {
      token: owner.token,
    });
    assert.equal(latest.status, 200, JSON.stringify(latest.data));
    assert.deepEqual(latest.data.messages.map((row) => row.text), ['第5条', '第6条']);
    assert.equal(latest.data.hasMore, true);

    const older = await request(
      'GET',
      `/api/conversations/${dm.id}/messages?limit=2&before=${encodeURIComponent(latest.data.nextBefore)}`,
      { token: owner.token },
    );
    assert.equal(older.status, 200, JSON.stringify(older.data));
    assert.deepEqual(older.data.messages.map((row) => row.text), ['第3条', '第4条']);
    assert.equal(older.data.hasMore, true);

    const newestOnly = await request(
      'GET',
      `/api/conversations/${dm.id}/messages?limit=2&after=${encodeURIComponent(older.data.nextAfter)}`,
      { token: owner.token },
    );
    assert.equal(newestOnly.status, 200, JSON.stringify(newestOnly.data));
    assert.deepEqual(newestOnly.data.messages.map((row) => row.text), ['第5条', '第6条']);
    assert.equal(newestOnly.data.hasMore, false);
  });

  it('相同 clientId 重试不会写出重复消息', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const conversations = await request('GET', '/api/conversations', { token: owner.token });
    const dm = conversations.data.views.find((row) => row.conversation.type === 'dm').conversation;

    const first = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: puppy.token,
      body: { text: '排队消息', images: [], clientId: 'client_retry_1' },
    });
    assert.equal(first.status, 201, JSON.stringify(first.data));

    const retry = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: puppy.token,
      body: { text: '排队消息', images: [], clientId: 'client_retry_1' },
    });
    assert.equal(retry.status, 200, JSON.stringify(retry.data));
    assert.equal(retry.data.message.id, first.data.message.id);
    assert.equal(retry.data.message.clientId, 'client_retry_1');

    const list = await request('GET', `/api/conversations/${dm.id}/messages`, { token: owner.token });
    assert.equal(list.data.messages.length, 1);
  });

  it('引用消息会保存快照，原消息删除后仍能显示引用', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const conversations = await request('GET', '/api/conversations', { token: owner.token });
    const dm = conversations.data.views.find((row) => row.conversation.type === 'dm').conversation;

    const original = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: puppy.token,
      body: { text: '今晚一起散步吗', images: [] },
    });
    assert.equal(original.status, 201, JSON.stringify(original.data));

    const reply = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: owner.token,
      body: { text: '好呀', images: [], replyToId: original.data.message.id },
    });
    assert.equal(reply.status, 201, JSON.stringify(reply.data));
    assert.equal(reply.data.message.replyTo.id, original.data.message.id);
    assert.equal(reply.data.message.replyTo.senderNickname, puppy.user.nickname);
    assert.equal(reply.data.message.replyTo.text, '今晚一起散步吗');
    assert.equal(reply.data.message.replyTo.image, false);
    assert.equal(reply.data.message.replyTo.deleted, false);

    await request('DELETE', `/api/messages/${original.data.message.id}`, { token: puppy.token });
    const list = await request('GET', `/api/conversations/${dm.id}/messages`, { token: owner.token });
    const quoted = list.data.messages.find((row) => row.id === reply.data.message.id);
    assert.equal(quoted.replyTo.deleted, true);
    assert.equal(quoted.replyTo.text, '今晚一起散步吗');

    const rejected = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: owner.token,
      body: { text: '再引用一次', images: [], replyToId: original.data.message.id },
    });
    assert.equal(rejected.status, 400);
  });

  it('图片写入文件并生成缩略图，必须登录才能拉取', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const conversations = await request('GET', '/api/conversations', { token: owner.token });
    const dm = conversations.data.views.find((row) => row.conversation.type === 'dm').conversation;
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=';

    const sent = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: puppy.token,
      body: { text: '看图', images: [png] },
    });
    assert.equal(sent.status, 201, JSON.stringify(sent.data));
    const original = sent.data.message.images[0];
    const thumb = sent.data.message.imageThumbs[0];
    assert.match(original, /^\/api\/media\/[^/]+\/original$/);
    assert.match(thumb, /^\/api\/media\/[^/]+\/thumb$/);

    const publicOriginal = await fetch(`${base}${original}`);
    assert.equal(publicOriginal.status, 401);

    const authed = await fetch(`${base}${original}`, {
      headers: { authorization: `Bearer ${owner.token}` },
    });
    assert.equal(authed.status, 200);
    assert.match(authed.headers.get('content-type') ?? '', /image\//);
    assert.ok((await authed.arrayBuffer()).byteLength > 0);

    const authedThumb = await fetch(`${base}${thumb}`, {
      headers: { authorization: `Bearer ${owner.token}` },
    });
    assert.equal(authedThumb.status, 200);
    assert.match(authedThumb.headers.get('content-type') ?? '', /image\//);

    const list = await request('GET', `/api/conversations/${dm.id}/messages`, { token: owner.token });
    assert.equal(list.data.messages[0].images[0], original);
    assert.equal(list.data.messages[0].imageThumbs[0], thumb);

    const quoted = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: owner.token,
      body: { text: '这张图不错', images: [], replyToId: sent.data.message.id },
    });
    assert.equal(quoted.status, 201, JSON.stringify(quoted.data));
    assert.equal(quoted.data.message.replyTo.image, true);
    assert.equal(quoted.data.message.replyTo.thumb, thumb);
  });

  it('视频以原始二进制上传为草稿，随消息发送后才对会话成员可见', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    const outsider = await register('puppy');
    await bind(owner, puppy);
    const conversations = await request('GET', '/api/conversations', { token: owner.token });
    const dm = conversations.data.views.find((row) => row.conversation.type === 'dm').conversation;

    const uploaded = await uploadVideo(puppy.token, MP4_BYTES);
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.data));
    const video = uploaded.data.video;
    assert.match(video.url, /^\/api\/media\/med_[^/]+\/original$/);
    assert.equal(video.mime, 'video/mp4');
    assert.equal(video.bytes, MP4_BYTES.length);

    const noAuth = await fetch(`${base}${video.url}`);
    assert.equal(noAuth.status, 401);
    const otherBeforeSend = await fetch(`${base}${video.url}`, {
      headers: { authorization: `Bearer ${owner.token}` },
    });
    assert.equal(otherBeforeSend.status, 403);
    const ownDraft = await fetch(`${base}${video.url}`, {
      headers: { authorization: `Bearer ${puppy.token}` },
    });
    assert.equal(ownDraft.status, 200);
    assert.match(ownDraft.headers.get('content-type') ?? '', /video\/mp4/);
    assert.deepEqual(Buffer.from(await ownDraft.arrayBuffer()), MP4_BYTES);

    const stolen = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: owner.token,
      body: { text: '拿别人的视频', images: [], videos: [video.url] },
    });
    assert.equal(stolen.status, 400);

    const sent = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: puppy.token,
      body: { text: '看这个视频', images: [], videos: [video.url] },
    });
    assert.equal(sent.status, 201, JSON.stringify(sent.data));
    assert.deepEqual(sent.data.message.videos, [video.url]);
    assert.equal(sent.data.message.text, '看这个视频');

    const listed = await request('GET', `/api/conversations/${dm.id}/messages`, { token: owner.token });
    assert.deepEqual(listed.data.messages[0].videos, [video.url]);

    const ownerVideo = await fetch(`${base}${video.url}`, {
      headers: { authorization: `Bearer ${owner.token}` },
    });
    assert.equal(ownerVideo.status, 200);
    assert.equal(ownerVideo.headers.get('content-type'), 'video/mp4');
    assert.deepEqual(Buffer.from(await ownerVideo.arrayBuffer()), MP4_BYTES);
    const outsiderVideo = await fetch(`${base}${video.url}`, {
      headers: { authorization: `Bearer ${outsider.token}` },
    });
    assert.equal(outsiderVideo.status, 403);

    const quoted = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: owner.token,
      body: { text: '收到了', images: [], replyToId: sent.data.message.id },
    });
    assert.equal(quoted.status, 201, JSON.stringify(quoted.data));
    assert.equal(quoted.data.message.replyTo.video, true);
    assert.equal(quoted.data.message.replyTo.image, false);

    const reuse = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: puppy.token,
      body: { text: '再发一遍', images: [], videos: [video.url] },
    });
    assert.equal(reuse.status, 400);
    assert.equal(reuse.data.message, '视频已失效，请重新上传');
  });

  it('视频上传拒绝非 MP4/WebM、伪装文件、空文件和超量引用', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const conversations = await request('GET', '/api/conversations', { token: puppy.token });
    const dm = conversations.data.views.find((row) => row.conversation.type === 'dm').conversation;

    const anonymous = await uploadVideo(null, MP4_BYTES);
    assert.equal(anonymous.status, 401);
    const wrongType = await uploadVideo(puppy.token, MP4_BYTES, 'image/png');
    assert.equal(wrongType.status, 400);
    assert.equal(wrongType.data.message, '只支持 MP4 或 WebM 格式的视频');
    const fake = await uploadVideo(puppy.token, Buffer.from('<html>not a video</html>'), 'video/mp4');
    assert.equal(fake.status, 400);
    assert.equal(fake.data.message, '视频文件格式不正确，请重新选择');
    const empty = await uploadVideo(puppy.token, Buffer.alloc(0), 'video/mp4');
    assert.equal(empty.status, 400);
    assert.equal(empty.data.message, '视频文件是空的');
    const tooLargeStatus = await new Promise((resolve, reject) => {
      const req = httpRequest(
        `${base}/api/media/videos`,
        {
          method: 'POST',
          headers: {
            'content-type': 'video/mp4',
            authorization: `Bearer ${puppy.token}`,
            'content-length': String(50 * 1024 * 1024 + 1),
            connection: 'close',
          },
        },
        (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode));
        },
      );
      req.on('error', reject);
      req.flushHeaders();
      req.end();
    });
    assert.equal(tooLargeStatus, 413);

    const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(28)]);
    const accepted = await uploadVideo(puppy.token, webm, 'video/webm');
    assert.equal(accepted.status, 201, JSON.stringify(accepted.data));
    assert.equal(accepted.data.video.mime, 'video/webm');
    assert.match(accepted.data.video.url, /^\/api\/media\/med_[^/]+\/original$/);

    const tooMany = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: puppy.token,
      body: { text: '', images: [], videos: [accepted.data.video.url, accepted.data.video.url] },
    });
    assert.equal(tooMany.status, 400);
    assert.equal(tooMany.data.message, '一次最多发送 1 个视频');

    const badRef = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: puppy.token,
      body: { text: '', images: [], videos: ['https://example.com/a.mp4'] },
    });
    assert.equal(badRef.status, 400);
    assert.equal(badRef.data.message, '视频格式不正确');

    const sent = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: puppy.token,
      body: { text: '', images: [], videos: [accepted.data.video.url] },
    });
    assert.equal(sent.status, 201, JSON.stringify(sent.data));
    assert.equal(sent.data.message.text, '');
    assert.deepEqual(sent.data.message.videos, [accepted.data.video.url]);
    assert.deepEqual(sent.data.message.images, []);
  });
});

describe('动态与评论', () => {
  it('同团体可见、别人不可见，点赞与评论生效', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const outsider = await register('owner');

    const created = await request('POST', '/api/posts', {
      token: puppy.token,
      body: { text: '今天散步啦', images: [] },
    });
    assert.equal(created.status, 201);
    const postId = created.data.post.id;

    const mine = await request('GET', '/api/posts', { token: owner.token });
    assert.equal(mine.data.posts.length, 1);

    const other = await request('GET', '/api/posts', { token: outsider.token });
    assert.equal(other.data.posts.length, 0);

    const liked = await request('POST', `/api/posts/${postId}/like`, { token: owner.token });
    assert.equal(liked.data.post.likedBy.length, 1);

    const comment = await request('POST', `/api/posts/${postId}/comments`, {
      token: owner.token,
      body: { text: '真棒' },
    });
    assert.equal(comment.status, 201);

    const comments = await request('GET', `/api/posts/${postId}/comments`, { token: puppy.token });
    assert.equal(comments.data.comments.length, 1);
  });

  it('小狗不能删除主人的动态', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const created = await request('POST', '/api/posts', {
      token: owner.token,
      body: { text: '主人的动态', images: [] },
    });
    const { status } = await request('DELETE', `/api/posts/${created.data.post.id}`, {
      token: puppy.token,
    });
    assert.equal(status, 403);
  });
});

describe('备份', () => {
  it('导出后导入可恢复数据，并清掉导出之后新增的内容', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const admin = await adminLogin();
    const backup = await request('GET', '/api/backup', { admin });

    await request('POST', '/api/posts', {
      token: puppy.token,
      body: { text: '导出之后才有的', images: [] },
    });

    const imported = await request('POST', '/api/backup/import', {
      admin,
      body: backup.data,
    });
    assert.equal(imported.status, 200);

    const afterImport = await request('GET', '/api/backup', { admin });
    assert.equal(afterImport.data.data.posts.length, 0);
    assert.equal(afterImport.data.data.users.length, 2);
  });

  it('备份导入后较大的视频消息和视频文件仍然可用（JSON 超过 12MB）', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const conversations = await request('GET', '/api/conversations', { token: owner.token });
    const dm = conversations.data.views.find((row) => row.conversation.type === 'dm').conversation;
    const bigVideo = Buffer.concat([MP4_BYTES, Buffer.alloc(10 * 1024 * 1024 - MP4_BYTES.length)]);
    const uploaded = await uploadVideo(puppy.token, bigVideo);
    assert.equal(uploaded.status, 201, JSON.stringify(uploaded.data));
    const videoUrl = uploaded.data.video.url;
    const sent = await request('POST', `/api/conversations/${dm.id}/messages`, {
      token: puppy.token,
      body: { text: '备份里的视频', images: [], videos: [videoUrl] },
    });
    assert.equal(sent.status, 201, JSON.stringify(sent.data));

    const admin = await adminLogin();
    const backup = await request('GET', '/api/backup', { admin });
    assert.equal(backup.status, 200);
    const saved = backup.data.data.messages.find((row) => row.videos?.includes(videoUrl));
    assert.ok(saved);
    const savedMedia = backup.data.media.find((row) => row.mime === 'video/mp4');
    assert.ok(savedMedia?.data);
    assert.ok(savedMedia.data.length > 12 * 1024 * 1024);

    const imported = await request('POST', '/api/backup/import', { admin, body: backup.data });
    assert.equal(imported.status, 200, JSON.stringify(imported.data));
    const listed = await request('GET', `/api/conversations/${dm.id}/messages`, { token: owner.token });
    assert.deepEqual(listed.data.messages[0].videos, [videoUrl]);
    const fetched = await fetch(`${base}${videoUrl}`, {
      headers: { authorization: `Bearer ${owner.token}` },
    });
    assert.equal(fetched.status, 200);
    assert.deepEqual(Buffer.from(await fetched.arrayBuffer()), bigVideo);
  });

  it('格式不对的备份被拒绝', async () => {
    const owner = await register('owner');
    const admin = await adminLogin();
    const { status } = await request('POST', '/api/backup/import', {
      admin,
      body: { app: 'other', version: 1, data: {} },
    });
    assert.equal(status, 400);
  });
});

describe('头像与未读通知', () => {
  it('可以设置和清除自定义头像', async () => {
    const owner = await register('owner');
    const dataUrl = 'data:image/jpeg;base64,AAAA';
    const updated = await request('PATCH', `/api/users/${owner.user.id}`, {
      token: owner.token,
      body: { avatar: dataUrl },
    });
    assert.equal(updated.status, 200, JSON.stringify(updated.data));
    assert.equal(updated.data.user.avatar, dataUrl);
    assert.equal(updated.data.user.nickname, owner.user.nickname);

    const cleared = await request('PATCH', `/api/users/${owner.user.id}`, {
      token: owner.token,
      body: { avatar: '' },
    });
    assert.equal(cleared.data.user.avatar, '');

    const bad = await request('PATCH', `/api/users/${owner.user.id}`, {
      token: owner.token,
      body: { avatar: 'not-an-image' },
    });
    assert.equal(bad.status, 400);
  });

  it('别人发来的消息计入未读，读过后清零', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);

    const views = await request('GET', '/api/conversations', { token: owner.token });
    const dm = views.data.views.find((view) => view.conversation.type === 'dm');

    const sent = await request('POST', `/api/conversations/${dm.conversation.id}/messages`, {
      token: puppy.token,
      body: { text: '主人我回来啦', images: [] },
    });
    assert.equal(sent.status, 201);

    const summary = await request('GET', '/api/notifications/summary', { token: owner.token });
    assert.equal(summary.status, 200);
    assert.equal(summary.data.chatUnread, 1);
    assert.equal(summary.data.byConversation[dm.conversation.id], 1);
    assert.equal(summary.data.latestUnread.senderNickname, puppy.user.nickname);
    assert.match(summary.data.latestUnread.preview, /回来啦/);

    const read = await request('POST', `/api/conversations/${dm.conversation.id}/read`, {
      token: owner.token,
    });
    assert.equal(read.status, 200);

    const cleared = await request('GET', '/api/notifications/summary', { token: owner.token });
    assert.equal(cleared.data.chatUnread, 0);
    assert.equal(cleared.data.byConversation[dm.conversation.id], undefined);
  });

  it('自己发的消息不会算成自己的未读', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const views = await request('GET', '/api/conversations', { token: owner.token });
    const group = views.data.views.find((view) => view.conversation.type === 'group');

    await request('POST', `/api/conversations/${group.conversation.id}/messages`, {
      token: owner.token,
      body: { text: '大家好', images: [] },
    });
    const summary = await request('GET', '/api/notifications/summary', { token: owner.token });
    assert.equal(summary.data.chatUnread, 0);
  });

  it('通知摘要带最新动态和最新状态，供客户端提醒', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);

    await request('POST', '/api/posts', { token: puppy.token, body: { text: '今天很开心', images: [] } });
    await request('PUT', '/api/status', { token: puppy.token, body: { text: '在晒太阳' } });

    const summary = await request('GET', '/api/notifications/summary', { token: owner.token });
    assert.equal(summary.data.latestPost.preview, '今天很开心');
    assert.equal(summary.data.latestPost.authorNickname, puppy.user.nickname);
    assert.equal(summary.data.latestStatus.puppyNickname, puppy.user.nickname);
    assert.equal(summary.data.latestStatus.text, '在晒太阳');
  });

  it('动态和私聊返回作者/发送者头像', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const avatar = 'data:image/jpeg;base64,BBBB';
    await request('PATCH', `/api/users/${puppy.user.id}`, {
      token: puppy.token,
      body: { avatar },
    });

    const post = await request('POST', '/api/posts', { token: puppy.token, body: { text: '头像测试', images: [] } });
    assert.equal(post.data.post.authorAvatar, avatar);

    const views = await request('GET', '/api/conversations', { token: owner.token });
    const dm = views.data.views.find((view) => view.conversation.type === 'dm');
    assert.equal(dm.avatar, avatar);

    await request('POST', `/api/conversations/${dm.conversation.id}/messages`, {
      token: puppy.token,
      body: { text: '带头像的消息', images: [] },
    });
    const messages = await request('GET', `/api/conversations/${dm.conversation.id}/messages`, {
      token: owner.token,
    });
    assert.equal(messages.data.messages[0].senderAvatar, avatar);
  });
});

describe('实时事件（SSE）', () => {
  const readEvent = async (url, token) => {
    const controller = new AbortController();
    const response = await fetch(`${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`, {
      headers: { accept: 'text/event-stream' },
      signal: controller.signal,
    });
    return { response, controller };
  };

  const nextEvent = async (response, controller) => {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      while (!buffer.includes('\ndata: ')) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }
    } finally {
      clearTimeout(timer);
      reader.cancel().catch(() => {});
    }
    const line = buffer.split('\n').find((item) => item.startsWith('data: '));
    return line ? JSON.parse(line.slice(6)) : null;
  };

  it('未登录连接事件流会被拒绝', async () => {
    const response = await fetch(`${base}/api/events?token=bad`);
    assert.equal(response.status, 401);
    await response.text();
  });

  it('小狗发消息后主人能收到推送事件', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const views = await request('GET', '/api/conversations', { token: owner.token });
    const group = views.data.views.find((view) => view.conversation.type === 'group');

    const { response, controller } = await readEvent(`${base}/api/events`, owner.token);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/);

    await request('POST', `/api/conversations/${group.conversation.id}/messages`, {
      token: puppy.token,
      body: { text: '主人，我回来啦', images: [] },
    });

    const event = await nextEvent(response, controller);
    controller.abort();
    assert.equal(event?.type, 'message');
    assert.equal(event?.body, '主人，我回来啦');
    assert.equal(event?.conversationId, group.conversation.id);
  });

  it('新状态与新动态也会推送', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);

    const { response, controller } = await readEvent(`${base}/api/events`, owner.token);
    await request('PUT', '/api/status', { token: puppy.token, body: { text: '在晒太阳' } });
    const statusEvent = await nextEvent(response, controller);
    controller.abort();
    assert.equal(statusEvent?.type, 'status');
    assert.equal(statusEvent?.body, '在晒太阳');

    const second = await readEvent(`${base}/api/events`, owner.token);
    await request('POST', '/api/posts', { token: puppy.token, body: { text: '新动态来了', images: [] } });
    const postEvent = await nextEvent(second.response, second.controller);
    second.controller.abort();
    assert.equal(postEvent?.type, 'post');
    assert.equal(postEvent?.body, '新动态来了');
  });
});

describe('应用更新', () => {
  it('返回最新版本号、说明与安装包地址', async () => {
    const response = await fetch(`${base}/api/app/version`);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.versionCode, 99);
    assert.equal(data.versionName, '9.9.9');
    assert.equal(data.notes, '测试版本');
    assert.equal(data.size, Buffer.byteLength('FAKE-APK-BYTES'));
    assert.equal(data.url, '/api/app/download');
  });

  it('安装包可直接下载', async () => {
    const response = await fetch(`${base}/api/app/download`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /android\.package-archive/);
    assert.equal(await response.text(), 'FAKE-APK-BYTES');
  });
});

describe('意见反馈与币动画事件', () => {
  let admin;

  before(async () => {
    const login = await request('POST', '/api/admin/login', { body: { password: 'test-admin-pass' } });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    admin = login.data.token;
  });

  it('登录用户提交反馈后进入管理后台，可标记已处理并删除', async () => {
    const puppy = await register('puppy', { nickname: '豆豆' });

    const created = await request('POST', '/api/feedback', {
      token: puppy.token,
      body: {
        content: '  希望首页刷新快一点  ',
        source: 'official',
        appVersion: '2.0.1.a',
        packageName: 'com.puppy.app',
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.equal(created.data.feedback.content, '希望首页刷新快一点');
    assert.equal(created.data.feedback.status, 'open');
    assert.equal(created.data.feedback.source, 'official');

    const listed = await request('GET', '/api/admin/feedbacks?status=open', { admin });
    assert.equal(listed.status, 200);
    assert.equal(listed.data.feedbacks.length, 1);
    assert.equal(listed.data.feedbacks[0].nickname, '豆豆');
    assert.equal(listed.data.feedbacks[0].role, 'puppy');

    const stats = await request('GET', '/api/admin/stats', { admin });
    assert.equal(stats.data.openFeedbacks, 1);

    const handled = await request('PATCH', `/api/admin/feedbacks/${created.data.feedback.id}`, {
      admin,
      body: { status: 'handled' },
    });
    assert.equal(handled.status, 200);
    assert.equal(handled.data.feedback.status, 'handled');

    const pendingOnly = await request('GET', '/api/admin/feedbacks?status=open', { admin });
    assert.equal(pendingOnly.data.feedbacks.length, 0);
    const afterHandled = await request('GET', '/api/admin/stats', { admin });
    assert.equal(afterHandled.data.openFeedbacks, 0);

    const removed = await request('DELETE', `/api/admin/feedbacks/${created.data.feedback.id}`, { admin });
    assert.equal(removed.status, 200);
    const empty = await request('GET', '/api/admin/feedbacks', { admin });
    assert.equal(empty.data.feedbacks.length, 0);
  });

  it('反馈内容太短、太长或未登录都会被拒绝', async () => {
    const puppy = await register('puppy');
    const short = await request('POST', '/api/feedback', { token: puppy.token, body: { content: '太短' } });
    assert.equal(short.status, 400);

    const long = await request('POST', '/api/feedback', {
      token: puppy.token,
      body: { content: '长'.repeat(1001) },
    });
    assert.equal(long.status, 400);

    const anonymous = await request('POST', '/api/feedback', { body: { content: '没有登录也要发反馈' } });
    assert.equal(anonymous.status, 401);
  });

  it('空白包反馈回传接口已移除', async () => {
    const relayed = await fetch(base + '/api/feedback/relay', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: '这条不该再被接收', source: 'yourpuppy' }),
    });
    assert.equal(relayed.status, 404);
  });

  it('主人加币后小狗能拿到待播放事件，标记已看后不再重复', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);

    const adjusted = await request('POST', '/api/coins/adjust', {
      token: owner.token,
      body: { puppyId: puppy.user.id, amount: 15, type: 'add', note: '今天很乖' },
    });
    assert.equal(adjusted.status, 200, JSON.stringify(adjusted.data));

    const events = await request('GET', '/api/coins/events', { token: puppy.token });
    assert.equal(events.status, 200);
    assert.equal(events.data.latest.amount, 15);
    assert.equal(events.data.latest.type, 'add');
    assert.equal(events.data.latest.note, '今天很乖');
    assert.equal(events.data.latest.operatorNickname, owner.user.nickname);
    assert.equal(events.data.latest.balanceAfter, 15);
    assert.equal(events.data.pending.id, events.data.latest.id);

    const seen = await request('POST', `/api/coins/events/${events.data.pending.id}/seen`, {
      token: puppy.token,
    });
    assert.equal(seen.status, 200);

    const after = await request('GET', '/api/coins/events', { token: puppy.token });
    assert.equal(after.data.latest.id, events.data.latest.id);
    assert.equal(after.data.pending, null);
  });

  it('扣币事件同样可回放，余额不足以拒绝', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);

    await request('POST', '/api/coins/adjust', {
      token: owner.token,
      body: { puppyId: puppy.user.id, amount: 20, type: 'add', note: '初始' },
    });
    await request('POST', '/api/coins/events/' + (await request('GET', '/api/coins/events', { token: puppy.token })).data.pending.id + '/seen', { token: puppy.token });

    const deducted = await request('POST', '/api/coins/adjust', {
      token: owner.token,
      body: { puppyId: puppy.user.id, amount: 5, type: 'deduct', note: '咬拖鞋' },
    });
    assert.equal(deducted.status, 200, JSON.stringify(deducted.data));

    const events = await request('GET', '/api/coins/events', { token: puppy.token });
    assert.equal(events.data.pending.type, 'deduct');
    assert.equal(events.data.pending.amount, 5);
    assert.equal(events.data.pending.balanceAfter, 15);

    const tooMuch = await request('POST', '/api/coins/adjust', {
      token: owner.token,
      body: { puppyId: puppy.user.id, amount: 100, type: 'deduct', note: '扣爆' },
    });
    assert.equal(tooMuch.status, 400);
  });

  it('只有小狗能读事件、只有主人能调整币', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);

    const ownerRead = await request('GET', '/api/coins/events', { token: owner.token });
    assert.equal(ownerRead.status, 403);

    const puppyAdjust = await request('POST', '/api/coins/adjust', {
      token: puppy.token,
      body: { puppyId: puppy.user.id, amount: 1, type: 'add', note: '自己加' },
    });
    assert.equal(puppyAdjust.status, 403);
  });
});

describe('注销、举报与拉黑', () => {
  let admin;

  before(async () => {
    const login = await request('POST', '/api/admin/login', { body: { password: 'test-admin-pass' } });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    admin = login.data.token;
  });

  it('注册必须同意当前版本的协议', async () => {
    const { status, data } = await request('POST', '/api/auth/register', {
      body: {
        username: 'no_agreement',
        password: 'secret123',
        nickname: '不同意',
        gender: 'female',
        birthDate: '2000-01-01',
        role: 'owner',
      },
    });
    assert.equal(status, 400);
    assert.match(data.message, /协议/);
  });

  it('注销后账号立即隐藏，7 天内可登录撤销', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);

    const deleted = await request('POST', '/api/auth/delete-request', {
      token: puppy.token,
      body: { password: 'secret123' },
    });
    assert.equal(deleted.status, 200, JSON.stringify(deleted.data));
    assert.ok(deleted.data.dueAt);

    const listing = await request('GET', '/api/puppies', { token: owner.token });
    assert.equal(listing.data.puppies.length, 0);
    const profile = await request('GET', `/api/users/${puppy.user.id}`, { token: owner.token });
    assert.equal(profile.status, 404);

    const login = await request('POST', '/api/auth/login', {
      body: { username: puppy.username, password: 'secret123' },
    });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    assert.equal(login.data.user.deletionPending, true);

    const blocked = await request('GET', '/api/statuses', { token: login.data.token });
    assert.equal(blocked.status, 403);

    const cancelled = await request('POST', '/api/auth/cancel-deletion', { token: login.data.token });
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.data));
    const restored = await request('GET', '/api/puppies', { token: owner.token });
    assert.equal(restored.data.puppies.length, 1);
  });

  it('举报进入管理后台，封禁被举报人后不能登录', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    const post = await request('POST', '/api/posts', {
      token: puppy.token,
      body: { text: '这是一条会被举报的动态' },
    });

    const report = await request('POST', '/api/reports', {
      token: owner.token,
      body: { targetType: 'post', targetId: post.data.post.id, reason: 'harassment', detail: '测试举报' },
    });
    assert.equal(report.status, 201, JSON.stringify(report.data));

    const list = await request('GET', '/api/admin/reports?status=open', { admin });
    assert.equal(list.data.reports.length, 1);
    assert.equal(list.data.reports[0].targetNickname, puppy.user.nickname);

    const banned = await request('POST', `/api/admin/reports/${report.data.report.id}/ban`, {
      admin,
      body: { reason: '测试封禁' },
    });
    assert.equal(banned.status, 200, JSON.stringify(banned.data));

    const login = await request('POST', '/api/auth/login', {
      body: { username: puppy.username, password: 'secret123' },
    });
    assert.equal(login.status, 403);
  });

  it('拉黑后看不到对方动态，也不能继续私聊', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    await request('POST', '/api/posts', { token: puppy.token, body: { text: '拉黑前的动态' } });

    const blocked = await request('POST', '/api/blocks', { token: owner.token, body: { userId: puppy.user.id } });
    assert.equal(blocked.status, 201, JSON.stringify(blocked.data));

    const posts = await request('GET', '/api/posts', { token: owner.token });
    assert.equal(posts.data.posts.length, 0);

    const conversations = await request('GET', '/api/conversations', { token: owner.token });
    const dm = conversations.data.views.find((view) => view.conversation.type === 'dm');
    const send = await request('POST', `/api/conversations/${dm.conversation.id}/messages`, {
      token: owner.token,
      body: { text: '还能发吗' },
    });
    assert.equal(send.status, 400);

    const blocks = await request('GET', '/api/blocks', { token: owner.token });
    assert.equal(blocks.data.blocks.length, 1);
    const unblocked = await request('DELETE', `/api/blocks/${puppy.user.id}`, { token: owner.token });
    assert.equal(unblocked.status, 200);
    const restored = await request('GET', '/api/posts', { token: owner.token });
    assert.equal(restored.data.posts.length, 1);
  });
});

describe('管理后台', () => {
  let admin;

  before(async () => {
    const login = await request('POST', '/api/admin/login', { body: { password: 'test-admin-pass' } });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    admin = login.data.token;
  });

  it('错误的密码无法登录', async () => {
    const res = await request('POST', '/api/admin/login', { body: { password: 'wrong' } });
    assert.equal(res.status, 401);
  });

  it('没有管理员令牌不能读取账号列表', async () => {
    const res = await request('GET', '/api/admin/accounts');
    assert.equal(res.status, 401);
  });

  it('公告可以发布、在 App 端读取、下架和删除', async () => {
    const created = await request('POST', '/api/admin/announcements', {
      admin,
      body: { title: '周末活动', body: '周六晚八点团体语音，记得来。', active: true },
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const id = created.data.announcement.id;

    const user = await register('owner');
    const shown = await request('GET', '/api/announcement', { token: user.token });
    assert.equal(shown.status, 200);
    assert.equal(shown.data.announcement.title, '周末活动');

    const off = await request('PATCH', `/api/admin/announcements/${id}`, { admin, body: { active: false } });
    assert.equal(off.status, 200);
    const hidden = await request('GET', '/api/announcement', { token: user.token });
    assert.equal(hidden.data.announcement, null);

    const removed = await request('DELETE', `/api/admin/announcements/${id}`, { admin });
    assert.equal(removed.status, 200);
    const list = await request('GET', '/api/admin/announcements', { admin });
    assert.equal(list.data.announcements.length, 0);
  });

  it('封禁后不能登录，已登录的令牌失效；解封后恢复', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);

    const banned = await request('POST', `/api/admin/accounts/${puppy.user.id}/ban`, {
      admin,
      body: { banned: true, reason: '测试封禁' },
    });
    assert.equal(banned.status, 200);
    assert.equal(banned.data.account.banned, true);

    const oldToken = await request('GET', '/api/auth/me', { token: puppy.token });
    assert.equal(oldToken.status, 401);

    const login = await request('POST', '/api/auth/login', {
      body: { username: puppy.username, password: 'secret123' },
    });
    assert.equal(login.status, 403);

    const unbanned = await request('POST', `/api/admin/accounts/${puppy.user.id}/ban`, {
      admin,
      body: { banned: false },
    });
    assert.equal(unbanned.status, 200);
    const relogin = await request('POST', '/api/auth/login', {
      body: { username: puppy.username, password: 'secret123' },
    });
    assert.equal(relogin.status, 200);
  });

  it('删除主人后小狗保留并自动解绑', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);

    const removed = await request('DELETE', `/api/admin/accounts/${owner.user.id}`, { admin });
    assert.equal(removed.status, 200);

    const pair = await request('GET', '/api/pair', { token: puppy.token });
    assert.equal(pair.data.pair, null);
    const still = await request('GET', '/api/auth/me', { token: puppy.token });
    assert.equal(still.status, 200);
    const gone = await request('POST', '/api/auth/login', {
      body: { username: owner.username, password: 'secret123' },
    });
    assert.equal(gone.status, 401);
  });

  it('删除小狗会解除绑定并清掉币账户', async () => {
    const owner = await register('owner');
    const puppy = await register('puppy');
    await bind(owner, puppy);
    await request('POST', '/api/coins/adjust', {
      token: owner.token,
      body: { puppyId: puppy.user.id, amount: 30, type: 'add', note: '测试' },
    });

    const removed = await request('DELETE', `/api/admin/accounts/${puppy.user.id}`, { admin });
    assert.equal(removed.status, 200);

    const list = await request('GET', '/api/puppies', { token: owner.token });
    assert.equal(list.data.puppies.length, 0);

    const deleted = await request('POST', '/api/auth/login', {
      body: { username: puppy.username, password: 'secret123' },
    });
    assert.equal(deleted.status, 401);
  });

  it('账号列表支持搜索与筛选，统计数字正确', async () => {
    const owner = await register('owner', { nickname: '布丁主人' });
    await register('puppy', { nickname: '小布丁' });

    const searched = await request('GET', '/api/admin/accounts?q=布丁', { admin });
    assert.equal(searched.status, 200);
    assert.equal(searched.data.accounts.length, 2);

    const owners = await request('GET', '/api/admin/accounts?role=owner&q=布丁', { admin });
    assert.equal(owners.data.accounts.length, 1);
    assert.equal(owners.data.accounts[0].id, owner.user.id);

    const stats = await request('GET', '/api/admin/stats', { admin });
    assert.equal(stats.data.total, 2);
    assert.equal(stats.data.owners, 1);
    assert.equal(stats.data.puppies, 1);
  });

  it('连续输错密码会锁定登录', async () => {
    let locked = false;
    for (let i = 0; i < 10; i += 1) {
      const res = await request('POST', '/api/admin/login', { body: { password: 'nope' } });
      if (res.status === 429) {
        locked = true;
        break;
      }
      assert.equal(res.status, 401);
    }
    assert.equal(locked, true);
    const blocked = await request('POST', '/api/admin/login', { body: { password: 'test-admin-pass' } });
    assert.equal(blocked.status, 429);
  });
});

describe('开源入口', () => {
  it('管理后台页脚使用 SOURCE_URL 指向自托管仓库', async () => {
    const response = await fetch(base + '/admin');
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /https:\/\/example\.com\/your-fork/);
    assert.doesNotMatch(html, /__SOURCE_URL__/);
  });
});
