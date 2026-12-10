// Shared types between main / preload / renderer
import { DEFAULT_RECONNECT_POLICY } from './reconnect'
import { DEFAULT_SESSION_LOG_OPTIONS } from './sessionLog'

export type Env = 'prod' | 'stage' | 'dev' | 'device' | 'none'
export type Protocol = 'ssh' | 'telnet' | 'serial' | 'local'
export type AuthType = 'password' | 'key' | 'agent' | 'ask'

export interface Group {
  id: string
  parentId: string | null
  name: string
  color?: string
  env?: Env
  collapsed?: boolean
  sort: number
}

export interface PortForward {
  id: string
  type: 'L' | 'R'
  bindHost: string
  bindPort: number
  destHost: string
  destPort: number
}

export interface SessionForward extends PortForward {
  /** 리스너 할당 + 목적지 TCP 접속 점검. 서비스 로그인 성공을 뜻하지 않는다. */
  health?: 'checking' | 'healthy' | 'unhealthy'
  healthError?: string
  checkedAt?: number
  connections?: number
  totalConnections?: number
  sentBytes?: number
  receivedBytes?: number
  state: 'pending' | 'active' | 'error'
  error?: string
}

export interface SerialOptions {
  path: string
  baudRate: number
  dataBits: 5 | 6 | 7 | 8
  parity: 'none' | 'even' | 'odd' | 'mark' | 'space'
  stopBits: 1 | 1.5 | 2
  flowControl: 'none' | 'rtscts' | 'xonxoff'
  enterSends: 'CR' | 'LF' | 'CRLF'
  localEcho: boolean
}

/** 서버 설정 안에 직접 적은 점프 호스트(베스천) — 따로 등록하지 않고 쓴다. 비밀은 볼트(credentialId) */
export interface InlineJump {
  host: string
  port: number
  username: string
  authType: AuthType
  credentialId?: string | null
}

/** 서버에 접속할 때 거치는 프록시. 비밀번호는 볼트(credentialId) */
export type ProxyType = 'http' | 'https' | 'socks5' | 'socks4'
export interface ProxyConfig {
  type: ProxyType
  host: string
  port: number
  /** 인증 — 비우면 인증 없이 */
  username?: string
  credentialId?: string | null
  /** HTTPS 프록시의 인증서를 확인하지 않는다(사내 자체 서명 등) */
  insecure?: boolean
}

/** 서버 문자 인코딩 — AIX 의 IBM-eucKR 은 euc-kr, 윈도우 한글은 cp949 */
export type Encoding = 'utf-8' | 'euc-kr' | 'cp949' | 'euc-jp' | 'shift_jis' | 'gbk' | 'big5' | 'latin1' | 'cp1252'

/** 키 입력 코드 — 서버마다 기대하는 값이 다르다 (예: AIX 는 백스페이스가 ^H) */
export interface KeyOptions {
  /** del: ^? (0x7F, 리눅스 기본) / ctrl-h: ^H (0x08, AIX·HP-UX 등) */
  backspace: 'del' | 'ctrl-h'
  /** vt220: ESC[3~ / del: ^? */
  delete: 'vt220' | 'del'
  /** xterm: ESC[H·ESC[F / vt220: ESC[1~·ESC[4~ (PuTTY 기본) */
  homeEnd: 'xterm' | 'vt220'
  /** Enter 키 — SSH·텔넷 (시리얼은 시리얼 설정을 따른다) */
  enter: 'CR' | 'CRLF' | 'LF'
}

/** 로컬 터미널 — 이 PC 의 셸. 빈 값이면 기본 셸 / 홈 폴더 */
export interface LocalOptions {
  shell?: string
  cwd?: string
}

export interface ReconnectPolicy {
  initialDelaySec: number
  mode: 'fixed' | 'linear' | 'exponential'
  incrementSec: number
  multiplier: number
  maxDelaySec: number
  /** 0 = 무제한. 연결 성공 시 연속 실패 횟수는 초기화한다. */
  maxAttempts: number
}

