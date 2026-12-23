import { describe, expect, it } from 'vitest';
import {
  calcAge,
  canBuy,
  canModerate,
  canUseCoins,
  itemDisplayStatus,
  validateCoinAmount,
  validateCommentText,
  validateItem,
  validateMessageContent,
  validatePostContent,
  validateRegister,
  validateStatusText,
} from '@/lib/rules';
import type { IItem } from '@/lib/types';

const fixedNow = new Date(2026, 11, 13); // 2026-12-13

describe('年龄计算', () => {
  it('生日当天满 18 岁', () => {
    expect(calcAge('2008-12-13', fixedNow)).toBe(18);
  });

  it('生日前一天还是 17 岁', () => {
    expect(calcAge('2008-12-14', fixedNow)).toBe(17);
  });

  it('非法日期返回 -1', () => {
    expect(calcAge('2008-02-30', fixedNow)).toBe(-1);
    expect(calcAge('abc', fixedNow)).toBe(-1);
    expect(calcAge('', fixedNow)).toBe(-1);
  });
});

describe('注册校验', () => {
  const base = {
    username: 'owner_01',
    gender: 'male' as const,
    birthDate: '2000-01-01',
    password: 'secret123',
    confirmPassword: 'secret123',
    nickname: '阿主',
    role: 'owner' as const,
  };

  it('合法输入无错误', () => {
    expect(validateRegister(base, fixedNow)).toEqual({});
  });

  it('账户名重复格式与空值被拦截', () => {
    expect(validateRegister({ ...base, username: '' }, fixedNow).username).toBeTruthy();
    expect(validateRegister({ ...base, username: 'ab' }, fixedNow).username).toBeTruthy();
    expect(validateRegister({ ...base, username: '有中文' }, fixedNow).username).toBeTruthy();
  });

  it('未满 18 岁被拦截', () => {
    const errors = validateRegister({ ...base, birthDate: '2010-01-01' }, fixedNow);
    expect(errors.birthDate).toContain('18');
  });

  it('两次密码不一致被拦截', () => {
    const errors = validateRegister({ ...base, confirmPassword: 'other123' }, fixedNow);
    expect(errors.confirmPassword).toBeTruthy();
  });

  it('缺少身份、性别、昵称被拦截', () => {
    const errors = validateRegister(
      { ...base, role: '', gender: '', nickname: '   ' },
      fixedNow,
    );
    expect(errors.role).toBeTruthy();
    expect(errors.gender).toBeTruthy();
    expect(errors.nickname).toBeTruthy();
  });
});

describe('物品校验与状态', () => {
  const today = '2026-12-13';

  it('合法物品无错误', () => {
    expect(validateItem({ name: '散步券', expiresAt: '2026-12-20', price: '10', stock: '', perPuppyLimit: '' }, today)).toEqual({});
  });

  it('价格必须为正整数', () => {
    expect(validateItem({ name: '券', expiresAt: '2026-12-20', price: '0', stock: '', perPuppyLimit: '' }, today).price).toBeTruthy();
    expect(validateItem({ name: '券', expiresAt: '2026-12-20', price: '1.5', stock: '', perPuppyLimit: '' }, today).price).toBeTruthy();
    expect(validateItem({ name: '券', expiresAt: '2026-12-20', price: '-3', stock: '', perPuppyLimit: '' }, today).price).toBeTruthy();
  });

  it('有效期不能早于今天，当天有效', () => {
    expect(validateItem({ name: '券', expiresAt: '2026-12-12', price: '5', stock: '', perPuppyLimit: '' }, today).expiresAt).toBeTruthy();
    expect(validateItem({ name: '券', expiresAt: today, price: '5', stock: '', perPuppyLimit: '' }, today).expiresAt).toBeUndefined();
  });

  it('库存与每人限兑可留空，填了必须是整数', () => {
    expect(validateItem({ name: '券', expiresAt: today, price: '5', stock: '0', perPuppyLimit: '1' }, today)).toEqual({});
    expect(validateItem({ name: '券', expiresAt: today, price: '5', stock: '-1', perPuppyLimit: '' }, today).stock).toBeTruthy();
    expect(validateItem({ name: '券', expiresAt: today, price: '5', stock: '1.5', perPuppyLimit: '' }, today).stock).toBeTruthy();
    expect(validateItem({ name: '券', expiresAt: today, price: '5', stock: '', perPuppyLimit: '0' }, today).perPuppyLimit).toBeTruthy();
  });

  it('状态判定：有效 / 过期 / 下架', () => {
    const item: IItem = {
      id: 'i1',
      ownerId: 'o1',
      name: '散步券',
      expiresAt: today,
      price: 10,
      status: 'active',
      stock: null,
      perPuppyLimit: null,
      createdAt: '2026-12-01T00:00:00.000Z',
    };
    expect(itemDisplayStatus(item, today)).toBe('active');
    expect(itemDisplayStatus(item, '2026-12-14')).toBe('expired');
    expect(itemDisplayStatus({ ...item, status: 'removed' }, today)).toBe('removed');
  });
});

