import type { ReactNode } from 'react';
import { Dialog as Primitive } from 'radix-ui';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

/** A sheet from the bottom on phones, a centred box on larger screens. No transforms, so fixed children stay put. */
export function SheetDialog({ title, onClose, children, tools, wide }: { title: string; onClose: () => void; children: ReactNode; /** Buttons beside Close. */ tools?: ReactNode; wide?: boolean }) {
  return (
    <Primitive.Root open onOpenChange={open => { if (!open) onClose() }}>
      <Primitive.Portal>
        <Primitive.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <Primitive.Content
          tabIndex={-1}
          aria-describedby={undefined}
          onOpenAutoFocus={e => {
            e.preventDefault();
            const el = e.currentTarget as HTMLElement | null;
            const auto = el?.querySelector<HTMLElement>('[data-autofocus]');
            (auto ?? el)?.focus();
          }}
          className={cn('fixed inset-x-0 bottom-0 z-50 max-h-[92dvh] overflow-auto overscroll-contain rounded-t-2xl bg-background p-5 pb-[max(24px,env(safe-area-inset-bottom))] text-foreground outline-none min-[600px]:inset-0 min-[600px]:m-auto min-[600px]:h-fit min-[600px]:rounded-2xl', wide ? 'min-[600px]:w-[min(960px,calc(100%-32px))]' : 'min-[600px]:w-[480px]')}>
          <div className="mb-3.5 flex items-center justify-between gap-3">
            <Primitive.Title className={cn('text-[22px] leading-[1.15] [overflow-wrap:anywhere]', tools && 'flex-1')}>{title}</Primitive.Title>
            {tools}
            <Primitive.Close aria-label="Close" className="-my-1.5 -mr-2.5 grid size-11 shrink-0 place-items-center"><X /></Primitive.Close>
          </div>
          <div className="grid gap-3.5">{children}</div>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
