# BrightTerm Extended

**1.3.0 · BrightTerm에서 파생된 비공식 포크**입니다. [원본 BrightTerm](https://github.com/Yeosup/BrightTerm)의 저작권·라이선스 고지를 유지하며, 이 포크는 독립적으로 버전을 관리합니다.

기존 BrightTerm의 설정·볼트·Git 동기화 형식과 앱 식별자를 유지합니다. 데스크톱 데이터는 기존 `BrightTerm` 폴더, Windows 포터블 데이터는 `BrightTerm-data`에 계속 저장합니다. 원본과 별도 데이터로 동시에 사용하는 구성은 아닙니다. 새 버전 알림은 [이 포크의 릴리스](https://github.com/dearmai/BrightTerm/releases)를 확인합니다.

PuTTY를 대신할 **Windows·macOS·Linux용 SSH / Telnet / 시리얼 / 로컬 터미널**입니다. 서버를 10대 넘게 동시에 띄워도 어느 창이 어느 서버인지 바로 알아볼 수 있게 만드는 것이 목표입니다.

![BrightTerm](./docs/screenshot.png)

- 서버 계정은 내 PC에 암호화해 저장합니다. 원하는 Git 저장소로 암호화 동기화를 켤 수 있으며, BrightTerm 전용 서버·회원가입은 없습니다.
- AWS EC2 인스턴스를 불러와 배스천(점프 호스트) 경유 접속까지 자동으로 설정합니다.
- 캡처 이미지를 붙여넣으면 서버로 올리고 경로를 입력해 줍니다. 서버에서 Claude Code 같은 CLI를 쓸 때 편합니다.
- 내 PC의 셸도 같은 창에서 엽니다. 프로젝트 폴더마다 로컬 터미널을 등록해 두면 폴더 하나로 여러 프로젝트를 격자로 띄울 수 있습니다.

## Android (휴대폰 · Samsung DeX)

별도 네이티브 Android 앱을 `android/`에서 개발합니다. SSH 비밀번호·키 인증, 여러 세션, SFTP, 데스크톱 호환 Git 동기화, 기기 암호화 저장, 터치 보조키 및 창 크기에 반응하는 DeX 배치를 제공합니다. Android 11 이상이 필요합니다. 데스크톱 기능 전체를 지원하는 버전은 아니며 DeX 실기기 검증은 남아 있습니다. 빌드·설치·지원 범위는 [Android 안내](./android/README.md)를 참고하세요.

```sh
make android-run
# 여러 기기 연결 시: make android-run ANDROID_SERIAL=<기기_ID>
# APK만 만들기: make android-build
```

## 설치

**[최신 버전 내려받기 → Releases](https://github.com/dearmai/BrightTerm/releases/latest)**

| 운영체제 | 파일 | 비고 |
| --- | --- | --- |
| Windows | `BrightTerm Extended-Setup-1.3.0.exe` | 설치형. 설치 경로 선택, 바탕화면 바로가기 |
| Windows | `BrightTerm Extended-Portable-1.3.0.exe` | 설치 없이 실행. 설정·볼트는 실행 파일 옆 `BrightTerm-data` 폴더에 저장 |
| macOS (Apple Silicon) | `BrightTerm Extended-1.3.0-mac-arm64.dmg` | M1 이후 맥 |

- **Windows**: "Windows의 PC 보호" 창이 뜨면 `추가 정보 → 실행`을 누르세요(코드 서명 전 빌드).
- **macOS**: Apple 공증을 받은 빌드입니다. dmg에서 앱을 응용 프로그램 폴더로 끌어 넣고 바로 여세요. 처음 사내망(192.168.x.x 등) 서버에 접속할 때 **로컬 네트워크 접근**을 물으면 `허용`을 누르세요. 거부했다면 `시스템 설정 → 개인정보 보호 및 보안 → 로컬 네트워크`에서 켤 수 있습니다.

처음 실행하면 **마스터 비밀번호**를 정합니다. 서버 비밀번호와 키는 이 비밀번호로 암호화되어 PC에 저장됩니다. Git 동기화를 켜면 지정한 저장소에도 암호화된 사본을 보관합니다. 이때 나오는 **복구 코드 24자리**는 꼭 따로 보관하세요. 마스터 비밀번호를 잊으면 이 코드로만 복구할 수 있습니다.

### Windows 소스 빌드 및 설치

Node.js 22.12 이상, GNU Make, Go(보안 프로그램 연동 브릿지 빌드용)가 설치된 PowerShell에서 실행하세요:

```powershell
make build
make install
```

Windows의 `make install`은 기본적으로 무인 설치합니다. 설치 마법사를 열려면 `make install SILENT=0`을 사용하세요.

`make build`는 의존성을 준비하고 현재 사용자 인증서 저장소의 코드 서명 키로 서명한 설치형·포터블 파일을 `dist/`에 만듭니다. `make install`은 빌드 후 무인 설치를 실행하고 완료될 때까지 기다립니다. 실행 중인 BrightTerm은 먼저 종료하세요. 서명 인증서 준비와 백업은 [코드 서명 안내](./docs/codesign.md)를 참고하세요. Windows 패키지는 PC 별 라이선스 키가 있어야 실행되며, 빌드하려면 `.env`에 라이선스 비밀값이 있어야 합니다. [라이선스 키 안내](./docs/license-keys.md) GNU Make 없이 빌드하려면 `npm ci` 후 `npm run dist:win:signed`를 실행하세요.

### macOS 소스 빌드 및 설치

Node.js 22.12 이상(권장 24 LTS)과 Xcode Command Line Tools(`xcode-select --install`)를 준비한 뒤, 프로젝트 폴더에서 실행하세요:

```bash
make install
```

현재 Node.js의 아키텍처(Apple Silicon 또는 Intel)로 앱을 빌드하고 `/Applications/BrightTerm Extended.app`에 설치합니다. 일반 사용자로 실행하세요. 설치 폴더에 쓰기 권한이 없을 때만 sudo를 요청합니다. 실행 중인 BrightTerm은 먼저 종료하세요.

`make build`는 앱 번들만 생성합니다. 관리자 권한 없이 사용자 응용 프로그램 폴더에 설치하려면 `make install MACOS_INSTALL_DIR="$HOME/Applications"`를 사용하세요. 설치 후 `open "/Applications/BrightTerm Extended.app"`으로 실행할 수 있습니다.

로컬 macOS 빌드는 `make install` / `make build` 실행 시 `BrightTerm Local Development` 자체 서명 인증서를 확인하고, 없으면 한 번 생성합니다. 이후에는 같은 인증서로 서명하며 타임스탬프·공증 서버에 요청하지 않습니다. 최초 인증서 신뢰 등록 때 macOS 승인이 필요할 수 있습니다. 인증서는 코드 서명 용도로만 신뢰합니다.

인증서와 개인 키는 저장소 밖 `~/Library/Application Support/BrightTerm/build-signing/`의 전용 키체인에 보관합니다. 재설치해도 이 폴더는 유지됩니다. 같은 앱으로 인식되도록 이 폴더를 삭제하거나 매번 새 인증서를 만들지 마세요. 백업 시 폴더 전체를 안전하게 보관하세요. 정식 릴리즈 서명은 별도 작업입니다.

### Linux (Ubuntu / HamoniKR)

Node.js 22.12 이상(권장 24 LTS)을 설치한 뒤, 프로젝트 폴더에서 `make install`로 빌드와 설치를 한 번에 실행할 수 있습니다. 현재 PC와 같은 아키텍처로 생성됩니다.

```bash
sudo apt install build-essential python3 libsecret-1-0
make install
```

`make install`은 npm 의존성을 준비하고 deb 패키지를 빌드한 뒤 apt로 설치합니다. 일반 사용자로 실행하세요. 관리자 권한은 마지막 설치 단계에서만 sudo로 요청합니다. 같은 버전을 수정한 경우에도 다시 설치됩니다.

설치 후 앱 메뉴 또는 `brightterm` 명령으로 실행합니다. 삭제는 `sudo apt remove brightterm`입니다. `make build`는 실행 폴더만, `make deb`는 설치 패키지만 만들고 `make test`는 리눅스 실행 테스트를 수행합니다.

ARM64 Linux에서도 `make deb` / `make install`을 그대로 사용할 수 있습니다. x64 Linux에서 ARM64 deb를 교차 빌드하려면 크로스 컴파일러를 설치하고 아키텍처를 지정하세요:

```bash
sudo apt install gcc-aarch64-linux-gnu g++-aarch64-linux-gnu
make deb ARCH=arm64
# 의존성이 이미 설치되어 있다면:
npm run dist:linux:deb:arm64
```

결과는 `dist/BrightTerm Extended-1.3.0-linux-arm64.deb`입니다. 패키징 과정에서 로컬 터미널용 `node-pty`도 대상 아키텍처로 컴파일합니다. 교차 빌드한 패키지는 ARM64 장치에서 설치·실행하세요.

#### PRoot-Distro에서 실행

Ubuntu 24.04.5 / aarch64 / `6.17.0-PRoot-Distro` 환경에서 기본 실행 시 `Trace/breakpoint trap`과 Chromium zygote의 `Broken pipe`가 발생하고, 아래 옵션으로 실행에 성공한 사례가 확인됐습니다:

```bash
brightterm --no-sandbox
# 설치 폴더에서 직접 실행할 때:
"/opt/BrightTerm Extended/brightterm" --no-sandbox
```

PRoot 환경의 Chromium 샌드박스 호환 문제로 보입니다. 이 옵션은 Chromium 프로세스의 샌드박스 보호를 해제하므로 필요한 PRoot 환경에서만 사용하세요. 앱 메뉴에서도 필요하면 사용자 바로가기의 실행 명령에 `--no-sandbox`를 추가합니다. 일반 Linux 패키지에는 기본 적용하지 않습니다. 옵션의 동작은 [Electron 공식 문서](https://www.electronjs.org/docs/latest/tutorial/sandbox/)를 참고하세요.

설치 없이 실행하려면 `npm run dist:linux`로 AppImage를 생성하고 실행 권한을 부여하세요:

```bash
chmod +x dist/"BrightTerm Extended-1.3.0-linux-"*.AppImage
./dist/"BrightTerm Extended-1.3.0-linux-"*.AppImage
```

FUSE가 없는 환경에서는 AppImage의 `--appimage-extract-and-run` 옵션을 사용할 수 있습니다. 개발 실행은 `npm run dev`, 폴더 빌드는 `npm run dist:linux:dir`입니다.

- 로컬 셸은 `$SHELL`을 우선 사용하고, 없으면 `/bin/bash`, `/bin/sh` 순으로 선택합니다.
- 로컬 세션 유지 기능에는 `tmux`가 필요합니다(`sudo apt install tmux`). 데스크톱에서 Ctrl+Alt+T를 가로채면 앱의 빠른 접속 → 로컬을 사용하세요.
- 시리얼 포트는 `/dev/ttyUSB0`, `/dev/ttyACM0` 등입니다. 권한 오류가 있으면 장치의 소유 그룹을 확인하세요. Ubuntu/HamoniKR의 `dialout` 장치라면 `sudo usermod -aG dialout "$USER"` 후 다시 로그인합니다.
- OS 잠금 해제는 GNOME Keyring/KWallet이 사용 가능할 때만 켤 수 있습니다. 키링이 없는 환경에서도 마스터 비밀번호로 사용할 수 있습니다.
- Linux에서는 유휴 시간과 절전 진입으로 자동 잠금을 처리합니다. 화면 잠금 이벤트 지원은 데스크톱 환경에 따라 다릅니다.

### Windows ↔ macOS ↔ Linux 옮기기

쓰던 PC에서 `설정 → 백업 → 백업 내보내기`로 만든 `.btbackup` 파일을 새 PC에서 `백업 가져오기` 하면 서버 목록·저장된 비밀번호·설정이 그대로 옮겨집니다. 같은 마스터 비밀번호로 열립니다. (OS 계정 잠금 해제 설정은 옮겨지지 않으니 새 PC에서 다시 켜세요.)

### Git으로 볼트·연결 정보 동기화

1. **설정 → Git 동기화**에서 Git URL(예: `git@github.com:사용자/볼트저장소.git`)과 브랜치(기본 `main`)를 입력합니다.
2. **자동 동기화**를 켜고 **설정 저장**을 누릅니다. URL만 저장하고 동기화는 꺼 둘 수도 있습니다. 설정은 이 PC에만 저장됩니다.
3. 빈 저장소/브랜치에는 현재 볼트·서버 목록·폴더를 자동으로 올립니다. 기존 저장소의 다른 파일은 유지합니다.
4. 다른 PC에서는 로컬 볼트를 먼저 설정하고 같은 URL·브랜치를 저장합니다. 처음 연결해 양쪽 데이터가 다르면 **원격 데이터 가져오기**를 선택하고, 원래 PC에서 사용하던 **원격 볼트 마스터 비밀번호**를 입력합니다.

타이틀바 오른쪽의 동기화 아이콘에서 진행·완료·잠금·충돌·오류 상태를 확인할 수 있습니다. 마우스를 올리면 상세 상태와 마지막 동기화 시간이 표시되고, 클릭하면 Git 동기화 설정이 열립니다.

- Git 실행 파일이 필요합니다. SSH 키/에이전트 또는 HTTPS Git 자격 증명 관리자에 미리 인증해 두세요. URL에 비밀번호나 토큰을 넣는 방식은 지원하지 않습니다.
- **앱 시작** 시 원격 변경을 확인하고, **연결 추가·수정·삭제, 폴더·스니펫 변경, 계정·키·마스터 비밀번호 변경** 후 약 1초 동안 변경을 모아 자동으로 동기화합니다. 잠긴 볼트는 잠금 해제 후 적용·업로드합니다. `지금 동기화`로 수동 실행할 수도 있습니다.
- Git에는 `brightterm.vault.json` 한 파일을 저장합니다. 연결 주소·사용자명·메모·폴더·자격 증명을 포함한 전체 내용은 볼트 키로 AES-256-GCM 암호화합니다. 마스터 비밀번호는 전송하지 않으며, 비밀번호로 감싼 볼트 키와 복호화에 필요한 KDF 정보만 암호문과 함께 저장합니다.
- 화면·폰트·작업 공간·스니펫·최근 사용 시각·SSH 호스트 키 신뢰 기록·OS 키링 잠금 해제 정보는 PC별로 유지합니다. OS별 로컬 셸/경로는 연결 정보에 포함되므로 다른 OS에서는 필요에 따라 수정하세요.
- 로컬과 원격이 모두 바뀌면 **충돌**로 표시하고 자동 덮어쓰기를 중단합니다. **차이 미리보기**로 서버·폴더·스니펫·계정별 양쪽 값을 확인한 뒤 사용할 쪽을 선택하세요. 비밀번호·개인 키의 내용은 표시하지 않으며, 비교 후 데이터가 바뀌면 다시 비교해야 합니다. [자세한 안내](docs/git-sync-conflict-preview.md). 원격을 가져오기 전 로컬 데이터는 앱 데이터 폴더의 `git-sync/backups/`에 백업되고, 로컬을 올릴 때 기존 원격 내용은 Git 기록에 남습니다. 강제 푸시는 하지 않습니다. 동시에 수정된 항목을 자동 병합하지는 않습니다.
- 네트워크/인증 실패 시 로컬 변경을 보존하고 30초 후 다시 시도합니다. 전송 전에 앱을 닫아도 다음 시작에서 남은 변경을 확인합니다. 마지막 성공 시각과 오류는 설정 및 하단 상태 표시줄에서 확인할 수 있습니다.
- 기록에 남은 이전 암호문은 데이터 삭제나 마스터 비밀번호 변경 후에도 Git에 남습니다. 저장소 접근 권한과 Git 기록은 별도로 관리하세요. 자동 동기화를 꺼도 원격 기록은 삭제되지 않습니다.

## 주요 기능

> 최근 변경 사항(세션 유지 세션 선택·tmux 설치, SSH 키 등록 등)은 [변경 내역](./docs/CHANGELOG.md)에 정리돼 있습니다.

| 기능 | 사용법 |
| --- | --- |
| 로컬 터미널 | 내 PC의 셸(Linux: bash·zsh 등, macOS: zsh 등, Windows: PowerShell·cmd·WSL)을 엽니다. 바로 열려면 ⇧⌘T / Ctrl+Alt+T 또는 빠른 접속에서 "로컬". 자주 쓰는 폴더는 `+ 서버 → 프로토콜: 로컬`에서 **시작 폴더**와 셸을 정해 저장합니다. 예: `Work` 폴더에 프로젝트마다 하나씩 만들고 폴더 ▶로 4분할. 캡처를 붙여넣으면 `~/.brightterm/uploads/`에 저장하고 경로를 입력합니다. `exit` 후 Enter를 누르면 새 셸을 엽니다. |
| 서버 가져오기 | `가져오기` 버튼. **PuTTY 세션**(Windows 레지스트리, macOS/Linux `~/.putty/sessions`)과 **`~/.ssh/config`**를 읽습니다. 호스트·포트·사용자·키·포트 포워딩(`LocalForward`/`RemoteForward`)·점프 호스트(`ProxyJump`)·시리얼·인코딩·백스페이스 키(`Control-H`) 설정이 옮겨집니다. 처음 실행할 때 자동으로 제안합니다. |
| AWS EC2 가져오기 | `가져오기 → AWS EC2 불러오기`. 설치된 **aws CLI의 자격 증명**(`aws configure`)으로 모든 리전의 인스턴스를 읽습니다. 공인 IP가 없는 서버는 같은 VPC의 배스천(이름 앞부분이 같은 것 우선, 예: `shop-app` → `shop-bastion`)을 점프 호스트로 자동 연결합니다. 접속 계정은 AMI로 고르고(ubuntu/ec2-user 등), 키는 `~/.ssh/<키 페어 이름>.pem`에서 찾아 볼트에 넣습니다. |
| 점프 호스트 (배스천 경유) | 서버 편집 → 고급 → 점프 호스트에서 먼저 거쳐 갈 서버를 고릅니다. 여러 단계도 됩니다. 베스천을 따로 등록하기 싫으면 **직접 입력**을 골라 베스천 주소·사용자·키를 그 자리에 적습니다(키는 볼트에 암호화). 서버를 더블클릭하면 베스천을 거쳐 한 번에 접속하고, 이 서버에 건 포트 포워딩(예: RDS 터널)도 같이 열립니다. |
| 포트 포워딩 (터널링) | 서버 편집 → 고급 → 포트 포워딩. **L**(로컬: 내 PC 포트 → 서버 쪽 주소)과 **R**(원격: 서버 포트 → 내 PC 쪽 주소). 접속해 있는 동안 유지됩니다. 예: `L 127.0.0.1:9090 → 127.0.0.1:9090` 후 브라우저에서 `https://localhost:9090` |
| 원격 데스크톱 (RDP) | 서버 편집 → 기본 → **서버 OS**를 Windows 로 고르면 **원격 데스크톱** 탭이 생깁니다. **RDP 허용 상태 확인**으로 원격 데스크톱이 켜져 있는지·보안 방식(NLA·TLS)·인증서를 봅니다(로그인 안 함). 우클릭 → **원격 데스크톱(RDP) 연결**로 엽니다 — **내장**(앱의 별도 창, IronRDP) 또는 **외부 앱**(`.rdp` 파일 → mstsc·Windows App·Remmina). **클립보드 동기화**는 서버별로 켜고 끕니다. 점프 호스트·프록시·이 서버의 SSH 터널을 거칠 수 있고, "기본 연결을 RDP 로"를 켜면 더블클릭이 RDP 를 엽니다. 실제 Windows(NLA) 서버 검증은 남아 있습니다. |
| ID/PW 저장 | 서버 편집 → 인증 탭에서 입력합니다. 또는 접속할 때 묻는 창에서 "저장"을 체크하세요. 여러 서버가 한 계정을 쓰면 "공유 계정"으로 묶을 수 있습니다. |
| SSH 키 등록 | 비밀번호로 로그인하는 서버에 마우스를 올려 🔑(또는 우클릭 → SSH 키 등록…). `~/.ssh`의 공개키 중 하나를 골라 서버의 `~/.ssh/authorized_keys`에 넣습니다. 이미 등록된 키면 건너뜁니다. [자세히](./docs/CHANGELOG.md#ssh-키-등록) |
| 창 구분 | 서버·폴더마다 환경(운영/스테이징/개발/장비)과 색을 지정합니다. 탭, 패널 머리글, 트리, 워터마크가 그 색을 따르고, 선택된 패널은 머리글 아래 색 선으로 표시됩니다(운영 서버는 빨강). |
| 화면 분할 | 같은 서버를 오른쪽/아래로 나눠 엽니다. 폴더를 우클릭한 뒤 "폴더 전체를 그리드로 열기"를 누르면 폴더의 서버가 한 화면 격자로 열립니다. 사이드바에서 이미 열린 서버를 클릭하면 그 탭·패널로 이동하고(여러 개면 누를 때마다 다음 것), 패널을 옮기면 사이드바 선택도 따라갑니다. 새로 하나 더 열려면 항목에 마우스를 올려 ▶. |
| 빠른 접속 | 서버 이름이나 IP를 검색하거나 `user@host:port`를 바로 입력합니다. `>`로 시작하면 명령을 실행합니다. |
| 이미지 전송 (Claude Code 등) | SSH 터미널에서 캡처를 붙여넣으면 서버 `~/.brightterm/uploads/`에 PNG로 올라가고 그 경로가 입력됩니다. 파일을 터미널에 끌어다 놓아도 같습니다. |
| SFTP | 같은 연결로 파일 패널이 열립니다(재로그인 없음). 끌어다 놓아 업로드하고, 우클릭으로 다운로드·삭제·권한·이름 변경을 합니다. 이미지 미리보기와 "로컬 앱으로 편집"(저장하면 자동 업로드)도 있습니다. |
| 동시 입력 | 한 탭의 모든 패널에 같은 명령을 입력합니다. |
| 운영 서버 보호 | 운영 서버에서 `rm -rf`, `reboot`, `DROP TABLE` 같은 명령을 실행하거나 붙여넣으면 확인 창을 띄웁니다. 여러 줄을 붙여넣을 때도 확인합니다. |
| 세션 유지 (tmux) | 서버·로컬 터미널 편집 → 기본 → **세션 유지**를 켜면 접속할 때 tmux 세션에 붙습니다(서버 목록에 겹친 네모 표시). 창을 닫거나 앱을 꺼도 안에서 돌던 프로그램(Claude Code 등)이 계속 돌고, 다시 열면 그 화면에 그대로 붙습니다. 서버에는 tmux 가 있어야 하며, **서버 확인**을 누르면 tmux 유무와 배포판에 맞는 설치 명령을 알려 주고 **터미널에서 설치**로 새 탭에 그 명령을 입력해 줍니다(sudo 비밀번호는 직접 입력). SSH 서버에 이전 tmux 세션이 있으면 접속할 때 **이어 쓸 세션을 고르거나 새 세션**을 열 수 있고(새 세션은 이름 뒤에 -2, -3 …, 목록에서 세션 끝내기도 가능), 자동 재접속·탭 복원은 묻지 않고 그 창이 쓰던 세션에, 폴더 그리드 열기는 쉬는 세션에 붙습니다. macOS 로컬은 `brew install tmux`. Windows 로컬은 WSL 셸에서만. 새로 만드는 로컬 터미널은 tmux 가 있으면 세션 유지가 기본으로 켜집니다. 자동 실행 명령(예: `claude --continue`)은 tmux 세션을 처음 만들 때만 실행되고, 다시 붙을 때는 돌던 프로그램에 그대로 붙습니다. 마우스 휠 스크롤이 되도록 맞춰 두며, 글자 선택은 ⌥+드래그(Windows Shift+드래그). 완전히 끝내려면 그 창에서 `exit`. Claude Code 창으로 쓰는 방법은 [아래](#claude-code-창-띄워-두기-세션-유지)에. |
| 탭·분할 복원 | 앱을 다시 켜면 닫을 때 열려 있던 탭과 분할 배치로 다시 접속합니다(설정 → 연결에서 끌 수 있음). 세션 유지를 켠 창은 하던 화면 그대로 돌아옵니다. 저장하지 않고 바로 연 SSH 창은 비밀번호가 필요해 복원하지 않습니다. |
| 창 크기 기억 | 다시 켜면 마지막 창 크기·위치(최대화 포함)로 엽니다. 모니터가 바뀌어 화면 밖이면 가운데로. 설정 → 모양에서 끄거나 **원래 크기로** 되돌릴 수 있습니다. |
| 자동 재접속 | 연결이 끊기면 2·4·8…초 간격으로 다시 연결합니다. 끊긴 창에서 Enter를 누르면 바로 재접속합니다. 앱 전체는 설정 → 연결에서, 서버별로는 서버 편집 → 고급 → **끊기면 자동 재접속**에서 켜고 끕니다(SSH·텔넷). 서버별 값을 **앱 설정 따르기**로 두면 앱 설정을 씁니다. |
| 유휴 방지 명령 | 서버 편집 → 고급(SSH·텔넷). 셸의 `TMOUT` 으로 끊기는 서버에서, 프롬프트에 입력이 없으면 지정한 간격(기본 240초)마다 명령(기본 `date`, 비우면 Enter)을 보냅니다. 대체 화면 프로그램(vi·less 등)이 실행 중이거나, 입력하던 줄이 있거나, 프롬프트가 셸로 보이지 않으면(`SQL>` 등) 보내지 않습니다. ksh 의 `shell will time out` 경고가 보이면 간격과 상관없이 바로 보냅니다. tmux 세션 유지 창에서는 동작하지 않습니다. 접속 제한 시간이 보안 정책이라면 사용해도 되는지 먼저 확인하세요. |
| 시리얼 (RS-485/USB) | 프로토콜에서 "시리얼"을 고릅니다. Windows는 `COM3`, macOS는 `/dev/cu.usbserial-…` 형식입니다. baud, 패리티, 흐름 제어, Enter 전송값(CR/LF/CRLF), 로컬 에코를 설정할 수 있습니다. |
| 잠금 해제 | 마스터 비밀번호 대신 **Windows 계정** 또는 **macOS Touch ID(키체인)**으로 열 수 있습니다(설정 → 보안). |
| 서버별 터미널 호환 | 서버 편집 → **터미널** 탭. Linux·AIX·HP-UX·Solaris·SCO·BusyBox·네트워크 장비 템플릿을 누르면 터미널 종류(TERM)·키 코드가 채워지고, Backspace(`^?`/`^H`)·Delete·Home/End·Enter 를 직접 고를 수도 있습니다. SSH 는 접속할 때 서버의 `stty erase` 도 Backspace 값으로 맞춥니다. 인코딩은 UTF-8·EUC-KR(AIX `IBM-eucKR`)·CP949·EUC-JP·Shift_JIS·GBK·Big5·Latin-1·Windows-1252 |
| 접속 상세 로그 | 탭 제목을 우클릭(Android는 길게 터치) → **접속 상세 로그**. `ssh -v`·`-vv`처럼 알고리즘 협상, 호스트 키, 인증 방식, 끊김 사유와 오류 원문을 접속할 때부터 자동으로 모아 둡니다. `ssh` 명령이 아니라 내장 SSH 라이브러리의 디버그 출력이라 줄 형식은 OpenSSH와 다릅니다. 비밀번호·키와 터미널 입출력은 기록하지 않습니다. 메모리에만 있고 탭을 닫으면 사라지며, 탭마다 처음 1000줄과 최근 1000줄을 보관합니다. 텔넷·시리얼은 접속 상태와 오류만 나옵니다. |
| 세션 로그 | 설정 → **세션 로그**에서 모든 서버의 기본값(켜기/끄기)과 기본 규칙을 정합니다. 연결마다 `서버별칭_날짜-시각.log`를 만들고, **파일 최대 크기(MB)**·**날짜 변경**마다 다음 파일로 넘기며(회전), 서버마다 **보관 파일 수**·**보관 기간(일)**을 넘긴 오래된 파일을 지웁니다(기본 10MB · 날짜 변경 · 50개 · 30일, 0 = 제한 없음). 다 쓴 파일 gzip 압축, 줄마다 시각 기록, 원본(제어 코드 포함) 형식, 저장 폴더도 고를 수 있습니다. 서버 편집 → 고급 → **세션 로그 저장**에서 서버별로 앱 설정 따르기·켜기·끄기를 고르고, **로그 고급 설정**을 켜면 그 서버만 폴더·형식·회전·보관 규칙을 따로 씁니다(서버 정보와 함께 Git 동기화). 지정한 폴더를 쓸 수 없거나 macOS·Linux에서 Windows 경로(`D:\…`, `\\서버\…`)가 동기화되어 오면 기본 폴더(데이터 폴더/logs)에 저장하고 터미널에 알립니다. 터미널 출력만 기록하며 화면에 보이지 않는 입력(비밀번호 등)은 남지 않지만, 화면에 출력된 내용은 그대로 남으니 로그 파일 관리에 주의하세요. 변경은 새 연결부터 적용됩니다. |
| .ssh/config 동기화 | 설정 → 연결 → **.ssh/config 자동 동기화**(PC별, 기본 꺼짐)를 켠 PC에서는 서버 편집 → 고급 → **.ssh/config 동기화**를 켠 SSH 서버만(기본 끔) 저장할 때마다 `~/.ssh/brightterm.conf`에 `Host` 항목으로 쓰고, `~/.ssh/config` 맨 앞에 `Include brightterm.conf` 한 줄(표시 주석 포함)만 넣어 터미널의 `ssh`·`scp`·VS Code Remote에서 같은 이름으로 접속합니다. HostName·Port·User·ProxyJump(점프 서버가 동기화 대상이면 그 이름, 아니면 주소)·ServerAliveInterval·Local/RemoteForward를 옮기고, 별칭·그룹·태그·환경·인증 방식·인코딩·프록시·메모는 주석으로 남깁니다. **Host 이름**은 비우면 별칭에서 만들고 겹치면 `-2`를 붙입니다. 비밀번호·개인 키는 볼트에만 있어 쓰지 않으므로 키 인증은 ssh-agent나 직접 지정한 IdentityFile이 필요합니다. 사용자가 쓴 `~/.ssh/config` 내용은 바꾸지 않고(심볼릭 링크는 대상 파일을 수정), 대상 서버가 모두 꺼지면 앱이 만든 파일과 Include 줄을 걷어 냅니다. 앱 → 파일 단방향이며 `brightterm.conf`를 직접 고치면 다음 저장 때 덮어씁니다. 자동 동기화를 끈 PC에서는 아무것도 자동으로 쓰거나 지우지 않고, 서버 편집의 **config에 반영**(동기화를 끈 서버는 **config에서 빼기**) 버튼으로 그 서버 항목만 바꿉니다(다른 서버 항목은 그대로). 서버의 켜기 여부는 서버 정보와 함께 Git 동기화되어 다른 PC에서도 같은 서버가 대상이 되고, 실제로 쓰는지는 각 PC의 자동 동기화 설정을 따릅니다. |
| 스니펫 | 오른쪽 패널에 자주 쓰는 명령을 저장해 클릭으로 입력합니다. Git 동기화 대상이고, 패널 위 버튼으로 JSON 파일로 내보내거나 가져올 수 있습니다. 가져오기는 기존 스니펫을 바꾸지 않습니다. 내용이 같으면 건너뛰고 이름만 같으면 `이름 (2)`로 추가합니다. 내보낸 파일은 **암호화되지 않습니다**. 형식은 `{"app":"brightterm","type":"snippets","version":1,"snippets":[{"name":"로그 보기","body":"tail -f app.log","sendEnter":true}]}`입니다. |
| 기타 | EUC-KR(CP949) 장비, 자동 잠금, 백업 내보내기/가져오기 |

### 활성 서버 상태 표시줄

하단 상태 표시줄은 현재 탭에서 포커스된 분할 창의 서버를 표시합니다. 서버 이름·연결 상태와 함께 **Ping / CPU / Memory / Disk / Uptime**을 보여 주며, 활성 세션만 약 5초 간격으로 조회합니다. 다른 창으로 이동하면 해당 서버의 정보로 바뀝니다.

- **Ping**: 현재 SSH 연결의 명령 왕복 응답 시간(ms). 점프 호스트·프록시 경로와 서버의 명령 처리 시간을 포함하므로 ICMP ping과 다릅니다.
- **CPU**: 서버 전체 CPU 사용률을 약 1초간 측정합니다.
- **Memory**: Linux는 `MemAvailable` 기준, macOS는 여유·비활성·speculative 페이지를 제외한 메모리 비율입니다.
- **Disk**: 루트(`/`) 파일시스템의 사용률(`df` 기준)입니다.
- **Uptime**: 서버의 마지막 부팅 이후 경과한 시간입니다(예: `3일 2시간 15분`). SSH 연결 시간과 별개이며, Linux/macOS 서버 및 로컬 터미널에서 조회합니다.

사용률은 Linux/macOS SSH 서버와 Linux/macOS 로컬 터미널에서 조회합니다. 별도 관리자 권한은 필요하지 않습니다. 연결이 끊겼거나 서버에서 조회를 지원하지 않는 항목은 `—`로 표시합니다. 로컬·Telnet·시리얼 연결의 Ping은 `—`입니다.

### 서버 프로그램의 마우스 입력 끄기 (데스크톱)

서버 편집 → **터미널 → 서버 프로그램에 마우스 입력 전달**을 끄면 tmux·vim 등의 마우스 모드 요청과 클릭·이동·휠 보고를 차단합니다. 저장하면 열린 연결에도 적용되고 서버 정보와 함께 Git 동기화됩니다. 기존 서버는 기본으로 허용합니다. 다시 켠 뒤에는 프로그램이 마우스 모드를 다시 요청해야 하므로 필요하면 해당 프로그램을 다시 실행하세요.

이 설정은 서버의 tmux 설정을 바꾸지 않습니다. 일반 화면에서는 텍스트 선택·스크롤을 사용하며, 대체 화면에서는 휠을 서버 방향키로 보내는 동작도 차단합니다. 끊김·재접속 시 이전 마우스 모드를 해제해 새 셸에 좌표 코드가 입력되는 것을 방지하며, 화면과 스크롤 기록은 지우지 않습니다.

### tmux에서 마우스 휠이 방향키처럼 동작할 때

**tmux 마우스 모드를 끄면 휠은 스크롤 대신 ↑/↓ 방향키로 전달됩니다. Page Up/Down은 아닙니다.** tmux가 사용하는 대체 화면에는 BrightTerm 자체 스크롤 기록이 없어, 터미널 라이브러리(xterm)가 휠을 방향키 입력으로 바꿉니다. 따라서 셸에서는 이전 명령이 나오거나 실행 중인 프로그램의 커서가 움직일 수 있습니다.

휠로 tmux 기록을 스크롤하려면 **패널 우클릭 → tmux 마우스 모드 켜기 (휠로 tmux 스크롤)**를 선택하세요. 서버·로컬 터미널 편집 → 기본 → 세션 유지에서도 설정할 수 있습니다. 마우스 모드를 켠 상태에서 텍스트를 선택하려면 macOS는 **⌥+드래그**, Windows/Linux는 **Shift+드래그**를 사용하세요.

## Claude Code 창 띄워 두기 (세션 유지)

프로젝트 폴더마다 Claude Code 를 띄워 두고, 앱을 껐다 켜도 하던 대화 화면으로 돌아오게 하는 설정입니다. 서버에서 쓸 때도 같습니다.

### 설정

1. `+ 서버 → 프로토콜: 로컬`에서 **시작 폴더**를 프로젝트 폴더로 정합니다(서버라면 SSH 로 등록).
2. **기본** 탭에서 **세션 유지**를 켭니다. 서버라면 **서버 확인**으로 tmux 가 있는지 보고, 없으면 **터미널에서 설치**를 누릅니다. 새 로컬 터미널은 tmux 가 있으면 이미 켜져 있습니다. tmux 가 없다면 macOS `brew install tmux`, Ubuntu `sudo apt install tmux`.
3. **고급** 탭의 **셸 시작 후 자동 실행 명령**(서버는 "접속 후 자동 실행 명령")에 아래 명령을 넣습니다.

```
claude --continue || claude
```

`--continue`는 그 폴더의 마지막 대화를 이어서 열고, 이어 갈 대화가 없으면 `|| claude`로 새로 시작합니다.

### 언제 무엇이 실행되나

| 상황 | 동작 |
| --- | --- |
| 창·앱을 닫았다가 다시 열 때 | tmux 세션이 살아 있으므로 **돌던 Claude 화면에 그대로 붙습니다.** 자동 실행 명령은 실행하지 않습니다. 작업 중이던 응답도 계속 진행됩니다. |
| 재부팅 등으로 tmux 세션이 없어졌을 때 | 세션을 새로 만들면서 자동 실행 명령을 **한 번** 실행합니다. `--continue` 덕분에 마지막 대화로 돌아옵니다. |
| 서버 연결이 끊겼을 때 | 자동 재접속 후 서버의 tmux 세션에 다시 붙습니다. 서버에서 돌던 Claude 는 끊긴 동안에도 계속 돕니다. |
| 완전히 끝내고 싶을 때 | Claude 를 종료한 뒤 그 창에서 `exit`. 다음에 열면 새 세션으로 시작합니다. |

- tmux 세션 이름은 비워 두면 별칭·폴더 이름으로 만듭니다(기본 → 세션 유지 → tmux 세션 이름).
- 자동 실행 명령을 바꿔도 이미 떠 있는 세션에는 적용되지 않습니다. 다음에 세션을 새로 만들 때부터 적용됩니다.

### 권한 확인 옵션

`--dangerously-skip-permissions`는 **권장하지 않습니다.** Claude 가 명령을 실행할 때마다 받는 확인을 모두 건너뛰므로, 운영 DB 에 연결된 `.env`나 배포 스크립트가 있는 프로젝트라면 판단을 잘못했을 때 아무도 확인하지 않은 채 실행됩니다. 창을 띄워 두고 자리를 비우는 사용 방식이라 위험이 더 커집니다.

| 목적 | 자동 실행 명령 |
| --- | --- |
| 기본 (권장) | `claude --continue \|\| claude` |
| 파일 수정은 자동 허용, 명령 실행은 확인 | `claude --permission-mode acceptEdits --continue \|\| claude --permission-mode acceptEdits` |

확인 창이 너무 자주 뜬다면 Claude Code 에서 `/fewer-permission-prompts`를 실행해 보세요. 그동안 쓴 읽기 전용 명령을 분석해서 프로젝트 허용 목록(`.claude/settings.json`)에 넣어 줍니다.

## 단축키

macOS에서는 앱 단축키가 모두 **⌘** 에 있어서 Ctrl+C/K/U/V/W 같은 Ctrl 조합은 전부 셸로 그대로 갑니다.

| 동작 | Windows / Linux | macOS |
| --- | --- | --- |
| 빠른 접속 / 새 연결 | Ctrl+K, Ctrl+Shift+T | ⌘K, ⌘T |
| 새 로컬 터미널 | Ctrl+Alt+T | ⇧⌘T |
| 탭(패널) 닫기 | Ctrl+Shift+W | ⌘W |
| 오른쪽 / 아래 분할 | Ctrl+Shift+D / Ctrl+Shift+E | ⌘D / ⇧⌘D |
| 패널 이동 | Alt+방향키 | ⌥⌘+방향키 |
| 패널 크게 보기 | Ctrl+Shift+Enter | ⇧⌘↩ |
| 탭 이동 | Ctrl+Tab, Ctrl+1~9 | ⇧⌘[ ], Ctrl+Tab, ⌘1~9 |
| 복사 | 드래그 선택, Ctrl+Shift+C, 선택 후 Ctrl+C | 드래그 선택, ⌘C |
| 붙여넣기 (이미지·파일 자동 업로드) | Ctrl+V, 우클릭 | ⌘V, 우클릭 |
| 클립보드 이미지 강제 업로드 | Ctrl+Alt+V | ⌥⌘V |
| 찾기 | Ctrl+Shift+F | ⌘F |
| SFTP 패널 | Ctrl+Shift+S | ⇧⌘S |
| 동시 입력 | Ctrl+Shift+B | ⇧⌘B |
| 서버 목록 숨기기 | Ctrl+Shift+L | ⇧⌘L |
| 글자 크기 | Ctrl+휠, Ctrl+= / Ctrl+- / Ctrl+0 | ⌘= / ⌘- / ⌘0, 트랙패드 핀치 |
| 설정 / 전체 화면 | — / F11 | ⌘, / ⌃⌘F |

Windows/Linux에서 `vim` 등에 Ctrl+V를 보내야 한다면 설정 → 입력에서 "Ctrl+V로 붙여넣기"를 끄세요. 그러면 붙여넣기는 Ctrl+Shift+V로 합니다.

서버 목록은 Tab으로 진입하거나 검색창에서 ↓(첫 항목)·↑(마지막 항목)로 이동합니다. 목록에서는 ↑↓로 화면에 보이는 서버·폴더를 탐색하고, Home/End로 처음·끝으로 이동합니다. 폴더의 →는 펼치기·첫 자식 이동, ←는 접기·상위 폴더 이동이며 Enter/Space로도 접고 펼칠 수 있습니다. Esc는 검색창으로 돌아갑니다. 서버에서는 Enter로 연결, Ctrl+Enter(macOS: ⌘Enter)로 오른쪽 분할, Shift+Enter로 아래 분할, F2로 편집, Delete로 삭제 확인을 엽니다. 검색 중 Enter는 표시 순서의 첫 서버에 연결하며 한글 조합 중 Enter는 연결하지 않습니다.

## 서버 접근제어(보안) 프로그램 연동

PuTTY·Xshell·SecureCRT 를 실행해 서버에 접속시키는 보안 프로그램에서 BrightTerm 을 대신 쓸 수 있습니다. 같은 실행 인자를 받아 새 탭으로 접속합니다.

**브릿지 실행 파일 (Windows)** — 설치 폴더의 `bridge\` 에 `putty.exe`, `Xshell.exe`, `SecureCRT.exe` 가 들어 있습니다. 보안 프로그램의 클라이언트 경로를 이 파일로 바꾸면 됩니다 (설치형 기본: `%LOCALAPPDATA%\Programs\BrightTerm Extended\bridge\putty.exe`).

- 받은 명령줄을 그대로 BrightTerm 에 넘기고, **그 탭을 닫을 때까지 끝나지 않습니다**. 클라이언트 프로세스 종료로 접속 종료를 기록하는 보안 프로그램과 맞추기 위해서입니다.
- 반대로 보안 프로그램이 브릿지 프로세스를 끝내면(접속 시간 만료 등) BrightTerm 도 그 탭을 닫습니다.
- 인자 형식은 파일 이름으로 정합니다. 다른 이름으로 복사하면 인자를 보고 판단합니다.
- 브릿지를 다른 폴더에 두려면 `BRIGHTTERM_EXE` 환경 변수에 `BrightTerm.exe` 경로를 지정하세요.
- 포터블 실행 파일에는 브릿지가 없습니다. 설치형을 쓰거나 `BRIGHTTERM_EXE` 를 지정하세요.

| 형식 | 지원 인자 |
| --- | --- |
| PuTTY | `-ssh` `-telnet` `-l 사용자` `-pw 비밀번호` `-pwfile 파일` `-P 포트` `-i 키파일` `-load 세션` `[사용자@]호스트` `telnet://호스트:포트` |
| Xshell | `-url ssh://사용자:비밀번호@호스트:포트` `-url telnet://…` `-newtab 탭이름` `세션파일.xsh` `세션이름` |
| SecureCRT | `/SSH2` `/TELNET 호스트 포트` `/L 사용자` `/PASSWORD 비밀번호` `/P 포트` `/I 키파일` `/S 세션` `/F 설정폴더` `/T` `[사용자@]호스트` |

- `-load`·`/S`·Xshell 세션 이름은 BrightTerm 에 **같은 이름의 서버**가 있으면 그 설정(볼트 비밀번호·점프 호스트)으로 엽니다. 없으면 원래 프로그램의 세션(PuTTY 레지스트리, SecureCRT `Sessions\*.ini`, Xshell `.xsh`)에서 주소·포트·사용자를 읽습니다. 그 파일에 암호화돼 저장된 비밀번호는 쓰지 않습니다.
- 인자로 받은 비밀번호·키는 메인 프로세스 메모리에서만 쓰고 볼트·로그·탭 복원 정보에 남기지 않습니다. 일회용 토큰일 수 있어서 이렇게 연 탭은 자동 재접속하지 않습니다. 끊긴 뒤 Enter 를 누르면 다시 접속합니다.
- 지원하지 않는 방식: serial, raw, rlogin. 포트 포워딩(`-L`/`-R`/`-D`), 스크립트(`/SCRIPT`), 로그 옵션 같은 인자는 무시합니다.
- 브릿지는 PuTTY 등과 파일 해시·서명이 다릅니다. 실행 파일 해시로 클라이언트를 검사하는 보안 프로그램이라면 관리자에게 브릿지 파일을 허용 목록에 등록해 달라고 요청해야 합니다.
- 인자 형식은 Windows 외 OS 에서도 받습니다. 예: `open -a BrightTerm --args -ssh user@host`.

## 보안 구조

- 마스터 비밀번호는 scrypt(N=2^17)로 키 암호화 키가 됩니다. 이 키로 무작위 256비트 볼트 키를 AES-256-GCM으로 감쌉니다. 각 계정은 그 볼트 키로 AES-256-GCM 암호화됩니다.
- 볼트 파일: Windows `%APPDATA%\BrightTerm\data\vault.json`, macOS `~/Library/Application Support/BrightTerm/data/vault.json`. Linux는 `${XDG_CONFIG_HOME:-~/.config}/BrightTerm/data/vault.json`입니다. 서버 목록은 같은 폴더의 `store.json`에 있습니다.
- 처음 접속하는 서버는 호스트 키 지문을 보여 주고 승인을 받습니다. 키가 바뀌면 빨간 경고와 함께 접속을 막습니다.
- 복호화된 비밀번호는 화면(렌더러) 쪽으로 넘어가지 않습니다. 렌더러는 Node 접근이 없고 context isolation이 켜져 있습니다.
- **새 버전 확인**은 GitHub 릴리스 정보를 시작할 때와 12시간마다 요청하며 서버 목록·계정·기기 식별자를 보내지 않습니다. 설정 → 정보에서 끌 수 있습니다. **Git 동기화**를 켜면 사용자가 지정한 저장소로 암호화된 볼트·연결 정보를 송수신합니다.

## 개발

```bash
npm install
npm run dev          # 개발 실행
npm run build        # 빌드
npm run typecheck
npm run dist:win     # Windows 설치형 + 포터블 (dist/)
npm run dist:win:signed # 위와 같고 셀프 인증서로 서명 (사내 배포용, docs/codesign.md)
npm run dist:linux   # Linux AppImage + deb (dist/) — 빌드한 PC의 아키텍처
npm run dist:linux:deb:arm64 # Linux ARM64 deb (Linux에서 빌드, 교차 빌드는 위 컴파일러 필요)
npm run dist:linux:dir # Linux 실행 폴더 (dist/linux-unpacked/)
npm run dist:mac     # macOS dmg arm64 (dist/) — Intel 맥 dmg 는 만들지 않는다(Intel 은 make install) — ad-hoc 서명(인증서 없이)
APPLE_KEYCHAIN_PROFILE=<notarytool 프로필> npm run dist:mac:signed  # Developer ID 서명 + 공증 (electron-builder.signed.yml)
```

- 앱 아이콘: 원본은 `docs/logo/icon.svg`입니다. 수정 후 `npm run icons`로 `build/icon.png`, `resources/icon.png`, `src/renderer/src/assets/logo.png`, `build/icons/`(Linux 16~512px)를 다시 생성하세요. 일반 빌드에는 별도 이미지 도구가 필요하지 않습니다.
- 구조: `src/main`(Electron 메인: SSH/시리얼/텔넷, 볼트, SFTP, 가져오기, AWS), `src/preload`, `src/renderer`(React + xterm.js UI, 키 판정은 `platform.ts`), `src/shared`(공용 타입).
- Linux 실행 검증: `npm run test:linux` (그래픽 세션 필요). 패키지 검증: `BT_EXECUTABLE=dist/linux-unpacked/brightterm node test/e2e-linux.mjs`. 셸 대체 경로, PTY 입출력, 키링 미지원 시 볼트 동작, 시리얼 포트 열거를 확인합니다.
- Git 동기화 검증: `npm run test:git-sync` (그래픽 세션 및 Git 필요). 임시 bare 저장소와 독립 앱 2개로 암호화, 설정 저장, 시작/변경 동기화, 충돌, 오프라인, 데이터 손상·중단 복구를 검증하며 실제 사용자 저장소를 사용하지 않습니다.
- 상태 표시줄 검증: `node --experimental-strip-types --test test/metrics.test.mjs`로 측정값 파싱·SSH 조회·로컬 수집을 확인합니다. `npm run build && node test/e2e-statusbar.mjs`는 Linux/macOS 그래픽 환경에서 독립 앱과 임시 데이터로 실제 사용률 조회와 서로 다른 서버의 분할 창 포커스 전환을 확인합니다.
- 보안 프로그램 연동 브릿지: `npm run bridge`로 `bridge/main.go`를 `build/bridge/`에 빌드합니다(Go 필요, 어느 OS에서든 교차 빌드). `dist:win*`에 포함돼 있습니다. 인자 파서 검증: `node --test test/launch-args.test.mjs`.
- 세션 로그 검증: `node --test test/session-log.test.mjs`로 규칙 정규화·앱/서버 우선순위·회전·보관 정리·압축·폴더 대체를 임시 폴더에서 확인합니다. `npm run build && node test/e2e-session-log.mjs`는 독립 앱과 임시 ssh2 서버로 서버별 로그 켜기와 설정 화면을 확인합니다.
- .ssh/config 동기화 검증: `node --test test/ssh-config.test.mjs`로 Host 이름·주석·ProxyJump·포워딩·Include 추가/제거를 확인합니다. `npm run build && node test/e2e-ssh-config-podman.mjs`는 임시 `~/.ssh`와 podman OpenSSH 서버로 UI 토글, 사용자 config 보존, `ssh -G` 해석, ProxyJump 경유 실제 접속, 모두 끄면 원래 config 복원을 확인합니다.
- 테스트: `test/e2e.mjs`(Linux sshd 시나리오), `test/e2e-mac.mjs`(macOS 키 모델·붙여넣기·이미지 업로드 — 파일 머리 주석 참고), `test/importers.test.mjs`(가져오기 파서).
- 요구 사항: Node 22.12+ (권장 24 LTS), Electron 43. Linux에서는 node-pty 빌드에 Python 3, make, C++ 컴파일러가 필요합니다.

## 개인정보

개인정보를 수집하지 않습니다 — [개인정보처리방침](./PRIVACY.md)

## 이용 조건과 라이선스

BrightTerm은 개인과 회사·기관의 업무에 무료로 사용할 수 있는
소스 공개형 터미널 앱입니다. 회사 서버 관리 등 업무 목적의
사용도 허용됩니다.

v1.1.1부터 BrightTerm 자체 코드에는
[BrightTerm Source-Available License 1.0](./LICENSE)이 적용됩니다.
무료 사용은 그대로 두고, 수정본을 유료로 판매하는 경우만 막기 위해 라이선스를 바꿨습니다.

- 개인·회사 업무 사용 및 내부 수정: 무료 허용
- 무료 재배포와 무료 수정본 배포: LICENSE 조건에 따라 허용
- 수정본·이름을 바꾼 버전을 포함한 유료 재배포: 별도 서면 허락 필요
- 유료 소프트웨어·하드웨어·서비스 패키지에 포함한 제공:
  별도 서면 허락 필요

이 라이선스는 판매에 제한이 있으므로 OSI 정의의 오픈소스
라이선스가 아닙니다. 소스 코드 공개는 계속 유지합니다.

### 기존 MIT 버전

v1.0.0, v1.0.1, v1.1.0은 MIT License로 배포되었습니다.
해당 배포분에 부여된 MIT 이용허락은 변경되지 않으며,
v1.1.0이 pre-release라는 점도 이에 영향을 주지 않습니다.

### 저작권과 제3자 구성요소

Copyright (c) 2026 Dany Kim

BrightTerm 자체 코드의 저작권자는 Dany Kim이며, 코드 서명·스토어 게시 주체와
다를 수 있습니다. 역할 구분은 [NOTICE](./NOTICE)를 참고하세요.

번들한 제3자 구성요소에는 각각의 라이선스가 적용됩니다.
[THIRD_PARTY_NOTICES.txt](./THIRD_PARTY_NOTICES.txt)를 참고하세요.

이름·로고 사용 안내: [TRADEMARKS.md](./TRADEMARKS.md)

라이선스·유료 재배포 문의: [GitHub 이슈](https://github.com/Yeosup/BrightTerm/issues)

이 절은 요약이며, 정확한 이용조건은 LICENSE에 따릅니다.

앱 안에서는 **설정 → 정보·단축키**(macOS는 메뉴 → BrightTerm 정보)에서 저작권자와 라이선스 전문, 제3자 라이선스를 볼 수 있습니다.
