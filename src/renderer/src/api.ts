import type {
  AdhocTarget, ClipboardInfo, CredentialInput, CredentialMeta, CredentialSecret, GitSyncConfig, GitSyncStatus, GitSyncPreviewResult, Host, ImportCandidate, LaunchItem, LocalPublicKey, RdpCheck, ServerEnv, SessionInfo, SessionMetrics, SftpEntry, SshConfigStatus, StoreData, TmuxCheck, TmuxPick, TotpCode, TotpInput, Transfer, UiRequest, UpdateInfo, VaultStatus, LicenseStatus
} from '@shared/types'

interface Bt {
  call<T>(ch: string, ...args: unknown[]): Promise<T>
  on(ch: string, cb: (...a: never[]) => void): () => void
  write(id: string, data: string): void
  resize(id: string, cols: number, rows: number): void
  respond(reqId: string, value: unknown): void
  pathForFile(f: File): string
  platform: string
}

declare global {
  interface Window { bt: Bt }
}

const bt = window.bt

export const api = {
  platform: bt.platform,
  write: bt.write,
  resize: bt.resize,
  respond: bt.respond,
  pathForFile: bt.pathForFile,
  on: {
    gitSync: (cb: (s: GitSyncStatus) => void) => bt.on('git-sync:changed', cb as never),
    data: (cb: (id: string, data: string) => void) => bt.on('session:data', cb as never),
    state: (cb: (info: SessionInfo) => void) => bt.on('session:state', cb as never),
    request: (cb: (r: UiRequest) => void) => bt.on('ui:request', cb as never),
    transfer: (cb: (t: Transfer) => void) => bt.on('transfer:update', cb as never),
    vault: (cb: (unlocked: boolean) => void) => bt.on('vault:changed', cb as never),
    storeChanged: (cb: () => void) => bt.on('store:changed', cb as never),
    toast: (cb: (t: { kind: 'ok' | 'error' | 'info'; text: string }) => void) => bt.on('toast', cb as never),
    menu: (cb: (action: string) => void) => bt.on('menu:action', cb as never),
    update: (cb: (u: UpdateInfo | null) => void) => bt.on('update:changed', cb as never),
    launch: (cb: () => void) => bt.on('launch:pending', cb as never),
    launchClosed: (cb: (sessionId: string) => void) => bt.on('launch:closed', cb as never)
  },
  store: {
    get: () => bt.call<StoreData>('store:get'),
    patch: (p: Partial<StoreData>) => bt.call<void>('store:patch', p)
  },
  gitSync: {
    status: () => bt.call<GitSyncStatus>('git-sync:status'),
    configure: (c: GitSyncConfig) => bt.call<GitSyncStatus>('git-sync:configure', c),
    sync: () => bt.call<GitSyncStatus>('git-sync:now'),
    preview: (password?: string) => bt.call<GitSyncPreviewResult>('git-sync:preview', password),
    resolve: (choice: 'local' | 'remote', password?: string, previewToken?: string) => bt.call<GitSyncStatus>('git-sync:resolve', choice, password, previewToken)
  },
  vault: {
    status: () => bt.call<VaultStatus>('vault:status'),
    setup: (pw: string) => bt.call<{ recoveryCode: string }>('vault:setup', pw),
    unlock: (pw: string) => bt.call<boolean>('vault:unlock', pw),
    unlockOs: () => bt.call<boolean>('vault:unlockOs'),
    recover: (code: string, pw: string) => bt.call<boolean>('vault:recover', code, pw),
    lock: () => bt.call<void>('vault:lock'),
    changePassword: (a: string, b: string) => bt.call<boolean>('vault:changePassword', a, b),
    setOsUnlock: (en: boolean) => bt.call<void>('vault:setOsUnlock', en)
  },
  cred: {
    list: () => bt.call<CredentialMeta[]>('cred:list'),
    get: (id: string) => bt.call<CredentialSecret | null>('cred:get', id),
    save: (c: CredentialInput) => bt.call<CredentialMeta>('cred:save', c),
    remove: (id: string) => bt.call<void>('cred:delete', id)
  },
  totp: {
    /** 비밀키는 Base32 또는 otpauth:// URI — 수정할 때 비우면 그대로 둔다 */
    save: (t: TotpInput) => bt.call<CredentialMeta>('totp:save', t),
    /** 지금 코드 — 볼트가 잠겨 있으면 빈 목록 */
    codes: (ids?: string[]) => bt.call<TotpCode[]>('totp:codes', ids)
  },
  session: {
    metrics: (id: string) => bt.call<SessionMetrics | null>('session:metrics', id),
    env: (id: string) => bt.call<ServerEnv | null>('session:env', id),
    open: (o: { hostId?: string; adhoc?: AdhocTarget; cols?: number; rows?: number; tmux?: TmuxPick; run?: string; launch?: string }) => bt.call<SessionInfo>('session:open', o),
    close: (id: string, killTmux?: boolean) => bt.call<void>('session:close', id, killTmux),
    reconnect: (id: string) => bt.call<void>('session:reconnect', id),
    connectLog: (id: string) => bt.call<string>('session:connectLog', id),
    tmuxMouse: (id: string, on: boolean) => bt.call<void>('session:tmuxMouse', id, on),
    tmuxScroll: (id: string, lines: number) => bt.call<void>('session:tmuxScroll', id, lines)
  },
  launch: {
    take: () => bt.call<LaunchItem[]>('launch:take')
  },
  sshKey: {
    list: () => bt.call<LocalPublicKey[]>('sshkey:list'),
    install: (hostId: string, pubPath: string) => bt.call<'added' | 'exists'>('sshkey:install', hostId, pubPath)
  },
  sshConfig: {
    status: () => bt.call<SshConfigStatus>('sshconfig:status'),
    sync: () => bt.call<SshConfigStatus>('sshconfig:sync'),
    apply: (host: Host) => bt.call<SshConfigStatus>('sshconfig:apply', host)
  },
  rdp: {
    check: (host: Host) => bt.call<RdpCheck>('rdp:check', host),
    open: (hostId: string, openIn?: 'tab' | 'window') => bt.call<{ mode: 'builtin' | 'external'; check: RdpCheck; tab?: { token: string; hostId: string; title: string; color?: string } }>('rdp:open', hostId, openIn),
    close: (token: string) => bt.call<void>('rdp:close', token)
  },
  persist: {
    check: (host: Host) => bt.call<TmuxCheck>('persist:check', host)
  },
  host: {
    /** 서버 편집 창의 연결 테스트 — secret 은 아직 저장하지 않은 비밀번호·키 */
    test: (host: Host, secret?: CredentialSecret) => bt.call<{ ms: number; detail: string }>('host:test', host, secret)
  },
  sftp: {
    home: (id: string) => bt.call<string>('sftp:home', id),
    list: (id: string, path: string) => bt.call<{ path: string; entries: SftpEntry[] }>('sftp:list', id, path),
    mkdir: (id: string, path: string) => bt.call<void>('sftp:mkdir', id, path),
    rename: (id: string, a: string, b: string) => bt.call<void>('sftp:rename', id, a, b),
    remove: (id: string, paths: string[]) => bt.call<void>('sftp:remove', id, paths),
    chmod: (id: string, path: string, mode: number) => bt.call<void>('sftp:chmod', id, path, mode),
    upload: (id: string, locals: string[], dir: string) => bt.call<string[]>('sftp:upload', id, locals, dir),
    uploadPick: (id: string, dir: string) => bt.call<string[]>('sftp:uploadPick', id, dir),
    download: (id: string, remotes: string[], localDir?: string) => bt.call<string | false>('sftp:download', id, remotes, localDir),
    preview: (id: string, path: string) => bt.call<{ kind: 'image' | 'text'; data: string } | null>('sftp:preview', id, path),
    edit: (id: string, path: string) => bt.call<string>('sftp:edit', id, path),
    uploadForPrompt: (id: string, src: { kind: 'clipboardImage' } | { kind: 'files'; paths: string[] } | { kind: 'buffer'; name: string; data: Uint8Array }) =>
      bt.call<string[]>('sftp:uploadForPrompt', id, src)
  },
  clip: {
    info: () => bt.call<ClipboardInfo>('clip:info'),
    hasImage: () => bt.call<boolean>('clip:hasImage'),
    writeText: (t: string) => bt.call<void>('clip:writeText', t),
    readText: () => bt.call<string>('clip:readText')
  },
  dialog: {
    readKeyFile: () => bt.call<{ path: string; text: string } | null>('dialog:readKeyFile'),
    chooseDir: () => bt.call<string | null>('dialog:chooseDir')
  },
  importer: {
    scan: () => bt.call<ImportCandidate[]>('import:scan'),
    scanAws: (profile?: string) => bt.call<ImportCandidate[]>('import:scanAws', profile),
    apply: (c: ImportCandidate[], group: string) => bt.call<{ hosts: number; keys: number; skipped: string[] }>('import:apply', c, group)
  },
  serial: { list: () => bt.call<{ path: string; label: string }[]>('serial:list') },
  local: {
    shells: () => bt.call<{ path: string; label: string }[]>('local:shells'),
    hasTmux: () => bt.call<boolean>('local:hasTmux'),
    saveForPrompt: (src: { kind: 'clipboardImage' } | { kind: 'files'; paths: string[] } | { kind: 'buffer'; name: string; data: Uint8Array }) =>
      bt.call<string[]>('local:saveForPrompt', src)
  },
  backup: {
    export: () => bt.call<string | false>('backup:export'),
    import: () => bt.call<boolean>('backup:import')
  },
  snippets: {
    export: () => bt.call<string | false>('snippets:export'),
    import: () => bt.call<{ added: number; skipped: number } | false>('snippets:import')
  },
  app: {
    info: () => bt.call<{ version: string; buildId: string; platform: string; dataDir: string }>('app:info'),
    titlebar: (bg: string, fg: string) => bt.call<void>('app:titlebar', bg, fg),
    openLogs: (dir?: string) => bt.call<void>('app:openLogs', dir),
    resetWindow: () => bt.call<void>('app:resetWindow'),
    openLegal: (kind: 'license' | 'notices' | 'chromium') => bt.call<void>('app:openLegal', kind),
    openExternal: (u: string) => bt.call<void>('app:openExternal', u),
    toggleFullScreen: () => bt.call<void>('app:toggleFullScreen')
  },
  license: {
    status: () => bt.call<LicenseStatus>('license:status'),
    register: (key: string) => bt.call<LicenseStatus>('license:register', key)
  },
  update: {
    get: () => bt.call<UpdateInfo | null>('update:get'),
    check: () => bt.call<{ ok: boolean; latest: UpdateInfo | null }>('update:check')
  }
}