/** 세션 로그 규칙 — 앱 기본값, 서버별 고급 설정으로 덮어쓸 수 있다 */
export interface SessionLogOptions {
  /** 저장 폴더 — 비우면 데이터 폴더/logs. ~ 는 홈 폴더 */
  dir: string
  /** text: 색·커서 제어 코드를 뺀 텍스트, raw: 받은 그대로(cat 으로 다시 볼 수 있다) */
  format: 'text' | 'raw'
  /** text 형식에서 줄마다 앞에 시각을 붙인다 */
  timestamp: boolean
  /** 파일이 이 크기(MB)를 넘으면 새 파일로. 0 = 크기로 나누지 않음 */
  maxSizeMB: number
  /** 날짜가 바뀌면 새 파일로 */
  rotateDaily: boolean
  /** 서버마다 남길 최근 파일 수. 0 = 제한 없음 */
  maxFiles: number
  /** 이 기간(일)보다 오래된 파일은 지운다. 0 = 제한 없음 */
  retentionDays: number
  /** 다 쓴 파일을 gzip(.log.gz)으로 압축 */
  compress: boolean
}

/** 서버 OS — 사용자가 고른다. windows 면 RDP 설정이 열린다 */
export type HostOs = 'linux' | 'windows' | 'macos' | 'unix' | 'other'

export const OS_LABELS: Record<HostOs, string> = {
  linux: 'Linux',
  windows: 'Windows',
  macos: 'macOS',
  unix: 'Unix (AIX·HP-UX 등)',
  other: '기타·장비'
}

/** 원격 데스크톱(RDP) — OS 가 windows 인 서버. 서버별로 동기화된다 */
export interface RdpOptions {
  /** builtin: BrightTerm 창에서 연다 / external: OS 의 원격 데스크톱 앱(.rdp 파일 — mstsc, Windows App, Remmina) */
  mode: 'builtin' | 'external'
  port: number
  /** 비우면 서버 사용자 이름 */
  username?: string
  domain?: string
  /** host: 서버 계정(비밀번호)을 같이 쓴다 / own: RDP 전용 비밀번호(credentialId) / ask: 매번 묻기 */
  auth: 'host' | 'own' | 'ask'
  credentialId?: string | null
  /** 클립보드 동기화(양방향 — 텍스트·이미지) */
  clipboard: boolean
  /** 'window': 창 크기에 맞춤(창 크기를 바꾸면 따라 바뀜), 그 밖에는 '1920x1080' 처럼 고정 */
  resolution: string
  /** direct: 이 PC 에서 바로(서버의 점프 호스트·프록시 설정을 따른다) / ssh: 이 서버의 SSH 를 거쳐 터널로 */
  route: 'direct' | 'ssh'
  /** 더블클릭·Enter·연결 버튼을 RDP 로 */
  primary?: boolean
  /** 내장 연결을 열 곳 — tab: 메인 창의 탭(기본) / window: 별도 창 */
  openIn?: 'tab' | 'window'
  // ---- 화질·소리 (접속할 때 정해진다 — 바꾸면 다시 연결해야 적용)
  /** 색 깊이(비트). 기본 32 */
  colorDepth?: RdpColorDepth
  /** 화면 효과 — 끄면 그리는 양이 줄어 느린 회선에서 빨라진다. 없으면 모두 켬 */
  experience?: Partial<RdpExperience>
  /** 소리 — local: 이 PC 에서 재생(외부 앱만) / remote: 원격 PC 에서 재생 / off: 재생 안 함. 기본 local(내장은 off 로 처리) */
  audio?: 'local' | 'remote' | 'off'
  // ---- 화면·입력 (접속 중에도 RDP 화면 위 막대에서 바꿀 수 있다)
  /** 화면 맞춤 — fit: 비율 유지해 맞춤 / full: 창에 꽉 채움(늘림) / real: 실제 크기(1:1) */
  scale?: 'fit' | 'full' | 'real'
  /** 원격 화면 배율(%) — Display Control 로 원격 Windows 의 DPI 를 바꾼다. 기본 100 */
  dpi?: number
  /** 키보드를 문자(유니코드)로 보낸다 — 원격과 이 PC 의 자판 배열이 다를 때. 기본 끔(스캔 코드) */
  unicodeKeyboard?: boolean
}

export type RdpColorDepth = 32 | 24 | 16 | 15

