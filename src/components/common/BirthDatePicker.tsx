import { useMemo, useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';

// EXPORTS: BirthDatePicker

interface BirthDatePickerProps {
  value: string;
  onChange: (value: string) => void;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** 用「年 / 月 / 日」三个滚轮式下拉代替系统日期弹窗，手机上更好点 */
export default function BirthDatePicker({ value, onChange }: BirthDatePickerProps) {
  const now = useMemo(() => new Date(), []);
  const latestYear = now.getFullYear() - 18;
  const earliestYear = latestYear - 80;

  const initial = value.split('-');
  const [year, setYear] = useState(initial[0] ?? '');
  const [month, setMonth] = useState(initial[1] ?? '');
  const [day, setDay] = useState(initial[2] ?? '');

  const years = useMemo(
    () => Array.from({ length: latestYear - earliestYear + 1 }, (_, i) => latestYear - i),
    [earliestYear, latestYear],
  );

  const dayCount = year && month ? new Date(Number(year), Number(month), 0).getDate() : 31;
  const days = Array.from({ length: dayCount }, (_, i) => i + 1);

  const commit = (nextYear: string, nextMonth: string, nextDay: string) => {
    const safeDay =
      nextYear && nextMonth && nextDay
        ? Math.min(Number(nextDay), new Date(Number(nextYear), Number(nextMonth), 0).getDate())
        : null;
    onChange(
      nextYear && nextMonth && safeDay
        ? `${nextYear}-${nextMonth}-${pad(safeDay)}`
        : '',
    );
  };

  const age = useMemo(() => {
    if (!value) return null;
    const birth = new Date(`${value}T00:00:00`);
    if (Number.isNaN(birth.getTime())) return null;
    let years = now.getFullYear() - birth.getFullYear();
    const beforeBirthday =
      now.getMonth() < birth.getMonth() ||
      (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate());
    if (beforeBirthday) years -= 1;
    return years;
  }, [now, value]);

  const selectClass =
    'h-[52px] w-full appearance-none rounded-[20px] border-[1.5px] border-outline-variant bg-surface-container-lowest px-1.5 pr-7 text-center text-[15px] font-bold text-on-surface outline-none transition-[border-color,box-shadow] focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-primary/20';

  const chevron = (
    <ChevronDown
      className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant"
      aria-hidden="true"
    />
  );

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        <div className="relative">
          <select
            aria-label="出生年份"
            className={selectClass}
            value={year}
            onChange={(event) => {
              setYear(event.target.value);
              commit(event.target.value, month, day);
            }}
          >
            <option value="">年</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y} 年
              </option>
            ))}
          </select>
          {chevron}
        </div>
        <div className="relative">
          <select
            aria-label="出生月份"
            className={selectClass}
            value={month}
            onChange={(event) => {
              setMonth(event.target.value);
              commit(year, event.target.value, day);
            }}
          >
            <option value="">月</option>
            {Array.from({ length: 12 }, (_, i) => pad(i + 1)).map((m) => (
              <option key={m} value={m}>
                {Number(m)} 月
              </option>
            ))}
          </select>
          {chevron}
        </div>
        <div className="relative">
          <select
            aria-label="出生日期"
            className={selectClass}
            value={day}
            onChange={(event) => {
              setDay(event.target.value);
              commit(year, month, event.target.value);
            }}
          >
            <option value="">日</option>
            {days.map((d) => (
              <option key={d} value={pad(d)}>
                {d} 日
              </option>
            ))}
          </select>
          {chevron}
        </div>
      </div>
      <p className="flex items-start gap-1.5 rounded-[16px] bg-surface-container-low px-3 py-2 text-[11px] font-semibold leading-snug text-on-surface-variant">
        <CalendarDays className="mt-px h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span>
          {value ? (
            <>
              已选 {value}
              {age !== null ? ` · ${age} 岁` : ''}
              {age !== null && age < 18 ? '（需满 18 岁）' : ''}
            </>
          ) : (
            '依次选择年、月、日，需年满 18 岁'
          )}
        </span>
      </p>
    </div>
  );
}
