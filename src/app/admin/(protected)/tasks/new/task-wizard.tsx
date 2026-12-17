'use client';

import { useActionState, useEffect, useMemo, useState } from 'react';
import { createTaskAction, type ActionState } from '../../task-actions';
import {
  MAX_DRAFT_AREAS_PER_GROUP,
  MAX_DRAFT_DAYS,
  MAX_DRAFT_GROUPS,
  dayKind,
  generateRequirements,
  normalizeDraft,
  workdayAndEveDates,
  type DraftGroup,
} from '@/lib/task-draft';
import type { CalendarEntry } from '@/lib/calendar-api';

const DRAFT_KEY = 'sched-task-draft-v2';
const WEEK_HEAD = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

type DraftShape = {
  name: string;
  description: string;
  selectedDates: string[];
  timeStart: string;
  timeEnd: string;
  groups: DraftGroup[];
  minDaysPerPerson: string;
  fillDeadline: string;
  fillPassword: string;
};

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function randomPassword(): string {
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  for (const byte of bytes) out += alphabet[byte % alphabet.length];
  return out;
}

function monthMatrix(year: number, month: number): Array<Array<string | null>> {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7; // 周一起始
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: Array<string | null> = [];
  for (let i = 0; i < offset; i += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(`${year}-${pad(month)}-${pad(day)}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: Array<Array<string | null>> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

const emptyGroup = (index: number): DraftGroup => ({
  name: `区域组 ${index}`,
  headcount: 1,
  areas: [`区域 ${index}-1`],
});

export default function TaskWizard() {
  const now = new Date();
  const [actionState, formAction, isPending] = useActionState<ActionState, FormData>(createTaskAction, {});

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [groups, setGroups] = useState<DraftGroup[]>([emptyGroup(1)]);
  const [minDays, setMinDays] = useState('');
  const [timeStart, setTimeStart] = useState('');
  const [timeEnd, setTimeEnd] = useState('');
  const [fillDeadline, setFillDeadline] = useState('');
  const [fillPassword, setFillPassword] = useState('');
  const [entries, setEntries] = useState<CalendarEntry[]>([]);
  const [calendarLoading, setCalendarLoading] = useState(true);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });

  /* ---------------------------- 草稿恢复 ---------------------------- */
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<DraftShape>;
      if (parsed.name) setName(parsed.name);
      if (Array.isArray(parsed.selectedDates)) setSelected(new Set(parsed.selectedDates));
      if (Array.isArray(parsed.groups) && parsed.groups.length > 0) setGroups(parsed.groups);
      if (parsed.minDaysPerPerson) setMinDays(parsed.minDaysPerPerson);
      if (parsed.timeStart) setTimeStart(parsed.timeStart);
      if (parsed.timeEnd) setTimeEnd(parsed.timeEnd);
      if (parsed.fillDeadline) setFillDeadline(parsed.fillDeadline);
    } catch {
      /* 忽略损坏草稿 */
    }
  }, []);

  const draftPayload: DraftShape = useMemo(
    () => ({
      name,
      description: '',
      selectedDates: [...selected].sort(),
      timeStart,
      timeEnd,
      groups,
      minDaysPerPerson: minDays,
      fillDeadline,
      fillPassword,
    }),
    [name, selected, timeStart, timeEnd, groups, minDays, fillDeadline, fillPassword],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draftPayload));
    } catch {
      /* 忽略 */
    }
  }, [draftPayload]);

  /* ---------------------------- 日历数据 ---------------------------- */
  useEffect(() => {
    let alive = true;
    const years = [...new Set([cursor.year, cursor.year + 1, cursor.year - 1])].filter((year) => year >= 2000 && year <= 2100);
    setCalendarLoading(true);
    fetch(`/api/admin/calendar?years=${years.join(',')}`, { cache: 'no-store' })
      .then((response) => response.json())
      .then((data: { ok?: boolean; years?: Array<{ entries: CalendarEntry[] }>; error?: string }) => {
        if (!alive) return;
        if (!data.ok || !Array.isArray(data.years)) {
          setCalendarError(data.error ?? '节假日日历获取失败，仍可手动选择日期');
          return;
        }
        const merged = new Map<string, CalendarEntry>();
        for (const year of data.years) for (const entry of year.entries ?? []) merged.set(entry.date, entry);
        setEntries([...merged.values()]);
        setCalendarError(null);
      })
      .catch(() => {
        if (alive) setCalendarError('节假日日历获取失败，仍可手动选择日期');
      })
      .finally(() => {
        if (alive) setCalendarLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [cursor.year]);

  /* ---------------------------- 日期操作 ---------------------------- */
  const toggleDate = (date: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  };

  const monthRange = () => {
    const last = new Date(Date.UTC(cursor.year, cursor.month, 0)).getUTCDate();
    return { start: `${cursor.year}-${pad(cursor.month)}-01`, end: `${cursor.year}-${pad(cursor.month)}-${pad(last)}` };
  };

  const pickWorkdays = () => {
    const { start, end } = monthRange();
    const picked = workdayAndEveDates(start, end, entries, [0, 6]);
    setSelected((current) => new Set([...current, ...picked]));
  };

  const clearMonth = () => {
    const { start, end } = monthRange();
    setSelected((current) => {
      const next = new Set(current);
      for (const date of [...next]) if (date >= start && date <= end) next.delete(date);
      return next;
    });
  };

  /* ---------------------------- 预览与校验 ---------------------------- */
  const normalizedInput = useMemo(
    () => ({
      ...draftPayload,
      minDaysPerPerson: minDays === '' ? null : Number(minDays),
    }),
    [draftPayload, minDays],
  );

  const formErrors = useMemo(() => normalizeDraft(normalizedInput).errors, [normalizedInput]);

  const preview = useMemo(() => generateRequirements(normalizeDraft(normalizedInput).draft), [normalizedInput]);

  const totalAreas = groups.reduce((sum, group) => sum + group.areas.length, 0);
  const perDay = groups.reduce((sum, group) => sum + Math.max(0, Number(group.headcount) || 0), 0);
  const sortedSelected = [...selected].sort();

  /* ---------------------------- 区域组编辑 ---------------------------- */
  const updateGroup = (index: number, patch: Partial<DraftGroup>) => {
    setGroups((current) => current.map((group, i) => (i === index ? { ...group, ...patch } : group)));
  };

  const updateArea = (groupIndex: number, areaIndex: number, value: string) => {
    setGroups((current) =>
      current.map((group, i) =>
        i === groupIndex ? { ...group, areas: group.areas.map((area, j) => (j === areaIndex ? value : area)) } : group,
      ),
    );
  };

  const addArea = (groupIndex: number) => {
    setGroups((current) =>
      current.map((group, i) =>
        i === groupIndex && group.areas.length < MAX_DRAFT_AREAS_PER_GROUP
          ? { ...group, areas: [...group.areas, `区域 ${group.areas.length + 1}`] }
          : group,
      ),
    );
  };

  const removeArea = (groupIndex: number, areaIndex: number) => {
    setGroups((current) =>
      current.map((group, i) =>
        i === groupIndex && group.areas.length > 1
          ? { ...group, areas: group.areas.filter((_, j) => j !== areaIndex) }
          : group,
      ),
    );
  };

  const addGroup = () => {
    if (groups.length >= MAX_DRAFT_GROUPS) return;
    setGroups((current) => [...current, emptyGroup(current.length + 1)]);
  };

  const removeGroup = (index: number) => {
    if (groups.length <= 1) return;
    setGroups((current) => current.filter((_, i) => i !== index));
  };

  const steps = [
    { id: 1 as const, title: '选择日期', hint: '在日历上点击选择需要排班的日期' },
    { id: 2 as const, title: '配置区域组', hint: '一天一人负责一个组，组内区域自动归属' },
    { id: 3 as const, title: '填写规则', hint: '最少天数、时段与填写密码' },
  ];

  return (
    <form action={formAction} className="space-y-5 pb-24">
      <input
        type="hidden"
        name="draft"
        value={JSON.stringify({
          ...draftPayload,
          minDaysPerPerson: minDays === '' ? null : Number(minDays),
          weekend: [0, 6],
          calendar: { useApi: true },
        })}
      />

      {/* 步骤条 */}
      <div className="flex flex-wrap gap-1 rounded-2xl bg-white/45 p-1.5 backdrop-blur-sm">
        {steps.map((item) => {
          const active = step === item.id;
          const done = step > item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`flex flex-1 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left transition-all duration-200 ${
                active ? 'bg-white shadow-[0_1px_3px_rgba(16,24,40,0.10)]' : 'hover:bg-white/60'
              }`}
              onClick={() => setStep(item.id)}
            >
              <span
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[13.5px] font-semibold ${
                  active ? 'bg-brand text-white' : done ? 'bg-brand/12 text-brand-dark' : 'bg-white text-ink-soft'
                }`}
              >
                {done ? '✓' : item.id}
              </span>
              <span className="min-w-0">
                <span className={`block truncate text-[14.5px] font-semibold ${active ? 'text-ink' : 'text-ink'}`}>
                  {item.title}
                </span>
                <span className="block truncate text-[13px] text-ink-soft">{item.hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* ------------------------------ 第 1 步：日历 ------------------------------ */}
      {step === 1 ? (
        <div className="card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn h-9 w-9 rounded-full px-0 text-[16px] leading-none"
                aria-label="上个月"
                onClick={() => setCursor((c) => (c.month === 1 ? { year: c.year - 1, month: 12 } : { ...c, month: c.month - 1 }))}
              >
                ‹
              </button>
              <div className="min-w-[112px] text-center text-[17px] font-semibold">
                {cursor.year} 年 {cursor.month} 月
              </div>
              <button
                type="button"
                className="btn h-9 w-9 rounded-full px-0 text-[16px] leading-none"
                aria-label="下个月"
                onClick={() => setCursor((c) => (c.month === 12 ? { year: c.year + 1, month: 1 } : { ...c, month: c.month + 1 }))}
              >
                ›
              </button>
              <button type="button" className="btn btn-sm rounded-full" onClick={() => setCursor({ year: now.getFullYear(), month: now.getMonth() + 1 })}>
                今天
              </button>
            </div>
            <div className="flex items-center gap-2 rounded-full bg-brand-tint px-3 py-1.5 text-[14px] text-ink-soft">
              已选
              <span className="min-w-[1.5rem] rounded-full bg-brand px-2 py-0.5 text-center text-[14px] font-semibold text-white">
                {selected.size}
              </span>
              天
              {selected.size > MAX_DRAFT_DAYS ? <span className="text-danger">（上限 {MAX_DRAFT_DAYS} 天）</span> : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-primary" onClick={pickWorkdays}>
              一键选择「工作日 + 前一天」
            </button>
            <button type="button" className="btn" onClick={clearMonth}>
              清空本月
            </button>
            <button type="button" className="btn" onClick={() => setSelected(new Set())}>
              全部清空
            </button>
            {calendarLoading ? <span className="hint">正在获取法定节假日…</span> : null}
            {calendarError ? <span className="hint text-danger">{calendarError}</span> : null}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {WEEK_HEAD.map((head) => (
              <div key={head} className="py-1 pb-2 text-center text-[13px] font-semibold text-ink-soft whitespace-nowrap">
                {head}
              </div>
            ))}
            {monthMatrix(cursor.year, cursor.month)
              .flat()
              .map((date, index) => {
                if (!date) return <div key={`empty-${index}`} className="min-h-[68px]" />;
                const active = selected.has(date);
                const kind = dayKind(date, entries, [0, 6]);
                const isToday = date === todayIso();
                const marker = kind === 'holiday' ? '休' : kind === 'workday' ? '班' : kind === 'weekend' ? '周末' : '';
                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => toggleDate(date)}
                    className={`cal-cell flex min-h-[68px] flex-col rounded-[13px] border p-2 text-left ${
                      active
                        ? 'cal-selected'
                        : 'border-line bg-white/70 shadow-[0_1px_2px_rgba(76,29,149,0.05)] hover:border-brand/35 hover:bg-brand-tint'
                    } ${isToday && !active ? 'ring-2 ring-brand/35' : ''}`}
                    title={`${date}${marker ? ` · ${marker}` : ''}`}
                  >
                    <div className="flex w-full items-start justify-between gap-1">
                      <span
                        className={`text-[16px] font-semibold leading-none ${
                          active ? 'text-white' : isToday ? 'text-brand' : 'text-ink'
                        }`}
                      >
                        {date.slice(8, 10)}
                      </span>
                      {marker ? (
                        <span
                          className={`text-[12px] font-semibold leading-none ${
                            active ? 'text-white' : kind === 'holiday' ? 'text-danger' : 'text-ink-faint'
                          }`}
                        >
                          {marker}
                        </span>
                      ) : null}
                    </div>
                    <div
                      className={`mt-auto w-full text-[12px] leading-none ${
                        active ? 'font-medium text-white' : 'text-ink-faint'
                      }`}
                    >
                      需 {perDay} 人
                    </div>
                  </button>
                );
              })}
          </div>

          <p className="hint">
            「工作日 + 前一天」= 所有法定工作日（含调休补班）∪ 每个工作日的前一天；周六通常不选，周日会被选中（周一的前一天）。
            可在此基础上手动点击增减。
          </p>
        </div>
      ) : null}

      {/* ------------------------------ 第 2 步：区域组 ------------------------------ */}
      {step === 2 ? (
        <div className="space-y-3">
          <div className="card space-y-2">
            <div className="card-title">
              区域组（共 {groups.length} 组 / {totalAreas} 个区域）
            </div>
            <p className="hint">
              每个填写者在一天内只分配一个区域组；生成排班表时，该组内所有区域自动归属到这个人。组内「需要人数」表示这一天该组要几个人，每人都会负责组内全部区域。
            </p>
            <p className="text-sm">
              合计每天需求：<strong>{perDay}</strong> 人　
              {selected.size > 0 ? <>× {selected.size} 天 = 约 {perDay * selected.size} 人次</> : '尚未选择日期'}
            </p>
          </div>

          {groups.map((group, groupIndex) => (
            <div key={groupIndex} className="card space-y-2">
              <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_150px_auto]">
                <label className="block text-sm">
                  组名
                  <input
                    className="input mt-1"
                    value={group.name}
                    onChange={(event) => updateGroup(groupIndex, { name: event.target.value })}
                    placeholder="例如 教学楼 A"
                  />
                </label>
                <label className="block text-sm">
                  每天需要人数
                  <input
                    className="input mt-1"
                    inputMode="numeric"
                    value={group.headcount}
                    onChange={(event) => updateGroup(groupIndex, { headcount: Number(event.target.value) || 0 })}
                  />
                </label>
                <button type="button" className="btn" onClick={() => removeGroup(groupIndex)} disabled={groups.length <= 1}>
                  删除该组
                </button>
              </div>

              <div className="space-y-1">
                {group.areas.map((area, areaIndex) => (
                  <div key={areaIndex} className="flex items-center gap-2">
                    <span className="hint w-6 shrink-0 text-right">{areaIndex + 1}.</span>
                    <input
                      className="input"
                      value={area}
                      onChange={(event) => updateArea(groupIndex, areaIndex, event.target.value)}
                      placeholder="区域名称，例如 A 区"
                    />
                    <button
                      type="button"
                      className="btn shrink-0"
                      onClick={() => removeArea(groupIndex, areaIndex)}
                      disabled={group.areas.length <= 1}
                    >
                      删除
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn"
                  onClick={() => addArea(groupIndex)}
                  disabled={group.areas.length >= MAX_DRAFT_AREAS_PER_GROUP}
                >
                  + 添加区域
                </button>
              </div>
            </div>
          ))}

          <button type="button" className="btn btn-primary" onClick={addGroup} disabled={groups.length >= MAX_DRAFT_GROUPS}>
            + 添加区域组
          </button>
        </div>
      ) : null}

      {/* ------------------------------ 第 3 步：规则 ------------------------------ */}
      {step === 3 ? (
        <div className="space-y-3">
          <div className="card space-y-3">
            <div className="card-title">基本信息</div>
            <label className="block text-sm">
              任务名称 *
              <input
                className="input mt-1"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="例如 十一月晚自习值班"
              />
            </label>
            <div className="flex flex-wrap gap-3">
              <label className="text-sm">
                时段开始（可留空 = 全天）
                <input type="time" className="input mt-1" value={timeStart} onChange={(event) => setTimeStart(event.target.value)} />
              </label>
              <label className="text-sm">
                时段结束
                <input type="time" className="input mt-1" value={timeEnd} onChange={(event) => setTimeEnd(event.target.value)} />
              </label>
              <label className="text-sm">
                填写截止时间
                <input
                  type="datetime-local"
                  className="input mt-1"
                  value={fillDeadline}
                  onChange={(event) => setFillDeadline(event.target.value)}
                />
              </label>
            </div>
          </div>

          <div className="card space-y-2">
            <div className="card-title">每个填写者最少可选天数</div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm">
                最少天数
                <input
                  className="input mt-1 w-32"
                  inputMode="numeric"
                  placeholder="不限"
                  value={minDays}
                  onChange={(event) => setMinDays(event.target.value)}
                />
              </label>
              <span className="hint">
                首选 + 次选合计达到该天数才能提交；留空表示不限制。可选日期共 {selected.size} 天。
              </span>
            </div>
          </div>

          <div className="card space-y-2">
            <div className="card-title">填写密码</div>
            <div className="flex flex-wrap items-end gap-2">
              <input
                className="input min-w-[220px] flex-1"
                value={fillPassword}
                onChange={(event) => setFillPassword(event.target.value)}
                placeholder="至少 4 位；留空由系统自动生成"
              />
              <button type="button" className="btn" onClick={() => setFillPassword(randomPassword())}>
                随机生成
              </button>
            </div>
            <p className="hint">留空时会在创建后自动生成，可在任务详情页「填写链接与密码」中重置查看。</p>
          </div>

          <div className="card space-y-2">
            <div className="card-title">创建前确认</div>
            <table>
              <tbody>
                <tr>
                  <th>选中日期</th>
                  <td>
                    {selected.size} 天
                    {sortedSelected.length > 0 ? `（${sortedSelected[0]} ~ ${sortedSelected[sortedSelected.length - 1]}）` : ''}
                  </td>
                </tr>
                <tr>
                  <th>区域组</th>
                  <td>
                    {groups.length} 组 / {totalAreas} 个区域：
                    {groups.map((group) => `${group.name}（${group.headcount} 人）`).join('、')}
                  </td>
                </tr>
                <tr>
                  <th>每天需求</th>
                  <td>{perDay} 人</td>
                </tr>
                <tr>
                  <th>最少天数</th>
                  <td>{minDays === '' ? '不限' : `${minDays} 天`}</td>
                </tr>
                <tr>
                  <th>时段</th>
                  <td>{timeStart && timeEnd ? `${timeStart} - ${timeEnd}` : '全天（不显示时间）'}</td>
                </tr>
              </tbody>
            </table>
            {preview.summary.totalRequired > 0 ? (
              <p className="hint">
                预计生成 {preview.summary.totalRequired} 人次需求（{preview.summary.dates} 天 × {totalAreas} 个区域 × 组人数）。
              </p>
            ) : null}
          </div>

          {formErrors.length > 0 ? (
            <div className="alert alert-error">
              <div className="font-bold">还有 {formErrors.length} 项需要处理：</div>
              <ul className="mt-1 list-inside list-disc text-sm">
                {formErrors.slice(0, 6).map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {actionState.error ? <div className="alert alert-error">{actionState.error}</div> : null}
        </div>
      ) : null}

      {/* 底部操作 */}
      <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-2.5 rounded-2xl border border-line bg-white/95 px-3 py-2.5 shadow-pop backdrop-blur-xl">
        <button type="button" className="btn" disabled={step === 1} onClick={() => setStep((s) => (s === 3 ? 2 : 1))}>
          上一步
        </button>
        {step < 3 ? (
          <button type="button" className="btn btn-primary" onClick={() => setStep((s) => (s === 1 ? 2 : 3))}>
            下一步
          </button>
        ) : (
          <button type="submit" className="btn btn-primary" disabled={isPending || formErrors.length > 0}>
            {isPending ? '创建中…' : '创建任务'}
          </button>
        )}
        <span className="hint ml-auto">
          已选 {selected.size} 天 · {groups.length} 个区域组 · 每天 {perDay} 人
        </span>
      </div>
    </form>
  );
}
