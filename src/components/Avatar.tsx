// Author avatar. Draws the initials circle first, then lays the picture over it once it arrives (initials stay if none).
import { useEffect, useState } from "react";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { avatarColor, initialsOf, knownPictureUrls, loadedPictures, missingPictures, pictureKey, pictureUrls } from "@/lib/avatar";

const NONE: string[] = [];

/** People already resolved get the picture from the first paint. Only new faces go initials → picture. A picture that fails to load moves on to the next URL. */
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
  const found = !isEnabled ? NONE : cached ?? (late?.key === key ? late.urls : NONE);
  return usePictureLoad(found.find((u) => !missingPictures.has(u)) ?? null);
}

/** Load outcome of the shown picture: failed → the next URL (or initials); loaded → the picture alone, without initials behind it. */
function usePictureLoad(url: string | null) {
  const [, setTick] = useState(0);
  const bump = () => setTick((n) => n + 1);
  const isLoaded = url !== null && loadedPictures.has(url);
  const markMissing = () => { if (url) missingPictures.add(url); bump(); };
  // Every avatar showing this picture redraws on its own load, not only the first one to load it.
  const markLoaded = () => { if (!url) return; loadedPictures.add(url); if (!isLoaded) bump(); };
  return { url, isLoaded, markMissing, markLoaded };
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
  const { url, isLoaded, markMissing, markLoaded } = usePicture(oid, name, email, size, settings.authorPictures === "gravatar");
  const initials = initialsOf(name);
  const isHangul = /[\uAC00-\uD7A3]/.test(initials);
  return (
    <span className="avatar" aria-hidden="true" title={hasTooltip ? (email ? `${name} <${email}>` : name) : undefined}
      style={{ width: size, height: size, background: isLoaded ? "transparent" : avatarColor(email, name), fontSize: Math.round(size * (isHangul ? 0.4 : 0.44)) }}>
      {!isLoaded && initials}
      {url && <img key={url} className="avatar__img" src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={markMissing} onLoad={markLoaded} />}
    </span>
  );
}