export interface RdpExperience {
  wallpaper: boolean
  themes: boolean
  fontSmoothing: boolean
  composition: boolean
  windowDrag: boolean
  animations: boolean
  cursorShadow: boolean
}

/** RDP 허용 상태 확인 결과 */
export interface RdpCheck {
  /** ok: RDP 응답, closed: 연결 거부, timeout: 응답 없음, refused: 서버가 협상을 거절, error: 그 밖의 오류 */
  state: 'ok' | 'closed' | 'timeout' | 'refused' | 'error'
  message: string
  /** 서버가 고른 보안 — 예: NLA (CredSSP) */
  security?: string
  /** 어떤 경로로 확인했는지 — 예: 직접 10.0.0.5:3389 */
  route: string
  latencyMs?: number
  /** TLS 인증서 지문 (SHA256:base64) */
  fingerprint?: string
  checkedAt: number
}

export interface Host {
  id: string
  groupId: string | null
  alias: string
  protocol: Protocol
  host: string
  port: number
  username: string
  authType: AuthType
  credentialId?: string | null
  jumpHostId?: string | null
  /** jumpHostId 대신 이 서버 안에 직접 적은 베스천 */
  jump?: InlineJump | null
  /** 이 PC 에서 서버(점프 호스트를 쓰면 첫 번째 베스천)로 갈 때 거치는 프록시 — SSH·텔넷 */
  proxy?: ProxyConfig | null
  color?: string
  env?: Env
  tags: string[]
  encoding: Encoding
  termType: string
  /** 키 입력 코드 — 없으면 리눅스 기본값(DEFAULT_KEYS) */
  keys?: KeyOptions
  /** 고른 터미널 템플릿 id — 값이 같은 템플릿이 여럿일 때 표시용 */
  terminalPreset?: string
  /** 서버 기본 터미널 테마 — 비우면 앱 설정을 따른다. 서버와 함께 동기화 */
  terminalTheme?: string
  /** 데스크톱: 서버 프로그램의 마우스 보고 허용. false이면 요청·전송을 차단한다. 기본 허용. */
  mouseReporting?: boolean
  startupCommand?: string
  keepaliveSec: number
  /** 끊기면 자동 재접속 — 지정하지 않으면 앱 설정을 따른다. SSH·텔넷만 */
  autoReconnect?: boolean
  /** 없으면 앱의 재시도 규칙을 따른다 */
  reconnectPolicy?: ReconnectPolicy
  /** 세션 로그 저장 — 지정하지 않으면 앱 설정을 따른다 */
  sessionLog?: boolean
  /** 서버별 로그 규칙(고급) — 없으면 앱의 로그 규칙을 따른다 */
  sessionLogOptions?: SessionLogOptions
  /** 유휴 방지 — 셸 프롬프트에서 이 시간(초) 동안 입출력이 없으면 명령을 보낸다(TMOUT 대응). 없으면 끔. SSH·텔넷만 */
  idleCommandSec?: number
  /** 유휴 방지 명령 — 없으면 date, 빈 문자열이면 Enter 만 */
  idleCommand?: string
  /** 셸 자동 인식에 추가하는 프롬프트 예시. *는 같은 줄의 가변 부분. 빈 값은 추가 인식 끔. */
  shellPromptExample?: string
  forwards: PortForward[]
  serial?: SerialOptions
  local?: LocalOptions
  /** 세션 유지 — 접속하면 tmux 세션에 붙는다. 앱을 꺼도 안의 프로그램이 계속 돈다 */
  persist?: boolean
  /** tmux 세션 이름(비우면 별칭·폴더에서 만든다) */
  persistName?: string
  /** tmux 마우스 모드 — 지정하지 않으면 켠다 */
  persistMouse?: boolean
  /** ~/.ssh/config 동기화 대상 — SSH 서버만. 기본 끔 */
  sshConfig?: boolean
  /** ~/.ssh/config 의 Host 이름 — 비우면 별칭에서 만든다 */
  sshConfigName?: string
  /** 서버 OS — 지정하지 않으면 모름 */
  os?: HostOs
  /** 원격 데스크톱 — os 가 windows 일 때 쓴다 */
  rdp?: RdpOptions
  /** OTP 프롬프트에 볼트의 TOTP 코드를 자동으로 입력한다 — SSH(keyboard-interactive·터미널), 텔넷(터미널) */
  totp?: HostTotp
  notes?: string
  favorite?: boolean
  lastUsedAt?: number
  sort: number
}

