<div align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="112" alt="">
  <h1>Sprig</h1>
  <p><a href="README.md">English</a> · <b>한국어</b></p>
</div>

Sprig는 macOS(Apple silicon)와 Windows(x64)용 git 클라이언트입니다. 모든 작업은 컴퓨터에 설치된 `git`을 실행해서
처리합니다. 개인 프로젝트입니다.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/history-light.png">
  <img src="docs/readme/history-dark.png" alt="Sprig 히스토리 화면: 브랜치 그래프, 커밋 메시지, 바뀐 파일과 diff">
</picture>

## 히스토리

모든 브랜치를 그래프 하나에 그립니다. 머지는 곡선으로, 스태시는 만든 커밋에서 갈라지는 회색 선으로 표시됩니다.
커밋을 고르면 메시지, 바뀐 파일, diff가 나옵니다. diff는 한 줄 보기와 나란히 보기 중에 고를 수 있고, 메시지 안의
이슈 번호와 링크는 누를 수 있습니다. 그래프에는 전체 브랜치, 현재 브랜치, 브랜치나 태그 하나, 파일 하나의 히스토리를
띄울 수 있습니다. 사이드바의 눈 아이콘을 누르면 그 브랜치가 그래프에서 빠집니다.

## 변경

<img src="docs/readme/changes.png" alt="변경 화면: 스테이징 전·후 파일 목록, diff, 커밋 입력란">

파일, 폴더, hunk, 선택한 줄 단위로 스테이징하거나 되돌리거나 버립니다. <kbd>⌘</kbd><kbd>↵</kbd>는 커밋,
<kbd>⌘</kbd><kbd>⇧</kbd><kbd>↵</kbd>는 커밋 후 푸시입니다. 이미 푸시한 커밋은 amend할 수 없습니다. 버린 변경은
**Restore discarded changes**로 되살립니다.

## 검색

<img src="docs/readme/search.png" alt="전체 검색: 검색어에 맞는 파일과 커밋">

<kbd>⌘</kbd><kbd>T</kbd>를 누르거나 <kbd>⇧</kbd>를 두 번 누르면 검색창이 열립니다. 동작, 브랜치, 파일, 커밋(메시지,
작성자, 해시), 태그, 최근 저장소를 한곳에서 찾습니다. <kbd>↵</kbd>는 결과를 열고, <kbd>⌘</kbd><kbd>↵</kbd>는
브랜치 체크아웃이나 파일 히스토리 같은 두 번째 동작을 실행합니다. 결과가 더 있는 묶음은 끝에 **more** 행이 있고,
누르면 다음 결과가 목록에 붙습니다.

## 파일

<img src="docs/readme/files.png" alt="파일 화면: 파일 트리와 편집기에 연 파일">

작업 트리를 둘러보고 파일을 고칩니다. 편집기는 마지막 커밋 이후, 또는 브랜치를 시작한 시점 이후 바뀐 줄을 표시합니다.
blame, 파일 히스토리, 다른 브랜치와 파일 비교, 파일 내용 검색(<kbd>⌘</kbd><kbd>⇧</kbd><kbd>F</kbd>), 정의로 이동도
이 화면에 있습니다.

## 히스토리 편집

<img src="docs/readme/edit-history.png" alt="히스토리 편집: 커밋마다 pick, reword, squash, fixup, drop 선택">

**Edit history from here**로 커밋 순서를 바꾸거나, 메시지를 고치거나, 합치거나(squash, fixup), 뺍니다(drop).
커밋하지 않은 변경은 편집하는 동안 치워 뒀다가 끝나면 되돌려 놓습니다. 이미 푸시한 커밋이 섞여 있으면 시작하기 전에
알려 줍니다. reset, amend, rebase는 **Branch history**에서 되돌릴 수 있습니다.

## 그 밖의 기능

