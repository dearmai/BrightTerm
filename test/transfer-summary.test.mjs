import assert from 'node:assert/strict'
import { test } from 'node:test'
import { transferSummary, formatTransferSpeed, formatRemainingTime } from '../src/shared/transfer-summary.ts'

const file = (id, overrides = {}) => ({ id, batchId: 'batch', sessionId: 'ssh', name: id, direction: 'up', bytes: 0, total: 1024, state: 'queued', remotePath: `/${id}`, ...overrides })

test('counts all files, including more than the 30 visible history rows, and estimates the whole batch', () => {
  const files = Array.from({ length: 40 }, (_, i) => file(String(i)))
  files[0] = file('0', { state: 'done', bytes: 1024, startedAt: 1000, updatedAt: 2000 })
  files[1] = file('1', { state: 'running', bytes: 512, startedAt: 2000 })
  const result = transferSummary(files, 4000)
  assert.equal(result.total, 40)
  assert.equal(result.done, 1)
  assert.equal(result.speed, 512)
  assert.equal(result.seconds, 77)
})

test('isolates the active batch from old history and other waiting batches', () => {
  const result = transferSummary([
    file('old', { batchId: 'old', state: 'done', bytes: 1024 }),
    file('current', { state: 'running', bytes: 512, startedAt: 1000 }),
    file('waiting', { batchId: 'next' })
  ], 2000)
  assert.equal(result.total, 1)
  assert.equal(result.speed, 512)
  assert.equal(result.seconds, 1)
})

test('stalled transfers reduce measured speed and increase remaining time', () => {
  const files = [file('current', { state: 'running', bytes: 512, startedAt: 1000 })]
  assert.equal(transferSummary(files, 2000).seconds, 1)
  assert.equal(transferSummary(files, 11000).seconds, 10)
})

test('waiting, empty files, completion and failures have finite, truthful status', () => {
  assert.equal(transferSummary([]), null)
  assert.equal(transferSummary([file('waiting')]).seconds, null)
  const done = transferSummary([file('empty', { total: 0, state: 'done' })])
  assert.equal(done.done, 1)
  assert.equal(done.seconds, 0)
  assert.equal(done.speed, 0)
  const failed = transferSummary([file('bad', { state: 'error' }), file('skipped', { state: 'canceled' })])
  assert.equal(failed.active, false)
  assert.equal(failed.done, 0)
  assert.equal(failed.failed, 1)
  assert.equal(failed.canceled, 1)
})

test('formats byte rates and Korean estimates at unit boundaries', () => {
  assert.equal(formatTransferSpeed(0), '0 B/초')
  assert.equal(formatTransferSpeed(1024), '1.0 KB/초')
  assert.equal(formatTransferSpeed(1.5 * 1024 ** 2), '1.5 MB/초')
  assert.equal(formatTransferSpeed(2 * 1024 ** 3), '2.0 GB/초')
  assert.equal(formatRemainingTime(null), '계산 중')
  assert.equal(formatRemainingTime(0), '0초')
  assert.equal(formatRemainingTime(59), '약 59초')
  assert.equal(formatRemainingTime(60), '약 1분')
  assert.equal(formatRemainingTime(125), '약 2분 5초')
})
