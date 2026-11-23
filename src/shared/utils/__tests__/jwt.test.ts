import { describe, expect, it } from "vitest"

import { decodeJwtPayload } from "@/shared/utils/jwt"

const toBase64Url = (value: string) => {
  const bytes = new TextEncoder().encode(value)
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

const buildToken = (payload: object) => `header.${toBase64Url(JSON.stringify(payload))}.signature`

describe("decodeJwtPayload", () => {
  it("relit les noms accentués en UTF-8 (pas de « KonÃ© »)", () => {
    const payload = decodeJwtPayload<{ fullName: string }>(buildToken({ fullName: "Koné Aïcha Ouattara" }))
    expect(payload.fullName).toBe("Koné Aïcha Ouattara")
  })

  it("décode un payload ASCII dont la longueur demande du padding", () => {
    const payload = decodeJwtPayload<{ schemaName: string }>(buildToken({ schemaName: "school_demo_t3" }))
    expect(payload.schemaName).toBe("school_demo_t3")
  })

  it("renvoie un objet vide pour un jeton mal formé", () => {
    expect(decodeJwtPayload("pas-un-jwt")).toEqual({})
    expect(decodeJwtPayload("a.%%%.c")).toEqual({})
  })
})
