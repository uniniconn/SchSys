'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const links = [
  { href: '/admin/dashboard', label: '任务列表' },
  { href: '/admin/tasks/new', label: '新建任务' },
  { href: '/admin/settings/calendar', label: '节假日日历' },
  { href: '/admin/settings/admins', label: '管理员账号' },
  { href: '/admin/settings/password', label: '修改密码' },
];

export default function AdminNav({ username }: { username: string }) {
  const pathname = usePathname();

  return (
    <header className="nav-blur sticky top-0 z-30 border-b border-line/80 no-print">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
        <Link href="/admin/dashboard" className="group flex items-center">
          <span className="text-[17px] font-bold tracking-[-0.01em] text-ink transition-colors group-hover:text-brand">
            SchSys
          </span>
        </Link>

        <nav className="flex flex-1 flex-wrap items-center gap-0.5 rounded-full bg-white/45 p-1">
          {links.map((link) => {
            const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`rounded-full px-3 py-1.5 text-[14px] font-medium transition-all duration-200 ${
                  active ? 'bg-white text-ink shadow-[0_1px_3px_rgba(16,24,40,0.10)]' : 'text-ink-soft hover:text-ink'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <span className="hidden items-center gap-1.5 text-[14px] text-ink-soft sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" />
            {username}
          </span>
          <form action="/api/admin/auth/logout" method="post">
            <button type="submit" className="btn btn-sm rounded-full px-3">
              退出
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
