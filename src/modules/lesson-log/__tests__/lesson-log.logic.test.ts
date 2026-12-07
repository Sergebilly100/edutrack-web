import { beforeEach, describe, expect, it } from "vitest"

import { clearLessonLogDraft, loadLessonLogDraft, persistLessonLogDraft } from "../lesson-log-draft"
import { dictationBlocker, dictationErrorMessage, directionBadge, hasManySessions, summarizeTeacherSessions, formatDayHeading, groupByDay, groupSessionsByTeacher, parseSessionKey, relativeDueLabel, sessionKeyOf, sessionSteps, spontaneousGradeLabel, teacherEntryBadge, teacherLessonLogAlert } from "../lesson-log.logic"
import type { LessonLogSession } from "../lesson-log.api"

const session = (overrides: Partial<LessonLogSession> = {}): LessonLogSession => ({
  scheduleId: "s1", sessionDate: "2026-11-23", teacherId: "t1", teacherName: "Koffi N’Guessan", classId: "c1", className: "4ème A",
  levelId: "l1", subjectId: "m1", subjectName: "Mathématiques", startTime: "07:30", endTime: "08:30", roomName: "Salle 2",
  checkedInAt: null, status: "late", daysSinceSession: 4, lastReminderAt: null, entry: null, ...overrides,
})

describe("cahier de textes — présentation", () => {
  it("badge direction : retard en jours, correction demandée, modifiée", () => {
    expect(directionBadge(session())).toEqual({ label: "En retard · 4 j", tone: "danger" })
    expect(directionBadge(session({ status: "to_write", daysSinceSession: 0 }))).toEqual({ label: "À rédiger", tone: "warning" })
    const entry = { id: "e1", status: "submitted" as const, content: "x", homework: null, attachmentCount: 0, correctionRequested: true, correctionComment: "c", modifiedAfterPublication: false, publishedAt: null, submittedAt: null }
    expect(directionBadge(session({ status: "to_validate", entry })).label).toBe("Correction demandée")
    expect(directionBadge(session({ status: "published", entry: { ...entry, status: "published", correctionRequested: false, modifiedAfterPublication: true } })).label).toBe("Modifiée")
  })

  it("badge professeur : en attente de validation (ambre), publiée (bleu)", () => {
    expect(teacherEntryBadge("submitted", false)).toEqual({ label: "En attente de validation", tone: "warning" })
    expect(teacherEntryBadge("published", false)).toEqual({ label: "Publiée", tone: "published" })
    expect(teacherEntryBadge("published", true).label).toBe("Correction demandée")
  })

  it("dates : titre de jour, échéance relative, regroupement par jour (récent d'abord)", () => {
    expect(formatDayHeading("2026-11-26")).toBe("Jeudi 26 novembre")
    expect(relativeDueLabel("2026-11-30", "2026-11-27")).toBe("dans 3 jours")
    expect(relativeDueLabel("2026-11-28", "2026-11-27")).toBe("demain")
    expect(groupByDay([session({ sessionDate: "2026-11-23" }), session({ sessionDate: "2026-11-25" }), session({ sessionDate: "2026-11-23", scheduleId: "s2" })])
      .map((group) => [group.date, group.items.length])).toEqual([["2026-11-25", 1], ["2026-11-23", 2]])
  })

  it("sélection mémorisée dans l'URL et regroupement des rappels par professeur", () => {
    expect(parseSessionKey(sessionKeyOf(session()))).toEqual({ scheduleId: "s1", sessionDate: "2026-11-23" })
    expect(parseSessionKey("nimporte")).toBeNull()
    const groups = groupSessionsByTeacher([session(), session({ scheduleId: "s2" }), session({ teacherId: "t2", teacherName: "Aminata Traoré" })])
    expect(groups.map((group) => [group.teacherName, group.sessions.length])).toEqual([["Koffi N’Guessan", 2], ["Aminata Traoré", 1]])
  })
})

describe("cahier de textes — rappels nombreux", () => {
  const many = ["2026-09-21", "2026-09-22", "2026-09-23", "2026-09-29"].map((sessionDate, index) =>
    session({ scheduleId: `s${index}`, sessionDate, className: index % 2 ? "4ème A" : "3ème A", subjectName: "Histoire-Géographie" }))

  it("jusqu'à 3 séances : détail ; au-delà : nombre, matières, classes et période", () => {
    expect(summarizeTeacherSessions(many.slice(0, 1))).toBe("Histoire-Géographie · 3ème A (lun. 21 sept.)")
    expect(summarizeTeacherSessions(many)).toBe("4 séances · Histoire-Géographie · 3ème A, 4ème A · du lun. 21 sept. au mar. 29 sept.")
  })

  it("propose le message général au-delà de 3 séances par professeur ou de 10 au total", () => {
    expect(hasManySessions(many.slice(0, 3))).toBe(false)
    expect(hasManySessions(many)).toBe(true)
    expect(hasManySessions(Array.from({ length: 11 }, (_, index) => session({ teacherId: `t${index}` })))).toBe(true)
  })
})

