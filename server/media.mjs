// 媒体文件：聊天/动态图片与聊天视频存在服务器本地目录，
// 图片会从 SQLite data URL 迁出并生成缩略图。存储层对外只暴露 save/read/delete，
// 后续换对象存储时只改这里。
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative } from 'node:path';
import { nowIso } from './db.mjs';

// sharp 是可选的原生依赖：未安装时服务仍可启动，缩略图退化为原图。
let sharp = null;
try {
  ({ default: sharp } = await import('sharp'));
} catch {
  console.warn('[media] 未找到 sharp，缩略图将直接使用原图；建议在服务器安装 sharp。');
}

const EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
};

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

export const VIDEO_MIME_TYPES = new Set(['video/mp4', 'video/webm']);

/**
 * 不解析视频内容，只核对容器开头的魔数，配合客户端声明的 MIME 防住明显的伪装文件。
 * MP4 的 ftyp box 一般紧跟在前 4 字节 box 长度之后；WebM 以 EBML 头开头。
 */
export function matchesVideoSignature(buffer, mime) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (mime === 'video/mp4') return buffer.toString('latin1', 4, 8) === 'ftyp';
  if (mime === 'video/webm') {
    return buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  }
  return false;
}

function parseDataUrl(dataUrl) {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/.exec(String(dataUrl ?? ''));
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length) return null;
  return { mime, buffer };
}

function safeExt(mime, fallback = '.jpg') {
  return EXT_BY_MIME[mime] ?? fallback;
}

