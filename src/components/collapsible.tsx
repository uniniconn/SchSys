'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';

/** 可折叠面板：白底大圆角 + 轻投影，标题行可点击展开 */
export default function Collapsible({
  title,
  children,
  defaultOpen = false,
}: {
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-card">
      <button
        type="button"
        className="flex w-full items-center justify-between px-4 py-3 text-left text-[14.5px] font-semibold transition-colors hover:bg-brand-tint"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <span>{title}</span>
        <span className="text-[13px] font-normal text-ink-faint">{open ? '收起' : '展开'}</span>
      </button>
      {open ? <div className="border-t border-line px-4 py-3.5">{children}</div> : null}
    </div>
  );
}
