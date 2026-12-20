<div align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="112" alt="">
  <h1>Sprig</h1>
  <p>내 컴퓨터의 git을 그대로 쓰는 macOS·Windows용 git 클라이언트.<br>
  브랜치 그래프, 줄 단위 스테이징, 무엇이든 찾는 검색까지 키보드로 바로 닿습니다.</p>
  <p><a href="README.md">English</a> · <b>한국어</b></p>
</div>

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/history-light.png">
  <img src="docs/readme/history-dark.png" alt="Sprig 히스토리 화면: 브랜치 그래프, 커밋 메시지, 바뀐 파일과 diff">
</picture>

## 한눈에 읽히는 히스토리

모든 브랜치를 그래프 하나에 그립니다. 머지는 곡선으로, 스태시는 만든 커밋에서 갈라지는 회색 선으로 보입니다.
커밋을 고르면 메시지(이슈 번호와 링크가 눌립니다), 바뀐 파일, diff가 나오고 diff는 한 줄 보기와 나란히 보기를
오갈 수 있습니다. 전체 브랜치, 현재 브랜치, 브랜치나 태그 하나, 파일 하나의 히스토리를 골라 볼 수 있고, 보기
싫은 브랜치는 사이드바의 눈 아이콘으로 히스토리에서 숨깁니다.

## 원하는 만큼만 스테이징

<img src="docs/readme/changes.png" alt="변경 화면: 스테이징 전·후 파일 목록, diff, 커밋 입력란">

파일, 폴더, hunk, 고른 줄 단위로 스테이징하거나 되돌리거나 버릴 수 있습니다. <kbd>⌘</kbd><kbd>↵</kbd>로 커밋하고,
<kbd>⌘</kbd><kbd>⇧</kbd><kbd>↵</kbd>로 커밋과 푸시를 한 번에 합니다. amend도 되지만 이미 푸시한 커밋에는 막혀
있습니다. 실수로 버린 변경은 **Restore discarded changes**로 되살립니다.

## ⌘T 하나로 전부 찾기

<img src="docs/readme/search.png" alt="전체 검색: 검색어에 맞는 파일과 커밋">

동작, 브랜치, 파일, 커밋(메시지·작성자·해시), 태그, 최근 저장소를 한 입력란에서 찾습니다.
<kbd>⌘</kbd><kbd>T</kbd>나 <kbd>⇧</kbd>를 두 번 누르면 열립니다. <kbd>↵</kbd>로 열고,
<kbd>⌘</kbd><kbd>↵</kbd>로 두 번째 동작(브랜치 체크아웃, 파일 히스토리)을 실행합니다. 결과가 많은 묶음은 끝에
**more** 행이 붙고, 누르면 그 자리에서 다음 결과를 더 보여 줍니다.

## 창을 옮기지 않고 코드 읽기

<img src="docs/readme/files.png" alt="파일 화면: 파일 트리와 편집기에 연 파일">

작업 트리를 둘러보고, 고쳐서 저장하고, 마지막 커밋이나 브랜치를 시작한 시점 이후 바뀐 줄을 확인합니다.
blame, 파일 히스토리, 다른 브랜치와 파일 비교, 파일 내용 검색(<kbd>⌘</kbd><kbd>⇧</kbd><kbd>F</kbd>), 정의로 이동이
모두 파일 화면에 있습니다.

## 히스토리를 고치고, 필요하면 되돌리기

<img src="docs/readme/edit-history.png" alt="히스토리 편집: 커밋마다 pick, reword, squash, fixup, drop 선택">

**Edit history from here**로 커밋 순서를 바꾸고, 메시지를 고치고, 합치거나(squash·fixup) 뺍니다(drop). 커밋하지
않은 변경은 잠시 치워 뒀다가 끝나면 되돌려 놓고, 이미 푸시한 커밋이 섞여 있으면 미리 알려 줍니다.
**Branch history**로 reset, amend, rebase를 되돌릴 수 있습니다.

## 그 밖에

