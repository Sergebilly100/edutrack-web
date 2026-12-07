import type { PaymentMappingField, PaymentMappingProfile, PaymentMethod } from "../../finance.api"

/** Règles pures de l'import de paiements (sans React), partagées par les étapes de l'écran. */

export const PAYMENT_IMPORT_TARGETS = ["matricule", "montant", "date", "reference", "method"] as const
export type PaymentImportTarget = typeof PAYMENT_IMPORT_TARGETS[number]

export const PAYMENT_IMPORT_TARGET_LABELS: Record<PaymentImportTarget, string> = {
  matricule: "Matricule",
  montant: "Montant",
  date: "Date du paiement",
  reference: "Référence du paiement",
  method: "Mode de paiement",
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Espèces",
  mobile_money: "Mobile Money",
  bank_transfer: "Virement",
}

export type DraftTranslation = { sourceValue: string; targetValue: PaymentMethod | "" }
export type DraftMappingField = Omit<PaymentMappingField, "translations"> & { translations: DraftTranslation[] }

const emptyField = (targetField: PaymentImportTarget): DraftMappingField =>
  ({ sourceColumnLabel: "", targetField, isRequired: true, translations: [] })

/** Les cinq champs dans l'ordre de l'écran, complétés par ceux du profil ou de l'analyse. */
export const draftFieldsFrom = (fields: ReadonlyArray<PaymentMappingField> | null | undefined): DraftMappingField[] =>
  PAYMENT_IMPORT_TARGETS.map((target) => fields?.find((field) => field.targetField === target) ?? emptyField(target))

export const draftFieldsFromProfile = (profile: PaymentMappingProfile | null | undefined): DraftMappingField[] =>
  draftFieldsFrom(profile?.fields)

/**
 * Ajoute une traduction vide pour chaque mode présent dans le fichier et absent du profil :
 * un nouveau libellé de caisse (« Wave »…) est ainsi traduit avant l'aperçu, pas refusé ligne à ligne.
 */
export const withFileTranslations = (translations: DraftTranslation[], fileValues: string[]): DraftTranslation[] => [
  ...translations,
  ...fileValues
    .filter((value) => !translations.some((item) => item.sourceValue === value))
    .map((sourceValue) => ({ sourceValue, targetValue: "" as const })),
]

export const isMappingReady = (fields: DraftMappingField[]): boolean => {
  const method = fields.find((field) => field.targetField === "method")
  return fields.length === PAYMENT_IMPORT_TARGETS.length
    && fields.every((field) => field.sourceColumnLabel.trim().length > 0)
    && Boolean(method?.translations.length)
    && Boolean(method?.translations.every((item) => item.sourceValue.trim() && item.targetValue))
}

export const finalizeFields = (fields: DraftMappingField[]): PaymentMappingField[] =>
  fields.map((field) => ({
    ...field,
    translations: field.translations.map((item) => ({ ...item, targetValue: item.targetValue as PaymentMethod })),
  }))

/**
 * Dates acceptées par l'import : de l'ouverture de l'année active jusqu'à aujourd'hui
 * (ou la fin de l'année si elle est déjà passée). Même règle que le serveur.
 */
export const acceptedPaymentDateRange = (year: { startDate: string; endDate: string }, today: string) => ({
  from: year.startDate,
  to: today < year.endDate ? today : year.endDate,
  endsToday: today < year.endDate,
})

export const fileSizeLabel = (bytes: number): string =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`
