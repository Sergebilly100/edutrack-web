/**
 * Audit T5 (F-T5-03) : le cache de lecture persisté (IndexedDB) appartient à un
 * compte. Les appareils de l'école étant partagés, il ne doit jamais être
 * restauré pour un autre compte ni rester après une déconnexion.
 */
import { beforeEach, describe, expect, it, vi } from "vitest"

const idbMemory = new Map<string, unknown>()

vi.mock("idb-keyval", () => ({
  get: vi.fn(async (key: string) => idbMemory.get(key)),
  set: vi.fn(async (key: string, value: unknown) => {
    idbMemory.set(key, value)
  }),
  del: vi.fn(async (key: string) => {
    idbMemory.delete(key)
  }),
}))

import {
  persistQueryCacheNow,
  queryClient,
  resolveQueryCacheOwner,
  restoreQueryCache,
} from "@/shared/api/query-client"

const CACHE_KEY = "edutrack-query-cache-v1"

const signIn = (id: string, schemaName = "school_alpha") => {
  window.localStorage.setItem(
    "edutrack-auth-snapshot-v1",
    JSON.stringify({ version: 1, savedAt: Date.now(), user: { id, schemaName }, tenant: null, permissions: [] })
  )
}

beforeEach(() => {
  idbMemory.clear()
  window.localStorage.clear()
  queryClient.clear()
})

describe("cache de lecture persisté lié à son propriétaire", () => {
  it("enregistre le propriétaire avec les données", async () => {
    signIn("prof-A")
    queryClient.setQueryData(["teacher-schedule"], { owner: "A" })
    await persistQueryCacheNow()

    expect(resolveQueryCacheOwner()).toBe("school_alpha:prof-A")
    expect(idbMemory.get(CACHE_KEY)).toMatchObject({ owner: "school_alpha:prof-A" })
  })

  it("ne restaure pas le cache d'un autre compte et le supprime", async () => {
    signIn("prof-A")
    queryClient.setQueryData(["teacher-schedule"], { owner: "A" })
    await persistQueryCacheNow()
    queryClient.clear()

    signIn("prof-B")
    await restoreQueryCache()

    expect(queryClient.getQueryData(["teacher-schedule"])).toBeUndefined()
    expect(idbMemory.has(CACHE_KEY)).toBe(false)
  })

  it("restaure le cache de son propre propriétaire (réouverture de l'app hors ligne)", async () => {
    signIn("prof-A")
    // Cache laissé par la session précédente du même prof (app fermée sans déconnexion).
    idbMemory.set(CACHE_KEY, {
      version: 1,
      savedAt: Date.now(),
      owner: "school_alpha:prof-A",
      queries: [{ queryKey: ["teacher-schedule"], data: { owner: "A" }, updatedAt: Date.now() }],
    })

    await restoreQueryCache()

    expect(queryClient.getQueryData(["teacher-schedule"])).toEqual({ owner: "A" })
  })

  it("affiche le cache restauré mais le marque à revérifier, même récent (rechargement juste après une action)", async () => {
    signIn("prof-A")
    // Instantané écrit il y a une seconde, avant l'enregistrement que le serveur a déjà pris en compte.
    idbMemory.set(CACHE_KEY, {
      version: 1,
      savedAt: Date.now(),
      owner: "school_alpha:prof-A",
      queries: [{ queryKey: ["teacher-schedule"], data: { blocks: 0 }, updatedAt: Date.now() - 1_000 }],
    })

    await restoreQueryCache()

    const state = queryClient.getQueryState(["teacher-schedule"])
    expect(queryClient.getQueryData(["teacher-schedule"])).toEqual({ blocks: 0 })
    expect(state?.isInvalidated).toBe(true)
  })

  it("purge immédiatement le cache persisté quand le cache est vidé (déconnexion)", async () => {
    signIn("prof-A")
    queryClient.setQueryData(["teacher-schedule"], { owner: "A" })
    await persistQueryCacheNow()
    expect(idbMemory.has(CACHE_KEY)).toBe(true)

    queryClient.clear()
    await Promise.resolve()

    expect(idbMemory.has(CACHE_KEY)).toBe(false)
  })

  it("ne garde rien sur l'appareil sans session identifiée", async () => {
    queryClient.setQueryData(["students"], [{ phone: "2250700000000" }])
    await persistQueryCacheNow()

    expect(idbMemory.has(CACHE_KEY)).toBe(false)
  })
})
