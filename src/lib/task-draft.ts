import { diffDays, isDateString, isTimeString } from './date-utils.ts';
import type { CalendarEntry } from './calendar-api.ts';
import { buildCalendarIndex, isWorkday, weekdayOf } from './schedule-rules.ts';

/**
 * 创建任务时的“草稿”结构（v2：日期直选 + 区域组）
 *
 * 新模型的三个步骤：
 *   1. selectedDates：在一张大日历上直接点选需要排班的日期（精确到天）
 *   2. groups：自定义区域组，组内可含多个区域；一天一人只负责一个组，组内所有区域自动归属该人
 *   3. minDaysPerPerson：每个填写者至少要选多少天（首选 + 次选合计）
 *
 * 时段（timeStart/timeEnd）可留空；留空表示全天，导出时不显示时间列。
 */

export type DraftGroup = {
  /** 区域组名称，例如「教学楼 A」 */
  name: string;
  /** 该组每天需要几人（每人负责组内全部区域） */
  headcount: number;
  /** 组内区域名称列表 */
  areas: string[];
};

export type TaskDraft = {
  name: string;
  description: string;
  /** 直接选中的日期（yyyy-MM-dd，升序去重） */
  selectedDates: string[];
  /** 由 selectedDates 推导的最小/最大日期，仅用于存储与日历展示 */
  dateStart: string;
  dateEnd: string;
  /** 时段，可留空表示全天 */
  timeStart: string;
  timeEnd: string;
  groups: DraftGroup[];
  /** 每个填写者最少需选择的日期数（首选+次选合计），null 表示不限 */
  minDaysPerPerson: number | null;
  fillDeadline: string;
  fillPassword: string;
  weekend: number[];
  calendar?: {
    useApi: boolean;
    manualEntries?: CalendarEntry[];
  };
};

export type RequirementRow = {
  date: string;
  groupIndex: number;
  areaIndex: number;
  headcount: number;
};

export type DraftSummary = {
  dates: number;
  groups: number;
  areas: number;
  totalRequired: number;
};

export const MAX_DRAFT_DAYS = 200;
export const MAX_DRAFT_GROUPS = 20;
export const MAX_DRAFT_AREAS_PER_GROUP = 20;
export const MAX_GROUP_HEADCOUNT = 200;

/** 空白草稿 */
export function createEmptyDraft(): TaskDraft {
  return {
    name: '',
    description: '',
    selectedDates: [],
    dateStart: '',
    dateEnd: '',
    timeStart: '',
    timeEnd: '',
    groups: [{ name: '区域组 1', headcount: 1, areas: ['区域 1'] }],
    minDaysPerPerson: null,
    fillDeadline: '',
    fillPassword: '',
    weekend: [0, 6],
    calendar: { useApi: true },
  };
}

/** 兼容旧调用点（新手引导等） */
export function createDraftFromTemplate(_templateKey?: string): TaskDraft {
  return createEmptyDraft();
}