describe("cahier de textes — brouillon local", () => {
  beforeEach(() => window.localStorage.clear())
  const key = { scheduleId: "s1", sessionDate: "2026-11-23" }
  const draft = { content: "Fractions", hasHomework: true, homeworkType: "exercises" as const, homeworkDescription: "Ex. 8", dueDate: "2026-11-30", alsoFor: [], savedAt: 1 }

  it("propre au compte connecté : un autre professeur ne le voit pas", () => {
    persistLessonLogDraft("prof-A", key, draft)
    expect(loadLessonLogDraft("prof-A", key)?.content).toBe("Fractions")
    expect(loadLessonLogDraft("prof-B", key)).toBeNull()
    clearLessonLogDraft("prof-A", key)
    expect(loadLessonLogDraft("prof-A", key)).toBeNull()
  })

  it("ignore un brouillon corrompu", () => {
    window.localStorage.setItem("ivoiredu:lesson-log-draft:prof-A:s1:2026-11-23", "{pas du json")
    expect(loadLessonLogDraft("prof-A", key)).toBeNull()
  })
})

describe("cahier de textes — dictée vocale", () => {
  it("bloque hors https puis hors ligne, sinon laisse démarrer", () => {
    expect(dictationBlocker({ secureContext: false, online: true })).toMatch(/https/)
    expect(dictationBlocker({ secureContext: true, online: false })).toMatch(/internet/)
    expect(dictationBlocker({ secureContext: true, online: true })).toBeNull()
  })

  it("traduit chaque code d'erreur ; « aborted » reste silencieux", () => {
    expect(dictationErrorMessage("aborted")).toBeNull()
    expect(dictationErrorMessage("not-allowed")).toMatch(/micro est bloqué/)
    expect(dictationErrorMessage("service-not-allowed")).toMatch(/micro est bloqué/)
    expect(dictationErrorMessage("no-speech")).toMatch(/Aucune parole/)
    expect(dictationErrorMessage("audio-capture")).toMatch(/Aucun micro/)
    expect(dictationErrorMessage("network")).toMatch(/internet/)
    expect(dictationErrorMessage(undefined)).toMatch(/Réessayez/)
  })
})

describe("cahier de textes — étapes, notes spontanées, alerte professeur", () => {
  const steps = (overrides: Partial<{ held: boolean; reminderSent: boolean; written: boolean; published: boolean }>) =>
    sessionSteps({ held: true, reminderSent: false, written: false, published: false, ...overrides }).map((step) => step.label)

  it("« Rappel envoyé » : montré s'il a eu lieu ou tant que la séance n'est pas rédigée, jamais vide sinon", () => {
    expect(steps({})).toEqual(["Séance tenue", "Rappel envoyé", "Rédigée", "Publiée"])
    expect(steps({ written: true })).toEqual(["Séance tenue", "Rédigée", "Publiée"])
    expect(steps({ written: true, published: true })).toEqual(["Séance tenue", "Rédigée", "Publiée"])
    expect(steps({ written: true, reminderSent: true })).toEqual(["Séance tenue", "Rappel envoyé", "Rédigée", "Publiée"])
  })

  it("note spontanée lisible : note sur 20, bonus, malus", () => {
    expect(spontaneousGradeLabel({ kind: "grade", score: 12.5, maxScore: 20, points: null })).toBe("12,5/20")
    expect(spontaneousGradeLabel({ kind: "bonus", score: null, maxScore: null, points: 1 })).toBe("+1 pt")
    expect(spontaneousGradeLabel({ kind: "bonus", score: null, maxScore: null, points: -2 })).toBe("−2 pts")
  })

  it("alerte professeur : rien quand tout est à jour, mention des corrections demandées", () => {
    expect(teacherLessonLogAlert({ toWrite: 0, late: 0, corrections: 0 })).toBeNull()
    expect(teacherLessonLogAlert({ toWrite: 0, late: 0 })).toBeNull()
    expect(teacherLessonLogAlert({ toWrite: 2, late: 0 })).toEqual({ label: "2 à rédiger", tone: "warning" })
    expect(teacherLessonLogAlert({ toWrite: 2, late: 1 })).toEqual({ label: "2 à rédiger", tone: "danger" })
    expect(teacherLessonLogAlert({ toWrite: 0, late: 0, corrections: 1 })).toEqual({ label: "1 correction demandée", tone: "danger" })
    expect(teacherLessonLogAlert({ toWrite: 1, late: 0, corrections: 3 })?.label).toBe("1 à rédiger · 3 corrections demandées")
  })
})
