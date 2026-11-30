// State of one clone: progress (backend "clone-progress" events), failure reason, cancel.
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export interface CloneProgress {
  /** Phase such as "Receiving objects". null for lines without a percentage. */
  phase: string | null;
  percent: number | null;
  line: string;
}

export type CloneJob =
  | { phase: "idle" }
  | { phase: "running"; progress: CloneProgress | null }
  | { phase: "failed"; error: string };

export interface CloneRequest {
  url: string;
  parent: string;
  name: string;
  submodules: boolean;
}

/** Message the backend returns on cancel (filtered out so it doesn't look like a failure). */
const CANCELLED = "Clone cancelled.";

/** Listens for progress events only while running. */
function useProgressEvents(isRunning: boolean, onProgress: (p: CloneProgress) => void) {
  useEffect(() => {
    if (!isRunning) return;
    const pending = listen<CloneProgress>("clone-progress", (e) => onProgress(e.payload));
    return () => { void pending.then((stop) => stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning]);
}

export function useCloneJob(onDone: (path: string, request: CloneRequest) => void) {
  const [job, setJob] = useState<CloneJob>({ phase: "idle" });
  useProgressEvents(job.phase === "running", (progress) => setJob((j) => (j.phase === "running" ? { phase: "running", progress } : j)));
  const start = async (request: CloneRequest) => {
    setJob({ phase: "running", progress: null });
    const res = await api.cloneRepo(request.url.trim(), request.parent.trim(), request.name.trim(), request.submodules);
    if (res.success) {
      setJob({ phase: "idle" });
      return onDone(res.data, request);
    }
    setJob(res.error === CANCELLED ? { phase: "idle" } : { phase: "failed", error: res.error });
  };
  return { job, start, cancel: () => void api.cancelClone() };
}
