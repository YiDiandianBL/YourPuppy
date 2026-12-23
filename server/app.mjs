// HTTP API：账号、组队、puppy 币、商店、聊天、动态、状态、备份。
// 依赖仅 Node 内置模块，可直接部署到任意云服务器。
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { newId, nowIso, resetDb, tx } from './db.mjs';
import { ageInYears, hashPassword, issueToken, revokeToken, userByToken, verifyPassword } from './auth.mjs';
import { createMediaStore, matchesVideoSignature, VIDEO_MIME_TYPES } from './media.mjs';

const MAX_BODY = 12 * 1024 * 1024;
const MAX_IMAGES = 3;
const MAX_IMAGE_CHARS = 3 * 1024 * 1024; // data URL 字符串上限，约 2MB 原始图片
const MAX_VIDEOS = 1;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const MAX_VIDEO_LABEL = '50MB';
const MAX_BACKUP_IMPORT_BYTES = 256 * 1024 * 1024;
const VIDEO_URL_RE = /^\/api\/media\/(med_[a-zA-Z0-9]+)\/original$/;
const AGREEMENT_VERSION = '2026-12-14';
const DELETION_GRACE_DAYS = 7;
const REPORT_REASONS = new Set([
  'porn',
  'harassment',
  'scam',
  'minor',
  'infringement',
  'other',
]);

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const bad = (message) => new ApiError(400, message);
const denied = (message = '没有权限') => new ApiError(403, message);

/** 视频是原始二进制 body，不经 JSON / base64，单独按大小上限流式读取。 */
async function readRawBody(req, limit, tooLargeMessage) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new ApiError(413, tooLargeMessage);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/* ---------------- 校验 ---------------- */
const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

function text(value, { min = 1, max = 200, label = '内容' } = {}) {
  if (typeof value !== 'string') throw bad(`${label}格式不正确`);
  const trimmed = value.trim();
  if (trimmed.length < min) throw bad(`${label}不能为空`);
  if (trimmed.length > max) throw bad(`${label}最多 ${max} 个字`);
  return trimmed;
}

function positiveInt(value, label) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw bad(`${label}需要是正整数`);
  return n;
}

/** 空字符串 / null 表示不限；否则要求是 0 或正整数 */
function optionalLimit(value, label) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw bad(`${label}需要是 0 或正整数`);
  return n;
}

function images(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw bad('图片格式不正确');
  if (value.length > MAX_IMAGES) throw bad(`最多上传 ${MAX_IMAGES} 张图片`);
  for (const url of value) {
    if (typeof url !== 'string' || !url.startsWith('data:image/')) throw bad('图片格式不正确');
    if (url.length > MAX_IMAGE_CHARS) throw bad('单张图片不能超过 2MB');
  }
  return value;
}

function videos(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw bad('视频格式不正确');
  if (value.length > MAX_VIDEOS) throw bad(`一次最多发送 ${MAX_VIDEOS} 个视频`);
  for (const url of value) {
    if (typeof url !== 'string' || !VIDEO_URL_RE.test(url)) throw bad('视频格式不正确');
  }
  return value;
}

function dayString(value, label = '日期') {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw bad(`${label}格式不正确`);
  return value;
}

const MAX_AVATAR_CHARS = 900 * 1024; // 约 600KB 图片

function avatarString(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || !value.startsWith('data:image/')) throw bad('头像格式不正确');
  if (value.length > MAX_AVATAR_CHARS) throw bad('头像不能超过 600KB');
  return value;
}

