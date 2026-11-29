import { afterEach, describe, expect, it, vi } from "vitest"

import { generateId } from "@/shared/utils/generateId"

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe("generateId", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("utilise crypto.randomUUID quand le navigateur le fournit", () => {
    expect(generateId()).toMatch(UUID_V4)
  })

  it("produit un UUID v4 hors contexte sécurisé (http sur IP locale) sans randomUUID", () => {
    const real = globalThis.crypto
    vi.stubGlobal("crypto", { getRandomValues: real.getRandomValues.bind(real) })
    const ids = new Set(Array.from({ length: 50 }, () => generateId()))
    expect(ids.size).toBe(50)
    for (const id of ids) expect(id).toMatch(UUID_V4)
  })
})
