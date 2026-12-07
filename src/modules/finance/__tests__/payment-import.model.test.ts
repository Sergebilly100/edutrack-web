import { describe, expect, it } from "vitest"

import {
  acceptedPaymentDateRange,
  draftFieldsFrom,
  fileSizeLabel,
  isMappingReady,
  withFileTranslations,
  type DraftMappingField,
} from "../components/payment-import/payment-import.model"

const completeFields = (): DraftMappingField[] => draftFieldsFrom(["matricule", "montant", "date", "reference", "method"].map((targetField) => ({
  sourceColumnLabel: `col-${targetField}`, targetField: targetField as DraftMappingField["targetField"], isRequired: true,
  translations: targetField === "method" ? [{ sourceValue: "Caisse", targetValue: "cash" as const }] : [],
})))

describe("payment-import.model", () => {
  it("borne les dates acceptées à aujourd’hui tant que l’année n’est pas finie", () => {
    expect(acceptedPaymentDateRange({ startDate: "2026-09-01", endDate: "2027-06-30" }, "2026-12-07"))
      .toEqual({ from: "2026-09-01", to: "2026-12-07", endsToday: true })
    expect(acceptedPaymentDateRange({ startDate: "2025-09-01", endDate: "2026-06-30" }, "2026-12-07"))
      .toEqual({ from: "2025-09-01", to: "2026-06-30", endsToday: false })
  })

  it("ajoute une traduction vide pour un mode du fichier absent du profil, sans perdre les anciennes", () => {
    expect(withFileTranslations([{ sourceValue: "Caisse", targetValue: "cash" }], ["Caisse", "Wave"])).toEqual([
      { sourceValue: "Caisse", targetValue: "cash" },
      { sourceValue: "Wave", targetValue: "" },
    ])
  })

  it("n’est prête que si les cinq colonnes et toutes les traductions sont renseignées", () => {
    expect(isMappingReady(completeFields())).toBe(true)
    const missingColumn = completeFields().map((field) => field.targetField === "date" ? { ...field, sourceColumnLabel: "" } : field)
    expect(isMappingReady(missingColumn)).toBe(false)
    const untranslated = completeFields().map((field) => field.targetField === "method"
      ? { ...field, translations: withFileTranslations(field.translations, ["Wave"]) } : field)
    expect(isMappingReady(untranslated)).toBe(false)
  })

  it("complète les champs absents dans l’ordre de l’écran", () => {
    expect(draftFieldsFrom(null).map((field) => field.targetField)).toEqual(["matricule", "montant", "date", "reference", "method"])
  })

  it("affiche une taille de fichier lisible", () => {
    expect(fileSizeLabel(300)).toBe("1 Ko")
    expect(fileSizeLabel(45_000)).toBe("44 Ko")
    expect(fileSizeLabel(2_621_440)).toBe("2,5 Mo")
  })
})
