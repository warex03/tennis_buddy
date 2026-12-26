import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

const box = 'h-[46px] w-full min-w-0 rounded-lg border-[1.5px] bg-background px-2.5 text-base';

/** A caption above one control. `group` is for several buttons, where a <label> would press the first one. */
export function Field({ label, children, className, group }: { label: string; children: ReactNode; className?: string; group?: boolean }) {
  const Tag = group ? 'div' : 'label';
  return <Tag className={cn('grid min-w-0 content-start gap-[5px] text-[15px]', className)}><span className="font-semibold">{label}</span>{children}</Tag>;
}
export const Input = ({ className, autoFocus, ...props }: ComponentProps<'input'>) => <input autoComplete="off" autoFocus={autoFocus} data-autofocus={autoFocus || undefined} className={cn(box, className)} {...props} />;
export const Select = ({ className, ...props }: ComponentProps<'select'>) => <select className={cn(box, className)} {...props} />;

export interface Option<T> { value: T; label: ReactNode; disabled?: boolean }
export function Segmented<T extends string | number>({ label, options, value, onChange, className, disabled, columns }: { label: string; options: Option<T>[]; value: T | null; onChange: (v: T) => void; className?: string; disabled?: boolean; columns?: 2 }) {
  const grid = columns === 2
    ? 'grid grid-cols-2 min-[460px]:grid-flow-col min-[460px]:grid-cols-none min-[460px]:auto-cols-fr'
    : 'grid grid-flow-col auto-cols-fr';
  return (
    <div role="group" aria-label={label} className={cn(grid, 'overflow-hidden rounded-[9px] border-[1.5px]', className)}>
      {options.map((o, idx) => (
        <button key={String(o.value)} type="button" aria-pressed={value === o.value} disabled={disabled || o.disabled} onClick={() => onChange(o.value)}
          className={cn(
            'min-h-11 px-2.5 py-1 text-center leading-[1.1] focus-visible:-outline-offset-4 disabled:opacity-45 aria-pressed:bg-primary aria-pressed:font-bold aria-pressed:text-primary-foreground',
            columns === 2
              ? cn(idx % 2 === 1 && 'border-l-[1.5px]', idx >= 2 && 'border-t-[1.5px] min-[460px]:border-t-0', idx > 0 && 'min-[460px]:border-l-[1.5px]')
              : idx > 0 && 'border-l-[1.5px]',
          )}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ label, value, min, max, onChange, step = 1, unit = '' }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; step?: number; unit?: string }) {
  const b = 'h-11 w-11 shrink-0 text-[23px] leading-none disabled:opacity-45', by = step === 1 ? 'one' : step;
  return (
    <div className="flex items-center justify-between rounded-[9px] border-[1.5px]">
      <button type="button" className={b} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))} aria-label={`${label}, ${by} less`}>−</button>
      <output className="num text-[28px] leading-none font-extrabold">{value}{unit}</output>
      <button type="button" className={b} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))} aria-label={`${label}, ${by} more`}>+</button>
    </div>
  );
}
