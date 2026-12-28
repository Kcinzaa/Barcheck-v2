/** Supabase ส่งคืนสูงสุด 1,000 แถวต่อครั้ง — ดึงเป็นช่วงจนครบ (query ต้องมี order ที่ไม่ซ้ำ) คืนรูปเดียวกับ query ปกติ */
export async function fetchRows<T = any>(query: () => any, max = Infinity): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const out: T[] = []
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await query().range(from, Math.min(from + 999, max - 1))
    if (error) return { data: null, error }
    out.push(...((data as T[]) || []))
    if (!data || data.length < 1000) break
  }
  return { data: out, error: null }
}

/** แบบโยน error เมื่อดึงไม่สำเร็จ */
export async function fetchAll<T>(query: () => any): Promise<T[]> {
  const { data, error } = await fetchRows<T>(query)
  if (error) throw new Error(error.message)
  return data!
}
