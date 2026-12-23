import type { Gender, IItem, Role } from '@/lib/types';
import { isPastDay } from '@/lib/time';

// EXPORTS: IRegisterInput, RegisterErrors, IItemInput, ItemErrors, calcAge, validateRegister,
//          validateItem, itemDisplayStatus, canBuy, canUseCoins, validateCoinAmount,
//          canModerate, validateMessageContent, validatePostContent, validateStatusText,
//          validateCommentText

export interface IRegisterInput {
  username: string;
  gender: Gender | '';
  birthDate: string;
  password: string;
  confirmPassword: string;
  nickname: string;
  role: Role | '';
}

export type RegisterErrors = Partial<Record<keyof IRegisterInput, string>>;

export interface IItemInput {
  name: string;
  expiresAt: string;
  price: string;
  /** 空字符串表示不限库存 */
  stock: string;
  /** 空字符串表示每人不限兑换 */
  perPuppyLimit: string;
}

export type ItemErrors = Partial<Record<keyof IItemInput, string>>;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function calcAge(birthDate: string, now: Date = new Date()): number {
  if (!DATE_PATTERN.test(birthDate)) return -1;
  const [year, month, day] = birthDate.split('-').map(Number);
  const birth = new Date(year, month - 1, day);
  if (
    Number.isNaN(birth.getTime()) ||
    birth.getFullYear() !== year ||
    birth.getMonth() !== month - 1 ||
    birth.getDate() !== day
  ) {
    return -1;
  }
  let age = now.getFullYear() - year;
  const beforeBirthday =
    now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day);
  if (beforeBirthday) age -= 1;
  return age;
}

export function validateRegister(input: IRegisterInput, now: Date = new Date()): RegisterErrors {
  const errors: RegisterErrors = {};
  const username = input.username.trim();

  if (!username) {
    errors.username = '请填写账户名';
  } else if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    errors.username = '账户名需 3–20 位字母、数字或下划线';
  }

  if (!input.gender) {
    errors.gender = '请选择性别';
  }

  if (!input.birthDate) {
    errors.birthDate = '请选择出生日期';
  } else if (calcAge(input.birthDate, now) < 0) {
    errors.birthDate = '出生日期无效';
  } else if (calcAge(input.birthDate, now) < 18) {
    errors.birthDate = '需年满 18 岁才能注册';
  }

  if (!input.password) {
    errors.password = '请设置密码';
  } else if (input.password.length < 6) {
    errors.password = '密码至少 6 位';
  }

  if (!input.confirmPassword) {
    errors.confirmPassword = '请再次输入密码';
  } else if (input.confirmPassword !== input.password) {
    errors.confirmPassword = '两次输入的密码不一致';
  }

  const nickname = input.nickname.trim();
  if (!nickname) {
    errors.nickname = '请填写昵称';
  } else if (nickname.length > 12) {
    errors.nickname = '昵称最多 12 个字';
  }

  if (!input.role) {
    errors.role = '请选择身份';
  }

  return errors;
}

export function validateItem(
  input: IItemInput,
  today: string,
  options: { allowPastExpiry?: boolean } = {},
): ItemErrors {
  const errors: ItemErrors = {};
  const name = input.name.trim();
  if (!name) {
    errors.name = '请填写物品名称';
  } else if (name.length > 20) {
    errors.name = '名称最多 20 个字';
  }

  if (!input.expiresAt) {
    errors.expiresAt = '请选择有效期';
  } else if (!DATE_PATTERN.test(input.expiresAt)) {
    errors.expiresAt = '有效期格式不正确';
  } else if (!options.allowPastExpiry && isPastDay(input.expiresAt, today)) {
    errors.expiresAt = '有效期不能早于今天';
  }

  const price = Number(input.price);
  if (!input.price.trim()) {
    errors.price = '请填写所需 puppy 币';
  } else if (!Number.isInteger(price) || price <= 0) {
    errors.price = '价格需为正整数';
  }

  const stock = input.stock.trim();
  if (stock) {
    const n = Number(stock);
    if (!Number.isInteger(n) || n < 0) errors.stock = '库存需为 0 或正整数';
    else if (n > 99999) errors.stock = '库存最多 99999';
  }

  const limit = input.perPuppyLimit.trim();
  if (limit) {
    const n = Number(limit);
    if (!Number.isInteger(n) || n <= 0) errors.perPuppyLimit = '每人限兑需为正整数';
    else if (n > 999) errors.perPuppyLimit = '每人限兑最多 999 次';
  }

  return errors;
}

export function itemDisplayStatus(item: IItem, today: string): 'active' | 'expired' | 'removed' {
  if (item.status === 'removed') return 'removed';
  if (isPastDay(item.expiresAt, today)) return 'expired';
  return 'active';
}

export function isSoldOut(item: IItem): boolean {
  return item.stock !== null && item.stock !== undefined && item.stock <= 0;
}

export interface IBuyCheck {
  ok: boolean;
  reason?: 'removed' | 'expired' | 'insufficient' | 'sold-out' | 'limit';
  shortage?: number;
}

export function canBuy(
  item: IItem,
  balance: number,
  today: string,
  options: { ownedCount?: number } = {},
): IBuyCheck {
  const status = itemDisplayStatus(item, today);
  if (status === 'removed') return { ok: false, reason: 'removed' };
  if (status === 'expired') return { ok: false, reason: 'expired' };
  if (isSoldOut(item)) return { ok: false, reason: 'sold-out' };
  if (
    item.perPuppyLimit !== null
    && item.perPuppyLimit !== undefined
    && (options.ownedCount ?? 0) >= item.perPuppyLimit
  ) {
    return { ok: false, reason: 'limit' };
  }
  if (balance < item.price) return { ok: false, reason: 'insufficient', shortage: item.price - balance };
  return { ok: true };
}

export function validateCoinAmount(amount: number): string | null {
  if (!Number.isFinite(amount) || !Number.isInteger(amount)) return '数量需为整数';
  if (amount <= 0) return '数量需大于 0';
  if (amount > 100000) return '单次数量过大';
  return null;
}

/** 扣币不能扣成负数 */
export function canUseCoins(balance: number, amount: number): boolean {
  return Number.isInteger(amount) && amount > 0 && balance >= amount;
}

/**
 * 删除权限：发布者本人可删；团体主人可删本团体小狗发布的内容。
 * groupOwnerId 为该内容所属团体的主人 id。
 */
export function canModerate(
  actor: { id: string; role: Role },
  authorId: string,
  groupOwnerId: string,
): boolean {
  if (actor.id === authorId) return true;
  return actor.role === 'owner' && actor.id === groupOwnerId && authorId !== groupOwnerId;
}

export function validateMessageContent(text: string, images: string[], videos: string[] = []): string | null {
  if (!text.trim() && images.length === 0 && videos.length === 0) return '请输入内容或添加图片或视频';
  if (text.length > 2000) return '消息最多 2000 字';
  return null;
}

export function validatePostContent(text: string, images: string[]): string | null {
  if (!text.trim() && images.length === 0) return '说点什么或配张图再发布';
  if (text.length > 500) return '动态最多 500 字';
  return null;
}

export function validateStatusText(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return '请填写状态内容';
  if (trimmed.length > 100) return '状态最多 100 字';
  return null;
}

export function validateCommentText(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return '评论不能为空';
  if (trimmed.length > 200) return '评论最多 200 字';
  return null;
}
