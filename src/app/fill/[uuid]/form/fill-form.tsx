'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

export type FillShift = { id: string; name: string; startTime: string; endTime: string; defaultHeadcount: number; sortOrder: number };
export type FillCell = { date: string; shiftId: string; headcount: number };
export type FillRoster = { id: string; name: string; empNo: string | null; dept: string | null };
type Choice = 'preferred' | 'backup' | 'unavailable';

type CellState = { choice: Choice | null; reason: string };

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const WEEK_HEAD = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

const CHOICE_LABEL: Record<Choice, string> = { preferred: '首选', backup: '次选', unavailable: '无法' };

function weekday(date: string): string {
  return WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? '';
}

function dayNum(date: string): string {
  return date.slice(8, 10);
}

function monthKey(date: string): string {
  return date.slice(0, 7);
}

export default function FillForm({
  uuid,
  taskName,
  description,
  shifts,
  cells,
  roster,
  hasRoster,
  minDaysPerPerson,
  locked,
  lockedReason,
}: {
  uuid: string;
  taskName: string;
  description: string | null;
  shifts: FillShift[];
  cells: FillCell[];
  roster: FillRoster[];
  hasRoster: boolean;
  minDaysPerPerson: number | null;
  locked: boolean;
  lockedReason: string | null;
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [state, setState] = useState<Record<string, CellState>>({});
  const [message, setMessage] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [existingInfo, setExistingInfo] = useState<string | null>(null);
  const [workloadPreference, setWorkloadPreference] = useState<'more' | 'normal' | 'less'>('normal');
  const [maxAssignments, setMaxAssignments] = useState('');
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const [showWorkload, setShowWorkload] = useState(false);
  const undoStack = useRef<Array<Record<string, CellState>>>([]);
  const [undoCount, setUndoCount] = useState(0);

  const storageKey = `sched-fill-${uuid}`;
  const singleShift = shifts.length === 1 ? shifts[0] : null;

  const dates = useMemo(() => {
    const set = new Set(cells.map((cell) => cell.date));
    return [...set].sort();
  }, [cells]);

  const cellMap = useMemo(() => {
    const map = new Map<string, FillCell>();
    for (const cell of cells) map.set(`${cell.date}|${cell.shiftId}`, cell);
    return map;
  }, [cells]);

  const cellKey = (date: string, shiftId: string) => `${date}|${shiftId}`;

  // 恢复本地草稿
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { name?: string; state?: Record<string, CellState> };
      if (parsed.name) setName((current) => current || parsed.name!);
      if (parsed.state) setState((current) => (Object.keys(current).length > 0 ? current : parsed.state!));
    } catch {
      /* 忽略损坏的本地草稿 */
    }
  }, [storageKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({ name, state }));
    } catch {
      /* 忽略写入失败 */
    }
  }, [name, state, storageKey]);

  const pushUndo = useCallback(() => {
    undoStack.current = [...undoStack.current.slice(-9), state];
    setUndoCount(undoStack.current.length);
  }, [state]);

  const undo = () => {
    const previous = undoStack.current.pop();
    if (!previous) return;
    setState(previous);
    setUndoCount(undoStack.current.length);
    setMessage({ kind: 'ok', text: '已撤销上一步' });
  };

  /** 点击循环：未选 → 首选 → 次选 → 未选 */
  const cycle = (date: string, shiftId: string) => {
    if (locked) return;
    setState((current) => {
      const key = cellKey(date, shiftId);
      const prev = current[key]?.choice ?? null;
      const next: Choice | null = prev === null ? 'preferred' : prev === 'preferred' ? 'backup' : null;
      return { ...current, [key]: { choice: next, reason: '' } };
    });
  };

  const setReason = (date: string, shiftId: string, reason: string) => {
    setState((current) => {
      const key = cellKey(date, shiftId);
      const previous = current[key] ?? { choice: null, reason: '' };
      return { ...current, [key]: { ...previous, reason } };
    });
  };

  /** 批量：作用于全部或指定日期区间 */
  const applyRange = (choice: Choice | null, from?: string, to?: string) => {
    if (locked) return;
    const start = from || rangeStart || dates[0];
    const end = to || rangeEnd || dates[dates.length - 1];
    if (!start || !end || start > end) {
      setMessage({ kind: 'error', text: '请选择有效的开始与结束日期' });
      return;
    }
    const targets = cells.filter((cell) => cell.date >= start && cell.date <= end);
    if (targets.length === 0) {
      setMessage({ kind: 'error', text: '所选区间内没有可选日期' });
      return;
    }
    pushUndo();
    setState((current) => {
      const next = { ...current };
      for (const cell of targets) {
        const key = cellKey(cell.date, cell.shiftId);
        next[key] = { choice, reason: choice === 'unavailable' ? current[key]?.reason ?? '' : '' };
      }
      return next;
    });
    setMessage({
      kind: 'ok',
      text: `已把 ${start} ~ ${end} 的 ${targets.length} 个格子设为「${choice ? CHOICE_LABEL[choice] : '未选'}」`,
    });
  };

  const loadExisting = useCallback(
    async (targetName: string) => {
      if (!targetName.trim()) return;
      setLoadingExisting(true);
      setExistingInfo(null);
      try {
        const response = await fetch(`/api/fill/${encodeURIComponent(uuid)}/task?name=${encodeURIComponent(targetName)}`, {
          cache: 'no-store',
        });
        const data = (await response.json()) as {
          ok?: boolean;
          error?: string;
          existing?: {
            name: string;
            updatedAt: string;
            workloadPreference?: string;
            maxAssignments?: number | null;
            selections: Array<{ date: string; shiftId: string; choice: string; reason: string | null }>;
          } | null;
        };
        if (!response.ok || !data.ok) {
          setMessage({ kind: 'error', text: data.error ?? '读取失败，请重新输入密码' });
          return;
        }
        if (!data.existing) {
          setExistingInfo('该姓名还没有提交记录，请选好日期后提交。');
          return;
        }
        const next: Record<string, CellState> = {};
        for (const selection of data.existing.selections) {
          next[cellKey(selection.date, selection.shiftId)] = {
            choice: selection.choice as Choice,
            reason: selection.reason ?? '',
          };
        }
        setState(next);
        setExistingInfo(
          `已载入「${data.existing.name}」上次提交的内容（${new Date(data.existing.updatedAt).toLocaleString()}），修改后再次提交即可覆盖。`,
        );
        if (data.existing.workloadPreference === 'more' || data.existing.workloadPreference === 'less') {
          setWorkloadPreference(data.existing.workloadPreference);
        } else {
          setWorkloadPreference('normal');
        }
        setMaxAssignments(
          data.existing.maxAssignments === null || data.existing.maxAssignments === undefined
            ? ''
            : String(data.existing.maxAssignments),
        );
      } catch {
        setMessage({ kind: 'error', text: '网络错误，无法读取上次填写内容' });
      } finally {
        setLoadingExisting(false);
      }
    },
    [uuid],
  );

  /* ------------------------------ 统计 ------------------------------ */
  const chosenDates = useMemo(() => {
    const set = new Set<string>();
    for (const [key, value] of Object.entries(state)) {
      if (value.choice === 'preferred' || value.choice === 'backup') set.add(key.split('|')[0]);
    }
    return set;
  }, [state]);

  const preferredDays = useMemo(() => {
    const set = new Set<string>();
    for (const [key, value] of Object.entries(state)) {
      if (value.choice === 'preferred') set.add(key.split('|')[0]);
    }
    return set;
  }, [state]);

  const backupDays = useMemo(() => {
    const set = new Set<string>();
    for (const [key, value] of Object.entries(state)) {
      if (value.choice === 'backup') set.add(key.split('|')[0]);
    }
    return set;
  }, [state]);

  const unavailableMissingReason = cells.filter((cell) => {
    const entry = state[cellKey(cell.date, cell.shiftId)];
    return entry?.choice === 'unavailable' && !entry.reason.trim();
  }).length;

  const required = minDaysPerPerson ?? 0;
  const shortfall = Math.max(0, required - chosenDates.size);
  const reached = shortfall === 0;
  const nameSelection = roster.find((entry) => entry.name === name) ?? null;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    if (!name.trim()) {
      setMessage({ kind: 'error', text: '请填写或选择姓名' });
      return;
    }
    if (hasRoster && !nameSelection) {
      setMessage({ kind: 'error', text: '请从管理员上传的名单中选择姓名' });
      return;
    }
    if (chosenDates.size === 0) {
      setMessage({ kind: 'error', text: '请至少选择一天（首选或次选）' });
      return;
    }
    if (!reached) {
      setMessage({
        kind: 'error',
        text: `至少需要选择 ${required} 天（首选+次选合计），当前已选 ${chosenDates.size} 天，还差 ${shortfall} 天`,
      });
      return;
    }
    if (unavailableMissingReason > 0) {
      setMessage({ kind: 'error', text: `有 ${unavailableMissingReason} 处选择“无法”但未填写理由` });
      return;
    }
    if (maxAssignments.trim() !== '') {
      const parsed = Number(maxAssignments);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000) {
        setMessage({ kind: 'error', text: '最多可排班次数应为 0~1000 的整数' });
        return;
      }
    }

    setPending(true);
    try {
      const response = await fetch(`/api/fill/${encodeURIComponent(uuid)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: nameSelection?.name ?? name.trim(),
          workloadPreference,
          maxAssignments: maxAssignments.trim() === '' ? null : Number(maxAssignments),
          selections: Object.entries(state)
            .filter(([, value]) => value.choice)
            .map(([key, value]) => {
              const [date, shiftId] = key.split('|');
              return { date, shiftId, choice: value.choice, reason: value.reason };
            }),
        }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string; redirectTo?: string };
      if (!response.ok || !data.ok) {
        setMessage({ kind: 'error', text: data.error ?? '提交失败，请重试' });
        setPending(false);
        return;
      }
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        /* 忽略 */
      }
      router.replace(data.redirectTo ?? `/fill/${uuid}/success`);
      router.refresh();
    } catch {
      setMessage({ kind: 'error', text: '网络错误，提交失败' });
      setPending(false);
    }
  }

  /* --------------------------- 日历网格数据 --------------------------- */
  // 只渲染任务真正可选的日期，但必须按真实星期对齐：
  // 以第一个可选日期的星期为首偏移，中间缺失的日期补空位（而不是补在月初）。
  const months = useMemo(() => {
    const byMonth = new Map<string, string[]>();
    for (const date of dates) {
      const key = monthKey(date);
      if (!byMonth.has(key)) byMonth.set(key, []);
      byMonth.get(key)!.push(date);
    }
    return [...byMonth.entries()].map(([key, list]) => {
      const [year, month] = key.split('-').map(Number);
      const first = list[0];
      const firstDow = new Date(`${first}T00:00:00Z`).getUTCDay();
      // 周一为一周起点：周日(0) 需要偏移 6
      const offset = (firstDow + 6) % 7;
      const slots: (string | null)[] = Array.from({ length: offset }, () => null);
      let prev: string | null = null;
      for (const date of list) {
        if (prev) {
          const gap = Math.round(
            (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${prev}T00:00:00Z`)) / 86400000,
          );
          for (let i = 1; i < gap; i += 1) slots.push(null);
        }
        slots.push(date);
        prev = date;
      }
      return { key, year, month, offset, slots, dates: list };
    });
  }, [dates]);

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {locked ? <div className="alert alert-info">{lockedReason ?? '当前不可提交'}</div> : null}

      {/* ---------------------------- 姓名 ---------------------------- */}
      <div className="card space-y-2">
        <div className="card-title">1. 你的姓名</div>
        {hasRoster ? (
          <>
            <select
              className="input"
              value={nameSelection?.name ?? ''}
              disabled={locked}
              onChange={(event) => {
                setName(event.target.value);
                if (event.target.value) void loadExisting(event.target.value);
              }}
            >
              <option value="">请选择姓名</option>
              {roster.map((entry) => (
                <option key={entry.id} value={entry.name}>
                  {entry.name}
                  {entry.dept ? `（${entry.dept}）` : ''}
                </option>
              ))}
            </select>
            {loadingExisting ? <p className="hint">正在读取上次填写内容…</p> : null}
            {existingInfo ? <p className="hint text-brand">{existingInfo}</p> : null}
          </>
        ) : (
          <>
            <input
              className="input"
              placeholder="请输入姓名（与管理员名单一致）"
              value={name}
              disabled={locked}
              onChange={(event) => setName(event.target.value)}
              onBlur={(event) => void loadExisting(event.target.value)}
            />
            {loadingExisting ? <p className="hint">正在读取上次填写内容…</p> : null}
            {existingInfo ? <p className="hint text-brand">{existingInfo}</p> : null}
          </>
        )}
      </div>

      {/* ---------------------------- 日期 ---------------------------- */}
      <div className="card space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="card-title">2. 选择日期</div>
          <div className="text-sm">
            已选 <strong className={reached ? 'text-brand' : 'text-danger'}>{chosenDates.size}</strong> 天
            {required > 0 ? (
              <>
                {' '}/ 至少 <strong>{required}</strong> 天
                {!reached ? <span className="text-danger">（还差 {shortfall} 天）</span> : null}
              </>
            ) : null}
          </div>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
          <div
            className={`h-1.5 rounded-full transition-all duration-300 ${reached ? 'bg-brand' : 'bg-danger'}`}
            style={{
              width: `${
                required > 0 ? Math.min(100, Math.round((chosenDates.size / required) * 100)) : chosenDates.size > 0 ? 100 : 0
              }%`,
            }}
          />
        </div>
        <p className="hint">
          默认全部不选。点击日期循环切换：<strong>首选 → 次选 → 取消</strong>。当前首选 {preferredDays.size} 天，次选{' '}
          {backupDays.size} 天。
        </p>

        {/* 批量工具条 */}
        <div className="flex flex-wrap items-end gap-2 rounded-2xl bg-white/50 p-2.5 no-print">
          <label className="text-xs">
            从
            <input
              type="date"
              className="input ml-1 inline-block w-auto"
              value={rangeStart}
              disabled={locked}
              onChange={(event) => setRangeStart(event.target.value)}
            />
          </label>
          <label className="text-xs">
            到
            <input
              type="date"
              className="input ml-1 inline-block w-auto"
              value={rangeEnd}
              disabled={locked}
              onChange={(event) => setRangeEnd(event.target.value)}
            />
          </label>
          <button type="button" className="btn" disabled={locked} onClick={() => applyRange('preferred')}>
            设为首选
          </button>
          <button type="button" className="btn" disabled={locked} onClick={() => applyRange('backup')}>
            设为次选
          </button>
          <button type="button" className="btn" disabled={locked} onClick={() => applyRange(null)}>
            清空区间
          </button>
          <span className="mx-1 h-6 w-px self-center bg-line" />
          <button type="button" className="btn" disabled={locked} onClick={() => applyRange('preferred', dates[0], dates[dates.length - 1])}>
            全部首选
          </button>
          <button type="button" className="btn" disabled={locked} onClick={() => applyRange('backup', dates[0], dates[dates.length - 1])}>
            全部次选
          </button>
          <button type="button" className="btn" disabled={locked || undoCount === 0} onClick={undo}>
            撤销{undoCount > 0 ? `（${undoCount}）` : ''}
          </button>
        </div>

        {/* 日历 */}
        <div className="space-y-5">
          {months.map((month) => (
            <div key={month.key}>
              <div className="mb-1 text-sm font-bold">
                {month.year} 年 {month.month} 月
              </div>
              <div className="grid grid-cols-7 gap-1">
                {WEEK_HEAD.map((head) => (
                  <div key={head} className="whitespace-nowrap text-center text-[13px] font-semibold text-ink-soft">
                    {head}
                  </div>
                ))}
                {month.slots.map((date, slotIndex) => {
                  if (!date) return <div key={`blank-${month.key}-${slotIndex}`} className="min-h-[74px]" />;
                  const dayCells = shifts
                    .map((shift) => cellMap.get(cellKey(date, shift.id)))
                    .filter((cell): cell is FillCell => Boolean(cell));
                  const dayChoices = dayCells.map((cell) => state[cellKey(cell.date, cell.shiftId)]?.choice ?? null);
                  const allPreferred = dayChoices.length > 0 && dayChoices.every((choice) => choice === 'preferred');
                  const allBackup = dayChoices.length > 0 && dayChoices.every((choice) => choice === 'backup');
                  const hasUnavailable = dayChoices.some((choice) => choice === 'unavailable');
                  const headcount = dayCells.reduce((sum, cell) => sum + cell.headcount, 0);

                  return (
                    <div
                      key={date}
                      className={`cal-cell min-h-[74px] rounded-[13px] border p-1.5 ${
                        allPreferred
                          ? 'cal-selected'
                          : allBackup
                            ? 'border-brand/35 bg-brand/12 text-brand-dark'
                            : hasUnavailable
                              ? 'border-danger/30 bg-danger/8 text-ink'
                              : 'border-line bg-white/70 shadow-[0_1px_2px_rgba(76,29,149,0.05)]'
                      }`}
                    >
                      {singleShift ? (
                        <button
                          type="button"
                          className="flex h-full w-full flex-col items-start text-left disabled:cursor-not-allowed"
                          disabled={locked}
                          onClick={() => cycle(date, singleShift.id)}
                          title={`${date} ${weekday(date)} · 需求 ${headcount} 人`}
                        >
                          <span className="text-lg font-bold leading-none">{dayNum(date)}</span>
                          <span className="text-[12.5px] leading-none">{weekday(date)}</span>
                          <span className="mt-auto text-[12.5px] font-semibold leading-none">
                            {allPreferred ? '首选' : allBackup ? '次选' : hasUnavailable ? '无法' : ''}
                          </span>
                        </button>
                      ) : (
                        <div className="flex h-full flex-col gap-1">
                          <div className="flex items-baseline justify-between">
                            <span className="text-base font-bold leading-none">{dayNum(date)}</span>
                            <span className="text-[12.5px] text-ink-soft">{weekday(date)}</span>
                          </div>
                          {dayCells.map((cell) => {
                            const shift = shifts.find((item) => item.id === cell.shiftId);
                            const choice = state[cellKey(cell.date, cell.shiftId)]?.choice ?? null;
                            return (
                              <div key={cell.shiftId} className="space-y-1">
                                <button
                                  type="button"
                                  className={`w-full rounded-lg border px-1.5 py-1 text-[13px] font-medium transition-colors duration-150 ${
                                    choice === 'preferred'
                                      ? 'border-transparent bg-brand text-white'
                                      : choice === 'backup'
                                        ? 'border-brand/30 bg-brand/10 text-brand-dark'
                                        : choice === 'unavailable'
                                          ? 'border-transparent bg-danger text-white'
                                          : 'border-line-strong/70 bg-white text-ink-soft hover:border-brand/40'
                                  }`}
                                  disabled={locked}
                                  onClick={() => cycle(cell.date, cell.shiftId)}
                                >
                                  {shift?.name ?? '班次'} {choice ? `· ${CHOICE_LABEL[choice]}` : ''}
                                </button>
                                {choice === 'unavailable' ? (
                                  <input
                                    className="input"
                                    placeholder="无法的理由（必填）"
                                    value={state[cellKey(cell.date, cell.shiftId)]?.reason ?? ''}
                                    disabled={locked}
                                    onChange={(event) => setReason(cell.date, cell.shiftId, event.target.value)}
                                  />
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {unavailableMissingReason > 0 ? (
          <div className="alert alert-error">有 {unavailableMissingReason} 处标记「无法」但未填写理由，请补充后再提交。</div>
        ) : null}
      </div>

      {/* --------------------------- 工作量偏好 --------------------------- */}
      <div className="card space-y-2">
        <button type="button" className="card-title text-left" onClick={() => setShowWorkload((value) => !value)}>
          3. 工作量偏好{showWorkload ? '（点击收起）' : '（可选，点击展开）'}
        </button>
        {showWorkload ? (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { value: 'more', label: '希望多排' },
                  { value: 'normal', label: '正常' },
                  { value: 'less', label: '希望少排' },
                ] as const
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={`rounded-full border px-4 py-1.5 text-[14px] font-medium transition-all duration-200 ${
                    workloadPreference === item.value
                      ? 'border-transparent bg-brand text-white shadow-btn'
                      : 'border-line-strong bg-white text-ink-soft hover:border-brand/40 hover:text-ink'
                  }`}
                  disabled={locked}
                  onClick={() => setWorkloadPreference(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <label className="block text-sm">
              最多可排班次数（留空表示不限）
              <input
                className="input mt-1"
                inputMode="numeric"
                placeholder="例如 5"
                value={maxAssignments}
                disabled={locked}
                onChange={(event) => setMaxAssignments(event.target.value)}
              />
            </label>
          </div>
        ) : null}
      </div>

      {message ? <div className={`alert ${message.kind === 'error' ? 'alert-error' : 'alert-ok'}`}>{message.text}</div> : null}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={pending || locked || !reached}>
          {pending ? '提交中…' : reached ? '提交排班意愿' : `还需选 ${shortfall} 天`}
        </button>
        <button
          type="button"
          className="btn"
          disabled={pending || locked}
          onClick={() => {
            pushUndo();
            setState({});
            try {
              window.localStorage.removeItem(storageKey);
            } catch {
              /* 忽略 */
            }
            setMessage({ kind: 'ok', text: '已清空所有选择' });
          }}
        >
          清空重填
        </button>
        <span className="hint">提交后仍可在管理员确认前用同一姓名再次进入修改；管理员确认后即锁定。</span>
      </div>
    </form>
  );
}
