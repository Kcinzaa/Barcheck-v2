/** ข้อความในช่องตัวเลข → ค่า: คืน undefined เมื่อพิมพ์สิ่งที่ไม่ใช่ตัวเลข (ไม่รับตัวอักษรนั้น) */
export function parseDecimal(raw: string): { text: string; value: number | null } | undefined {
  const text = raw.replace(/,/g, '.')
  if (!/^\d*\.?\d*$/.test(text)) return undefined
  return { text, value: text === '' || text === '.' ? null : Number(text) }
}
