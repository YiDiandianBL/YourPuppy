import { createPortal } from 'react-dom';
import { Check, Clock3, PawPrint, RotateCcw, Ticket, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/time';
import type { IRedemption, RedemptionStatus } from '@/lib/types';

// EXPORTS: RedemptionTicket, TicketTearOverlay, TICKET_TEAR_DURATION_MS
// 票券视觉：横向铺满的奶油电影票，右侧窄票根。
// 动画顺序：先完整展示票面，再沿打孔线轻轻撕下票根，最后盖章。

/** 展示商品名 → 撕票 → 盖章 → 停留的总时长。 */
export const TICKET_TEAR_DURATION_MS = 2_200;

const STATUS_TEXT: Record<RedemptionStatus, string> = {
  pending: '待使用',
  used: '已使用',
  cancelled: '已取消',
};

const STATUS_HINT: Record<RedemptionStatus, string> = {
  pending: '等主人确认后，撕下票根',
  used: '票根已经被主人收好啦',
  cancelled: '已取消，puppy 币已经退回',
};

function ticketNo(id: string) {
  return id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase();
}

function StatusMark({ status }: { status: RedemptionStatus }) {
  return (
    <span className={`ticket-card__status ticket-card__status--${status}`}>
      {status === 'pending' ? <Clock3 className="h-3 w-3" aria-hidden="true" /> : null}
      {status === 'used' ? <Check className="h-3 w-3" aria-hidden="true" /> : null}
      {status === 'cancelled' ? <X className="h-3 w-3" aria-hidden="true" /> : null}
      {STATUS_TEXT[status]}
    </span>
  );
}

interface TicketStubProps {
  redemption: IRedemption;
}

/** 右侧窄票根：票号、价格和竖向条形码。 */
function TicketStub({ redemption }: TicketStubProps) {
  return (
    <div className="ticket-card__stub" aria-hidden="true">
      <span className="ticket-card__stub-label">PUPPY 票根</span>
      <span className="ticket-card__stub-no">NO. {ticketNo(redemption.id)}</span>
      <span className="ticket-card__price tabular-nums">
        {redemption.price}
        <small>币</small>
      </span>
      <span className="ticket-card__barcode" />
    </div>
  );
}

interface TicketMetaProps {
  redemption: IRedemption;
  status: RedemptionStatus;
}

function TicketMeta({ redemption, status }: TicketMetaProps) {
  return (
    <dl className="ticket-card__meta">
      <div>
        <dt>小狗</dt>
        <dd>{redemption.puppyNickname}</dd>
      </div>
      <div>
        <dt>主人</dt>
        <dd>{redemption.ownerNickname || '主人'}</dd>
      </div>
      <div>
        <dt>兑换时间</dt>
        <dd>{formatDateTime(redemption.redeemedAt)}</dd>
      </div>
      <div>
        <dt>{status === 'cancelled' ? '取消时间' : '使用时间'}</dt>
        <dd>
          {status === 'cancelled'
            ? redemption.cancelledAt ? formatDateTime(redemption.cancelledAt) : '—'
            : status === 'used'
              ? redemption.usedAt ? formatDateTime(redemption.usedAt) : '—'
              : '等主人确认'}
        </dd>
      </div>
    </dl>
  );
}

interface RedemptionTicketProps {
  redemption: IRedemption;
  role: 'owner' | 'puppy';
  busy?: boolean;
  onUse?: (row: IRedemption) => void;
  onCancel?: (row: IRedemption) => void;
}

export function RedemptionTicket({ redemption, role, busy = false, onUse, onCancel }: RedemptionTicketProps) {
  const status = redemption.status ?? 'used';
  const muted = status !== 'pending';
  return (
    <div className="ticket-shell">
      <article className={`ticket-card ${muted ? 'ticket-card--muted' : ''}`}>
        <div className="ticket-card__main">
          <div className="ticket-card__top">
            <p className="ticket-card__eyebrow">
              <PawPrint className="h-3 w-3" aria-hidden="true" />
              PUPPY TICKET
            </p>
            <StatusMark status={status} />
          </div>

          <h3 className="ticket-card__title">{redemption.itemName}</h3>

          <TicketMeta redemption={redemption} status={status} />

          {status === 'pending' ? <p className="ticket-card__hint">{STATUS_HINT[status]}</p> : null}
          {status === 'used' ? <PawPrint className="ticket-card__stamp" aria-hidden="true" /> : null}
          {status === 'used' ? null : <PawPrint className="ticket-card__watermark" aria-hidden="true" />}
        </div>

        <TicketStub redemption={redemption} />
      </article>

      {role === 'owner' && status === 'pending' ? (
        <div className="ticket-card__actions">
          <Button
            size="sm"
            className="h-11 flex-1 rounded-full text-[13px] font-extrabold shadow-[0_3px_0_rgba(62,31,14,0.14)]"
            disabled={busy}
            onClick={() => onUse?.(redemption)}
          >
            <Ticket className="mr-0.5 h-3.5 w-3.5" aria-hidden="true" />
            {busy ? '处理中…' : '确认使用'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-11 flex-1 rounded-full border-outline-variant bg-surface-container-lowest text-[13px] font-extrabold text-on-surface-variant hover:bg-surface-container-high"
            disabled={busy}
            onClick={() => onCancel?.(redemption)}
          >
            <RotateCcw className="mr-0.5 h-3.5 w-3.5" aria-hidden="true" />
            取消并退币
          </Button>
        </div>
      ) : null}
    </div>
  );
}

interface TicketTearOverlayProps {
  redemption: IRedemption;
  onDone: () => void;
}

/** 先静置展示完整票面，再沿打孔线撕下票根，最后按上小狗爪印。 */
export function TicketTearOverlay({ redemption, onDone }: TicketTearOverlayProps) {
  const reduced = typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`ticket-tear fixed inset-0 z-[80] grid place-items-center bg-inverse-surface/75 px-5 ${
        reduced ? 'ticket-tear--reduced' : ''
      }`}
      role="status"
      aria-live="polite"
      onClick={onDone}
    >
      <div className="ticket-tear__stage">
        <div className="ticket-tear__face">
          <div className="ticket-tear__ticket ticket-card">
            <div className="ticket-card__main">
              <div className="ticket-card__top">
                <p className="ticket-card__eyebrow">
                  <PawPrint className="h-3 w-3" aria-hidden="true" />
                  PUPPY TICKET
                </p>
                <span className="ticket-card__status ticket-card__status--pending">
                  <Clock3 className="h-3 w-3" aria-hidden="true" />
                  待使用
                </span>
              </div>
              <h3 className="ticket-card__title ticket-tear__title">{redemption.itemName}</h3>
              <TicketMeta redemption={redemption} status="pending" />
              <p className="ticket-card__hint">确认后这张奖励就生效啦</p>
            </div>

            <div className="ticket-tear__stub">
              <TicketStub redemption={redemption} />
            </div>
          </div>

          <div className="ticket-tear__stamp" aria-hidden="true">
            <PawPrint className="ticket-tear__paw" />
          </div>
        </div>

        <p className="ticket-tear__hint">记住这行名字，马上撕票根</p>
        <p className="ticket-tear__skip">轻触任意位置跳过</p>
      </div>
    </div>,
    document.body,
  );
}
