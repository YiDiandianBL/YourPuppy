import { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  CircleAlert,
  KeyRound,
  Loader2,
  PlugZap,
  Server,
  ShieldAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { isInsecureHttp, normalizeServerUrl } from '@/lib/server-config';

interface ServerConfigFormProps {
  initialUrl?: string;
  initialClientKey?: string;
  submitLabel: string;
  busy?: boolean;
  onSubmit: (value: { url: string; clientKey: string }) => void | Promise<void>;
}

type TestState = { kind: 'idle' } | { kind: 'testing' } | { kind: 'ok' } | { kind: 'fail'; message: string };

export default function ServerConfigForm({
  initialUrl = '',
  initialClientKey = '',
  submitLabel,
  busy = false,
  onSubmit,
}: ServerConfigFormProps) {
  const [url, setUrl] = useState(initialUrl);
  const [clientKey, setClientKey] = useState(initialClientKey);
  const [acceptedRisk, setAcceptedRisk] = useState(false);
  const [error, setError] = useState('');
  const [test, setTest] = useState<TestState>({ kind: 'idle' });

  const normalized = useMemo(() => {
    try {
      return normalizeServerUrl(url);
    } catch {
      return '';
    }
  }, [url]);

  const insecure = Boolean(normalized && isInsecureHttp(normalized));
  const canSubmit = Boolean(normalized) && (!insecure || acceptedRisk) && !busy;

  const testConnection = async () => {
    if (!normalized) {
      setError('请先填写正确的服务器地址');
      return;
    }
    setError('');
    setTest({ kind: 'testing' });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(`${normalized}/api/health`, {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setTest({ kind: 'ok' });
    } catch (err) {
      const message = err instanceof Error && err.name === 'AbortError' ? '连接超时' : '连不上，请检查地址和网络';
      setTest({ kind: 'fail', message });
    } finally {
      clearTimeout(timer);
    }
  };

  const submit = () => {
    try {
      const next = normalizeServerUrl(url);
      if (isInsecureHttp(next) && !acceptedRisk) {
        setError('请先勾选“我了解明文传输风险”');
        return;
      }
      setError('');
      void onSubmit({ url: next, clientKey: clientKey.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : '服务器地址格式不正确');
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-container text-on-primary-container"
          >
            <Server className="h-3.5 w-3.5" strokeWidth={2.6} />
          </span>
          <Label htmlFor="server-url">服务器地址</Label>
        </div>
        <Input
          id="server-url"
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
            setTest({ kind: 'idle' });
          }}
          placeholder="https://puppy.example.com"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="url"
          className="font-semibold"
        />
        <p className="text-xs leading-relaxed text-on-surface-variant">
          填服务器根地址，不要带{' '}
          <span className="rounded-md bg-surface-container-highest px-1.5 py-0.5 font-mono text-[11px] font-bold text-on-surface">
            /api
          </span>
          。没有 HTTPS 时可以填 http，但传输内容不会被加密。
        </p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container"
          >
            <KeyRound className="h-3.5 w-3.5" strokeWidth={2.6} />
          </span>
          <Label htmlFor="server-client-key">客户端标识（可选）</Label>
        </div>
        <Input
          id="server-client-key"
          value={clientKey}
          onChange={(event) => setClientKey(event.target.value)}
          placeholder="服务器设置了 CLIENT_KEY 才需要填"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="font-semibold"
        />
        <p className="text-xs leading-relaxed text-on-surface-variant">
          它只用来挡普通浏览器，不是账号密码，也不会替代登录。
        </p>
      </div>

      {insecure ? (
        <label className="flex cursor-pointer items-start gap-3 rounded-[24px] border border-on-lemon-container/15 bg-lemon-container p-3.5 text-xs font-medium leading-relaxed text-on-lemon-container">
          <input
            type="checkbox"
            checked={acceptedRisk}
            onChange={(event) => setAcceptedRisk(event.target.checked)}
            className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-primary"
          />
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            我了解明文传输风险：http 下账号、聊天和图片可能被同一网络里的人看到。建议只在测试或内网使用。
          </span>
        </label>
      ) : null}

      {error ? (
        <div className="flex items-start gap-2.5 rounded-[20px] bg-error-container px-4 py-3 text-on-error-container">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="text-[13px] font-bold leading-relaxed">{error}</p>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5">
        <Button
          type="button"
          variant="outline"
          className="min-h-12 w-full px-3 font-extrabold"
          onClick={() => void testConnection()}
          disabled={test.kind === 'testing' || busy}
        >
          {test.kind === 'testing' ? (
            <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" />
          ) : (
            <PlugZap className="h-[18px] w-[18px]" aria-hidden="true" />
          )}
          测试连接
        </Button>
        <Button
          type="button"
          className="min-h-12 w-full px-3 font-extrabold"
          onClick={submit}
          disabled={!canSubmit}
        >
          {submitLabel}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {test.kind === 'idle' ? (
          <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-container px-3.5 py-1.5 text-[12px] font-extrabold text-on-surface-variant">
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            尚未测试连接
          </span>
        ) : null}
        {test.kind === 'testing' ? (
          <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sky-container px-3.5 py-1.5 text-[12px] font-extrabold text-on-sky-container">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            正在测试连接…
          </span>
        ) : null}
        {test.kind === 'ok' ? (
          <span className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-tertiary-container px-4 py-2 text-[13px] font-extrabold text-on-tertiary-container">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            服务器有响应，可以保存了
          </span>
        ) : null}
        {test.kind === 'fail' ? (
          <span className="inline-flex items-start gap-1.5 rounded-[18px] bg-error-container px-4 py-2.5 text-[13px] font-extrabold text-on-error-container">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {test.message}
          </span>
        ) : null}
      </div>
    </div>
  );
}
