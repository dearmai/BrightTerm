// 라이선스 키 계산 (src/main/licenseCore.ts) — npm run test:license
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import { dateText, dayNumber, issueKey, machineCodeFrom, normalizeMachine, today, verifyKey } from '../src/main/licenseCore.ts'

const SECRET = 'test-secret-0123456789'

test('고정 벡터 — 알고리즘이 바뀌면 이미 발급한 키가 무효가 되므로 깨지면 안 된다', () => {
  assert.equal(issueKey(SECRET, 'ABCD-EFGH', 7, 1094), '00070446-acb1-0eec-0b7d-d6fb7ceee55e')
  assert.equal(machineCodeFrom('3F2504E0-4F89-11D3-9A0C-0305E82C3301'), '31GV-91S3')
  assert.equal(machineCodeFrom(' 3f2504e0-4f89-11d3-9a0c-0305e82c3301 '), '31GV-91S3')
})

test('태그는 구분 문자열·발급 번호·만료일·기기 코드를 HMAC-SHA256 으로 서명한 앞 12바이트', () => {
  const head = Buffer.from([0x00, 0x07, 0x04, 0x46])
  const tag = createHmac('sha256', SECRET).update(Buffer.concat([Buffer.from('brightterm-license-v1|'), head, Buffer.from('|ABCD-EFGH')])).digest().subarray(0, 12)
  assert.equal(issueKey(SECRET, 'ABCD-EFGH', 7, 1094).replace(/-/g, ''), Buffer.concat([head, tag]).toString('hex'))
})

test('win-tools 키와 서로 통하지 않는다 (같은 비밀값·기기 코드라도)', () => {
  // win-tools scripts/license.mjs: issueKey('test-secret-0123456789', 'ABCD-EFGH', 7, 1094)
  assert.equal(verifyKey(SECRET, 'ABCD-EFGH', '00070446-f004-1593-051f-d7bdc5d00267', 0).ok, false)
})

test('날짜', () => {
  assert.equal(dayNumber('2025-01-01'), 0)
  assert.equal(dayNumber('2027-12-31'), 1094)
  for (const d of [0, 59, 365, 1094, 0xffff]) assert.equal(dayNumber(dateText(d)), d)
  assert.equal(today(new Date(2026, 11, 10, 23, 59)), dayNumber('2026-12-10'))
  assert.throws(() => dayNumber('2027-02-30'))
  assert.throws(() => dayNumber('20271231'))
})

test('손으로 적은 기기 코드 바로잡기', () => {
  assert.equal(normalizeMachine(' 31gv 9is3 '), '31GV-91S3')
  assert.equal(normalizeMachine('abcd-efgl'), 'ABCD-EFG1')
  assert.equal(normalizeMachine('oooo0000'), '0000-0000')
  assert.throws(() => normalizeMachine('ABCD-EFG'))
  assert.throws(() => normalizeMachine('ABCD-EFGU'))
})

test('검증: 기기·비밀값·만료일·형식', () => {
  const expiry = dayNumber('2027-12-31')
  const key = issueKey(SECRET, 'ABCD-EFGH', 7, expiry)
  const day = dayNumber('2026-12-10')
  assert.deepEqual(verifyKey(SECRET, 'ABCD-EFGH', key, day), { ok: true, serial: 7, expires: '2027-12-31' })
  assert.equal(verifyKey(SECRET, 'ABCD-EFGH', `{${key.toUpperCase().replace(/-/g, '')}}`, day).ok, true)
  assert.equal(verifyKey(SECRET, 'ABCD-EFGH', key, expiry).ok, true, '만료일 당일은 유효')
  assert.deepEqual(verifyKey(SECRET, 'ABCD-EFGH', key, expiry + 1), { ok: false, reason: 'expired', expires: '2027-12-31' })
  assert.deepEqual(verifyKey(SECRET, 'ABCD-EFGJ', key, day), { ok: false, reason: 'mismatch' })
  assert.deepEqual(verifyKey('other-secret-0123456', 'ABCD-EFGH', key, day), { ok: false, reason: 'mismatch' })
  assert.deepEqual(verifyKey(SECRET, 'ABCD-EFGH', '1234', day), { ok: false, reason: 'malformed' })
  // 만료일을 늘리도록 앞부분만 고친 키는 서명이 맞지 않는다
  const forged = key.slice(0, 4) + 'ffff' + key.slice(8)
  assert.deepEqual(verifyKey(SECRET, 'ABCD-EFGH', forged, day), { ok: false, reason: 'mismatch' })
  assert.throws(() => issueKey(SECRET, 'ABCD-EFGH', 70000, expiry))
})