describe('购买与币操作校验', () => {
  const today = '2026-12-13';
  const item: IItem = {
    id: 'i1',
    ownerId: 'o1',
    name: '散步券',
    expiresAt: '2026-12-20',
    price: 30,
    status: 'active',
    stock: null,
    perPuppyLimit: null,
    createdAt: '2026-12-01T00:00:00.000Z',
  };

  it('余额充足可买，不足给出差额', () => {
    expect(canBuy(item, 30, today)).toEqual({ ok: true });
    expect(canBuy(item, 10, today)).toEqual({ ok: false, reason: 'insufficient', shortage: 20 });
  });

  it('过期或下架不可买', () => {
    expect(canBuy(item, 999, '2026-12-21').reason).toBe('expired');
    expect(canBuy({ ...item, status: 'removed' }, 999, today).reason).toBe('removed');
  });

  it('扣币不能超过余额，且必须为正整数', () => {
    expect(canUseCoins(30, 30)).toBe(true);
    expect(canUseCoins(30, 31)).toBe(false);
    expect(canUseCoins(30, 0)).toBe(false);
    expect(canUseCoins(30, -1)).toBe(false);
    expect(validateCoinAmount(0)).toBeTruthy();
    expect(validateCoinAmount(12)).toBeNull();
  });
});

describe('内容权限与文案校验', () => {
  it('发布者可删自己的内容', () => {
    expect(canModerate({ id: 'u1', role: 'puppy' }, 'u1', 'owner1')).toBe(true);
  });

  it('主人可删本团体小狗的内容', () => {
    expect(canModerate({ id: 'owner1', role: 'owner' }, 'puppy1', 'owner1')).toBe(true);
  });

  it('小狗不能删主人内容，主人不能删别家内容', () => {
    expect(canModerate({ id: 'puppy1', role: 'puppy' }, 'owner1', 'owner1')).toBe(false);
    expect(canModerate({ id: 'owner2', role: 'owner' }, 'puppy1', 'owner1')).toBe(false);
  });

  it('聊天、动态、状态、评论长度校验', () => {
    expect(validateMessageContent('', [])).toBeTruthy();
    expect(validateMessageContent('', ['data:image/png;base64,x'])).toBeNull();
    expect(validateMessageContent('', [], ['/api/media/med_test/original'])).toBeNull();
    expect(validateMessageContent('hi', [])).toBeNull();
    expect(validatePostContent('', [])).toBeTruthy();
    expect(validatePostContent('x'.repeat(501), [])).toBeTruthy();
    expect(validateStatusText('  ')).toBeTruthy();
    expect(validateStatusText('今天很乖')).toBeNull();
    expect(validateCommentText('')).toBeTruthy();
    expect(validateCommentText('点赞')).toBeNull();
  });
});
