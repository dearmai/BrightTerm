# 2026-12 작업내역서

[작업내역서 목록](work-log.md)

## 2026-12-01 — SFTP 전송 요약, 의존성 보안 갱신 및 tmux 휠 스크롤

### 변경 내용

- 작업 트리에 남아 있던 SFTP 전송 요약 변경을 함께 정리했다. 업로드·다운로드 전에 하위 폴더의 파일을 열거하고 작업 묶음 ID와 시작·갱신 시각을 기록한다.
- SFTP 패널에 완료/전체 파일 수, 평균 전송 속도와 예상 잔여시간, 실패·취소 수를 표시한다. 진행 중인 묶음의 완료 기록은 이력 지우기에서도 유지해 집계가 흔들리지 않게 했다. 업로드 실패 후 대기 파일은 취소 상태로 처리한다.
- `npm audit`에서 보고된 7건(중간 6건, 치명적 1건)을 확인했다. `cross-spawn`을 7.1.2로 갱신하고 취약한 minimatch 7~10 범위에만 override를 적용해 11.0.10을 사용한다. electron-builder의 주요 버전을 낮추는 `audit fix --force`는 사용하지 않았다.
- tmux 마우스 모드를 끈 상태의 휠을 방향키로 바꾸지 않고 별도 SSH/local 명령 채널로 tmux 복사 모드의 기록을 스크롤한다. 연속 휠 요청은 순차 처리하며 같은 방향의 대기 요청을 합친다.
- 아래 끝에서는 복사 모드를 종료해 입력 화면으로 돌아온다. 활성 tmux 패널을 대상으로 하며 마우스 모드를 켜지 않아 일반 드래그 선택을 유지한다.
- 서버 편집의 긴 tmux 설명은 HelpTip 팝업으로 옮기고, 마우스 모드 전환 안내를 변경된 스크롤 동작에 맞췄다.

### 직접 검증한 결과

- `npm audit --json`: 취약점 0건 확인.
- `npm ls minimatch cross-spawn`: 의존성 트리 오류 없이 수정 버전 적용 확인. 기존 minimatch 3·5 계열은 유지했다.
- `npm run typecheck`, `npm run build`, `git diff --check` 통과.
- electron-builder의 실제 FileMatcher로 앱 파일 포함, 소스맵·테스트·다른 플랫폼의 koffi 바이너리 제외와 macOS arm64 바이너리 포함을 확인했다. macOS universal 모듈 로딩도 확인했다. 전체 패키지 생성 검증과는 구분한다.
- `BRIGHTTERM_TEST_TMUX=/opt/homebrew/bin/tmux node --test test/tmux-mouse.test.mjs`: 3개 통과. 실제 격리 tmux 서버에서 마우스 off 상태, 반복 상하 스크롤, 아래 끝 복귀, 다른 세션에 영향 없음과 기존 접속·마우스 전환을 확인했다.
- `node --test test/mouse.test.mjs`: 3개 통과. 마우스 모드 요청 필터, 재접속 초기화, 일반 키와 마우스 보고 구분을 확인했다.
- `node test/e2e-mouse.mjs`: macOS Electron에서 마우스 보고·재접속·서버별 차단·휠 요청·물리 방향키 전달을 확인했다. 이 테스트의 tmux 스크롤 IPC는 요청 기록용 모의 핸들러로 검증하고, 실제 기록 이동은 위 tmux 테스트로 별도 검증했다.
- 실제 tmux 검증을 위해 Homebrew로 tmux를 설치했다. 테스트 서버는 임시 소켓을 사용하고 종료·정리했다.
- `node --test test/transfer-summary.test.mjs test/shellfs.test.mjs`: 8개 통과. 30개를 넘는 파일 집계, 작업 묶음 분리, 지연 시 속도·예상시간, 빈 파일·실패·취소 표시 계산과 기존 셸 파일 처리 테스트를 확인했다.

### 사용자 확인과 미검증 범위

