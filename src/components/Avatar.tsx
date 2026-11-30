// Author avatar. Draws the initials circle first, then lays the picture over it once it arrives (initials stay if none).
import { useEffect, useState } from "react";
import { useRepo } from "@/context/RepoContext";
import { useSettings } from "@/context/SettingsContext";
import { avatarColor, initialsOf, knownPictureUrl, missingPictures, pictureKey, pictureUrl } from "@/lib/avatar";

/** People already resolved get the picture from the first paint. Only new faces go initials → picture. */
function usePicture(oid: string, name: string, email: string, size: number, isEnabled: boolean) {
  const { repo } = useRepo();
  const key = pictureKey(repo.root, name, email, size * 2);
  const cached = knownPictureUrl(key);
  const [late, setLate] = useState<{ key: string; url: string | null } | null>(null);
  const [, setMissing] = useState(0);
  useEffect(() => {
    if (!isEnabled || cached !== undefined) return;
    let isStale = false;
    void pictureUrl(repo.root, oid, name, email, size * 2).then((url) => !isStale && setLate({ key, url }));
    return () => { isStale = true; };
  }, [key, cached, isEnabled, repo.root, oid, name, email, size]);
  const found = !isEnabled ? null : cached !== undefined ? cached : late?.key === key ? late.url : null;
  const url = found && !missingPictures.has(found) ? found : null;
  const markMissing = () => { if (url) missingPictures.add(url); setMissing((n) => n + 1); };
  return { url, markMissing };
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
  const { url, markMissing } = usePicture(oid, name, email, size, settings.authorPictures === "gravatar");
  const initials = initialsOf(name);
  const isHangul = /[\uAC00-\uD7A3]/.test(initials);
  return (
    <span className="avatar" aria-hidden="true" title={hasTooltip ? (email ? `${name} <${email}>` : name) : undefined}
      style={{ width: size, height: size, background: avatarColor(email, name), fontSize: Math.round(size * (isHangul ? 0.4 : 0.44)) }}>
      {initials}
      {url && <img key={url} className="avatar__img" src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={markMissing} />}
    </span>
  );
}
