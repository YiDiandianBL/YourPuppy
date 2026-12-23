import { useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AtSign,
  BadgeCheck,
  Cake,
  Camera,
  ChevronRight,
  Code2,
  Crown,
  ExternalLink,
  FileText,
  HardDrive,
  LogOut,
  MessageSquareHeart,
  PawPrint,
  Pencil,
  RotateCcw,
  Server,
  ShieldAlert,
  Tag,
  Trash2,
  UserRound,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import LegalDialog from '@/components/legal/LegalDialog';
import { countHiddenTips, resetHiddenTips } from '@/lib/tips';
import DeleteAccountDialog from '@/components/profile/DeleteAccountDialog';
import { useAuth } from '@/contexts/auth-context';
import type { LegalDocumentKey } from '@/lib/legal';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import AppUpdateCard from '@/components/profile/AppUpdateCard';
import FeedbackDialog from '@/components/profile/FeedbackDialog';
import NotificationSettingsCard from '@/components/profile/NotificationSettingsCard';
import { pickAvatar } from '@/lib/image';
import { updateProfile } from '@/lib/repo/users';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { canChangeServer } from '@/lib/server-config';
import { SOURCE_LICENSE, SOURCE_URL, CONTACT_X_HANDLE, CONTACT_X_URL, IS_OPEN_SOURCE_BUILD } from '@/lib/source';
import { cn } from '@/lib/utils';
import type { IUser } from '@/lib/types';

interface AccountInfoProps {
  user: IUser;
}

const GENDER_LABELS: Record<IUser['gender'], string> = {
  male: '男',
  female: '女',
  other: '其他',
};

const menuRowClass =
  'tap flex w-full items-center gap-3 rounded-[22px] px-2.5 py-2 text-left transition-colors hover:bg-surface-container-low';
const menuIconClass = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-[15px]';
const menuLabelClass = 'min-w-0 flex-1 text-[15px] font-extrabold tracking-[-0.015em] text-on-surface';
const menuSubClass = 'mt-0.5 block text-[11px] font-medium leading-relaxed text-on-surface-variant';
const menuChevronClass = 'h-4 w-4 shrink-0 text-outline';

export default function AccountInfo({ user }: AccountInfoProps) {
  const { logout, updateUser } = useAuth();
  const { online } = useNetworkStatus();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [editingNickname, setEditingNickname] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState(user.nickname);
  const [savingNickname, setSavingNickname] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocumentKey | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const isOwner = user.role === 'owner';
  const roleLabel = isOwner ? '主人' : '小狗';

  // Owner accounts lead with tangerine + sun; puppy accounts lead with lilac + lime.
  const hero = isOwner
    ? {
        surface: 'bg-primary text-on-primary shadow-[0_6px_0_rgba(62,31,14,0.12)]',
        sunburst: 'text-brand-orange',
        blob: 'bg-brand-orange/35',
        plate: 'bg-sun/45',
        avatarTile: 'bg-sun text-on-sun',
        cameraBadge: 'border-primary bg-sun text-on-sun',
        roleChip: 'bg-sun text-on-sun',
        secondaryPill:
          'text-on-primary hover:bg-on-primary/15 hover:text-on-primary active:bg-on-primary/20',
      }
    : {
        surface: 'bg-secondary text-secondary-foreground shadow-[0_6px_0_rgba(62,31,14,0.10)]',
        sunburst: 'text-tertiary-container',
        blob: 'bg-tertiary-container/70',
        plate: 'bg-tertiary-container/80',
        avatarTile: 'bg-tertiary-container text-on-tertiary-container',
        cameraBadge: 'border-secondary bg-surface-container-lowest text-secondary-foreground',
        roleChip: 'bg-tertiary-container text-on-tertiary-container',
        secondaryPill:
          'text-secondary-foreground hover:bg-secondary-foreground/10 hover:text-secondary-foreground active:bg-secondary-foreground/15',
      };

  const rows: {
    label: string;
    value: string;
    icon: LucideIcon;
    tone: string;
    chip?: string;
    editable?: boolean;
  }[] = [
    {
      label: '账户名',
      value: user.username,
      icon: AtSign,
      tone: 'bg-primary-container text-on-primary-container',
    },
    {
      label: '性别',
      value: GENDER_LABELS[user.gender],
      icon: UserRound,
      tone: 'bg-blush-container text-on-blush-container',
    },
    {
      label: '出生日期',
      value: user.birthDate,
      icon: Cake,
      tone: 'bg-lemon-container text-on-lemon-container',
    },
    {
      label: '身份',
      value: roleLabel,
      icon: BadgeCheck,
      tone: isOwner
        ? 'bg-primary-container text-on-primary-container'
        : 'bg-secondary-container text-on-secondary-container',
      chip: isOwner
        ? 'bg-primary text-on-primary'
        : 'bg-secondary text-secondary-foreground',
    },
    {
      label: '昵称',
      value: user.nickname,
      icon: Tag,
      tone: 'bg-mint-container text-on-mint-container',
      editable: true,
    },
  ];

  const handleLogout = () => {
    setLoggingOut(true);
    logout();
    toast.success('已退出登录');
    navigate('/login', { replace: true });
  };

  const handleResetTips = () => {
    const count = countHiddenTips(user.id);
    resetHiddenTips(user.id);
    toast.success(count > 0 ? `已恢复 ${count} 条功能提示` : '当前没有隐藏的功能提示');
  };

  const saveAvatar = async (avatar: string) => {
    setSavingAvatar(true);
    try {
      const updated = await updateProfile(user.id, { avatar });
      updateUser(updated);
      toast.success(avatar ? '头像已更新' : '已恢复默认头像');
    } catch {
      toast.error('头像保存失败，请检查网络');
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const result = await pickAvatar(file);
    if (result.error || !result.url) {
      toast.error(result.error ?? '这张图片用不了');
      return;
    }
    await saveAvatar(result.url);
  };

  const openNicknameEditor = () => {
    setNicknameDraft(user.nickname);
    setEditingNickname(true);
  };

  const saveNickname = async () => {
    const next = nicknameDraft.trim();
    if (!next) {
      toast.error('昵称不能为空');
      return;
    }
    if (next.length > 12) {
      toast.error('昵称最多 12 个字');
      return;
    }
    if (next === user.nickname) {
      setEditingNickname(false);
      return;
    }
    setSavingNickname(true);
    try {
      const updated = await updateProfile(user.id, { nickname: next });
      updateUser(updated);
      toast.success('昵称已更新');
      setEditingNickname(false);
    } catch {
      toast.error('昵称保存失败，请检查网络');
    } finally {
      setSavingNickname(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Identity hero: expressive avatar tile + role-themed colour block */}
      <section className={`relative overflow-hidden rounded-[36px] p-5 ${hero.surface}`}>
        <span
          aria-hidden="true"
          className={`m3-sunburst absolute -right-14 -top-16 h-56 w-56 ${hero.sunburst}`}
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -bottom-16 -left-12 h-44 w-44 rounded-[46%] ${hero.blob}`}
        />

        <div className="relative flex items-center gap-4">
          <button
            type="button"
            className="tap relative shrink-0 rounded-[26px] disabled:pointer-events-none disabled:opacity-60"
            aria-label="更换头像"
            onClick={() => inputRef.current?.click()}
            disabled={savingAvatar || !online}
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute -inset-1.5 -rotate-6 rounded-[30px] ${hero.plate}`}
            />
            {user.avatar ? (
              <img
                src={user.avatar}
                alt="我的头像"
                className="relative h-[76px] w-[76px] rounded-[26px] object-cover ring-4 ring-surface-container-lowest/85"
              />
            ) : (
              <span
                className={`relative flex h-[76px] w-[76px] items-center justify-center rounded-[26px] text-[30px] font-extrabold leading-none tracking-[-0.04em] ring-4 ring-surface-container-lowest/80 ${hero.avatarTile}`}
              >
                {user.nickname.slice(0, 1)}
              </span>
            )}
            <span
              className={`absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-[3px] ${hero.cameraBadge}`}
            >
              <Camera className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
            </span>
          </button>

          <div className="min-w-0 flex-1">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-extrabold leading-none ${hero.roleChip}`}
            >
              {isOwner ? (
                <Crown className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
              ) : (
                <PawPrint className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
              )}
              {roleLabel}
            </span>
            <p className="mt-2.5 truncate text-[27px] font-extrabold leading-[1.08] tracking-[-0.045em]">
              {user.nickname}
            </p>
            <p className="mt-1.5 truncate text-xs font-bold opacity-75">@{user.username}</p>
          </div>
        </div>

        <div className="relative mt-5 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            className="min-h-11 rounded-full bg-surface-container-lowest px-4 font-extrabold text-on-surface hover:bg-surface-container-low hover:text-on-surface active:bg-surface-container"
            onClick={() => inputRef.current?.click()}
            disabled={savingAvatar || !online}
          >
            <Camera className="h-4 w-4" strokeWidth={2.3} aria-hidden="true" />
            {savingAvatar ? '保存中…' : user.avatar ? '更换头像' : '设置头像'}
          </Button>
          {user.avatar ? (
            <Button
              size="sm"
              variant="ghost"
              className={`min-h-11 rounded-full px-3.5 font-bold ${hero.secondaryPill}`}
              onClick={() => void saveAvatar('')}
              disabled={savingAvatar || !online}
            >
              <Trash2 className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
              恢复默认
            </Button>
          ) : null}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          hidden
          aria-label="选择头像图片"
          onChange={handleFile}
        />
      </section>

      {/* Account details: bold labels on the left, right-aligned values */}
      <section className="rounded-[32px] border border-outline-variant/50 bg-surface-container-lowest p-3 shadow-sm">
        <div className="flex items-center justify-between px-2 pb-2 pt-1">
          <h2 className="flex items-center gap-2 text-[19px] font-extrabold tracking-[-0.025em] text-on-surface">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-brand-orange" />
            账户资料
          </h2>
          <span aria-hidden="true" className="flex items-center gap-1">
            <span className="h-1.5 w-5 rounded-full bg-secondary" />
            <span className="h-1.5 w-1.5 rounded-full bg-tertiary-container" />
          </span>
        </div>
        <dl className="space-y-1.5">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex min-h-[58px] items-center gap-2 rounded-[22px] bg-surface-container-low px-2.5 py-2"
            >
              <dt className="flex shrink-0 items-center gap-2.5 text-[13px] font-bold text-on-surface-variant">
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-[14px] ${row.tone}`}
                >
                  <row.icon className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                </span>
                {row.label}
              </dt>
              <dd className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
                {row.chip ? (
                  <span
                    className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-extrabold leading-none ${row.chip}`}
                  >
                    {row.value}
                  </span>
                ) : (
                  <span className="min-w-0 truncate text-[15px] font-extrabold tracking-[-0.01em] text-on-surface">
                    {row.value}
                  </span>
                )}
                {row.editable ? (
                  <button
                    type="button"
                    onClick={openNicknameEditor}
                    disabled={!online}
                    className="tap inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-primary-container px-3.5 text-xs font-extrabold text-on-primary-container hover:bg-primary-container/80 disabled:pointer-events-none disabled:opacity-40"
                    aria-label="修改昵称"
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={2.4} aria-hidden="true" />
                    修改
                  </button>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Feedback / developer contact */}
      {IS_OPEN_SOURCE_BUILD ? (
        <a
          href={CONTACT_X_URL}
          target="_blank"
          rel="noreferrer"
          className="tap relative flex w-full items-center gap-3.5 overflow-hidden rounded-[28px] border border-outline-variant/50 bg-surface-container-lowest p-4 text-left shadow-sm transition-colors hover:bg-surface-container-low"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full bg-sky-container/80"
          />
          <span className="relative flex h-12 w-12 shrink-0 -rotate-3 items-center justify-center rounded-[18px] bg-sky-container text-on-sky-container">
            <AtSign className="h-5 w-5" strokeWidth={2.3} aria-hidden="true" />
          </span>
          <span className="relative min-w-0 flex-1">
            <span className="block text-[16px] font-extrabold tracking-[-0.02em] text-on-surface">
              联系开发者
            </span>
            <span className="mt-0.5 block text-xs font-medium leading-relaxed text-on-surface-variant">
              X 私信 {CONTACT_X_HANDLE}
            </span>
          </span>
          <ExternalLink className="relative h-4 w-4 shrink-0 text-outline" aria-hidden="true" />
        </a>
      ) : (
        <button
          type="button"
          onClick={() => setFeedbackOpen(true)}
          className="tap relative flex w-full items-center gap-3.5 overflow-hidden rounded-[28px] border border-outline-variant/50 bg-surface-container-lowest p-4 text-left shadow-sm transition-colors hover:bg-surface-container-low"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full bg-lemon-container/80"
          />
          <span className="relative flex h-12 w-12 shrink-0 -rotate-3 items-center justify-center rounded-[18px] bg-lemon-container text-on-lemon-container">
            <MessageSquareHeart className="h-5 w-5" strokeWidth={2.3} aria-hidden="true" />
          </span>
          <span className="relative min-w-0 flex-1">
            <span className="block text-[16px] font-extrabold tracking-[-0.02em] text-on-surface">
              意见反馈
            </span>
            <span className="mt-0.5 block text-xs font-medium leading-relaxed text-on-surface-variant">
              用得不顺手？告诉我们，会直接发到管理后台
            </span>
          </span>
          <ChevronRight className="relative h-4 w-4 shrink-0 text-outline" aria-hidden="true" />
        </button>
      )}

      {/* Preferences & tools */}
      <section aria-label="更多设置" className="space-y-2">
        <h2 className="m3-section-label flex items-center gap-1.5 px-2">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-secondary-foreground/50" />
          更多设置
        </h2>
        <div className="rounded-[32px] border border-outline-variant/50 bg-surface-container-lowest p-2 shadow-sm">
          <button
            type="button"
            onClick={() => navigate('/settings/storage')}
            className={menuRowClass}
          >
            <span className={cn(menuIconClass, 'bg-sky-container text-on-sky-container')} aria-hidden="true">
              <HardDrive className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            <span className={menuLabelClass}>本地缓存</span>
            <ChevronRight className={menuChevronClass} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => navigate('/blocks')} className={menuRowClass}>
            <span className={cn(menuIconClass, 'bg-blush-container text-on-blush-container')} aria-hidden="true">
              <UserX className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            <span className={menuLabelClass}>黑名单</span>
            <ChevronRight className={menuChevronClass} aria-hidden="true" />
          </button>
          {canChangeServer() ? (
            <button
              type="button"
              onClick={() => navigate('/settings/server')}
              className={menuRowClass}
            >
              <span
                className={cn(menuIconClass, 'bg-secondary-container text-on-secondary-container')}
                aria-hidden="true"
              >
                <Server className="h-[18px] w-[18px]" strokeWidth={2.2} />
              </span>
              <span className={menuLabelClass}>服务器设置</span>
              <ChevronRight className={menuChevronClass} aria-hidden="true" />
            </button>
          ) : null}
          <button type="button" onClick={handleResetTips} className={menuRowClass}>
            <span className={cn(menuIconClass, 'bg-mint-container text-on-mint-container')} aria-hidden="true">
              <RotateCcw className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            <span className={menuLabelClass}>
              恢复功能提示
              <span className={menuSubClass}>把关闭过的说明重新显示出来</span>
            </span>
            <ChevronRight className={menuChevronClass} aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* About & account */}
      <section aria-label="关于与账户" className="space-y-2">
        <h2 className="m3-section-label flex items-center gap-1.5 px-2">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-brand-orange/70" />
          关于与账户
        </h2>
        <div className="rounded-[32px] border border-outline-variant/50 bg-surface-container-lowest p-2 shadow-sm">
          <button type="button" onClick={() => setLegalDoc('terms')} className={menuRowClass}>
            <span className={cn(menuIconClass, 'bg-lemon-container text-on-lemon-container')} aria-hidden="true">
              <FileText className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            <span className={menuLabelClass}>用户协议</span>
            <ChevronRight className={menuChevronClass} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setLegalDoc('privacy')} className={menuRowClass}>
            <span className={cn(menuIconClass, 'bg-primary-container text-on-primary-container')} aria-hidden="true">
              <ShieldAlert className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            <span className={menuLabelClass}>隐私政策</span>
            <ChevronRight className={menuChevronClass} aria-hidden="true" />
          </button>
          <a href={SOURCE_URL} target="_blank" rel="noreferrer" className={menuRowClass}>
            <span className={cn(menuIconClass, 'bg-tertiary-container text-on-tertiary-container')} aria-hidden="true">
              <Code2 className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            <span className={menuLabelClass}>
              开源代码
              <span className={menuSubClass}>{SOURCE_LICENSE} · 可自托管</span>
            </span>
            <ExternalLink className={menuChevronClass} aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className={cn(menuRowClass, 'hover:bg-error-container/45')}
          >
            <span className={cn(menuIconClass, 'bg-error-container text-on-error-container')} aria-hidden="true">
              <Trash2 className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </span>
            <span className={cn(menuLabelClass, 'text-error')}>注销账号</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-error/60" aria-hidden="true" />
          </button>
        </div>
      </section>

      <NotificationSettingsCard />

      <AppUpdateCard />

      {IS_OPEN_SOURCE_BUILD ? null : (
        <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
      )}
      <LegalDialog
        documentKey={legalDoc ?? 'terms'}
        open={legalDoc !== null}
        onOpenChange={(next) => {
          if (!next) setLegalDoc(null);
        }}
      />
      <DeleteAccountDialog open={deleteOpen} onOpenChange={setDeleteOpen} />

      <Dialog
        open={editingNickname}
        onOpenChange={(next) => {
          if (!savingNickname) setEditingNickname(next);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <span
              aria-hidden="true"
              className="flex h-12 w-12 items-center justify-center rounded-[18px] bg-primary-container text-on-primary-container"
            >
              <Pencil className="h-5 w-5" strokeWidth={2.4} />
            </span>
            <DialogTitle>修改昵称</DialogTitle>
            <DialogDescription>昵称会显示在首页、聊天和动态里，最多 12 个字。</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="nickname-input" className="sr-only">
              昵称
            </Label>
            <Input
              id="nickname-input"
              value={nicknameDraft}
              maxLength={12}
              autoFocus
              onChange={(event) => setNicknameDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void saveNickname();
              }}
              placeholder="给自己起个昵称"
            />
            <p className="text-right text-xs font-bold tabular-nums text-on-surface-variant">
              {nicknameDraft.trim().length}/12
            </p>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="ghost" onClick={() => setEditingNickname(false)} disabled={savingNickname}>
              取消
            </Button>
            <Button onClick={() => void saveNickname()} disabled={savingNickname || !online}>
              {savingNickname ? '保存中…' : '保存'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            variant="ghost"
            className="min-h-[52px] w-full rounded-full bg-error-container/55 text-[15px] font-extrabold text-error hover:bg-error-container hover:text-on-error-container active:bg-error-container/80"
            disabled={loggingOut}
          >
            <LogOut className="h-[18px] w-[18px]" strokeWidth={2.3} aria-hidden="true" />
            退出登录
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <span
              aria-hidden="true"
              className="flex h-12 w-12 items-center justify-center rounded-[18px] bg-error-container text-error"
            >
              <LogOut className="h-5 w-5" strokeWidth={2.3} />
            </span>
            <AlertDialogTitle>退出当前账户？</AlertDialogTitle>
            <AlertDialogDescription>
              账户和团体数据都保存在云端，下次用账户名和密码登录就能继续。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={handleLogout}>退出登录</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