- 사용자는 tmux 마우스 모드 off에서도 일반 터미널처럼 휠로 스크롤하기를 요청했다. 변경 이후 실사용 결과는 아직 확인받지 않았다.
- 실제 원격 SSH 서버에서 tmux 스크롤, 사용자 tmux 설정·분할 패널 조합, Windows/WSL·Linux·Android 실행은 검증하지 않았다.
- SFTP 실제 서버의 재귀 전송과 전송 요약 화면은 이번 정리 작업에서 직접 검증하지 않았다.
- 배포 패키지 생성·설치, 코드 서명, Linux deb 아키텍처·네이티브 바이너리 검증은 수행하지 않았다. `dist/`, `out/`, `node_modules/`는 커밋하지 않는다.

## 2026-12-02 — 활성 탭 강조와 설치 감사 확인

- 서버 지정 색상이 활성 탭보다 두드러진다는 사용자 제보를 반영했다. 서버 지정 색상은 탭 배경에 은은하게 표시하고, 활성 탭에는 서버 색상 설정 여부와 관계없이 테마 강조색으로 상단 바를 표시한다.
- `npm.cmd run typecheck`와 변경 파일의 `git diff --check`를 직접 실행해 통과했다. 실제 앱 화면과 변경 후 사용자 실사용 결과는 확인하지 않았다.
- 사용자가 제공한 `make install` 로그에서 설치 완료와 `high` 취약 의존성 1개를 확인했다. `npm audit`와 `npm ls tar`로 `electron-builder`의 전이 개발 의존성인 `tar@7.5.22`를 확인했다. 감사에 보고된 권고를 모두 해소하는 최소 버전은 `8.0.2`이며, 이번 작업에서 의존성은 변경하지 않았다.

## 2026-12-10 — SFTP 확인 실패 이유 기록, AIX 스니펫 묶음

### 변경 내용

- AIX 서버에서 SFTP 가 허용돼 있는데도 파일 버튼이 "SFTP·명령 채널 모두 막힘"으로 표시된다는 문의를 받았다. 접속 뒤 같은 연결에 SFTP 채널, 안 되면 명령 채널(`echo BT_OK`)을 10초 제한으로 열어 보는데, 실패 이유를 버리고 있어 원인을 가릴 수 없었다.
- `checkSftp`(`src/main/sessions.ts`)가 각 단계의 실패 이유(서버 거부 메시지, `10초 안에 응답 없음`, `응답에 BT_OK 없음: "..."`)를 남긴다. 세션 정보에 `sftpError`(`src/shared/types.ts`)를 두어 파일 버튼 툴팁 둘째 줄에 보이고, 접속 상세 로그에 `파일 전송 확인 (걸린 초): 사용 불가 — SFTP: … / 명령 채널: …` 한 줄을 남긴다. SFTP 만 실패하고 명령 채널로 전환된 경우도 기록한다.
- 즉시 거부는 `MaxSessions`·`ForceCommand`·`Match` 제한, 시간 초과는 셸 시작 파일(AIX ksh 는 비대화형 셸에서도 `$ENV` 를 읽음)이 멈추는 경우로 가를 수 있다. 사용자 서버의 `MaxSessions` 는 주석 처리(기본 10)로 확인됐고, root 권한이 없어 `sshd -T` 는 쓸 수 없다.
- AIX 7.3 ksh 사용 문의(방향키·Tab 자동완성, zip 풀기, vi 사용법)에 답한 내용을 가져오기용 스니펫 파일 `docs/snippets/aix-snippets.json`(17개, 이름은 `AIX ·` 로 시작)으로 묶었다. 셸·버전 확인, ksh93 시작, Tab 완성(KEYBD 트랩, Tab 두 번 = 목록), ksh88 방향키 별칭, 키 트랩 진단·해제, 로그인 시 ksh93·방향키·Tab 영구 설정, SFTP·명령 채널 점검, zip(jar·Python)·tar·tar.gz 풀기, vi 기본 설정·사용법 요약.
  - 앱 설정 파일을 직접 고치지 않고 스니펫 가져오기로 넣게 했다(실행 중인 앱이 덮어쓰지 않게, 중복은 가져오기가 건너뜀).
  - 영구 설정은 `~/.profile`·`~/.kshrc` 를 날짜 붙여 백업하고 덧붙이며, 다시 실행하면 건너뛴다. ksh93 전용 Tab 설정은 `~/.kshrc93` 으로 분리해 ksh88 이 읽지 않게 했고, 모든 설정은 대화형 셸에서만 적용해 sftp·명령 실행에는 영향이 없게 했다. Enter 를 눌러야 실행되도록 입력만 한다.
  - 본문에 Tab 문자가 없게 했다(입력 중 ksh 자동완성이 끼어듦). 파일 이름을 이어 쓰는 스니펫은 끝 공백을 남기고 Enter 를 보내지 않는다.

