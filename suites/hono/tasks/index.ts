import type { TaskSpec } from '../../../lib/types.ts'
import { t1HmacAuth } from './t1-hmac-auth.ts'
import { t2ContentNegotiation } from './t2-content-negotiation.ts'
import { t3NdjsonStreamClient } from './t3-ndjson-stream-client.ts'
import { t4SignedCookieValidator } from './t4-signed-cookie-validator.ts'

export const HONO_TASKS: TaskSpec[] = [
  t1HmacAuth,
  t2ContentNegotiation,
  t3NdjsonStreamClient,
  t4SignedCookieValidator,
]