/** 서버의 TOTP 인증 — items 순서대로 OTP 프롬프트에 쓴다 */
export interface HostTotp {
  enabled: boolean
  items: HostTotpItem[]
  /** 접속 뒤 터미널에 나오는 OTP 프롬프트(베스천 메뉴·셸 2단계 인증 등)에도 입력한다. 텔넷은 이 방식만 쓴다 */
  terminal?: boolean
}

export interface HostTotpItem {
  /** 볼트의 TOTP 항목 id (kind 'totp') */
  id: string
  /** 이 TOTP 를 쓸 프롬프트 예시 — *는 가변 부분. 비우면 앱 설정의 OTP 프롬프트 템플릿으로 인식한다 */
  prompt?: string
  /** 터미널 프롬프트에 코드를 넣은 뒤 Enter 를 보낸다 — 없으면 보낸다. 자릿수가 차면 바로 확인하는 프롬프트는 false */
  enter?: boolean
}

export type TotpPurpose = 'server' | 'app' | 'other'
export type TotpAlgorithm = 'SHA1' | 'SHA256' | 'SHA512'

export const TOTP_PURPOSE_LABELS: Record<TotpPurpose, string> = {
  server: '서버 로그인',
  app: '앱·서비스',
  other: '기타'
}

/** TOTP 항목의 공개 정보 — 비밀키(totpSecret)는 볼트 안에 암호화된다 */
export interface TotpMeta {
  purpose: TotpPurpose
  issuer?: string
  account?: string
  digits: 6 | 7 | 8
  period: number
  algorithm: TotpAlgorithm
  note?: string
}

export interface TotpInput extends Partial<TotpMeta> {
  id?: string
  name: string
  /** Base32 비밀키 또는 otpauth:// URI. 수정할 때 비우면 기존 비밀키를 유지한다 */
  secret?: string
}

export interface TotpCode {
  id: string
  code: string
  /** 현재 코드가 바뀌기까지 남은 초 */
  remaining: number
  period: number
}

export interface Snippet {
  id: string
  name: string
  body: string
  sendEnter: boolean
}

export interface KnownHost {
  hostPort: string // host:port
  keyType: string
  fingerprint: string // SHA256:base64
  addedAt: number
}

export interface Settings {
  theme: 'dark' | 'light'
  terminalTheme: string
  fontFamily: string
  fontSize: number
  lineHeight: number
  cursorStyle: 'block' | 'bar' | 'underline'
  cursorBlink: boolean
  scrollback: number
  copyOnSelect: boolean
  rightClickPaste: boolean
  ctrlVPaste: boolean
  confirmMultilinePaste: boolean
  /** Shift+Enter → LF(Ctrl+J): Claude Code·Codex CLI 등에서 줄바꿈 */
  shiftEnterNewline: boolean
  /** OSC 52: 서버 프로그램(tmux, vim, Claude Code 등)이 클립보드에 복사 */
  osc52Clipboard: boolean
  guardDangerousOnProd: boolean
  dangerousPatterns: string[]
  autoReconnect: boolean
  reconnectPolicy: ReconnectPolicy
  autoLockMinutes: number
  uploadDir: string
  uploadCleanupDays: number
  insertPathQuote: boolean
  sessionLog: boolean
  sessionLogOptions: SessionLogOptions
  /** 동기화를 켠 서버를 ~/.ssh/brightterm.conf 에 자동으로 쓴다. 끄면(기본) 서버 편집의 버튼으로만 반영 (PC 별 설정) */
  sshConfigAutoSync: boolean
  bell: boolean
  sidebarWidth: number
  rightPanelWidth: number
  /** 시작할 때 지난 탭·분할 다시 열기 */
  restoreTabs: boolean
  /** 창 크기·위치 기억 */
  rememberWindow: boolean
  /** 새 버전이 나오면 상태 표시줄에 알림 (GitHub 릴리스 확인) */
  checkUpdates: boolean
  /** keyboard-interactive 에서 OTP 를 묻는 프롬프트 예시 — *는 가변 부분, 대소문자 무시, 포함되면 인식 */
  totpPrompts: string[]
}

