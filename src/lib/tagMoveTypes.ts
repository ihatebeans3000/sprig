// A tag a server made again on another commit. Fetch keeps yours and lists it (backend: git/tag_moves.rs).
export interface MovedTag {
  remote: string;
  tag: string;
}

/** A commit a tag points at, with its subject when this repository has it. */
export interface TagSide {
  oid: string;
  subject: string | null;
}

export interface TagMove extends MovedTag {
  /** Yours; null if it is gone meanwhile. */
  local: TagSide | null;
  /** The server's; null if the server couldn't be asked or no longer has it. */
  server: TagSide | null;
  /** A branch or another tag still holds your commit; if not, replacing the tag lets go of it. */
  isKept: boolean;
}

export interface Fetched {
  /** git's last line. */
  summary: string;
  movedTags: MovedTag[];
}
