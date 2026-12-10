# 라이선스 키 — 발급과 운영

[← README](../README.md)

Windows 패키지(설치형·포터블)는 PC 마다 라이선스 키가 있어야 쓸 수 있습니다. 키가 없거나 만료되면 앱은 **라이선스 등록 화면만** 띄우고, 접속·동기화·업데이트 확인 등은 시작하지 않습니다. 서버 목록·볼트·설정 파일은 그대로 남아 있어, 등록하면 다시 시작하지 않고 바로 이어서 씁니다.

- 검사하는 빌드: 패키징된 Windows 빌드(`make build`/`make install`, `npm run dist:win`, `npm run dist:win:signed`).
- 검사하지 않는 빌드: 개발 실행(`npm run dev`), Linux·macOS 패키지, Android. 다른 OS 는 `src/main/license.ts`의 `machineId()`에 기기 식별값을 더해 넓힐 수 있게 해 두었습니다.
- win-tools 와 같은 구조(기기 코드 + UUID 모양 키 + HMAC 서명)지만 구분 문자열과 비밀값이 달라 두 제품의 키는 서로 통하지 않습니다.
- 가벼운 사용 통제용입니다. 비밀값이 앱 안에 (가려서) 들어 있으므로, 작정하고 실행 파일을 뜯어보는 사람까지 막지는 못합니다.

## 키 구조

| 항목 | 내용 |
| --- | --- |
| 기기 코드 | Windows `HKLM\SOFTWARE\Microsoft\Cryptography\MachineGuid`의 해시에서 만든 8자리(`XXXX-XXXX`). I·L·O·U 는 쓰지 않습니다 |
| 키 | UUID 모양 32자리 16진수 = 발급 번호(16비트) + 만료일(16비트, 2025-01-01 부터 일 수) + HMAC-SHA256 태그(96비트) |
| 서명 | `BRIGHTTERM_LICENSE_SECRET`으로 발급 번호·만료일·기기 코드를 서명합니다 |
| 만료 | 만료일 **당일까지** 쓸 수 있습니다. PC 의 현지 날짜로 판단합니다 |

- 같은 이미지를 sysprep 없이 복제한 PC 들은 MachineGuid 가 같아 기기 코드도 같을 수 있습니다.
- Windows 를 다시 설치하면 MachineGuid 가 바뀌므로 키를 다시 발급해야 합니다.

## 비밀값 준비 (처음 한 번)

```cmd
make license-secret
```

- 저장소 루트 `.env`에 `BRIGHTTERM_LICENSE_SECRET`(무작위 64자)을 만듭니다. `.env`는 커밋하지 않습니다.
- **비밀번호 관리자 등 안전한 곳에 백업하세요.** 잃어버리면 이미 발급한 키와 호환되는 키를 만들 수 없고, 바꾸면 이미 발급한 키가 모두 무효가 됩니다.
- 빌드 PC 가 여러 대면(예: VM) 모든 PC 의 `.env`에 **같은 값**을 넣습니다. 다른 값으로 빌드한 앱은 다른 PC 에서 발급한 키를 받지 않습니다.
- Windows 패키지 빌드는 시작할 때 `npm run license:check`로 비밀값을 확인하고, 없으면 멈춥니다.
- 비밀값 없이 만든 빌드(검사를 건너뛰고 직접 `electron-builder`를 돌린 경우)는 등록 화면에서 "라이선스 확인 정보가 없습니다"로 멈춥니다.

## 키 발급

사용자가 등록 화면의 **기기 코드**를 알려 주면:

```cmd
make license MACHINE=7K3M-Q9TX EXPIRES=2027-12-31
make license MACHINE=7K3M-Q9TX EXPIRES=2027-12-31 SERIAL=12
```

- 소문자, 공백, 하이픈 생략, O↔0, I·L↔1 혼동은 자동으로 바로잡습니다.
- 발급 번호는 생략하면 무작위(0~65535)입니다. 대장에 기기 코드·만료일·발급 번호를 남겨 두면 추적하기 쉽습니다.
- 지난 날짜는 거부합니다.

## 키 등록

- 등록 화면에 키를 붙여 넣고 **등록**. 키는 데이터 폴더의 `brightterm.lic`에 저장됩니다.
  - 설치형: `%APPDATA%\BrightTerm\data\brightterm.lic`
  - 포터블: 실행 파일 옆 `BrightTerm-data\brightterm.lic`
- 관리자가 미리 넣으려면 **실행 파일 옆**에 `brightterm.lic`(키 한 줄)를 두어도 됩니다. 앱은 데이터 폴더와 실행 파일 옆을 모두 읽습니다.
- 등록한 상태는 설정 → 정보·단축키의 "라이선스 만료일 · 기기 코드"에서 확인합니다.
- 갱신: 새 만료일로 키를 발급해 등록 화면이나 `brightterm.lic`에 넣습니다. 만료 전에 바꾸려면 `brightterm.lic` 내용을 새 키로 바꾸고 앱을 다시 실행합니다.

## 확인 방법

```cmd
npm run test:license                       :: 키 계산 단위 테스트
npm run build && node --no-warnings test/e2e-license.mjs   :: 등록 화면 e2e (검사를 강제로 켜고 기기 식별값을 고정)
```

## 관련 파일

- `src/main/licenseCore.ts` — 키 계산(앱과 생성기가 같은 파일을 씀)
- `src/main/license.ts` — 기기 코드, 키 파일, 상태
- `src/renderer/src/components/LicenseScreen.tsx` — 등록 화면
- `scripts/license.mjs` — 비밀값 생성·확인, 키 발급
- `electron.vite.config.ts` — 빌드할 때 비밀값을 가려서 넣음
