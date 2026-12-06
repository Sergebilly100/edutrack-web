import { beforeEach, describe, expect, it } from "vitest"

import { hasSomethingToOffer, isInviteDue, nextSnooze, readInviteState, snoozeInvite, type DeviceStatus } from "../device-invite"

const DAY = 24 * 60 * 60 * 1000
const NOTHING_DONE: DeviceStatus = { isInstalled: false, pushSupported: true, pushActive: false, pushDenied: false }

describe("invitation installation et notifications", () => {
  beforeEach(() => window.localStorage.clear())

  it("éloigne chaque report : 3 jours, puis 7, puis 30", () => {
    const first = nextSnooze({ snoozedUntil: 0, snoozeCount: 0 }, 0)
    const second = nextSnooze(first, 0)
    const third = nextSnooze(second, 0)
    const fourth = nextSnooze(third, 0)
    expect([first, second, third, fourth].map((s) => s.snoozedUntil / DAY)).toEqual([3, 7, 30, 30])
  })

  it("n'est plus due pendant le report, l'est de nouveau après", () => {
    snoozeInvite("parent", 0)
    const state = readInviteState("parent")
    expect(isInviteDue(state, 2 * DAY)).toBe(false)
    expect(isInviteDue(state, 3 * DAY)).toBe(true)
    // Le report d'un public ne touche pas l'autre.
    expect(isInviteDue(readInviteState("user"), 0)).toBe(true)
  })

  it("ne propose plus rien une fois installée avec des notifications actives, bloquées ou impossibles", () => {
    expect(hasSomethingToOffer({ ...NOTHING_DONE, isInstalled: true, pushActive: true })).toBe(false)
    expect(hasSomethingToOffer({ ...NOTHING_DONE, isInstalled: true, pushDenied: true })).toBe(false)
    expect(hasSomethingToOffer({ ...NOTHING_DONE, isInstalled: true, pushSupported: false })).toBe(false)
    expect(hasSomethingToOffer({ ...NOTHING_DONE, isInstalled: true })).toBe(true)
    expect(hasSomethingToOffer({ ...NOTHING_DONE, pushActive: true })).toBe(true)
  })

  it("ignore un stockage illisible", () => {
    window.localStorage.setItem("ivoiredu-device-invite-user", "{oops")
    expect(readInviteState("user")).toEqual({ snoozedUntil: 0, snoozeCount: 0 })
  })
})
