import type { ReactNode } from 'react';
import { Switch as Primitive } from 'radix-ui';
import { cn } from '@/lib/utils';

export function Switch({ checked, onChange, disabled, children, label, className }: { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; children?: ReactNode; label?: string; className?: string }) {
  return (
    <label className={cn('inline-flex min-h-11 items-center gap-2 font-semibold', className)}>
      {children}
      <Primitive.Root checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} className="h-7 w-[46px] shrink-0 rounded-full bg-[var(--switch-off)] p-1 disabled:opacity-45 data-[state=checked]:bg-primary">
        <Primitive.Thumb className="block size-5 rounded-full bg-white data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-primary-foreground" />
      </Primitive.Root>
    </label>
  );
}
