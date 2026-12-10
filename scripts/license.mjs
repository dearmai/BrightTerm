// BrightTerm 라이선스 키 발급·비밀값 관리. 앱과 같은 src/main/licenseCore.ts 를 직접 불러온다(Node 22.18 이상, 타입 제거 실행).
//   node scripts/license.mjs --init                                   .env 에 BRIGHTTERM_LICENSE_SECRET 생성 (처음 한 번)
//   node scripts/license.mjs --machine 7K3M-Q9TX --expires 2027-12-31 [--serial 12]   키 발급
//   node scripts/license.mjs --check                                  비밀값이 있는지 (Windows 패키지 빌드 전에 실행)
// 비밀값은 환경 변수가 먼저, 없으면 .env. 저장소에 커밋하지 않는다. 바꾸면 이미 발급한 키가 모두 무효가 된다.
import { randomBytes, randomInt } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dateText, dayNumber, issueKey, normalizeMachine, today } from '../src/main/licenseCore.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const { envValue } = createRequire(import.meta.url)('./read-env.cjs')
const NAME = 'BRIGHTTERM_LICENSE_SECRET'
const MIN = 16

const option = (args, name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}

function init() {
  if (envValue(NAME)) throw new Error(`${NAME} 이 이미 설정돼 있습니다. 바꾸면 이미 발급한 라이선스 키가 모두 무효가 됩니다.`)
  const file = join(root, '.env')
  const text = existsSync(file) ? readFileSync(file, 'utf8') : ''
  appendFileSync(file, `${text && !text.endsWith('\n') ? '\n' : ''}\n# 라이선스 키 서명용 비밀값 — 커밋하지 말고 안전한 곳에 백업한다. 잃으면 기존 키와 호환되는 키를 만들 수 없다.\n${NAME}=${randomBytes(32).toString('hex')}\n`)
  console.log(`.env 에 ${NAME} 을 만들었습니다. 이 값을 안전한 곳(비밀번호 관리자 등)에 백업하세요.`)
  console.log('다른 빌드 PC 에서도 같은 키를 쓰려면 그 PC 의 .env 에 같은 값을 넣어야 합니다.')
}

function secret() {
  const value = envValue(NAME)
  if (value.length < MIN) throw new Error(`${NAME} 이 없거나 ${MIN}자 미만입니다. make license-secret 으로 먼저 만드세요 (다른 빌드 PC 의 값이 있으면 .env 에 그 값을 넣으세요).`)
  return value
}

function issue(args) {
  const machineArg = option(args, '--machine')
  const expires = option(args, '--expires')
  if (!machineArg || !expires) throw new Error('사용법: make license MACHINE=7K3M-Q9TX EXPIRES=2027-12-31 [SERIAL=12]')
  const machine = normalizeMachine(machineArg)
  const expiry = dayNumber(expires)
  if (expiry < today()) throw new Error(`만료일이 이미 지났습니다: ${expires}`)
  if (expiry > 0xffff) throw new Error(`만료일이 너무 멉니다 (최대 ${dateText(0xffff)})`)
  const serialText = option(args, '--serial')
  const serial = serialText === undefined || serialText === '' ? randomInt(0, 0x10000) : Number(serialText)
  const key = issueKey(secret(), machine, serial, expiry)
  console.log(`기기 코드    ${machine}`)
  console.log(`만료일      ${expires} (당일까지 사용 가능)`)
  console.log(`발급 번호    ${serial}`)
  console.log(`라이선스 키  ${key}`)
  console.log('\n앱의 라이선스 등록 화면에 키를 입력하거나, 실행 파일 옆 또는 데이터 폴더에 brightterm.lic 로 저장하세요.')
}

function main(args) {
  if (args.includes('--init')) return init()
  if (args.includes('--check')) {
    secret()
    console.log(`${NAME}: 설정됨`)
    return
  }
  issue(args)
}

try {
  main(process.argv.slice(2))
} catch (e) {
  console.error(`[license] ${e.message}`)
  process.exitCode = 1
}
