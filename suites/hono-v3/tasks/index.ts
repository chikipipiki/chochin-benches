import type { TaskSpec } from '../../../lib/types.ts'
import { m1CookieCanonicalSignature } from './m1-cookie-canonical-signature.ts'
import { m2ProxyHopHeaders } from './m2-proxy-hop-headers.ts'
import { m3ClientInvalidJsonError } from './m3-client-invalid-json-error.ts'
import { r1JsxEscapeScriptNonce } from './r1-jsx-escape-script-nonce.ts'
import { r2LambdaNonUtf8Charset } from './r2-lambda-non-utf8-charset.ts'
import { r3JwkContextVariableMap } from './r3-jwk-context-variable-map.ts'
import { r4RouterRegexBackref } from './r4-router-regex-backref.ts'
import { l1RouterProtoParam } from './l1-router-proto-param.ts'
import { l2SsgSymlinkEscape } from './l2-ssg-symlink-escape.ts'
import { l3PresetMiddlewareAugmentation } from './l3-preset-middleware-augmentation.ts'

export const HONO_V3_TASKS: TaskSpec[] = [
  m1CookieCanonicalSignature,
  m2ProxyHopHeaders,
  m3ClientInvalidJsonError,
  r1JsxEscapeScriptNonce,
  r2LambdaNonUtf8Charset,
  r3JwkContextVariableMap,
  r4RouterRegexBackref,
  l1RouterProtoParam,
  l2SsgSymlinkEscape,
  l3PresetMiddlewareAugmentation,
]
