import { describe, expect, it } from "vitest"

import { isOfflineReplayActive, runAsOfflineReplay } from "../offline-replay"

describe("rejeu hors ligne (audit F2-U4-06)", () => {
  it("n'est actif que pendant le rejeu, y compris s'il échoue", async () => {
    expect(isOfflineReplayActive()).toBe(false)
    await runAsOfflineReplay(async () => { expect(isOfflineReplayActive()).toBe(true) })
    expect(isOfflineReplayActive()).toBe(false)
    await expect(runAsOfflineReplay(async () => { throw new Error("réseau") })).rejects.toThrow("réseau")
    expect(isOfflineReplayActive()).toBe(false)
  })
})
