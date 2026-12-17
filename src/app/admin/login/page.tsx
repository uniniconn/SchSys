import Link from 'next/link';
import { redirect } from 'next/navigation';
import LoginForm from './login-form';
import { getAdminSession } from '@/lib/session';

export const metadata = { title: '管理员登录 - SchSys' };

export default async function AdminLoginPage() {
  const session = await getAdminSession();
  if (session) redirect('/admin/dashboard');

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-12">
      {/* 顶部柔光，模拟 Apple 产品页的环境光 */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(60%_100%_at_50%_0%,rgba(168,85,247,0.18),rgba(244,114,182,0.10)_45%,rgba(255,255,255,0)_75%)]"
      />

      <div className="relative w-full max-w-[420px]">
        <div className="mb-8 text-center">
          <h1 className="gradient-text text-[38px] font-bold leading-none tracking-[-0.02em]">SchSys</h1>
          <p className="mt-3 text-[15px] text-ink-soft">管理员登录</p>
        </div>

        <div className="card p-6 sm:p-7">
          <LoginForm />
          <p className="hint mt-5 border-t border-line pt-4">
            仅管理员可登录，填写用户无需账号；填写排班意愿请使用管理员发放的专属链接。
          </p>
          <p className="hint mt-2">
            忘记密码？请联系其他管理员在「管理员账号管理」中重置，或在服务器执行{' '}
            <code>npm run db:seed</code>。
          </p>
        </div>

        <p className="mt-6 text-center text-[14px]">
          <Link href="/fill" className="text-ink-soft hover:text-brand">
            我有填写链接 →
          </Link>
        </p>
      </div>
    </main>
  );
}
