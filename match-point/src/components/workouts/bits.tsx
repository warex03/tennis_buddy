import type { ComponentProps } from 'react';
import type { WorkoutSettings } from '@/domain/workouts';
import { cn } from '@/lib/utils';

export const H2 = 'text-[clamp(26px,4.4vw,38px)] leading-[1.08] font-extrabold tracking-tight';

/** Where the 3D files are. The folder is cached forever, so changed files need a new number here and in next.config.ts. */
export const FILES = '/exercises-3d/v1';

/** A choice to press. `court` is for the blue panel, whose colours are the same in light and dark. */
export function Chip({ on, court, className, ...props }: ComponentProps<'button'> & { on: boolean; court?: boolean }) {
  return (
    <button type="button" aria-pressed={on} {...props} className={cn(
      'min-h-11 rounded-full border-[1.5px] px-4 text-[15px] leading-tight font-semibold disabled:opacity-45',
      court ? 'border-white/45 aria-pressed:border-[#e4ff3a] aria-pressed:bg-[#e4ff3a] aria-pressed:text-[#0b0f14]' : 'aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground',
      className)} />
  );
}

const COLUMNS = 8, ROWS = 5;
/** One exercise out of the sheet with all pictures. A plain tile until it is known which figure to show. */
export const Picture = ({ index, figure, className }: { index: number; figure: WorkoutSettings['figure'] | null; className?: string }) => (
  <span aria-hidden className={cn('block aspect-[4/3] bg-[#2468ad]', className)} style={figure ? {
    backgroundImage: `url(${FILES}/b/pictures-${figure}.jpg)`, backgroundSize: `${COLUMNS * 100}% ${ROWS * 100}%`,
    backgroundPosition: `${index % COLUMNS / (COLUMNS - 1) * 100}% ${Math.floor(index / COLUMNS) / (ROWS - 1) * 100}%`,
  } : undefined} />
);
