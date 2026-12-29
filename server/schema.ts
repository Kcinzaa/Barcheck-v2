/** ลำดับไฟล์ SQL สำหรับสร้างฐานข้อมูลใหม่ (ใช้ทั้ง scripts/apply.mjs และเทสต์) */
export const SQL_FILES = [
  'neon/00_compat.sql',
  'supabase/schema.sql', // โครงสร้างหลัก ไม่มีข้อมูลตัวอย่าง (ข้อมูลจริงคัดลอกจาก Supabase)
  'supabase/migration_backdate.sql',
  'supabase/migration_bar_report.sql',
  'supabase/migration_produce_reports.sql',
  'supabase/migration_transfer_books.sql',
  'supabase/migration_book_signature.sql',
  'supabase/migration_round1.sql',
  'supabase/migration_round2.sql',
  'supabase/migration_round3.sql',
  'supabase/migration_par.sql',
  'supabase/migration_soh.sql',
  'neon/90_grants.sql',
]

/** ตารางที่หน้าเว็บเรียกได้ พร้อมคีย์หลัก */
export const TABLES: Record<string, string> = {
  bars: 'id', profiles: 'id', items: 'code', requisitions: 'id', barchecks: 'id', stock_movements: 'id',
  bar_reports: 'id', produce_reports: 'id', transfer_books: 'id', requisition_signatures: 'batch_id',
  audit_log: 'id', item_barcodes: 'barcode', par_settings: 'id', soh_reports: 'id',
}
