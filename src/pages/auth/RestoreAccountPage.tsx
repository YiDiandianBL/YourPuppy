import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { CircleAlert, LogOut, RotateCcw, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import AuthShell from '@/components/common/AuthShell';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/auth-context';
import { homePathFor } from '@/lib/nav';
import { cancelAccountDeletion } from '@/lib/repo/users';

const RESTORE_NOTES = [
  '期满后会删除：账号、头像、动态、评论、点赞、状态、绑定、币记录、登录令牌，以及你在聊天中发送的内容。',
  '主人注销时小狗账号会保留并解除绑定；小狗注销时绑定关系和币记录会一并处理。',
  '如果你改变主意，现在仍可以撤销注销，账号和内容会恢复。',
];

export default function RestoreAccountPage() {
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!user) return null;
  if (!user.deletionPending) return <Navigate to={homePathFor(user.role)} replace />;

  const dueAt = user.deletionDueAt
    ? new Date(user.deletionDueAt).toLocaleString('zh-CN', { hour12: false })
    : '7 天后';

  const handleRestore = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const restored = await cancelAccountDeletion();
      updateUser(restored);
      toast.success('已撤销注销，欢迎回来');
      navigate(homePathFor(restored.role), { replace: true });
    } catch {
      setError('撤销失败，请检查网络后重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="账号注销中"
      description="冷静期内只能登录撤销，其他功能已停用"
      footer={
        <button
          type="button"
          className="tap inline-flex min-h-11 items-center gap-1.5 rounded-full bg-surface-container px-4 py-2 text-[13px] font-extrabold text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
          onClick={logout}
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          退出登录
        </button>
      }
    >
      <div className="space-y-4">
        <div className="relative overflow-hidden rounded-[28px] bg-lemon-container p-4 text-on-lemon-container">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-7 -top-9 h-28 w-28 rounded-full bg-sun/60"
          />
          <div className="relative flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] bg-sun text-on-sun shadow-[0_3px_0_rgba(62,31,14,0.12)]"
            >
              <ShieldAlert className="h-5 w-5" strokeWidth={2.4} />
            </span>
            <div className="space-y-1.5">
              <p className="text-[15px] font-extrabold leading-snug tracking-[-0.01em]">
                你的账号将在 {dueAt} 自动删除
              </p>
              <p className="text-xs font-medium leading-relaxed text-on-lemon-container/85">
                提交注销后账号已立即停用，资料和内容对其他用户隐藏，不能发动态、聊天或加扣币。
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-[26px] border border-outline-variant/55 bg-surface-container-low p-4">
          <div className="space-y-2.5 text-xs leading-relaxed text-on-surface-variant">
            {RESTORE_NOTES.map((note) => (
              <p key={note} className="flex items-start gap-2">
                <span
                  aria-hidden="true"
                  className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-orange"
                />
                <span>{note}</span>
              </p>
            ))}
          </div>
        </div>

        {error ? (
          <div className="flex items-start gap-2.5 rounded-[22px] bg-error-container px-4 py-3 text-on-error-container">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="text-[13px] font-bold leading-relaxed">{error}</p>
          </div>
        ) : null}

        <Button
          type="button"
          size="lg"
          className="w-full font-extrabold"
          disabled={submitting}
          onClick={handleRestore}
        >
          <RotateCcw className="h-[18px] w-[18px]" aria-hidden="true" />
          {submitting ? '撤销中…' : '撤销注销并恢复账号'}
        </Button>
      </div>
    </AuthShell>
  );
}
