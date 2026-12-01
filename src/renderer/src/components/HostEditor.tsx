import { useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, KeyRound, Lock, Plus, Trash2, RefreshCw, FileKey, FolderOpen, Search, Check, Copy, SquareTerminal, CircleHelp, X } from 'lucide-react'
import { useApp, newHost } from '../state'
import { api } from '../api'
import { Modal, Field, Seg, ColorPick, Switch, HelpTip, useEscLayer } from './ui'
import { ENV_COLORS, ENV_LABELS, OS_LABELS, type Env, type HostOs, type Group, type Host, type InlineJump, type KeyOptions, type ProxyConfig, type ProxyType, type SerialOptions, type TmuxCheck } from '@shared/types'
import { isMac, isWindows } from '../platform'

import { TERMINAL_THEMES } from '../themes'
import { DEFAULT_SHELL_PROMPT_EXAMPLE } from '@shared/shellPrompt'
import { ReconnectPolicyEditor } from './ReconnectPolicyEditor'
import { normalizeReconnectPolicy } from '@shared/reconnect'
import { normalizeSessionLogOptions } from '@shared/sessionLog'
import { SessionLogOptionsEditor } from './SessionLogOptionsEditor'
import { defaultSshName, sshNames, validSshName } from '@shared/sshConfig'
import type { SshConfigStatus } from '@shared/types'
import { ENCODINGS, TERMINAL_PRESETS, applyPreset, hostKeys, matchPreset } from '@shared/terminal'
import { DEFAULT_RDP, rdpCapable } from '@shared/rdp'
import { RdpOptionsEditor } from './RdpOptionsEditor'
import { HostTotpEditor } from './HostTotpEditor'

const ENVS: Env[] = ['none', 'prod', 'stage', 'dev', 'device']
const DEFAULT_SERIAL: SerialOptions = { path: isWindows ? 'COM1' : '', baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, flowControl: 'none', enterSends: 'CR', localEcho: false }
const BAUDS = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600]

/**
 * 비밀번호·키 암호 입력 — 눈 버튼으로 보이기/가리기. 비어 있고 저장된 값이 있으면 볼트(잠금 해제 상태)에서 읽어 채운다.
 * 읽어 온 값은 onLoaded 로 알려 저장 때 '바뀌지 않음'으로 본다 (공유 계정이 따로 갈라지지 않게)
 */
