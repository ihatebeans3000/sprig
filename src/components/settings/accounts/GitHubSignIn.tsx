// "Sign In with GitHub" in the add account sheet (OAuth Device Flow). Gets a code and shows it; [Copy Code and Open GitHub]
// lets the user approve in the browser. Meanwhile polls for approval at the interval GitHub sets. Once approved, the backend saves the token
// in git, adds it to the account list and returns that (the token never reaches the UI). Closing the sheet stops polling.
import { useEffect, useRef, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ProviderIcon } from "@/components/ProviderIcon";
import { appApi } from "@/lib/apiApp";
import type { DeviceCode } from "@/lib/signInTypes";
import type { Account } from "@/lib/types";

type SignInState =
  | { step: "idle" }
  | { step: "starting" }
  | { step: "waiting"; code: DeviceCode }
  | { step: "failed"; message: string };

type Outcome = { ok: true; accounts: Account[] } | { ok: false; message: string } | null;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const EXPIRED = "The code expired before it was approved. Start again.";

/** Polls until approved, denied or expired. null once isLive turns false (cancelled, sheet closed). An approval is still returned if it arrives after cancel (already saved). */
async function waitForApproval(code: DeviceCode, isLive: () => boolean): Promise<Outcome> {
  let interval = code.interval;
  const deadline = Date.now() + code.expiresIn * 1000;
  while (Date.now() < deadline) {
    await sleep(interval * 1000);
    if (!isLive()) return null;
    const res = await appApi.githubSignInPoll(code.deviceCode);
    if (!res.success) return isLive() ? { ok: false, message: res.error } : null;
    const answer = res.data;
    if (answer.state === "done") return { ok: true, accounts: answer.accounts };
    if (answer.state === "slowDown") interval = answer.interval;
    if (answer.state === "denied") return { ok: false, message: "Sign-in was canceled on GitHub." };
    if (answer.state === "expired") return { ok: false, message: EXPIRED };
  }
  return { ok: false, message: EXPIRED };
}

function useIsReady() {
  const [isReady, setReady] = useState<boolean | null>(null);
  useEffect(() => { void appApi.githubSignInReady().then((r) => setReady(r.success && r.data)); }, []);
  return isReady;
}

/** onSignedIn: receives the saved account list. */
export function useGitHubSignIn(onSignedIn: (accounts: Account[]) => void) {
  const [state, setState] = useState<SignInState>({ step: "idle" });
  const run = useRef(0);
  useEffect(() => () => { run.current++; }, []);
  const start = async () => {
    const id = ++run.current;
    const isLive = () => id === run.current;
    setState({ step: "starting" });
    const res = await appApi.githubSignInStart();
    if (!isLive()) return;
    if (!res.success) return setState({ step: "failed", message: res.error });
    setState({ step: "waiting", code: res.data });
    const outcome = await waitForApproval(res.data, isLive);
    if (outcome?.ok) return onSignedIn(outcome.accounts);
    if (outcome && isLive()) setState({ step: "failed", message: outcome.message });
  };
  const cancel = () => { run.current++; setState({ step: "idle" }); };
  return { state, isReady: useIsReady(), start, cancel };
}

export type GitHubSignInModel = ReturnType<typeof useGitHubSignIn>;

/** [Copy Code and Open GitHub]: must copy at the moment of the click for the browser to allow clipboard writes. */
function DeviceCodePanel({ code, onCancel }: { code: DeviceCode; onCancel: () => void }) {
  const [isOpened, setOpened] = useState(false);
  const open = () => {
    void navigator.clipboard.writeText(code.userCode).catch(() => undefined);
    void openUrl(code.verificationUri).catch(() => undefined);
    setOpened(true);
  };
  return (
    <div className="ghsign ghsign--code" role="status">
      <p className="ghsign__lead">Enter this code at <span className="ghsign__url">{code.verificationUri.replace(/^https:\/\//, "")}</span> to let Sprig use your account.</p>
      <div className="ghsign__digits" aria-label={`Code ${code.userCode}`}>{code.userCode}</div>
      <button className={isOpened ? "btn" : "btn btn--primary"} autoFocus onClick={open}>{isOpened ? "Open GitHub Again" : "Copy Code and Open GitHub"}</button>
      <p className="ghsign__wait"><span className="ghsign__pulse" aria-hidden="true" />Waiting for approval on GitHub…</p>
      <button className="link" onClick={onCancel}>Use a token instead</button>
    </div>
  );
}

function helpText(isReady: boolean | null): string {
  if (isReady === false) return "GitHub sign-in isn't set up in this build of Sprig. Use a token below.";
  return "Sprig asks GitHub for access to your repositories (repo, read:org and workflow). You approve it in your browser.";
}

export function GitHubSignIn({ signIn }: { signIn: GitHubSignInModel }) {
  const { state, isReady } = signIn;
  if (state.step === "waiting") return <DeviceCodePanel code={state.code} onCancel={signIn.cancel} />;
  return (
    <div className="ghsign">
      <button className="btn btn--primary ghsign__btn" disabled={!isReady || state.step === "starting"} onClick={() => void signIn.start()}>
        <ProviderIcon provider="github" size={16} />{state.step === "starting" ? "Asking GitHub…" : "Sign In with GitHub"}
      </button>
      <p className="sheet__help">{helpText(isReady)}</p>
      {state.step === "failed" && <p className="pref__error">{state.message}</p>}
      <div className="ghsign__or" role="separator"><span>or use a token</span></div>
    </div>
  );
}