export function createMediaStore({ db, mediaDir }) {
  const root = mediaDir;
  const originals = join(root, 'original');
  const thumbs = join(root, 'thumb');
  const ready = Promise.all([
    mkdir(originals, { recursive: true }),
    mkdir(thumbs, { recursive: true }),
  ]);

  const urlFor = (id, variant = 'original') =>
    `/api/media/${encodeURIComponent(id)}/${variant === 'thumb' ? 'thumb' : 'original'}`;

  function record(id) {
    return db.prepare('SELECT * FROM media WHERE id = ?').get(id);
  }

  function listFor(ownerType, ownerId) {
    return db
      .prepare('SELECT * FROM media WHERE owner_type = ? AND owner_id = ? ORDER BY idx')
      .all(ownerType, ownerId);
  }

  async function saveBuffer({ ownerType, ownerId, idx, mime, buffer, sha256 }) {
    await ready;
    const id = `med_${Date.now().toString(36)}${randomBytes(5).toString('hex')}`;
    const sourceExt = safeExt(mime);
    const file = join(originals, `${id}${sourceExt}`);
    await writeFile(file, buffer);

    let thumbBuffer = buffer;
    let thumbMime = mime;
    let width = 0;
    let height = 0;
    if (sharp) {
      try {
        const image = sharp(buffer, { failOn: 'none' });
        const meta = await image.metadata();
        width = Number(meta.width ?? 0);
        height = Number(meta.height ?? 0);
        thumbBuffer = await image
          .rotate()
          .resize({ width: 320, height: 320, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 75 })
          .toBuffer();
        thumbMime = 'image/webp';
      } catch {
        // 测试或极端图片格式无法解码时，缩略图退化为原图，不能阻断消息发送。
        thumbBuffer = buffer;
        thumbMime = mime;
      }
    }
    const thumbExt = safeExt(thumbMime, sourceExt);
    const thumbFile = join(thumbs, `${id}${thumbExt}`);
    await writeFile(thumbFile, thumbBuffer);

    db.prepare(
      `INSERT INTO media (id, owner_type, owner_id, idx, mime, thumb_mime, bytes, width, height, sha256, file, thumb_file, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      ownerType,
      ownerId,
      idx,
      mime,
      thumbMime,
      buffer.length,
      width,
      height,
      sha256 ?? createHash('sha256').update(buffer).digest('hex'),
      relative(root, file),
      relative(root, thumbFile),
      nowIso(),
    );
    return {
      id,
      url: urlFor(id, 'original'),
      thumbUrl: urlFor(id, 'thumb'),
      mime,
      thumbMime,
      bytes: buffer.length,
      width,
      height,
    };
  }

  async function saveDataUrl({ ownerType, ownerId, idx, dataUrl }) {
    const parsed = parseDataUrl(dataUrl);
    if (!parsed) throw new Error('图片格式不正确');
    return saveBuffer({ ownerType, ownerId, idx, mime: parsed.mime, buffer: parsed.buffer });
  }

  async function saveMany({ ownerType, ownerId, dataUrls }) {
    const out = [];
    for (let index = 0; index < dataUrls.length; index += 1) {
      try {
        out.push(await saveDataUrl({ ownerType, ownerId, idx: index, dataUrl: dataUrls[index] }));
      } catch {
        // 单张失败不阻断整条消息；调用方会保留失败的 data URL 以便重试。
        out.push(null);
      }
    }
    return out;
  }

  /**
   * 视频先以独立草稿保存（owner_type=video_draft，owner_id=上传者），
   * 发送消息时再绑定到 message_video，避免未通过校验的上传直接变成聊天内容。
   */
  async function saveVideoDraft({ ownerId, mime, buffer }) {
    await ready;
    if (!VIDEO_MIME_TYPES.has(mime) || !matchesVideoSignature(buffer, mime)) {
      throw new Error('视频格式不正确');
    }
    const id = `med_${Date.now().toString(36)}${randomBytes(5).toString('hex')}`;
    const file = join(originals, `${id}${safeExt(mime)}`);
    await writeFile(file, buffer);
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    db.prepare(
      `INSERT INTO media (id, owner_type, owner_id, idx, mime, thumb_mime, bytes, width, height, sha256, file, thumb_file, created_at)
       VALUES (?, 'video_draft', ?, 0, ?, '', ?, 0, 0, ?, ?, '', ?)`,
    ).run(id, ownerId, mime, buffer.length, sha256, relative(root, file), nowIso());
    return { id, url: urlFor(id, 'original'), mime, bytes: buffer.length };
  }

  /** 仅在消息写入的同一个事务内调用；有任意一条草稿不可用就由调用方回滚。 */
  function attachVideoDrafts({ ids, senderId, messageId }) {
    const update = db.prepare(
      "UPDATE media SET owner_type = 'message_video', owner_id = ?, idx = ? WHERE id = ? AND owner_type = 'video_draft' AND owner_id = ?",
    );
    return ids.map((id, index) => update.run(messageId, index, id, senderId).changes === 1);
  }

  /** 清理上传后一直没发出去的视频草稿，避免半途放弃后长期占用磁盘。 */
  async function deleteExpiredVideoDrafts(maxAgeMs = 24 * 60 * 60 * 1000) {
    const cutoff = new Date(Date.now() - maxAgeMs).toISOString();
    const rows = db
      .prepare("SELECT * FROM media WHERE owner_type = 'video_draft' AND created_at < ?")
      .all(cutoff);
    for (const row of rows) {
      db.prepare('DELETE FROM media WHERE id = ?').run(row.id);
      await removeFiles(row);
    }
    return rows.length;
  }

  async function read(id, variant = 'original') {
    const row = record(id);
    if (!row) return null;
    const useThumb = variant === 'thumb';
    const rel = useThumb ? row.thumb_file : row.file;
    if (!rel) return null;
    const mime = useThumb ? row.thumb_mime || row.mime : row.mime;
    const file = join(root, rel);
    try {
      const buffer = await readFile(file);
      return { buffer, mime, row };
    } catch {
      return null;
    }
  }

  async function removeFiles(row) {
    for (const rel of [row.file, row.thumb_file]) {
      if (!rel) continue;
      try {
        await unlink(join(root, rel));
      } catch {
        // 文件已不存在时保持幂等
      }
    }
  }

  async function deleteById(id) {
    const row = record(id);
    if (!row) return;
    db.prepare('DELETE FROM media WHERE id = ?').run(id);
    await removeFiles(row);
  }

  async function deleteByOwner(ownerType, ownerId) {
    const rows = listFor(ownerType, ownerId);
    db.prepare('DELETE FROM media WHERE owner_type = ? AND owner_id = ?').run(ownerType, ownerId);
    for (const row of rows) await removeFiles(row);
  }

  async function clearAll() {
    const rows = db.prepare('SELECT * FROM media').all();
    db.prepare('DELETE FROM media').run();
    for (const row of rows) await removeFiles(row);
  }

  async function backup() {
    // 未发送的视频草稿不属于已保存的聊天内容，不写进备份。
    const rows = db.prepare("SELECT * FROM media WHERE owner_type <> 'video_draft' ORDER BY id").all();
    const out = [];
    for (const row of rows) {
      let data = '';
      let thumbData = '';
      try {
        data = (await readFile(join(root, row.file))).toString('base64');
      } catch {
        // 文件缺失时保留记录，导入端会跳过空数据
      }
      if (row.thumb_file) {
        try {
          thumbData = (await readFile(join(root, row.thumb_file))).toString('base64');
        } catch {
          // 同上
        }
      }
      out.push({ ...row, data, thumbData });
    }
    return out;
  }

  async function restore(rows) {
    if (!Array.isArray(rows)) return;
    await ready;
    for (const row of rows) {
      if (!row?.id) continue;
      const ext = safeExt(row.mime);
      const thumbExt = safeExt(row.thumb_mime || row.mime, ext);
      const file = join(originals, `${row.id}${ext}`);
      const thumbFile = join(thumbs, `${row.id}${thumbExt}`);
      if (row.data) await writeFile(file, Buffer.from(row.data, 'base64'));
      if (row.thumbData) await writeFile(thumbFile, Buffer.from(row.thumbData, 'base64'));
      db.prepare(
        `INSERT OR REPLACE INTO media (id, owner_type, owner_id, idx, mime, thumb_mime, bytes, width, height, sha256, file, thumb_file, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        row.id,
        row.owner_type,
        row.owner_id,
        row.idx,
        row.mime,
        row.thumb_mime ?? '',
        row.bytes ?? 0,
        row.width ?? 0,
        row.height ?? 0,
        row.sha256 ?? '',
        relative(root, file),
        row.thumbData ? relative(root, thumbFile) : '',
        row.created_at ?? nowIso(),
      );
    }
  }

  /**
   * 把历史 data URL 原地迁移成文件。可重复执行：已经是 /api/media/ 的项跳过。
   * 返回 {messages, posts, failed}，用于部署日志。
   */
  async function migrateLegacy() {
    const stats = { messages: 0, posts: 0, failed: 0 };
    const tables = [
      { table: 'messages', type: 'message', id: 'id' },
      { table: 'posts', type: 'post', id: 'id' },
    ];
    for (const { table, type, id } of tables) {
      const rows = db.prepare(`SELECT * FROM ${table}`).all();
      for (const row of rows) {
        let images = [];
        let thumbs = [];
        try {
          images = JSON.parse(row.images ?? '[]');
          thumbs = JSON.parse(row.image_thumbs ?? '[]');
        } catch {
          continue;
        }
        if (!Array.isArray(images) || images.length === 0) continue;
        if (!images.some((item) => typeof item === 'string' && item.startsWith('data:image/'))) continue;
        const nextImages = [];
        const nextThumbs = [];
        for (let index = 0; index < images.length; index += 1) {
          const item = images[index];
          if (typeof item !== 'string' || !item.startsWith('data:image/')) {
            nextImages.push(item);
            nextThumbs.push(thumbs[index] ?? '');
            continue;
          }
          try {
            const media = await saveDataUrl({ ownerType: type, ownerId: row[id], idx: index, dataUrl: item });
            nextImages.push(media.url);
            nextThumbs.push(media.thumbUrl);
          } catch {
            stats.failed += 1;
            nextImages.push(item);
            nextThumbs.push('');
          }
        }
        db.prepare(`UPDATE ${table} SET images = ?, image_thumbs = ? WHERE ${id} = ?`).run(
          JSON.stringify(nextImages),
          JSON.stringify(nextThumbs),
          row[id],
        );
        if (type === 'message') stats.messages += 1;
        else stats.posts += 1;
      }
    }
    return stats;
  }

  return {
    root,
    urlFor,
    record,
    listFor,
    saveDataUrl,
    saveMany,
    saveVideoDraft,
    attachVideoDrafts,
    deleteExpiredVideoDrafts,
    read,
    deleteById,
    deleteByOwner,
    clearAll,
    backup,
    restore,
    migrateLegacy,
  };
}
