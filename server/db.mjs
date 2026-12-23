// 数据库层：node:sqlite（Node 22 内置），单文件即可持久化，迁移云服务器时换成 Postgres 也只改这一层。
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  gender TEXT NOT NULL,
  birth_date TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  role TEXT NOT NULL,
  nickname TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS conversation_reads (
  conversation_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  last_read_at TEXT NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  from_user_id TEXT NOT NULL,
  to_user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  responded_at TEXT
);

CREATE TABLE IF NOT EXISTS pairs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  puppy_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS coin_accounts (
  id TEXT PRIMARY KEY,
  puppy_id TEXT NOT NULL UNIQUE,
  balance INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS coin_tx (
  id TEXT PRIMARY KEY,
  puppy_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  type TEXT NOT NULL,
  operator_id TEXT NOT NULL,
  operator_nickname TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  balance_after INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_coin_tx_puppy ON coin_tx(puppy_id, created_at);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  price INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  stock INTEGER,
  per_puppy_limit INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS redemptions (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  price INTEGER NOT NULL,
  puppy_id TEXT NOT NULL,
  puppy_nickname TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  owner_nickname TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  used_at TEXT NOT NULL DEFAULT '',
  used_by TEXT NOT NULL DEFAULT '',
  cancelled_at TEXT NOT NULL DEFAULT '',
  cancelled_by TEXT NOT NULL DEFAULT '',
  redeemed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_redemptions_owner ON redemptions(owner_id, redeemed_at);
CREATE INDEX IF NOT EXISTS idx_redemptions_puppy ON redemptions(puppy_id, redeemed_at);
-- 注意：idx_redemptions_item_puppy 依赖 status 列，老库要先 migrate 加列，放到 migrate() 里建。

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  puppy_id TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_conv_group ON conversations(owner_id) WHERE type = 'group';
CREATE UNIQUE INDEX IF NOT EXISTS idx_conv_dm ON conversations(owner_id, puppy_id) WHERE type = 'dm';

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  sender_nickname TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  images TEXT NOT NULL DEFAULT '[]',
  image_thumbs TEXT NOT NULL DEFAULT '[]',
  videos TEXT NOT NULL DEFAULT '[]',
  reply_to_id TEXT NOT NULL DEFAULT '',
  reply_to_sender TEXT NOT NULL DEFAULT '',
  reply_to_text TEXT NOT NULL DEFAULT '',
  reply_to_image INTEGER NOT NULL DEFAULT 0,
  reply_to_video INTEGER NOT NULL DEFAULT 0,
  reply_to_thumb TEXT NOT NULL DEFAULT '',
  client_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_conv_cursor ON messages(conversation_id, created_at, id);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_nickname TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  images TEXT NOT NULL DEFAULT '[]',
  image_thumbs TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_posts_owner ON posts(owner_id, created_at);

CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY,
  owner_type TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  mime TEXT NOT NULL,
  thumb_mime TEXT NOT NULL DEFAULT '',
  bytes INTEGER NOT NULL,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT NOT NULL,
  file TEXT NOT NULL,
  thumb_file TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_owner ON media(owner_type, owner_id, idx);

CREATE TABLE IF NOT EXISTS post_likes (
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_nickname TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, created_at);

CREATE TABLE IF NOT EXISTS statuses (
  id TEXT PRIMARY KEY,
  puppy_id TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_statuses_puppy ON statuses(puppy_id, created_at);

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS coin_events (
  id TEXT PRIMARY KEY,
  tx_id TEXT NOT NULL,
  puppy_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  type TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  operator_id TEXT NOT NULL,
  operator_nickname TEXT NOT NULL,
  balance_after INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  seen_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_coin_events_puppy ON coin_events(puppy_id, created_at);

CREATE TABLE IF NOT EXISTS feedbacks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  nickname TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  source TEXT NOT NULL DEFAULT 'official',
  app_version TEXT NOT NULL DEFAULT '',
  package_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  handled_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_feedbacks_status ON feedbacks(status, created_at);

CREATE TABLE IF NOT EXISTS blocks (
  blocker_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE INDEX IF NOT EXISTS idx_blocks_blocked ON blocks(blocked_id);

CREATE TABLE IF NOT EXISTS reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  reporter_username TEXT NOT NULL,
  reporter_nickname TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  target_username TEXT NOT NULL,
  target_nickname TEXT NOT NULL,
  reason TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  snapshot TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL,
  handled_at TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at);
CREATE INDEX IF NOT EXISTS idx_reports_target ON reports(target_user_id, created_at);
`;

export function nowIso() {
  return new Date().toISOString();
}

export function newId(prefix = '') {
  return `${prefix}${Date.now().toString(36)}${randomBytes(5).toString('hex')}`;
}

export function openDb(file = ':memory:') {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

/** 老库平滑升级：只做加列、加表这类不会丢数据的改动 */
function migrate(db) {
  const columns = db.prepare('PRAGMA table_info(users)').all().map((row) => row.name);
  if (!columns.includes('avatar')) {
    db.exec("ALTER TABLE users ADD COLUMN avatar TEXT NOT NULL DEFAULT ''");
  }
  if (!columns.includes('banned')) {
    db.exec('ALTER TABLE users ADD COLUMN banned INTEGER NOT NULL DEFAULT 0');
  }
  if (!columns.includes('banned_at')) {
    db.exec("ALTER TABLE users ADD COLUMN banned_at TEXT NOT NULL DEFAULT ''");
  }
  if (!columns.includes('banned_reason')) {
    db.exec("ALTER TABLE users ADD COLUMN banned_reason TEXT NOT NULL DEFAULT ''");
  }
  if (!columns.includes('agreement_version')) {
    db.exec("ALTER TABLE users ADD COLUMN agreement_version TEXT NOT NULL DEFAULT ''");
  }
  if (!columns.includes('agreed_at')) {
    db.exec("ALTER TABLE users ADD COLUMN agreed_at TEXT NOT NULL DEFAULT ''");
  }
  if (!columns.includes('deletion_requested_at')) {
    db.exec("ALTER TABLE users ADD COLUMN deletion_requested_at TEXT NOT NULL DEFAULT ''");
  }
  if (!columns.includes('deletion_due_at')) {
    db.exec("ALTER TABLE users ADD COLUMN deletion_due_at TEXT NOT NULL DEFAULT ''");
  }
  const messageColumns = db.prepare('PRAGMA table_info(messages)').all().map((row) => row.name);
  if (!messageColumns.includes('image_thumbs')) {
    db.exec("ALTER TABLE messages ADD COLUMN image_thumbs TEXT NOT NULL DEFAULT '[]'");
  }
  if (!messageColumns.includes('videos')) {
    db.exec("ALTER TABLE messages ADD COLUMN videos TEXT NOT NULL DEFAULT '[]'");
  }
  if (!messageColumns.includes('reply_to_id')) {
    db.exec("ALTER TABLE messages ADD COLUMN reply_to_id TEXT NOT NULL DEFAULT ''");
  }
  if (!messageColumns.includes('reply_to_sender')) {
    db.exec("ALTER TABLE messages ADD COLUMN reply_to_sender TEXT NOT NULL DEFAULT ''");
  }
  if (!messageColumns.includes('reply_to_text')) {
    db.exec("ALTER TABLE messages ADD COLUMN reply_to_text TEXT NOT NULL DEFAULT ''");
  }
  if (!messageColumns.includes('reply_to_image')) {
    db.exec('ALTER TABLE messages ADD COLUMN reply_to_image INTEGER NOT NULL DEFAULT 0');
  }
  if (!messageColumns.includes('reply_to_video')) {
    db.exec('ALTER TABLE messages ADD COLUMN reply_to_video INTEGER NOT NULL DEFAULT 0');
  }
  if (!messageColumns.includes('reply_to_thumb')) {
    db.exec("ALTER TABLE messages ADD COLUMN reply_to_thumb TEXT NOT NULL DEFAULT ''");
  }
  if (!messageColumns.includes('client_id')) {
    db.exec("ALTER TABLE messages ADD COLUMN client_id TEXT NOT NULL DEFAULT ''");
  }
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_client ON messages(conversation_id, sender_id, client_id) WHERE client_id <> ''",
  );
  db.exec('CREATE INDEX IF NOT EXISTS idx_messages_conv_cursor ON messages(conversation_id, created_at, id)');
  const postColumns = db.prepare('PRAGMA table_info(posts)').all().map((row) => row.name);
  if (!postColumns.includes('image_thumbs')) {
    db.exec("ALTER TABLE posts ADD COLUMN image_thumbs TEXT NOT NULL DEFAULT '[]'");
  }
  const mediaColumns = db.prepare('PRAGMA table_info(media)').all().map((row) => row.name);
  if (!mediaColumns.includes('thumb_mime')) {
    db.exec("ALTER TABLE media ADD COLUMN thumb_mime TEXT NOT NULL DEFAULT ''");
  }
  const feedbackColumns = db.prepare('PRAGMA table_info(feedbacks)').all().map((row) => row.name);
  if (!feedbackColumns.includes('source')) {
    db.exec("ALTER TABLE feedbacks ADD COLUMN source TEXT NOT NULL DEFAULT 'official'");
  }
  if (!feedbackColumns.includes('app_version')) {
    db.exec("ALTER TABLE feedbacks ADD COLUMN app_version TEXT NOT NULL DEFAULT ''");
  }
  if (!feedbackColumns.includes('package_name')) {
    db.exec("ALTER TABLE feedbacks ADD COLUMN package_name TEXT NOT NULL DEFAULT ''");
  }

  // 2.0.4.a：商店库存 / 每人限兑，兑换票券状态。
  const itemColumns = db.prepare('PRAGMA table_info(items)').all().map((row) => row.name);
  if (!itemColumns.includes('stock')) {
    db.exec('ALTER TABLE items ADD COLUMN stock INTEGER');
  }
  if (!itemColumns.includes('per_puppy_limit')) {
    db.exec('ALTER TABLE items ADD COLUMN per_puppy_limit INTEGER');
  }

  const redemptionColumns = db.prepare('PRAGMA table_info(redemptions)').all().map((row) => row.name);
  // 旧记录在升级前就已经完成，没有「待使用」概念，统一迁移为已使用，避免被取消退款。
  if (!redemptionColumns.includes('status')) {
    db.exec("ALTER TABLE redemptions ADD COLUMN status TEXT NOT NULL DEFAULT 'used'");
  }
  if (!redemptionColumns.includes('used_at')) {
    db.exec("ALTER TABLE redemptions ADD COLUMN used_at TEXT NOT NULL DEFAULT ''");
    db.exec("UPDATE redemptions SET used_at = redeemed_at WHERE used_at = ''");
  }
  if (!redemptionColumns.includes('used_by')) {
    db.exec("ALTER TABLE redemptions ADD COLUMN used_by TEXT NOT NULL DEFAULT ''");
  }
  if (!redemptionColumns.includes('cancelled_at')) {
    db.exec("ALTER TABLE redemptions ADD COLUMN cancelled_at TEXT NOT NULL DEFAULT ''");
  }
  if (!redemptionColumns.includes('cancelled_by')) {
    db.exec("ALTER TABLE redemptions ADD COLUMN cancelled_by TEXT NOT NULL DEFAULT ''");
  }
  if (!redemptionColumns.includes('owner_nickname')) {
    db.exec("ALTER TABLE redemptions ADD COLUMN owner_nickname TEXT NOT NULL DEFAULT ''");
    db.exec(
      "UPDATE redemptions SET owner_nickname = COALESCE((SELECT nickname FROM users WHERE users.id = redemptions.owner_id), '') WHERE owner_nickname = ''",
    );
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_redemptions_owner ON redemptions(owner_id, redeemed_at)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_redemptions_puppy ON redemptions(puppy_id, redeemed_at)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_redemptions_item_puppy ON redemptions(item_id, puppy_id, status)');
}

/** 单事务执行，出错自动回滚 */
export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/** 清空所有业务表，测试与「恢复出厂」用 */
export function resetDb(db) {
  const tables = [
    'sessions',
    'users',
    'requests',
    'pairs',
    'coin_accounts',
    'coin_tx',
    'items',
    'redemptions',
    'messages',
    'conversations',
    'conversation_reads',
    'post_likes',
    'posts',
    'comments',
    'statuses',
    'announcements',
    'coin_events',
    'feedbacks',
    'blocks',
    'reports',
    'media',
  ];
  for (const table of tables) db.exec(`DELETE FROM ${table}`);
}
