import './portable'
import { app, BrowserWindow, ipcMain, dialog, shell, powerMonitor, clipboard, Menu, nativeTheme, nativeImage } from 'electron'
import { join } from 'path'
import { promises as fs } from 'fs'
import { randomUUID } from 'crypto'
import { store, dataDir } from './store'
import { vault, checkVaultFeatures, VaultFile } from './vault'
import { sessions } from './sessions'
import { resolveLogDir } from './sessionLog'
import { remoteExec, sessionMetrics } from './metrics'
import { parseServerEnv, SERVER_ENV_SCRIPT } from './serverEnv'
import * as sftp from './sftp'
import { setWindow, respond, send } from './ui'
import { scanPutty, scanSshConfig, scanPuttyHostKeys } from './importers'
import { listSerialPorts } from './transports/serial'
import { hasTmux, listShells } from './transports/local'
import { initialBounds, resetWindow, trackWindow } from './windowState'
import { scanAws } from './aws'
import { checkUpdate, startUpdateCheck, updateInfo } from './update'
import { gitSync } from './gitSync'
import { applySshHost, scheduleSshConfigSync, sshConfigStatus, syncSshConfig } from './sshConfigSync'
import { listPublicKeys, installPublicKey, checkTmux } from './sshKeys'
import { testConnection } from './connTest'
import { saveTotp, totpCodes } from './totp'
import { handleLaunch, takeLaunches } from './launch'
import { registerRdp, rdpCount } from './rdp'
import { MAX_SNIPPET_FILE_BYTES, mergeSnippets, parseSnippets, serializeSnippets } from './snippetsFile'
import { licenseStatus, registerLicense } from './license'
import type { AdhocTarget, CredentialInput, CredentialSecret, GitSyncConfig, Group, Host, ImportCandidate, StoreData, TotpInput } from '@shared/types'

/** electron.vite.config.ts 가 빌드할 때 넣는다 */
declare const __BUILD_ID__: string

let win: BrowserWindow | null = null

// 테스트·개발·포터블(portable.ts): 데이터 폴더를 따로 주면 Chromium 프로필도 분리해 실행 중인 앱과 별개 인스턴스로 뜬다
if (process.env.BRIGHTTERM_DATA) app.setPath('userData', join(process.env.BRIGHTTERM_DATA, 'userdata'))

/** 실행 인자에서 실행 파일(개발 중에는 앱 경로까지)을 뺀 나머지 */
const launchArgv = (argv: string[]): string[] => argv.slice(process.defaultApp ? 2 : 1)

// Single instance – second launch focuses the existing window
// 두 번째 실행의 인자(putty.exe -ssh … 등)는 additionalData 로 받는다 — second-instance argv 는 Chromium 이 스위치를 덧붙이거나 순서를 바꿀 수 있다
if (!app.requestSingleInstanceLock({ argv: process.argv })) {
  app.quit()
}
app.on('second-instance', (_e, argv, _cwd, data) => {
  const raw = (data as { argv?: unknown } | null)?.argv
  handleLaunch(launchArgv(Array.isArray(raw) ? raw.map(String) : argv))
  if (win) {
    if (win.isMinimized()) win.restore()
    win.focus()
  }
})

