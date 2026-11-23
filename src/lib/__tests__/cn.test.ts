import { describe, expect, it } from "vitest"

import { cn } from "@/lib/utils"

describe("cn et les tokens de l'espace professeur", () => {
  it("garde une taille de texte personnalisée à côté d'une couleur", () => {
    expect(cn("text-item font-semibold", "text-band-foreground")).toBe("text-item font-semibold text-band-foreground")
  })

  it("fait remplacer un rayon ou une ombre par le token", () => {
    expect(cn("rounded-md shadow", "rounded-card shadow-soft")).toBe("rounded-card shadow-soft")
    expect(cn("text-sm", "text-section")).toBe("text-section")
  })
})
