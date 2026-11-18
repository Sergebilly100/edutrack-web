import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { SpontaneousGradeSheet } from "@/modules/academic/components/SpontaneousGradeSheet"
import { createSpontaneousGrade, fetchEntryPeriod, fetchEvaluationsScope, type EvaluationsScope } from "@/modules/academic/academic.api"
import type { ScheduleSlot, TeacherAttendance } from "@/modules/attendance/attendance.api"
import { listStudents } from "@/modules/students/students.api"

vi.mock("@/modules/academic/academic.api", () => ({
  createSpontaneousGrade: vi.fn(),
  fetchEntryPeriod: vi.fn(),
  fetchEvaluationsScope: vi.fn(),
}))
vi.mock("@/modules/students/students.api", () => ({ listStudents: vi.fn() }))
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }))

const slot: ScheduleSlot = {
  id: "slot-1", class_id: "class-1", class_name: "6ème A",
  subject_name: "Mathématiques", subject_id: "subject-1",
  room_id: "room-1", room_name: "Salle 1", day_of_week: 2,
  start_time: "08:00", end_time: "09:00", date: "2026-10-13",
}
const attendance: TeacherAttendance = {
  schedule_id: slot.id, status: "present", date: slot.date,
  checked_in_at: "2026-10-13T08:00:00.000Z", validation_status: "not_required",
  student_rollcall_done: false,
}
const evaluation = (id: string, label: string, evaluationDate: string, grades: Array<{ studentId: string; score: number }>) => ({
  id, label, type: "scheduled" as const, coefficient: 1, subjectId: "subject-1", subjectName: "Mathématiques",
  evaluationDate, dayOfWeek: null, startTime: "", endTime: "", roomName: "",
  grades: grades.map((grade) => ({ ...grade, maxScore: 20, comment: null })),
})
const scope = {
  evaluations: [
    evaluation("e1", "Devoir 1", "2026-10-06", [{ studentId: "student-1", score: 12 }]),
    evaluation("e2", "Devoir 2", "2026-10-20", []),
  ],
  adjustments: [],
} as unknown as EvaluationsScope

const renderSheet = (presence: TeacherAttendance | undefined = attendance) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <SpontaneousGradeSheet open slot={slot} attendance={presence} onOpenChange={vi.fn()} />
  </QueryClientProvider>,
)

const chooseStudent = async () => {
  fireEvent.change(await screen.findByLabelText("Rechercher un élève"), { target: { value: "kon" } })
  fireEvent.click(await screen.findByRole("button", { name: /KONÉ Awa/ }))
}

describe("SpontaneousGradeSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    HTMLElement.prototype.scrollIntoView = vi.fn()
    vi.mocked(fetchEntryPeriod).mockResolvedValue({
      period: { id: "period-1" } as Awaited<ReturnType<typeof fetchEntryPeriod>>["period"],
      state: "open", code: null,
    })
    vi.mocked(fetchEvaluationsScope).mockResolvedValue(scope)
    vi.mocked(listStudents).mockResolvedValue({
      data: [
        { id: "student-1", firstName: "Awa", lastName: "Koné", matricule: "CI-001" },
        { id: "student-2", firstName: "Moussa", lastName: "Yao", matricule: "CI-002" },
      ],
    } as Awaited<ReturnType<typeof listStudents>>)
    vi.mocked(createSpontaneousGrade).mockResolvedValue({ kind: "bonus", adjustment: {} as never, target: null })
  })

  it("donne un bonus au prochain devoir, sans quitter le panneau", async () => {
    renderSheet()
    await chooseStudent()
    expect(screen.queryByRole("button", { name: /YAO Moussa/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "+2" }))
    fireEvent.click(screen.getByRole("button", { name: "Participation" }))
    expect(await screen.findByText("« Devoir 2 » du 20/10")).toBeInTheDocument()
    expect(screen.getByTestId("spontaneous-summary")).toHaveTextContent("+2 pts sur « Devoir 2 », dès que la note sera saisie.")
    fireEvent.click(screen.getByRole("button", { name: "Ajouter 2 pts" }))

    await waitFor(() => expect(createSpontaneousGrade).toHaveBeenCalledWith({
      lessonSlotId: "slot-1", subjectId: "subject-1", classId: "class-1", gradingPeriodId: "period-1",
      evaluationDate: "2026-10-13", studentId: "student-1", comment: "Participation",
      kind: "bonus", points: 2, evaluationId: null,
    }))
    // Le panneau reste ouvert pour l'élève suivant, avec une confirmation visible.
    expect(await screen.findByText(/KONÉ Awa : \+2 pts\. En attente du prochain devoir\./)).toBeInTheDocument()
    expect(screen.getByLabelText("Rechercher un élève")).toBeInTheDocument()
  })

  it("applique un malus à un devoir passé et montre la note retenue", async () => {
    renderSheet()
    await chooseStudent()
    fireEvent.click(screen.getByRole("button", { name: "−2" }))
    fireEvent.click(screen.getByRole("radio", { name: /Un devoir passé/ }))
    fireEvent.click(await screen.findByRole("radio", { name: /Devoir 1/ }))
    fireEvent.change(screen.getByLabelText("Justificatif"), { target: { value: "Bavardages" } })
    expect(screen.getByTestId("spontaneous-summary")).toHaveTextContent("−2 pts sur « Devoir 1 », 12 → 10/20.")
    fireEvent.click(screen.getByRole("button", { name: "Retirer 2 pts" }))

    await waitFor(() => expect(createSpontaneousGrade).toHaveBeenCalledWith(expect.objectContaining({
      kind: "bonus", points: -2, evaluationId: "e1", comment: "Bavardages",
    })))
  })

  it("enregistre une note sur 20 avec son coefficient et retient ce choix", async () => {
    vi.mocked(createSpontaneousGrade).mockResolvedValue({ kind: "grade", evaluation: { id: "note-1" } })
    renderSheet()
    await chooseStudent()
    fireEvent.mouseDown(screen.getByRole("tab", { name: /Note sur 20/ }), { button: 0, ctrlKey: false })
    fireEvent.change(await screen.findByLabelText("Note"), { target: { value: "15,5" } })
    fireEvent.click(screen.getByRole("button", { name: "Augmenter le coefficient" }))
    fireEvent.click(screen.getByRole("button", { name: "Exposé" }))
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer 15,5/20" }))

    await waitFor(() => expect(createSpontaneousGrade).toHaveBeenCalledWith(expect.objectContaining({
      kind: "grade", score: 15.5, coefficient: 1.5, comment: "Exposé",
    })))
    expect(window.localStorage.getItem("ivoiredu:spontaneous-mode:class-1:subject-1")).toBe("grade")
  })

  it("bloque la saisie tant que la présence du professeur n’est pas validée", async () => {
    renderSheet({ ...attendance, validation_status: "pending" } as TeacherAttendance)
    expect(await screen.findByText(/Votre présence à ce cours doit être confirmée et validée/)).toBeInTheDocument()
    expect(screen.getByLabelText("Rechercher un élève")).toBeDisabled()
    expect(screen.getByRole("button", { name: "Ajouter 1 pt" })).toBeDisabled()
  })
})
