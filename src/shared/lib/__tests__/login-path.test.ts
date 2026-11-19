import { describe, expect, it } from "vitest"

import { getLoginPathForPathname } from "../login-path"

describe("getLoginPathForPathname", () => {
  it("renvoie la connexion admin pour l'espace /admin", () => {
    expect(getLoginPathForPathname("/admin")).toBe("/admin/login")
    expect(getLoginPathForPathname("/admin/schools/abc")).toBe("/admin/login")
  })

  it("renvoie la connexion parent pour l'espace /parent", () => {
    expect(getLoginPathForPathname("/parent/dashboard")).toBe("/parent/login")
  })

  it("renvoie la connexion école pour tout le reste, y compris les préfixes proches", () => {
    expect(getLoginPathForPathname("/dashboard")).toBe("/login")
    expect(getLoginPathForPathname("/administration")).toBe("/login")
    expect(getLoginPathForPathname("/parents-list")).toBe("/login")
  })
})
