import { formatFcfa } from "@/shared/utils/formatting"
import { PAYMENT_PROVIDER_LABELS, type ChangeHistoryEvent, type PaymentProvider } from "./finance.api"

/**
 * Libellés en clair des modifications financières (« qui » et « quand » affichés sur chaque
 * écran, décision de Serge du 16/11). Une phrase de titre, puis les lignes « avant → après ».
 */
export type ChangeSummary = { title: string; lines: string[] }

type Payload = Record<string, unknown> | null

const amount = (value: unknown): string =>
  typeof value === "number" && Number.isFinite(value) ? formatFcfa(value) : "—"
const text = (value: unknown): string => (typeof value === "string" && value.trim() ? value.trim() : "—")
const yesNo = (value: unknown): string => (value === true ? "oui" : value === false ? "non" : "—")
const months = (value: unknown): string => (typeof value === "number" ? `${value} mois` : "aucune")
const stepCount = (value: unknown): number => (Array.isArray(value) ? value.length : 0)
const changed = (label: string, before: string, after: string): string | null =>
  before === after ? null : `${label} : ${before} → ${after}`

const ROLE_LABELS: Record<string, string> = {
  director: "direction",
  staff: "personnel",
  super_admin: "support IvoirEdu",
}

export const actorLabel = (event: Pick<ChangeHistoryEvent, "actorName" | "actorRole">): string => {
  const name = event.actorName?.trim() || "Utilisateur supprimé"
  const role = event.actorRole ? ROLE_LABELS[event.actorRole] ?? event.actorRole : null
  return role ? `${name} (${role})` : name
}

const planSummary = (before: Payload, after: Payload): ChangeSummary => {
  const origin = after?.origin === "copy" ? " (copie d’un autre niveau)" : ""
  if (!before) {
    return {
      title: `Frais du niveau définis${origin}`,
      lines: [`Total : ${amount(after?.totalAmount)}`, `${stepCount(after?.scheduleSteps)} échéance(s)`],
    }
  }
  const lines = [
    changed("Total", amount(before.totalAmount), amount(after?.totalAmount)),
    changed("Inscription", amount(before.registrationAmount), amount(after?.registrationAmount)),
    changed("Échéances", String(stepCount(before.scheduleSteps)), String(stepCount(after?.scheduleSteps))),
  ].filter((line): line is string => line !== null)
  return { title: `Frais du niveau modifiés${origin}`, lines: lines.length ? lines : ["Échéancier modifié (mêmes montants)"] }
}

const providerSummary = (before: Payload, after: Payload): ChangeSummary => {
  const label = PAYMENT_PROVIDER_LABELS[after?.provider as PaymentProvider] ?? text(after?.provider)
  if (!before) return { title: `Numéro ${label} enregistré`, lines: [`Numéro : ${text(after?.merchantNumber)}`] }
  const lines = [
    changed("Numéro", text(before.merchantNumber), text(after?.merchantNumber)),
    before.hasCredentials !== after?.hasCredentials ? "Identifiants d’API modifiés" : null,
  ].filter((line): line is string => line !== null)
  return { title: `Canal ${label} modifié`, lines: lines.length ? lines : ["Enregistré sans changement de numéro"] }
}

const alertsSummary = (before: Payload, after: Payload): ChangeSummary => {
  const lines = [
    changed("Tarif mensuel par enfant", amount(before?.smsUnitPriceFcfa), amount(after?.smsUnitPriceFcfa)),
    changed("Obligatoire à l’inscription", yesNo(before?.mandatoryAtEnrollment), yesNo(after?.mandatoryAtEnrollment)),
    changed("Période imposée", months(before?.imposedDurationMonths), months(after?.imposedDurationMonths)),
    changed("Ligne sur le reçu", yesNo(before?.showOnSchoolReceipt), yesNo(after?.showOnSchoolReceipt)),
  ].filter((line): line is string => line !== null)
  return { title: "Réglages des Alertes Parents modifiés", lines: lines.length ? lines : ["Enregistrés sans changement"] }
}

const adjustmentLabel = (payload: Payload): string =>
  payload?.type === "custom_total"
    ? `montant personnalisé de ${amount(payload.overrideTotalAmount)}`
    : `remise de ${amount(payload?.discountAmount)}`

/** Minimum de caisse fixé avec un accord (audit F2-U2-04) : ligne « ancien → nouveau », absente si non touché. */
const minimumLine = (after: Payload): string[] => {
  if (!after || after.enrollmentMinimumAmount === undefined) return []
  const label = (value: unknown) => (typeof value === "number" ? amount(value) : "règle par défaut du plan")
  return [`Minimum de caisse : ${label(after.previousEnrollmentMinimumAmount)} → ${label(after.enrollmentMinimumAmount)}`]
}

const dayText = (value: unknown): string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10).split("-").reverse().join("/") : "—"

export const summarizeChange = (event: ChangeHistoryEvent): ChangeSummary => {
  const { before, after } = event
  switch (event.action) {
    case "tuition.plan.updated":
      return planSummary(before, after)
    case "payment_provider.updated":
      return providerSummary(before, after)
    case "parent_alerts.settings.updated":
      return alertsSummary(before, after)
    case "tuition.override.created":
      return {
        title: before ? "Ajustement des frais remplacé" : "Ajustement des frais accordé",
        lines: [before ? `${adjustmentLabel(before)} → ${adjustmentLabel(after)}` : adjustmentLabel(after), ...minimumLine(after), `Motif : ${text(after.reason)}`],
      }
    case "tuition.override.withdrawn":
      return { title: "Ajustement des frais retiré", lines: [adjustmentLabel(before ?? after), `Motif : ${text(after.reason)}`] }
    case "tuition.student_schedule.created":
    case "tuition.student_schedule.updated":
    case "tuition.student_schedule.reset": {
      const verb = event.action.endsWith("created") ? "créé" : event.action.endsWith("updated") ? "modifié" : "réinitialisé"
      return {
        title: `Échéancier négocié ${verb}`,
        lines: [`${stepCount(after.scheduleSteps)} échéance(s)`, ...minimumLine(after), `Motif : ${text(after.reason)}`],
      }
    }
    case "payment.backdated":
      return {
        title: "Paiement saisi à une date antérieure",
        lines: [
          `${amount(after.amount)} daté du ${dayText(after.paymentDate)}, saisi le ${dayText(after.recordedAt)}`,
          `Reçu : ${text(after.receiptNumber)}`,
        ],
      }
    case "payment.duplicate_confirmed":
      return {
        title: "Paiement maintenu malgré un doublon probable",
        lines: [
          `${amount(after.amount)} · reçu ${text(after.receiptNumber)}`,
          ...(after.existingReceiptNumber ? [`Paiement ressemblant : reçu ${text(after.existingReceiptNumber)}`] : []),
        ],
      }
    default:
      return { title: "Modification financière", lines: [] }
  }
}
