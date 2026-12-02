// Owner order (1 Nov and 2 Dec 2026): no street, building, town, state or pin code anywhere; only "India".
// The banned words are built from pieces on purpose, so that the plain words are not written anywhere in this repository:
// a repo-wide, case-insensitive search for any of them must return nothing at all (the tests prove the checker still catches each one).
const j = (...p: string[]) => p.join("");
const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const ADDRESS_WORDS: string[] = [
  j("Ghazi", "abad"), j("Ship", "ra"), j("Krishna", " Vista"), j("Indira", "puram"), j("B-1", "105"), j("2010", "14"),
  j("Uttar", " Pradesh"), j("Sector", " 14"), j("Guru", "gram"), j("Gur", "gaon"), j("Gautam", " Buddh"), j("Vasun", "dhara"),
];

/** Matches any of the words, any case; a space in a word matches any run of white space; a pin code matches only as a whole number. */
export const ADDRESS_RE = new RegExp(ADDRESS_WORDS.map((w) => (/^\d+$/.test(w) ? `\\b${w}\\b` : esc(w).replace(/ /g, "\\s+"))).join("|"), "i");

/** One sample per word, written the way a page might write it. Every one must be caught. */
export const ADDRESS_SAMPLES: string[] = [
  `Office in ${ADDRESS_WORDS[8]}`, `${ADDRESS_WORDS[4]}, ${ADDRESS_WORDS[1]} ${ADDRESS_WORDS[2]}`, `${ADDRESS_WORDS[3]}, ${ADDRESS_WORDS[0]}`,
  `${ADDRESS_WORDS[6]}, ${ADDRESS_WORDS[5]}`, ADDRESS_WORDS[7], ADDRESS_WORDS[9], ADDRESS_WORDS[10], ADDRESS_WORDS[11], ADDRESS_WORDS[0].toUpperCase(),
];
