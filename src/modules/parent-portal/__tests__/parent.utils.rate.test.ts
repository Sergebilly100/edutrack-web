import { describe, expect, it } from "vitest"
import { clampPercentage, computeOverdueAmount, describePointsAdjustment, formatAmountFr, formatAverageFr, formatFcfa, sumPoints } from "../parent.utils"

it("borne défensivement le taux d'absence affiché", () => {
  expect(clampPercentage(-12)).toBe(0)
  expect(clampPercentage(12.5)).toBe(12.5)
  expect(clampPercentage(140)).toBe(100)
  expect(clampPercentage(Number.NaN)).toBe(0)
  expect(clampPercentage(undefined)).toBe(0)
})

it("décrit une note spontanée en points ajoutés ou retirés, sans barème", () => {
  expect(describePointsAdjustment(2)).toEqual({ tone: "success", title: "Points ajoutés", text: "+2 pts" })
  expect(describePointsAdjustment(1)).toEqual({ tone: "success", title: "Points ajoutés", text: "+1 pt" })
  expect(describePointsAdjustment(-1)).toEqual({ tone: "danger", title: "Points retirés", text: "−1 pt" })
  expect(describePointsAdjustment(-0.5)).toEqual({ tone: "danger", title: "Points retirés", text: "−0,5 pt" })
  expect(describePointsAdjustment(0)).toEqual({ tone: "neutral", title: "Aucun changement", text: "0 pt" })
})

it("cumule les points sans bruit de virgule flottante", () => {
  expect(sumPoints([0.1, 0.2])).toBeCloseTo(0.3)
  expect(describePointsAdjustment(sumPoints([0.1, 0.2])).text).toBe("+0,3 pt")
  expect(describePointsAdjustment(sumPoints([2, -2])).tone).toBe("neutral")
  expect(sumPoints([])).toBe(0)
})

it("formate les moyennes à la française, avec deux décimales", () => {
  expect(formatAverageFr(10.74)).toBe("10,74")
  expect(formatAverageFr(16)).toBe("16,00")
  expect(formatAverageFr(9.5)).toBe("9,50")
})

it("calcule le montant réellement échu et non versé", () => {
  expect(computeOverdueAmount(150000, 80000)).toBe(70000)
  expect(computeOverdueAmount(80000, 80000)).toBe(0)
  expect(computeOverdueAmount(50000, 80000)).toBe(0)
})

describe("formatAmountFr", () => {
  it("sépare les milliers par une espace insécable ordinaire (la police du portail n'a pas l'espace fine U+202F)", () => {
    expect(formatAmountFr(220000)).toBe("220 000")
    expect(formatAmountFr(220000)).not.toContain(" ")
    expect(formatFcfa(1000)).toBe("1 000 FCFA")
  })
})
