import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  CircleAlert,
  Crown,
  Heart,
  LockKeyhole,
  PawPrint,
  ShieldCheck,
  Smile,
  UserRound,
} from 'lucide-react';
import AuthShell from '@/components/common/AuthShell';
import BirthDatePicker from '@/components/common/BirthDatePicker';
import LegalDialog from '@/components/legal/LegalDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/auth-context';
import { AGREEMENT_VERSION, type LegalDocumentKey } from '@/lib/legal';
import { homePathFor, type Role } from '@/lib/nav';
import { validateRegister, type RegisterErrors } from '@/lib/rules';
import type { Gender } from '@/lib/types';

const GENDER_LABELS: Record<Gender, string> = {
  male: '男',
  female: '女',
  other: '其他',
};

/** Bold M3 field label: a small tonal icon well keeps the long form friendly to scan. */
function FieldLabel({
  htmlFor,
  tone,
  icon,
  children,
}: {
  htmlFor?: string;
  tone: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${tone}`}
      >
        {icon}
      </span>
      <Label htmlFor={htmlFor}>{children}</Label>
    </div>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="flex items-start gap-1.5 text-xs font-bold leading-relaxed text-error">
      <CircleAlert className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {message}
    </p>
  );
}

function FormSectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-2 pt-0.5">
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-brand-orange" />
      <h2 className="text-[13px] font-extrabold text-on-surface">{children}</h2>
      <span aria-hidden="true" className="h-px flex-1 bg-outline-variant/60" />
    </div>
  );
}

export default function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [gender, setGender] = useState<Gender | ''>('');
  const [birthDate, setBirthDate] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [nickname, setNickname] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [acceptedAgreements, setAcceptedAgreements] = useState(false);
  const [agreementError, setAgreementError] = useState('');
  const [legalDoc, setLegalDoc] = useState<LegalDocumentKey | null>(null);

  if (user) {
    return <Navigate to={user.deletionPending ? '/restore-account' : homePathFor(user.role)} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError('');

    const payload = {
      username,
      gender,
      birthDate,
      password,
      confirmPassword,
      nickname,
      role,
    };
    const clientErrors = validateRegister(payload);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    if (!acceptedAgreements) {
      setAgreementError('请先阅读并同意用户协议和隐私政策');
      return;
    }
    setAgreementError('');

    setSubmitting(true);
    try {
      const result = await register({
        ...payload,
        gender: gender as Gender,
        role: role as Role,
        acceptedAgreements: true,
        agreementVersion: AGREEMENT_VERSION,
      });

      if (result.ok === false) {
        if (result.fieldErrors) setErrors(result.fieldErrors);
        setFormError(result.message ?? '注册失败');
        return;
      }
      toast.success('注册成功，欢迎加入');
      navigate(homePathFor(result.role ?? 'owner'), { replace: true });
    } catch {
      // register 内部通常已转成失败结果；这里兜住意外异常，避免按钮永远停在“创建中”。
      setFormError('注册没有完成，请检查网络后重试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      title="注册"
      description="先选择你的身份，再认识彼此"
      footer={
        <span className="inline-flex flex-wrap items-center justify-center gap-2">
          已经有账户？
          <Link
            to="/login"
            className="tap inline-flex min-h-11 items-center gap-1 rounded-full bg-primary-container px-4 py-2 text-[13px] font-extrabold text-on-primary-container transition-colors hover:bg-primary-container/80"
          >
            去登录
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </span>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <fieldset className="space-y-2.5">
          <legend className="flex items-center gap-2 text-[13px] font-extrabold text-on-surface">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-brand-orange" />
            我的身份
          </legend>
          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                { value: 'owner', title: '主人', hint: '管理团体、发放 puppy 币' },
                { value: 'puppy', title: '小狗', hint: '赚币、兑换、发状态' },
              ] as const
            ).map((option) => {
              const selected = role === option.value;
              const Icon = option.value === 'owner' ? Crown : PawPrint;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setRole(option.value)}
                  aria-pressed={selected}
                  className={`tap relative flex min-h-[96px] flex-col items-start overflow-hidden rounded-[24px] border-2 px-3.5 py-3 text-left transition-colors ${
                    selected
                      ? 'border-primary bg-primary-container text-on-primary-container shadow-[0_4px_0_rgba(62,31,14,0.14)]'
                      : 'border-outline-variant/60 bg-surface-container-low text-on-surface hover:border-primary/40 hover:bg-surface-container'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-9 w-9 items-center justify-center rounded-[14px] ${
                      selected
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container-high text-on-surface-variant'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={2.4} />
                  </span>
                  <span className="mt-2 block text-[15px] font-extrabold leading-none tracking-[-0.02em]">
                    {option.title}
                  </span>
                  <span
                    className={`mt-1.5 block text-[11px] font-medium leading-snug ${
                      selected ? 'text-on-primary-container/80' : 'text-on-surface-variant'
                    }`}
                  >
                    {option.hint}
                  </span>
                  {selected ? (
                    <span
                      aria-hidden="true"
                      className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-on-primary"
                    >
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <FieldError message={errors.role} />
        </fieldset>

        <FormSectionLabel>账户资料</FormSectionLabel>

        <div className="space-y-4">
          <div className="space-y-2">
            <FieldLabel
              htmlFor="username"
              tone="bg-primary-container text-on-primary-container"
              icon={<UserRound className="h-3.5 w-3.5" strokeWidth={2.6} />}
            >
              账户名
            </FieldLabel>
            <Input
              id="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="3–20 位字母、数字或下划线"
              autoComplete="username"
              className="font-semibold"
            />
            <FieldError message={errors.username} />
          </div>

          <div className="space-y-2">
            <FieldLabel
              htmlFor="gender"
              tone="bg-blush-container text-on-blush-container"
              icon={<Heart className="h-3.5 w-3.5" strokeWidth={2.6} />}
            >
              性别
            </FieldLabel>
            <div className="relative">
              <select
                id="gender"
                value={gender}
                onChange={(event) => setGender(event.target.value as Gender)}
                className="h-[52px] w-full appearance-none rounded-[20px] border-[1.5px] border-outline-variant bg-surface-container-lowest px-4 pr-11 text-[15px] font-semibold text-on-surface outline-none transition-[border-color,box-shadow] focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-primary/20"
              >
                <option value="">请选择</option>
                {(Object.keys(GENDER_LABELS) as Gender[]).map((value) => (
                  <option key={value} value={value}>
                    {GENDER_LABELS[value]}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-on-surface-variant"
                aria-hidden="true"
              />
            </div>
            <FieldError message={errors.gender} />
          </div>

          <div className="space-y-2">
            <FieldLabel
              tone="bg-sky-container text-on-sky-container"
              icon={<CalendarDays className="h-3.5 w-3.5" strokeWidth={2.6} />}
            >
              出生日期
            </FieldLabel>
            <BirthDatePicker value={birthDate} onChange={setBirthDate} />
            <FieldError message={errors.birthDate} />
          </div>

          <div className="space-y-2">
            <FieldLabel
              htmlFor="nickname"
              tone="bg-lemon-container text-on-lemon-container"
              icon={<Smile className="h-3.5 w-3.5" strokeWidth={2.6} />}
            >
              昵称
            </FieldLabel>
            <Input
              id="nickname"
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              placeholder="团体里显示的名字，最多 12 个字"
              maxLength={12}
              className="font-semibold"
            />
            <FieldError message={errors.nickname} />
          </div>
        </div>

        <FormSectionLabel>设置密码</FormSectionLabel>

        <div className="space-y-4">
          <div className="space-y-2">
            <FieldLabel
              htmlFor="password"
              tone="bg-secondary-container text-on-secondary-container"
              icon={<LockKeyhole className="h-3.5 w-3.5" strokeWidth={2.6} />}
            >
              密码
            </FieldLabel>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="至少 6 位"
              autoComplete="new-password"
              className="font-semibold"
            />
            <FieldError message={errors.password} />
          </div>

          <div className="space-y-2">
            <FieldLabel
              htmlFor="confirmPassword"
              tone="bg-tertiary-container text-on-tertiary-container"
              icon={<ShieldCheck className="h-3.5 w-3.5" strokeWidth={2.6} />}
            >
              确认密码
            </FieldLabel>
            <Input
              id="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              className="font-semibold"
            />
            <FieldError message={errors.confirmPassword} />
          </div>
        </div>

        <div className="rounded-[24px] border border-outline-variant/55 bg-surface-container-low p-4">
          <label className="flex cursor-pointer items-start gap-3 text-xs font-medium leading-relaxed text-on-surface-variant">
            <input
              type="checkbox"
              checked={acceptedAgreements}
              onChange={(event) => {
                setAcceptedAgreements(event.target.checked);
                if (event.target.checked) setAgreementError('');
              }}
              className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-primary"
            />
            <span>
              我已阅读并同意
              <button
                type="button"
                className="mx-0.5 font-extrabold text-primary underline decoration-2 underline-offset-2"
                onClick={() => setLegalDoc('terms')}
              >
                《用户协议》
              </button>
              和
              <button
                type="button"
                className="mx-0.5 font-extrabold text-primary underline decoration-2 underline-offset-2"
                onClick={() => setLegalDoc('privacy')}
              >
                《隐私政策》
              </button>
            </span>
          </label>
          {agreementError ? (
            <div className="mt-2">
              <FieldError message={agreementError} />
            </div>
          ) : null}
        </div>

        {formError ? (
          <div className="flex items-start gap-2.5 rounded-[22px] bg-error-container px-4 py-3 text-on-error-container">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="text-[13px] font-bold leading-relaxed">{formError}</p>
          </div>
        ) : null}

        <Button type="submit" size="lg" className="w-full font-extrabold" disabled={submitting}>
          {submitting ? '创建中…' : '创建账户'}
          <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
        </Button>
      </form>
      <LegalDialog
        documentKey={legalDoc ?? 'terms'}
        open={legalDoc !== null}
        onOpenChange={(open) => {
          if (!open) setLegalDoc(null);
        }}
      />
    </AuthShell>
  );
}
