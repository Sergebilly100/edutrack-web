import { describe, expect, it } from "vitest"

import { computeSquareCrop } from "@/shared/utils/profile-photo"

describe("computeSquareCrop", () => {
  it("centre le carré sur une photo en paysage et réduit à 256 px", () => {
    expect(computeSquareCrop(4000, 3000)).toEqual({ sx: 500, sy: 0, side: 3000, target: 256 })
  })

  it("centre le carré sur une photo en portrait", () => {
    expect(computeSquareCrop(3000, 4000)).toEqual({ sx: 0, sy: 500, side: 3000, target: 256 })
  })

  it("n'agrandit pas une petite image", () => {
    expect(computeSquareCrop(120, 90)).toEqual({ sx: 15, sy: 0, side: 90, target: 90 })
  })

  it("garde une image déjà carrée sans recadrage", () => {
    expect(computeSquareCrop(256, 256)).toEqual({ sx: 0, sy: 0, side: 256, target: 256 })
  })
})
