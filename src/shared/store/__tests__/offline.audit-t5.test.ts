/**
 * Audit T5 (archives/audit-prod/05-offline-pwa.md) - file hors ligne.
 *
 * Les erreurs sont construites comme en production : l'intercepteur axios
 * rejette toujours une ApiError (`status`/`code` au premier niveau, l'erreur
 * axios d'origine dans `cause`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const idbMemory = new Map<string, string>()

vi.mock("idb-keyval", () => ({
  get: vi.fn(async (key: string) => idbMemory.get(key) ?? null),
  set: vi.fn(async (key: string, value: string) => {
    idbMemory.set(key, value)
  }),
  del: vi.fn(async (key: string) => {
    idbMemory.delete(key)
  }),
}))

import { ApiError } from "@/shared/api/client"
import {
  registerGlobalOfflineProcessor,
  setCurrentOwnerResolver,
  syncOfflineQueue,
  useOfflineStore,
} from "@/shared/store/offline.store"

const httpError = (status: number, code?: string) =>
  new ApiError(`HTTP ${status}`, {
    status,
    code,
    cause: Object.assign(new Error(`HTTP ${status}`), { response: { status, data: code ? { code } : {} } }),
  })

beforeEach(() => {
  idbMemory.clear()
  useOfflineStore.setState({ queue: [], _hasHydrated: true })
  setCurrentOwnerResolver(() => "prof-A")
  vi.spyOn(console, "warn").mockImplementation(() => undefined)
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

afterEach(() => {
  setCurrentOwnerResolver(() => undefined)
  vi.restoreAllMocks()
})

describe("F-T5-01 - un pointage hors ligne ne doit pas être perdu sur une erreur d'authentification", () => {
  it.each([
    [401, "UNAUTHORIZED"],
    [403, "PASSWORD_CHANGE_REQUIRED"],
  ])("garde l'item en file après HTTP %s (%s) pour le rejouer après reconnexion", async (status, code) => {
    const key = `audit-t5-auth-${status}`
    registerGlobalOfflineProcessor(key, {
      mutationFn: vi.fn(async () => {
        throw httpError(status, code)
      }),
      maxRetries: 1,
    })
    useOfflineStore.setState({
      queue: [{ id: `item-${status}`, queueKey: key, variables: {}, timestamp: Date.now(), ownerId: "prof-A" }],
      _hasHydrated: true,
    })

    await syncOfflineQueue()

    expect(useOfflineStore.getState().queue.map((item) => item.id)).toEqual([`item-${status}`])
  })
})

describe("F-T5-02 - un refus définitif du serveur doit être signalé, pas effacé en silence", () => {
  it("retire de la file et conserve une trace consultable du pointage refusé (délai de 7 jours dépassé)", async () => {
    const key = "audit-t5-expired"
    registerGlobalOfflineProcessor(key, {
      mutationFn: vi.fn(async () => {
        throw httpError(409, "ATTENDANCE_SYNC_WINDOW_EXPIRED")
      }),
      maxRetries: 1,
    })
    useOfflineStore.setState({
      queue: [{ id: "item-expired", queueKey: key, variables: {}, timestamp: Date.now(), ownerId: "prof-A" }],
      _hasHydrated: true,
    })

    await syncOfflineQueue()

    const state = useOfflineStore.getState() as unknown as { queue: Array<{ id: string }>; rejected?: Array<{ id: string; code?: string }> }
    expect(state.queue).toEqual([])
    expect(state.rejected?.map((item) => [item.id, item.code])).toEqual([["item-expired", "ATTENDANCE_SYNC_WINDOW_EXPIRED"]])
  })
})
