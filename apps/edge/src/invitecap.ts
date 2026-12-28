/* Project CORP_TAMBOLA (Corporate Bingo), version 1.10.1, change CHG-CORP_TAMBOLA-20261228-BGINVITE, 28 Dec 2026.
   Owner decision 28 Dec 2026: "Bingo will have exactly similar invite rules as in Housie", so each listed person may invite 1 to 10 others.
   This holds only for games CREATED from INVITES_TEN_FROM_MS on. A game made before it was promised "up to 4", so it keeps a maximum of 4. */
import { MAX_INVITES_PER_PERSON, OLD_MAX_INVITES_PER_PERSON } from "../../../packages/beacon/src/config";

/** Set to take effect after the planned deploy on 28 Dec 2026. If the deploy slips past this time, move it (with version.json releasedAtIST): it must not be earlier than the deploy. */
export const INVITES_TEN_FROM_MS = Date.UTC(2026, 11, 28, 5, 45); // 28 Dec 2026 11:15 IST
/** The most people one guest of this game may invite. */
export const maxInvitesFor = (e: { created_ms?: number | null } | null | undefined): number =>
  Number(e?.created_ms) >= INVITES_TEN_FROM_MS ? MAX_INVITES_PER_PERSON : OLD_MAX_INVITES_PER_PERSON;