- **브랜치와 원격**: 필터와 방향키로 다니는 폴더 트리, fetch, pull(rebase, 먼저 stash), push(다른 이름, 태그, force with lease). 서버가 같은 태그를 다른 커밋에 다시 만들었으면 오류 대신 **Review…** 로 확인하고 맞춥니다
- **워크트리와 서브모듈**: 워크트리를 열고 지우며, 브랜치가 어느 워크트리에 체크아웃돼 있는지 보여 줍니다. 서브모듈은 설정, 열기, 추가, 제거가 됩니다
- **합치기**: merge(squash 포함), cherry-pick, revert, reset soft·mixed·hard, 패치 적용, Git Flow의 feature·release·hotfix
- **충돌**: 편집기에서 충돌마다 한쪽을 고르고 <kbd>⌘</kbd><kbd>S</kbd>로 저장하면 해결로 표시됩니다. 위쪽 배너에서 Continue나 Abort를 누릅니다
- **호스팅**: GitHub·GitLab의 pull request·merge request 페이지 열기, 저장소를 편집기나 터미널로 열기, 브랜치를 웹에서 보기
- **계정**: GitHub 로그인, GitLab·Bitbucket·Gitea 토큰 연결. 토큰은 git credential helper를 거쳐 OS 키체인에만 저장됩니다
- **이미지**: 바뀐 그림은 전후 비교로, SVG는 텍스트나 그림으로 봅니다
- **탭**: 여러 저장소를 탭으로 열고 끌어서 순서를 바꿉니다
- **모양**: 테마 4가지(Sprig Night, Graphite, Midnight, Paper)와 직접 정하는 색·글꼴·밀도. macOS에서는 반투명 창과 ProMotion 디스플레이의 120Hz를 지원합니다
- **늘 최신 상태**: 작업 트리를 지켜보다가 바뀌면 알아서 다시 읽고, 백그라운드 fetch도 할 수 있습니다

## 설치

[Releases](../../releases/latest)에서 최신 빌드를 받습니다.

| | 파일 |
|---|---|
| macOS (Apple silicon) | `Sprig_<version>_aarch64.dmg` |
| Windows 10·11 (x64) | `Sprig_<version>_x64-setup.exe` |

Sprig는 컴퓨터에 설치된 `git`을 씁니다. git이 없으면 먼저 설치하도록 안내합니다.

빌드에 코드 서명이 없습니다. macOS에서는 처음 한 번 **시스템 설정 → 개인정보 보호 및 보안 → 그래도 열기**로 열거나
`xattr -dr com.apple.quarantine /Applications/Sprig.app`을 실행합니다. Windows에서는 SmartScreen 창에서
**추가 정보 → 실행**을 누릅니다.

## 단축키

| | macOS |
|---|---|
| 전체 검색 | <kbd>⌘</kbd><kbd>T</kbd> 또는 <kbd>⇧</kbd> <kbd>⇧</kbd> |
| 변경, 히스토리, 파일 화면 | <kbd>⌘</kbd><kbd>1</kbd> <kbd>⌘</kbd><kbd>2</kbd> <kbd>⌘</kbd><kbd>3</kbd> |
| 선택한 것 스테이징·되돌리기 | <kbd>↵</kbd> 또는 <kbd>⌘</kbd><kbd>S</kbd> |
| 전부 스테이징 | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>⇧</kbd><kbd>S</kbd> |
| 선택한 것 버리기 | <kbd>⌫</kbd> |
| 커밋 / 커밋하고 푸시 | <kbd>⌘</kbd><kbd>↵</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>↵</kbd> |
| fetch / pull / push | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>F</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>L</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>P</kbd> (<kbd>⌥</kbd>를 더하면 옵션 창) |
| 새 브랜치 / stash | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>B</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>S</kbd> |
| 파일 내용 검색 | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>F</kbd> |
| 사이드바 보이기·숨기기 | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>S</kbd> |
| 다음·이전 탭 | <kbd>⌃</kbd><kbd>Tab</kbd> / <kbd>⌃</kbd><kbd>⇧</kbd><kbd>Tab</kbd> |
| 설정 | <kbd>⌘</kbd><kbd>,</kbd> |

Windows에서는 <kbd>⌘</kbd> 대신 <kbd>Ctrl</kbd>, <kbd>⌥</kbd> 대신 <kbd>Alt</kbd>를 씁니다. 전체 목록은
**Settings → Shortcuts**에 있습니다.

## 빌드

소스에서 실행하기, 테스트, 릴리스, 앱 아이콘, GitHub 로그인 설정은 [docs/development.md](docs/development.md)(영어)에
있습니다.

## 라이선스

[MIT](LICENSE)

## 참고와 크레딧

git 명령 인자는 [SourceGit](https://github.com/sourcegit-scm/sourcegit)(MIT)의 `src/Commands`를 참고했고, 코드는
가져오지 않았습니다. 글꼴은 [Pretendard](https://github.com/orioncactus/pretendard)와
[JetBrains Mono](https://www.jetbrains.com/lp/mono/)이며 둘 다 SIL Open Font License 1.1입니다.