function SecretInput(props: { value: string; onChange?: (v: string) => void; onLoaded?: (v: string) => void; credentialId?: string | null; field: 'password' | 'passphrase'; placeholder?: string; label: string }): JSX.Element {
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const toggle = async (): Promise<void> => {
    if (show) { setShow(false); return }
    if (!props.value && props.credentialId) {
      setBusy(true)
      try {
        const secret = await api.cred.get(props.credentialId)
        const v = secret?.[props.field] ?? ''
        if (!v) useApp.getState().toast('info', `저장된 ${props.label}가 없습니다`)
        props.onLoaded?.(v)
      } catch (e) {
        useApp.getState().toast('error', `저장된 ${props.label}를 읽지 못했습니다: ${(e as Error).message}`)
        return
      } finally {
        setBusy(false)
      }
    }
    setShow(true)
  }
  return (
    <div className="secret-input">
      <input className="input" type={show ? 'text' : 'password'} value={props.value} readOnly={!props.onChange} spellCheck={false}
        onChange={(e) => props.onChange?.(e.target.value)} placeholder={props.placeholder} autoComplete="new-password" aria-label={props.label} />
      <button type="button" className="ibtn sm" disabled={busy} onClick={() => void toggle()}
        title={show ? `${props.label} 가리기` : props.credentialId && !props.value ? `저장된 ${props.label} 보기` : `${props.label} 보기`}
        aria-label={show ? `${props.label} 가리기` : `${props.label} 보기`} aria-pressed={show}>
        {show ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>
    </div>
  )
}

function groupPath(groups: Group[], id: string | null): string {
  const parts: string[] = []
  let g = groups.find((x) => x.id === id)
  while (g) {
    parts.unshift(g.name)
    g = groups.find((x) => x.id === g!.parentId)
  }
  return parts.join(' / ')
}

export function HostEditor({ host: initial, groupId }: { host?: Host; groupId?: string | null }): JSX.Element {
  const { groups, hosts, creds, vault } = useApp()
  const appAutoReconnect = useApp((s) => s.settings.autoReconnect)
  const appReconnectPolicy = useApp((s) => s.settings.reconnectPolicy)
  const appSessionLog = useApp((s) => s.settings.sessionLog)
  const appSessionLogOptions = useApp((s) => s.settings.sessionLogOptions)
  const isNew = !initial
  const [h, setH] = useState<Host>(() => initial ? structuredClone(initial) : newHost(groupId ?? null))
  const [tab, setTab] = useState<'basic' | 'auth' | 'term' | 'adv' | 'fw' | 'rdp'>('basic')
  const [idleHelpOpen, setIdleHelpOpen] = useState(false)
  /** 폴더 선택 옆에서 바로 만드는 새 폴더 이름 — null 이면 입력란을 닫은 상태 */
  const [newFolder, setNewFolder] = useState<string | null>(null)
  // 폴더 이름 입력 중 Esc 는 입력란만 닫는다(편집 창은 그대로)
  useEscLayer(newFolder !== null, () => setNewFolder(null))
  const addFolder = (): void => {
    const name = newFolder?.trim()
    if (!name) return
    const parentId = h.groupId ?? null
    const g: Group = { id: crypto.randomUUID(), parentId, name, sort: groups.length, env: 'none' }
    useApp.getState().upsertGroup(g)
    set('groupId', g.id)
    setNewFolder(null)
  }
  const idleHelpRef = useRef<HTMLSpanElement>(null)
  const idleHelpButtonRef = useRef<HTMLButtonElement>(null)
  const dismissIdleHelp = (): void => {
    setIdleHelpOpen(false)
    idleHelpButtonRef.current?.focus()
  }
  useEffect(() => {
    if (!idleHelpOpen) return
    const outside = (event: PointerEvent): void => {
      if (!idleHelpRef.current?.contains(event.target as Node)) setIdleHelpOpen(false)
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [idleHelpOpen])
  useEffect(() => setIdleHelpOpen(false), [tab, h.protocol])
  // ~/.ssh/config 동기화 — 저장된 다른 서버와 겹치지 않는 실제 Host 이름을 미리 보인다
  const [sshStatus, setSshStatus] = useState<SshConfigStatus | null>(null)
  useEffect(() => { if (tab === 'adv' && h.protocol === 'ssh') api.sshConfig.status().then(setSshStatus, () => {}) }, [tab, h.protocol, h.sshConfig])
  const sshApplied = !!sshStatus?.ids.includes(h.id)
  /** 자동 동기화를 끈 PC — 이 서버만 지금 반영(켜짐) 또는 빼기(꺼짐) */
  const applySshConfig = async (): Promise<void> => {
    const remove = !h.sshConfig
    try {
      const st = await api.sshConfig.apply(h)
      setSshStatus(st)
      if (st.error) useApp.getState().toast('error', `.ssh/config 반영 실패: ${st.error}`)
      else useApp.getState().toast('ok', remove ? `.ssh/config 에서 뺐습니다` : `.ssh/config 에 반영했습니다 — ssh ${sshPreview}`)
    } catch (e) {
      useApp.getState().toast('error', `.ssh/config 반영 실패: ${(e as Error).message}`)
    }
  }
  const sshPreview = sshNames([...hosts.filter((x) => x.id !== h.id), { ...h, sshConfig: true, host: h.host || 'x' }]).get(h.id) ?? defaultSshName(h)
  const sshNameError = h.sshConfigName?.trim() && !validSshName(h.sshConfigName.trim()) ? '공백·* ? ! , " \' # = 는 쓸 수 없습니다. 이대로 저장하면 별칭에서 만든 이름을 씁니다.' : undefined
  const [password, setPassword] = useState('')
  const [keyText, setKeyText] = useState('')
  const [keyPath, setKeyPath] = useState('')
  const [passphrase, setPassphrase] = useState('')
  const [credMode, setCredMode] = useState<'own' | 'shared'>('own')
  const [ports, setPorts] = useState<{ path: string; label: string }[]>([])
  const [shells, setShells] = useState<{ path: string; label: string }[]>([])
  // 직접 입력한 베스천의 새 비밀(저장 때 볼트로)
  const [jKeyText, setJKeyText] = useState('')
  const [jKeyPath, setJKeyPath] = useState('')
  const [jPassphrase, setJPassphrase] = useState('')
  const [jPassword, setJPassword] = useState('')
  const jumpInline = !!h.jump
  const jump: InlineJump = h.jump ?? { host: '', port: 22, username: '', authType: 'key', credentialId: null }
  const setJump = (p: Partial<InlineJump>): void => set('jump', { ...jump, ...p })
  const jumpCred = creds.find((c) => c.id === h.jump?.credentialId)
  // 프록시 — 새 비밀번호는 저장 때 볼트로
  const [pPassword, setPPassword] = useState('')
  // RDP 전용 비밀번호 — 저장 때 볼트로
  const [rPassword, setRPassword] = useState('')
  /** 눈 버튼으로 볼트에서 읽어 온 값 — 그대로 저장하면 다시 쓰지 않는다(공유 계정이 갈라지지 않게) */
  const loaded = useRef<Record<string, string>>({})
  const changed = (k: string, v: string): boolean => !!v && v !== loaded.current[k]
  const [sharedSecret, setSharedSecret] = useState('')
  const proxyPort = (t: ProxyType): number => (t === 'http' ? 8080 : t === 'https' ? 443 : 1080)
  const proxy: ProxyConfig = h.proxy ?? { type: 'socks5', host: '', port: 1080 }
  const setProxy = (p: Partial<ProxyConfig>): void => set('proxy', { ...proxy, ...p })
  const proxyCred = creds.find((c) => c.id === h.proxy?.credentialId)
  /** socks5://user:pass@host:port 같은 주소를 붙여 넣으면 칸을 나눠 채운다 */
  const pasteProxy = (v: string): void => {
    const m = v.trim().match(/^(https?|socks5h?|socks4a?):\/\/(?:([^:@/]*)(?::([^@/]*))?@)?([^:/\s]+|\[[^\]]+\])(?::(\d+))?\/?$/i)
    if (!m) return setProxy({ host: v })
    const type: ProxyType = /^https$/i.test(m[1]) ? 'https' : /^http$/i.test(m[1]) ? 'http' : /^socks4/i.test(m[1]) ? 'socks4' : 'socks5'
    setProxy({ type, host: m[4].replace(/^\[|\]$/g, ''), port: m[5] ? +m[5] : proxyPort(type), ...(m[2] ? { username: decodeURIComponent(m[2]) } : {}) })
    if (m[3]) setPPassword(decodeURIComponent(m[3]))
  }
  const [err, setErr] = useState('')
  const st = useApp.getState

  const cred = creds.find((c) => c.id === h.credentialId)
  useEffect(() => {
    if (cred && cred.name !== (initial?.alias ?? '') && hosts.filter((x) => x.credentialId === cred.id).length > 1) setCredMode('shared')
  }, [])

  const set = <K extends keyof Host>(k: K, v: Host[K]): void => setH((x) => ({ ...x, [k]: v }))
  const keys = hostKeys(h)
  const setKeys = (p: Partial<KeyOptions>): void => set('keys', { ...keys, ...p })
  const preset = matchPreset(h)
  const refreshPorts = (): void => { api.serial.list().then(setPorts) }
  useEffect(() => { if (h.protocol === 'serial') refreshPorts() }, [h.protocol])
  useEffect(() => { if (h.protocol === 'local' && !shells.length) api.local.shells().then(setShells) }, [h.protocol])
  const setLocal = (p: Partial<NonNullable<Host['local']>>): void => set('local', { ...h.local, ...p })
  const pickDir = async (): Promise<void> => {
    const d = await api.dialog.chooseDir()
    if (d) setLocal({ cwd: d })
  }

  const close = (): void => useApp.setState({ dialog: null })

  const [check, setCheck] = useState<TmuxCheck | null>(null)
  const [checkErr, setCheckErr] = useState('')
  const [checking, setChecking] = useState(false)
  const checkServer = async (): Promise<void> => {
    setChecking(true)
    setCheck(null)
    setCheckErr('')
    try {
      setCheck(await api.persist.check({ ...h, host: h.host.trim(), username: h.username.trim(), alias: h.alias.trim() || h.host.trim() }))
    } catch (e) {
      setCheckErr(`확인 실패: ${(e as Error).message}`)
    } finally {
      setChecking(false)
    }
  }

  /** 연결 테스트 — 저장하지 않은 설정·비밀번호로 접속만 해 보고 끊는다 */
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null)
  const testConn = async (): Promise<void> => {
    setTesting(true)
    setTestResult(null)
    const secret = h.protocol !== 'ssh' ? undefined
      : h.authType === 'password' && password ? { password }
      : h.authType === 'key' && keyText ? { privateKey: keyText, passphrase: passphrase || undefined }
      : undefined
    try {
      const r = await api.host.test({ ...h, host: h.host.trim(), username: h.username.trim(), alias: h.alias.trim() || h.host.trim() }, secret)
      setTestResult({ ok: true, text: `${r.detail} · ${r.ms}ms` })
    } catch (e) {
      setTestResult({ ok: false, text: `연결 실패: ${(e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}` })
    } finally {
      setTesting(false)
    }
  }

  /** run: 저장 뒤 새 탭에서 접속해 그 명령을 입력(tmux 설치). connect 'rdp': 저장 뒤 원격 데스크톱 */
  const save = async (connect: boolean | 'rdp' = false, run?: string): Promise<void> => {
    setErr('')
    const localName = h.local?.cwd?.trim().replace(/[\\/]+$/, '').split(/[\\/]/).pop() || '로컬 터미널'
    const out = { ...h, alias: h.alias.trim() || (h.protocol === 'serial' ? h.serial?.path ?? 'Serial' : h.protocol === 'local' ? localName : h.host.trim()), host: h.host.trim(), username: h.username.trim() }
    if (out.protocol === 'local') Object.assign(out, { host: '', port: 0, username: '', authType: 'ask', credentialId: null, jumpHostId: null, forwards: [], encoding: 'utf-8', local: { shell: h.local?.shell?.trim() || undefined, cwd: h.local?.cwd?.trim() || undefined } })
    if (out.protocol !== 'serial' && out.protocol !== 'local' && !out.host) { setTab('basic'); return setErr('호스트 주소를 입력하세요') }
    if (out.protocol !== 'ssh' || out.jumpHostId) out.jump = null
    if (out.jump) {
      out.jump = { ...out.jump, host: out.jump.host.trim(), username: out.jump.username.trim(), port: out.jump.port || 22 }
      if (!out.jump.host) { setTab('adv'); return setErr('베스천 주소를 입력하세요') }
    }
    if (out.protocol !== 'ssh' && out.protocol !== 'telnet') out.proxy = null
    if (out.proxy) {
      out.proxy = { ...out.proxy, host: out.proxy.host.trim(), username: out.proxy.username?.trim() || undefined, port: out.proxy.port || proxyPort(out.proxy.type) }
      if (out.proxy.type !== 'https') delete out.proxy.insecure
      if (!out.proxy.host) { setTab('adv'); return setErr('프록시 주소를 입력하세요') }
      if (!out.proxy.username || out.proxy.type === 'socks4') out.proxy.credentialId = null
    }
    if (out.protocol === 'serial' && !out.serial?.path) { setTab('basic'); return setErr('시리얼 포트를 선택하세요') }
    if ((out.protocol !== 'ssh' && out.protocol !== 'telnet') || (!out.totp?.enabled && !out.totp?.items.length)) delete out.totp
    else if (out.totp) {
      const terminal = out.protocol === 'ssh' && !!out.totp.terminal
      out.totp = {
        enabled: out.totp.enabled,
        ...(terminal ? { terminal } : {}),
        items: out.totp.items.map((x) => ({ id: x.id, ...(x.prompt?.trim() ? { prompt: x.prompt.trim() } : {}), ...(x.enter === false ? { enter: false } : {}) }))
      }
      if (out.totp.enabled && !out.totp.items.length) { setTab(out.protocol === 'ssh' ? 'auth' : 'adv'); return setErr('TOTP 인증에 쓸 TOTP 를 하나 이상 고르세요') }
    }
    try {
      const needsSecret = (out.authType === 'password' && changed('password', password)) || (out.authType === 'key' && keyText)
      if (needsSecret && credMode === 'own') {
        if (!vault.unlocked) return setErr('볼트가 잠겨 있어 비밀번호를 저장할 수 없습니다')
        const ownId = cred && hosts.filter((x) => x.credentialId === cred.id && x.id !== out.id).length === 0 ? cred.id : undefined
        const meta = await api.cred.save({
          id: ownId,
          name: out.alias,
          kind: out.authType === 'key' ? 'key' : 'password',
          username: out.username,
          password: out.authType === 'password' ? password : undefined,
          privateKey: out.authType === 'key' ? keyText : undefined,
          passphrase: out.authType === 'key' && passphrase ? passphrase : undefined
        })
        out.credentialId = meta.id
        await st().refreshCreds()
      }
      if (out.jump) {
        const jNeeds = (out.jump.authType === 'key' && jKeyText) || (out.jump.authType === 'password' && changed('jPassword', jPassword))
        if (jNeeds) {
          if (!vault.unlocked) return setErr('볼트가 잠겨 있어 베스천 키를 저장할 수 없습니다')
          const meta = await api.cred.save({
            id: out.jump.credentialId && hosts.filter((x) => x.jump?.credentialId === out.jump!.credentialId && x.id !== out.id).length === 0 ? out.jump.credentialId : undefined,
            name: `${out.alias} 베스천`,
            kind: out.jump.authType === 'key' ? 'key' : 'password',
            username: out.jump.username,
            password: out.jump.authType === 'password' ? jPassword : undefined,
            privateKey: out.jump.authType === 'key' ? jKeyText : undefined,
            passphrase: out.jump.authType === 'key' && jPassphrase ? jPassphrase : undefined
          })
          out.jump.credentialId = meta.id
          await st().refreshCreds()
        }
      }
      if (out.proxy?.username && out.proxy.type !== 'socks4' && changed('pPassword', pPassword)) {
        if (!vault.unlocked) return setErr('볼트가 잠겨 있어 프록시 비밀번호를 저장할 수 없습니다')
        const meta = await api.cred.save({
          id: out.proxy.credentialId && hosts.filter((x) => x.proxy?.credentialId === out.proxy!.credentialId && x.id !== out.id).length === 0 ? out.proxy.credentialId : undefined,
          name: `${out.alias} 프록시`,
          kind: 'password',
          username: out.proxy.username,
          password: pPassword
        })
        out.proxy.credentialId = meta.id
        await st().refreshCreds()
      }
      if (out.rdp && out.rdp.auth === 'own' && changed('rPassword', rPassword)) {
        if (!vault.unlocked) { setTab('rdp'); return setErr('볼트가 잠겨 있어 RDP 비밀번호를 저장할 수 없습니다') }
        const rid = out.rdp.credentialId
        const meta = await api.cred.save({
          id: rid && hosts.filter((x) => (x.rdp?.credentialId === rid || x.credentialId === rid) && x.id !== out.id).length === 0 && rid !== out.credentialId ? rid : undefined,
          name: `${out.alias} RDP`,
          kind: 'password',
          username: out.rdp.username || out.username,
          password: rPassword
        })
        out.rdp = { ...out.rdp, credentialId: meta.id }
        await st().refreshCreds()
      }
      if (out.authType === 'ask' || out.authType === 'agent') {
        // keep credential link only if shared explicitly
        if (credMode === 'own') out.credentialId = out.authType === 'agent' ? out.credentialId : null
      }
      st().upsertHost(out)
      close()
      if (connect === 'rdp') void st().openRdp(out.id)
      else if (connect || run) st().openHost(out.id, 'tab', run, undefined, true)
    } catch (e) {
      setErr((e as Error).message)
    }
  }

  const loadJumpKey = async (): Promise<void> => {
    const r = await api.dialog.readKeyFile()
    if (!r) return
    setJKeyText(r.text)
    setJKeyPath(r.path)
    if (/PuTTY-User-Key-File-3/.test(r.text)) setErr('PPK v3 키는 PuTTYgen → Conversions → Export OpenSSH key 로 변환해 주세요')
  }

  const loadKey = async (): Promise<void> => {
    const r = await api.dialog.readKeyFile()
    if (!r) return
    setKeyText(r.text)
    setKeyPath(r.path)
    if (/PuTTY-User-Key-File-3/.test(r.text)) setErr('PPK v3 키는 PuTTYgen → Conversions → Export OpenSSH key 로 변환해 주세요')
  }

  const serial = h.serial ?? DEFAULT_SERIAL
  const setSerial = (p: Partial<SerialOptions>): void => set('serial', { ...serial, ...p })
  const flatGroups = groups.map((g) => ({ id: g.id, label: groupPath(groups, g.id) })).sort((a, b) => a.label.localeCompare(b.label))

  return (
    <Modal title={isNew ? '새 서버' : `서버 편집 · ${initial?.alias}`} onClose={idleHelpOpen ? dismissIdleHelp : close}
      foot={<>
        {err ? <span className="left err">{err}</span>
          : testResult && <span className={`left test-result${testResult.ok ? '' : ' err'}`} style={testResult.ok ? { color: 'var(--ok)' } : undefined} title={testResult.text}>{testResult.text}</span>}
        {(h.protocol === 'ssh' || h.protocol === 'telnet') && (
          <button className="btn" disabled={testing || !h.host.trim()} onClick={testConn} title={h.protocol === 'ssh' ? '저장하지 않고 접속·로그인만 해 봅니다' : '저장하지 않고 포트 연결만 해 봅니다'}>
            <RefreshCw size={13} className={testing ? 'spin' : undefined} />{testing ? '테스트 중...' : '연결 테스트'}
          </button>
        )}
        <button className="btn" onClick={close}>취소</button>
        <button className="btn" onClick={() => save(false)}>저장</button>
        {rdpCapable(h) && <button className="btn" onClick={() => save('rdp')}>저장 후 RDP 연결</button>}
        <button className="btn primary" onClick={() => save(true)}>{rdpCapable(h) ? '저장 후 터미널 연결' : '저장 후 연결'}</button>
      </>}>
      <div className="mtabs">
        {([['basic', '기본'], ['auth', '인증'], ['term', '터미널'], ['adv', '고급'], ['fw', '포트 포워딩'], ['rdp', '원격 데스크톱']] as const).filter(([k]) => (h.protocol === 'ssh' || (k !== 'auth' && k !== 'fw')) && (h.protocol !== 'local' || k !== 'term') && (k !== 'rdp' || (h.os === 'windows' && (h.protocol === 'ssh' || h.protocol === 'telnet')))).map(([k, l]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      <div className="modal-body" style={{ paddingTop: 14, minHeight: 380 }}>
        {tab === 'basic' && (
          <>
            <Field label="프로토콜">
              <Seg value={h.protocol} onChange={(v) => { set('protocol', v); if (v === 'telnet' && h.port === 22) set('port', 23); if (v === 'ssh' && h.port === 23) set('port', 22); if (v === 'serial' && !h.serial) set('serial', DEFAULT_SERIAL); if (v === 'serial' && (!h.env || h.env === 'none')) set('env', 'device'); if (v !== 'local' && h.port === 0) set('port', v === 'telnet' ? 23 : 22); if (v === 'local' && isNew && h.persist === undefined) api.local.hasTmux().then((ok) => ok && setH((x) => (x.persist === undefined ? { ...x, persist: true } : x))) }}
                options={[{ value: 'ssh', label: 'SSH' }, { value: 'telnet', label: 'Telnet' }, { value: 'serial', label: isWindows ? '시리얼 (COM/RS-485)' : '시리얼 (USB/RS-485)' }, { value: 'local', label: '로컬 (이 PC)' }]} />
            </Field>
            <Field label="별칭 (탭·목록에 표시될 이름)">
              <input className="input" autoFocus value={h.alias} onChange={(e) => set('alias', e.target.value)} placeholder="예: 운영-WEB01" />
            </Field>
            {h.protocol === 'local' ? (
              <div className="grid2">
                <Field label="시작 폴더" hint="비워 두면 홈 폴더에서 열립니다">
                  <div className="row">
                    <input className="input mono grow" value={h.local?.cwd ?? ''} onChange={(e) => setLocal({ cwd: e.target.value })} placeholder={isWindows ? 'C:\\Work\\프로젝트' : '~/Work/프로젝트'} />
                    <button className="btn" onClick={pickDir} title="폴더 선택"><FolderOpen size={14} /></button>
                  </div>
                </Field>
                <Field label="셸">
                  <select className="select" value={h.local?.shell ?? ''} onChange={(e) => setLocal({ shell: e.target.value || undefined })}>
                    <option value="">기본 ({shells[0]?.label ?? '…'})</option>
                    {shells.slice(1).map((s) => <option key={s.path} value={s.path}>{s.label}</option>)}
                  </select>
                </Field>
              </div>
            ) : h.protocol !== 'serial' ? (
              <div className="grid3">
                <Field label="호스트 (IP 또는 도메인)">
                  <input className="input mono" value={h.host} onChange={(e) => {
                    const v = e.target.value
                    const m = v.match(/^([^@\s]+)@([^:\s]+)(?::(\d+))?$/)
                    if (m) { set('username', m[1]); set('host', m[2]); if (m[3]) set('port', +m[3]) } else set('host', v)
                  }} placeholder="10.0.0.11  또는  user@host:22" />
                </Field>
                <Field label="포트"><input className="input mono" type="number" value={h.port} onChange={(e) => set('port', +e.target.value || 0)} /></Field>
                <Field label="사용자 이름"><input className="input mono" value={h.username} onChange={(e) => set('username', e.target.value)} placeholder="root" /></Field>
              </div>
            ) : (
              <>
                <div className="grid2">
                  <Field label={<span className="row">포트 <button className="link" onClick={refreshPorts}><RefreshCw size={11} /> 새로고침</button></span>}>
                    <input className="input mono" list="serial-ports" value={serial.path} onChange={(e) => setSerial({ path: e.target.value })} placeholder={isWindows ? 'COM3' : isMac ? '/dev/cu.usbserial-XXXX' : '/dev/ttyUSB0'} />
                    <datalist id="serial-ports">{ports.map((p) => <option key={p.path} value={p.path}>{p.label}</option>)}</datalist>
                  </Field>
                  <Field label="속도 (baud)">
                    <select className="select" value={serial.baudRate} onChange={(e) => setSerial({ baudRate: +e.target.value })}>{BAUDS.map((b) => <option key={b} value={b}>{b}</option>)}</select>
                  </Field>
                </div>
                <div className="grid2">
                  <Field label="데이터 / 패리티 / 정지 비트">
                    <div className="row">
                      <select className="select" value={serial.dataBits} onChange={(e) => setSerial({ dataBits: +e.target.value as SerialOptions['dataBits'] })}>{[8, 7, 6, 5].map((b) => <option key={b}>{b}</option>)}</select>
                      <select className="select" value={serial.parity} onChange={(e) => setSerial({ parity: e.target.value as SerialOptions['parity'] })}>{['none', 'even', 'odd', 'mark', 'space'].map((b) => <option key={b}>{b}</option>)}</select>
                      <select className="select" value={serial.stopBits} onChange={(e) => setSerial({ stopBits: +e.target.value as SerialOptions['stopBits'] })}>{[1, 1.5, 2].map((b) => <option key={b}>{b}</option>)}</select>
                    </div>
                  </Field>
                  <Field label="흐름 제어 / Enter 전송값">
                    <div className="row">
                      <select className="select" value={serial.flowControl} onChange={(e) => setSerial({ flowControl: e.target.value as SerialOptions['flowControl'] })}><option value="none">없음</option><option value="rtscts">RTS/CTS</option><option value="xonxoff">XON/XOFF</option></select>
                      <select className="select" value={serial.enterSends} onChange={(e) => setSerial({ enterSends: e.target.value as SerialOptions['enterSends'] })}><option>CR</option><option>LF</option><option>CRLF</option></select>
                    </div>
                  </Field>
                </div>
                <div className="toggle"><div className="t-label"><span>로컬 에코</span><small>장비가 입력한 글자를 돌려주지 않을 때 켜세요</small></div><Switch value={serial.localEcho} onChange={(v) => setSerial({ localEcho: v })} /></div>
              </>
            )}
            {(h.protocol === 'ssh' || h.protocol === 'telnet') && (
              <Field label="서버 OS" hint={h.os === 'windows' ? '원격 데스크톱 탭에서 RDP 허용 상태를 확인하고, 서버 목록 우클릭 → RDP 연결로 바로 엽니다.' : 'Windows 를 고르면 원격 데스크톱(RDP) 설정이 열립니다.'}>
                <Seg value={h.os ?? ''} onChange={(v) => setH((x) => ({ ...x, os: (v || undefined) as HostOs | undefined, rdp: v === 'windows' && !x.rdp ? { ...DEFAULT_RDP } : x.rdp }))}
                  options={[{ value: '', label: '지정 안 함' }, ...(Object.keys(OS_LABELS) as HostOs[]).map((k) => ({ value: k, label: OS_LABELS[k] }))]} />
              </Field>
            )}
            {(h.protocol === 'ssh' || (h.protocol === 'local' && (!isWindows || /wsl(\.exe)?$/i.test(h.local?.shell ?? '')))) && (
              <div className="persist-box">
                <div className="toggle">
                  <div className="t-label">
                    <span>세션 유지 (tmux)</span>
                    <small>창을 닫거나 앱을 꺼도 안에서 돌던 프로그램(Claude Code 등)이 계속 돕니다. 다시 열면 그 화면에 그대로 붙습니다{h.protocol === 'ssh' ? ' — 이전 세션이 있으면 이어 쓸 세션을 고르거나 새 세션을 열 수 있습니다' : ''}. {h.protocol === 'ssh' ? '서버에' : '이 PC에'} tmux 가 있어야 합니다{h.protocol === 'local' && isMac ? ' (brew install tmux)' : ''}.</small>
                  </div>
                  <Switch value={!!h.persist} onChange={(v) => set('persist', v)} />
                </div>
                {h.persist && h.protocol === 'ssh' && (
                  <div className="row">
                    <button className="btn sm" disabled={checking || !h.host.trim()} onClick={checkServer}><Search size={13} />{checking ? '확인 중...' : '서버 확인'}</button>
                    {!check && !checkErr && <span className="muted" style={{ fontSize: 12 }}>서버에 접속해 tmux 가 있는지 보고, 없으면 설치 명령을 알려 줍니다</span>}
                    {check?.installed && <span style={{ fontSize: 12.5, color: 'var(--ok)' }}><Check size={13} style={{ verticalAlign: -2 }} /> {check.version} 설치됨{check.os ? ` · ${check.os}` : ''}</span>}
                    {checkErr && <span className="err" style={{ fontSize: 12 }}>{checkErr}</span>}
                  </div>
                )}
                {h.persist && h.protocol === 'ssh' && check && !check.installed && (
                  <div className="notice warn" style={{ flexDirection: 'column' }}>
                    <div>서버에 tmux 가 없습니다{check.os ? ` (${check.os})` : ''}. {check.installCommand ? '아래 명령으로 설치하세요.' : '패키지 관리자를 찾지 못했습니다 — 서버 배포판에 맞게 tmux 를 설치하세요.'}</div>
                    {check.installCommand && <div className="code">{check.installCommand}</div>}
                    {check.needsAdmin && <div>이 계정은 root 가 아니고 sudo 도 없습니다. 서버 관리자에게 위 명령 실행을 요청하세요.</div>}
                    {check.installCommand && !check.needsAdmin && (
                      <div className="row">
                        <button className="btn sm primary" onClick={() => save(false, check.installCommand)}><SquareTerminal size={13} />저장하고 터미널에서 설치</button>
                        <button className="btn sm" onClick={() => { navigator.clipboard.writeText(check.installCommand!); st().toast('ok', '설치 명령을 복사했습니다') }}><Copy size={13} />복사</button>
                        <span className="muted" style={{ fontSize: 12 }}>새 탭에서 접속해 명령을 입력합니다. sudo 비밀번호는 터미널에서 직접 입력하세요.</span>
                      </div>
                    )}
                  </div>
                )}
                {h.persist && (
                  <div className="toggle">
                    <div className="t-label">
                      <span>tmux 마우스 모드 <HelpTip title="tmux 마우스 모드">켜면 휠로 tmux 기록을 스크롤합니다. 드래그 선택을 유지하려면 {isMac ? '⌥' : 'Shift'}+드래그를 사용하세요. 끄면 일반 드래그 선택을 유지하면서 휠로 tmux 기록을 스크롤합니다. 휠은 방향키로 전달하지 않으며, 아래 끝까지 내리면 입력 화면으로 돌아옵니다. 접속 중에도 패널 우클릭 메뉴에서 바꿀 수 있습니다.</HelpTip></span>
                      <small>켜면 휠로 기록 스크롤, 끄면 드래그 선택 유지</small>
                    </div>
                    <Switch value={h.persistMouse ?? true} onChange={(v) => set('persistMouse', v)} />
                  </div>
                )}
                {h.persist && (
                  <Field label="tmux 세션 이름 (선택)" hint={h.protocol === 'ssh' ? '비우면 별칭으로 만듭니다. 새 세션은 이름 뒤에 -2, -3 … 이 붙습니다. 완전히 끝내려면 그 창에서 exit' : '비우면 별칭·폴더 이름으로 만듭니다. 완전히 끝내려면 그 창에서 exit'}>
                    <input className="input mono" value={h.persistName ?? ''} onChange={(e) => set('persistName', e.target.value || undefined)} placeholder="자동" />
                  </Field>
                )}
              </div>
            )}
            <div className="grid2">
              <Field label="폴더" hint={newFolder !== null ? `${h.groupId ? groupPath(groups, h.groupId) : '최상위'} 아래에 만듭니다` : undefined}>
                {newFolder === null ? (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select className="select" style={{ flex: 1, minWidth: 0 }} value={h.groupId ?? ''} onChange={(e) => set('groupId', e.target.value || null)}>
                      <option value="">(최상위)</option>
                      {flatGroups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                    </select>
                    <button className="btn" onClick={() => setNewFolder('')} title="새 폴더 만들기"><Plus size={14} /></button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input className="input" style={{ flex: 1, minWidth: 0 }} autoFocus value={newFolder} placeholder="새 폴더 이름"
                      onChange={(e) => setNewFolder(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); addFolder() } }} />
                    <button className="btn primary" onClick={addFolder} disabled={!newFolder.trim()} title="만들기"><Check size={14} /></button>
                    <button className="btn" onClick={() => setNewFolder(null)} title="취소"><X size={14} /></button>
                  </div>
                )}
              </Field>
              <Field label="태그 (쉼표로 구분)">
                <input className="input" value={h.tags.join(', ')} onChange={(e) => set('tags', e.target.value.split(',').map((t) => t.trim()).filter(Boolean))} placeholder="web, nginx" />
              </Field>
            </div>
            <Field label="환경" hint="운영 서버는 빨간 테두리로 표시되고 위험 명령 실행 전에 확인을 받습니다">
              <Seg value={h.env ?? 'none'} onChange={(v) => set('env', v)} options={ENVS.map((e) => ({ value: e, label: <><span className="dot" style={{ background: ENV_COLORS[e] }} />{ENV_LABELS[e]}</> }))} />
            </Field>
            <Field label="색상 (지정하지 않으면 환경/폴더 색을 따름)"><ColorPick value={h.color} onChange={(v) => set('color', v)} /></Field>
            <Field label="기본 터미널 테마" hint="서버 설정과 함께 동기화됩니다. 접속한 뒤에는 탭 우클릭 메뉴에서 바꿀 수 있습니다.">
              <select className="select" value={h.terminalTheme ?? ''} onChange={(e) => set('terminalTheme', e.target.value || undefined)}>
                <option value="">앱 기본값 따르기</option>
                {Object.keys(TERMINAL_THEMES).map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
            </Field>
            <Field label="메모"><textarea className="textarea" rows={2} style={{ fontFamily: 'inherit' }} value={h.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></Field>
          </>
        )}

        {tab === 'auth' && (
          <>
            {!vault.unlocked && <div className="notice warn"><Lock size={15} />볼트가 잠겨 있습니다. 비밀번호나 키를 저장하려면 먼저 잠금을 해제하세요.</div>}
            <Field label="인증 방식">
              <Seg value={h.authType} onChange={(v) => set('authType', v)} options={[
                { value: 'password', label: '비밀번호' },
                { value: 'key', label: <><KeyRound size={13} />개인 키</> },
                { value: 'agent', label: 'SSH 에이전트 (Pageant)' },
                { value: 'ask', label: '매번 묻기' }
              ]} />
            </Field>
            {(h.authType === 'password' || h.authType === 'key') && (
              <Field label="계정 저장 방식">
                <Seg value={credMode} onChange={setCredMode} options={[{ value: 'own', label: '이 서버 전용' }, { value: 'shared', label: '공유 계정 선택' }]} />
              </Field>
            )}
            {credMode === 'shared' && (h.authType === 'password' || h.authType === 'key') ? (
              <Field label="저장된 계정" hint="같은 계정을 쓰는 서버 여러 대가 하나의 비밀번호를 공유합니다. 비밀번호를 바꾸면 모두 적용됩니다.">
                <select className="select" value={h.credentialId ?? ''} onChange={(e) => set('credentialId', e.target.value || null)}>
                  <option value="">선택하세요</option>
                  {creds.map((c) => <option key={c.id} value={c.id}>{c.name} {c.username ? `(${c.username})` : ''} · {c.kind === 'key' ? '키' : '비밀번호'}</option>)}
                </select>
                {cred?.kind === 'password' && <SecretInput key={cred.id} label="계정 비밀번호" field="password" value={sharedSecret} credentialId={cred.id} onLoaded={setSharedSecret} placeholder="••••••••  (눈 버튼으로 보기 — 바꾸려면 설정 → 보안·계정)" />}
              </Field>
            ) : h.authType === 'password' ? (
              <Field label="비밀번호" hint={cred ? '저장된 비밀번호가 있습니다. 눈 버튼으로 볼 수 있고, 바꾸려면 새로 입력하세요.' : '비워 두면 처음 접속할 때 묻고, 저장 여부를 선택할 수 있습니다.'}>
                <SecretInput label="비밀번호" field="password" value={password} onChange={setPassword} credentialId={cred?.id} onLoaded={(v) => { loaded.current.password = v; setPassword(v) }} placeholder={cred ? '••••••••  (저장됨 — 눈 버튼으로 보기)' : '비밀번호'} />
              </Field>
            ) : h.authType === 'key' ? (
              <>
                <Field label="개인 키" hint="OpenSSH(id_ed25519, id_rsa), PEM, PuTTY PPK v2 지원. 키 내용은 볼트에 암호화되어 저장됩니다.">
                  <div className="row">
                    <button className="btn" onClick={loadKey}><FileKey size={14} />키 파일 불러오기</button>
                    <span className="muted grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{keyPath || (cred?.kind === 'key' ? '저장된 키 사용 중' : '선택된 키 없음')}</span>
                  </div>
                </Field>
                <Field label="또는 키 내용 붙여넣기">
                  <textarea className="textarea" rows={4} value={keyText} onChange={(e) => setKeyText(e.target.value)} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" />
                </Field>
                <Field label="키 암호 (있는 경우)"><SecretInput label="키 암호" field="passphrase" value={passphrase} onChange={setPassphrase} credentialId={cred?.kind === 'key' ? cred.id : undefined} onLoaded={(v) => { loaded.current.passphrase = v; setPassphrase(v) }} /></Field>
              </>
            ) : h.authType === 'agent' ? (
              <div className="notice">{isMac ? 'macOS의 ssh-agent(SSH_AUTH_SOCK)를 사용합니다. 키체인에 넣은 키는 ssh-add --apple-use-keychain 으로 등록해 두세요.' : 'Windows에서는 Pageant, 그 외에는 SSH_AUTH_SOCK 에이전트를 사용합니다.'} 에이전트 인증이 실패하면 비밀번호를 묻습니다.</div>
            ) : (
              <div className="notice">접속할 때마다 비밀번호를 묻습니다. 입력 창에서 "저장"을 선택하면 다음부터 자동으로 로그인됩니다.</div>
            )}
            <HostTotpEditor value={h.totp} onChange={(v) => set('totp', v)} />
          </>
        )}

        {tab === 'adv' && (
          <>
            {h.protocol === 'telnet' && <HostTotpEditor terminalOnly value={h.totp} onChange={(v) => set('totp', v)} />}
            {h.protocol === 'ssh' && (
              <Field label="점프 호스트 (배스천 경유)" hint="이 서버에 접속하기 전에 먼저 거쳐 갈 서버입니다 (ProxyJump).">
                <select className="select" value={jumpInline ? '__inline' : h.jumpHostId ?? ''} onChange={(e) => {
                  const v = e.target.value
                  if (v === '__inline') setH((x) => ({ ...x, jumpHostId: null, jump: x.jump ?? { host: '', port: 22, username: x.username || '', authType: 'key', credentialId: null } }))
                  else setH((x) => ({ ...x, jumpHostId: v || null, jump: null }))
                }}>
                  <option value="">사용 안 함</option>
                  <option value="__inline">직접 입력 (베스천을 따로 등록하지 않음)</option>
                  {hosts.filter((x) => x.id !== h.id && x.protocol === 'ssh').map((x) => <option key={x.id} value={x.id}>{x.alias} ({x.host})</option>)}
                </select>
              </Field>
            )}
            {h.protocol === 'ssh' && jumpInline && (
              <div className="jump-inline">
                <div className="grid3">
                  <Field label="베스천 주소">
                    <input className="input mono" autoFocus={!jump.host} value={jump.host} onChange={(e) => {
                      const v = e.target.value
                      const m = v.match(/^([^@\s]+)@([^:\s]+)(?::(\d+))?$/)
                      if (m) setJump({ username: m[1], host: m[2], ...(m[3] ? { port: +m[3] } : {}) }); else setJump({ host: v })
                    }} placeholder="3.37.115.13  또는  ubuntu@host" />
                  </Field>
                  <Field label="포트"><input className="input mono" type="number" value={jump.port} onChange={(e) => setJump({ port: +e.target.value || 22 })} /></Field>
                  <Field label="사용자 이름"><input className="input mono" value={jump.username} onChange={(e) => setJump({ username: e.target.value })} placeholder="ubuntu" /></Field>
                </div>
                <Field label="베스천 인증">
                  <Seg value={jump.authType} onChange={(v) => setJump({ authType: v })} options={[
                    { value: 'key', label: <><KeyRound size={13} />개인 키</> },
                    { value: 'password', label: '비밀번호' },
                    { value: 'agent', label: 'SSH 에이전트' },
                    { value: 'ask', label: '매번 묻기' }
                  ]} />
                </Field>
                {jump.authType === 'key' && (
                  <div className="grid2">
                    <Field label="베스천 개인 키" hint={isMac ? '~/.ssh 는 숨김 폴더입니다 — 파일 창에서 ⇧⌘G 로 경로를 입력하세요' : undefined}>
                      <div className="row">
                        <button className="btn" onClick={loadJumpKey}><FileKey size={14} />키 파일 불러오기</button>
                        <span className="muted grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{jKeyPath.split(/[\\/]/).pop() || (jumpCred?.kind === 'key' ? '저장된 키 사용 중' : '선택된 키 없음')}</span>
                      </div>
                    </Field>
                    <Field label="키 암호 (있는 경우)"><SecretInput label="키 암호" field="passphrase" value={jPassphrase} onChange={setJPassphrase} credentialId={jumpCred?.kind === 'key' ? jumpCred.id : undefined} onLoaded={(v) => { loaded.current.jPassphrase = v; setJPassphrase(v) }} /></Field>
                  </div>
                )}
                {jump.authType === 'password' && (
                  <Field label="베스천 비밀번호" hint={jumpCred ? '저장된 비밀번호가 있습니다. 바꾸려면 새로 입력하세요.' : undefined}>
                    <SecretInput label="비밀번호" field="password" value={jPassword} onChange={setJPassword} credentialId={jumpCred?.id} onLoaded={(v) => { loaded.current.jPassword = v; setJPassword(v) }} placeholder={jumpCred ? '••••••••  (저장됨 — 눈 버튼으로 보기)' : '비밀번호'} />
                  </Field>
                )}
                {!vault.unlocked && (jump.authType === 'key' || jump.authType === 'password') && <div className="notice warn"><Lock size={15} />볼트가 잠겨 있어 베스천 키·비밀번호를 저장할 수 없습니다.</div>}
                <div className="muted" style={{ fontSize: 12 }}>이 서버에 접속할 때 위 베스천을 먼저 거칩니다. 베스천은 서버 목록에 따로 생기지 않습니다.</div>
              </div>
            )}
            {(h.protocol === 'ssh' || h.protocol === 'telnet') && (
              <Field label="프록시" hint={h.protocol === 'ssh' && (h.jump || h.jumpHostId) ? '점프 호스트를 쓰면 이 PC 에서 첫 번째 베스천으로 갈 때 프록시를 거칩니다 (등록된 점프 호스트에 프록시가 따로 있으면 그것을 씁니다).' : '회사망 등에서 서버로 바로 나갈 수 없을 때 거쳐 갈 프록시입니다.'}>
                <Seg value={h.proxy ? proxy.type : 'none'} onChange={(v) => {
                  if (v === 'none') return set('proxy', null)
                  // 직접 바꾼 포트는 두고, 기본 포트였으면 새 종류의 기본 포트로
                  const keepPort = h.proxy && h.proxy.port !== proxyPort(h.proxy.type)
                  setProxy({ type: v as ProxyType, port: keepPort ? proxy.port : proxyPort(v as ProxyType) })
                }} options={[
                  { value: 'none', label: '사용 안 함' },
                  { value: 'socks5', label: 'SOCKS5' },
                  { value: 'http', label: 'HTTP' },
                  { value: 'https', label: 'HTTPS' },
                  { value: 'socks4', label: 'SOCKS4' }
                ]} />
              </Field>
            )}
            {(h.protocol === 'ssh' || h.protocol === 'telnet') && h.proxy && (
              <div className="jump-inline">
                <div className="grid3">
                  <Field label="프록시 주소">
                    <input className="input mono" autoFocus={!proxy.host} value={proxy.host} onChange={(e) => pasteProxy(e.target.value)} placeholder="127.0.0.1  또는  socks5://user@host:1080" />
                  </Field>
                  <Field label="포트"><input className="input mono" type="number" value={proxy.port} onChange={(e) => setProxy({ port: +e.target.value || 0 })} /></Field>
                  <Field label={proxy.type === 'socks4' ? '사용자 ID (선택)' : '사용자 이름 (선택)'}><input className="input mono" value={proxy.username ?? ''} onChange={(e) => setProxy({ username: e.target.value })} placeholder="인증 없으면 비움" /></Field>
                </div>
                {proxy.type !== 'socks4' && !!proxy.username?.trim() && (
                  <Field label="프록시 비밀번호" hint={proxyCred ? '저장된 비밀번호가 있습니다. 바꾸려면 새로 입력하세요.' : '볼트에 암호화해 저장합니다.'}>
                    <SecretInput label="비밀번호" field="password" value={pPassword} onChange={setPPassword} credentialId={proxyCred?.id} onLoaded={(v) => { loaded.current.pPassword = v; setPPassword(v) }} placeholder={proxyCred ? '••••••••  (저장됨 — 눈 버튼으로 보기)' : '비밀번호'} />
                  </Field>
                )}
                {proxy.type === 'https' && (
                  <div className="toggle">
                    <div className="t-label">
                      <span>인증서 확인 건너뛰기</span>
                      <small>사내 자체 서명 인증서처럼 확인할 수 없는 프록시 인증서도 받아들입니다. 중간에서 가로채도 알 수 없게 되니, 믿을 수 있는 망에서만 켜세요. (SSH 서버 자체는 호스트 키로 따로 확인합니다)</small>
                    </div>
                    <Switch value={!!proxy.insecure} onChange={(v) => setProxy({ insecure: v || undefined })} />
                  </div>
                )}
                {proxy.type !== 'socks4' && !!proxy.username?.trim() && !vault.unlocked && <div className="notice warn"><Lock size={15} />볼트가 잠겨 있어 프록시 비밀번호를 저장할 수 없습니다.</div>}
                <div className="muted" style={{ fontSize: 12 }}>
                  {proxy.type === 'http' || proxy.type === 'https' ? `${proxy.type === 'https' ? '프록시까지 TLS 로 암호화하고 그 안에서 ' : ''}HTTP CONNECT 로 터널을 엽니다. 프록시가 SSH 포트(22 등)로 가는 CONNECT 를 허용해야 합니다. 인증이 없는 프록시면 사용자 이름을 비워 두세요.` : proxy.type === 'socks5' ? '서버 주소 이름 풀기도 프록시가 합니다 (socks5h 와 같음).' : 'SOCKS4a 로 접속합니다 — 주소 이름 풀기는 프록시가 합니다. 비밀번호 인증은 없습니다.'}
                </div>
              </div>
            )}
            <Field label={h.protocol === 'local' ? '셸 시작 후 자동 실행 명령' : '접속 후 자동 실행 명령'} hint={<>여러 줄이면 한 줄씩 보내고, 출력이 멈추면(프롬프트) 다음 줄을 보냅니다. 비밀번호 프롬프트가 나오면 남은 줄은 보내지 않습니다. 빈 줄과 # 주석은 건너뜁니다.{h.persist && h.protocol !== 'telnet' && h.protocol !== 'serial' ? ' 세션 유지가 켜져 있으면 tmux 세션을 처음 만들 때만 1초 간격으로 실행됩니다 — 다시 붙을 때는 돌던 프로그램에 그대로 붙습니다.' : h.protocol === 'local' ? ' 창을 열 때마다 실행됩니다.' : ''}</>}>
              <textarea className="textarea" rows={Math.min(8, Math.max(3, (h.startupCommand ?? '').split('\n').length + 1))} spellCheck={false} value={h.startupCommand ?? ''} onChange={(e) => set('startupCommand', e.target.value)} placeholder={h.protocol === 'local' ? 'nvm use\nclaude --continue' : 'export LANG=ko_KR.UTF-8\nexport TZ=Asia/Seoul\ncd /var/www'} />
            </Field>
            {h.protocol === 'local' ? (
              <Field label="터미널 종류"><input className="input mono" value={h.termType} onChange={(e) => set('termType', e.target.value)} /></Field>
            ) : (
              h.protocol !== 'serial' && <Field label="Keepalive (초)"><input className="input mono" type="number" value={h.keepaliveSec} onChange={(e) => set('keepaliveSec', +e.target.value || 0)} /></Field>
            )}
            {(h.protocol === 'ssh' || h.protocol === 'telnet') && (
              <div className="persist-box">
                <div className="toggle">
                  <div className="t-label">
                    <span className="idle-help-label">유휴 방지 명령 (TMOUT 대응)
                      <span className="idle-help-anchor" ref={idleHelpRef}>
                        <button type="button" className="ibtn sm" ref={idleHelpButtonRef} title="유휴 방지 도움말" aria-label="유휴 방지 도움말" aria-haspopup="dialog" aria-expanded={idleHelpOpen} aria-controls={idleHelpOpen ? 'idle-help-popup' : undefined} onClick={() => setIdleHelpOpen((open) => !open)}><CircleHelp size={14} /></button>
                        {idleHelpOpen && <span id="idle-help-popup" className="idle-help-popup" role="dialog" aria-labelledby="idle-help-title">
                          <span className="idle-help-head"><strong id="idle-help-title">유휴 방지 명령 안내</strong><button type="button" className="ibtn sm" autoFocus aria-label="도움말 닫기" onClick={dismissIdleHelp}><X size={14} /></button></span>
                          <span>Keepalive는 연결만 유지하므로 셸의 TMOUT을 막지 못합니다. 유휴 방지를 켜면 셸 프롬프트에서 입력이 없을 때 명령을 대신 보냅니다.</span>
                          <span>vi·less 같은 프로그램 실행 중이거나 입력하던 줄이 있으면 보내지 않습니다. ksh의 “shell will time out” 경고가 보이면 간격과 상관없이 바로 보냅니다. tmux 세션 유지 창에서는 동작하지 않습니다.</span>
                          <span>간격은 서버의 TMOUT보다 짧게 설정하세요. 보낼 명령을 비우면 Enter만 보냅니다.</span>
                        </span>}
                      </span>
                    </span>
                  </div>
                  <Switch value={!!h.idleCommandSec} onChange={(v) => set('idleCommandSec', v ? 240 : undefined)} />
                </div>
                {!!h.idleCommandSec && (
                  <>
                    <div className="grid2">
                      <Field label="간격 (초)" hint="서버의 TMOUT 보다 짧게">
                        <input className="input mono" type="number" min={10} value={h.idleCommandSec} onChange={(e) => set('idleCommandSec', +e.target.value || 10)} onBlur={() => set('idleCommandSec', Math.max(10, h.idleCommandSec ?? 10))} />
                      </Field>
                      <Field label="보낼 명령" hint="비우면 Enter 만 보냅니다. 기록에 남기 싫으면 비우세요">
                        <input className="input mono" value={h.idleCommand ?? 'date'} onChange={(e) => set('idleCommand', e.target.value)} />
                      </Field>
                    </div>
                    <Field label="셸 프롬프트 예시" hint={<>기본 자동 인식에 추가로 사용합니다. *는 같은 줄에서 바뀌는 사용자명·서버명·경로 등을 뜻하며, 줄바꿈은 실제 프롬프트와 맞춰 주세요. 비우면 기본 자동 인식만 사용합니다.<br />예: username@hostname [/dir/dir2] 뒤에 커서가 오는 형태입니다. 커서를 뜻하는 _는 입력하지 마세요.</>}>
                      <textarea className="textarea mono" aria-label="셸 프롬프트 예시" rows={3} maxLength={1000} spellCheck={false} value={h.shellPromptExample ?? DEFAULT_SHELL_PROMPT_EXAMPLE} onChange={(e) => set('shellPromptExample', e.target.value)} />
                      <div><button type="button" className="btn sm" onClick={() => set('shellPromptExample', undefined)}>기본 예시로 복원</button></div>
                    </Field>
                  </>
                )}
              </div>
            )}
            {(h.protocol === 'ssh' || h.protocol === 'telnet') && (
              <Field label="끊기면 자동 재접속" hint="앱 설정 따르기를 고르면 설정 → 연결의 값을 씁니다. 꺼져 있어도 끊긴 창에서 Enter 를 누르면 다시 접속합니다.">
                <Seg<'app' | 'on' | 'off'> value={h.autoReconnect === undefined ? 'app' : h.autoReconnect ? 'on' : 'off'}
                  onChange={(v) => set('autoReconnect', v === 'app' ? undefined : v === 'on')}
                  options={[{ value: 'app', label: `앱 설정 따르기 (${appAutoReconnect ? '켜짐' : '꺼짐'})` }, { value: 'on', label: '켜기' }, { value: 'off', label: '끄기' }]} />
              </Field>
            )}
            {(h.protocol === 'ssh' || h.protocol === 'telnet') && <div className="persist-box">
              <Field label="자동 재접속 재시도 규칙" hint="자동 재접속 켜기/끄기와 별도로, 시간·증가 방식·횟수를 서버별로 지정합니다.">
                <Seg<'app' | 'custom'> value={h.reconnectPolicy ? 'custom' : 'app'}
                  onChange={(mode) => set('reconnectPolicy', mode === 'app' ? undefined : normalizeReconnectPolicy(appReconnectPolicy))}
                  options={[{ value: 'app', label: '앱 기본 규칙' }, { value: 'custom', label: '서버별 규칙' }]} />
              </Field>
              <ReconnectPolicyEditor value={h.reconnectPolicy ?? appReconnectPolicy} disabled={!h.reconnectPolicy} onChange={(policy) => set('reconnectPolicy', policy)} />
            </div>}
            <Field label="세션 로그 저장" hint="앱 설정 따르기를 고르면 설정 → 세션 로그의 값을 씁니다. 새 연결부터 적용됩니다.">
              <Seg<'app' | 'on' | 'off'> value={h.sessionLog === undefined ? 'app' : h.sessionLog ? 'on' : 'off'}
                onChange={(v) => set('sessionLog', v === 'app' ? undefined : v === 'on')}
                options={[{ value: 'app', label: `앱 설정 따르기 (${appSessionLog ? '켜짐' : '꺼짐'})` }, { value: 'on', label: '켜기' }, { value: 'off', label: '끄기' }]} />
            </Field>
            {(h.sessionLog ?? appSessionLog) && <div className="persist-box">
              <div className="toggle">
                <div className="t-label"><span>로그 고급 설정</span><small>이 서버만 저장 폴더·형식·회전·보관 규칙을 따로 정합니다. 끄면 앱의 기본 로그 규칙을 따릅니다.</small></div>
                <Switch value={!!h.sessionLogOptions} onChange={(v) => set('sessionLogOptions', v ? normalizeSessionLogOptions(appSessionLogOptions) : undefined)} />
              </div>
              {h.sessionLogOptions && <SessionLogOptionsEditor value={h.sessionLogOptions} onChange={(o) => set('sessionLogOptions', o)} />}
            </div>}
            {h.protocol === 'ssh' && <div className="persist-box ssh-config-sync">
              <div className="toggle">
                <div className="t-label"><span>.ssh/config 동기화</span><small>켜면 이 서버를 ~/.ssh/config 에서 읽는 ~/.ssh/brightterm.conf 에 씁니다. 터미널에서 ssh·scp·VS Code Remote 로 같은 이름을 쓸 수 있습니다. 별칭·그룹·태그·메모는 주석으로 남고, 비밀번호·개인 키는 쓰지 않습니다.</small></div>
                <Switch value={!!h.sshConfig} onChange={(v) => set('sshConfig', v || undefined)} />
              </div>
              {h.sshConfig && <>
                <Field label="Host 이름" hint={sshNameError ?? `터미널에서 ssh ${sshPreview} 로 접속합니다. 비우면 별칭에서 만듭니다. 이름이 겹치면 -2 를 붙입니다.`}>
                  <input className="input mono" value={h.sshConfigName ?? ''} placeholder={defaultSshName(h)} onChange={(e) => set('sshConfigName', e.target.value || undefined)} />
                </Field>
                {h.authType === 'key' && <div className="muted small">개인 키는 BrightTerm 볼트에만 있어 ssh 에서 바로 쓰지 못합니다. ssh-agent 에 키를 올리거나 ~/.ssh/config 에 IdentityFile 을 따로 지정하세요.</div>}
              </>}
              {sshStatus && !sshStatus.auto && (h.sshConfig || sshApplied) && <div className="row ssh-config-manual">
                <span className="muted small grow">이 PC는 설정 → 연결에서 자동 동기화가 꺼져 있습니다. {sshApplied ? '이 서버는 config 에 반영되어 있습니다.' : '이 서버는 아직 config 에 없습니다.'} {h.sshConfig ? '지금 값으로 반영하려면 버튼을 누르세요.' : '동기화를 껐으므로 버튼으로 이 서버만 뺄 수 있습니다.'}</span>
                <button className="btn" onClick={() => void applySshConfig()}>{h.sshConfig ? (sshApplied ? 'config 다시 반영' : 'config에 반영') : 'config에서 빼기'}</button>
              </div>}
              {sshStatus && (h.sshConfig || sshApplied) && <div className={sshStatus.error ? 'err small' : 'muted small'}>
                {sshStatus.error ? `동기화 실패: ${sshStatus.error}` : `${sshStatus.auto ? '자동 동기화' : '수동 반영'} · 현재 ${sshStatus.count}개 서버 반영됨 · ${sshStatus.file || '~/.ssh/brightterm.conf'}`}
              </div>}
            </div>}
          </>
        )}

        {tab === 'rdp' && (
          <RdpOptionsEditor host={h} onChange={(o) => set('rdp', o)} creds={creds} password={rPassword} onPassword={setRPassword} vaultUnlocked={vault.unlocked}
            secretInput={(p) => <SecretInput label="RDP 비밀번호" field="password" value={p.value} onChange={p.onChange} credentialId={p.credentialId} onLoaded={(v) => { loaded.current.rPassword = v; setRPassword(v) }} placeholder={p.credentialId ? '••••••••  (저장됨 — 눈 버튼으로 보기)' : '비밀번호'} />} />
        )}

        {tab === 'term' && (
          <>
            <Field label="서버 프로그램에 마우스 입력 전달" hint="끄면 tmux·vim 등이 요청해도 클릭·이동·휠을 서버에 보내지 않습니다. 일반 텍스트 선택과 스크롤을 사용합니다. 저장하면 열린 연결에도 적용됩니다 (데스크톱).">
              <Switch value={h.mouseReporting !== false} onChange={(v) => set('mouseReporting', v)} />
            </Field>
            <Field label="서버 종류 템플릿" hint={preset ? preset.hint : '사용자 지정 — 아래 값을 직접 바꿨습니다. 템플릿을 누르면 그 값으로 돌아갑니다.'}>
              <div className="seg">
                {TERMINAL_PRESETS.map((p) => (
                  <button type="button" key={p.id} className={preset?.id === p.id ? 'on' : ''} title={p.hint} onClick={() => setH((x) => applyPreset(x, p))}>{p.label}</button>
                ))}
              </div>
            </Field>
            <div className="grid2">
              <Field label="문자 인코딩" hint="한글이 깨지면 서버의 locale(LANG) 에 맞추세요. 예: ko_KR.UTF-8 → UTF-8, ko_KR.eucKR·IBM-eucKR → EUC-KR">
                <select className="select" value={h.encoding} onChange={(e) => set('encoding', e.target.value as Host['encoding'])}>
                  {ENCODINGS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                </select>
              </Field>
              {h.protocol !== 'serial' && (
                <Field label="터미널 종류 (TERM)" hint="화면이 깨지거나 vi·smitty 가 이상하면 xterm 또는 vt100 으로">
                  <input className="input mono" list="term-types" value={h.termType} onChange={(e) => set('termType', e.target.value)} />
                  <datalist id="term-types">{['xterm-256color', 'xterm', 'vt100', 'vt220', 'ansi', 'dtterm', 'aixterm', 'linux', 'screen-256color'].map((t) => <option key={t} value={t} />)}</datalist>
                </Field>
              )}
            </div>
            <Field label="Backspace 키" hint={h.protocol === 'ssh' ? 'SSH 는 접속할 때 서버의 stty erase 도 이 값으로 맞춥니다. 그래도 안 되면 서버 .profile 의 stty erase 를 확인하세요.' : '서버의 stty erase 값과 같아야 지워집니다. Ctrl+Backspace 는 반대 코드를 보냅니다.'}>
              <Seg value={keys.backspace} onChange={(v) => setKeys({ backspace: v })} options={[{ value: 'del', label: '^? DEL (0x7F) — Linux' }, { value: 'ctrl-h', label: '^H (0x08) — AIX·HP-UX' }]} />
            </Field>
            <div className="grid2">
              <Field label="Delete 키">
                <Seg value={keys.delete} onChange={(v) => setKeys({ delete: v })} options={[{ value: 'vt220', label: 'ESC[3~' }, { value: 'del', label: '^? DEL' }]} />
              </Field>
              <Field label="Home / End 키">
                <Seg value={keys.homeEnd} onChange={(v) => setKeys({ homeEnd: v })} options={[{ value: 'xterm', label: 'xterm (ESC[H)' }, { value: 'vt220', label: 'vt220 (ESC[1~)' }]} />
              </Field>
            </div>
            {h.protocol !== 'serial' && (
              <Field label="Enter 키" hint="일부 텔넷 장비는 CRLF 를 기다립니다">
                <Seg value={keys.enter} onChange={(v) => setKeys({ enter: v })} options={[{ value: 'CR', label: 'CR' }, { value: 'CRLF', label: 'CRLF' }, { value: 'LF', label: 'LF' }]} />
              </Field>
            )}
          </>
        )}

        {tab === 'fw' && (
          <>
            <div className="notice">L: 내 PC의 포트 → 서버에서 접근 가능한 주소 (예: 로컬 3307 → DB 3306). R: 서버의 포트 → 내 PC 쪽 주소.</div>
            <table className="fw-table">
              <thead><tr><th>종류</th><th>바인드 주소</th><th>포트</th><th>대상 호스트</th><th>대상 포트</th><th /></tr></thead>
              <tbody>
                {h.forwards.map((f, i) => (
                  <tr key={f.id}>
                    <td><select className="select" value={f.type} onChange={(e) => set('forwards', h.forwards.map((x, j) => j === i ? { ...x, type: e.target.value as 'L' | 'R' } : x))}><option>L</option><option>R</option></select></td>
                    <td><input className="input mono" value={f.bindHost} onChange={(e) => set('forwards', h.forwards.map((x, j) => j === i ? { ...x, bindHost: e.target.value } : x))} /></td>
                    <td><input className="input mono" type="number" value={f.bindPort} onChange={(e) => set('forwards', h.forwards.map((x, j) => j === i ? { ...x, bindPort: +e.target.value } : x))} /></td>
                    <td><input className="input mono" value={f.destHost} onChange={(e) => set('forwards', h.forwards.map((x, j) => j === i ? { ...x, destHost: e.target.value } : x))} /></td>
                    <td><input className="input mono" type="number" value={f.destPort} onChange={(e) => set('forwards', h.forwards.map((x, j) => j === i ? { ...x, destPort: +e.target.value } : x))} /></td>
                    <td><button className="ibtn sm" onClick={() => set('forwards', h.forwards.filter((_, j) => j !== i))}><Trash2 size={13} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div><button className="btn sm" onClick={() => set('forwards', [...h.forwards, { id: crypto.randomUUID(), type: 'L', bindHost: '127.0.0.1', bindPort: 8080, destHost: 'localhost', destPort: 80 }])}><Plus size={13} />포워딩 추가</button></div>
          </>
        )}
      </div>
    </Modal>
  )
}

export function GroupEditor({ group, parentId }: { group?: Group; parentId?: string | null }): JSX.Element {
  const groups = useApp((s) => s.groups)
  const [g, setG] = useState<Group>(() => group ? { ...group } : { id: crypto.randomUUID(), parentId: parentId ?? null, name: '', sort: groups.length, env: 'none' })
  const close = (): void => useApp.setState({ dialog: null })
  const save = (): void => {
    if (!g.name.trim()) return
    useApp.getState().upsertGroup({ ...g, name: g.name.trim() })
    close()
  }
  return (
    <Modal title={group ? '폴더 편집' : '새 폴더'} onClose={close} size="sm"
      foot={<><button className="btn" onClick={close}>취소</button><button className="btn primary" onClick={save} disabled={!g.name.trim()}>저장</button></>}>
      <div className="modal-body">
        <Field label="이름"><input className="input" autoFocus value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save()} placeholder="예: 헤펠레코리아" /></Field>
        <Field label="상위 폴더">
          <select className="select" value={g.parentId ?? ''} onChange={(e) => setG({ ...g, parentId: e.target.value || null })}>
            <option value="">(최상위)</option>
            {groups.filter((x) => x.id !== g.id).map((x) => <option key={x.id} value={x.id}>{groupPath(groups, x.id)}</option>)}
          </select>
        </Field>
        <Field label="환경" hint="폴더 안의 서버가 이 환경 색을 물려받습니다">
          <Seg value={g.env ?? 'none'} onChange={(v) => setG({ ...g, env: v })} options={ENVS.map((e) => ({ value: e, label: <><span className="dot" style={{ background: ENV_COLORS[e] }} />{ENV_LABELS[e]}</> }))} />
        </Field>
        <Field label="색상"><ColorPick value={g.color} onChange={(v) => setG({ ...g, color: v })} /></Field>
      </div>
    </Modal>
  )
}
