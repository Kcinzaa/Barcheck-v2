/** ของในคลังที่ต้องเตือน: ใกล้หมด (เหลือต่ำกว่า 10) และหมด — "หมด" นับเฉพาะของที่เคยมีในคลัง ไม่รวมรายการที่ยังไม่เคยรับเข้า */
export function lowStock<T extends { code: string; soh: number; active?: boolean }>(items: T[], everStocked: ReadonlySet<string>) {
  const list = items
    .filter((i) => i.active !== false && i.soh < 10 && (i.soh > 0 || everStocked.has(i.code)))
    .sort((a, b) => a.soh - b.soh)
  return { list, low: list.filter((i) => i.soh > 0).length, out: list.filter((i) => i.soh <= 0).length }
}
