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

/** Already resolved picture URLs (null = no picture). Used directly on redraw so initials don't flash for the same person. */
const known = new Map<string, string | null>();

export const pictureKey = (repo: string, name: string, email: string, size: number) => `${repo}\n${name.normalize("NFC").trim()}\n${email}\n${size}`;

/** undefined if never resolved. */
export const knownPictureUrl = (key: string): string | null | undefined => known.get(key);

export async function pictureUrl(repo: string, oid: string, name: string, email: string, size: number): Promise<string | null> {
  const url = await findPictureUrl(repo, oid, name, email, size);
  known.set(pictureKey(repo, name, email, size), url);
  return url;
}

/** Picture URL: repo remote → GitHub for GitHub noreply emails → Gravatar (404 if none → initials). */
async function findPictureUrl(repo: string, oid: string, name: string, email: string, size: number): Promise<string | null> {
  const fromServer = await serverPicture(repo, name.normalize("NFC").trim(), email, oid);
  if (fromServer) return fromServer;
  const e = email.trim().toLowerCase();
  if (!e.includes("@")) return null;
  const byId = /^(\d+)\+[^@]+@users\.noreply\.github\.com$/.exec(e);
  if (byId) return `https://avatars.githubusercontent.com/u/${byId[1]}?s=${size}`;
  const byLogin = /^([^@+]+)@users\.noreply\.github\.com$/.exec(e);
  if (byLogin) return `https://github.com/${byLogin[1]}.png?size=${size}`;
  const hash = await emailHash(e);
  return hash ? `https://www.gravatar.com/avatar/${hash}?s=${size}&d=404` : null;
}
