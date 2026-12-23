// EXPORTS: Gender, Role, IUser, IPairRequest, IPair, ICoinAccount, ICoinTx, ICoinEvent, IItem, IRedemption,
//          IConversation, IMessage, IPost, IComment, IPuppyStatus, IMeta, IBackupPayload

export type Gender = 'male' | 'female' | 'other';
export type Role = 'owner' | 'puppy';

export interface IUser {
  id: string;
  username: string;
  gender: Gender;
  /** YYYY-MM-DD */
  birthDate: string;
  passwordHash: string;
  passwordSalt: string;
  role: Role;
  nickname: string;
  /** 自定义头像，data URL；空字符串表示用默认图标 */
  avatar?: string;
  createdAt: string;
  /** 已提交注销，处于 7 天冷静期，只能登录撤销 */
  deletionPending?: boolean;
  /** 注销正式生效时间 ISO */
  deletionDueAt?: string;
  /** 当前用户是否拉黑了这个人 */
  blockedByMe?: boolean;
  /** 这个人是否拉黑了当前用户 */
  blockedMe?: boolean;
  /** 他人主页展示的最新状态（仅小狗） */
  latestStatus?: IPuppyStatus | null;
}

export interface IBlockedUser {
  userId: string;
  username: string;
  nickname: string;
  avatar?: string;
  role: Role;
  createdAt: string;
}

export type ReportTargetType = 'post' | 'user';
export type ReportReason =
  | 'porn'
  | 'harassment'
  | 'scam'
  | 'minor'
  | 'infringement'
  | 'other';

export interface IReport {
  id: string;
  reporterId: string;
  reporterUsername: string;
  reporterNickname: string;
  targetType: ReportTargetType;
  targetId: string;
  targetUserId: string;
  targetUsername: string;
  targetNickname: string;
  reason: ReportReason;
  detail: string;
  snapshot: string;
  status: 'open' | 'handled' | 'dismissed';
  createdAt: string;
  handledAt: string;
}

export interface IPairRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
  respondedAt?: string;
}

export interface IPair {
  id: string;
  ownerId: string;
  puppyId: string;
  createdAt: string;
}

export interface ICoinAccount {
  id: string;
  puppyId: string;
  balance: number;
}

export interface ICoinTx {
  id: string;
  puppyId: string;
  /** 正数 */
  amount: number;
  type: 'add' | 'deduct';
  operatorId: string;
  /** 快照，便于流水直接展示 */
  operatorNickname: string;
  note: string;
  balanceAfter: number;
  createdAt: string;
}

/** 一次加币 / 扣币事件，小狗端据此播放全屏动画 */
export interface ICoinEvent {
  id: string;
  txId: string;
  puppyId: string;
  amount: number;
  type: 'add' | 'deduct';
  note: string;
  operatorNickname: string;
  balanceAfter: number;
  createdAt: string;
  seen: boolean;
}

export interface IItem {
  id: string;
  ownerId: string;
  name: string;
  /** 有效期截止日 YYYY-MM-DD，当天仍可兑换 */
  expiresAt: string;
  price: number;
  status: 'active' | 'removed';
  /** null 表示不限库存；0 表示已售罄 */
  stock: number | null;
  /** null 表示每人不限兑换次数 */
  perPuppyLimit: number | null;
  soldOut?: boolean;
  createdAt: string;
}

export type RedemptionStatus = 'pending' | 'used' | 'cancelled';

export interface IRedemption {
  id: string;
  itemId: string;
  /** 快照，物品后续下架或改名不影响历史 */
  itemName: string;
  price: number;
  puppyId: string;
  /** 快照，便于主人端直接展示 */
  puppyNickname: string;
  ownerId: string;
  ownerNickname: string;
  status: RedemptionStatus;
  usedAt: string;
  usedBy: string;
  cancelledAt: string;
  cancelledBy: string;
  redeemedAt: string;
}

export interface IConversation {
  id: string;
  type: 'group' | 'dm';
  ownerId: string;
  /** 仅 dm 使用 */
  puppyId?: string;
  createdAt: string;
}

export interface IMessageReply {
  id: string;
  senderNickname: string;
  text: string;
  /** 原消息里有没有图片 */
  image: boolean;
  /** 原消息里有没有视频 */
  video?: boolean;
  /** 原消息图片缩略图，原消息删除后仍保留快照 */
  thumb?: string;
  /** 原消息是否已删除；由服务端按当前状态返回 */
  deleted?: boolean;
}

export interface IMessage {
  id: string;
  conversationId: string;
  senderId: string;
  /** 快照，便于直接展示发送者 */
  senderNickname: string;
  senderAvatar?: string;
  text: string;
  /** 原图：/api/media/... 或历史 data URL */
  images: string[];
  /** 缩略图地址，与 images 一一对应 */
  imageThumbs?: string[];
  /** 视频地址；新版本消息才有，旧服务或旧缓存里可能没有这个字段 */
  videos?: string[];
  /** 引用的消息快照；没有引用时为 null */
  replyTo?: IMessageReply | null;
  /** 客户端生成的幂等标识；历史消息为空 */
  clientId?: string;
  createdAt: string;
  deleted: boolean;
}

export interface IPost {
  id: string;
  ownerId: string;
  authorId: string;
  /** 快照，便于直接展示作者 */
  authorNickname: string;
  authorAvatar?: string;
  text: string;
  images: string[];
  imageThumbs?: string[];
  likedBy: string[];
  createdAt: string;
}

export interface IComment {
  id: string;
  postId: string;
  authorId: string;
  /** 快照，便于直接展示作者 */
  authorNickname: string;
  text: string;
  createdAt: string;
  deleted: boolean;
}

export interface IPuppyStatus {
  id: string;
  puppyId: string;
  text: string;
  createdAt: string;
}

export interface IMeta {
  key: string;
  value: string;
}

export interface IBackupPayload {
  app: 'puppy-app';
  version: number;
  exportedAt: string;
  data: {
    users: IUser[];
    requests: IPairRequest[];
    pairs: IPair[];
    coinAccounts: ICoinAccount[];
    coinTx: ICoinTx[];
    items: IItem[];
    redemptions: IRedemption[];
    conversations: IConversation[];
    messages: IMessage[];
    posts: IPost[];
    comments: IComment[];
    statuses: IPuppyStatus[];
  };
}
