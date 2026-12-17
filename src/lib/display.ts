/** 展示层小工具：时段为空时显示「全天」 */

export function shiftTimeText(start?: string | null, end?: string | null): string {
  if (!start || !end) return '全天';
  return `${start}~${end}`;
}
