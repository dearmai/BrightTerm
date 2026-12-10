// 라이선스 검사 (licenseCore.ts 의 키를 이 PC 에서 확인한다).
// 지금은 패키징된 Windows 빌드에서만 검사한다. 다른 OS 는 machineId() 에 기기 식별값만 더하면 된다.
// 키 파일 brightterm.lic 는 데이터 폴더(포터블은 실행 파일 옆 BrightTerm-data\)에 저장하고,
// 관리자가 미리 넣을 수 있게 실행 파일 옆도 읽는다.
import { app } from 'electron'
import { execFileSync } from 'child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { dataDir } from './store'
import { machineCodeFrom, today, verifyKey } from './licenseCore'
import type { LicenseStatus } from '@shared/types'

/** electron.vite.config.ts 가 빌드할 때 넣는다 — BRIGHTTERM_LICENSE_SECRET 을 가린 바이트, 비밀값 없이 빌드했으면 dev=true */
declare const __BT_LICENSE__: { masked: number[]; dev: boolean }

export const LICENSE_FILE = 'brightterm.lic'

/** electron.vite.config.ts 의 mask 와 같아야 한다 */
const mask = (i: number): number => ((i * 73 + 0xa5) & 0xff) ^ 0x5a
const secret = (): Buffer => Buffer.from(__BT_LICENSE__.masked.map((b, i) => b ^ mask(i)))

/** 검사하는 빌드인가 — 개발 실행·테스트(패키징 안 됨)는 검사하지 않는다. BRIGHTTERM_LICENSE_ENFORCE=1 은 시험용으로 켜기만 한다 */
export function enforced(): boolean {
  if (process.env.BRIGHTTERM_LICENSE_ENFORCE === '1') return true
  return app.isPackaged && process.platform === 'win32'
}

/** OS 가 주는 기기 식별값. 없으면 null (지원하지 않는 OS 또는 읽기 실패) */
function machineId(): string | null {
  if (process.env.BRIGHTTERM_LICENSE_MACHINE_ID) return process.env.BRIGHTTERM_LICENSE_MACHINE_ID // 테스트용
  if (process.platform === 'win32') {
    try {
      const out = execFileSync('reg.exe', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'], { encoding: 'utf8', windowsHide: true, timeout: 5000 })
      return /MachineGuid\s+REG_SZ\s+(\S+)/i.exec(out)?.[1] ?? null
    } catch {
      return null
    }
  }
  return null
}

let machineCache: string | null | undefined
export function machineCode(): string | null {
  if (machineCache === undefined) {
    const id = machineId()
    machineCache = id ? machineCodeFrom(id) : null
  }
  return machineCache
}

/** 키 파일을 찾는 곳: 데이터 폴더, 실행 파일 옆(포터블은 원래 exe 가 있는 폴더) */
function candidates(): string[] {
  const exeDir = process.env.PORTABLE_EXECUTABLE_DIR || dirname(process.execPath)
  return [...new Set([join(dataDir(), LICENSE_FILE), join(exeDir, LICENSE_FILE)])]
}

export function licenseStatus(): LicenseStatus {
  const machine = machineCode()
  if (!enforced()) return { valid: true, enforced: false, machine }
  if (__BT_LICENSE__.dev && process.env.BRIGHTTERM_LICENSE_ENFORCE !== '1') return { valid: false, enforced: true, reason: 'build', machine }
  if (!machine) return { valid: false, enforced: true, reason: 'machine', machine: null }
  let result: LicenseStatus = { valid: false, enforced: true, reason: 'missing', machine }
  for (const file of candidates()) {
    if (!existsSync(file)) continue
    let key: string
    try { key = readFileSync(file, 'utf8').trim() } catch { continue }
    const r = verifyKey(secret(), machine, key, today())
    if (r.ok) return { valid: true, enforced: true, machine, expires: r.expires, file }
    // 여러 파일이 있으면 가장 쓸모 있는 이유를 남긴다 (만료 > 다른 PC 키 > 형식 오류)
    const rank = { malformed: 1, mismatch: 2, expired: 3 } as const
    const prev = result.reason && result.reason in rank ? rank[result.reason as keyof typeof rank] : 0
    if (rank[r.reason] > prev) result = { valid: false, enforced: true, reason: r.reason, machine, expires: r.reason === 'expired' ? r.expires : undefined, file }
  }
  return result
}

/** 키를 확인해 데이터 폴더에 저장한다. 다시 시작하지 않는다 — 포터블은 임시 폴더에서 돌아
 *  app.relaunch() 하면 런처가 그 폴더를 지울 수 있다. 호출한 쪽이 이어서 전체 기능을 연다 */
export function registerLicense(key: string): LicenseStatus {
  const machine = machineCode()
  if (!machine) throw new Error('이 PC 의 기기 코드를 읽지 못했습니다')
  const r = verifyKey(secret(), machine, key, today())
  if (!r.ok) {
    if (r.reason === 'malformed') throw new Error('라이선스 키 형식이 올바르지 않습니다. 32자리 16진수(UUID 형식)를 입력하세요')
    if (r.reason === 'mismatch') throw new Error('이 PC 용 라이선스 키가 아닙니다. 기기 코드와 키를 다시 확인하세요')
    if (r.reason === 'expired') throw new Error(`${r.expires} 에 만료된 라이선스 키입니다`)
  }
  const file = join(dataDir(), LICENSE_FILE)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${key.trim()}\r\n`)
  const status = licenseStatus()
  if (!status.valid) throw new Error(`저장한 라이선스 파일을 확인하지 못했습니다: ${file}`)
  return status
}
