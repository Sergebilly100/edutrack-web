import { describe, expect, it } from "vitest"

import { NAV_ITEMS } from "@/shared/components/layout/nav-items"

describe("icônes du menu latéral", () => {
  it.each(["director", "staff", "teacher", "super_admin"] as const)(
    "%s : chaque entrée du menu a sa propre icône",
    (role) => {
      const items = NAV_ITEMS.filter((item) => item.roles.includes(role))
      const duplicates = items.filter((item) => items.some((other) => other !== item && other.icon === item.icon))
      expect(duplicates.map((item) => item.label)).toEqual([])
    },
  )

  it("une même icône n'est pas réutilisée d'un rôle à l'autre", () => {
    const seen = new Map<unknown, string>()
    const reused: string[] = []
    for (const item of NAV_ITEMS) {
      const previous = seen.get(item.icon)
      if (previous && previous !== item.label) reused.push(`${previous} / ${item.label}`)
      seen.set(item.icon, item.label)
    }
    // « Tableau de bord » (direction) et « Dashboard » (super-admin) ne partagent pas non plus leur icône.
    expect(reused).toEqual([])
  })
})
