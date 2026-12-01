import type { Transfer } from './types'

export function transferSummary(transfers: Transfer[], now = Date.now()) {
  const latest = transfers.find((t) => t.state === 'running' || t.state === 'queued') ?? transfers.at(-1)
  if (!latest) return null
  const files = transfers.filter((t) => latest.batchId ? t.batchId === latest.batchId : t.id === latest.id)
  const active = files.some((t) => t.state === 'running' || t.state === 'queued')
  const starts = files.flatMap((t) => t.startedAt === undefined ? [] : [t.startedAt])
  const end = active ? now : Math.max(...files.map((t) => t.updatedAt ?? now))
  const elapsed = starts.length ? Math.max(0, (end - Math.min(...starts)) / 1000) : 0
  const bytes = files.reduce((sum, t) => sum + Math.min(t.bytes, t.total), 0)
  const remaining = files.filter((t) => t.state === 'running' || t.state === 'queued').reduce((sum, t) => sum + Math.max(0, t.total - t.bytes), 0)
  const speed = active && elapsed > 0 ? bytes / elapsed : 0
  return {
    total: files.length,
    done: files.filter((t) => t.state === 'done').length,
    failed: files.filter((t) => t.state === 'error').length,
    canceled: files.filter((t) => t.state === 'canceled').length,
    active,
    speed,
    seconds: !active ? 0 : speed > 0 ? Math.ceil(remaining / speed) : null
  }
}

export function formatTransferSpeed(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB']
  let unit = 0
  while (bytes >= 1024 && unit < units.length - 1) { bytes /= 1024; unit++ }
  return `${bytes.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}/초`
}

export function formatRemainingTime(seconds: number | null): string {
  if (seconds === null) return '계산 중'
  if (seconds <= 0) return '0초'
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return `약 ${minutes ? `${minutes}분` : ''}${minutes && rest ? ' ' : ''}${rest ? `${rest}초` : ''}`
}
