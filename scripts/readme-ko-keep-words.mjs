// Keeps Korean words whole when GitHub wraps README.ko.md: node scripts/readme-ko-keep-words.mjs
// GitHub's page lets the browser break Korean between any two syllables (no `word-break: keep-all`), and a README
// can't set CSS. So an invisible WORD JOINER (U+2060) goes between a syllable and the letter, digit or closing
// bracket next to it, and lines break only at spaces. Text inside HTML tags (alt attributes) is left alone.
// Run it after every edit of README.ko.md; it removes the old joiners first, so running it twice changes nothing.
import { readFileSync, writeFileSync } from "node:fs";

const FILE = new URL("../README.ko.md", import.meta.url);
const JOINER = "\u2060";
const SYLLABLE = "\uac00-\ud7a3";
const INSIDE_WORD = new RegExp(`(?<=[${SYLLABLE}])(?=[${SYLLABLE}A-Za-z0-9)\\]])|(?<=[A-Za-z0-9)\\]])(?=[${SYLLABLE}])`, "g");
const TAG = /(<[^>]*>)/;

function keepWords(text) {
  const parts = text.replaceAll(JOINER, "").split(TAG);
  return parts.map((part) => (TAG.test(part) ? part : part.replace(INSIDE_WORD, JOINER))).join("");
}

writeFileSync(FILE, keepWords(readFileSync(FILE, "utf8")));
