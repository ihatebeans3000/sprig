# Developing Sprig

Tauri 2 + React + TypeScript. Git operations are done in Rust by calling the `git` CLI.

## Running

```sh
pnpm install
pnpm tauri dev                          # dev run (hot reload)
pnpm tauri build --debug --no-bundle    # debug executable: src-tauri/target/debug/sprig
pnpm tauri build                        # release build (.app / .dmg; build Windows on Windows)
```

To check the UI in a browser only: `pnpm dev`, then http://localhost:1420 (the mock backend is attached: a made-up
repository, people and commits in `src/dev/`).

## Tests

```sh
cd src-tauri && cargo test     # git operations against temporary repositories, IPC contract checks
pnpm build                     # type check + bundle
pnpm golden                    # screenshot and behaviour tests in WebKit against the mock backend (e2e/README.md)
```

## README screenshots

`pnpm readme:shots` takes the pictures in `docs/readme/` from the mock repository (`e2e/readme.shots.ts`): the app at
2x as in the macOS window, framed with drawn traffic lights, then compressed with `pngquant` (`brew install pngquant`).

## Korean README

GitHub lets the browser break Korean text between any two syllables, and a README can't change that with CSS.
`README.ko.md` therefore has invisible word joiners (U+2060) inside its words, so lines break only at spaces. After
editing it, run `pnpm readme:ko` to put them back (`scripts/readme-ko-keep-words.mjs`).

## Releases

Every push to `main` runs `.github/workflows/release.yml`. The commit types since the last release pick the version:
`feat` raises the minor version, `fix`, `perf` and `refactor` the patch version, and `docs`, `test`, `ci`, `chore`,
`style` and `build` make no release. macOS (Apple silicon `.dmg`) and Windows (x64 setup `.exe`) are built and signed for
the updater with the key in the repository secrets. The apps themselves aren't code-signed.

## Logo and app icons

The sources are the SVGs in `design/logo/` (graph branch, sprout color, dark background, optically centered).
`sprig-icon-mac.svg` follows the Apple grid (824 tile + 100 margin, shadow), `sprig-icon-win.svg` is a tile with no
margin, and `sprig-github.png` is for the GitHub OAuth app logo. To regenerate the icons:

```sh
cd design/logo && for f in sprig-icon-mac sprig-icon-win sprig-github; do rsvg-convert $f.svg -o $f.png; done && cd ../..
pnpm tauri icon design/logo/sprig-icon-mac.png -o /tmp/sprig-mac   # take icon.icns, icon.png, 32x32, 128x128(@2x) from here
pnpm tauri icon design/logo/sprig-icon-win.png -o /tmp/sprig-win   # take icon.ico, Square*Logo, StoreLogo from here
```

The unbundled executable (`target/debug/sprig`) may show the default icon in the Dock. To see the icon as well, run
`pnpm tauri build --debug --bundles app`, then `open src-tauri/target/debug/bundle/macos/Sprig.app`.

## GitHub sign-in (OAuth)

[Sign In with GitHub] under Settings > Accounts > Add Account > GitHub uses the OAuth Device Flow. No client secret is
used; the client ID (a public value) of the Sprig OAuth App registered on GitHub goes in `SPRIG_CLIENT_ID` in
`src-tauri/src/github_oauth.rs`. To test with a different app, override it at build or run time with
`SPRIG_GITHUB_CLIENT_ID=<id>`.

In that OAuth App's settings, turn **Enable Device Flow** on and **Expire user access tokens** off. Sprig can't refresh
tokens yet, so when it receives an expiring token it doesn't store it and tells you to turn that setting off.

The requested scopes are `repo read:org workflow`. The received token is never passed to the UI; it is stored in the git
credential helper (keychain). Removing the account leaves the authorization on GitHub, so to disconnect completely,
revoke Sprig under GitHub > Settings > Applications.
