/**
 * Lecture des règles du formulaire d'inscription, champ par champ, pour l'affichage : erreurs sous les
 * champs, message de la barre d'action et récapitulatif. Les champs obligatoires sont décrits ici une
 * seule fois ; les compteurs en découlent.
 */
import { birthPlaceError, cleanBirthPlace } from "@/shared/lib/identity"
import type { EnrollmentIdentityDraft } from "@/shared/lib/enrollment-class-flow"
import { isValidOptionalPhone } from "@/shared/utils/phone"
import type { StudentLabels } from "@/shared/hooks/useStudentLabel"
import { adaptStudentWording } from "@/shared/utils/student-label"

export type FieldKey = keyof EnrollmentIdentityDraft | "classId"
export type FieldErrors = Partial<Record<FieldKey, string>>
export type SectionState = { state: "done" | "warning" | "idle"; detail: string }

/** Identifiant du contrôle à cibler, dans l'ordre d'affichage (le premier en erreur reçoit le focus). */
export const FIELD_CONTROL_IDS: ReadonlyArray<readonly [FieldKey, string]> = [
  ["lastName", "last-name"],
  ["firstName", "first-name"],
  ["birthDate", "birth-date"],
  ["birthPlace", "enrollment-birth-place"],
  ["sex", "enrollment-sex-M"],
  ["matricule", "matricule"],
  ["nationality", "enrollment-nationality"],
  ["isRepeating", "enrollment-repeating-false"],
  ["classId", "enrollment-class"],
  ["parentName", "parent-name"],
  ["parentPhone", "parent-phone"],
  ["parentEmail", "parent-email"],
  ["parentName2", "parent-name-2"],
  ["parentPhone2", "parent-phone-2"],
]

type RequiredField = { key: FieldKey; section: "identity" | "assignment"; label: string; withArticle: string }

export const REQUIRED_FIELDS: ReadonlyArray<RequiredField> = [
  { key: "lastName", section: "identity", label: "nom", withArticle: "le nom" },
  { key: "firstName", section: "identity", label: "prénom", withArticle: "le prénom" },
  { key: "birthPlace", section: "identity", label: "lieu de naissance", withArticle: "le lieu de naissance" },
  { key: "sex", section: "identity", label: "sexe", withArticle: "le sexe" },
  { key: "nationality", section: "identity", label: "nationalité", withArticle: "la nationalité" },
  { key: "isRepeating", section: "identity", label: "redoublement", withArticle: "la situation de redoublement" },
  { key: "classId", section: "assignment", label: "classe visée", withArticle: "la classe visée" },
]

const pairErrors = (name: string, phone: string, who: string): { name?: string; phone?: string } => {
  const cleanName = name.trim()
  const cleanPhone = phone.trim()
  if (!cleanName && !cleanPhone) return {}
  const together = `Complétez le nom et le téléphone du ${who}, ou laissez les deux champs vides.`
  const errors: { name?: string; phone?: string } = {}
  if (!cleanName) errors.name = together
  else if (cleanName.length < 2) errors.name = `Le nom du ${who} doit contenir au moins 2 caractères.`
  if (!cleanPhone) errors.phone = together
  else if (!isValidOptionalPhone(cleanPhone)) errors.phone = `Vérifiez le numéro de téléphone du ${who}.`
  return errors
}

export function enrollmentFieldErrors(form: EnrollmentIdentityDraft, context: {
  classChosen: boolean
  birthDateError: string | null
  /** Dossier existant dont le second contact, déjà incomplet, n'a pas été touché : il ne bloque pas. */
  keepStoredSecondParent?: boolean
  /** Terme élève / étudiant de l'école pour les messages. */
  studentLabels?: StudentLabels | null
}): FieldErrors {
  const parent = pairErrors(form.parentName, form.parentPhone, "parent")
  const second = context.keepStoredSecondParent
    ? (isValidOptionalPhone(form.parentPhone2) ? {} : { phone: "Vérifiez le numéro de téléphone du second parent." })
    : pairErrors(form.parentName2, form.parentPhone2, "second parent")
  const entries: Array<[FieldKey, string | null | undefined]> = [
    ["lastName", form.lastName.trim() ? null : "Renseignez le nom."],
    ["firstName", form.firstName.trim() ? null : "Renseignez le prénom."],
    ["birthDate", context.birthDateError],
    ["birthPlace", cleanBirthPlace(form.birthPlace) ? birthPlaceError(form.birthPlace) : "Renseignez le lieu de naissance."],
    ["sex", form.sex ? null : "Choisissez le sexe."],
    ["nationality", form.nationality ? null : "Choisissez la nationalité."],
    ["isRepeating", form.isRepeating ? null : adaptStudentWording("Indiquez si l’élève est redoublant.", context.studentLabels)],
    ["classId", context.classChosen ? null : "Choisissez une classe."],
    ["parentName", parent.name],
    ["parentPhone", parent.phone],
    ["parentEmail", !form.parentEmail.trim() || /.+@.+\..+/.test(form.parentEmail.trim()) ? null : "Vérifiez l’adresse e-mail."],
    ["parentName2", second.name],
    ["parentPhone2", second.phone],
  ]
  return Object.fromEntries(entries.filter((entry): entry is [FieldKey, string] => Boolean(entry[1])))
}

export const missingRequiredFields = (errors: FieldErrors): RequiredField[] => REQUIRED_FIELDS.filter((field) => errors[field.key])

export const joinInFrench = (items: string[]): string =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} et ${items[items.length - 1]}`

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

export const missingFieldsMessage = (missing: RequiredField[]): string => {
  const plural = missing.length > 1 ? "s" : ""
  return `${missing.length} champ${plural} obligatoire${plural} restant${plural} : ${missing.map((field) => field.label).join(", ")}`
}

export function recapSections(form: EnrollmentIdentityDraft, errors: FieldErrors, assignmentLabel: string | null): {
  identity: SectionState
  assignment: SectionState
  parent: SectionState
} {
  const missing = missingRequiredFields(errors)
  const identityMissing = missing.filter((field) => field.section === "identity")
  const others = identityMissing.length - 1
  const identity: SectionState = identityMissing.length
    ? { state: "warning", detail: `${capitalize(identityMissing[0]!.label)}${others > 0 ? ` et ${others} autre${others > 1 ? "s" : ""} champ${others > 1 ? "s" : ""}` : ""} à renseigner` }
    : errors.birthDate || errors.matricule
      ? { state: "warning", detail: errors.birthDate ? "Date de naissance à corriger" : "Matricule à corriger" }
      : { state: "done", detail: "Complète" }
  // La section suivante ne passe à l'ambre qu'une fois la précédente complète : une seule alerte à la fois.
  const assignment: SectionState = errors.classId
    ? { state: identity.state === "done" ? "warning" : "idle", detail: "Classe visée à choisir" }
    : { state: "done", detail: assignmentLabel ?? "Complète" }
  const parentFilled = [form.parentName, form.parentPhone, form.parentEmail, form.parentName2, form.parentPhone2].some((value) => value.trim())
  const parentInvalid = Boolean(errors.parentName || errors.parentPhone || errors.parentEmail || errors.parentName2 || errors.parentPhone2)
  const parent: SectionState = parentInvalid
    ? { state: "warning", detail: "Contact à compléter ou corriger" }
    : parentFilled ? { state: "done", detail: form.parentName.trim() || form.parentName2.trim() || "Renseigné" } : { state: "idle", detail: "Facultatif" }
  return { identity, assignment, parent }
}
