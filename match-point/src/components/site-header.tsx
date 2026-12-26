import type { ReactNode } from 'react';
import { Ball } from './app/bits';

/** The top of the pages outside the tournament app, with room for a link on the right. */
export const SiteHeader = ({ children }: { children?: ReactNode }) => (
  <header className="mx-auto flex max-w-[1080px] items-center justify-between gap-3 px-4 pt-[max(14px,env(safe-area-inset-top))] pb-3 sm:px-6">
    {/* A plain link on purpose: it opens the precached page in Flight Mode, while <Link> would ask the server */}
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
    <a href="/" className="inline-flex min-h-11 items-center gap-2.5 text-xl font-extrabold tracking-tight whitespace-nowrap"><span className="size-7 shrink-0 [--ball:#e4ff3a]"><Ball /></span>Tennis Buddy</a>
    {children}
  </header>
);
export const HEADER_LINK = 'inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground';
