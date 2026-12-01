// Author avatar. A blank circle while it isn't known whether the person has a picture, then the picture or the initials,
// never one turning into the other.
import { useEffect, useState } from "react";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { avatarColor, initialsOf, knownPictureUrls, loadedPictures, missingPictures, pictureKey, pictureUrls } from "@/lib/avatar";

const NONE: string[] = [];
/** Longest wait for a new face's picture before the initials stand in (a hung network); the picture still replaces them if it comes. */
const WAIT_MS = 3000;

/** blank: not known yet whether there is a picture. Then the picture, or the initials when there is none. */
type Look = "blank" | "initials" | "picture";

/** People already resolved get their look from the first paint. New faces stay blank until their picture loads or every URL has failed. */
function usePicture(oid: string, name: string, email: string, size: number, isEnabled: boolean) {
  const { repo } = useRepo();
  const key = pictureKey(repo.root, name, email, size * 2);
  const cached = knownPictureUrls(key);
  const [late, setLate] = useState<{ key: string; urls: string[] } | null>(null);
  useEffect(() => {
    if (!isEnabled || cached !== undefined) return;
    let isStale = false;
    void pictureUrls(repo.root, oid, name, email, size * 2).then((urls) => !isStale && setLate({ key, urls }));
    return () => { isStale = true; };
  }, [key, cached, isEnabled, repo.root, oid, name, email, size]);
  const urls = !isEnabled ? NONE : cached ?? (late?.key === key ? late.urls : undefined);
  return usePictureLoad(urls, key);
}

/** The URL to show and its load outcome: failed → the next URL (initials after the last); loaded → the picture alone. */
function usePictureLoad(urls: string[] | undefined, key: string) {
  const [, setTick] = useState(0);
  const bump = () => setTick((n) => n + 1);
  const url = urls?.find((u) => !missingPictures.has(u)) ?? null;
  const isLoaded = url !== null && loadedPictures.has(url);
  const isWaiting = useWaitLimit(urls === undefined || (url !== null && !isLoaded), key);
  const look: Look = isLoaded ? "picture" : isWaiting ? "blank" : "initials";
  const markMissing = () => { if (url) missingPictures.add(url); bump(); };
  // Every avatar showing this picture redraws on its own load, not only the first one to load it.
  const markLoaded = () => { if (!url) return; loadedPictures.add(url); if (!isLoaded) bump(); };
  return { url, look, markMissing, markLoaded };
}

/** isWaiting, but false once WAIT_MS has passed for this person (the whole lookup, every URL tried, counts once). */
function useWaitLimit(isWaiting: boolean, key: string): boolean {
  const [expired, setExpired] = useState<string | null>(null);
  useEffect(() => {
    if (!isWaiting) return;
    const timer = window.setTimeout(() => setExpired(key), WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [isWaiting, key]);
  return isWaiting && expired !== key;
}

interface AvatarProps {
  name: string;
  email: string;
  /** One commit by this person (used to find the account on a GitHub remote). */
  oid?: string;
  size?: number;
  /** Name and email tooltip on hover. Off where the name is already beside it, as in the history list. */
  hasTooltip?: boolean;
}

export function Avatar({ name, email, oid = "", size = 20, hasTooltip = true }: AvatarProps) {
  const { settings } = useSettings();
  const { url, look, markMissing, markLoaded } = usePicture(oid, name, email, size, settings.authorPictures === "gravatar");
  const initials = initialsOf(name);
  const isHangul = /[\uAC00-\uD7A3]/.test(initials);
  return (
    <span className={`avatar avatar--${look}`} aria-hidden="true" title={hasTooltip ? (email ? `${name} <${email}>` : name) : undefined}
      style={{ width: size, height: size, background: look === "initials" ? avatarColor(email, name) : undefined, fontSize: Math.round(size * (isHangul ? 0.4 : 0.44)) }}>
      {look === "initials" && initials}
      {url && <img key={url} className="avatar__img" src={url} alt="" referrerPolicy="no-referrer" onError={markMissing} onLoad={markLoaded} />}
    </span>
  );
}
