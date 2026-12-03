// At launch: whether this machine has git. Without it the app waits on the setup screen, looking again every few
// seconds and whenever the window comes back, and goes on by itself once git is there.
import { useCallback, useEffect, useState } from "react";
import { appApi } from "@/lib/apiApp";
import type { GitInfo } from "@/lib/gitInfo";

const LOOK_AGAIN_MS = 2000;

export type GitGateState = { state: "checking" } | { state: "missing"; info: GitInfo } | { state: "ready" };

/** Only a machine known to have no git is held back: a failed check lets the app through. Once through, it stays. */
function useGitCheck() {
  const [gate, setGate] = useState<GitGateState>({ state: "checking" });
  const check = useCallback(() => {
    void appApi.fetchGitInfo().then((res) => {
      const next: GitGateState = res.success && res.data.source === "none" ? { state: "missing", info: res.data } : { state: "ready" };
      setGate((now) => (now.state === "ready" ? now : next));
    });
  }, []);
  return { gate, check };
}

export function useGitGate() {
  const { gate, check } = useGitCheck();
  useEffect(check, [check]);
  const isMissing = gate.state === "missing";
  useEffect(() => {
    if (!isMissing) return;
    const timer = window.setInterval(check, LOOK_AGAIN_MS);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [isMissing, check]);
  return { gate, check };
}
