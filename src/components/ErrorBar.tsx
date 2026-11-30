// The error bar under the toolbar: what failed, git's first line, and the full message on request. It stays until
// dismissed (×) or until the next action starts.
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { useErrorBar, type ErrorNotice } from "@/context/ErrorBarContext";

/** "error: x" / "fatal: x" → "x" */
const plain = (line: string) => line.replace(/^(error|fatal|hint|warning):\s*/i, "");

function partsOf(e: ErrorNotice) {
  const lines = e.text.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim());
  const title = e.title ?? plain(lines.shift() ?? "Something went wrong");
  const summary = lines.length ? plain(lines[0]) : "";
  return { title, summary, hasMore: lines.length > 1 };
}

/** While the bar is on screen, errors come here instead of the toast. */
function useHost(host: React.MutableRefObject<boolean>) {
  useEffect(() => {
    host.current = true;
    return () => { host.current = false; };
  }, [host]);
}

function ErrorRow({ error, isOpen, onToggle, onDismiss }: { error: ErrorNotice; isOpen: boolean; onToggle: () => void; onDismiss: () => void }) {
  const { title, summary, hasMore } = partsOf(error);
  return (
    <div className="errorbar__row">
      <Icon name="alert" size={14} />
      <span className="errorbar__title">{title}</span>
      <span className="errorbar__summary" title={summary}>{summary}</span>
      {hasMore && <button className="btn btn--small" onClick={onToggle}>{isOpen ? "Less" : "Details"}</button>}
      <button className="btn btn--small" onClick={() => void navigator.clipboard.writeText(error.text)}>Copy</button>
      <button className="icon-btn errorbar__close" onClick={onDismiss} aria-label="Dismiss" title="Dismiss">×</button>
    </div>
  );
}

export function ErrorBar() {
  const { error, clear, host } = useErrorBar();
  const [isOpen, setOpen] = useState(false);
  useHost(host);
  useEffect(() => setOpen(false), [error?.seq]);
  if (!error) return null;
  return (
    <div className="errorbar" role="alert">
      <ErrorRow error={error} isOpen={isOpen} onToggle={() => setOpen(!isOpen)} onDismiss={clear} />
      {isOpen && <pre className="errorbar__details">{error.text}</pre>}
    </div>
  );
}
