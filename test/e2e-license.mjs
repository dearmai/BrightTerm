// npm run build && node --no-warnings test/e2e-license.mjs
// 라이선스 등록 화면 — 개발 빌드는 검사하지 않으므로 BRIGHTTERM_LICENSE_ENFORCE=1 로 켜고 기기 식별값을 고정한다.
//   1. 키가 없으면 등록 화면만 뜨고, 다른 IPC(store:get)는 열리지 않는다
//   2. 다른 PC 키·만료된 키·형식 오류는 화면에 이유를 보이고 등록하지 않는다
//   3. 올바른 키를 넣으면 다시 시작하지 않고 바로 볼트 화면으로 넘어가며 brightterm.lic 가 생긴다
//   4. 다시 실행하면 등록 화면 없이 시작한다. 만료된 파일이면 만료일과 함께 등록 화면
//   5. 실행 파일 옆(PORTABLE_EXECUTABLE_DIR)의 brightterm.lic 도 읽는다
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'
import { closeApp } from './close-app.mjs'
import { dayNumber, issueKey, machineCodeFrom, today } from '../src/main/licenseCore.ts'

const { envValue } = createRequire(import.meta.url)('../scripts/read-env.cjs')
// 빌드에 들어간 것과 같은 비밀값 (electron.vite.config.ts)
const SECRET = envValue('BRIGHTTERM_LICENSE_SECRET') || 'brightterm-development-secret'
const GUID = '6a1f3c2e-1111-4a5b-9c0d-0123456789ab'
const MACHINE = machineCodeFrom(GUID)
const good = issueKey(SECRET, MACHINE, 42, dayNumber('2030-06-30'))
const otherPc = issueKey(SECRET, machineCodeFrom('another-guid'), 1, dayNumber('2030-06-30'))
const expired = issueKey(SECRET, MACHINE, 2, today() - 1)

const data = mkdtempSync(join(tmpdir(), 'bt-license-'))
const exeDir = mkdtempSync(join(tmpdir(), 'bt-license-exe-'))
const licFile = join(data, 'brightterm.lic')
let app

async function launch(extraEnv = {}) {
  app = await electron.launch({
    args: ['.', '--password-store=basic'],
    env: { ...process.env, BRIGHTTERM_DATA: data, BRIGHTTERM_LICENSE_ENFORCE: '1', BRIGHTTERM_LICENSE_MACHINE_ID: GUID, ...extraEnv }
  })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const call = (channel, ...args) => page.evaluate(({ channel, args }) => window.bt.call(channel, ...args), { channel, args })
  return { page, call, errors }
}

async function tryKey(page, key) {
  await page.fill('.lock-card input.input', key)
  await page.click('.lock-card button.btn.primary')
}

try {
  // 1
  let { page, call, errors } = await launch()
  await page.waitForSelector('.lock-card h1:has-text("라이선스 등록")')
  assert.equal((await page.textContent('.lock-card .kbd')).trim(), MACHINE)
  assert.match(await page.textContent('.lock-card p'), /등록된 라이선스가 없습니다/)
  await assert.rejects(call('store:get'), /handler|No handler/i, '등록 전에는 store:get 이 열리지 않아야 한다')
  // 2
  await tryKey(page, otherPc)
  await page.waitForSelector('.lock-card .err:has-text("이 PC 용 라이선스 키가 아닙니다")')
  await tryKey(page, expired)
  await page.waitForSelector('.lock-card .err:has-text("만료된 라이선스 키")')
  await tryKey(page, '1234-abcd')
  await page.waitForSelector('.lock-card .err:has-text("형식이 올바르지 않습니다")')
  assert.equal(existsSync(licFile), false)
  // 3
  await tryKey(page, good.toUpperCase())
  await page.waitForSelector('.lock-card h1:not(:has-text("라이선스"))', { timeout: 15000 })
  assert.equal(readFileSync(licFile, 'utf8').trim(), good.toUpperCase())
  const store = await call('store:get')
  assert.ok(Array.isArray(store.hosts), '등록 뒤에는 store:get 이 열린다')
  const status = await call('license:status')
  assert.deepEqual([status.valid, status.enforced, status.machine, status.expires], [true, true, MACHINE, '2030-06-30'])
  assert.deepEqual(errors, [])
  await closeApp(app)

  // 4
  ;({ page, call, errors } = await launch())
  await page.waitForSelector('.lock-card')
  assert.equal(await page.locator('.lock-card h1:has-text("라이선스")').count(), 0, '등록한 뒤 다시 실행하면 등록 화면이 없어야 한다')
  await closeApp(app)
  writeFileSync(licFile, expired)
  ;({ page, call, errors } = await launch())
  await page.waitForSelector('.lock-card h1:has-text("라이선스 등록")')
  assert.match(await page.textContent('.lock-card p'), new RegExp(`만료됐습니다 \\(만료일 \\d{4}-\\d{2}-\\d{2}\\)`))
  await closeApp(app)

  // 5
  unlinkSync(licFile)
  writeFileSync(join(exeDir, 'brightterm.lic'), `${good}\r\n`)
  ;({ page, call, errors } = await launch({ PORTABLE_EXECUTABLE_DIR: exeDir }))
  await page.waitForSelector('.lock-card')
  assert.equal(await page.locator('.lock-card h1:has-text("라이선스")').count(), 0, '실행 파일 옆 키로 시작해야 한다')
  assert.equal((await call('license:status')).file, join(exeDir, 'brightterm.lic'))
  await closeApp(app)
  console.log('e2e-license: OK')
} finally {
  await closeApp(app).catch(() => {}) // 이미 닫힌 앱이면 무시
  rmSync(data, { recursive: true, force: true })
  rmSync(exeDir, { recursive: true, force: true })
}