/** 지금 쓰는 것보다 새 버전 — url 은 GitHub 릴리스 페이지 */
export interface UpdateInfo { version: string; url: string }

/** 라이선스 상태 (src/main/license.ts). enforced=false 면 이 빌드는 검사하지 않는다(개발 실행, Windows 외 OS)
 *  reason — missing: 키 없음, malformed: 형식 오류, mismatch: 다른 PC 키, expired: 만료, machine: 기기 코드를 못 읽음,
 *  build: 비밀값 없이 만든 빌드 */
export interface LicenseStatus {
  valid: boolean
  enforced: boolean
  machine: string | null
  reason?: 'missing' | 'malformed' | 'mismatch' | 'expired' | 'machine' | 'build'
  expires?: string
  file?: string
}

export interface GitSyncConfig { enabled: boolean; remote: string; branch: string }
export interface GitSyncStatus {
  config: GitSyncConfig
  state: 'disabled' | 'idle' | 'syncing' | 'synced' | 'locked' | 'conflict' | 'password-required' | 'error'
  message: string
  lastSync?: number
}
export interface GitSyncDiffField {
  label: string
  local: string
  remote: string
  /** 메모·명령·스니펫은 사용자가 펼칠 때만 표시한다. 계정 비밀값은 포함하지 않는다. */
  concealed?: boolean
}
export interface GitSyncDifference {
  category: 'hosts' | 'groups' | 'snippets' | 'credentials' | 'vault'
  id: string
  name: string
  kind: 'local-only' | 'remote-only' | 'changed'
  fields: GitSyncDiffField[]
}
export interface GitSyncPreview {
  token: string
  createdAt: number
  expiresAt: number
  remoteExists: boolean
  differences: GitSyncDifference[]
  notes: string[]
}
export type GitSyncPreviewResult = { state: 'ready'; preview: GitSyncPreview } | { state: 'password-required'; message: string }

/** 앱을 다시 켤 때 복원할 탭·분할 — 창마다 서버 id 또는 로컬 시작 폴더만 기억한다 */
/** plain: 세션 유지 서버를 tmux 없이 일반 접속으로 연 창 */
export type SavedPane = { hostId: string; tmux?: string; plain?: boolean } | { local: { cwd?: string } }

export interface SessionMetrics {
  pingMs: number | null
  uptimeSec: number | null
  cpu: number | null
  memory: number | null
  disk: number | null
}
export type SavedLayout =
  | { type: 'pane'; pane: SavedPane; color?: string; terminalTheme?: string }
  | { type: 'split'; dir: 'row' | 'col'; sizes: number[]; children: SavedLayout[] }
export interface SavedTab { title?: string; color?: string; root: SavedLayout; focused: number; zoomed?: number | null }
export interface SavedWorkspace { tabs: SavedTab[]; active: number; savedAt: number }

/** ~/.ssh/config 동기화 결과 */
export interface SshConfigStatus {
  /** 파일에 반영된 서버 수 */
  count: number
  /** 파일에 반영된 서버 id */
  ids: string[]
  /** 이 PC 의 자동 동기화 설정 */
  auto: boolean
  /** ~/.ssh/brightterm.conf */
  file: string
  /** ~/.ssh/config */
  config: string
  at?: number
  error?: string
}

export interface StoreData {
  version: number
  groups: Group[]
  hosts: Host[]
  snippets: Snippet[]
  knownHosts: KnownHost[]
  settings: Settings
  workspace?: SavedWorkspace
}

export type CredentialKind = 'password' | 'key' | 'totp'

export interface CredentialMeta {
  id: string
  name: string
  kind: CredentialKind
  username?: string
  /** kind 'totp' 의 설정 */
  totp?: TotpMeta
  updatedAt: number
}

export interface CredentialSecret {
  username?: string
  password?: string
  privateKey?: string
  passphrase?: string
  /** kind 'totp' 의 Base32 비밀키 */
  totpSecret?: string
}

export interface CredentialInput extends CredentialSecret {
  id?: string
  name: string
  kind: CredentialKind
  totp?: TotpMeta
}

