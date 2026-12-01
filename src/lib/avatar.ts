// Author avatar: the picture if there is one (GitHub profile for GitHub noreply emails, else Gravatar), otherwise initials + a color derived from the email.
// Choosing "initials" in settings makes no external requests.
import { invoke } from "@tauri-apps/api/core";

const AVATAR_COLORS = ["#82aaff", "#c792ea", "#7fdbca", "#f78c6c", "#addb67", "#ffcb8b", "#ff5874", "#21c7a8", "#89ddff", "#f07178"];

/** Korean names (2-4 Hangul syllables): the last two syllables; otherwise the first letters of the first two words. */
export function initialsOf(name: string): string {
  // Names committed on macOS may be NFD with decomposed jamo (like "é" stored as e + combining acute). Compose before checking.
  const n = name.normalize("NFC").trim();
  if (/^[\uAC00-\uD7A3]{2,4}$/.test(n)) return n.slice(-2);
  const words = n.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] ?? "?").slice(0, 2).toUpperCase();
}

/** Same person, same color. Falls back to the name if there's no email. */
export function avatarColor(email: string, name: string): string {
  const key = (email || name).normalize("NFC").trim().toLowerCase();
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

const hashes = new Map<string, Promise<string | null>>();
/** Picture URLs confirmed missing. Not requested again for the same person. */
export const missingPictures = new Set<string>();
/** Picture URLs that have loaded once. An avatar showing one drops its initials and color from the first paint. */
export const loadedPictures = new Set<string>();

function emailHash(email: string): Promise<string | null> {
  const cached = hashes.get(email);
  if (cached) return cached;
  const pending = invoke<string>("email_hash", { email }).catch(() => null);
  hashes.set(email, pending);
  return pending;
}

const serverPictures = new Map<string, Promise<string | null>>();

/** Picture (data URL) registered on this repo's remote (GitLab: by name, GitHub: the commit author's account). The backend queries with git's token and caches it. */
function serverPicture(repo: string, name: string, email: string, oid: string): Promise<string | null> {
  const key = `${repo}\n${name}\n${email}`;
  const cached = serverPictures.get(key);
  if (cached) return cached;
  const pending = invoke<string | null>("author_avatar", { repo, name, email, oid }).catch(() => null);
  serverPictures.set(key, pending);
  return pending;
}

/** Already resolved picture URLs to try, best first (empty = none). Used directly on redraw so initials don't flash for the same person. */
const known = new Map<string, string[]>();

export const pictureKey = (repo: string, name: string, email: string, size: number) => `${repo}\n${name.normalize("NFC").trim()}\n${email}\n${size}`;

/** undefined if never resolved. */
export const knownPictureUrls = (key: string): string[] | undefined => known.get(key);

export async function pictureUrls(repo: string, oid: string, name: string, email: string, size: number): Promise<string[]> {
  const urls = await findPictureUrls(repo, oid, name, email, size);
  known.set(pictureKey(repo, name, email, size), urls);
  return urls;
}

/**
 * Picture URLs to try in order; the page moves to the next one when a picture fails to load.
 * Repo remote → the GitHub account of a GitHub noreply email → a real Gravatar picture (d=404: none gives 404)
 * → GitHub by commit email, which answers with the account's picture or GitHub's generated pattern.
 */
async function findPictureUrls(repo: string, oid: string, name: string, email: string, size: number): Promise<string[]> {
  const fromServer = await serverPicture(repo, name.normalize("NFC").trim(), email, oid);
  if (fromServer) return [fromServer];
  const e = email.trim().toLowerCase();
  if (!e.includes("@")) return [];
  const noreply = githubNoreplyPicture(e, size);
  if (noreply) return [noreply];
  const hash = await emailHash(e);
  const gravatar = hash ? [`https://www.gravatar.com/avatar/${hash}?s=${size}&d=404`] : [];
  return [...gravatar, `https://avatars.githubusercontent.com/u/e?email=${encodeURIComponent(e)}&s=${size}`];
}

/** GitHub noreply emails name the account (id+login or login). */
function githubNoreplyPicture(email: string, size: number): string | null {
  const byId = /^(\d+)\+[^@]+@users\.noreply\.github\.com$/.exec(email);
  if (byId) return `https://avatars.githubusercontent.com/u/${byId[1]}?s=${size}`;
  const byLogin = /^([^@+]+)@users\.noreply\.github\.com$/.exec(email);
  return byLogin ? `https://github.com/${byLogin[1]}.png?size=${size}` : null;
}