/** 把任意输入规整为 TaskDraft，并返回所有校验错误（供向导逐项定位） */
export function normalizeDraft(input: unknown): { draft: TaskDraft; errors: string[] } {
  const errors: string[] = [];
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const base = createEmptyDraft();

  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const description = typeof raw.description === 'string' ? raw.description.trim() : '';
  const fillDeadline = typeof raw.fillDeadline === 'string' ? raw.fillDeadline.trim() : '';
  const fillPassword = typeof raw.fillPassword === 'string' ? raw.fillPassword.trim() : '';

  if (!name) errors.push('请填写任务名称');
  if (name.length > 100) errors.push('任务名称不能超过 100 个字符');
  if (fillPassword && fillPassword.length < 4) errors.push('填写密码至少 4 位');

  let fillDeadlineIso = '';
  if (fillDeadline) {
    const parsed = new Date(fillDeadline);
    if (Number.isNaN(parsed.getTime())) errors.push('填写截止时间格式不正确');
    else fillDeadlineIso = fillDeadline;
  }

  /* ------------------------------ 日期 ------------------------------ */
  const rawDates = Array.isArray(raw.selectedDates) ? raw.selectedDates : [];
  const dateSet = new Set<string>();
  for (const value of rawDates) {
    if (typeof value === 'string' && isDateString(value)) dateSet.add(value);
  }
  const selectedDates = [...dateSet].sort();
  if (selectedDates.length === 0) errors.push('请在日历上至少选择一天');
  if (selectedDates.length > MAX_DRAFT_DAYS) errors.push(`一次最多选择 ${MAX_DRAFT_DAYS} 天`);
  if (selectedDates.length > 1) {
    // 允许跨年，但单次跨度不宜过大（防止误点导致生成海量需求）
    if (diffDays(selectedDates[0], selectedDates[selectedDates.length - 1]) > 730) {
      errors.push('所选日期跨度过大，请检查是否误选');
    }
  }

  /* ------------------------------ 时段 ------------------------------ */
  let timeStart = typeof raw.timeStart === 'string' ? raw.timeStart.trim() : '';
  let timeEnd = typeof raw.timeEnd === 'string' ? raw.timeEnd.trim() : '';
  if (timeStart || timeEnd) {
    if (!isTimeString(timeStart) || !isTimeString(timeEnd)) {
      errors.push('时段格式应为 HH:mm，或全部留空表示全天');
      timeStart = '';
      timeEnd = '';
    } else if (timeStart >= timeEnd) {
      errors.push('结束时间必须晚于开始时间');
    }
  }

  /* ----------------------------- 区域组 ----------------------------- */
  const rawGroups = Array.isArray(raw.groups) ? raw.groups : [];
  if (rawGroups.length === 0) errors.push('请至少添加一个区域组');
  if (rawGroups.length > MAX_DRAFT_GROUPS) errors.push(`区域组数量不能超过 ${MAX_DRAFT_GROUPS} 个`);

  const groupNames = new Set<string>();
  const groups: DraftGroup[] = [];

  rawGroups.slice(0, MAX_DRAFT_GROUPS).forEach((item, groupIndex) => {
    const record = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const groupName = typeof record.name === 'string' ? record.name.trim() : '';
    if (!groupName) errors.push(`第 ${groupIndex + 1} 个区域组缺少名称`);
    if (groupName.length > 30) errors.push(`区域组名称过长：${groupName.slice(0, 30)}…`);
    if (groupName && groupNames.has(groupName)) errors.push(`区域组名称重复：${groupName}`);
    groupNames.add(groupName);

    const headcountRaw = Number(record.headcount);
    const headcount = Number.isFinite(headcountRaw)
      ? Math.max(0, Math.min(MAX_GROUP_HEADCOUNT, Math.floor(headcountRaw)))
      : 1;
    if (headcount <= 0) errors.push(`区域组「${groupName || groupIndex + 1}」每天至少需要 1 人`);

    const rawAreas = Array.isArray(record.areas) ? record.areas : [];
    const areaNames = new Set<string>();
    const areas: string[] = [];
    for (const areaItem of rawAreas) {
      const areaName = typeof areaItem === 'string' ? areaItem.trim() : '';
      if (!areaName) continue;
      if (areaName.length > 30) {
        errors.push(`区域名称过长：${areaName.slice(0, 30)}…`);
        continue;
      }
      if (areaNames.has(areaName)) errors.push(`区域组「${groupName || groupIndex + 1}」内区域重名：${areaName}`);
      areaNames.add(areaName);
      areas.push(areaName);
    }
    if (areas.length === 0) errors.push(`区域组「${groupName || groupIndex + 1}」至少需要一个区域`);
    if (areas.length > MAX_DRAFT_AREAS_PER_GROUP) {
      errors.push(`每个区域组最多 ${MAX_DRAFT_AREAS_PER_GROUP} 个区域`);
    }
    groups.push({ name: groupName, headcount, areas: areas.slice(0, MAX_DRAFT_AREAS_PER_GROUP) });
  });

  /* --------------------------- 最少可选天数 --------------------------- */
  const minRaw = raw.minDaysPerPerson;
  let minDaysPerPerson: number | null = null;
  if (minRaw !== null && minRaw !== undefined && String(minRaw).trim() !== '') {
    const parsed = Number(minRaw);
    if (!Number.isFinite(parsed) || parsed < 1) {
      errors.push('每人最少天数应不小于 1');
    } else {
      minDaysPerPerson = Math.floor(parsed);
      if (selectedDates.length > 0 && minDaysPerPerson > selectedDates.length) {
        errors.push(`每人最少天数（${minDaysPerPerson}）不能超过可选日期总数（${selectedDates.length}）`);
      }
    }
  }

  const weekendRaw = Array.isArray(raw.weekend) ? raw.weekend : base.weekend;
  const weekend = [...new Set(weekendRaw.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))];

  const draft: TaskDraft = {
    name,
    description: description.slice(0, 500),
    selectedDates,
    dateStart: selectedDates[0] ?? '',
    dateEnd: selectedDates[selectedDates.length - 1] ?? '',
    timeStart,
    timeEnd,
    groups,
    minDaysPerPerson,
    fillDeadline: fillDeadlineIso,
    fillPassword,
    weekend: weekend.length > 0 ? weekend : base.weekend,
    calendar: {
      useApi: !(raw.calendar && typeof raw.calendar === 'object' && (raw.calendar as { useApi?: unknown }).useApi === false),
      manualEntries: Array.isArray((raw.calendar as { manualEntries?: unknown } | undefined)?.manualEntries)
        ? ((raw.calendar as { manualEntries: CalendarEntry[] }).manualEntries ?? []).slice(0, 800)
        : undefined,
    },
  };

  return { draft, errors };
}