export interface VaultStatus {
  initialized: boolean
  unlocked: boolean
  osUnlockAvailable: boolean
  osUnlockEnabled: boolean
  osUnlockKind?: 'windows' | 'touchid' | 'keychain' | 'linux'
}

export type SessionState = 'connecting' | 'connected' | 'reconnecting' | 'closed' | 'error'

export interface SessionInfo {
  id: string
  hostId: string | null
  title: string
  protocol: Protocol
  target: string // user@host:port or COM3@115200
  color?: string
  env?: Env
  state: SessionState
  connectedAt?: number
  message?: string
  /** 이 연결의 포워딩 리스너 상태 */
  forwards?: SessionForward[]
  canSftp: boolean
  /** 접속 뒤 백그라운드로 SFTP 채널을 열어 본 결과 — shell: SFTP 는 안 되지만 SSH 명령(cat·ls)으로 파일을 다룬다,
   *  unavailable: 명령 채널도 안 돼 파일 버튼을 흐리게 */
  sftp?: 'checking' | 'ok' | 'shell' | 'unavailable'
  /** SFTP·명령 채널 확인이 실패한 이유 (서버 거부 메시지 또는 시간 초과) — 버튼 툴팁·접속 로그에 보인다 */
  sftpError?: string
  /** 세션 유지(tmux) 로 연 창 */
  persist?: boolean
  /** 붙은 tmux 세션 이름(SSH) — 재접속·탭 복원 때 같은 세션으로 */
  tmuxSession?: string
  /** tmux 에 붙어 있을 때 지금 마우스 모드 — 붙지 않았으면 없다 */
  tmuxMouse?: boolean
}

/** 접속한 서버의 OS·로그인 쉘 — os 는 uname -s, osVersion 은 AIX 면 7.3, 그 밖에는 uname -r */
export interface ServerEnv {
  os: string
  osVersion: string
  shell: string
  /** Linux 배포판 (/etc/os-release) */
  distro?: { id: string; like: string; version: string; name: string }
}

/** 세션 유지 창을 열 때 tmux 세션 고르기 — name: 그 세션에, 'auto': 묻지 않고 쉬는 세션에(없으면 새로), 'none': tmux 없이 일반 접속, 없으면 물어본다 */
export type TmuxPick = { name: string } | 'auto' | 'none'

export interface TmuxSessionInfo {
  name: string
  /** 만든 시각 (ms) */
  created: number
  /** 마지막 활동 (ms) */
  activity: number
  /** 붙어 있는 클라이언트 수 — 0 이 아니면 다른 창에서 보고 있다 */
  attached: number
  /** 활성 창에서 돌고 있는 프로그램 */
  command: string
}

/** 서버 확인 결과 — tmux 유무와, 없을 때 터미널에 넣어 줄 설치 명령 */
export interface TmuxCheck {
  installed: boolean
  version?: string
  os?: string
  /** 배포판에 맞는 설치 명령. 알 수 없으면 없음 */
  installCommand?: string
  /** root 도 아니고 sudo 도 없을 때 */
  needsAdmin?: boolean
}

export interface AdhocTarget {
  host: string
  /** protocol 'local' 일 때 시작 폴더 */
  cwd?: string
  port?: number
  username?: string
  protocol?: Protocol
  /** 탭 이름 — 비우면 user@host */
  title?: string
}

/** 실행 인자(PuTTY·Xshell·SecureCRT 형식)로 들어온 접속 — 비밀번호·키는 메인에만 두고 id 로 찾는다 */
export interface LaunchItem {
  id: string
  hostId?: string
  target?: AdhocTarget
  error?: string
}

export interface SftpEntry {
  name: string
  path: string
  isDir: boolean
  isLink: boolean
  size: number
  mtime: number
  mode: number
  perm: string
}

export interface Transfer {
  batchId?: string
  startedAt?: number
  updatedAt?: number
  id: string
  sessionId: string
  name: string
  direction: 'up' | 'down'
  bytes: number
  total: number
  state: 'queued' | 'running' | 'done' | 'error' | 'canceled'
  error?: string
  remotePath: string
  localPath?: string
}

