import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import type { StudentItem } from "@/modules/students/students.api"
import type { EvaluationWithGrades } from "@/modules/academic/academic.api"

const upsertEvaluationGrade = vi.fn()
const deleteEvaluation = vi.fn()
const updateEvaluation = vi.fn()

vi.mock("@/modules/academic/academic.api", async () => {
  const actual = await vi.importActual<typeof import("@/modules/academic/academic.api")>("@/modules/academic/academic.api")
  return {
    ...actual,
    upsertEvaluationGrade: (...args: unknown[]) => upsertEvaluationGrade(...args),
    deleteEvaluation: (...args: unknown[]) => deleteEvaluation(...args),
    updateEvaluation: (...args: unknown[]) => updateEvaluation(...args),
  }
})

import { EvaluationGradesDialog, evaluationContextLabel } from "@/modules/academic/components/EvaluationGradesDialog"
import { gradeEntryCounts, gradeEntryState, isEvaluationEditable, parseGrade } from "@/modules/academic/grade-entry.logic"
import { businessToday } from "@/shared/lib/academic-calendar"

const shift = (days: number) => {
  const date = new Date(`${businessToday()}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
const frDate = (iso: string) => iso.split("-").reverse().join("/")

const student = (id: string, lastName: string, firstName: string, matricule: string | null): StudentItem => ({
  id, lastName, firstName, matricule, classId: "c1", className: "6ème A", birthDate: null,
  parentPhone: null, parentPhone2: null, isActive: true, createdAt: "2026-09-01",
})

const students = [student("s-awa", "Koné", "Awa", "MAT-001"), student("s-yao", "Yao", "Koffi", "MAT-002")]

const evaluation: EvaluationWithGrades = {
  id: "e1", label: "Devoir 1", type: "scheduled", coefficient: 2, subjectId: "sub1", subjectName: "Mathématiques",
  evaluationDate: shift(0), dayOfWeek: null, startTime: "", endTime: "", roomName: "",
  grades: [{ studentId: "s-awa", score: 12, maxScore: 20, comment: null }],
}

function renderDialog(overrides: Partial<{ readOnly: boolean; evaluation: EvaluationWithGrades }> = {}) {
  const onOpenChange = vi.fn()
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <EvaluationGradesDialog
        evaluation={overrides.evaluation ?? evaluation}
        classId="c1"
        gradingPeriodId="p1"
        students={students}
        readOnly={overrides.readOnly ?? false}
        onOpenChange={onOpenChange}
      />
    </QueryClientProvider>,
  )
  return { onOpenChange }
}

describe("grade-entry.logic", () => {
  it("compte les absents et dispensés comme saisis", () => {
    const counts = gradeEntryCounts(["a", "b", "c"], new Map([["a", "12"]]), {}, new Set(["b"]))
    expect(counts).toMatchObject({ total: 3, graded: 2, missing: 1 })
  })

  it("accepte la virgule et refuse une note hors barème", () => {
    expect(parseGrade("12,5", 20)).toBe(12.5)
    expect(parseGrade("20", 20)).toBe(20)
    expect(parseGrade("0", 20)).toBe(0)
    expect(parseGrade("20.25", 20)).toBeNull()
    expect(parseGrade("-1", 20)).toBeNull()
    expect(parseGrade("", 20)).toBeNull()
  })

  it("ne compte que les élèves confirmés de la classe", () => {
    const saved = new Map([["s-awa", "12"], ["eleve-parti", "9"]])
    expect(gradeEntryCounts(["s-awa", "s-yao"], saved, { "s-yao": "8", "s-awa": "12" }))
      .toEqual({ total: 2, graded: 1, missing: 1, dirty: 1 })
  })
})

describe("EvaluationGradesDialog", () => {
  beforeEach(() => {
    upsertEvaluationGrade.mockReset().mockResolvedValue({})
    deleteEvaluation.mockReset().mockResolvedValue({ deleted: true, deletedGrades: 1 })
    updateEvaluation.mockReset().mockResolvedValue({ evaluation: { id: "e1" } })
    window.localStorage.clear()
  })

  it("marque un élève absent sans note et le compte comme saisi", async () => {
    renderDialog()
    const menu = screen.getByRole("button", { name: "Absent ou dispensé : YAO Koffi" })
    fireEvent.keyDown(menu, { key: "Enter" })
    fireEvent.click(await screen.findByRole("menuitem", { name: "Absent" }))
    await waitFor(() => expect(upsertEvaluationGrade).toHaveBeenCalledWith("e1", { studentId: "s-yao", score: null, maxScore: 20, status: "absent" }))
  })

  it("affiche le statut enregistré, compte l'élève comme saisi et permet de le retirer", async () => {
    renderDialog({ evaluation: { ...evaluation, statuses: [{ studentId: "s-yao", status: "exempt" }] } })
    expect(screen.getByText("2 / 2 notes saisies")).toBeInTheDocument()
    expect(screen.getByText("Dispensé")).toBeInTheDocument()
    expect(screen.queryByRole("spinbutton", { name: "Note de YAO Koffi" })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Remettre YAO Koffi à saisir" }))
    await waitFor(() => expect(upsertEvaluationGrade).toHaveBeenCalledWith("e1", { studentId: "s-yao", score: null, maxScore: 20, status: null }))
  })

  it("garde la saisie en brouillon local et la reprend à la réouverture", () => {
    const first = renderDialog()
    fireEvent.change(screen.getByRole("spinbutton", { name: "Note de YAO Koffi" }), { target: { value: "9" } })
    expect(first).toBeDefined()
    cleanup()
    renderDialog()
    expect(screen.getByRole("spinbutton", { name: "Note de YAO Koffi" })).toHaveValue(9)
    expect(screen.getByText(/Brouillon repris/)).toBeInTheDocument()
  })

  it("efface le brouillon une fois les notes enregistrées", async () => {
    renderDialog()
    fireEvent.change(screen.getByRole("spinbutton", { name: "Note de YAO Koffi" }), { target: { value: "9" } })
    expect(window.localStorage.getItem("ivoiredu:grade-draft:school:anonymous:e1")).toContain("s-yao")
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer 1 note" }))
    await waitFor(() => expect(window.localStorage.getItem("ivoiredu:grade-draft:school:anonymous:e1")).toBeNull())
  })

  it("décrit l’évaluation sans séparateur vide quand elle n’a pas de créneau", () => {
    expect(evaluationContextLabel(evaluation)).toBe(`Mathématiques · ${frDate(shift(0))} · coef. 2`)
  })

  it("colore chaque élève comme l’appel et affiche le matricule", () => {
    renderDialog()
    expect(screen.getByText("1 / 2 notes saisies")).toBeInTheDocument()
    expect(screen.getByTestId("grade-row-s-awa")).toHaveAttribute("data-state", "graded")
    expect(screen.getByTestId("grade-row-s-yao")).toHaveAttribute("data-state", "missing")
    expect(screen.getByText("Matricule MAT-002")).toBeInTheDocument()

    fireEvent.change(screen.getByRole("spinbutton", { name: "Note de YAO Koffi" }), { target: { value: "9" } })
    expect(screen.getByTestId("grade-row-s-yao")).toHaveAttribute("data-state", "dirty")
    expect(screen.getByText("1 non enregistrée")).toBeInTheDocument()
  })

  it("filtre les élèves sans note", () => {
    renderDialog()
    expect(screen.getByRole("button", { name: "Tous · 2" })).toHaveAttribute("aria-pressed", "true")
    fireEvent.click(screen.getByRole("button", { name: "À saisir · 1" }))
    expect(screen.queryByTestId("grade-row-s-awa")).not.toBeInTheDocument()
    expect(screen.getByTestId("grade-row-s-yao")).toBeInTheDocument()
  })

  it("enregistre toutes les notes modifiées en un seul geste", async () => {
    renderDialog()
    fireEvent.change(screen.getByRole("spinbutton", { name: "Note de KONÉ Awa" }), { target: { value: "13.5" } })
    fireEvent.change(screen.getByRole("spinbutton", { name: "Note de YAO Koffi" }), { target: { value: "9" } })
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer 2 notes" }))

    await waitFor(() => expect(upsertEvaluationGrade).toHaveBeenCalledTimes(2))
    expect(upsertEvaluationGrade).toHaveBeenCalledWith("e1", { studentId: "s-awa", score: 13.5, maxScore: 20 })
    expect(upsertEvaluationGrade).toHaveBeenCalledWith("e1", { studentId: "s-yao", score: 9, maxScore: 20 })
  })

  it("enregistre la ligne avec Entrée puis passe à l’élève suivant", async () => {
    renderDialog()
    const awa = screen.getByRole("spinbutton", { name: "Note de KONÉ Awa" })
    fireEvent.change(awa, { target: { value: "15" } })
    fireEvent.keyDown(awa, { key: "Enter" })
    await waitFor(() => expect(upsertEvaluationGrade).toHaveBeenCalledWith("e1", { studentId: "s-awa", score: 15, maxScore: 20 }))
    expect(screen.getByRole("spinbutton", { name: "Note de YAO Koffi" })).toHaveFocus()
  })

  it("prévient avant de fermer avec des notes non enregistrées", async () => {
    const { onOpenChange } = renderDialog()
    fireEvent.change(screen.getByRole("spinbutton", { name: "Note de YAO Koffi" }), { target: { value: "9" } })
    fireEvent.click(screen.getByRole("button", { name: "Fermer la fenêtre" }))

    const alert = await screen.findByRole("alertdialog", { name: "Quitter sans enregistrer ?" })
    expect(onOpenChange).not.toHaveBeenCalled()
    fireEvent.click(within(alert).getByRole("button", { name: "Quitter sans enregistrer" }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("ferme directement quand rien n’est en attente", () => {
    const { onOpenChange } = renderDialog()
    fireEvent.click(screen.getByRole("button", { name: "Fermer la fenêtre" }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("supprime une évaluation après confirmation", async () => {
    const { onOpenChange } = renderDialog()
    fireEvent.click(screen.getByRole("button", { name: "Supprimer" }))
    const alert = await screen.findByRole("alertdialog", { name: "Supprimer « Devoir 1 » ?" })
    expect(within(alert).getByText(/ne sera plus prise en compte dans le calcul des moyennes/)).toBeInTheDocument()
    expect(within(alert).getByText(/1 note\(s\) déjà saisie\(s\) seront supprimées/)).toBeInTheDocument()
    expect(deleteEvaluation).not.toHaveBeenCalled()
    fireEvent.click(within(alert).getByRole("button", { name: "Supprimer l’évaluation" }))
    await waitFor(() => expect(deleteEvaluation).toHaveBeenCalledWith("e1"))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  it("n’envoie que les champs modifiés de l’évaluation", async () => {
    renderDialog()
    fireEvent.click(screen.getByRole("button", { name: "Modifier l’évaluation" }))
    const save = await screen.findByRole("button", { name: "Enregistrer les modifications" })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText("Coefficient de cette évaluation"), { target: { value: "3" } })
    expect(screen.getByText("Les moyennes des élèves déjà notés seront recalculées.")).toBeInTheDocument()
    fireEvent.click(save)
    await waitFor(() => expect(updateEvaluation).toHaveBeenCalledWith("e1", { coefficient: 3 }))
  })

  it("reste en lecture seule après validation de la matière", () => {
    renderDialog({ readOnly: true })
    expect(screen.getByRole("spinbutton", { name: "Note de KONÉ Awa" })).toBeDisabled()
    expect(screen.queryByRole("button", { name: "Supprimer" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Modifier l’évaluation" })).not.toBeInTheDocument()
  })

  it("ne permet plus que la suppression plus de 24 h après l’évaluation", () => {
    renderDialog({ evaluation: { ...evaluation, evaluationDate: shift(-2) } })
    expect(screen.queryByRole("button", { name: "Modifier l’évaluation" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Supprimer" })).toBeInTheDocument()
    expect(screen.getByText(/seule la suppression reste possible/)).toBeInTheDocument()
    expect(screen.getByRole("spinbutton", { name: "Note de KONÉ Awa" })).toBeEnabled()
  })

  it("n’ouvre la saisie des notes qu’à partir du jour de l’évaluation", () => {
    renderDialog({ evaluation: { ...evaluation, grades: [], evaluationDate: shift(3) } })
    expect(screen.getByText(`La saisie des notes ouvre après le devoir, le ${frDate(shift(3))}.`)).toBeInTheDocument()
    expect(screen.queryByRole("spinbutton", { name: "Note de KONÉ Awa" })).toBeDisabled()
    expect(screen.queryByRole("button", { name: /Enregistrer/ })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Modifier l’évaluation" })).toBeInTheDocument()
  })

  it("reste fermée le jour même tant que le cours n’est pas terminé, avec l’heure d’ouverture", () => {
    renderDialog({ evaluation: { ...evaluation, grades: [], evaluationDate: shift(0), gradeEntry: { state: "upcoming", opensAt: "10:00" } } })
    expect(screen.getByText(`La saisie des notes ouvre après le devoir, le ${frDate(shift(0))} à partir de 10:00.`)).toBeInTheDocument()
    expect(screen.getByRole("spinbutton", { name: "Note de KONÉ Awa" })).toBeDisabled()
  })

  it("propose de reprogrammer un devoir qui n’a pas eu lieu, même plus de 24 h après", () => {
    renderDialog({ evaluation: { ...evaluation, grades: [], evaluationDate: shift(-5), gradeEntry: { state: "not_held", opensAt: null }, editable: true } })
    expect(screen.getByText(/Votre présence à ce cours n’est pas confirmée/)).toBeInTheDocument()
    expect(screen.getByRole("spinbutton", { name: "Note de KONÉ Awa" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Modifier l’évaluation" })).toBeInTheDocument()
  })
})

describe("règles de dates d’une évaluation", () => {
  it("se corrige jusqu’au lendemain de sa date", () => {
    expect(isEvaluationEditable("2026-10-19", "2026-10-20")).toBe(true)
    expect(isEvaluationEditable("2026-10-19", "2026-10-21")).toBe(false)
  })

  it("suit l’état du serveur, et à défaut la date", () => {
    expect(gradeEntryState({ evaluationDate: "2026-10-20" }, "2026-10-20")).toBe("open")
    expect(gradeEntryState({ evaluationDate: "2026-10-21" }, "2026-10-20")).toBe("upcoming")
    expect(gradeEntryState({ evaluationDate: "2026-10-20", gradeEntry: { state: "upcoming", opensAt: "10:00" } }, "2026-10-20")).toBe("upcoming")
  })
})
