import { afterEach, describe, expect, it, vi } from "vitest"

import { copyText } from "@/shared/utils/clipboard"

describe("copyText", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("utilise l'API presse-papier quand elle existe", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal("navigator", { clipboard: { writeText } })
    await expect(copyText("abc")).resolves.toBe(true)
    expect(writeText).toHaveBeenCalledWith("abc")
  })

  it("hors https (navigator.clipboard absent) : repli par sélection, sans champ résiduel", async () => {
    vi.stubGlobal("navigator", {})
    const execCommand = vi.fn().mockReturnValue(true)
    Object.defineProperty(document, "execCommand", { value: execCommand, configurable: true })
    await expect(copyText("abc")).resolves.toBe(true)
    expect(execCommand).toHaveBeenCalledWith("copy")
    expect(document.querySelector("textarea")).toBeNull()
  })

  it("signale l'échec au lieu de l'avaler", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } })
    Object.defineProperty(document, "execCommand", { value: vi.fn().mockReturnValue(false), configurable: true })
    await expect(copyText("abc")).resolves.toBe(false)
  })
})
