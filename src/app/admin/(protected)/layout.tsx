import type { ReactNode } from 'react';
import AdminNav from './admin-nav';
import { requireAdminPage } from '@/lib/auth';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await requireAdminPage();

  return (
    <div className="min-h-screen">
      <AdminNav username={session.username} />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 pt-2 text-[13px] text-ink-faint no-print sm:px-6">
        SchSys · 仅管理员可登录，填写用户凭专属链接与密码进入
      </footer>
    </div>
  );
}
