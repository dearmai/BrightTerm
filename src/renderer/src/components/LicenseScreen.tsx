import { useEffect, useRef, useState } from 'react'
import { BadgeCheck, Copy } from 'lucide-react'
import { api } from '../api'
import { HelpTip } from './ui'
import logo from '../assets/logo.png'
import type { LicenseStatus } from '@shared/types'

const REASON: Record<NonNullable<LicenseStatus['reason']>, string> = {
  missing: '이 PC 에 등록된 라이선스가 없습니다.',
  malformed: '라이선스 파일의 키 형식이 올바르지 않습니다.',
  mismatch: '다른 PC 용 라이선스 키입니다.',
  expired: '라이선스가 만료됐습니다.',
  machine: '이 PC 의 기기 코드를 읽지 못했습니다.',
  build: '이 빌드에는 라이선스 확인 정보가 없습니다. 배포한 곳에 문의하세요.'
}

/** 라이선스가 없을 때 앱 대신 보이는 화면 — 기기 코드를 알려 주고 키를 받는다 */
export function LicenseScreen(props: { status: LicenseStatus; onValid: (s: LicenseStatus) => void }): JSX.Element {
  const { status } = props
  const [key, setKey] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => { setTimeout(() => inputRef.current?.focus(), 50) }, [])

  const reason = status.reason === 'expired' && status.expires
    ? `라이선스가 만료됐습니다 (만료일 ${status.expires}).`
    : status.reason ? REASON[status.reason] : ''
  const canRegister = !!status.machine && status.reason !== 'build'

  const register = async (): Promise<void> => {
    setBusy(true)
    setErr('')
    try {
      props.onValid(await api.license.register(key))
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const copy = async (): Promise<void> => {
    if (!status.machine) return
    await navigator.clipboard.writeText(status.machine)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="lock">
      <div className="lock-card">
        <img className="logo-mark" src={logo} alt="" />
        <h1>
          <BadgeCheck size={18} style={{ verticalAlign: -2 }} /> 라이선스 등록{' '}
          <HelpTip title="라이선스 등록">
            BrightTerm Extended 는 PC 마다 라이선스 키가 있어야 쓸 수 있습니다.
            아래 기기 코드를 관리자에게 알려 키를 받아 입력하세요.
            키에는 만료일이 들어 있고, 만료일 당일까지 쓸 수 있습니다.
            키는 데이터 폴더의 brightterm.lic 에 저장됩니다. 관리자가 실행 파일 옆에 brightterm.lic 를 미리 넣어 둘 수도 있습니다.
            서버 목록·볼트·설정은 그대로 남아 있고, 등록하면 바로 이어서 쓸 수 있습니다.
          </HelpTip>
        </h1>
        <p>{reason}</p>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: 12.5 }}>기기 코드</span>
          <span className="kbd" style={{ fontSize: 16, letterSpacing: 1, userSelect: 'text' }}>{status.machine ?? '—'}</span>
          {status.machine && (
            <button className="btn sm" type="button" onClick={copy}><Copy size={13} /> {copied ? '복사됨' : '복사'}</button>
          )}
        </div>
        {canRegister && (
          <form onSubmit={(e) => { e.preventDefault(); if (key.trim()) register() }} style={{ display: 'contents' }}>
            <input
              ref={inputRef}
              className="input"
              placeholder="라이선스 키 (예: 0007a1b2-...)"
              value={key}
              spellCheck={false}
              onChange={(e) => setKey(e.target.value)}
              style={{ fontFamily: 'var(--mono, monospace)' }}
            />
            {err && <div className="err">{err}</div>}
            <button className="btn primary" disabled={busy || !key.trim()} style={{ justifyContent: 'center' }}>{busy ? '확인 중...' : '등록'}</button>
          </form>
        )}
      </div>
    </div>
  )
}
