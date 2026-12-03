# Golden screenshot tests

Each test drives the app in WebKit (closest to the macOS app's WKWebView) against the dev server's mock backend and
compares a screenshot with the one kept in `e2e/golden/`. Any changed pixel fails the test.

```sh
pnpm golden              # compare with the goldens (starts `pnpm dev` if it isn't running)
pnpm golden:update       # accept the current screens as the new goldens
pnpm golden:report       # open the last report (expected / actual / diff, with a slider)
pnpm golden:compare <commit> [name]   # before/after against an older commit, report in e2e/reviews/<name>
```

What keeps the screenshots stable (`e2e/app.ts`): a fixed clock (the mock's dates come from it), Seoul time zone,
no network beyond the dev server, a fresh page per test, the mouse parked before each shot, and a check that every
font loaded (a fallback font would otherwise slip into a golden).

Tests change the backend's answers with `app.answer({ push: { error: "..." } })` (or `value`, or `patch` to change
fields of the mock's answer), and read the commands called with `app.calls()`.

Goldens are per platform and browser (`e2e/golden/darwin-webkit/`): ones made on macOS won't match on Windows.

## Under the app's Content Security Policy

The dev server sends no policy. To check that nothing the app loads is refused by the one in
`src-tauri/tauri.conf.json`, build with the mock backend and serve it the way the app does (`vite preview` sends that
policy; `SPRIG_CSP` tries another):

```sh
NODE_ENV=development npx vite build --outDir /tmp/sprig-csp
npx vite preview --outDir /tmp/sprig-csp --port 4173 &
SPRIG_URL=http://localhost:4173 pnpm golden
```

Every test fails if the policy refused anything (`watchPolicy` in `e2e/app.ts`). Tests that import modules from
`/src` only run against the dev server. Two goldens differ in a build for an unrelated reason: a right-click
selects the word under it on the dev server but not in the build (`stash-pop-conflict`, `flow-finish`).
