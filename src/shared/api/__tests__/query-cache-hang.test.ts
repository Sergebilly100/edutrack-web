/**
 * Ouverture de l'application : le cache de lecture (IndexedDB) est facultatif. Un IndexedDB qui ne répond
 * pas (appareil réveillé après une longue absence) ne doit pas garder le logo à l'écran, et sa réponse
 * tardive ne doit jamais écraser des données plus récentes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// La première lecture, lancée à l'import du module, ne répond jamais.
const { idbGet } = vi.hoisted(() => ({ idbGet: vi.fn(() => new Promise<never>(() => undefined)) }))

vi.mock("idb-keyval", () => ({
  get: idbGet,
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}))

import { QUERY_CACHE_MAX_WAIT_MS, queryClient, restoreQueryCache, whenQueryCacheReady } from "@/shared/api/query-client"

const CACHE_KEY = "edutrack-query-cache-v1"

const signIn = () =>
  window.localStorage.setItem(
    "edutrack-auth-snapshot-v1",
    JSON.stringify({ version: 1, savedAt: Date.now(), user: { id: "prof-A", schemaName: "school_alpha" }, tenant: null, permissions: [] })
  )

describe("cache de lecture qui ne répond pas", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.localStorage.clear()
    queryClient.clear()
    signIn()
  })

  afterEach(() => {
    vi.useRealTimers()
    idbGet.mockReset()
  })

  it("libère l'ouverture après le délai maximal, sans attendre IndexedDB", async () => {
    let settled = false
    void whenQueryCacheReady().then(() => { settled = true })
    await vi.advanceTimersByTimeAsync(QUERY_CACHE_MAX_WAIT_MS - 1)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(settled).toBe(true)
  })

  it("une réponse tardive n'écrase pas une donnée plus récente déjà chargée", async () => {
    let answer: (value: unknown) => void = () => undefined
    idbGet.mockImplementation((key: string) => (key === CACHE_KEY ? new Promise((resolve) => { answer = resolve }) : Promise.resolve(undefined)))
    const restoring = restoreQueryCache()

    queryClient.setQueryData(["students"], { fresh: true })
    answer({
      version: 1,
      savedAt: Date.now() - 10_000,
      owner: "school_alpha:prof-A",
      queries: [
        { queryKey: ["students"], data: { fresh: false }, updatedAt: Date.now() - 10_000 },
        { queryKey: ["classes"], data: { restored: true }, updatedAt: Date.now() - 10_000 },
      ],
    })
    await restoring

    expect(queryClient.getQueryData(["students"])).toEqual({ fresh: true })
    expect(queryClient.getQueryData(["classes"])).toEqual({ restored: true })
  })
})