### 직접 검증한 결과

- `npm run typecheck` 통과.
- 스니펫 파일은 앱의 `parseSnippets` 로 읽어 17개 모두 통과, Tab 문자 없음 확인.
- 영구 설정 스크립트는 Git Bash 에서 `bash -n` 문법 검사와 임시 HOME 으로 두 번 실행해 백업·덧붙이기·`.kshrc93` 생성·중복 방지를 확인했다.

### 검증 범위

- SFTP 실패 이유 기록은 실제 AIX 서버나 실패 상황 재현으로 확인하지 않았다. 사용자가 새 빌드로 접속 상세 로그를 확인해야 한다.
- AIX ksh88·ksh93 에서 스니펫을 실제 실행하지 않았다. 사용자 환경에서 ksh93 의 KEYBD 트랩이 `trap` 목록에 보이지 않고 Tab 완성이 되지 않는 문제는 아직 원인을 확인하지 못했다(키 트랩 동작 확인 스니펫으로 진단 예정).

## 2026-12-10 — 2차 반입 포터블 배포, Windows 라이선스 키

### 변경 내용

- 2차 반입 폴더에 BrightTerm Extended 1.3.0 포터블을 넣도록 요청받았다(`mg-carry-in-2nd` 스킬). OneDrive 배포 폴더의 포터블은 12-02 빌드(`f105f5f+dirty`)라 HEAD `53ae7e1`(미커밋 변경 없음)에서 `make build` 로 다시 만들었다(빌드 ID `1.3.0_20261210_1`, 서명 인증서 `07848F6B…`).
  - 임시 대기 폴더 `D:\eactive\mg-cor\tools-2nd\BrightTerm\1.3.0\`: 포터블 exe, 서명 exe 에서 꺼낸 `BrightTerm-codesign-07848F6B.cer`, `install-cert.cmd`, `LICENSE.txt`, `NOTICE.txt`, `README.md`, `SHA256SUMS.txt`. `INVENTORY.md` 에 1차와 같은 ID `BTERM` 행과 변경 이력 추가.
  - 반입 폴더 `MGCOR-외부공유\2012XX-2차반입\`: 위 배포 파일(라이선스·고지는 `BrightTerm-` 접두어)을 넣고 `SHA256SUMS.txt` 에 BrightTerm 항목만 추가(Depot 항목 유지). 기존 BrightTerm 파일은 없어 지운 것 없음.
- win-tools 세션(`D:\works\win-tools`)의 라이선스 기능을 참고해 BrightTerm 에 PC 별 라이선스 키를 적용하도록 요청받았다. 사용자 선택: 당장은 Windows 빌드만(향후 다른 OS), 라이선스가 없거나 만료되면 등록 화면만 표시.
  - `src/main/licenseCore.ts`: 기기 코드(MachineGuid 해시 8자리, I·L·O·U 제외), UUID 모양 키(발급 번호 16비트 + 만료일 16비트 + HMAC-SHA256 태그 96비트), 검증. win-tools 와 구조는 같고 구분 문자열이 달라 키가 서로 통하지 않는다. 앱과 키 생성기가 같은 파일을 쓴다(Node 타입 제거 실행).
  - `src/main/license.ts`: 패키징된 Windows 빌드에서만 검사(`BRIGHTTERM_LICENSE_ENFORCE=1` 은 시험용으로 켜기만), `reg.exe` 로 MachineGuid 읽기, 키 파일 `brightterm.lic` 를 데이터 폴더와 실행 파일 옆(포터블은 `PORTABLE_EXECUTABLE_DIR`)에서 읽고 데이터 폴더에 저장. 다른 OS 는 `machineId()` 에 식별값만 더하면 되게 나눴다.
  - `src/main/index.ts`: 시작 시 `license:status`·`license:register` 만 열고 창을 띄운다. 유효할 때만 나머지 IPC·볼트·Git 동기화·SSH 설정 동기화·원격 데스크톱·실행 인자·업데이트 확인을 시작한다(`startFull`). 등록에 성공하면 다시 시작하지 않고 이어서 연다 — 포터블은 임시 폴더에서 돌아 `app.relaunch()` 하면 런처가 그 폴더를 지울 수 있다.
  - 화면: `LicenseScreen.tsx`(기기 코드·복사, 키 입력, 이유 표시, 긴 설명은 HelpTip), `App.tsx` 가 라이선스를 먼저 확인, 설정 → 정보에 만료일·기기 코드 한 줄.
  - 비밀값 `BRIGHTTERM_LICENSE_SECRET` 은 환경 변수 → `.env` 에서 읽어 `electron.vite.config.ts` 가 가린 바이트로 넣는다. 없으면 개발용 값과 `dev` 표시 — 그런 Windows 패키지는 등록 화면에서 멈춘다. `dist:win`·`dist:win:signed` 앞에 `npm run license:check` 를 두어 비밀값이 없으면 빌드를 멈춘다.
  - `scripts/license.mjs`, `make license-secret`(처음 한 번), `make license MACHINE=… EXPIRES=… [SERIAL=…]`. 손으로 적은 기기 코드(소문자·공백·O/0·I·L/1)를 바로잡고 지난 날짜는 거부한다.
  - 문서 `docs/license-keys.md`(비밀값 준비·백업·여러 빌드 PC, 발급·등록·갱신), README 링크, `.env.example`.

### 직접 검증한 결과

- 반입: 빌드 결과와 복사본 SHA-256 일치, 반입 폴더 `sha256sum -c SHA256SUMS.txt` 7개 모두 OK, Authenticode 서명자·DigiCert 타임스탬프 확인(이 PC 는 루트 미등록이라 `UnknownError`), `.cer` 는 1차 반입 `.cer` 와 바이트 동일, `install-cert.cmd` 에 PowerShell 없음.
- 라이선스: `tsc --noEmit`, `electron-vite build` 통과. `npm run test:license` 6건(고정 벡터, HMAC 구조, win-tools 키 거부, 날짜, 기기 코드 보정, 기기·비밀값·만료·형식·위조) 통과.
- `test/e2e-license.mjs` 통과: 키 없으면 등록 화면만 뜨고 `store:get` 이 열리지 않음, 다른 PC·만료·형식 오류 키 거부, 올바른 키 등록 뒤 재시작 없이 볼트 화면과 `brightterm.lic` 생성, 다시 실행하면 등록 화면 없음, 만료된 파일이면 만료일 표시, 실행 파일 옆 키 인식.
- 검사하지 않는 개발 실행이 그대로인지 `test/e2e-snippets-file.mjs` 통과로 확인. 빌드 결과 `out/main/index.js` 에 비밀값 원문(개발용 값) 없음, 가린 바이트만 있음.
- 이 PC 의 MachineGuid 를 `reg.exe` 로 읽어 기기 코드 `VZDM-54C6` 확인. 비밀값이 없을 때 `make license` 가 안내와 함께 멈춤.

### 검증 범위

- 이 PC `.env` 에 `BRIGHTTERM_LICENSE_SECRET` 이 아직 없어(키 관리 결정이라 만들지 않음) 라이선스가 들어간 Windows 패키지는 빌드·실행하지 않았다. 지금 상태로는 `make build`·`make install` 이 `license:check` 에서 멈춘다. VM 빌드 PC 에도 같은 값을 넣어야 한다.
- 2차 반입에 넣은 1.3.0 포터블은 라이선스 기능 이전 빌드다. 포터블 exe 실행, 인증서 등록 뒤 서명 상태, 폐쇄망·Windows 11 26H2 동작, 악성코드 검사·반입 심사는 하지 않았다.
- 정보 화면·라이선스 문서의 "개인·회사 업무 사용 무료" 문구와 라이선스 키 요구가 맞지 않게 읽힐 수 있어 사용자 결정이 필요하다.
