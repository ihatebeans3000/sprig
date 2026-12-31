<div align="center">
  <img src="src-tauri/icons/128x128@2x.png" width="112" alt="">
  <h1>Sprig</h1>
  <p><a href="README.md">English</a> · <b>한국어</b></p>
</div>

Sprig는 개인 프로젝트로 만든 macOS(Apple silicon)·Windows(x64)용 git 클라이언트입니다. 모든 작업은 컴퓨터에 설치된 `git`을 실행해 처리합니다.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/readme/history-light.png">
  <img src="docs/readme/history-dark.png" alt="Sprig 히스토리 화면: 브랜치 그래프, 커밋 메시지, 바뀐 파일과 diff">
</picture>

## 히스토리

모든 브랜치를 그래프 하나에 그립니다. 머지는 곡선으로, 스태시는 생성된 커밋에서 갈라지는 회색 선으로 나타납니다. 커밋을 선택하면 메시지, 변경된 파일, diff를 볼 수 있습니다. diff는 인라인 보기와 나란히 보기 중 선택할 수 있고, 메시지 안의 이슈 번호와 링크는 클릭할 수 있습니다. 그래프에는 전체 브랜치, 현재 브랜치, 특정 브랜치나 태그, 단일 파일의 히스토리를 띄울 수 있으며, 사이드바의 눈 아이콘을 누르면 해당 브랜치를 그래프에서 숨길 수 있습니다.

## 변경

<img src="docs/readme/changes.png" alt="변경 화면: 스테이징 전·후 파일 목록, diff, 커밋 입력란">

파일, 폴더, hunk, 선택한 줄 단위로 스테이징하거나 스테이징을 해제하고, 변경을 버릴 수 있습니다. <kbd>⌘</kbd><kbd>↵</kbd>로 커밋, <kbd>⌘</kbd><kbd>⇧</kbd><kbd>↵</kbd>로 커밋 후 푸시합니다. 이미 푸시한 커밋은 amend할 수 없습니다. 버린 변경 사항은 **Restore discarded changes**로 복구할 수 있습니다.

## 검색

<img src="docs/readme/search.png" alt="전체 검색: 검색어에 맞는 파일과 커밋">

<kbd>⌘</kbd><kbd>T</kbd>를 누르거나 <kbd>⇧</kbd>를 두 번 누르면 검색창이 열립니다. 동작, 브랜치, 파일, 커밋(메시지, 작성자, 해시), 태그, 최근 저장소를 한곳에서 검색할 수 있습니다. <kbd>↵</kbd>로 결과를 열고, <kbd>⌘</kbd><kbd>↵</kbd>로 브랜치 체크아웃이나 파일 히스토리 보기 같은 보조 동작을 실행합니다. 결과가 더 있는 그룹의 끝에는 **more** 행이 표시되며, 이를 누르면 다음 결과가 목록에 추가됩니다.

## 파일

<img src="docs/readme/files.png" alt="파일 화면: 파일 트리와 편집기에 연 파일">

작업 트리를 탐색하고 파일을 편집할 수 있습니다. 편집기에는 마지막 커밋 이후 또는 브랜치가 시작된 시점 이후 변경된 줄이 표시됩니다. blame, 파일 히스토리, 다른 브랜치와 파일 비교, 파일 내용 검색(<kbd>⌘</kbd><kbd>⇧</kbd><kbd>F</kbd>), 정의로 이동 기능도 이 화면에서 사용할 수 있습니다.

## 히스토리 편집

<img src="docs/readme/edit-history.png" alt="히스토리 편집: 커밋마다 pick, reword, squash, fixup, drop 선택">

**Edit history from here**로 커밋 순서를 바꾸거나 메시지를 수정하고, 커밋을 합치거나(squash, fixup) 제외할 수 있습니다(drop). 커밋하지 않은 변경 사항은 편집하는 동안 따로 보관했다가 작업이 끝나면 복원합니다. 이미 푸시한 커밋이 포함되어 있으면 시작하기 전에 알려 줍니다. reset, amend, rebase는 **Branch history**에서 되돌릴 수 있습니다.

## 그 밖의 기능

