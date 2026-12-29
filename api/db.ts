import { neonDb } from '../server/db.js'
import { handleDb } from '../server/handler.js'

export function POST(req: Request) {
  return handleDb(req, neonDb(process.env.DATABASE_URL!))
}