- 브랜치와 태그를 폴더 트리로 보여 주고, 필터와 방향키로 이동
- fetch, pull(rebase, 먼저 stash), push(다른 이름으로, 태그 포함, force with lease). fetch 중에 서버의 같은 태그가
  다른 커밋을 가리키면 내 태그는 그대로 두고, **Review…** 창에서 두 커밋을 확인한 뒤 바꿀 수 있음
- merge(squash 포함), cherry-pick, revert, reset(soft, mixed, hard), 패치 적용, Git Flow
- 충돌은 편집기에서 하나씩 한쪽을 고르고, 저장하면 해결로 표시. 그다음 Continue나 Abort
- 워크트리(열기, 지우기, 브랜치가 어느 워크트리에 체크아웃돼 있는지 표시), 서브모듈(설정, 열기, 추가, 제거)
- GitHub 로그인과 GitLab·Bitbucket·Gitea 토큰. 토큰은 git credential helper를 거쳐 OS 키체인에 저장
- GitHub·GitLab의 pull request·merge request 페이지를 바로 열기. 저장소는 편집기나 터미널에서, 브랜치는 웹에서 열 수 있음
- 바뀐 그림은 전후를 나란히 보여 줌. SVG는 텍스트 diff로 보다가 그림으로 바꿔 볼 수 있음
- 작업 트리를 지켜보다가 파일이 바뀌면 다시 읽고, 백그라운드에서 10분마다 fetch(Settings에서 간격 조정, 0이면 끔)
- 여러 저장소를 탭으로 열고, 끌어서 순서 변경
- 테마 4가지와 색·글꼴·밀도 설정. macOS에서는 반투명 창, ProMotion 디스플레이에서 120Hz

## 설치

[Releases](../../releases/latest)에서 최신 빌드를 받습니다.

| | 파일 |
|---|---|
| macOS (Apple silicon) | `Sprig_<version>_aarch64.dmg` |
| Windows 10·11 (x64) | `Sprig_<version>_x64-setup.exe` |

git을 찾지 못하면 설치 방법을 알려 줍니다. 다른 곳에 설치된 git은 **Settings → Git**에서 위치를 지정하면 씁니다.

빌드에 코드 서명이 없어서 처음 한 번은 직접 허용해야 합니다. macOS에서는 **시스템 설정 → 개인정보 보호 및 보안 →
그래도 열기**를 누르거나 `xattr -dr com.apple.quarantine /Applications/Sprig.app`을 실행합니다. Windows에서는
SmartScreen 창에서 **추가 정보 → 실행**을 누릅니다. 그 뒤로는 Sprig가 실행 직후와 6시간마다 새 릴리스를 확인해
받아 두고, **Restart to update**를 누르면 설치합니다. 자동 확인은 Settings에서 끌 수 있습니다.

## 단축키

| | macOS |
|---|---|
| 전체 검색 | <kbd>⌘</kbd><kbd>T</kbd> 또는 <kbd>⇧</kbd> <kbd>⇧</kbd> |
| 변경, 히스토리, 파일 화면 | <kbd>⌘</kbd><kbd>1</kbd> <kbd>⌘</kbd><kbd>2</kbd> <kbd>⌘</kbd><kbd>3</kbd> |
| 선택한 것 스테이징·되돌리기 | <kbd>↵</kbd> 또는 <kbd>⌘</kbd><kbd>S</kbd> |
| 전부 스테이징 | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>⇧</kbd><kbd>S</kbd> |
| 선택한 것 버리기 | <kbd>⌫</kbd> |
| 커밋 / 커밋 후 푸시 | <kbd>⌘</kbd><kbd>↵</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>↵</kbd> |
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

## 크레딧

git 명령 인자는 [SourceGit](https://github.com/sourcegit-scm/sourcegit)(MIT)의 `src/Commands`를 참고했고, 코드는
가져오지 않았습니다. 글꼴은 [Pretendard](https://github.com/orioncactus/pretendard)와
[JetBrains Mono](https://www.jetbrains.com/lp/mono/)이며 둘 다 SIL Open Font License 1.1입니다.