function createWindow(): void {
  const dark = store.get().settings.theme !== 'light'
  const init = initialBounds(store.get().settings.rememberWindow)
  const iconPath = join(__dirname, '../../resources/icon.png')
  win = new BrowserWindow({
    ...init.bounds,
    minWidth: 900,
    minHeight: 560,
    show: false,
    backgroundColor: dark ? '#0f1115' : '#f5f6f8',
    title: 'BrightTerm Extended',
    // Keep the X11 window icon small enough for the window manager's icon property.
    icon: process.platform === 'linux' ? nativeImage.createFromPath(iconPath).resize({ width: 256, height: 256 }) : iconPath,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    titleBarOverlay: process.platform === 'darwin' ? undefined : { color: dark ? '#0f1115' : '#f5f6f8', symbolColor: dark ? '#c9d1d9' : '#334155', height: 38 },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  })
  setWindow(win)
  if (init.maximized) win.maximize()
  trackWindow(win, () => store.get().settings.rememberWindow)
  win.once('ready-to-show', () => win?.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.on('close', (e) => {
    const live = [...sessions.sessions.values()].filter((s) => s.info.state === 'connected')
    // 원격 데스크톱 창도 메인 창과 함께 닫힌다
    const open = live.length + rdpCount()
    const kept = live.filter((s) => s.info.persist).length
    const w = win as BrowserWindow & { _forceClose?: boolean }
    if (open > 0 && !w._forceClose) {
      // 서버에 붙어 있는 tmux 세션은 유지할지 끝낼지 고른다
      const tmux = live.filter((s) => s.sshTransport()?.tmuxSession)
      const r = dialog.showMessageBoxSync(w, tmux.length ? {
        type: 'question',
        buttons: ['tmux 세션 유지하고 종료', 'tmux 세션도 끝내고 종료', '취소'],
        defaultId: 2,
        cancelId: 2,
        title: 'BrightTerm Extended',
        message: `연결된 세션 ${open}개가 있습니다. 모두 닫고 종료할까요?`,
        detail: `세션 유지(tmux)로 연 창 ${tmux.length}개 — 유지하면 안의 프로그램이 계속 돌고 다시 열면 그대로 붙습니다. 끝내면 서버의 tmux 세션과 안의 프로그램까지 모두 끝납니다.`
      } : {
        type: 'question',
        buttons: ['종료', '취소'],
        defaultId: 1,
        cancelId: 1,
        title: 'BrightTerm Extended',
        message: `연결된 세션 ${open}개가 있습니다. 모두 닫고 종료할까요?`,
        detail: kept ? `세션 유지(tmux)로 연 창 ${kept}개는 종료해도 안의 프로그램이 계속 돌고, 다시 열면 그대로 붙습니다.` : undefined
      })
      if (tmux.length && r === 1) {
        e.preventDefault()
        Promise.all(tmux.map((s) => sessions.close(s.info.id, true))).finally(() => {
          w._forceClose = true
          w.close()
        })
      } else if (r !== 0) e.preventDefault()
    }
  })
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

function handle<T extends unknown[], R>(ch: string, fn: (...a: T) => R | Promise<R>): void {
  ipcMain.handle(ch, async (_e, ...args) => {
    try {
      return { ok: true, value: await fn(...(args as T)) }
    } catch (err) {
      return { ok: false, error: (err as Error).message || String(err) }
    }
  })
}

function registerIpc(): void {
  // store
  handle('store:get', () => store.get())
  handle('store:patch', (p: Partial<StoreData>) => store.patch(p))
  handle('git-sync:status', () => gitSync.status())
  handle('git-sync:configure', (config: GitSyncConfig) => gitSync.configure(config))
  handle('git-sync:now', () => gitSync.sync())
  handle('git-sync:preview', (password?: string) => gitSync.preview(password))
  handle('git-sync:resolve', (choice: 'local' | 'remote', password?: string, previewToken?: string) => {
    if (!['local', 'remote'].includes(choice)) throw new Error('올바른 동기화 선택이 아닙니다')
    return gitSync.sync(choice, password, previewToken)
  })

  // vault
  handle('vault:status', () => vault.status())
  handle('vault:setup', (pw: string) => vault.setup(pw))
  handle('vault:unlock', (pw: string) => vault.unlock(pw))
  handle('vault:unlockOs', () => vault.tryOsUnlock(win))
  handle('vault:recover', (code: string, pw: string) => vault.resetWithRecovery(code, pw))
  handle('vault:lock', () => vault.lock())
  handle('vault:changePassword', (a: string, b: string) => vault.changePassword(a, b))
  handle('vault:setOsUnlock', (en: boolean) => vault.setOsUnlock(en))
  handle('cred:list', () => vault.list())
  handle('cred:get', (id: string) => vault.get(id))
  handle('cred:save', (c: CredentialInput) => vault.save_(c))
  handle('cred:delete', (id: string) => vault.remove(id))
  handle('totp:save', (t: TotpInput) => saveTotp(t))
  handle('totp:codes', (ids?: string[]) => totpCodes(ids))

  // sessions
  handle('session:open', (o: Parameters<typeof sessions.open>[0]) => sessions.open(o))
  handle('launch:take', () => takeLaunches())
  handle('session:close', async (id: string, killTmux?: boolean) => {
    sftp.forgetSession(id)
    await sessions.close(id, !!killTmux)
  })
  handle('session:reconnect', (id: string) => sessions.get(id)?.reconnectNow())
  handle('session:connectLog', (id: string) => sessions.get(id)?.connectLog.text() ?? '')
  handle('session:metrics', (id: string) => {
    const session = sessions.get(id)
    return session ? sessionMetrics(session) : null
  })
  // SSH 세션만 알아낼 수 있다 — 텔넷·시리얼은 명령 채널이 없고 터미널에 입력을 넣지 않는다
  handle('session:env', async (id: string) => {
    const session = sessions.get(id)
    const client = session?.sshTransport()?.client
    if (!client || session?.info.state !== 'connected') return null
    return parseServerEnv(await remoteExec(client, SERVER_ENV_SCRIPT))
  })
  handle('session:tmuxMouse',(id: string, on: boolean) => sessions.get(id)?.setTmuxMouse(on))
  handle('session:tmuxScroll', (id: string, lines: number) => sessions.get(id)?.scrollTmux(lines))
  ipcMain.on('session:write', (_e, id: string, data: string) => sessions.get(id)?.write(data))
  ipcMain.on('session:resize', (_e, id: string, cols: number, rows: number) => sessions.get(id)?.setSize(cols, rows))
  ipcMain.on('ui:respond', (_e, reqId: string, value: unknown) => respond(reqId, value))

  // ssh 공개키 등록
  handle('sshkey:list', () => listPublicKeys())
  handle('sshkey:install', (hostId: string, pubPath: string) => installPublicKey(hostId, pubPath))
  handle('persist:check', (host: Host) => checkTmux(host))
  handle('host:test', (host: Host, secret?: CredentialSecret) => testConnection(host, secret))
  handle('sshconfig:status', () => sshConfigStatus())
  handle('sshconfig:sync', () => syncSshConfig())
  handle('sshconfig:apply', (host: Host) => applySshHost(host))

  // sftp
  handle('sftp:home', (id: string) => sftp.home(id))
  handle('sftp:list', (id: string, path: string) => sftp.list(id, path))
  handle('sftp:mkdir', (id: string, path: string) => sftp.mkdir(id, path))
  handle('sftp:rename', (id: string, a: string, b: string) => sftp.rename(id, a, b))
  handle('sftp:remove', (id: string, paths: string[]) => sftp.remove(id, paths))
  handle('sftp:chmod', (id: string, path: string, mode: number) => sftp.chmod(id, path, mode))
  handle('sftp:upload', (id: string, locals: string[], dir: string) => sftp.upload(id, locals, dir))
  handle('sftp:uploadPick', async (id: string, dir: string) => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'] })
    if (r.canceled || !r.filePaths.length) return []
    return sftp.upload(id, r.filePaths, dir)
  })
  handle('sftp:download', async (id: string, remotes: string[], localDir?: string) => {
    let dir = localDir
    if (!dir) {
      const r = await dialog.showOpenDialog(win!, { title: '저장할 폴더 선택', defaultPath: app.getPath('downloads'), properties: ['openDirectory', 'createDirectory'] })
      if (r.canceled || !r.filePaths[0]) return false
      dir = r.filePaths[0]
    }
    await sftp.download(id, remotes, dir)
    return dir
  })
  handle('sftp:downloadTemp', async (id: string, remotes: string[]) => {
    const dir = join(app.getPath('downloads'))
    await sftp.download(id, remotes, dir)
    return dir
  })
  handle('sftp:preview', (id: string, path: string) => sftp.preview(id, path))
  handle('sftp:edit', (id: string, path: string) => sftp.editRemote(id, path))
  handle('local:saveForPrompt', (src: Parameters<typeof sftp.saveForPromptLocal>[0]) => sftp.saveForPromptLocal(src))
  handle('local:shells', () => listShells())
  handle('local:hasTmux', () => hasTmux())
  handle('sftp:uploadForPrompt', (id: string, src: Parameters<typeof sftp.uploadForPrompt>[1]) => sftp.uploadForPrompt(id, src))

  // clipboard
  handle('clip:info', () => sftp.clipboardInfo())
  handle('clip:hasImage', () => sftp.clipboardHasImage())
  handle('clip:writeText', (t: string) => clipboard.writeText(t))
  handle('clip:readText', () => clipboard.readText())

  // dialogs
  handle('dialog:readKeyFile', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: '개인 키 파일 선택',
      defaultPath: join(app.getPath('home'), '.ssh'),
      properties: ['openFile', 'showHiddenFiles'],
      filters: [{ name: '키 파일', extensions: ['pem', 'key', 'ppk', '*'] }, { name: '모든 파일', extensions: ['*'] }]
    })
    if (r.canceled || !r.filePaths[0]) return null
    const text = await fs.readFile(r.filePaths[0], 'utf8')
    return { path: r.filePaths[0], text }
  })
  handle('dialog:chooseDir', async () => {
    const r = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })

  // import
  handle('import:scan', async () => {
    const [putty, ssh] = await Promise.all([scanPutty(), scanSshConfig()])
    return [...putty, ...ssh]
  })
  handle('import:scanAws', (profile?: string) => scanAws(profile))
  handle('import:apply', async (cands: ImportCandidate[], groupName: string) => importApply(cands, groupName))

  // serial
  handle('serial:list', () => listSerialPorts())

  // backup
  handle('backup:export', async () => {
    const r = await dialog.showSaveDialog(win!, {
      title: '백업 내보내기',
      defaultPath: join(app.getPath('documents'), `brightterm-backup-${new Date().toISOString().slice(0, 10)}.btbackup`),
      filters: [{ name: 'BrightTerm 백업', extensions: ['btbackup'] }]
    })
    if (r.canceled || !r.filePath) return false
    store.flush()
    await fs.writeFile(r.filePath, JSON.stringify({ app: 'brightterm', version: 1, exportedAt: Date.now(), store: store.get(), vault: vault.exportRaw() }, null, 2))
    return r.filePath
  })
  handle('backup:import', async () => {
    const r = await dialog.showOpenDialog(win!, { filters: [{ name: 'BrightTerm 백업', extensions: ['btbackup', 'json'] }], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return false
    const data = JSON.parse(await fs.readFile(r.filePaths[0], 'utf8')) as { app: string; store: StoreData; vault: VaultFile | null }
    if (data.app !== 'brightterm') throw new Error('BrightTerm 백업 파일이 아닙니다')
    // 새 버전의 볼트면 아무것도 바꾸기 전에 업데이트를 안내한다
    checkVaultFeatures(data.vault)
    store.replaceAll(data.store)
    if (data.vault) vault.importRaw(data.vault)
    return true
  })

  // snippets file
  handle('snippets:export', async () => {
    const r = await dialog.showSaveDialog(win!, {
      title: '스니펫 내보내기',
      defaultPath: join(app.getPath('documents'), `brightterm-snippets-${new Date().toISOString().slice(0, 10)}.json`),
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (r.canceled || !r.filePath) return false
    await fs.writeFile(r.filePath, serializeSnippets(store.get().snippets))
    return r.filePath
  })
  handle('snippets:import', async () => {
    const r = await dialog.showOpenDialog(win!, { title: '스니펫 가져오기', filters: [{ name: 'JSON', extensions: ['json'] }], properties: ['openFile'] })
    if (r.canceled || !r.filePaths[0]) return false
    if ((await fs.stat(r.filePaths[0])).size > MAX_SNIPPET_FILE_BYTES) throw new Error('파일이 16MB를 넘습니다')
    const { snippets, added, skipped } = mergeSnippets(store.get().snippets, parseSnippets(await fs.readFile(r.filePaths[0], 'utf8')))
    if (added) store.patch({ snippets })
    return { added, skipped }
  })

  // app
  handle('app:info', () => ({ version: app.getVersion(), buildId: __BUILD_ID__, platform: process.platform, dataDir: dataDir() }))
  handle('app:titlebar', (bg: string, fg: string) => {
    try { win?.setTitleBarOverlay?.({ color: bg, symbolColor: fg, height: 38 }) } catch { /* */ }
    nativeTheme.themeSource = store.get().settings.theme === 'light' ? 'light' : 'dark'
  })
  // dir: 서버별 로그 폴더 — 없으면 앱 설정의 폴더
  handle('app:openLogs', async (dir?: string) => {
    const d = resolveLogDir(typeof dir === 'string' ? dir : store.get().settings.sessionLogOptions.dir, join(dataDir(), 'logs'))
    await fs.mkdir(d, { recursive: true })
    const err = await shell.openPath(d)
    if (err) throw new Error(err)
  })
  // 라이선스 전문·제3자 고지 — 패키지 앱은 resources/legal/, 개발 중에는 저장소 루트 파일
  handle('app:openLegal', async (kind: 'license' | 'notices' | 'chromium') => {
    const files = { license: ['LICENSE.txt', 'LICENSE'], notices: ['THIRD_PARTY_NOTICES.txt', 'THIRD_PARTY_NOTICES.txt'], chromium: ['LICENSES.chromium.html', 'node_modules/electron/dist/LICENSES.chromium.html'] }
    const f = files[kind]
    if (!f) return
    const err = await shell.openPath(app.isPackaged ? join(process.resourcesPath, 'legal', f[0]) : join(app.getAppPath(), f[1]))
    if (err) throw new Error(err)
  })
  handle('app:openExternal', (url: string) => { if (/^https?:\/\//.test(url)) shell.openExternal(url) })
  handle('update:get', () => updateInfo())
  handle('update:check', () => checkUpdate())
  handle('app:toggleFullScreen', () => win?.setFullScreen(!win.isFullScreen()))
  handle('app:resetWindow', () => { if (win) resetWindow(win) })
}

/**
 * macOS menu bar. App commands are dispatched to the renderer (the same code path as the keyboard);
 * their accelerators are display-only so the renderer stays the single place that decides.
 * Edit roles keep real accelerators – without them ⌘C/⌘V do nothing in text fields on macOS.
 * Deliberately no 'close' role: ⌘W closes a pane, not the window.
 */
function buildMacMenu(): Menu {
  const act = (label: string, action: string, accelerator?: string): Electron.MenuItemConstructorOptions => ({
    label, accelerator, registerAccelerator: false, click: () => send('menu:action', action)
  })
  return Menu.buildFromTemplate([
    {
      label: app.name,
      submenu: [
        { role: 'about', label: 'BrightTerm Extended 정보' },
        { type: 'separator' },
        act('설정…', 'settings', 'Cmd+,'),
        { type: 'separator' },
        { role: 'services', label: '서비스' },
        { type: 'separator' },
        { role: 'hide', label: 'BrightTerm Extended 가리기' },
        { role: 'hideOthers', label: '기타 가리기' },
        { role: 'unhide', label: '모두 보기' },
        { type: 'separator' },
        { role: 'quit', label: 'BrightTerm Extended 종료' }
      ]
    },
    {
      label: '셸',
      submenu: [
        act('새 연결 / 빠른 접속', 'quick', 'Cmd+T'),
        act('새 로컬 터미널', 'localTerm', 'Cmd+Shift+T'),
        act('명령 팔레트', 'quickOpen', 'Cmd+Shift+P'),
        { type: 'separator' },
        act('오른쪽으로 분할', 'splitRight', 'Cmd+D'),
        act('아래로 분할', 'splitDown', 'Cmd+Shift+D'),
        act('패널 닫기', 'closePane', 'Cmd+W'),
        { type: 'separator' },
        act('동시 입력', 'broadcast', 'Cmd+Shift+B'),
        act('SFTP 패널', 'sftp', 'Cmd+Shift+S'),
        { type: 'separator' },
        act('PuTTY / SSH config 가져오기…', 'import')
      ]
    },
    {
      label: '편집',
      submenu: [
        { role: 'undo', label: '실행 취소' },
        { role: 'redo', label: '실행 복귀' },
        { type: 'separator' },
        { role: 'cut', label: '오려두기' },
        { role: 'copy', label: '복사하기' },
        { role: 'paste', label: '붙여넣기' },
        { role: 'selectAll', label: '전체 선택' },
        { type: 'separator' },
        act('찾기', 'find', 'Cmd+F')
      ]
    },
    {
      label: '보기',
      submenu: [
        act('서버 목록', 'sidebar', 'Cmd+Shift+L'),
        act('패널 크게 보기', 'zoom', 'Cmd+Shift+Enter'),
        { type: 'separator' },
        act('글자 크게', 'fontUp', 'Cmd+='),
        act('글자 작게', 'fontDown', 'Cmd+-'),
        act('기본 크기', 'fontReset', 'Cmd+0'),
        { type: 'separator' },
        act('전체 화면', 'fullscreen', 'Ctrl+Cmd+F')
      ]
    },
    {
      label: '윈도우',
      submenu: [
        { role: 'minimize', label: '최소화' },
        { role: 'zoom', label: '확대/축소' },
        { type: 'separator' },
        act('다음 탭', 'nextTab', 'Cmd+Shift+]'),
        act('이전 탭', 'prevTab', 'Cmd+Shift+['),
        { type: 'separator' },
        { role: 'front', label: '모두 앞으로 가져오기' }
      ]
    }
  ])
}

async function importApply(cands: ImportCandidate[], groupName: string): Promise<{ hosts: number; keys: number; skipped: string[] }> {
  const data = store.get()
  const groups: Group[] = [...data.groups]
  let groupId: string | null = null
  if (groupName) {
    const existing = groups.find((g) => g.name === groupName && !g.parentId)
    if (existing) groupId = existing.id
    else {
      groupId = randomUUID()
      groups.push({ id: groupId, parentId: null, name: groupName, sort: groups.length, env: 'none' })
    }
  }
  const hosts: Host[] = [...data.hosts]
  const skipped: string[] = []
  let keys = 0
  for (const c of cands) {
    const h = c.host
    let credentialId: string | null = null
    if (c.keyFile) {
      try {
        const text = await fs.readFile(c.keyFile, 'utf8')
        if (vault.isUnlocked()) {
          credentialId = vault.save_({ name: `${c.name} 키`, kind: 'key', username: h.username, privateKey: text }).id
          keys++
        }
      } catch {
        skipped.push(`${c.name}: 키 파일을 읽지 못함 (${c.keyFile})`)
      }
    }
    // prefix → env
    const lower = c.name.toLowerCase()
    const env: Host['env'] = /^(prod|prd|live|운영)/.test(lower) ? 'prod' : /^(stg|stage|staging)/.test(lower) ? 'stage' : /^(dev|test|개발)/.test(lower) ? 'dev' : h.protocol === 'serial' ? 'device' : 'none'
    hosts.push({
      id: randomUUID(),
      groupId,
      alias: h.alias ?? c.name,
      protocol: h.protocol ?? 'ssh',
      host: h.host ?? '',
      port: h.port ?? 22,
      username: h.username ?? '',
      authType: credentialId ? 'key' : h.authType === 'key' ? 'agent' : 'password',
      credentialId,
      tags: [c.source],
      encoding: h.encoding ?? 'utf-8',
      termType: h.termType ?? 'xterm-256color',
      keys: h.keys,
      startupCommand: h.startupCommand,
      keepaliveSec: h.keepaliveSec ?? 30,
      forwards: h.forwards ?? [],
      serial: h.serial,
      notes: h.notes,
      env,
      sort: hosts.length
    })
  }
  // 점프 호스트 연결: 새로 가져온 서버를 먼저, 없으면 기존 서버에서 주소로 찾는다
  const added = hosts.slice(hosts.length - cands.length)
  cands.forEach((c, i) => {
    if (!c.jumpVia) return
    const jh = added.find((h) => h.host === c.jumpVia) ?? hosts.find((h) => h.host === c.jumpVia)
    if (jh && jh.id !== added[i].id) added[i].jumpHostId = jh.id
    else skipped.push(`${c.name}: 점프 호스트 ${c.jumpVia} 를 찾지 못해 직접 접속으로 등록`)
  })
  store.patch({ groups, hosts })
  // PuTTY known host keys can't be converted to fingerprints (stored as raw numbers); note count only
  await scanPuttyHostKeys().catch(() => [])
  return { hosts: cands.length, keys, skipped }
}

function startAutoLock(): void {
  setInterval(() => {
    const m = store.get().settings.autoLockMinutes
    if (m > 0 && vault.isUnlocked() && powerMonitor.getSystemIdleTime() >= m * 60) vault.lock()
  }, 20000)
  powerMonitor.on('lock-screen', () => {
    if (store.get().settings.autoLockMinutes > 0) vault.lock()
  })
  powerMonitor.on('suspend', () => {
    if (store.get().settings.autoLockMinutes > 0) vault.lock()
  })
}

app.whenReady().then(() => {
  app.setAppUserModelId('kr.balkeunter.brightterm')
  // macOS "BrightTerm 정보" 창
  app.setAboutPanelOptions({
    applicationName: 'BrightTerm Extended',
    applicationVersion: __BUILD_ID__,
    version: '',
    copyright: 'Copyright © 2026 Dany Kim',
    credits: 'BrightTerm에서 파생된 비공식 포크 · dearmai\n원본: https://github.com/Yeosup/BrightTerm\n개발·저작권자: Dany Kim\n개인·회사 업무 사용 무료 · 유료 재배포·유료 번들은 별도 허락 필요\nBrightTerm Source-Available License 1.0'
  })
  Menu.setApplicationMenu(process.platform === 'darwin' ? buildMacMenu() : null)
  store.load()
  // 라이선스가 없으면 등록 화면만 연다 — 접속·동기화·업데이트 확인 등은 등록 뒤에 시작한다
  handle('license:status', () => licenseStatus())
  handle('license:register', (key: string) => {
    const status = registerLicense(key)
    startFull()
    return status
  })
  createWindow()
  if (licenseStatus().valid) startFull()
})

let started = false
/** 라이선스가 확인된 뒤 한 번만: 나머지 IPC·저장소·동기화·원격 데스크톱·실행 인자 처리 */
function startFull(): void {
  if (started) return
  started = true
  store.onHostsChange = () => scheduleSshConfigSync()
  syncSshConfig()
  vault.init()
  gitSync.init()
  vault.onLockChange = (u) => {
    if (!u) gitSync.invalidatePreview()
    send('vault:changed', u)
    if (u) gitSync.schedule(0)
  }
  registerIpc()
  registerRdp(win!)
  handleLaunch(launchArgv(process.argv))
  startAutoLock()
  startUpdateCheck()
  gitSync.schedule(0)
}

app.on('before-quit', () => {
  gitSync.stop()
  sessions.closeAll()
  store.flush()
})

app.on('window-all-closed', () => {
  app.quit()
})
