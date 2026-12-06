// Invitation à installer l'application et à activer les notifications (espaces professeur et parent).
// Elle s'ouvre quelques secondes après l'arrivée sur l'accueil et demande un choix. « Plus tard » la
// reporte de plus en plus loin ; elle ne revient plus une fois l'application installée et les
// notifications actives (ou impossibles sur l'appareil).

import type { PushAudience } from "@/shared/push/usePushNotifications"

const DAY_MS = 24 * 60 * 60 * 1000

/** Délai avant l'ouverture, une fois sur l'accueil : l'utilisateur a d'abord vu ce qu'il venait chercher. */
export const INVITE_DELAY_MS = 8_000

/** Reports successifs après « Plus tard » : 3 jours, puis 7, puis 30 jours à chaque fois. */
export const SNOOZE_STEPS_DAYS = [3, 7, 30] as const

export type InviteState = { snoozedUntil: number; snoozeCount: number }

export type DeviceStatus = {
  isInstalled: boolean
  pushSupported: boolean
  pushActive: boolean
  pushDenied: boolean
}

const storageKey = (audience: PushAudience) => `ivoiredu-device-invite-${audience}`

export function readInviteState(audience: PushAudience): InviteState {
  try {
    const raw = window.localStorage.getItem(storageKey(audience))
    if (!raw) return { snoozedUntil: 0, snoozeCount: 0 }
    const parsed = JSON.parse(raw) as Partial<InviteState>
    return {
      snoozedUntil: typeof parsed.snoozedUntil === "number" ? parsed.snoozedUntil : 0,
      snoozeCount: typeof parsed.snoozeCount === "number" ? parsed.snoozeCount : 0,
    }
  } catch {
    return { snoozedUntil: 0, snoozeCount: 0 }
  }
}

/** Reporte l'invitation : chaque « Plus tard » l'éloigne davantage. */
export function nextSnooze(state: InviteState, now: number): InviteState {
  const days = SNOOZE_STEPS_DAYS[Math.min(state.snoozeCount, SNOOZE_STEPS_DAYS.length - 1)]
  return { snoozedUntil: now + days * DAY_MS, snoozeCount: state.snoozeCount + 1 }
}

export function snoozeInvite(audience: PushAudience, now: number = Date.now()): void {
  try {
    window.localStorage.setItem(storageKey(audience), JSON.stringify(nextSnooze(readInviteState(audience), now)))
  } catch {
    /* stockage indisponible : l'invitation reviendra à la prochaine visite de l'accueil */
  }
}

/** Il reste quelque chose à proposer : installer l'application, ou activer des notifications encore possibles. */
export function hasSomethingToOffer(status: DeviceStatus): boolean {
  const canEnableNotifications = status.pushSupported && !status.pushActive && !status.pushDenied
  return !status.isInstalled || canEnableNotifications
}

/** Le dernier « Plus tard » est échu. */
export function isInviteDue(state: InviteState, now: number): boolean {
  return now >= state.snoozedUntil
}
