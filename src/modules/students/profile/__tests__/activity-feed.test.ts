import { describe, expect, it } from "vitest"

import { ACTIVITY_PREVIEW_COUNT, activityMonths, buildActivityFeed, buildTodoItems, filterDossierEventsForYear, limitActivityItems } from "@/modules/students/profile/activity-feed"
import type { StudentAbsenceRecord, StudentDossierEvent } from "@/modules/students/students.api"

const absence = (overrides: Partial<StudentAbsenceRecord>): StudentAbsenceRecord => ({
  id: "a1", date: "2026-10-12", subject: "Mathématique", teacherName: "Koné", className: "3ème A",
  startTime: "08:00:00", endTime: "09:00:00", status: "absent", excuseReason: null,
  smsPhone1: { phone: null, status: "not_sent", sentAt: null }, smsPhone2: { phone: null, status: "not_sent", sentAt: null },
  ...overrides,
})

describe("buildActivityFeed", () => {
  it("décrit une absence avec créneau, professeur, salle et badge Absent", () => {
    const [item] = buildActivityFeed({
      dossierEvents: [], absences: [absence({})], roomByAbsenceId: new Map([["a1", "3A"]]), canDownloadReceipt: false,
    })
    expect(item.title).toBe("Absence · Mathématique")
    expect(item.subtitle).toContain("08:00 – 09:00")
    expect(item.subtitle).toContain("Prof. Koné")
    expect(item.subtitle).toContain("Salle 3A")
    expect(item.badge).toEqual({ tone: "danger", label: "Absent" })
    expect(item.category).toBe("absences")
  })

  it("décrit une absence justifiée avec son motif", () => {
    const [item] = buildActivityFeed({
      dossierEvents: [], absences: [absence({ id: "a2", status: "excused", subject: "Anglais", excuseReason: "raison familiale" })], canDownloadReceipt: false,
    })
    expect(item.title).toBe("Absence justifiée · Anglais")
    expect(item.subtitle).toContain("Motif : raison familiale")
    expect(item.badge).toEqual({ tone: "success", label: "Justifié" })
  })

  it("rend un paiement lisible avec un lien Reçu seulement s’il est permis", () => {
    const payment = {
      id: "p1", studentId: "s", schoolYearId: "y", amount: 100_000, method: "mobile_money" as const, source: "cashier_manual" as const,
      status: "confirmed" as const, providerReference: "DEMO-71-2", schoolReceiptReference: null, receiptNumber: "R-1",
      cancelledAt: null, cancellationReason: null, paymentDate: "2026-06-21", paidAt: null, createdAt: "2026-06-21T10:00:00Z",
    }
    const withReceipt = buildActivityFeed({ dossierEvents: [], absences: [], payments: [payment], canDownloadReceipt: true })[0]
    expect(withReceipt.title).toMatch(/^Paiement confirmé · 100\s000 FCFA$/)
    expect(withReceipt.subtitle).toBe("Mobile Money · réf. DEMO-71-2")
    expect(withReceipt.action).toEqual({ type: "receipt", paymentId: "p1" })
    expect(buildActivityFeed({ dossierEvents: [], absences: [], payments: [payment], canDownloadReceipt: false })[0].action).toBeNull()
  })

  it("n’affiche pas deux fois un paiement quand la liste des paiements est disponible", () => {
    const feed = buildActivityFeed({
      dossierEvents: [{ type: "payment", date: "2026-06-21", label: "Paiement 100000 FCFA", detail: "mobile_money", schoolYearId: "y" }],
      absences: [], payments: [], canDownloadReceipt: true,
    })
    expect(feed).toHaveLength(0)
  })

  it("retombe sur l’événement du dossier sans accès aux paiements, et trie du plus récent au plus ancien", () => {
    const feed = buildActivityFeed({
      dossierEvents: [
        { type: "enrollment", date: "2026-03-12", label: "Inscription · 2026", detail: null, schoolYearId: "y" },
        { type: "payment", date: "2026-06-21", label: "Paiement 100000 FCFA", detail: null, schoolYearId: "y" },
      ],
      absences: [absence({})], canDownloadReceipt: false,
    })
    expect(feed.map((item) => item.kind)).toEqual(["absence", "payment", "enrollment"])
  })
})

