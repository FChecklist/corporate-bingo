// Project CORP_TAMBOLA (Bingo), audit BNG-14, 31 Dec 2026.
// Purpose: compare a secret a caller sent with the secret the site holds, taking the same time wherever they first differ, so timing tells a guesser nothing.
export const sameSecret = (a: string, b: string): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
