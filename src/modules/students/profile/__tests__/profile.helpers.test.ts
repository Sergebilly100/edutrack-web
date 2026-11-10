import { describe, expect, it } from "vitest"

import {
  computeAge, computeInstallments, fileExtension, formatAverage, formatScore, groupByMonth, isFailingScore,
  paymentMethodLabel, percent, scoreAriaLabel,
} from "@/modules/students/profile/profile.helpers"

describe("profile.helpers", () => {
  it("calcule l’âge en tenant compte de l’anniversaire", () => {
    const now = new Date("2026-10-12T10:00:00Z")
    expect(computeAge("2010-02-23", now)).toBe(16)
    expect(computeAge("2010-12-01", now)).toBe(15)
    expect(computeAge(null, now)).toBeNull()
    expect(computeAge("2030-01-01", now)).toBeNull()
  })

  it("formate les moyennes à 2 décimales et les notes avec leurs décimales réelles", () => {
    expect(formatAverage(13.4)).toBe("13,40")
    expect(formatAverage(17)).toBe("17,00")
    expect(formatScore(17.5)).toBe("17,5")
    expect(formatScore(17)).toBe("17")
  })

  it("rend le mode de paiement lisible", () => {
    expect(paymentMethodLabel("mobile_money")).toBe("Mobile Money")
    expect(paymentMethodLabel("bank_transfer")).toBe("Virement bancaire")
    expect(paymentMethodLabel("autre_mode")).toBe("autre mode")
  })

  it("marque en rouge une note sous 10 sur 20, quel que soit le barème", () => {
    expect(isFailingScore(9.5, 20)).toBe(true)
    expect(isFailingScore(10, 20)).toBe(false)
    expect(isFailingScore(4, 10)).toBe(true)
    expect(isFailingScore(5, 10)).toBe(false)
  })

  it("donne un texte alternatif complet à une pastille de note", () => {
    expect(scoreAriaLabel({ score: 17.5, maxScore: 20, label: "Devoir de classe", date: "2026-07-22" })).toBe("17,5 sur 20, Devoir de classe, 22 juil.")
  })

  it("regroupe par mois, du plus récent au plus ancien", () => {
    const groups = groupByMonth([{ d: "2026-06-21" }, { d: "2026-10-12" }, { d: "2026-10-05" }], (item) => item.d)
    expect(groups.map((group) => group.month)).toEqual(["2026-10", "2026-06"])
    expect(groups[0].items).toHaveLength(2)
  })

  it("calcule le pourcentage borné", () => {
    expect(percent(200_000, 300_000)).toBe(67)
    expect(percent(10, 0)).toBe(0)
    expect(percent(400, 300)).toBe(100)
  })

  it("extrait l’extension d’un fichier", () => {
    expect(fileExtension("Certificat.pdf")).toBe("PDF")
    expect(fileExtension("sans-extension")).toBe("")
  })

  describe("computeInstallments", () => {
    const steps = [
      { dueDate: "2026-03-15", cumulativeAmountExpected: 100_000 },
      { dueDate: "2026-06-21", cumulativeAmountExpected: 200_000 },
      { dueDate: "2026-09-15", cumulativeAmountExpected: 300_000 },
    ]

    it("marque payé / en retard / à venir selon le cumul payé et la date du jour", () => {
      const result = computeInstallments({ steps, confirmedPaid: 200_000, tuitionDue: 300_000, today: "2026-10-12" })
      expect(result.map((row) => row.status)).toEqual(["paid", "paid", "late"])
      expect(result.map((row) => row.amount)).toEqual([100_000, 100_000, 100_000])

      const upcoming = computeInstallments({ steps, confirmedPaid: 200_000, tuitionDue: 300_000, today: "2026-07-01" })
      expect(upcoming.map((row) => row.status)).toEqual(["paid", "paid", "upcoming"])
    })

    it("plafonne les échéances à la scolarité due (remise)", () => {
      const result = computeInstallments({ steps, confirmedPaid: 270_000, tuitionDue: 270_000, today: "2026-10-12" })
      expect(result[2].status).toBe("paid")
    })

    it("affecte les paiements dans l’ordre : échéance partielle, reste et jours de retard", () => {
      const result = computeInstallments({ steps, confirmedPaid: 150_000, tuitionDue: 300_000, today: "2026-07-01" })
      expect(result.map((row) => row.paid)).toEqual([100_000, 50_000, 0])
      expect(result[1]).toMatchObject({ status: "late", daysLate: 10 })
      expect(result[2]).toMatchObject({ status: "upcoming", daysLate: 0 })
    })

    it("signale en retard une échéance échue non couverte", () => {
      const result = computeInstallments({ steps, confirmedPaid: 50_000, tuitionDue: 300_000, today: "2026-03-15" })
      expect(result[0].status).toBe("late")
    })
  })
})