/**
 * 生成排班需求：选中日期 × 区域组 × 组内区域。
 * 组内每个区域的单日需求人数 = 该组需要的人数（一人负责组内全部区域）。
 */
export function generateRequirements(
  draft: TaskDraft,
  _calendarEntries?: CalendarEntry[],
): { rows: RequirementRow[]; dates: string[]; warnings: string[]; summary: DraftSummary } {
  const warnings: string[] = [];
  const dates = [...draft.selectedDates].sort();
  if (dates.length === 0) warnings.push('尚未选择任何日期');
  if (draft.groups.length === 0) warnings.push('尚未配置区域组');

  const rows: RequirementRow[] = [];
  const activeDates = dates.slice(0, MAX_DRAFT_DAYS);
  if (dates.length > MAX_DRAFT_DAYS) warnings.push(`日期过多，仅生成前 ${MAX_DRAFT_DAYS} 天`);

  for (const date of activeDates) {
    draft.groups.forEach((group, groupIndex) => {
      if (group.headcount <= 0) return;
      group.areas.forEach((_area, areaIndex) => {
        rows.push({ date, groupIndex, areaIndex, headcount: group.headcount });
      });
    });
  }

  const areaCount = draft.groups.reduce((sum, group) => sum + group.areas.length, 0);
  const summary: DraftSummary = {
    dates: activeDates.length,
    groups: draft.groups.length,
    areas: areaCount,
    totalRequired: rows.reduce((sum, row) => sum + row.headcount, 0),
  };
  if (rows.length === 0) warnings.push('生成结果为空：请检查日期与区域组配置');
  return { rows, dates: activeDates, warnings, summary };
}

/** 每天的需求人数合计（用于向导预览） */
export function draftDayTotals(draft: TaskDraft): Map<string, number> {
  const totals = new Map<string, number>();
  const perDay = draft.groups.reduce((sum, group) => sum + Math.max(0, group.headcount), 0);
  for (const date of draft.selectedDates) totals.set(date, perDay);
  return totals;
}

/* -------------------------------------------------------------------------- */
/*                        日期快捷选择（工作日 + 前一天）                        */
/* -------------------------------------------------------------------------- */

/**
 * 计算「一键选择」应覆盖的日期集合。
 *
 * 规则：所有法定工作日（含调休补班日）∪ 每个工作日的前一天。
 * 例如周一~周五上班，则周六不选、周日照常选中（周一的前一天）。
 */
export function workdayAndEveDates(
  rangeStart: string,
  rangeEnd: string,
  entries: CalendarEntry[],
  weekend: number[] = [0, 6],
): string[] {
  if (!isDateString(rangeStart) || !isDateString(rangeEnd) || rangeStart > rangeEnd) return [];
  const index = buildCalendarIndex(entries, weekend);
  const picked = new Set<string>();

  // 遍历范围向前后各扩一天：起点前一天用于判断「当天是工作日的前一天」，
  // 终点后一天用于判断「区间最后一天是否是某工作日的前一天」。
  const limit = new Date(`${rangeEnd}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + 1);
  const limitIso = limit.toISOString().slice(0, 10);

  const cursor = new Date(`${rangeStart}T00:00:00Z`);
  cursor.setUTCDate(cursor.getUTCDate() - 1);
  let guard = 0;
  while (guard < 800) {
    guard += 1;
    const iso = cursor.toISOString().slice(0, 10);
    if (iso > limitIso) break;
    if (isWorkday(iso, index)) {
      if (iso >= rangeStart && iso <= rangeEnd) picked.add(iso);
      const eve = new Date(cursor);
      eve.setUTCDate(eve.getUTCDate() - 1);
      const eveIso = eve.toISOString().slice(0, 10);
      if (eveIso >= rangeStart && eveIso <= rangeEnd) picked.add(eveIso);
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return [...picked].sort();
}

/** 某天的日历标记：holiday 节假日 / workday 调休上班 / weekend 周末 / normal 普通工作日 */
export function dayKind(
  date: string,
  entries: CalendarEntry[],
  weekend: number[] = [0, 6],
): 'holiday' | 'workday' | 'weekend' | 'normal' {
  const index = buildCalendarIndex(entries, weekend);
  if (index.holidays.has(date)) return 'holiday';
  if (index.workdays.has(date)) return 'workday';
  if (index.weekend.includes(weekdayOf(date))) return 'weekend';
  return 'normal';
}
