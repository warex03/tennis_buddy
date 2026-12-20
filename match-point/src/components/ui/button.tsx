import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva('inline-flex items-center justify-center gap-2 rounded-[9px] font-bold disabled:opacity-45', {
  variants: {
    variant: { default: 'bg-muted', primary: 'bg-primary text-primary-foreground', destructive: 'bg-muted text-destructive', ghost: 'bg-transparent font-normal' },
    size: { default: 'min-h-[46px] px-4 py-2', icon: 'size-11 shrink-0 p-0 [&_svg]:size-[25px]' },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

export function Button({ className, variant, size, type = 'button', ...props }: ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