function todayString() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function addDaysIso(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

/* ---------------- 行 -> 接口对象 ---------------- */
const userJson = (row) => ({
  id: row.id,
  username: row.username,
  gender: row.gender,
  birthDate: row.birth_date,
  role: row.role,
  nickname: row.nickname,
  avatar: row.avatar ?? '',
  createdAt: row.created_at,
  deletionPending: Boolean(row.deletion_requested_at),
  deletionDueAt: row.deletion_due_at ?? '',
});

/** 注销冷静期账号对其他用户不可见 */
function isDeletingAccount(db, userId) {
  if (!userId) return false;
  const row = db.prepare('SELECT deletion_requested_at FROM users WHERE id = ?').get(userId);
  return Boolean(row?.deletion_requested_at);
}

const announcementJson = (row) => ({
  id: row.id,
  title: row.title,
  body: row.body,
  active: Boolean(row.active),
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const requestJson = (row) => ({
  id: row.id,
  fromUserId: row.from_user_id,
  toUserId: row.to_user_id,
  status: row.status,
  createdAt: row.created_at,
  respondedAt: row.responded_at ?? undefined,
});

const pairJson = (row) => ({
  id: row.id,
  ownerId: row.owner_id,
  puppyId: row.puppy_id,
  createdAt: row.created_at,
});

const coinJson = (row) => ({ id: row.id, puppyId: row.puppy_id, balance: row.balance });

const txJson = (row) => ({
  id: row.id,
  puppyId: row.puppy_id,
  amount: row.amount,
  type: row.type,
  operatorId: row.operator_id,
  operatorNickname: row.operator_nickname,
  note: row.note,
  balanceAfter: row.balance_after,
  createdAt: row.created_at,
});

const coinEventJson = (row) => ({
  id: row.id,
  txId: row.tx_id,
  puppyId: row.puppy_id,
  amount: row.amount,
  type: row.type,
  note: row.note,
  operatorNickname: row.operator_nickname,
  balanceAfter: row.balance_after,
  createdAt: row.created_at,
  seen: Boolean(row.seen_at),
});

const feedbackJson = (row) => ({
  id: row.id,
  userId: row.user_id,
  username: row.username,
  nickname: row.nickname,
  role: row.role,
  content: row.content,
  status: row.status,
  source: row.source ?? 'official',
  appVersion: row.app_version ?? '',
  packageName: row.package_name ?? '',
  createdAt: row.created_at,
  handledAt: row.handled_at,
});

const reportJson = (row) => ({
  id: row.id,
  reporterId: row.reporter_id,
  reporterUsername: row.reporter_username,
  reporterNickname: row.reporter_nickname,
  targetType: row.target_type,
  targetId: row.target_id,
  targetUserId: row.target_user_id,
  targetUsername: row.target_username,
  targetNickname: row.target_nickname,
  reason: row.reason,
  detail: row.detail,
  snapshot: row.snapshot,
  status: row.status,
  createdAt: row.created_at,
  handledAt: row.handled_at,
});

const blockJson = (row) => ({
  userId: row.id,
  username: row.username,
  nickname: row.nickname,
  avatar: row.avatar ?? '',
  role: row.role,
  createdAt: row.created_at,
});

const itemJson = (row) => ({
  id: row.id,
  ownerId: row.owner_id,
  name: row.name,
  expiresAt: row.expires_at,
  price: row.price,
  status: row.status,
  stock: row.stock ?? null,
  perPuppyLimit: row.per_puppy_limit ?? null,
  soldOut: row.stock !== null && row.stock !== undefined && row.stock <= 0,
  createdAt: row.created_at,
});

const redemptionJson = (row) => ({
  id: row.id,
  itemId: row.item_id,
  itemName: row.item_name,
  price: row.price,
  puppyId: row.puppy_id,
  puppyNickname: row.puppy_nickname,
  ownerId: row.owner_id,
  ownerNickname: row.owner_nickname ?? '',
  status: row.status ?? 'used',
  usedAt: row.used_at ?? '',
  usedBy: row.used_by ?? '',
  cancelledAt: row.cancelled_at ?? '',
  cancelledBy: row.cancelled_by ?? '',
  redeemedAt: row.redeemed_at,
});

const conversationJson = (row) => ({
  id: row.id,
  type: row.type,
  ownerId: row.owner_id,
  puppyId: row.puppy_id ?? undefined,
  createdAt: row.created_at,
});

function parseJsonArray(value) {
  try {
    const parsed = JSON.parse(value ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** 有 media 行时按索引替换成文件 URL；迁移前的历史项继续保留 data URL。 */
function imageFields(media, ownerType, ownerId, row) {
  const records = media?.listFor(ownerType, ownerId) ?? [];
  const byIndex = new Map(records.map((item) => [item.idx, item]));
  const images = parseJsonArray(row.images);
  const thumbs = parseJsonArray(row.image_thumbs);
  return {
    images: images.map((item, index) => {
      const record = byIndex.get(index);
      return record ? media.urlFor(record.id, 'original') : item;
    }),
    imageThumbs: images.map((item, index) => {
      const record = byIndex.get(index);
      return record ? media.urlFor(record.id, 'thumb') : (thumbs[index] ?? '');
    }),
  };
}

const messageJson = (row, media) => ({
  id: row.id,
  conversationId: row.conversation_id,
  senderId: row.sender_id,
  senderNickname: row.sender_nickname,
  text: row.text,
  ...imageFields(media, 'message', row.id, row),
  videos: parseJsonArray(row.videos),
  replyTo: row.reply_to_id
    ? {
        id: row.reply_to_id,
        senderNickname: row.reply_to_sender,
        text: row.reply_to_text,
        image: Boolean(row.reply_to_image),
        video: Boolean(row.reply_to_video),
        thumb: row.reply_to_thumb || '',
        deleted: false,
      }
    : null,
  clientId: row.client_id ?? '',
  createdAt: row.created_at,
  deleted: Boolean(row.deleted),
});

const postJson = (db, row, media) => ({
  id: row.id,
  ownerId: row.owner_id,
  authorId: row.author_id,
  authorNickname: row.author_nickname,
  authorAvatar: db.prepare('SELECT avatar FROM users WHERE id = ?').get(row.author_id)?.avatar ?? '',
  text: row.text,
  ...imageFields(media, 'post', row.id, row),
  likedBy: db.prepare('SELECT user_id FROM post_likes WHERE post_id = ? ORDER BY created_at').all(row.id).map((r) => r.user_id),
  createdAt: row.created_at,
});

const commentJson = (row) => ({
  id: row.id,
  postId: row.post_id,
  authorId: row.author_id,
  authorNickname: row.author_nickname,
  text: row.text,
  createdAt: row.created_at,
  deleted: Boolean(row.deleted),
});

const statusJson = (row) => ({
  id: row.id,
  puppyId: row.puppy_id,
  text: row.text,
  createdAt: row.created_at,
});

/* ---------------- 业务查询 ---------------- */
const pairOfPuppy = (db, puppyId) => db.prepare('SELECT * FROM pairs WHERE puppy_id = ?').get(puppyId);
const ownerIdOf = (db, user) =>
  user.role === 'owner' ? user.id : pairOfPuppy(db, user.id)?.owner_id;

function groupIdOf(db, user) {
  if (user.role === 'owner') return user.id;
  return pairOfPuppy(db, user.id)?.owner_id ?? '';
}

function blockedIds(db, userId) {
  return new Set(
    db.prepare('SELECT blocked_id FROM blocks WHERE blocker_id = ?').all(userId).map((row) => row.blocked_id),
  );
}

function isBlocked(db, blockerId, blockedId) {
  return Boolean(
    db.prepare('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?').get(blockerId, blockedId),
  );
}

function blockedEither(db, a, b) {
  return isBlocked(db, a, b) || isBlocked(db, b, a);
}

function requireBoundPuppy(db, user) {
  if (user.role !== 'puppy') throw denied('只有小狗账户可以这样做');
  const pair = pairOfPuppy(db, user.id);
  if (!pair) throw bad('还没有绑定主人');
  return pair;
}

function coinAccount(db, puppyId) {
  let row = db.prepare('SELECT * FROM coin_accounts WHERE puppy_id = ?').get(puppyId);
  if (!row) {
    const id = newId('coin_');
    db.prepare('INSERT INTO coin_accounts (id, puppy_id, balance) VALUES (?, ?, 0)').run(id, puppyId);
    row = db.prepare('SELECT * FROM coin_accounts WHERE id = ?').get(id);
  }
  return row;
}

function ensureGroupConversation(db, ownerId) {
  let row = db
    .prepare("SELECT * FROM conversations WHERE owner_id = ? AND type = 'group'")
    .get(ownerId);
  if (!row) {
    const id = newId('conv_');
    db.prepare(
      "INSERT INTO conversations (id, type, owner_id, puppy_id, created_at) VALUES (?, 'group', ?, NULL, ?)",
    ).run(id, ownerId, nowIso());
    row = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
  }
  return row;
}

function ensureDmConversation(db, ownerId, puppyId) {
  let row = db
    .prepare("SELECT * FROM conversations WHERE owner_id = ? AND puppy_id = ? AND type = 'dm'")
    .get(ownerId, puppyId);
  if (!row) {
    const id = newId('conv_');
    db.prepare(
      "INSERT INTO conversations (id, type, owner_id, puppy_id, created_at) VALUES (?, 'dm', ?, ?, ?)",
    ).run(id, ownerId, puppyId, nowIso());
    row = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id);
  }
  return row;
}

/** 同意一条绑定申请：建关系、开币账户、关掉其它待处理申请、准备好会话 */
function acceptPairRequest(db, request) {
  const from = db.prepare('SELECT * FROM users WHERE id = ?').get(request.from_user_id);
  const to = db.prepare('SELECT * FROM users WHERE id = ?').get(request.to_user_id);
  const ownerId = from.role === 'owner' ? from.id : to.id;
  const puppyId = from.role === 'puppy' ? from.id : to.id;
  if (pairOfPuppy(db, puppyId)) throw bad('这只小狗已经有主人了');

  tx(db, () => {
    const pairId = newId('pair_');
    db.prepare('INSERT INTO pairs (id, owner_id, puppy_id, created_at) VALUES (?, ?, ?, ?)').run(
      pairId, ownerId, puppyId, nowIso(),
    );
    coinAccount(db, puppyId);
    db.prepare("UPDATE requests SET status = 'accepted', responded_at = ? WHERE id = ?").run(nowIso(), request.id);
    db.prepare(
      "UPDATE requests SET status = 'rejected', responded_at = ? WHERE status = 'pending' AND (from_user_id = ? OR to_user_id = ?)",
    ).run(nowIso(), puppyId, puppyId);
    ensureGroupConversation(db, ownerId);
    ensureDmConversation(db, ownerId, puppyId);
  });
}

function conversationViews(db, user) {  const ownerId = ownerIdOf(db, user);
  if (!ownerId) return [];
  const pairs = db.prepare('SELECT * FROM pairs WHERE owner_id = ? ORDER BY created_at').all(ownerId);
  const views = [];

  const pushView = (row, title, hint, avatar = '', peerId = '') => {
    const last = db
      .prepare('SELECT created_at FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(row.id);
    views.push({
      conversation: conversationJson(row),
      title,
      hint,
      avatar,
      lastAt: last?.created_at ?? undefined,
      peerId: peerId || undefined,
      blockedByMe: Boolean(peerId) && isBlocked(db, user.id, peerId),
      blockedMe: Boolean(peerId) && isBlocked(db, peerId, user.id),
    });
  };

  pushView(
    ensureGroupConversation(db, ownerId),
    '团体频道',
    user.role === 'owner'
      ? `你和全部 ${pairs.length} 只小狗的群聊，大家都能看到`
      : '主人和全部小狗的群聊，消息所有人都能看到',
  );

  if (user.role === 'owner') {
    for (const pair of pairs) {
      const puppy = db.prepare('SELECT * FROM users WHERE id = ?').get(pair.puppy_id);
      if (puppy && !puppy.deletion_requested_at) {
        pushView(
          ensureDmConversation(db, ownerId, pair.puppy_id),
          puppy.nickname,
          '和这只小狗的私聊，其他人看不到',
          puppy.avatar ?? '',
          puppy.id,
        );
      }
    }
  } else {
    const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(ownerId);
    if (owner && !owner.deletion_requested_at) {
      pushView(
        ensureDmConversation(db, ownerId, user.id),
        owner.nickname ?? '主人',
        '和主人的私聊，其他人看不到',
        owner.avatar ?? '',
        ownerId,
      );
    }
  }

  return views.sort((a, b) => String(b.lastAt ?? '').localeCompare(String(a.lastAt ?? '')) || a.title.localeCompare(b.title));
}

function assertConversationAccess(db, user, conversation) {
  const ownerId = ownerIdOf(db, user);
  if (!ownerId || conversation.owner_id !== ownerId) throw denied('这个会话不属于你的团体');
  if (conversation.type === 'dm' && user.role === 'puppy' && conversation.puppy_id !== user.id) {
    throw denied('这个会话不属于你');
  }
  return ownerId;
}

/** 每个会话里别人发来、自己还没读的消息数量 */
function unreadSummary(db, user) {
  const views = conversationViews(db, user);
  const blocked = blockedIds(db, user.id);
  const deleting = new Set(
    db.prepare("SELECT id FROM users WHERE deletion_requested_at <> ''").all().map((row) => row.id),
  );
  const hidden = [...new Set([...blocked, ...deleting])];
  const hiddenSql = hidden.length ? ` AND sender_id NOT IN (${hidden.map(() => '?').join(',')})` : '';
  const hiddenPostSql = hidden.length ? ` AND author_id NOT IN (${hidden.map(() => '?').join(',')})` : '';
  const byConversation = {};
  let latestUnread = null;
  for (const view of views) {
    const read = db
      .prepare('SELECT last_read_at FROM conversation_reads WHERE conversation_id = ? AND user_id = ?')
      .get(view.conversation.id, user.id);
    const readAt = read?.last_read_at ?? '';
    const count = db
      .prepare(
        `SELECT COUNT(*) AS n FROM messages
         WHERE conversation_id = ? AND sender_id <> ? AND deleted = 0 AND created_at > ?${hiddenSql}`,
      )
      .get(view.conversation.id, user.id, readAt, ...hidden).n;
    if (count === 0) continue;
    const last = db
      .prepare(
        `SELECT * FROM messages
         WHERE conversation_id = ? AND sender_id <> ? AND deleted = 0 AND created_at > ?${hiddenSql}
         ORDER BY created_at DESC, id DESC LIMIT 1`,
      )
      .get(view.conversation.id, user.id, readAt, ...hidden);
    byConversation[view.conversation.id] = count;
    if (last && (!latestUnread || last.created_at > latestUnread.createdAt)) {
      latestUnread = {
        conversationId: view.conversation.id,
        title: view.title,
        senderNickname: last.sender_nickname,
        preview: last.text
          || (JSON.parse(last.images).length > 0 ? '[图片]' : (parseJsonArray(last.videos).length > 0 ? '[视频]' : '新消息')),
        createdAt: last.created_at,
      };
    }
  }
  const ownerId = ownerIdOf(db, user);
  let latestPost = null;
  if (ownerId) {
    const row = db
      .prepare(`SELECT * FROM posts WHERE owner_id = ?${hiddenPostSql} ORDER BY created_at DESC, id DESC LIMIT 1`)
      .get(ownerId, ...hidden);
    if (row) {
      latestPost = {
        id: row.id,
        authorId: row.author_id,
        authorNickname: row.author_nickname,
        preview: row.text.slice(0, 40) || '[图片]',
        createdAt: row.created_at,
      };
    }
  }

  let latestStatus = null;
  let pendingRedemptions = 0;
  if (user.role === 'owner') {
    pendingRedemptions = db
      .prepare("SELECT COUNT(*) AS n FROM redemptions WHERE owner_id = ? AND status = 'pending'")
      .get(user.id).n;
    const statusHiddenSql = hidden.length ? ` AND s.puppy_id NOT IN (${hidden.map(() => '?').join(',')})` : '';
    const row = db
      .prepare(
        `SELECT s.*, u.nickname AS puppy_nickname FROM statuses s
         JOIN pairs p ON p.puppy_id = s.puppy_id
         JOIN users u ON u.id = s.puppy_id
         WHERE p.owner_id = ?${statusHiddenSql}
         ORDER BY s.created_at DESC, s.id DESC LIMIT 1`,
      )
      .get(user.id, ...hidden);
    if (row) {
      latestStatus = {
        puppyId: row.puppy_id,
        puppyNickname: row.puppy_nickname,
        text: row.text,
        createdAt: row.created_at,
      };
    }
  }

  return {
    chatUnread: Object.values(byConversation).reduce((sum, n) => sum + n, 0),
    byConversation,
    latestUnread,
    latestPost,
    latestStatus,
    pendingRedemptions,
  };
}

/* ---------------- 路由 ---------------- */
export function createApp({
  db,
  staticDir = null,
  apkDir = null,
  mediaDir = null,
  allowImport = false,
  allowTestReset = false,
  adminPassword = null,
  requireClient = null,
  clientKey = null,
  sourceUrl = null,
}) {
  const routes = [];
  const route = (method, pattern, handler, opts = {}) => routes.push({ method, pattern, handler, ...opts });
  const media = createMediaStore({
    db,
    mediaDir: mediaDir ?? join(process.cwd(), 'data', 'media'),
  });

  const findRoute = (method, path) => {
    for (const r of routes) {
      if (r.method !== method) continue;
      const m = path.match(r.pattern);
      if (m) return { route: r, params: m.slice(1).map(decodeURIComponent) };
    }
    return null;
  };

  /* ---- 管理后台：单密码登录 + 令牌 + 登录限速 ---- */
  const ADMIN_PASSWORD = adminPassword ?? process.env.ADMIN_PASSWORD ?? (allowTestReset ? 'test-admin-pass' : '');
  if (!ADMIN_PASSWORD) {
    throw new Error('缺少 ADMIN_PASSWORD 环境变量，拒绝使用默认管理员密码启动');
  }
  const CLIENT_KEY = clientKey ?? process.env.CLIENT_KEY ?? '';
  const REQUIRE_CLIENT = requireClient ?? Boolean(CLIENT_KEY);
  const SOURCE_URL = sourceUrl ?? process.env.SOURCE_URL ?? 'https://github.com/YiDiandianBL/YourPuppy';
  const ADMIN_TOKEN_TTL = 12 * 60 * 60 * 1000;
  const adminTokens = new Map(); // token -> expiresAt
  const adminLoginGuard = new Map(); // ip -> { fails, lockedUntil }
  const ADMIN_MAX_FAILS = 5;
  const ADMIN_LOCK_MS = 10 * 60 * 1000;

  const sameSecret = (input) => {
    const a = Buffer.from(String(input));
    const b = Buffer.from(ADMIN_PASSWORD);
    return a.length === b.length && timingSafeEqual(a, b);
  };

  function checkAdminLock(ip) {
    const guard = adminLoginGuard.get(ip);
    if (guard?.lockedUntil && guard.lockedUntil > Date.now()) {
      const minutes = Math.ceil((guard.lockedUntil - Date.now()) / 60000);
      throw new ApiError(429, `密码错误次数过多，请 ${minutes} 分钟后再试`);
    }
  }

  function noteAdminFailure(ip) {
    const guard = adminLoginGuard.get(ip) ?? { fails: 0, lockedUntil: 0 };
    guard.fails += 1;
    if (guard.fails >= ADMIN_MAX_FAILS) {
      guard.fails = 0;
      guard.lockedUntil = Date.now() + ADMIN_LOCK_MS;
    }
    adminLoginGuard.set(ip, guard);
  }

  function requireAdmin(req) {
    const token = String(req.headers['x-admin-token'] ?? '');
    const expiresAt = adminTokens.get(token);
    if (!token || !expiresAt || expiresAt < Date.now()) {
      adminTokens.delete(token);
      throw new ApiError(401, '管理员登录已过期，请重新登录');
    }
  }

  function adminAccountJson(row) {
    const pair = db.prepare('SELECT * FROM pairs WHERE owner_id = ? OR puppy_id = ?').get(row.id, row.id);
    const partnerId = row.role === 'owner'
      ? db.prepare('SELECT puppy_id FROM pairs WHERE owner_id = ? ORDER BY created_at').all(row.id).map((p) => p.puppy_id)
      : pair?.owner_id;
    const partners = Array.isArray(partnerId)
      ? partnerId.map((id) => db.prepare('SELECT id, username, nickname FROM users WHERE id = ?').get(id)).filter(Boolean)
      : partnerId
        ? [db.prepare('SELECT id, username, nickname FROM users WHERE id = ?').get(partnerId)].filter(Boolean)
        : [];
    const balance = row.role === 'puppy' ? (coinAccount(db, row.id).balance ?? 0) : null;
    return {
      ...userJson(row),
      banned: Boolean(row.banned),
      bannedAt: row.banned_at ?? '',
      bannedReason: row.banned_reason ?? '',
      partners,
      balance,
    };
  }

  function deleteAccount(id) {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!user) throw new ApiError(404, '账号不存在');
    const mediaMessages = db
      .prepare('SELECT id FROM messages WHERE sender_id = ? OR conversation_id IN (SELECT id FROM conversations WHERE owner_id = ? OR puppy_id = ?)')
      .all(id, id, id)
      .map((row) => row.id);
    const mediaPosts = db
      .prepare('SELECT id FROM posts WHERE owner_id = ? OR author_id = ?')
      .all(id, id)
      .map((row) => row.id);
    tx(db, () => {
      const conversations = db
        .prepare('SELECT id FROM conversations WHERE owner_id = ? OR puppy_id = ?')
        .all(id, id);
      for (const conversation of conversations) {
        db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(conversation.id);
        db.prepare('DELETE FROM conversation_reads WHERE conversation_id = ?').run(conversation.id);
      }
      db.prepare('DELETE FROM conversations WHERE owner_id = ? OR puppy_id = ?').run(id, id);
      db.prepare('DELETE FROM messages WHERE sender_id = ?').run(id);

      const postIds = db
        .prepare('SELECT id FROM posts WHERE owner_id = ? OR author_id = ?')
        .all(id, id)
        .map((row) => row.id);
      for (const postId of postIds) {
        db.prepare('DELETE FROM comments WHERE post_id = ?').run(postId);
        db.prepare('DELETE FROM post_likes WHERE post_id = ?').run(postId);
      }
      db.prepare('DELETE FROM posts WHERE owner_id = ? OR author_id = ?').run(id, id);
      db.prepare('DELETE FROM comments WHERE author_id = ?').run(id);
      db.prepare('DELETE FROM post_likes WHERE user_id = ?').run(id);

      db.prepare('DELETE FROM redemptions WHERE owner_id = ? OR puppy_id = ?').run(id, id);
      db.prepare('DELETE FROM items WHERE owner_id = ?').run(id);
      db.prepare('DELETE FROM coin_tx WHERE puppy_id = ?').run(id);
      db.prepare('DELETE FROM coin_events WHERE puppy_id = ?').run(id);
      db.prepare('DELETE FROM coin_accounts WHERE puppy_id = ?').run(id);
      db.prepare('DELETE FROM statuses WHERE puppy_id = ?').run(id);
      db.prepare('DELETE FROM feedbacks WHERE user_id = ?').run(id);
      db.prepare('DELETE FROM blocks WHERE blocker_id = ? OR blocked_id = ?').run(id, id);
      db.prepare('DELETE FROM reports WHERE reporter_id = ? OR target_user_id = ?').run(id, id);
      db.prepare('DELETE FROM pairs WHERE owner_id = ? OR puppy_id = ?').run(id, id);
      db.prepare('DELETE FROM requests WHERE from_user_id = ? OR to_user_id = ?').run(id, id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      db.prepare('DELETE FROM users WHERE id = ?').run(id);
    });
    for (const messageId of mediaMessages) {
      void media.deleteByOwner('message', messageId).catch(() => {});
      void media.deleteByOwner('message_video', messageId).catch(() => {});
    }
    for (const postId of mediaPosts) {
      void media.deleteByOwner('post', postId).catch(() => {});
    }
    void media.deleteByOwner('video_draft', id).catch(() => {});
  }

  function purgeDueDeletions() {
    const due = db
      .prepare("SELECT id FROM users WHERE deletion_due_at <> '' AND deletion_due_at <= ?")
      .all(nowIso());
    for (const row of due) {
      try {
        deleteAccount(row.id);
      } catch (error) {
        console.error('[deletion] 清理账号失败', row.id, error);
      }
    }
  }

  purgeDueDeletions();
  const deletionTimer = setInterval(purgeDueDeletions, 60 * 60 * 1000);
  deletionTimer.unref?.();
  const cleanupVideoDrafts = () => {
    void media.deleteExpiredVideoDrafts().catch(() => {});
  };
  cleanupVideoDrafts();
  const videoDraftTimer = setInterval(cleanupVideoDrafts, 60 * 60 * 1000);
  videoDraftTimer.unref?.();

  function resolveReportTarget(user, targetType, targetId) {
    const myGroup = groupIdOf(db, user);
    if (!myGroup) throw bad('还没有加入团体，暂时不能举报');
    if (targetType === 'post') {
      const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(targetId);
      if (!post) throw new ApiError(404, '动态不存在');
      if (post.owner_id !== myGroup) throw denied('只能举报自己团体里的动态');
      const target = db.prepare('SELECT * FROM users WHERE id = ?').get(post.author_id);
      if (!target || target.deletion_requested_at) throw new ApiError(404, '发布者不存在');
      const images = JSON.parse(post.images);
      return {
        target,
        snapshot: `动态：${post.text || '[纯图片]'}${images.length ? `（${images.length} 张图片）` : ''}`.slice(0, 500),
      };
    }
    if (targetType === 'user') {
      const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
      if (!target || target.deletion_requested_at) throw new ApiError(404, '用户不存在');
      if (target.id === user.id) throw bad('不能举报自己');
      if (groupIdOf(db, target) !== myGroup) throw denied('只能举报自己团体里的成员');
      return {
        target,
        snapshot: `用户：${target.nickname}（@${target.username}，${target.role === 'owner' ? '主人' : '小狗'}）`,
      };
    }
    throw bad('举报对象类型不正确');
  }

  /* ---- 实时事件（SSE）：前台刷新与安卓常驻通知共用 ---- */
  const eventClients = new Map(); // userId -> Set<res>

  const eventRecipients = (db, conversation) => {
    if (conversation.type === 'group') {
      const puppies = db.prepare('SELECT puppy_id FROM pairs WHERE owner_id = ?').all(conversation.owner_id);
      return [conversation.owner_id, ...puppies.map((p) => p.puppy_id)];
    }
    return [conversation.owner_id, conversation.puppy_id];
  };

  const broadcast = (userIds, payload) => {
    const data = `event: message\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const userId of new Set(userIds.filter(Boolean))) {
      const set = eventClients.get(userId);
      if (!set) continue;
      for (const res of set) {
        try {
          res.write(data);
        } catch {
          set.delete(res);
        }
      }
    }
  };

  route('GET', /^\/api\/events$/, ({ user, res }) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(': connected\n\n');
    res.flushHeaders?.();

    let set = eventClients.get(user.id);
    if (!set) {
      set = new Set();
      eventClients.set(user.id, set);
    }
    set.add(res);

    const ping = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        /* 连接已断开，close 事件里会清理 */
      }
    }, 25_000);
    ping.unref?.();

    const cleanup = () => {
      clearInterval(ping);
      const bucket = eventClients.get(user.id);
      bucket?.delete(res);
      if (bucket && bucket.size === 0) eventClients.delete(user.id);
    };
    res.on('close', cleanup);

    return { stream: true };
  }, { auth: true, allowQueryToken: true, stream: true });

  /* ---- 账号 ---- */
  route('POST', /^\/api\/auth\/register$/, ({ body }) => {
    const username = text(body.username, { min: 3, max: 20, label: '账户名' });
    if (!USERNAME_RE.test(username)) throw bad('账户名只能是 3–20 位字母、数字或下划线');
    const password = text(body.password, { min: 6, max: 64, label: '密码' });
    const nickname = text(body.nickname, { max: 12, label: '昵称' });
    const gender = body.gender;
    if (!['male', 'female', 'other'].includes(gender)) throw bad('请选择性别');
    const role = body.role;
    if (!['owner', 'puppy'].includes(role)) throw bad('请选择身份');
    const birthDate = dayString(body.birthDate, '出生日期');
    if (ageInYears(birthDate) < 18) throw bad('需年满 18 岁才能注册');
    if (body.acceptedAgreements !== true) throw bad('请先阅读并同意用户协议和隐私政策');
    if (body.agreementVersion !== AGREEMENT_VERSION) throw bad('协议已更新，请重新阅读并同意');
    if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
      throw bad('该账户名已被使用');
    }
    const { hash, salt } = hashPassword(password);
    const id = newId('u_');
    const stamp = nowIso();
    db.prepare(
      `INSERT INTO users (id, username, gender, birth_date, password_hash, password_salt, role, nickname, created_at, agreement_version, agreed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, username, gender, birthDate, hash, salt, role, nickname, stamp, AGREEMENT_VERSION, stamp);
    if (role === 'puppy') coinAccount(db, id);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    return { status: 201, body: { token: issueToken(db, id), user: userJson(user) } };
  });

  route('POST', /^\/api\/auth\/login$/, ({ body }) => {
    const username = text(body.username, { min: 1, max: 20, label: '账户名' });
    const password = text(body.password, { min: 1, max: 64, label: '密码' });
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!row) throw new ApiError(401, '账户不存在');
    if (row.deletion_due_at && row.deletion_due_at <= nowIso()) {
      deleteAccount(row.id);
      throw new ApiError(401, '账户已注销');
    }
    if (row.banned) throw new ApiError(403, '这个账号已被封禁，如有疑问请联系管理员');
    if (!verifyPassword(password, row.password_salt, row.password_hash)) {
      throw new ApiError(401, '密码不正确');
    }
    return { body: { token: issueToken(db, row.id), user: userJson(row) } };
  });

  route('GET', /^\/api\/auth\/me$/, ({ user }) => ({ body: { user: userJson(user) } }), {
    auth: true,
    allowDeleting: true,
  });

  route('POST', /^\/api\/auth\/logout$/, ({ token }) => {
    revokeToken(db, token);
    return { body: { ok: true } };
  }, { auth: true, allowBanned: true, allowDeleting: true });

  route('POST', /^\/api\/auth\/delete-request$/, ({ body, user }) => {
    const password = text(body.password, { min: 1, max: 64, label: '密码' });
    if (!verifyPassword(password, user.password_salt, user.password_hash)) {
      throw new ApiError(401, '密码不正确');
    }
    const dueAt = addDaysIso(DELETION_GRACE_DAYS);
    tx(db, () => {
      db.prepare('UPDATE users SET deletion_requested_at = ?, deletion_due_at = ? WHERE id = ?').run(
        nowIso(),
        dueAt,
        user.id,
      );
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
    });
    return { body: { ok: true, dueAt } };
  }, { auth: true });

  route('POST', /^\/api\/auth\/cancel-deletion$/, ({ user }) => {
    db.prepare("UPDATE users SET deletion_requested_at = '', deletion_due_at = '' WHERE id = ?").run(user.id);
    return {
      body: { user: userJson(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)) },
    };
  }, { auth: true, allowDeleting: true });

  /* ---- 管理后台 ---- */
  route('POST', /^\/api\/admin\/login$/, ({ body, req }) => {
    const ip = req.socket.remoteAddress ?? 'unknown';
    checkAdminLock(ip);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!sameSecret(password)) {
      noteAdminFailure(ip);
      throw new ApiError(401, '密码不正确');
    }
    adminLoginGuard.delete(ip);
    const token = randomBytes(24).toString('hex');
    adminTokens.set(token, Date.now() + ADMIN_TOKEN_TTL);
    return { body: { token, expiresIn: ADMIN_TOKEN_TTL } };
  });

  route('POST', /^\/api\/admin\/logout$/, ({ req }) => {
    adminTokens.delete(String(req.headers['x-admin-token'] ?? ''));
    return { body: { ok: true } };
  });

  route('GET', /^\/api\/admin\/stats$/, ({ req }) => {
    requireAdmin(req);
    const total = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
    const owners = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'owner'").get().n;
    const puppies = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'puppy'").get().n;
    const banned = db.prepare('SELECT COUNT(*) AS n FROM users WHERE banned = 1').get().n;
    const pairs = db.prepare('SELECT COUNT(*) AS n FROM pairs').get().n;
    const openFeedbacks = db.prepare("SELECT COUNT(*) AS n FROM feedbacks WHERE status = 'open'").get().n;
    const openReports = db.prepare("SELECT COUNT(*) AS n FROM reports WHERE status = 'open'").get().n;
    return { body: { total, owners, puppies, banned, pairs, openFeedbacks, openReports } };
  });

  route('GET', /^\/api\/admin\/announcements$/, ({ req }) => {
    requireAdmin(req);
    const rows = db.prepare('SELECT * FROM announcements ORDER BY created_at DESC').all();
    return { body: { announcements: rows.map(announcementJson) } };
  });

  route('POST', /^\/api\/admin\/announcements$/, ({ body, req }) => {
    requireAdmin(req);
    const title = text(body.title, { max: 30, label: '公告标题' });
    const content = text(body.body, { max: 300, label: '公告内容' });
    const active = body.active === undefined ? true : Boolean(body.active);
    const id = newId('ann_');
    const stamp = nowIso();
    db.prepare(
      'INSERT INTO announcements (id, title, body, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(id, title, content, active ? 1 : 0, stamp, stamp);
    return {
      status: 201,
      body: { announcement: announcementJson(db.prepare('SELECT * FROM announcements WHERE id = ?').get(id)) },
    };
  });

  route('PATCH', /^\/api\/admin\/announcements\/([^/]+)$/, ({ params, body, req }) => {
    requireAdmin(req);
    const row = db.prepare('SELECT * FROM announcements WHERE id = ?').get(params[0]);
    if (!row) throw new ApiError(404, '公告不存在');
    const title = body.title === undefined ? row.title : text(body.title, { max: 30, label: '公告标题' });
    const content = body.body === undefined ? row.body : text(body.body, { max: 300, label: '公告内容' });
    const active = body.active === undefined ? Boolean(row.active) : Boolean(body.active);
    db.prepare('UPDATE announcements SET title = ?, body = ?, active = ?, updated_at = ? WHERE id = ?').run(
      title,
      content,
      active ? 1 : 0,
      nowIso(),
      row.id,
    );
    return {
      body: { announcement: announcementJson(db.prepare('SELECT * FROM announcements WHERE id = ?').get(row.id)) },
    };
  });

  route('DELETE', /^\/api\/admin\/announcements\/([^/]+)$/, ({ params, req }) => {
    requireAdmin(req);
    const row = db.prepare('SELECT id FROM announcements WHERE id = ?').get(params[0]);
    if (!row) throw new ApiError(404, '公告不存在');
    db.prepare('DELETE FROM announcements WHERE id = ?').run(row.id);
    return { body: { ok: true } };
  });

  route('GET', /^\/api\/admin\/feedbacks$/, ({ req, query }) => {
    requireAdmin(req);
    const status = String(query.get('status') ?? '');
    const rows = db
      .prepare('SELECT * FROM feedbacks ORDER BY created_at DESC, id DESC')
      .all()
      .filter((row) => !status || row.status === status);
    return { body: { feedbacks: rows.map(feedbackJson) } };
  });

  route('PATCH', /^\/api\/admin\/feedbacks\/([^/]+)$/, ({ params, body, req }) => {
    requireAdmin(req);
    const row = db.prepare('SELECT * FROM feedbacks WHERE id = ?').get(params[0]);
    if (!row) throw new ApiError(404, '反馈不存在');
    const status = body.status === undefined ? row.status : String(body.status);
    if (!['open', 'handled'].includes(status)) throw new ApiError(400, '状态不正确');
    db.prepare('UPDATE feedbacks SET status = ?, handled_at = ? WHERE id = ?').run(
      status,
      status === 'handled' ? (row.handled_at || nowIso()) : '',
      row.id,
    );
    return { body: { feedback: feedbackJson(db.prepare('SELECT * FROM feedbacks WHERE id = ?').get(row.id)) } };
  });

  route('DELETE', /^\/api\/admin\/feedbacks\/([^/]+)$/, ({ params, req }) => {
    requireAdmin(req);
    const row = db.prepare('SELECT id FROM feedbacks WHERE id = ?').get(params[0]);
    if (!row) throw new ApiError(404, '反馈不存在');
    db.prepare('DELETE FROM feedbacks WHERE id = ?').run(row.id);
    return { body: { ok: true } };
  });

  route('GET', /^\/api\/admin\/reports$/, ({ req, query }) => {
    requireAdmin(req);
    const status = String(query.get('status') ?? '');
    const rows = db
      .prepare('SELECT * FROM reports ORDER BY created_at DESC, id DESC')
      .all()
      .filter((row) => !status || row.status === status);
    return { body: { reports: rows.map(reportJson) } };
  });

  route('PATCH', /^\/api\/admin\/reports\/([^/]+)$/, ({ params, body, req }) => {
    requireAdmin(req);
    const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(params[0]);
    if (!row) throw new ApiError(404, '举报不存在');
    const status = body.status === undefined ? row.status : String(body.status);
    if (!['open', 'handled', 'dismissed'].includes(status)) throw bad('状态不正确');
    db.prepare('UPDATE reports SET status = ?, handled_at = ? WHERE id = ?').run(
      status,
      status === 'open' ? '' : row.handled_at || nowIso(),
      row.id,
    );
    return { body: { report: reportJson(db.prepare('SELECT * FROM reports WHERE id = ?').get(row.id)) } };
  });

  route('POST', /^\/api\/admin\/reports\/([^/]+)\/ban$/, ({ params, body, req }) => {
    requireAdmin(req);
    const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(params[0]);
    if (!report) throw new ApiError(404, '举报不存在');
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(report.target_user_id);
    if (!target) throw new ApiError(404, '被举报账号不存在');
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 50) : '';
    tx(db, () => {
      db.prepare('UPDATE users SET banned = 1, banned_at = ?, banned_reason = ? WHERE id = ?').run(
        nowIso(),
        reason,
        target.id,
      );
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id);
      db.prepare("UPDATE reports SET status = 'handled', handled_at = ? WHERE id = ?").run(
        nowIso(),
        report.id,
      );
    });
    return {
      body: {
        report: reportJson(db.prepare('SELECT * FROM reports WHERE id = ?').get(report.id)),
        account: adminAccountJson(db.prepare('SELECT * FROM users WHERE id = ?').get(target.id)),
      },
    };
  });

  route('POST', /^\/api\/admin\/reports\/([^/]+)\/delete-content$/, ({ params, req }) => {
    requireAdmin(req);
    const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(params[0]);
    if (!report) throw new ApiError(404, '举报不存在');
    if (report.target_type !== 'post') throw bad('这条举报不是动态内容');
    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(report.target_id);
    if (!post) throw new ApiError(404, '动态不存在或已删除');
    tx(db, () => {
      db.prepare('DELETE FROM comments WHERE post_id = ?').run(post.id);
      db.prepare('DELETE FROM post_likes WHERE post_id = ?').run(post.id);
      db.prepare('DELETE FROM posts WHERE id = ?').run(post.id);
      db.prepare("UPDATE reports SET status = 'handled', handled_at = ? WHERE id = ?").run(
        nowIso(),
        report.id,
      );
    });
    return {
      body: { ok: true, report: reportJson(db.prepare('SELECT * FROM reports WHERE id = ?').get(report.id)) },
    };
  });

  route('DELETE', /^\/api\/admin\/reports\/([^/]+)$/, ({ params, req }) => {
    requireAdmin(req);
    const row = db.prepare('SELECT id FROM reports WHERE id = ?').get(params[0]);
    if (!row) throw new ApiError(404, '举报不存在');
    db.prepare('DELETE FROM reports WHERE id = ?').run(row.id);
    return { body: { ok: true } };
  });

  route('GET', /^\/api\/admin\/accounts$/, ({ req, query }) => {
    requireAdmin(req);
    const keyword = String(query.get('q') ?? '').trim().toLowerCase();
    const role = String(query.get('role') ?? '');
    const state = String(query.get('state') ?? '');
    const rows = db.prepare('SELECT * FROM users ORDER BY created_at DESC').all().filter((row) => {
      if (role && row.role !== role) return false;
      if (state === 'banned' && !row.banned) return false;
      if (state === 'deleting' && !row.deletion_requested_at) return false;
      if (state === 'active' && (row.banned || row.deletion_requested_at)) return false;
      if (!keyword) return true;
      return row.username.toLowerCase().includes(keyword) || row.nickname.toLowerCase().includes(keyword);
    });
    return { body: { accounts: rows.map(adminAccountJson) } };
  });

  route('GET', /^\/api\/admin\/accounts\/([^/]+)$/, ({ params, req }) => {
    requireAdmin(req);
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(params[0]);
    if (!row) throw new ApiError(404, '账号不存在');
    const account = adminAccountJson(row);
    const count = (sql, ...args) => db.prepare(sql).get(...args).n;
    return {
      body: {
        account: {
          ...account,
          counts: {
            posts: count('SELECT COUNT(*) AS n FROM posts WHERE author_id = ?', row.id),
            messages: count('SELECT COUNT(*) AS n FROM messages WHERE sender_id = ?', row.id),
            comments: count('SELECT COUNT(*) AS n FROM comments WHERE author_id = ?', row.id),
            statuses: count('SELECT COUNT(*) AS n FROM statuses WHERE puppy_id = ?', row.id),
          },
        },
      },
    };
  });

  route('POST', /^\/api\/admin\/accounts\/([^/]+)\/ban$/, ({ params, body, req }) => {
    requireAdmin(req);
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(params[0]);
    if (!row) throw new ApiError(404, '账号不存在');
    const banned = Boolean(body.banned);
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 50) : '';
    db.prepare('UPDATE users SET banned = ?, banned_at = ?, banned_reason = ? WHERE id = ?').run(
      banned ? 1 : 0,
      banned ? nowIso() : '',
      banned ? reason : '',
      row.id,
    );
    if (banned) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id);
    return {
      body: {
        account: adminAccountJson(db.prepare('SELECT * FROM users WHERE id = ?').get(row.id)),
      },
    };
  });

  route('DELETE', /^\/api\/admin\/accounts\/([^/]+)$/, ({ params, req }) => {
    requireAdmin(req);
    deleteAccount(params[0]);
    return { body: { ok: true } };
  });

  /* ---- App 公告 ---- */
  route('GET', /^\/api\/announcement$/, () => {
    const row = db
      .prepare('SELECT * FROM announcements WHERE active = 1 ORDER BY updated_at DESC, created_at DESC LIMIT 1')
      .get();
    return { body: { announcement: row ? announcementJson(row) : null } };
  }, { auth: true });

  /* ---- 意见反馈 ---- */
  route('POST', /^\/api\/feedback$/, ({ body, user }) => {
    const content = text(body.content, { max: 1000, label: '反馈内容' });
    if (content.length < 5) throw bad('请至少写 5 个字，方便我们理解问题');
    const source = body.source === 'yourpuppy' ? 'yourpuppy' : 'official';
    const appVersion = typeof body.appVersion === 'string' ? body.appVersion.trim().slice(0, 40) : '';
    const packageName = typeof body.packageName === 'string' ? body.packageName.trim().slice(0, 80) : '';
    const id = newId('fb_');
    db.prepare(
      `INSERT INTO feedbacks (id, user_id, username, nickname, role, content, status, source, app_version, package_name, created_at, handled_at)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, '')`,
    ).run(id, user.id, user.username, user.nickname, user.role, content, source, appVersion, packageName, nowIso());
    return {
      status: 201,
      body: { feedback: feedbackJson(db.prepare('SELECT * FROM feedbacks WHERE id = ?').get(id)) },
    };
  }, { auth: true });

  /* ---- 举报与拉黑 ---- */
  route('POST', /^\/api\/reports$/, ({ body, user }) => {
    const targetType = String(body.targetType ?? '');
    const targetId = text(body.targetId, { max: 80, label: '举报对象' });
    const reason = String(body.reason ?? '');
    if (!REPORT_REASONS.has(reason)) throw bad('请选择举报原因');
    const detail = typeof body.detail === 'string' ? body.detail.trim().slice(0, 200) : '';
    if (reason === 'other' && !detail) throw bad('选择“其他”时请简单说明原因');
    const { target, snapshot } = resolveReportTarget(user, targetType, targetId);
    const duplicate = db
      .prepare("SELECT id FROM reports WHERE reporter_id = ? AND target_type = ? AND target_id = ? AND status = 'open'")
      .get(user.id, targetType, targetId);
    if (duplicate) throw bad('你已经举报过这条内容，管理员会尽快处理');
    const id = newId('rep_');
    db.prepare(
      `INSERT INTO reports (
        id, reporter_id, reporter_username, reporter_nickname, target_type, target_id,
        target_user_id, target_username, target_nickname, reason, detail, snapshot, status, created_at, handled_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, '')`,
    ).run(
      id,
      user.id,
      user.username,
      user.nickname,
      targetType,
      targetId,
      target.id,
      target.username,
      target.nickname,
      reason,
      detail,
      snapshot,
      nowIso(),
    );
    return {
      status: 201,
      body: { report: reportJson(db.prepare('SELECT * FROM reports WHERE id = ?').get(id)) },
    };
  }, { auth: true });

  route('GET', /^\/api\/blocks$/, ({ user }) => {
    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.nickname, u.avatar, u.role, b.created_at
         FROM blocks b JOIN users u ON u.id = b.blocked_id
         WHERE b.blocker_id = ? ORDER BY b.created_at DESC`,
      )
      .all(user.id);
    return { body: { blocks: rows.map(blockJson) } };
  }, { auth: true });

  route('POST', /^\/api\/blocks$/, ({ body, user }) => {
    const targetId = text(body.userId, { max: 80, label: '用户' });
    if (targetId === user.id) throw bad('不能拉黑自己');
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
    if (!target || target.deletion_requested_at) throw new ApiError(404, '用户不存在');
    const myGroup = groupIdOf(db, user);
    if (!myGroup || groupIdOf(db, target) !== myGroup) throw denied('只能拉黑自己团体里的成员');
    tx(db, () => {
      db.prepare('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)').run(
        user.id,
        target.id,
        nowIso(),
      );
      db.prepare(
        `DELETE FROM requests WHERE status = 'pending'
         AND ((from_user_id = ? AND to_user_id = ?) OR (from_user_id = ? AND to_user_id = ?))`,
      ).run(user.id, target.id, target.id, user.id);
    });
    const row = db
      .prepare(
        `SELECT u.id, u.username, u.nickname, u.avatar, u.role, b.created_at
         FROM blocks b JOIN users u ON u.id = b.blocked_id
         WHERE b.blocker_id = ? AND b.blocked_id = ?`,
      )
      .get(user.id, target.id);
    return { status: 201, body: { block: blockJson(row) } };
  }, { auth: true });

  route('DELETE', /^\/api\/blocks\/([^/]+)$/, ({ params, user }) => {
    db.prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?').run(user.id, params[0]);
    return { body: { ok: true } };
  }, { auth: true });

  route('GET', /^\/api\/users\/([^/]+)$/, ({ params, user }) => {
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(params[0]);
    if (!row) throw new ApiError(404, '用户不存在');
    const isSelf = row.id === user.id;
    if (!isSelf && row.deletion_requested_at) throw new ApiError(404, '用户不存在');
    if (!isSelf) {
      const myOwner = ownerIdOf(db, user);
      if (myOwner !== row.id && row.id !== user.id) {
        const targetOwner = ownerIdOf(db, row);
        if (targetOwner !== myOwner) throw denied();
      }
    }
    const blockedByMe = !isSelf && isBlocked(db, user.id, row.id);
    const latestStatus = row.role === 'puppy' && !blockedByMe
      ? db.prepare('SELECT * FROM statuses WHERE puppy_id = ? ORDER BY created_at DESC LIMIT 1').get(row.id)
      : null;
    return {
      body: {
        user: {
          ...userJson(row),
          latestStatus: latestStatus ? statusJson(latestStatus) : null,
          blockedByMe,
          blockedMe: !isSelf && isBlocked(db, row.id, user.id),
        },
      },
    };
  }, { auth: true });

  route('PATCH', /^\/api\/users\/([^/]+)$/, ({ params, body, user }) => {
    if (params[0] !== user.id) throw denied('只能改自己的资料');
    const current = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    const nickname = body.nickname === undefined
      ? current.nickname
      : text(body.nickname, { max: 12, label: '昵称' });
    const avatar = body.avatar === undefined ? current.avatar : avatarString(body.avatar);
    db.prepare('UPDATE users SET nickname = ?, avatar = ? WHERE id = ?').run(nickname, avatar, user.id);
    return { body: { user: userJson(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)) } };
  }, { auth: true });

  /* ---- 绑定 ---- */
  route('POST', /^\/api\/pair-requests$/, ({ body, user }) => {
    const username = text(body.username, { min: 3, max: 20, label: '账户名' });
    const target = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!target) throw bad('没有找到这个账户');
    if (target.id === user.id) throw bad('不能绑定自己');
    if (target.role === user.role) throw bad('主人只能绑定小狗，小狗只能绑定主人');
    if (blockedEither(db, user.id, target.id)) throw bad('你们之间已拉黑，无法发送绑定申请');
    if (user.role === 'puppy' && pairOfPuppy(db, user.id)) throw bad('你已经有主人了');
    if (target.role === 'puppy' && pairOfPuppy(db, target.id)) throw bad('这只小狗已经有主人了');

    const reverse = db
      .prepare("SELECT * FROM requests WHERE from_user_id = ? AND to_user_id = ? AND status = 'pending'")
      .get(target.id, user.id);
    if (reverse) {
      acceptPairRequest(db, reverse);
      return { body: { request: requestJson({ ...reverse, status: 'accepted' }), autoAccepted: true } };
    }
    const existing = db
      .prepare("SELECT * FROM requests WHERE from_user_id = ? AND to_user_id = ? AND status = 'pending'")
      .get(user.id, target.id);
    if (existing) throw bad('申请已经发出，等对方确认');

    const id = newId('req_');
    db.prepare(
      'INSERT INTO requests (id, from_user_id, to_user_id, status, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(id, user.id, target.id, 'pending', nowIso());
    const row = db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
    return { status: 201, body: { request: requestJson(row) } };
  }, { auth: true });

  route('GET', /^\/api\/pair-requests\/incoming$/, ({ user }) => {
    const blocked = blockedIds(db, user.id);
    const rows = db
      .prepare("SELECT r.*, u.id AS other_id FROM requests r JOIN users u ON u.id = r.from_user_id WHERE r.to_user_id = ? AND r.status = 'pending' ORDER BY r.created_at DESC")
      .all(user.id)
      .filter((row) => !blocked.has(row.from_user_id) && !isDeletingAccount(db, row.from_user_id));
    return { body: { requests: rows.map((r) => ({ ...requestJson(r), otherUser: userJson(db.prepare('SELECT * FROM users WHERE id = ?').get(r.from_user_id)) })) } };
  }, { auth: true });

  route('GET', /^\/api\/pair-requests\/outgoing$/, ({ user }) => {
    const blocked = blockedIds(db, user.id);
    const rows = db
      .prepare("SELECT * FROM requests WHERE from_user_id = ? AND status = 'pending' ORDER BY created_at DESC")
      .all(user.id)
      .filter((row) => !blocked.has(row.to_user_id) && !isDeletingAccount(db, row.to_user_id));
    return { body: { requests: rows.map((r) => ({ ...requestJson(r), otherUser: userJson(db.prepare('SELECT * FROM users WHERE id = ?').get(r.to_user_id)) })) } };
  }, { auth: true });

  route('POST', /^\/api\/pair-requests\/([^/]+)\/respond$/, ({ params, body, user }) => {
    const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(params[0]);
    if (!request) throw new ApiError(404, '申请不存在');
    if (request.to_user_id !== user.id) throw denied('只有被邀请的一方可以处理');
    if (request.status !== 'pending') throw bad('这条申请已经处理过了');
    const accept = Boolean(body.accept);
    if (accept && blockedEither(db, request.from_user_id, request.to_user_id)) {
      throw bad('你们之间已拉黑，无法完成绑定');
    }

    if (!accept) {
      db.prepare("UPDATE requests SET status = 'rejected', responded_at = ? WHERE id = ?").run(nowIso(), request.id);
      return { body: { ok: true, accepted: false } };
    }

    acceptPairRequest(db, request);
    return { body: { ok: true, accepted: true } };  }, { auth: true });

  route('DELETE', /^\/api\/pair-requests\/([^/]+)$/, ({ params, user }) => {
    const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(params[0]);
    if (!request) throw new ApiError(404, '申请不存在');
    if (request.from_user_id !== user.id) throw denied();
    if (request.status !== 'pending') throw bad('这条申请已经处理过了');
    db.prepare('DELETE FROM requests WHERE id = ?').run(request.id);
    return { body: { ok: true } };
  }, { auth: true });

  route('GET', /^\/api\/pair$/, ({ user }) => {
    const pair = pairOfPuppy(db, user.id);
    if (!pair) return { body: { pair: null, owner: null } };
    return { body: { pair: pairJson(pair), owner: userJson(db.prepare('SELECT * FROM users WHERE id = ?').get(pair.owner_id)) } };
  }, { auth: true });

  route('GET', /^\/api\/pairs$/, ({ user }) => {
    if (user.role !== 'owner') throw denied();
    const rows = db.prepare('SELECT * FROM pairs WHERE owner_id = ? ORDER BY created_at').all(user.id);
    return { body: { pairs: rows.map(pairJson) } };
  }, { auth: true });

  route('GET', /^\/api\/puppies$/, ({ user }) => {
    if (user.role !== 'owner') throw denied();
    const rows = db
      .prepare("SELECT u.* FROM pairs p JOIN users u ON u.id = p.puppy_id WHERE p.owner_id = ? AND u.deletion_requested_at = '' ORDER BY p.created_at")
      .all(user.id);
    return {
      body: {
        puppies: rows.map((row) => {
          const account = coinAccount(db, row.id);
          const status = db.prepare('SELECT * FROM statuses WHERE puppy_id = ? ORDER BY created_at DESC LIMIT 1').get(row.id);
          return { user: userJson(row), balance: account.balance, status: status ? statusJson(status) : null };
        }),
      },
    };
  }, { auth: true });

  route('GET', /^\/api\/puppies\/([^/]+)\/coins$/, ({ params, user }) => {
    assertPuppyAccess(db, user, params[0]);
    return { body: { account: coinJson(coinAccount(db, params[0])) } };
  }, { auth: true });

  route('GET', /^\/api\/puppies\/([^/]+)\/coin-tx$/, ({ params, user }) => {
    assertPuppyAccess(db, user, params[0]);
    const rows = db.prepare('SELECT * FROM coin_tx WHERE puppy_id = ? ORDER BY created_at DESC, id DESC').all(params[0]);
    return { body: { transactions: rows.map(txJson) } };
  }, { auth: true });

  /** 小狗首页用：最新一条币变动，以及还没播放过动画的那一条 */
  route('GET', /^\/api\/coins\/events$/, ({ user }) => {
    if (user.role !== 'puppy') throw denied('只有小狗可以查看币动画');
    const latest = db
      .prepare('SELECT * FROM coin_events WHERE puppy_id = ? ORDER BY created_at DESC, id DESC LIMIT 1')
      .get(user.id);
    const pending = db
      .prepare('SELECT * FROM coin_events WHERE puppy_id = ? AND seen_at IS NULL ORDER BY created_at ASC, id ASC LIMIT 1')
      .get(user.id);
    return {
      body: {
        latest: latest ? coinEventJson(latest) : null,
        pending: pending ? coinEventJson(pending) : null,
      },
    };
  }, { auth: true });

  route('POST', /^\/api\/coins\/events\/([^/]+)\/seen$/, ({ params, user }) => {
    if (user.role !== 'puppy') throw denied('只有小狗可以确认币动画');
    const row = db.prepare('SELECT * FROM coin_events WHERE id = ?').get(params[0]);
    if (!row || row.puppy_id !== user.id) throw new ApiError(404, '记录不存在');
    if (!row.seen_at) {
      db.prepare('UPDATE coin_events SET seen_at = ? WHERE id = ?').run(nowIso(), row.id);
    }
    return { body: { ok: true } };
  }, { auth: true });

  route('POST', /^\/api\/coins\/adjust$/, ({ body, user }) => {
    if (user.role !== 'owner') throw denied('只有主人可以调整 puppy 币');
    const puppyId = text(body.puppyId, { max: 60, label: '小狗' });
    const amount = positiveInt(body.amount, '数量');
    const type = body.type;
    if (!['add', 'deduct'].includes(type)) throw bad('操作类型不正确');
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 30) : '';
    const pair = pairOfPuppy(db, puppyId);
    if (!pair || pair.owner_id !== user.id) throw denied('这只小狗不在你的团体里');

    const result = tx(db, () => {
      const account = coinAccount(db, puppyId);
      const next = type === 'add' ? account.balance + amount : account.balance - amount;
      if (next < 0) throw bad(`余额不足，当前 ${account.balance} 币`);
      db.prepare('UPDATE coin_accounts SET balance = ? WHERE puppy_id = ?').run(next, puppyId);
      const id = newId('tx_');
      const createdAt = nowIso();
      db.prepare(
        `INSERT INTO coin_tx (id, puppy_id, amount, type, operator_id, operator_nickname, note, balance_after, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, puppyId, amount, type, user.id, user.nickname, note, next, createdAt);
      const eventId = newId('cev_');
      db.prepare(
        `INSERT INTO coin_events (id, tx_id, puppy_id, amount, type, note, operator_id, operator_nickname, balance_after, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(eventId, id, puppyId, amount, type, note, user.id, user.nickname, next, createdAt);
      return {
        transaction: db.prepare('SELECT * FROM coin_tx WHERE id = ?').get(id),
        event: db.prepare('SELECT * FROM coin_events WHERE id = ?').get(eventId),
      };
    });
    broadcast([puppyId], {
      type: 'coin',
      title: result.event.type === 'add' ? 'Good Boy!' : 'Bad Boy',
      body: `${result.event.type === 'add' ? '+' : '-'}${result.event.amount} 币${result.event.note ? ` · ${result.event.note}` : ''}`,
      event: coinEventJson(result.event),
      at: result.event.created_at,
    });
    return { body: { transaction: txJson(result.transaction), balance: result.transaction.balance_after } };
  }, { auth: true });

  function assertPuppyAccess(db, user, puppyId) {
    if (user.role === 'owner') {
      const pair = pairOfPuppy(db, puppyId);
      if (!pair || pair.owner_id !== user.id) throw denied('这只小狗不在你的团体里');
    } else if (user.id !== puppyId) {
      throw denied();
    }
  }

  /* ---- 商店 ---- */
  route('GET', /^\/api\/items$/, ({ user }) => {
    if (user.role !== 'owner') throw denied();
    const rows = db.prepare('SELECT * FROM items WHERE owner_id = ? ORDER BY created_at DESC').all(user.id);
    return { body: { items: rows.map(itemJson) } };
  }, { auth: true });

  route('POST', /^\/api\/items$/, ({ body, user }) => {
    if (user.role !== 'owner') throw denied('只有主人可以上架物品');
    const name = text(body.name, { max: 20, label: '物品名称' });
    const price = positiveInt(body.price, '价格');
    const expiresAt = dayString(body.expiresAt, '有效期');
    if (expiresAt < todayString()) throw bad('有效期不能早于今天');
    const stock = optionalLimit(body.stock, '库存');
    const perPuppyLimit = optionalLimit(body.perPuppyLimit, '每人限兑');
    const id = newId('item_');
    db.prepare(
      'INSERT INTO items (id, owner_id, name, expires_at, price, status, stock, per_puppy_limit, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(
      id, user.id, name, expiresAt, price, 'active', stock, perPuppyLimit, nowIso(),
    );
    return { status: 201, body: { item: itemJson(db.prepare('SELECT * FROM items WHERE id = ?').get(id)) } };
  }, { auth: true });

  route('GET', /^\/api\/items\/([^/]+)$/, ({ params, user }) => {
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(params[0]);
    if (!item) throw new ApiError(404, '物品不存在');
    const ownerId = ownerIdOf(db, user);
    if (ownerId !== item.owner_id) throw denied();
    return { body: { item: itemJson(item) } };
  }, { auth: true });

  route('PATCH', /^\/api\/items\/([^/]+)$/, ({ params, body, user }) => {
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(params[0]);
    if (!item) throw new ApiError(404, '物品不存在');
    if (item.owner_id !== user.id) throw denied();

    const next = {
      name: item.name,
      price: item.price,
      expiresAt: item.expires_at,
      status: item.status,
      stock: item.stock ?? null,
      perPuppyLimit: item.per_puppy_limit ?? null,
    };
    let changed = false;

    if (body.status !== undefined) {
      if (!['active', 'removed'].includes(body.status)) throw bad('状态不正确');
      next.status = body.status;
      changed = true;
    }
    if (body.name !== undefined) {
      next.name = text(body.name, { max: 20, label: '物品名称' });
      changed = true;
    }
    if (body.price !== undefined) {
      next.price = positiveInt(body.price, '价格');
      changed = true;
    }
    if (body.expiresAt !== undefined) {
      next.expiresAt = dayString(body.expiresAt, '有效期');
      if (next.expiresAt < todayString()) throw bad('有效期不能早于今天');
      changed = true;
    }
    if (body.stock !== undefined) {
      next.stock = optionalLimit(body.stock, '库存');
      changed = true;
    }
    if (body.perPuppyLimit !== undefined) {
      next.perPuppyLimit = optionalLimit(body.perPuppyLimit, '每人限兑');
      changed = true;
    }
    if (!changed) throw bad('没有需要修改的内容');

    db.prepare(
      'UPDATE items SET name = ?, expires_at = ?, price = ?, status = ?, stock = ?, per_puppy_limit = ? WHERE id = ?',
    ).run(
      next.name, next.expiresAt, next.price, next.status, next.stock, next.perPuppyLimit, item.id,
    );
    return { body: { item: itemJson(db.prepare('SELECT * FROM items WHERE id = ?').get(item.id)) } };
  }, { auth: true });

  route('DELETE', /^\/api\/items\/([^/]+)$/, ({ params, user }) => {
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(params[0]);
    if (!item) throw new ApiError(404, '物品不存在');
    if (item.owner_id !== user.id) throw denied();
    db.prepare('DELETE FROM items WHERE id = ?').run(item.id);
    return { body: { ok: true } };
  }, { auth: true });

  route('GET', /^\/api\/store$/, ({ user }) => {
    const pair = requireBoundPuppy(db, user);
    const items = db.prepare("SELECT * FROM items WHERE owner_id = ? AND status = 'active' ORDER BY created_at DESC").all(pair.owner_id);
    const account = coinAccount(db, user.id);
    return { body: { items: items.map(itemJson), balance: account.balance } };
  }, { auth: true });

  route('POST', /^\/api\/items\/([^/]+)\/purchase$/, ({ params, user }) => {
    const pair = requireBoundPuppy(db, user);
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(params[0]);
    if (!item) throw new ApiError(404, '物品不存在');
    if (item.owner_id !== pair.owner_id) throw denied('这件物品不在你的团体里');
    if (item.status !== 'active') throw bad('这件物品已经下架了');
    if (item.expires_at < todayString()) throw bad('这件物品已经过期了');

    const puppy = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(item.owner_id);
    const result = tx(db, () => {
      const account = coinAccount(db, user.id);
      if (account.balance < item.price) throw bad(`puppy 币不够，还差 ${item.price - account.balance} 币`);

      if (item.stock !== null && item.stock !== undefined) {
        const sold = db
          .prepare('UPDATE items SET stock = stock - 1 WHERE id = ? AND stock IS NOT NULL AND stock > 0')
          .run(item.id);
        if (sold.changes === 0) throw bad('这件物品已经售罄了');
      }

      if (item.per_puppy_limit !== null && item.per_puppy_limit !== undefined) {
        const owned = db
          .prepare(
            "SELECT COUNT(*) AS n FROM redemptions WHERE item_id = ? AND puppy_id = ? AND status IN ('pending', 'used')",
          )
          .get(item.id, user.id).n;
        if (owned >= item.per_puppy_limit) {
          throw bad(`每人最多兑换 ${item.per_puppy_limit} 次，你已经有 ${owned} 张了`);
        }
      }

      const next = account.balance - item.price;
      db.prepare('UPDATE coin_accounts SET balance = ? WHERE puppy_id = ?').run(next, user.id);
      const txId = newId('tx_');
      db.prepare(
        `INSERT INTO coin_tx (id, puppy_id, amount, type, operator_id, operator_nickname, note, balance_after, created_at)
         VALUES (?, ?, ?, 'deduct', ?, ?, ?, ?, ?)`,
      ).run(txId, user.id, item.price, user.id, user.nickname, `兑换「${item.name}」`, next, nowIso());
      const redemptionId = newId('rd_');
      db.prepare(
        `INSERT INTO redemptions (
           id, item_id, item_name, price, puppy_id, puppy_nickname, owner_id, owner_nickname,
           status, used_at, used_by, cancelled_at, cancelled_by, redeemed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', '', '', '', ?)`,
      ).run(
        redemptionId, item.id, item.name, item.price, user.id, puppy.nickname,
        item.owner_id, owner?.nickname ?? '', nowIso(),
      );
      return db.prepare('SELECT * FROM redemptions WHERE id = ?').get(redemptionId);
    });
    return { body: { redemption: redemptionJson(result), balance: coinAccount(db, user.id).balance } };
  }, { auth: true });

  function ownerRedemption(id, user) {
    if (user.role !== 'owner') throw denied('只有主人可以操作这张票');
    const row = db.prepare('SELECT * FROM redemptions WHERE id = ?').get(id);
    if (!row) throw new ApiError(404, '这张票不存在');
    if (row.owner_id !== user.id) throw denied('这张票不属于你的商店');
    return row;
  }

  route('POST', /^\/api\/redemptions\/([^/]+)\/use$/, ({ params, user }) => {
    const row = ownerRedemption(params[0], user);
    if (row.status !== 'pending') {
      throw bad(row.status === 'used' ? '这张票已经用过了' : '这张票已经取消了');
    }
    const at = nowIso();
    const changed = db
      .prepare("UPDATE redemptions SET status = 'used', used_at = ?, used_by = ? WHERE id = ? AND status = 'pending'")
      .run(at, user.id, row.id);
    if (changed.changes === 0) throw bad('这张票的状态刚刚变了，请刷新后再试');
    broadcast([row.puppy_id, row.owner_id], {
      type: 'redemption',
      title: `「${row.item_name}」已使用`,
      body: `${row.puppy_nickname} 的票已经核销`,
      at,
    });
    return { body: { redemption: redemptionJson(db.prepare('SELECT * FROM redemptions WHERE id = ?').get(row.id)) } };
  }, { auth: true });

  route('POST', /^\/api\/redemptions\/([^/]+)\/cancel$/, ({ params, user }) => {
    const row = ownerRedemption(params[0], user);
    if (row.status !== 'pending') {
      throw bad(row.status === 'used' ? '这张票已经用过了，不能取消' : '这张票已经取消了');
    }
    const at = nowIso();
    const result = tx(db, () => {
      const changed = db
        .prepare(
          "UPDATE redemptions SET status = 'cancelled', cancelled_at = ?, cancelled_by = ? WHERE id = ? AND status = 'pending'",
        )
        .run(at, user.id, row.id);
      if (changed.changes === 0) throw bad('这张票的状态刚刚变了，请刷新后再试');

      // 取消退回 1 份库存；物品已删除或本来就不限库存时跳过。
      db.prepare('UPDATE items SET stock = stock + 1 WHERE id = ? AND stock IS NOT NULL').run(row.item_id);

      const account = coinAccount(db, row.puppy_id);
      const next = account.balance + row.price;
      db.prepare('UPDATE coin_accounts SET balance = ? WHERE puppy_id = ?').run(next, row.puppy_id);
      const txId = newId('tx_');
      db.prepare(
        `INSERT INTO coin_tx (id, puppy_id, amount, type, operator_id, operator_nickname, note, balance_after, created_at)
         VALUES (?, ?, ?, 'add', ?, ?, ?, ?, ?)`,
      ).run(txId, row.puppy_id, row.price, user.id, user.nickname, `取消兑换「${row.item_name}」退款`, next, at);
      db.prepare(
        'INSERT INTO coin_events (id, tx_id, puppy_id, amount, type, note, operator_id, operator_nickname, balance_after, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(newId('ce_'), txId, row.puppy_id, row.price, 'add', `取消兑换「${row.item_name}」退款`, user.id, user.nickname, next, at);

      return {
        redemption: db.prepare('SELECT * FROM redemptions WHERE id = ?').get(row.id),
        balance: next,
      };
    });
    broadcast([row.puppy_id, row.owner_id], {
      type: 'redemption',
      title: `「${row.item_name}」已取消`,
      body: `已退回 ${row.price} puppy 币`,
      at,
    });
    return {
      body: {
        redemption: redemptionJson(result.redemption),
        balance: result.balance,
      },
    };
  }, { auth: true });

  route('GET', /^\/api\/redemptions$/, ({ user }) => {
    const rows = user.role === 'owner'
      ? db.prepare("SELECT * FROM redemptions WHERE owner_id = ? ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, redeemed_at DESC").all(user.id)
      : db.prepare("SELECT * FROM redemptions WHERE puppy_id = ? ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, redeemed_at DESC").all(user.id);
    return { body: { redemptions: rows.map(redemptionJson) } };
  }, { auth: true });

  /* ---- 状态 ---- */
  route('PUT', /^\/api\/status$/, ({ body, user }) => {
    requireBoundPuppy(db, user);
    const content = text(body.text, { max: 100, label: '状态' });
    const id = newId('st_');
    db.prepare('INSERT INTO statuses (id, puppy_id, text, created_at) VALUES (?, ?, ?, ?)').run(id, user.id, content, nowIso());
    const pair = pairOfPuppy(db, user.id);
    broadcast([pair.owner_id], {
      type: 'status',
      title: `${user.nickname} 更新了状态`,
      body: content.slice(0, 60),
      at: nowIso(),
    });
    return { body: { status: statusJson(db.prepare('SELECT * FROM statuses WHERE id = ?').get(id)) } };
  }, { auth: true });

  route('GET', /^\/api\/status$/, ({ user }) => {
    const row = db.prepare('SELECT * FROM statuses WHERE puppy_id = ? ORDER BY created_at DESC LIMIT 1').get(user.id);
    return { body: { status: row ? statusJson(row) : null } };
  }, { auth: true });

  route('GET', /^\/api\/statuses$/, ({ user }) => {
    if (user.role !== 'owner') throw denied();
    const blocked = blockedIds(db, user.id);
    const deleting = new Set(
      db.prepare("SELECT id FROM users WHERE deletion_requested_at <> ''").all().map((row) => row.id),
    );
    const rows = db.prepare('SELECT * FROM pairs WHERE owner_id = ?').all(user.id).map((pair) =>
      blocked.has(pair.puppy_id) || deleting.has(pair.puppy_id)
        ? null
        : db.prepare('SELECT * FROM statuses WHERE puppy_id = ? ORDER BY created_at DESC LIMIT 1').get(pair.puppy_id),
    ).filter(Boolean);
    return { body: { statuses: rows.map(statusJson) } };
  }, { auth: true });

  /* ---- 聊天 ---- */
  route('GET', /^\/api\/conversations$/, ({ user }) => ({ body: { views: conversationViews(db, user) } }), { auth: true });

  route('GET', /^\/api\/notifications\/summary$/, ({ user }) => ({
    body: unreadSummary(db, user),
  }), { auth: true });

  route('POST', /^\/api\/conversations\/([^/]+)\/read$/, ({ params, user }) => {
    const conversation = db.prepare('SELECT * FROM conversations WHERE id = ?').get(params[0]);
    if (!conversation) throw new ApiError(404, '会话不存在');
    assertConversationAccess(db, user, conversation);
    db.prepare(
      `INSERT INTO conversation_reads (conversation_id, user_id, last_read_at) VALUES (?, ?, ?)
       ON CONFLICT(conversation_id, user_id) DO UPDATE SET last_read_at = excluded.last_read_at`,
    ).run(conversation.id, user.id, nowIso());
    return { body: { ok: true } };
  }, { auth: true });

  route('GET', /^\/api\/conversations\/([^/]+)\/messages$/, ({ params, user, query }) => {
    const conversation = db.prepare('SELECT * FROM conversations WHERE id = ?').get(params[0]);
    if (!conversation) throw new ApiError(404, '会话不存在');
    assertConversationAccess(db, user, conversation);
    const blocked = blockedIds(db, user.id);
    const deleting = new Set(
      db.prepare("SELECT id FROM users WHERE deletion_requested_at <> ''").all().map((row) => row.id),
    );
    const hidden = [...new Set([...blocked, ...deleting])];
    const hiddenSql = hidden.length ? ` AND sender_id NOT IN (${hidden.map(() => '?').join(',')})` : '';
    const before = String(query?.get('before') ?? '').trim();
    const after = String(query?.get('after') ?? '').trim();
    if (before && after) throw bad('before 和 after 不能同时使用');
    const rawLimit = String(query?.get('limit') ?? '').trim();
    let limit = 0;
    if (rawLimit) {
      const parsed = Number(rawLimit);
      if (!Number.isInteger(parsed) || parsed < 1) throw bad('limit 必须是正整数');
      limit = Math.min(parsed, 100);
    }

    let rows = [];
    let hasMore = false;
    if (!limit) {
      // 旧版客户端不带 limit，继续返回全部，避免已安装版本看不到历史。
      rows = db
        .prepare(`SELECT * FROM messages WHERE conversation_id = ?${hiddenSql} ORDER BY created_at, id`)
        .all(conversation.id, ...hidden);
    } else if (before || after) {
      const cursorId = before || after;
      const cursor = db
        .prepare('SELECT created_at, id FROM messages WHERE id = ? AND conversation_id = ?')
        .get(cursorId, conversation.id);
      if (!cursor) throw bad('分页游标不存在');
      if (before) {
        rows = db
          .prepare(
            `SELECT * FROM messages
             WHERE conversation_id = ?${hiddenSql}
               AND (created_at < ? OR (created_at = ? AND id < ?))
             ORDER BY created_at DESC, id DESC LIMIT ?`,
          )
          .all(conversation.id, ...hidden, cursor.created_at, cursor.created_at, cursor.id, limit + 1);
        hasMore = rows.length > limit;
        if (hasMore) rows.pop();
        rows.reverse();
      } else {
        rows = db
          .prepare(
            `SELECT * FROM messages
             WHERE conversation_id = ?${hiddenSql}
               AND (created_at > ? OR (created_at = ? AND id > ?))
             ORDER BY created_at ASC, id ASC LIMIT ?`,
          )
          .all(conversation.id, ...hidden, cursor.created_at, cursor.created_at, cursor.id, limit + 1);
        hasMore = rows.length > limit;
        if (hasMore) rows.pop();
      }
    } else {
      rows = db
        .prepare(
          `SELECT * FROM messages WHERE conversation_id = ?${hiddenSql}
           ORDER BY created_at DESC, id DESC LIMIT ?`,
        )
        .all(conversation.id, ...hidden, limit + 1);
      hasMore = rows.length > limit;
      if (hasMore) rows.pop();
      rows.reverse();
    }

    const avatarOf = db.prepare('SELECT avatar FROM users WHERE id = ?');
    const avatars = new Map();
    const replyOf = db.prepare('SELECT deleted FROM messages WHERE id = ?');
    return {
      body: {
        messages: rows.map((row) => {
          if (!avatars.has(row.sender_id)) {
            avatars.set(row.sender_id, avatarOf.get(row.sender_id)?.avatar ?? '');
          }
          const message = messageJson(row, media);
          if (message.replyTo) {
            const original = replyOf.get(message.replyTo.id);
            message.replyTo.deleted = original ? Boolean(original.deleted) : true;
          }
          return { ...message, senderAvatar: avatars.get(row.sender_id) };
        }),
        hasMore: Boolean(hasMore),
        nextBefore: rows[0]?.id ?? '',
        nextAfter: rows[rows.length - 1]?.id ?? '',
      },
    };
  }, { auth: true });

  route('POST', /^\/api\/conversations\/([^/]+)\/messages$/, async ({ params, body, user }) => {
    const conversation = db.prepare('SELECT * FROM conversations WHERE id = ?').get(params[0]);
    if (!conversation) throw new ApiError(404, '会话不存在');
    assertConversationAccess(db, user, conversation);
    const clientId = typeof body.clientId === 'string' ? body.clientId.trim() : '';
    if (clientId.length > 120) throw bad('消息标识太长');
    if (clientId) {
      const existing = db
        .prepare('SELECT * FROM messages WHERE conversation_id = ? AND sender_id = ? AND client_id = ?')
        .get(conversation.id, user.id, clientId);
      if (existing) {
        return { body: { message: messageJson(existing, media) } };
      }
    }
    if (conversation.type === 'dm') {
      const peerId = user.role === 'owner' ? conversation.puppy_id : conversation.owner_id;
      if (isBlocked(db, user.id, peerId)) throw bad('你已拉黑对方，解除拉黑后才能发消息');
      if (isBlocked(db, peerId, user.id)) throw bad('对方已把你拉黑，暂时不能发消息');
    }
    const content = typeof body.text === 'string' ? body.text.trim() : '';
    if (content.length > 2000) throw bad('消息最多 2000 个字');
    const pics = images(body.images);
    const videoRefs = videos(body.videos);
    const videoIds = videoRefs.map((url) => url.match(VIDEO_URL_RE)[1]);
    if (!content && pics.length === 0 && videoRefs.length === 0) throw bad('说点什么再发送吧');
    for (const videoId of videoIds) {
      const draft = media.record(videoId);
      if (!draft || draft.owner_type !== 'video_draft' || draft.owner_id !== user.id) {
        throw bad('视频已失效，请重新上传');
      }
    }

    const replyToId = typeof body.replyToId === 'string' ? body.replyToId.trim() : '';
    let quoted = null;
    if (replyToId) {
      quoted = db
        .prepare('SELECT * FROM messages WHERE id = ? AND conversation_id = ?')
        .get(replyToId, conversation.id);
      if (!quoted) throw bad('引用的消息不存在');
      if (quoted.deleted) throw bad('原消息已删除，不能引用');
      if (blockedIds(db, user.id).has(quoted.sender_id)) throw bad('不能引用已拉黑用户的消息');
    }

    const id = newId('msg_');
    const stored = await media.saveMany({ ownerType: 'message', ownerId: id, dataUrls: pics });
    const storedImages = pics.map((item, index) => stored[index]?.url ?? item);
    const storedThumbs = pics.map((item, index) => stored[index]?.thumbUrl ?? '');
    const storedVideos = videoIds.map((videoId) => media.urlFor(videoId, 'original'));
    const quotedImages = quoted ? parseJsonArray(quoted.images) : [];
    const quotedThumbs = quoted ? parseJsonArray(quoted.image_thumbs) : [];
    const quotedVideos = quoted ? parseJsonArray(quoted.videos) : [];
    const createdAt = nowIso();
    try {
      tx(db, () => {
        db.prepare(
          `INSERT INTO messages (
             id, conversation_id, sender_id, sender_nickname, text, images, image_thumbs, videos,
             reply_to_id, reply_to_sender, reply_to_text, reply_to_image, reply_to_video, reply_to_thumb,
             client_id, created_at, deleted
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        ).run(
          id,
          conversation.id,
          user.id,
          user.nickname,
          content,
          JSON.stringify(storedImages),
          JSON.stringify(storedThumbs),
          JSON.stringify(storedVideos),
          quoted?.id ?? '',
          quoted?.sender_nickname ?? '',
          quoted?.text ?? '',
          quotedImages.length > 0 ? 1 : 0,
          quotedVideos.length > 0 ? 1 : 0,
          quotedThumbs[0] ?? quotedImages[0] ?? '',
          clientId,
          createdAt,
        );
        if (videoIds.length > 0) {
          const attached = media.attachVideoDrafts({ ids: videoIds, senderId: user.id, messageId: id });
          if (attached.some((ok) => !ok)) throw bad('视频已失效，请重新上传');
        }
      });
    } catch (error) {
      // 同一个 clientId 并发重试时，唯一索引会挡住第二次写入，返回第一次的结果。
      if (clientId) {
        const existing = db
          .prepare('SELECT * FROM messages WHERE conversation_id = ? AND sender_id = ? AND client_id = ?')
          .get(conversation.id, user.id, clientId);
        if (existing) return { body: { message: messageJson(existing, media) } };
      }
      throw error;
    }
    broadcast(eventRecipients(db, conversation).filter((id) => id !== user.id), {
      type: 'message',
      title: conversation.type === 'group' ? `${user.nickname} · 团体频道` : user.nickname,
      body: content ? content.slice(0, 80) : videoRefs.length > 0 ? '[视频]' : '[图片]',
      conversationId: conversation.id,
      at: createdAt,
    });
    return { status: 201, body: { message: messageJson(db.prepare('SELECT * FROM messages WHERE id = ?').get(id), media) } };
  }, { auth: true });

  route('DELETE', /^\/api\/messages\/([^/]+)$/, ({ params, user }) => {
    const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(params[0]);
    if (!message) throw new ApiError(404, '消息不存在');
    const conversation = db.prepare('SELECT * FROM conversations WHERE id = ?').get(message.conversation_id);
    const ownerId = assertConversationAccess(db, user, conversation);
    const mine = message.sender_id === user.id;
    const moderator = user.role === 'owner' && ownerId === user.id;
    if (!mine && !moderator) throw denied('只能删除自己发的消息');
    db.prepare('UPDATE messages SET deleted = 1 WHERE id = ?').run(message.id);
    return { body: { ok: true } };
  }, { auth: true });

  /* ---- 动态 ---- */
  route('GET', /^\/api\/posts$/, ({ user }) => {
    const ownerId = ownerIdOf(db, user);
    if (!ownerId) return { body: { posts: [] } };
    const blocked = blockedIds(db, user.id);
    const deleting = new Set(
      db.prepare("SELECT id FROM users WHERE deletion_requested_at <> ''").all().map((row) => row.id),
    );
    const rows = db
      .prepare('SELECT * FROM posts WHERE owner_id = ? ORDER BY created_at DESC')
      .all(ownerId)
      .filter((row) => !blocked.has(row.author_id) && !deleting.has(row.author_id));
    return { body: { posts: rows.map((row) => postJson(db, row, media)) } };
  }, { auth: true });

  route('POST', /^\/api\/posts$/, async ({ body, user }) => {
    const ownerId = ownerIdOf(db, user);
    if (!ownerId) throw bad('还没有绑定主人，暂时不能发动态');
    const content = typeof body.text === 'string' ? body.text.trim() : '';
    if (content.length > 500) throw bad('动态最多 500 个字');
    const pics = images(body.images);
    if (!content && pics.length === 0) throw bad('写点什么再发布吧');
    const id = newId('post_');
    const stored = await media.saveMany({ ownerType: 'post', ownerId: id, dataUrls: pics });
    const storedImages = pics.map((item, index) => stored[index]?.url ?? item);
    const storedThumbs = pics.map((item, index) => stored[index]?.thumbUrl ?? '');
    db.prepare(
      `INSERT INTO posts (id, owner_id, author_id, author_nickname, text, images, image_thumbs, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, ownerId, user.id, user.nickname, content, JSON.stringify(storedImages), JSON.stringify(storedThumbs), nowIso());
    const puppies = db.prepare('SELECT puppy_id FROM pairs WHERE owner_id = ?').all(ownerId).map((p) => p.puppy_id);
    broadcast([ownerId, ...puppies].filter((id) => id !== user.id), {
      type: 'post',
      title: `${user.nickname} 发了新动态`,
      body: content ? content.slice(0, 60) : '[图片]',
      postId: id,
      at: nowIso(),
    });
    return { status: 201, body: { post: postJson(db, db.prepare('SELECT * FROM posts WHERE id = ?').get(id), media) } };
  }, { auth: true });

  route('POST', /^\/api\/posts\/([^/]+)\/like$/, ({ params, user }) => {
    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(params[0]);
    if (!post) throw new ApiError(404, '动态不存在');
    const ownerId = ownerIdOf(db, user);
    if (ownerId !== post.owner_id) throw denied('只能给自己团体里的动态点赞');
    if (isBlocked(db, user.id, post.author_id)) throw denied('你已拉黑对方，无法互动');
    const liked = db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?').get(post.id, user.id);
    if (liked) db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(post.id, user.id);
    else db.prepare('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').run(post.id, user.id, nowIso());
    return { body: { post: postJson(db, db.prepare('SELECT * FROM posts WHERE id = ?').get(post.id), media) } };
  }, { auth: true });

  route('GET', /^\/api\/posts\/([^/]+)\/comments$/, ({ params, user }) => {
    const row = db.prepare('SELECT * FROM posts WHERE id = ?').get(params[0]);
    if (!row) throw new ApiError(404, '动态不存在');
    if (ownerIdOf(db, user) !== row.owner_id) throw denied();
    const blocked = blockedIds(db, user.id);
    const deleting = new Set(
      db.prepare("SELECT id FROM users WHERE deletion_requested_at <> ''").all().map((row) => row.id),
    );
    const rows = db
      .prepare('SELECT * FROM comments WHERE post_id = ? ORDER BY created_at, id')
      .all(row.id)
      .filter((comment) => !blocked.has(comment.author_id) && !deleting.has(comment.author_id));
    return { body: { comments: rows.map(commentJson) } };
  }, { auth: true });

  route('POST', /^\/api\/posts\/([^/]+)\/comments$/, ({ params, body, user }) => {
    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(params[0]);
    if (!post) throw new ApiError(404, '动态不存在');
    if (ownerIdOf(db, user) !== post.owner_id) throw denied();
    if (isBlocked(db, user.id, post.author_id)) throw denied('你已拉黑对方，无法互动');
    const content = text(body.text, { max: 200, label: '评论' });
    const id = newId('cm_');
    db.prepare(
      'INSERT INTO comments (id, post_id, author_id, author_nickname, text, created_at, deleted) VALUES (?, ?, ?, ?, ?, ?, 0)',
    ).run(id, post.id, user.id, user.nickname, content, nowIso());
    return { status: 201, body: { comment: commentJson(db.prepare('SELECT * FROM comments WHERE id = ?').get(id)) } };
  }, { auth: true });

  route('DELETE', /^\/api\/posts\/([^/]+)$/, ({ params, user }) => {
    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(params[0]);
    if (!post) throw new ApiError(404, '动态不存在');
    const mine = post.author_id === user.id;
    const moderator = user.role === 'owner' && post.owner_id === user.id;
    if (!mine && !moderator) throw denied('只能删除自己团体里自己的动态');
    tx(db, () => {
      db.prepare('DELETE FROM comments WHERE post_id = ?').run(post.id);
      db.prepare('DELETE FROM post_likes WHERE post_id = ?').run(post.id);
      db.prepare('DELETE FROM posts WHERE id = ?').run(post.id);
    });
    return { body: { ok: true } };
  }, { auth: true });

  route('DELETE', /^\/api\/comments\/([^/]+)$/, ({ params, user }) => {
    const comment = db.prepare('SELECT * FROM comments WHERE id = ?').get(params[0]);
    if (!comment) throw new ApiError(404, '评论不存在');
    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(comment.post_id);
    const mine = comment.author_id === user.id;
    const moderator = user.role === 'owner' && post && post.owner_id === user.id;
    if (!mine && !moderator) throw denied('只能删除自己的评论');
    db.prepare('UPDATE comments SET deleted = 1, text = ? WHERE id = ?').run('', comment.id);
    return { body: { ok: true } };
  }, { auth: true });

  /* ---- 媒体文件：必须由 App 带登录态拉取，不暴露公开 URL ---- */
  route('POST', /^\/api\/media\/videos$/, async ({ req, user }) => {
    const mime = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (!VIDEO_MIME_TYPES.has(mime)) throw bad('只支持 MP4 或 WebM 格式的视频');
    const declared = Number(req.headers['content-length'] ?? NaN);
    if (Number.isFinite(declared) && declared > MAX_VIDEO_BYTES) {
      throw new ApiError(413, `视频不能超过 ${MAX_VIDEO_LABEL}`);
    }
    const buffer = await readRawBody(req, MAX_VIDEO_BYTES, `视频不能超过 ${MAX_VIDEO_LABEL}`);
    if (buffer.length === 0) throw bad('视频文件是空的');
    if (!matchesVideoSignature(buffer, mime)) throw bad('视频文件格式不正确，请重新选择');
    const video = await media.saveVideoDraft({ ownerId: user.id, mime, buffer });
    return { status: 201, body: { video } };
  }, { auth: true, rawBody: true });

  route('GET', /^\/api\/media\/([^/]+)\/(original|thumb)$/, async ({ params, req, res }) => {
    const row = media.record(params[0]);
    if (!row) throw new ApiError(404, '媒体不存在');
    const adminToken = String(req.headers['x-admin-token'] ?? '');
    const adminOk = Boolean(adminToken && adminTokens.get(adminToken) && adminTokens.get(adminToken) > Date.now());
    if (!adminOk) {
      const token = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      const user = userByToken(db, token);
      if (!user) throw new ApiError(401, '登录已过期，请重新登录');
      if (row.owner_type === 'message' || row.owner_type === 'message_video') {
        const message = db.prepare('SELECT * FROM messages WHERE id = ?').get(row.owner_id);
        if (!message) throw new ApiError(404, '媒体不存在');
        const conversation = db.prepare('SELECT * FROM conversations WHERE id = ?').get(message.conversation_id);
        assertConversationAccess(db, user, conversation);
        if (isBlocked(db, user.id, message.sender_id)) throw denied();
      } else if (row.owner_type === 'video_draft') {
        if (row.owner_id !== user.id) throw denied();
      } else if (row.owner_type === 'post') {
        const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(row.owner_id);
        if (!post) throw new ApiError(404, '媒体不存在');
        if (ownerIdOf(db, user) !== post.owner_id) throw denied();
        if (isBlocked(db, user.id, post.author_id)) throw denied();
      } else {
        throw denied();
      }
    }
    const found = await media.read(row.id, params[1]);
    if (!found) throw new ApiError(404, '媒体文件不存在');
    res.writeHead(200, {
      'Content-Type': found.mime,
      'Content-Length': found.buffer.length,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(found.buffer);
    return { stream: true };
  });

  /* ---- 备份（仅管理后台） ---- */
  route('GET', /^\/api\/backup$/, async ({ req }) => {
    requireAdmin(req);
    const dump = (sql) => db.prepare(sql).all();
    return {
      body: {
        app: 'puppy-app',
        version: 2,
        exportedAt: nowIso(),
        data: {
          users: dump('SELECT * FROM users').map(userJson),
          requests: dump('SELECT * FROM requests').map(requestJson),
          pairs: dump('SELECT * FROM pairs').map(pairJson),
          coinAccounts: dump('SELECT * FROM coin_accounts').map(coinJson),
          coinTx: dump('SELECT * FROM coin_tx').map(txJson),
          items: dump('SELECT * FROM items').map(itemJson),
          redemptions: dump('SELECT * FROM redemptions').map(redemptionJson),
          conversations: dump('SELECT * FROM conversations').map(conversationJson),
          messages: dump('SELECT * FROM messages').map((row) => messageJson(row)),
          posts: dump('SELECT * FROM posts').map((row) => postJson(db, row)),
          comments: dump('SELECT * FROM comments').map(commentJson),
          statuses: dump('SELECT * FROM statuses').map(statusJson),
        },
        media: await media.backup(),
      },
    };
  });

  route('POST', /^\/api\/backup\/import$/, async ({ req }) => {
    if (!allowImport) throw denied('服务器已关闭数据导入');
    if (!allowTestReset) requireAdmin(req);
    // 备份里嵌着所有图片和视频的 base64，旧版 12MB 的 JSON 上限装不下一段视频。
    // 只有管理员能走到这里，先鉴权再按更大的上限读取。
    const raw = await readRawBody(req, MAX_BACKUP_IMPORT_BYTES, '备份文件太大了，请改用服务器数据目录的 tar 备份');
    let body;
    try {
      body = raw.length ? JSON.parse(raw.toString('utf8')) : {};
    } catch {
      throw bad('请求内容不是合法 JSON');
    }
    if (!body || body.app !== 'puppy-app' || typeof body.data !== 'object') throw bad('备份文件格式不正确');
    if (![1, 2].includes(body.version)) throw bad('备份版本不兼容');
    const data = body.data;
    const need = ['users', 'requests', 'pairs', 'coinAccounts', 'coinTx', 'items', 'redemptions', 'conversations', 'messages', 'posts', 'comments', 'statuses'];
    for (const key of need) if (!Array.isArray(data[key])) throw bad('备份文件缺少数据');

    await media.clearAll();
    tx(db, () => {
      for (const table of ['users', 'requests', 'pairs', 'coin_accounts', 'coin_tx', 'coin_events', 'feedbacks', 'blocks', 'reports', 'items', 'redemptions', 'messages', 'conversations', 'posts', 'post_likes', 'comments', 'statuses']) {
        db.exec(`DELETE FROM ${table}`);
      }
      const insert = (sql, rows, map) => { for (const row of rows) db.prepare(sql).run(...map(row)); };
      insert('INSERT INTO users (id, username, gender, birth_date, password_hash, password_salt, role, nickname, created_at) VALUES (?,?,?,?,?,?,?,?,?)', data.users, (u) => [u.id, u.username, u.gender, u.birthDate, u.passwordHash ?? '', u.passwordSalt ?? '', u.role, u.nickname, u.createdAt]);
      insert('INSERT INTO requests (id, from_user_id, to_user_id, status, created_at, responded_at) VALUES (?,?,?,?,?,?)', data.requests, (r) => [r.id, r.fromUserId, r.toUserId, r.status, r.createdAt, r.respondedAt ?? null]);
      insert('INSERT INTO pairs (id, owner_id, puppy_id, created_at) VALUES (?,?,?,?)', data.pairs, (p) => [p.id, p.ownerId, p.puppyId, p.createdAt]);
      insert('INSERT INTO coin_accounts (id, puppy_id, balance) VALUES (?,?,?)', data.coinAccounts, (c) => [c.id, c.puppyId, c.balance]);
      insert('INSERT INTO coin_tx (id, puppy_id, amount, type, operator_id, operator_nickname, note, balance_after, created_at) VALUES (?,?,?,?,?,?,?,?,?)', data.coinTx, (t) => [t.id, t.puppyId, t.amount, t.type, t.operatorId, t.operatorNickname ?? '', t.note ?? '', t.balanceAfter, t.createdAt]);
      insert('INSERT INTO items (id, owner_id, name, expires_at, price, status, stock, per_puppy_limit, created_at) VALUES (?,?,?,?,?,?,?,?,?)', data.items, (i) => [i.id, i.ownerId, i.name, i.expiresAt, i.price, i.status, i.stock ?? null, i.perPuppyLimit ?? null, i.createdAt]);
      insert('INSERT INTO redemptions (id, item_id, item_name, price, puppy_id, puppy_nickname, owner_id, owner_nickname, status, used_at, used_by, cancelled_at, cancelled_by, redeemed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)', data.redemptions, (r) => [r.id, r.itemId, r.itemName, r.price, r.puppyId, r.puppyNickname ?? '', r.ownerId, r.ownerNickname ?? '', r.status ?? 'used', r.usedAt ?? (r.status === 'cancelled' ? '' : r.redeemedAt), r.usedBy ?? '', r.cancelledAt ?? '', r.cancelledBy ?? '', r.redeemedAt]);
      insert('INSERT INTO conversations (id, type, owner_id, puppy_id, created_at) VALUES (?,?,?,?,?)', data.conversations, (c) => [c.id, c.type, c.ownerId, c.puppyId ?? null, c.createdAt]);
      insert(
        'INSERT INTO messages (id, conversation_id, sender_id, sender_nickname, text, images, image_thumbs, videos, reply_to_id, reply_to_sender, reply_to_text, reply_to_image, reply_to_video, reply_to_thumb, client_id, created_at, deleted) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        data.messages,
        (m) => [m.id, m.conversationId, m.senderId, m.senderNickname ?? '', m.text ?? '', JSON.stringify(m.images ?? []), JSON.stringify(m.imageThumbs ?? []), JSON.stringify(m.videos ?? []), m.replyTo?.id ?? '', m.replyTo?.senderNickname ?? '', m.replyTo?.text ?? '', m.replyTo?.image ? 1 : 0, m.replyTo?.video ? 1 : 0, m.replyTo?.thumb ?? '', m.clientId ?? '', m.createdAt, m.deleted ? 1 : 0],
      );
      insert('INSERT INTO posts (id, owner_id, author_id, author_nickname, text, images, image_thumbs, created_at) VALUES (?,?,?,?,?,?,?,?)', data.posts, (p) => [p.id, p.ownerId, p.authorId, p.authorNickname ?? '', p.text ?? '', JSON.stringify(p.images ?? []), JSON.stringify(p.imageThumbs ?? []), p.createdAt]);
      for (const post of data.posts) {
        for (const userId of post.likedBy ?? []) {
          db.prepare('INSERT OR IGNORE INTO post_likes (post_id, user_id, created_at) VALUES (?,?,?)').run(post.id, userId, post.createdAt);
        }
      }
      insert('INSERT INTO comments (id, post_id, author_id, author_nickname, text, created_at, deleted) VALUES (?,?,?,?,?,?,?)', data.comments, (c) => [c.id, c.postId, c.authorId, c.authorNickname ?? '', c.text ?? '', c.createdAt, c.deleted ? 1 : 0]);
      insert('INSERT INTO statuses (id, puppy_id, text, created_at) VALUES (?,?,?,?)', data.statuses, (s) => [s.id, s.puppyId, s.text, s.createdAt]);
      // 导入后仍存在的账户保留登录态；被替换掉的账户自动登出
      db.exec('DELETE FROM sessions WHERE user_id NOT IN (SELECT id FROM users)');
    });
    if (Array.isArray(body.media)) await media.restore(body.media);
    return { body: { ok: true } };
  }, { rawBody: true });

  route('GET', /^\/api\/health$/, () => ({ body: { ok: true, time: nowIso() } }));

  if (allowTestReset) {
    route('POST', /^\/api\/test\/reset$/, () => {
      resetDb(db);
      return { body: { ok: true } };
    });
    // 测试专用：把物品改成已过期（正常接口不允许创建过去的有效期）
    route('POST', /^\/api\/test\/expire-item$/, ({ body }) => {
      const id = String(body.id ?? '');
      const result = db.prepare("UPDATE items SET expires_at = '2000-01-01' WHERE id = ?").run(id);
      if (result.changes === 0) throw new ApiError(404, '物品不存在');
      return { body: { ok: true } };
    });
    route('GET', /^\/api\/test\/counts$/, () => {
      const counts = {};
      for (const table of ['users', 'pairs', 'coin_tx', 'items', 'redemptions', 'messages', 'posts', 'comments']) {
        counts[table] = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c;
      }
      return { body: { counts } };
    });
  }

  /* ---- 应用更新 ---- */
  const apkFile = () => join(apkDir ?? join(process.cwd(), 'apk'), 'puppy.apk');

  route('GET', /^\/api\/app\/version$/, async ({ res }) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const raw = await readFile(join(apkDir ?? join(process.cwd(), 'apk'), 'version.json'), 'utf8');
      const meta = JSON.parse(raw);
      const info = await stat(apkFile());
      return {
        body: {
          versionCode: Number(meta.versionCode),
          versionName: String(meta.versionName ?? ''),
          minVersionCode: Number(meta.minVersionCode ?? meta.versionCode ?? 0),
          notes: String(meta.notes ?? ''),
          size: info.size,
          url: '/api/app/download',
        },
      };
    } catch {
      throw new ApiError(404, '服务器上还没有发布安装包');
    }
  });

  route('GET', /^\/api\/app\/download$/, async ({ res }) => {
    const file = apkFile();
    let info;
    try {
      info = await stat(file);
    } catch {
      throw new ApiError(404, '安装包不存在');
    }
    res.writeHead(200, {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Length': info.size,
      'Content-Disposition': 'attachment; filename="Puppy.apk"',
      'Cache-Control': 'no-store',
    });
    createReadStream(file).pipe(res);
    return { stream: true };
  });

  /* ---- 静态文件 ---- */
  const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.webmanifest': 'application/manifest+json',
  };

  async function serveStatic(req, res, pathname) {
    if (!staticDir) return false;
    let target = normalize(join(staticDir, pathname));
    if (!target.startsWith(normalize(staticDir))) return false;
    try {
      const info = await stat(target);
      if (info.isDirectory()) target = join(target, 'index.html');
    } catch {
      target = join(staticDir, 'index.html');
    }
    try {
      const data = await readFile(target);
      res.writeHead(200, { 'Content-Type': MIME[extname(target)] ?? 'application/octet-stream' });
      res.end(data);
      return true;
    } catch {
      return false;
    }
  }

  // 管理后台页脚的开源地址可由 SOURCE_URL 覆盖，方便自托管者指向自己的仓库。
  async function serveAdmin(req, res) {
    if (!staticDir) return false;
    try {
      const html = await readFile(join(staticDir, 'admin.html'), 'utf8');
      const safeUrl = SOURCE_URL.replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
      }[ch]));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html.replaceAll('__SOURCE_URL__', safeUrl));
      return true;
    } catch {
      return false;
    }
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    // 只允许 App 内嵌页面（localhost）和管理后台同源页面跨域读取；其他网站拿不到响应。
    const origin = String(req.headers.origin ?? '');
    const host = String(req.headers.host ?? '');
    const sameHost = Boolean(host && (origin === `http://${host}` || origin === `https://${host}`));
    const appOrigin = /^(https?|capacitor):\/\/localhost(:\d+)?$/.test(origin);
    if (origin && (sameHost || appOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Admin-Token, X-Puppy-Client');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    // 用户端只允许 Puppy App 携带构建期客户端标识访问；1.8.2 旧版只能访问版本检查和下载，用于强制升级。
    const publicApi = pathname === '/api/health'
      || pathname === '/api/app/version'
      || pathname === '/api/app/download'
      || pathname === '/api/admin/login'
      || pathname.startsWith('/api/admin/');
    if (REQUIRE_CLIENT && pathname.startsWith('/api/') && !publicApi) {
      const token = String(req.headers['x-admin-token'] ?? '');
      const adminOk = Boolean(token && adminTokens.get(token) && adminTokens.get(token) > Date.now());
      if (!adminOk && String(req.headers['x-puppy-client'] ?? '') !== CLIENT_KEY) {
        res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ message: '请升级到最新版 Puppy App 后继续使用' }));
        return;
      }
    }

    if (req.method === 'GET' && (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html')) {
      if (await serveAdmin(req, res)) return;
    }

    const matched = findRoute(req.method, pathname);
    if (!matched) {
      // 2.0.0 起关闭网页用户端：只保留管理后台、API、版本检查和 APK 下载。
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ message: '接口不存在' }));
      return;
    }

    const { route: handler, params } = matched;
    try {
      let body = {};
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !handler.rawBody) {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > MAX_BODY) throw new ApiError(413, '内容太大了');
          chunks.push(chunk);
        }
        const raw = Buffer.concat(chunks).toString('utf8');
        if (raw) {
          try {
            body = JSON.parse(raw);
          } catch {
            throw bad('请求内容不是合法 JSON');
          }
        }
      }

      const headerToken = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      const token = headerToken || (handler.allowQueryToken ? (url.searchParams.get('token') ?? '') : '');
      const user = handler.auth ? userByToken(db, token) : null;
      if (handler.auth && !user) throw new ApiError(401, '登录已过期，请重新登录');
      if (user?.deletion_due_at && user.deletion_due_at <= nowIso()) {
        deleteAccount(user.id);
        throw new ApiError(401, '账户已注销');
      }
      if (user?.deletion_requested_at && !handler.allowDeleting) {
        throw new ApiError(403, '账号注销中，只能登录撤销');
      }
      if (user?.banned && !handler.allowBanned) throw new ApiError(403, '这个账号已被封禁，如有疑问请联系管理员');

      const result = (await handler.handler({ params, body, user, token, res, req, query: url.searchParams })) ?? {};
      if (result.stream) return;
      res.writeHead(result.status ?? 200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(result.body ?? {}));
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 500;
      if (status === 500) console.error('[api]', error);
      if (res.headersSent) {
        res.end();
        return;
      }
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ message: status === 500 ? '服务器出错了，请稍后重试' : error.message }));
    }
  });

  server.on('close', () => {
    clearInterval(deletionTimer);
    clearInterval(videoDraftTimer);
    for (const set of eventClients.values()) {
      for (const res of set) res.end();
    }
    eventClients.clear();
  });

  server.apiRoutes = routes;
  server.media = media;
  return server;
}
