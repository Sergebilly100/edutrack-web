import { beforeEach, describe, expect, it, vi } from "vitest"

import { CHUNK_RELOAD_COOLDOWN_MS, installChunkErrorRecovery } from "@/shared/boot/chunk-recovery"

const reload = vi.fn()

const emitPreloadError = (): Event => {
  const event = new Event("vite:preloadError", { cancelable: true })
  window.dispatchEvent(event)
  return event
}

describe("code de l’application introuvable après une mise à jour", () => {
  beforeEach(() => {
    sessionStorage.clear()
    reload.mockClear()
    Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, reload } })
  })

  it("recharge la page une fois et retient l’erreur annulée", () => {
    installChunkErrorRecovery()
    const event = emitPreloadError()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it("ne boucle pas : un second échec rapproché laisse l’erreur remonter à l’écran de secours", () => {
    installChunkErrorRecovery()
    emitPreloadError()
    const second = emitPreloadError()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(second.defaultPrevented).toBe(false)
  })

  it("recharge de nouveau une fois le délai passé", () => {
    installChunkErrorRecovery()
    emitPreloadError()
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + CHUNK_RELOAD_COOLDOWN_MS + 1)
    emitPreloadError()
    expect(reload).toHaveBeenCalledTimes(2)
    vi.restoreAllMocks()
  })
})