export type UiRequest =
  | { reqId: string; kind: 'hostkey'; sessionTitle: string; hostPort: string; keyType: string; fingerprint: string; changed: boolean; oldFingerprint?: string }
  | { reqId: string; kind: 'password'; sessionTitle: string; prompt: string; username: string; allowSave: boolean; failed?: boolean }
  | { reqId: string; kind: 'keyboard'; sessionTitle: string; name: string; instructions: string; prompts: { prompt: string; echo: boolean }[] }
  | { reqId: string; kind: 'passphrase'; sessionTitle: string }
  | { reqId: string; kind: 'username'; sessionTitle: string }
  | { reqId: string; kind: 'tmux'; sessionTitle: string; sessions: TmuxSessionInfo[] }

export interface ImportCandidate {
  source: 'putty' | 'ssh-config' | 'aws'
  name: string
  host: Partial<Host>
  keyFile?: string
  /** 점프 호스트의 주소 — 같이 가져오는 후보나 이미 있는 서버 중 host 가 같은 것으로 잇는다 */
  jumpVia?: string
  note?: string
}

/** 이 PC 의 ~/.ssh/*.pub — 서버에 등록할 키 후보 */
export interface LocalPublicKey {
  name: string
  path: string
  type: string
  comment: string
  fingerprint: string
  /** 같은 이름의 개인 키 파일이 옆에 있다 */
  hasPrivate: boolean
}

export interface ClipboardInfo {
  type: 'image' | 'files' | 'text' | 'empty'
  text?: string
  files?: string[]
  imageSize?: { width: number; height: number }
}

export const LINUX_FONT_FAMILY = "'D2Coding ligature', 'D2Coding', 'DejaVu Sans Mono', 'Noto Sans Mono', 'Noto Sans CJK KR', monospace"

export const MAC_FONT_FAMILY = "'D2Coding ligature', 'D2Coding', Menlo, 'Apple SD Gothic Neo', monospace"

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  terminalTheme: 'BrightTerm Dark',
  fontFamily: "'D2Coding ligature', 'D2Coding', 'Cascadia Mono', Consolas, 'Malgun Gothic', monospace",
  fontSize: 14,
  lineHeight: 1.15,
  cursorStyle: 'block',
  cursorBlink: true,
  scrollback: 10000,
  copyOnSelect: true,
  rightClickPaste: true,
  ctrlVPaste: true,
  confirmMultilinePaste: true,
  shiftEnterNewline: true,
  osc52Clipboard: true,
  guardDangerousOnProd: true,
  dangerousPatterns: ['rm\\s+-[a-zA-Z]*r[a-zA-Z]*f', 'rm\\s+-[a-zA-Z]*f[a-zA-Z]*r', '\\breboot\\b', '\\bshutdown\\b', '\\bhalt\\b', '\\bpoweroff\\b', 'mkfs', 'dd\\s+if=', '\\bDROP\\s+(TABLE|DATABASE)\\b', '\\bTRUNCATE\\b', 'systemctl\\s+(stop|restart)'],
  autoReconnect: true,
  reconnectPolicy: { ...DEFAULT_RECONNECT_POLICY },
  autoLockMinutes: 15,
  uploadDir: '~/.brightterm/uploads',
  uploadCleanupDays: 7,
  insertPathQuote: true,
  sessionLog: false,
  sessionLogOptions: { ...DEFAULT_SESSION_LOG_OPTIONS },
  sshConfigAutoSync: false,
  bell: false,
  sidebarWidth: 260,
  rightPanelWidth: 340,
  restoreTabs: true,
  rememberWindow: true,
  checkUpdates: true,
  totpPrompts: ['Verification code', 'One-time password', 'One time password', 'OTP', 'Passcode', 'Token code', 'Authenticator code', 'Google Authenticator', '인증 코드', '인증번호', '일회용 비밀번호']
}

export const ENV_COLORS: Record<Env, string> = {
  prod: '#ef4444',
  stage: '#f59e0b',
  dev: '#22c55e',
  device: '#3b82f6',
  none: '#64748b'
}

export const ENV_LABELS: Record<Env, string> = {
  prod: '운영',
  stage: '스테이징',
  dev: '개발',
  device: '장비',
  none: '일반'
}

export const PALETTE = ['#ef4444', '#f97316', '#f59e0b', '#eab308', '#22c55e', '#10b981', '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#64748b']
