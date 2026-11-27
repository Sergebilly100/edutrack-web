import { describe, expect, it } from "vitest"

import { rankAverages } from "@/modules/academic/averages-overview.logic"
import { formatAverage } from "@/modules/academic/components/CalculationParts"
import { roundHalfUp } from "@/shared/utils/rounding"

describe("roundHalfUp (F2-U3-01)", () => {
  it("arrondit en décimal, demi vers le haut, comme le SQL et le portail parent", () => {
    expect(roundHalfUp(9.995, 2)).toBe(10)
    expect(roundHalfUp(8.045, 2)).toBe(8.05)
    expect(roundHalfUp(1.005, 2)).toBe(1.01)
    expect(roundHalfUp(12.344, 2)).toBe(12.34)
  })

  it("formatAverage imprime 9,995 en « 10,00 » (et non « 9,99 »)", () => {
    expect(formatAverage(9.995)).toBe("10,00")
    expect(formatAverage(null)).toBe("–")
  })

  it("rankAverages classe 8,045 et 8,050 ex æquo", () => {
    const ranked = rankAverages([{ average: 8.045 }, { average: 8.05 }, { average: 7.994 }])
    expect(ranked.map((row) => [row.rank, row.rankTied])).toEqual([[1, true], [1, true], [2, false]])
  })
})
