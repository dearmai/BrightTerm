// 라이선스 키 계산 — 앱(license.ts)과 키 생성기(scripts/license.mjs)가 같은 코드를 쓴다.
// Electron·경로 별칭에 기대지 않는다: 생성기가 Node 로 이 파일을 직접 불러온다.
//
// 키(UUID 모양, 128비트) = 발급 번호(16) | 만료일(16, 2025-01-01 부터 일 수) | HMAC-SHA256 태그 앞 96비트.
// 태그는 발급 번호·만료일·PC 의 기기 코드를 비밀값으로 서명한다. win-tools 와 같은 구조지만 구분 문자열이 달라
// 두 제품의 키는 서로 통하지 않는다.
// 가벼운 사용 통제용이다 — 비밀값이 앱 안에 들어 있으므로 작정하고 뜯어보는 사람까지 막지는 못한다.
import { createHash, createHmac } from 'crypto'

/** Crockford Base32 에서 I·L·O·U 를 뺀 글자 — 읽고 옮겨 적기 쉽게 */
export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const EPOCH = Date.UTC(2025, 0, 1)
const DAY = 86_400_000
const MACHINE_TAG = 'brightterm-machine-v1:'
const LICENSE_TAG = 'brightterm-license-v1|'

/** OS 가 주는 기기 식별값(Windows MachineGuid 등)에서 8자리 기기 코드(XXXX-XXXX)를 만든다 */
export function machineCodeFrom(id: string): string {
  const digest = createHash('sha256').update(MACHINE_TAG + id.trim().toLowerCase()).digest()
  let value = digest.subarray(0, 5).reduce((n, b) => n * 256n + BigInt(b), 0n)
  let code = ''
  for (let i = 0; i < 8; i++) {
    code = ALPHABET[Number(value & 31n)] + code
    value >>= 5n
  }
  return `${code.slice(0, 4)}-${code.slice(4)}`
}

/** 손으로 옮겨 적은 기기 코드를 바로잡는다: 대소문자·공백·하이픈, O→0, I·L→1 */
export function normalizeMachine(input: string): string {
  const code = input.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')
  if (code.length !== 8 || [...code].some((c) => !ALPHABET.includes(c))) throw new Error(`기기 코드 형식이 올바르지 않습니다: ${input} (예: 7K3M-Q9TX)`)
  return `${code.slice(0, 4)}-${code.slice(4)}`
}

/** YYYY-MM-DD → 2025-01-01 부터의 일 수. 없는 날짜는 거부 */
export function dayNumber(text: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  const t = m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN
  if (!m || Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== text) throw new Error(`날짜는 YYYY-MM-DD 형식으로 입력하세요: ${text}`)
  return Math.round((t - EPOCH) / DAY)
}

export function dateText(days: number): string {
  return new Date(EPOCH + days * DAY).toISOString().slice(0, 10)
}

/** 이 PC 의 오늘(현지 날짜) */
export function today(now = new Date()): number {
  return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - EPOCH) / DAY)
}

function tag(secret: string | Uint8Array, machine: string, head: Buffer): Buffer {
  return createHmac('sha256', secret)
    .update(Buffer.concat([Buffer.from(LICENSE_TAG), head, Buffer.from(`|${machine}`)]))
    .digest()
    .subarray(0, 12)
}

export function issueKey(secret: string | Uint8Array, machine: string, serial: number, expiry: number): string {
  if (!Number.isInteger(serial) || serial < 0 || serial > 0xffff) throw new Error('발급 번호는 0~65535 사이 정수여야 합니다')
  if (!Number.isInteger(expiry) || expiry < 0 || expiry > 0xffff) throw new Error('만료일이 범위를 벗어났습니다')
  const head = Buffer.alloc(4)
  head.writeUInt16BE(serial, 0)
  head.writeUInt16BE(expiry, 2)
  const hex = Buffer.concat([head, tag(secret, machine, head)]).toString('hex')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

export type LicenseCheck =
  | { ok: true; serial: number; expires: string }
  | { ok: false; reason: 'malformed' | 'mismatch' }
  | { ok: false; reason: 'expired'; expires: string }

/** 만료일 당일까지 유효. 하이픈·중괄호·공백·대소문자는 무시한다 */
export function verifyKey(secret: string | Uint8Array, machine: string, key: string, day: number): LicenseCheck {
  const hex = key.replace(/[-{}\s]/g, '')
  if (!/^[0-9a-fA-F]{32}$/.test(hex)) return { ok: false, reason: 'malformed' }
  const bytes = Buffer.from(hex, 'hex')
  const head = bytes.subarray(0, 4)
  const expected = tag(secret, machine, head)
  // 길이가 같은 Buffer 비교 — 어긋난 위치로 시간이 달라지지 않게 전체를 본다
  let diff = 0
  for (let i = 0; i < 12; i++) diff |= expected[i] ^ bytes[4 + i]
  if (diff) return { ok: false, reason: 'mismatch' }
  const expiry = head.readUInt16BE(2)
  const expires = dateText(expiry)
  return day > expiry ? { ok: false, reason: 'expired', expires } : { ok: true, serial: head.readUInt16BE(0), expires }
}
