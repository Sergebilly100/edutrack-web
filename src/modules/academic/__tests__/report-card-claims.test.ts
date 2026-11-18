import { describe, expect, it } from "vitest"

import type { ReportCardClaimTimelineEntry } from "../academic.api"
import { claimQueue, claimStage, claimSteps, describeTimeline, describeTimelineEntry, teacherClaimStatusLabel } from "../report-card-claims"

const entry = (operation: string, values: Partial<ReportCardClaimTimelineEntry> = {}): ReportCardClaimTimelineEntry => ({
  id: operation, operation, created_at: "2026-11-18T10:00:00Z", actor_name: "KONÉ Awa",
  student_name: null, evaluation_label: null, old_value: null, new_value: null, ...values,
})

describe("étapes d’une réclamation de bulletin", () => {
  it("traduit chaque statut en action attendue et en file", () => {
    expect(claimStage({ status: "open", phase: "before" })).toBe("to_decide")
    expect(claimStage({ status: "pending_exceptional_authorization", phase: "published" })).toBe("to_authorize")
    expect(claimStage({ status: "approved", phase: "before" })).toBe("with_teacher")
    expect(claimStage({ status: "corrected", phase: "before" })).toBe("to_close")
    expect(claimStage({ status: "corrected", phase: "before", closed_at: "2026-11-18T10:00:00Z" })).toBe("done")
    expect(claimStage({ status: "corrected", phase: "published" })).toBe("to_regenerate")
    expect(claimStage({ status: "regenerated", phase: "generated" })).toBe("to_publish")
    expect(claimStage({ status: "republished", phase: "published" })).toBe("done")
    expect(claimStage({ status: "refused", phase: "before" })).toBe("closed")
    expect(claimStage({ status: "cancelled", phase: "before" })).toBe("closed")
    expect(claimQueue({ status: "approved", phase: "before" })).toBe("teacher")
    expect(claimQueue({ status: "corrected", phase: "published" })).toBe("action")
    expect(claimQueue({ status: "corrected", phase: "before" })).toBe("action")
    expect(claimQueue({ status: "corrected", phase: "before", closed_at: "2026-11-18T10:00:00Z" })).toBe("done")
    expect(claimQueue({ status: "cancelled", phase: "before" })).toBe("done")
  })

  it("montre 4 étapes avant génération et 5 après, avec l’étape en cours", () => {
    expect(claimSteps({ status: "approved", phase: "before" })).toEqual([
      { label: "Signalée", state: "done" },
      { label: "Chez le professeur", state: "current" },
      { label: "Corrigée", state: "todo" },
      { label: "Clôturée", state: "todo" },
    ])
    expect(claimSteps({ status: "corrected", phase: "before" }).map((step) => step.state)).toEqual(["done", "done", "done", "current"])
    expect(claimSteps({ status: "corrected", phase: "before", closed_at: "2026-11-18T10:00:00Z" }).every((step) => step.state === "done")).toBe(true)
    expect(claimSteps({ status: "regenerated", phase: "published" }).map((step) => step.state))
      .toEqual(["done", "done", "done", "done", "current"])
  })
})

describe("état d’une réclamation vu par le professeur", () => {
  it("n’annonce plus « en traitement » après sa réponse", () => {
    expect(teacherClaimStatusLabel("approved")).toContain("correction demandée");
    expect(teacherClaimStatusLabel("corrected")).toBe("votre réponse est envoyée à la direction")
    expect(teacherClaimStatusLabel("regenerated")).toContain("bulletins régénérés")
    expect(Object.values(["approved", "corrected", "regenerated", "open"].map(teacherClaimStatusLabel)).join(" ")).not.toContain("en traitement")
  })
})

describe("historique lisible", () => {
  it("décrit une note modifiée sans identifiant ni JSON", () => {
    expect(describeTimelineEntry(entry("grade_updated", {
      student_name: "KOUAMÉ Serge", evaluation_label: "Devoir 1",
      old_value: { score: 8, maxScore: 20, comment: null }, new_value: { score: 18.5, maxScore: 20, comment: "Erreur de saisie" },
    }))).toMatchObject({ title: "Note modifiée", detail: "KOUAMÉ Serge · Devoir 1 : 8/20 → 18,5/20 « Erreur de saisie »", actor: "KONÉ Awa" })
  })

  it("distingue une note revue sans changement", () => {
    expect(describeTimelineEntry(entry("grade_updated", {
      student_name: "KOUAMÉ Serge", evaluation_label: "Devoir 1",
      old_value: { score: 8, maxScore: 20 }, new_value: { score: 8, maxScore: 20 },
    }))).toMatchObject({ title: "Note revue", detail: "KOUAMÉ Serge · Devoir 1 : 8/20 (inchangée)" })
  })

  it("décrit la clôture", () => {
    expect(describeTimelineEntry(entry("claim_closed"))).toMatchObject({ title: "Réclamation clôturée", tone: "success" })
  })

  it("résume la réponse du professeur et masque les étapes internes", () => {
    const items = describeTimeline([
      entry("claim_created", { new_value: { reason: "Note de 8 au lieu de 18" } }),
      entry("averages_recalculated", { new_value: [{ average: 12 }] }),
      entry("teacher_responded", { new_value: { outcome: "grade_maintained", comment: "Copie revue." } }),
      entry("claim_corrected"),
      entry("unknown_operation"),
    ])
    expect(items.map((item) => item.title)).toEqual(["Réclamation signalée", "Note maintenue par le professeur"])
    expect(items[0]!.detail).toBe("Note de 8 au lieu de 18")
    expect(items[1]!.detail).toBe("Copie revue.")
    expect(JSON.stringify(items)).not.toMatch(/averages_|claim_corrected/)
  })

  it("affiche les points d’un bonus / malus signés", () => {
    expect(describeTimelineEntry(entry("adjustment_created", { student_name: "KOUAMÉ Serge", new_value: { points: -1.5 } })))
      .toMatchObject({ title: "Bonus / malus", detail: "KOUAMÉ Serge : -1,5 pts" })
  })
})
