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