- 브랜치와 태그를 폴더 트리로 표시하며, 필터와 방향키로 탐색할 수 있습니다.
- fetch, pull(rebase·stash 옵션), push(다른 이름으로 푸시, 태그 포함, force with lease)를 지원합니다. fetch 중 서버의 같은 태그가 다른 커밋을 가리키면 로컬 태그는 그대로 두고, **Review…** 창에서 두 커밋을 확인한 뒤 교체할 수 있습니다.
- merge(squash 포함), cherry-pick, revert, reset(soft, mixed, hard), 패치 적용, Git Flow를 지원합니다.
- 충돌은 편집기에서 항목마다 한쪽을 선택해 해결합니다. 파일을 저장하면 해결됨으로 표시되며, 이후 Continue나 Abort를 선택할 수 있습니다.
- 워크트리(열기, 제거, 브랜치가 체크아웃된 워크트리 표시)와 서브모듈(설정, 열기, 추가, 제거)을 관리할 수 있습니다.
- GitHub 로그인과 GitLab·Bitbucket·Gitea 토큰을 지원하며, 인증 정보는 git credential helper를 통해 OS 키체인에 저장됩니다.
- GitHub의 pull request나 GitLab의 merge request 페이지를 열 수 있으며, 저장소는 편집기나 터미널에서, 브랜치는 웹에서 열 수 있습니다.
- 변경된 이미지는 전후를 나란히 보여 줍니다. SVG는 텍스트 diff로 표시되며 이미지 보기로 전환할 수 있습니다.
- 작업 트리를 감시하다가 파일이 변경되면 다시 불러오며, 백그라운드에서 10분마다 fetch합니다. fetch 간격은 Settings에서 조정할 수 있고 0으로 설정하면 꺼집니다.
- 여러 저장소를 탭으로 열어 두고 드래그해서 순서를 바꿀 수 있습니다.
- 4가지 테마와 색상·글꼴·밀도 설정을 제공합니다. macOS에서는 반투명 창과 ProMotion 디스플레이의 120Hz를 지원합니다.

## 설치

[Releases](../../releases/latest)에서 최신 빌드를 다운로드합니다.

| | 파일 |
|---|---|
| macOS (Apple silicon) | `Sprig_<version>_aarch64.dmg` |
| Windows 10·11 (x64) | `Sprig_<version>_x64-setup.exe` |

git을 찾지 못하면 설치 방법을 안내합니다. 다른 경로에 설치된 git을 사용하려면 **Settings → Git**에서 경로를 지정할 수 있습니다.

빌드에 코드 서명이 되어 있지 않아 처음 실행할 때 한 번 직접 허용해야 합니다. macOS에서는 **시스템 설정 → 개인정보 보호 및 보안 → 그래도 열기**를 누르거나 `xattr -dr com.apple.quarantine /Applications/Sprig.app`을 실행합니다. Windows에서는 SmartScreen 창에서 **추가 정보 → 실행**을 누릅니다. 설치 후에는 Sprig가 실행 직후와 6시간마다 새 릴리스를 확인해 다운로드해 두고, **Restart to update**를 누르면 업데이트를 설치합니다. 업데이트 확인은 Settings에서 끌 수 있습니다.

## 단축키

| | macOS |
|---|---|
| 전체 검색 | <kbd>⌘</kbd><kbd>T</kbd> 또는 <kbd>⇧</kbd> <kbd>⇧</kbd> |
| 변경, 히스토리, 파일 화면 | <kbd>⌘</kbd><kbd>1</kbd> <kbd>⌘</kbd><kbd>2</kbd> <kbd>⌘</kbd><kbd>3</kbd> |
| 선택 항목 스테이징·해제 | <kbd>↵</kbd> 또는 <kbd>⌘</kbd><kbd>S</kbd> |
| 모두 스테이징 | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>⇧</kbd><kbd>S</kbd> |
| 선택 항목 버리기 | <kbd>⌫</kbd> |
| 커밋 / 커밋 후 푸시 | <kbd>⌘</kbd><kbd>↵</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>↵</kbd> |
| fetch / pull / push | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>F</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>L</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>P</kbd> (<kbd>⌥</kbd>를 함께 누르면 옵션 창) |
| 새 브랜치 / stash | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>B</kbd> / <kbd>⌘</kbd><kbd>⇧</kbd><kbd>S</kbd> |
| 파일 내용 검색 | <kbd>⌘</kbd><kbd>⇧</kbd><kbd>F</kbd> |
| 사이드바 표시·숨기기 | <kbd>⌘</kbd><kbd>⌥</kbd><kbd>S</kbd> |
| 다음·이전 탭 | <kbd>⌃</kbd><kbd>Tab</kbd> / <kbd>⌃</kbd><kbd>⇧</kbd><kbd>Tab</kbd> |
| 설정 | <kbd>⌘</kbd><kbd>,</kbd> |

Windows에서는 <kbd>⌘</kbd> 대신 <kbd>Ctrl</kbd>, <kbd>⌥</kbd> 대신 <kbd>Alt</kbd>를 사용합니다. 전체 목록은 **Settings → Shortcuts**에서 확인할 수 있습니다.

## 빌드

소스에서 실행하기, 테스트, 릴리스, 앱 아이콘, GitHub 로그인 설정 방법은 [docs/development.md](docs/development.md)(영문)에서 확인할 수 있습니다.

## 라이선스

[MIT](LICENSE)

## 크레딧

git 명령 인자는 [SourceGit](https://github.com/sourcegit-scm/sourcegit)(MIT)의 `src/Commands`를 참고했으며 코드는 복사하지 않았습니다. 글꼴은 [Pretendard](https://github.com/orioncactus/pretendard)와 [JetBrains Mono](https://www.jetbrains.com/lp/mono/)를 사용하며, 둘 다 SIL Open Font License 1.1을 따릅니다.
