import { redirect } from 'next/navigation';
import FillForm from './fill-form';
import { buildRequirementCells, fillLocked, findTaskByToken, hasFillAccess } from '@/lib/fill';
import { formatDateTime } from '@/lib/date-utils';

export const metadata = { title: '填写排班意愿' };

export default async function FillFormPage({ params }: { params: Promise<{ uuid: string }> }) {
  const { uuid } = await params;
  const task = await findTaskByToken(uuid);
  if (!task) redirect(`/fill/${uuid}`);

  if (!(await hasFillAccess(task))) redirect(`/fill/${uuid}`);

  const locked = fillLocked(task);
  const cells = buildRequirementCells(task);
  const totalDays = new Set(cells.map((cell) => cell.date)).size;

  if (cells.length === 0) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <div className="card">
          <h1 className="card-title">{task.name}</h1>
          <p className="text-sm text-danger">
            该任务尚未配置任何有效班次需求（每个班次所需人数均为 0 或未设置），请联系管理员。
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 md:px-6 md:py-8">
      <div className="mb-5 rounded-2xl border border-line bg-white p-5 shadow-card">
        <h1 className="page-title">{task.name}</h1>
        <p className="mt-1.5 text-[14px] text-ink-soft">
          可选日期共 {totalDays} 天（{task.dateStart} ~ {task.dateEnd}）
          {task.minDaysPerPerson ? (
            <>
              　·　每人至少选 <strong className="font-semibold text-brand">{task.minDaysPerPerson}</strong> 天
            </>
          ) : null}
          {task.fillDeadline ? <>　·　填写截止 {formatDateTime(task.fillDeadline)}</> : null}
        </p>
        <p className="hint mt-2">
          默认全部不选，点击日期循环切换「首选 → 次选 → 取消」；无需账号，填写后在管理员确认前用同一姓名重新进入即可修改。
        </p>
      </div>

      <FillForm
        uuid={uuid}
        taskName={task.name}
        description={task.description}
        shifts={task.shifts}
        cells={cells}
        roster={task.roster}
        hasRoster={task.roster.length > 0}
        minDaysPerPerson={task.minDaysPerPerson}
        locked={locked.locked}
        lockedReason={locked.reason}
      />
    </main>
  );
}
