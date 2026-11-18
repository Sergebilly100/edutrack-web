import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { SpontaneousNotesPanel } from "@/modules/academic/components/SpontaneousNotesPanel"
import { attachGradeAdjustment, cancelGradeAdjustment, deleteEvaluation, type EvaluationWithGrades, type GradeAdjustment } from "@/modules/academic/academic.api"
import type { StudentItem } from "@/modules/students/students.api"

vi.mock("@/modules/academic/academic.api", () => ({
  attachGradeAdjustment: vi.fn(),
  cancelGradeAdjustment: vi.fn(),
  deleteEvaluation: vi.fn(),
}))
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }))

const students = [{ id: "student-1", firstName: "Awa", lastName: "Koné" }] as StudentItem[]
const devoir = {
  id: "e1", label: "Devoir 1", type: "scheduled", coefficient: 1, subjectId: "maths", subjectName: "Mathématiques",
  evaluationDate: "2026-10-06", dayOfWeek: null, startTime: "", endTime: "", roomName: "",
  grades: [{ studentId: "student-1", score: 12, maxScore: 20, comment: null }],
} as EvaluationWithGrades
const noteSur20 = {
  ...devoir, id: "n1", label: "Note spontanée", type: "spontaneous", coefficient: 2, evaluationDate: "2026-10-08",
  grades: [{ studentId: "student-1", score: 15, maxScore: 20, comment: "Exposé" }],
} as EvaluationWithGrades
const adjustment = (id: string, points: number, evaluationId: string | null, appliesTo: "evaluation" | "average" = "evaluation"): GradeAdjustment => ({
  id, studentId: "student-1", classId: "c1", subjectId: "maths", gradingPeriodId: "p1", teacherId: "t1", lessonSlotId: null,
  givenOn: "2026-10-09", points, reason: `Motif ${id}`, appliesTo, evaluationId, createdAt: "2026-10-09T08:00:00Z",
})

const renderPanel = (adjustments: GradeAdjustment[], closed = false) => render(
  <QueryClientProvider client={new QueryClient()}>
    <SpontaneousNotesPanel
      classId="c1"
      gradingPeriodId="p1"
      evaluations={[devoir, noteSur20]}
      adjustments={adjustments}
      subjects={[{ id: "maths", name: "Mathématiques" }]}
      students={students}
      isSubjectClosed={() => closed}
    />
  </QueryClientProvider>,
)

describe("SpontaneousNotesPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(attachGradeAdjustment).mockResolvedValue({ adjustment: adjustment("a1", 1, "e1"), target: { id: "e1", label: "Devoir 1", evaluationDate: "2026-10-06" } })
    vi.mocked(cancelGradeAdjustment).mockResolvedValue({ cancelled: true })
    vi.mocked(deleteEvaluation).mockResolvedValue({ deleted: true, deletedGrades: 1 })
  })

  it("met en avant les bonus en attente et les rattache à un devoir", async () => {
    renderPanel([adjustment("a1", 1, null), adjustment("a2", -2, "e1")])
    expect(screen.getByText("1 en attente")).toBeInTheDocument()
    expect(screen.getByText("En attente d’un devoir")).toBeInTheDocument()
    expect(screen.getByText(/Sur « Devoir 1 »/)).toBeInTheDocument()
    expect(screen.getByText(/Note sur 20 · coef\. 2/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Rattacher à un devoir" }))
    const sheet = await screen.findByRole("dialog", { name: "Rattacher à un devoir" })
    fireEvent.click(within(sheet).getByRole("radio", { name: /Devoir 1/ }))
    fireEvent.click(within(sheet).getByRole("button", { name: "Enregistrer le rattachement" }))
    await waitFor(() => expect(attachGradeAdjustment).toHaveBeenCalledWith("a1", "e1"))
  })

  it("demande confirmation avant d’annuler un bonus ou de supprimer une note sur 20", async () => {
    renderPanel([adjustment("a1", 1, null)])
    fireEvent.click(screen.getAllByRole("button", { name: "Annuler" })[0]!)
    fireEvent.click(await screen.findByRole("button", { name: "Annuler le bonus / malus" }))
    await waitFor(() => expect(cancelGradeAdjustment).toHaveBeenCalledWith("a1"))

    fireEvent.click(screen.getByRole("button", { name: "Supprimer" }))
    fireEvent.click(await screen.findByRole("button", { name: "Supprimer la note" }))
    await waitFor(() => expect(deleteEvaluation).toHaveBeenCalledWith("n1"))
  })

  it("verrouille une ancienne note conservée sur la moyenne et une matière validée", () => {
    renderPanel([adjustment("legacy", 1, null, "average")], true)
    expect(screen.getByText("Ancienne note, comptée sur la moyenne", { exact: false })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Annuler" })).not.toBeInTheDocument()
    expect(screen.getAllByText("Ne se modifie plus").length).toBeGreaterThan(0)
  })
})
