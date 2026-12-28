/** Supabase ส่งคืนสูงสุด 1,000 แถวต่อครั้ง — ดึงเป็นช่วงจนครบ (query ต้องมี order ที่คงที่) */
export async function fetchAll<T>(query: () => any): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query().range(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...((data as T[]) || []))
    if (!data || data.length < 1000) return out
  }
}
