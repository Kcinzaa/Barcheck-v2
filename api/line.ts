import { neonDb } from '../server/db.js'
import { handleLine } from '../server/line.js'

export function POST(req: Request) {
  return handleLine(req, neonDb(process.env.DATABASE_URL!), process.env)
}
