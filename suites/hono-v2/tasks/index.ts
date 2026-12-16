import type { TaskSpec } from '../../../lib/types.ts'
import { e1RouterProtoParam } from './e1-router-proto-param.ts'
import { e2RouterRegexBackref } from './e2-router-regex-backref.ts'
import { e3JwkContextVariableMap } from './e3-jwk-context-variable-map.ts'
import { e4LambdaNonUtf8Charset } from './e4-lambda-non-utf8-charset.ts'
import { e5ServeStaticRewritePath } from './e5-serve-static-rewrite-path.ts'
import { e6SsgSymlinkEscape } from './e6-ssg-symlink-escape.ts'

export const HONO_V2_TASKS: TaskSpec[] = [
  e1RouterProtoParam,
  e2RouterRegexBackref,
  e3JwkContextVariableMap,
  e4LambdaNonUtf8Charset,
  e5ServeStaticRewritePath,
  e6SsgSymlinkEscape,
]
