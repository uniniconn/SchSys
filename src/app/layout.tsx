import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ensureInitialized } from '@/lib/bootstrap';
import './globals.css';

export const metadata: Metadata = {
  title: 'SchSys',
  description: '排班任务发布、意愿收集与自动匹配系统',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // 首次启动自动创建初始管理员（幂等）
  await ensureInitialized();

  return (
    <html lang="zh-CN">
      <body>
        {/* 极光光斑层：固定铺底，不拦截交互 */}
        <div className="aurora-field" aria-hidden />
        <div className="page-shell">{children}</div>
      </body>
    </html>
  );
}
