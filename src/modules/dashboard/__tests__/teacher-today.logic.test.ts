import { describe, expect, it } from "vitest"

import type { ClassProgress } from "@/modules/academic/teacher-class-progress.logic"
import { buildTeacherTodo, formatStartsIn, getCourseStatus, getRollCallState, rollCallDeadlineLabel } from "../teacher-today.logic"

const DEFAULT_MISSING = 2
const progress = (overrides: Partial<ClassProgress>): ClassProgress => ({
  state: "in-progress", entered: 22, expected: 24, missing: 2, percent: 92, subjectNames: ["Anglais"], ...overrides,
})

describe("buildTeacherTodo", () => {
  it("classe les corrections avant la conduite, les notes manquantes puis les validations", () => {
    const todo = buildTeacherTodo({
      claims: [{ id: "c1", classId: "k1", className: "3ème A", subjectName: "Anglais", studentName: null, gradingPeriodId: "p1" }],
      conduct: [{ classId: "k2", className: "4ème A", gradingPeriodId: "p1", gradingPeriodLabel: "Trimestre 3", pendingCount: 3 }],
      classes: [
        { classId: "k3", className: "6ème A", periodId: "p1", periodLabel: "Trimestre 3", progress: progress({ state: "to-validate", missing: 0 }), dueMissing: 0 },
        { classId: "k1", className: "3ème A", periodId: "p1", periodLabel: "Trimestre 3", progress: progress({}), dueMissing: DEFAULT_MISSING },
      ],
    })
    expect(todo.map((item) => item.tone)).toEqual(["danger", "warning", "warning", "info"])
    expect(todo[0]).toMatchObject({ title: "Anglais · 3ème A", subtitle: "Toute la classe · vérifiez la note" })
    expect(todo[0]!.href).toBe("/academic/notes?tab=evaluations&classId=k1&gradingPeriodId=p1&claimId=c1")
    expect(todo[2]).toMatchObject({ title: "2 notes manquantes · 3ème A" })
    expect(todo[3]).toMatchObject({ title: "Valider les moyennes · 6ème A", subtitle: "Anglais · Trimestre 3" })
  })

  it("n'ajoute rien pour une classe validée ou non chargée", () => {
    const todo = buildTeacherTodo({
      claims: [], conduct: [{ classId: "k", className: "A", gradingPeriodId: "p", gradingPeriodLabel: "T1", pendingCount: 0 }],
      classes: [
        { classId: "k1", className: "A", periodId: "p", periodLabel: "T1", progress: progress({ state: "validated", missing: 0 }), dueMissing: 0 },
        { classId: "k2", className: "B", periodId: "p", periodLabel: "T1", progress: null, dueMissing: 0 },
      ],
    })
    expect(todo).toEqual([])
  })

  it("accorde au singulier", () => {
    const [item] = buildTeacherTodo({ claims: [], conduct: [], classes: [{ classId: "k", className: "A", periodId: "p", periodLabel: "T1", progress: progress({ missing: 1 }), dueMissing: 1 }] })
    expect(item!.title).toBe("1 note manquante · A")
  })
})

describe("formatStartsIn", () => {
  const now = new Date("2026-11-18T10:20:00.000Z")
  it("exprime les délais courts en minutes", () => {
    expect(formatStartsIn(new Date("2026-11-18T10:45:00.000Z"), now)).toBe("dans 25 min")
  })
  it("passe en heures au-delà d'une heure", () => {
    expect(formatStartsIn(new Date("2026-11-18T11:25:00.000Z"), now)).toBe("dans 1 h 05")
    expect(formatStartsIn(new Date("2026-11-18T12:20:00.000Z"), now)).toBe("dans 2 h")
  })
})

