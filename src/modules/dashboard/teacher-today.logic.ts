import type { ClassProgress } from "@/modules/academic/teacher-class-progress.logic"

export type TodoTone = "danger" | "warning" | "info"

export type TodoItem = {
  key: string
  tone: TodoTone
  title: string
  subtitle: string
  href: string
}

/** Délai accordé après la fin d'un cours pour faire l'appel (miroir de ROLLCALL_SUBMISSION_GRACE_AFTER_END_MS côté API). */
export const ROLLCALL_GRACE_MINUTES = 15

export type RollCallState = "upcoming" | "to-do" | "done" | "closed"

/**
 * État de l'appel d'un cours : « à faire » dès le début du cours et jusqu'à 15 min après sa fin,
 * « non fait » une fois ce délai passé (l'API refuse alors l'appel, on ne le propose plus).
 */
export function getRollCallState(
  schedule: { start_at: string; end_at: string },
  rollCallDone: boolean,
  now: Date,
): RollCallState {
  if (rollCallDone) return "done"
  if (now < new Date(schedule.start_at)) return "upcoming"
  const deadline = new Date(schedule.end_at).getTime() + ROLLCALL_GRACE_MINUTES * 60_000
  return now.getTime() > deadline ? "closed" : "to-do"
}

/** Heure limite de l'appel, au format HH:MM (fuseau Abidjan). */
export const rollCallDeadlineLabel = (schedule: { end_at: string }): string =>
  new Date(new Date(schedule.end_at).getTime() + ROLLCALL_GRACE_MINUTES * 60_000)
    .toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" })

type RollCallInput = { id: string; className: string; subjectName: string; state: RollCallState; deadline: string }

type ClaimInput = { id: string; classId: string; className: string; subjectName: string; studentName: string | null; gradingPeriodId: string }
type ConductInput = { classId: string; className: string; gradingPeriodId: string; gradingPeriodLabel: string; pendingCount: number }
type ClassInput = { classId: string; className: string; periodId: string; periodLabel: string; progress: ClassProgress | null; oldestPending?: { id: string } | null; dueMissing: number }

const notesUrl = (classId: string, periodId: string, extra = "") =>
  `/academic/notes?tab=evaluations&classId=${encodeURIComponent(classId)}&gradingPeriodId=${encodeURIComponent(periodId)}${extra}`

const plural = (count: number, one: string, many: string) => (count > 1 ? many : one)

/**
 * Ce que le professeur a à faire aujourd'hui, du plus urgent au moins urgent :
 * corrections demandées par la direction, avis de conduite, notes manquantes, moyennes à valider.
 */
export function buildTeacherTodo(input: { claims: ClaimInput[]; conduct: ConductInput[]; classes: ClassInput[]; rollCalls?: RollCallInput[] }): TodoItem[] {
  const rollCalls = (input.rollCalls ?? []).filter((item) => item.state === "to-do").map((item): TodoItem => ({
    key: `rollcall:${item.id}`,
    tone: "warning",
    title: `Appel à faire · ${item.className}`,
    subtitle: `${item.subjectName} · jusqu’à ${item.deadline}`,
    href: "/attendance",
  }))
  const claims = input.claims.map((claim): TodoItem => ({
    key: `claim:${claim.id}`,
    tone: "danger",
    title: `${claim.subjectName} · ${claim.className}`,
    subtitle: `${claim.studentName ?? "Toute la classe"} · vérifiez la note`,
    href: notesUrl(claim.classId, claim.gradingPeriodId, `&claimId=${encodeURIComponent(claim.id)}`),
  }))
  const conduct = input.conduct.filter((action) => action.pendingCount > 0).map((action): TodoItem => ({
    key: `conduct:${action.classId}:${action.gradingPeriodId}`,
    tone: "warning",
    title: `${action.pendingCount} avis de conduite · ${action.className}`,
    subtitle: `${action.gradingPeriodLabel} · à renseigner`,
    href: `/academic/notes?tab=conduite&classId=${encodeURIComponent(action.classId)}&gradingPeriodId=${encodeURIComponent(action.gradingPeriodId)}&filter=todo`,
  }))
  const missing: TodoItem[] = []
  const toValidate: TodoItem[] = []
  for (const item of input.classes) {
    const progress = item.progress
    if (!progress || !item.periodId) continue
    // Seulement les notes dues : celles d'un devoir à venir ne sont pas encore à saisir (audit UI du 06/12, §4).
    if (progress.state === "in-progress" && item.dueMissing > 0) {
      missing.push({
        key: `notes:${item.classId}`,
        tone: "warning",
        title: `${item.dueMissing} ${plural(item.dueMissing, "note manquante", "notes manquantes")} · ${item.className}`,
        subtitle: `${progress.subjectNames.join(", ")} · saisie à compléter`,
        href: notesUrl(item.classId, item.periodId, item.oldestPending ? `&evaluationId=${encodeURIComponent(item.oldestPending.id)}` : ""),
      })
    }
    if (progress.state === "to-validate") {
      toValidate.push({
        key: `validate:${item.classId}`,
        tone: "info",
        title: `Valider les moyennes · ${item.className}`,
        subtitle: `${progress.subjectNames.join(", ")} · ${item.periodLabel}`,
        href: `/academic/notes?tab=moyennes&classId=${encodeURIComponent(item.classId)}&gradingPeriodId=${encodeURIComponent(item.periodId)}`,
      })
    }
  }
  return [...claims, ...rollCalls, ...conduct, ...missing, ...toValidate]
}

/** « dans 25 min », « dans 1 h 05 » : délai avant le début d'un cours. */
export function formatStartsIn(start: Date, now: Date): string {
  const minutes = Math.max(1, Math.ceil((start.getTime() - now.getTime()) / 60_000))
  if (minutes < 60) return `dans ${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return `dans ${hours} h${rest > 0 ? ` ${String(rest).padStart(2, "0")}` : ""}`
}

export type CourseStatus = { label: string; tone: "success" | "danger" | "info" | "neutral" | "warning" }

export function getCourseStatus(
  schedule: { start_at: string; end_at: string; attendance_status?: "present" | "absent" | "late" | null },
  now: Date,
  nextId: string | null,
  id: string,
  rollCall: RollCallState = "upcoming",
  finished = false,
): CourseStatus {
  // Audit F2-U7-07 : même libellé que « Mon planning » pour un cours sans pointage (enregistrement système « absent »).
  if (schedule.attendance_status === "absent") return { label: "Non pointé", tone: "danger" }
  if (rollCall === "to-do" && now > new Date(schedule.end_at)) return { label: "Appel à faire", tone: "warning" }
  if (rollCall === "closed") return { label: "Appel non fait", tone: "neutral" }
  // Fin de cours enregistrée avant l'heure prévue : le cours est terminé.
  if (finished || now > new Date(schedule.end_at)) return { label: "Terminé", tone: "success" }
  if (now >= new Date(schedule.start_at)) return { label: "En cours", tone: "info" }
  return id === nextId ? { label: "Prochain", tone: "info" } : { label: "À venir", tone: "neutral" }
}
