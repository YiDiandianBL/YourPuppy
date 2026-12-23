import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowRight, CircleAlert, LockKeyhole, Server, ServerCog, UserRound } from 'lucide-react';
import AuthShell from '@/components/common/AuthShell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useAuth } from '@/contexts/auth-context';
import { writeSession } from '@/contexts/auth-context';
import { setToken } from '@/lib/api';
import { clearLocalCache } from '@/lib/local-cache';
import { clearMediaCache } from '@/lib/media-cache';
import { homePathFor } from '@/lib/nav';
import { canChangeServer, clearServerConfig, getApiBase } from '@/lib/server-config';

export default function LoginPage() {
  const { user, login, logout } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  if (user) {
    return <Navigate to={user.deletionPending ? '/restore-account' : homePathFor(user.role)} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    const result = await login(username, password);
    setSubmitting(false);
    if (result.ok === false) {
      setError(result.message ?? '登录失败');
      return;
    }
    toast.success('登录成功');
    if (result.user?.deletionPending) {
      navigate('/restore-account', { replace: true });
      return;
    }
    navigate(homePathFor(result.role ?? 'owner'), { replace: true });
  };

  /** 空白包：清掉服务器地址和本地缓存，回到“连接你的服务器”页。 */
  const reconfigureServer = async () => {
    logout();
    setToken(null);
    writeSession(null);
    await Promise.all([clearLocalCache(), clearMediaCache()]);
    clearServerConfig();
    window.location.replace('/');
  };

  return (
    <AuthShell
      title="登录"
      description="回到你和你的小狗的小世界"
      footer={
        <span className="inline-flex flex-wrap items-center justify-center gap-2">
          还没有账户？
          <Link
            to="/register"
            className="tap inline-flex min-h-11 items-center gap-1 rounded-full bg-primary-container px-4 py-2 text-[13px] font-extrabold text-on-primary-container transition-colors hover:bg-primary-container/80"
          >
            去注册
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </span>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-container text-on-primary-container"
            >
              <UserRound className="h-3.5 w-3.5" strokeWidth={2.6} />
            </span>
            <Label htmlFor="username">账户名</Label>
          </div>
          <Input
            id="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            placeholder="请输入账户名"
            className="font-semibold"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container"
            >
              <LockKeyhole className="h-3.5 w-3.5" strokeWidth={2.6} />
            </span>
            <Label htmlFor="password">密码</Label>
          </div>
          <Input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            placeholder="请输入密码"
            className="font-semibold"
          />
        </div>

        {error ? (
          <div className="flex items-start gap-2.5 rounded-[22px] bg-error-container px-4 py-3 text-on-error-container">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="text-[13px] font-bold leading-relaxed">{error}</p>
          </div>
        ) : null}

        <Button type="submit" size="lg" className="w-full font-extrabold" disabled={submitting}>
          {submitting ? '登录中…' : '登录'}
          <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
        </Button>

        {canChangeServer() ? (
          <div className="relative overflow-hidden rounded-[26px] border border-outline-variant/50 bg-surface-container-low p-4">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-7 -top-8 h-24 w-24 rounded-full bg-secondary-container/80"
            />
            <div className="relative flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[16px] bg-secondary text-secondary-foreground"
              >
                <Server className="h-5 w-5" strokeWidth={2.3} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-on-surface-variant">
                  当前服务器
                </p>
                <p className="mt-0.5 break-all text-[13px] font-bold leading-snug text-on-surface">
                  当前：{getApiBase() || '尚未设置'}
                </p>
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="tap mt-2.5 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-surface-container-lowest px-3.5 py-1.5 text-[13px] font-extrabold text-primary shadow-sm transition-colors hover:bg-primary-container"
                >
                  <ServerCog className="h-4 w-4" aria-hidden="true" />
                  重新配置服务器
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </form>

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <span
              aria-hidden="true"
              className="mb-1 flex h-12 w-12 items-center justify-center self-center rounded-[18px] bg-primary-container text-on-primary-container sm:self-start"
            >
              <ServerCog className="h-5 w-5" strokeWidth={2.4} />
            </span>
            <AlertDialogTitle>重新配置服务器？</AlertDialogTitle>
            <AlertDialogDescription>
              会退出当前登录，并清空这台手机上缓存的聊天和图片，然后回到填写服务器地址的页面。旧服务器上的数据不会被删除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>先不改</AlertDialogCancel>
            <AlertDialogAction
              className="bg-error text-on-error hover:bg-error/90"
              onClick={(event) => {
                event.preventDefault();
                void reconfigureServer();
              }}
            >
              去重新配置
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AuthShell>
  );
}
