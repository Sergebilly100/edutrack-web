import { beforeEach, describe, expect, it } from "vitest"

import { useRollCallStore } from "@/shared/store/rollCall.store"

/** Retour terrain : un cours terminé (même en file hors ligne) ne doit plus proposer « Terminer le cours ». */
describe("rollCall.store - clôture locale", () => {
  beforeEach(() => {
    useRollCallStore.setState({ flows: {}, startScans: {}, closed: {} })
  })

  it("markClosed retire le flow, le contexte de scan et mémorise la clôture", () => {
    const store = useRollCallStore.getState()
    store.markReadyToFinish("s1", "2026-11-14")
    store.setStartScanContext("s1", "2026-11-14", { qrToken: "t", roomId: null, scannedAt: 1 })

    useRollCallStore.getState().markClosed("s1", "2026-11-14")

    const next = useRollCallStore.getState()
    expect(next.getFlowState("s1", "2026-11-14")).toBeNull()
    expect(next.getStartScanContext("s1", "2026-11-14")).toBeNull()
    expect(next.isClosed("s1", "2026-11-14")).toBe(true)
    expect(next.isClosed("s1", "2026-11-15")).toBe(false)
  })

  it("purge les clôtures de plus de deux jours", () => {
    useRollCallStore.setState({ closed: { "old:2026-11-01": Date.now() - 3 * 24 * 60 * 60 * 1000 } })
    useRollCallStore.getState().markClosed("s2", "2026-11-14")
    expect(useRollCallStore.getState().closed).not.toHaveProperty("old:2026-11-01")
  })
})