describe("getCourseStatus", () => {
  const now = new Date("2026-11-18T10:00:00.000Z")
  const slot = (start: string, end: string, attendance_status?: "absent") => ({ start_at: start, end_at: end, attendance_status })
  it("distingue terminé, absent, en cours, prochain et à venir", () => {
    expect(getCourseStatus(slot("2026-11-18T08:00:00Z", "2026-11-18T09:00:00Z"), now, null, "a").label).toBe("Terminé")
    expect(getCourseStatus(slot("2026-11-18T08:00:00Z", "2026-11-18T09:00:00Z", "absent"), now, null, "a").label).toBe("Non pointé")
    expect(getCourseStatus(slot("2026-11-18T09:30:00Z", "2026-11-18T10:30:00Z"), now, null, "a").label).toBe("En cours")
    expect(getCourseStatus(slot("2026-11-18T11:00:00Z", "2026-11-18T12:00:00Z"), now, "a", "a").label).toBe("Prochain")
    expect(getCourseStatus(slot("2026-11-18T13:00:00Z", "2026-11-18T14:00:00Z"), now, "a", "b").label).toBe("À venir")
  })

  it("affiche « Terminé » pour un cours terminé avant l'heure de fin prévue", () => {
    expect(getCourseStatus(slot("2026-11-18T09:30:00Z", "2026-11-18T10:30:00Z"), now, null, "a", "done", true).label).toBe("Terminé")
  })
})

describe("getRollCallState", () => {
  const course = { start_at: "2026-11-18T08:00:00.000Z", end_at: "2026-11-18T09:00:00.000Z" }
  it("suit le cycle avant, pendant, après le délai de 15 min", () => {
    expect(getRollCallState(course, false, new Date("2026-11-18T07:30:00.000Z"))).toBe("upcoming")
    expect(getRollCallState(course, false, new Date("2026-11-18T08:30:00.000Z"))).toBe("to-do")
    expect(getRollCallState(course, false, new Date("2026-11-18T09:15:00.000Z"))).toBe("to-do")
    expect(getRollCallState(course, false, new Date("2026-11-18T09:16:00.000Z"))).toBe("closed")
  })
  it("reste fait une fois l'appel enregistré, même hors délai", () => {
    expect(getRollCallState(course, true, new Date("2026-11-18T12:00:00.000Z"))).toBe("done")
  })
  it("n'affiche l'heure limite qu'avec 15 min de grâce", () => {
    expect(rollCallDeadlineLabel(course)).toBe("09:15")
  })
  it("ne propose l'appel dans À faire que pendant le délai", () => {
    const base = { claims: [], conduct: [], classes: [] }
    const item = (state: "to-do" | "closed") => ({ id: "s1", className: "6e A", subjectName: "Maths", state, deadline: "09:15" })
    expect(buildTeacherTodo({ ...base, rollCalls: [item("to-do")] })[0]?.title).toBe("Appel à faire · 6e A")
    expect(buildTeacherTodo({ ...base, rollCalls: [item("closed")] })).toEqual([])
  })
})

describe("liens de la liste À faire", () => {
  it("ouvre la conduite déjà filtrée sur « À renseigner »", () => {
    const [item] = buildTeacherTodo({ claims: [], classes: [], conduct: [{ classId: "c1", className: "6e A", gradingPeriodId: "p1", gradingPeriodLabel: "T1", pendingCount: 3 }] })
    expect(item?.href).toContain("tab=conduite")
    expect(item?.href).toContain("&filter=todo")
  })
  it("ouvre la saisie du devoir le plus en retard", () => {
    const [item] = buildTeacherTodo({ claims: [], conduct: [], classes: [{ classId: "c1", className: "6e A", periodId: "p1", periodLabel: "T1", progress: progress({}), oldestPending: { id: "ev9" }, dueMissing: DEFAULT_MISSING }] })
    expect(item?.href).toContain("&evaluationId=ev9")
  })
})

// Audit UI du 06/12 (§4) : un devoir à venir n'est pas une note manquante à saisir.
describe("notes manquantes dues", () => {
  it("n'affiche rien quand seules les notes d'un devoir à venir manquent", () => {
    const todo = buildTeacherTodo({ claims: [], conduct: [], classes: [{ classId: "k", className: "3ème A", periodId: "p", periodLabel: "T1", progress: progress({ missing: 24 }), dueMissing: 0 }] })
    expect(todo).toEqual([])
  })
})