describe("buildTodoItems", () => {
  it("ne liste que ce qui demande une action", () => {
    expect(buildTodoItems({ overdueAmount: null, unexcusedAbsences: [], missingDocuments: [] })).toEqual([])
    expect(buildTodoItems({ overdueAmount: 0, unexcusedAbsences: [], missingDocuments: [] })).toEqual([])
  })

  it("liste solde en retard, absence non justifiée et pièce manquante avec l’onglet à ouvrir", () => {
    const todos = buildTodoItems({ overdueAmount: 100_000, unexcusedAbsences: [absence({})], missingDocuments: ["Extrait de naissance"] })
    expect(todos.map((todo) => todo.tab)).toEqual(["payments", "absences", "documents"])
    expect(todos[0].title).toMatch(/100\s000 FCFA/)
    expect(todos[2]).toMatchObject({ title: "Extrait de naissance", detail: "Pièce obligatoire manquante" })
  })

  it("regroupe les absences au-delà de trois", () => {
    const many = Array.from({ length: 5 }, (_, index) => absence({ id: `a${index}`, date: `2026-10-0${index + 1}` }))
    const todos = buildTodoItems({ overdueAmount: null, unexcusedAbsences: many, missingDocuments: [] })
    expect(todos).toHaveLength(4)
    expect(todos[3].title).toBe("2 autres absences non justifiées")
  })
})

describe("filterDossierEventsForYear", () => {
  const events: StudentDossierEvent[] = [
    { type: "enrollment", date: "2026-09-10", label: "Inscription · 2026-2027", detail: null, schoolYearId: "y-2026" },
    { type: "enrollment", date: "2025-09-10", label: "Inscription · 2025-2026", detail: null, schoolYearId: "y-2025" },
    { type: "document", date: "2026-10-02", label: "Acte de naissance", detail: "fourni", schoolYearId: null },
    { type: "document", date: "2025-11-20", label: "Certificat médical", detail: "fourni", schoolYearId: null },
  ]

  it("garde les pièces du dossier (sans année) dans le profil de l’année en cours", () => {
    const kept = filterDossierEventsForYear(events, "y-2026", null)
    expect(kept.map((event) => event.label)).toEqual(["Inscription · 2026-2027", "Acte de naissance", "Certificat médical"])
  })

  it("n’affiche, pour une année archivée, que les pièces datées dans cette année", () => {
    const kept = filterDossierEventsForYear(events, "y-2025", { from: "2025-09-01", to: "2026-06-30" })
    expect(kept.map((event) => event.label)).toEqual(["Inscription · 2025-2026", "Certificat médical"])
  })

  it("ne mélange pas les événements rattachés à une autre année et garde tout sans année affichée", () => {
    expect(filterDossierEventsForYear(events, "y-2026", null).some((event) => event.schoolYearId === "y-2025")).toBe(false)
    expect(filterDossierEventsForYear(events, undefined, null)).toHaveLength(4)
  })

  it("range les pièces dans la catégorie Dossier du fil", () => {
    const feed = buildActivityFeed({ dossierEvents: filterDossierEventsForYear(events, "y-2026", null), absences: [], canDownloadReceipt: false })
    expect(feed.filter((item) => item.category === "documents").map((item) => item.title)).toEqual(["Acte de naissance", "Certificat médical"])
  })
})

describe("limitActivityItems", () => {
  const items = Array.from({ length: 20 }, (_, index) => ({ id: index }))

  it("garde les plus récents d'abord et compte le reste", () => {
    const result = limitActivityItems(items, false)
    expect(result.visible).toEqual(items.slice(0, ACTIVITY_PREVIEW_COUNT))
    expect(result.hiddenCount).toBe(20 - ACTIVITY_PREVIEW_COUNT)
  })

  it("affiche tout avec showAll", () => {
    expect(limitActivityItems(items, true)).toEqual({ visible: items, hiddenCount: 0 })
  })

  it("ne masque rien sous la limite", () => {
    expect(limitActivityItems(items.slice(0, 3), false).hiddenCount).toBe(0)
  })
})

describe("activityMonths", () => {
  it("liste les mois distincts, du plus récent au plus ancien", () => {
    expect(activityMonths([{ date: "2026-10-12" }, { date: "2026-09-01" }, { date: "2026-10-30" }, { date: "2027-01-05" }]))
      .toEqual(["2027-01", "2026-10", "2026-09"])
  })

  it("renvoie une liste vide sans activité", () => {
    expect(activityMonths([])).toEqual([])
  })
})
