import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { AxiosError, type AxiosResponse } from "axios"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { SpontaneousGradeSheet } from "@/modules/academic/components/SpontaneousGradeSheet"
import { createSpontaneousGrade, fetchEntryPeriod, fetchEvaluationsScope, type EvaluationsScope } from "@/modules/academic/academic.api"
import { teacherScheduleApi, type ScheduleSlot, type TeacherAttendance } from "@/modules/attendance/attendance.api"
import { listStudents } from "@/modules/students/students.api"
import { ApiError } from "@/shared/api/api-error"

vi.mock("@/modules/academic/academic.api", () => ({
  createSpontaneousGrade: vi.fn(),
  fetchEntryPeriod: vi.fn(),
  fetchEvaluationsScope: vi.fn(),
}))
vi.mock("@/modules/students/students.api", () => ({ listStudents: vi.fn() }))
vi.mock("@/modules/attendance/attendance.api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/attendance/attendance.api")>()
  return { ...actual, teacherScheduleApi: { ...actual.teacherScheduleApi, getStudentRollCall: vi.fn() } }
})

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
const devoir = (id: string, label: string, evaluationDate: string) => ({
  id, label, type: "scheduled" as const, coefficient: 1, subjectId: "subject-1", subjectName: "Mathématiques",
  evaluationDate, dayOfWeek: null, startTime: "", endTime: "", roomName: "", grades: [],
})
const withDevoirs = (...evaluations: ReturnType<typeof devoir>[]) =>
  vi.mocked(fetchEvaluationsScope).mockResolvedValue({ evaluations, adjustments: [] } as unknown as EvaluationsScope)
const older = devoir("e0", "Interrogation 1", "2026-09-29")
const recent = devoir("e1", "Devoir 1", "2026-10-06")
const next = devoir("e2", "Devoir 2", "2026-10-20")

const onOpenChange = vi.fn()
const renderSheet = (presence: TeacherAttendance | undefined = attendance) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <SpontaneousGradeSheet open slot={slot} attendance={presence} onOpenChange={onOpenChange} />
  </QueryClientProvider>,
)

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }))
const pickStudent = async (name: RegExp = /KONÉ Awa/) => fireEvent.click(await screen.findByRole("button", { name }))
const openBonus = async () => {
  renderSheet()
  await pickStudent()
  await screen.findByRole("heading", { name: "S’applique à" })
}
const openGrade = async () => {
  renderSheet()
  await pickStudent()
  press("Note sur 20")
}
const summary = () => screen.getByTestId("spontaneous-summary")
const typeScore = (value: string) => fireEvent.change(screen.getByRole("textbox", { name: "Note" }), { target: { value } })
const choosePast = async (option: RegExp) => {
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Devoir concerné" }), { key: "ArrowDown" })
  fireEvent.click(await screen.findByRole("option", { name: option }))
}
const radio = (name: RegExp) => screen.findByRole("radio", { name })

describe("SpontaneousGradeSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    HTMLElement.prototype.scrollIntoView = vi.fn()
    vi.mocked(fetchEntryPeriod).mockResolvedValue({
      period: { id: "period-1" } as Awaited<ReturnType<typeof fetchEntryPeriod>>["period"],
      state: "open", code: null,
    })
    withDevoirs(older, recent, next)
    vi.mocked(teacherScheduleApi.getStudentRollCall).mockResolvedValue([])
    vi.mocked(listStudents).mockResolvedValue({
      data: [
        { id: "student-1", firstName: "Awa", lastName: "Koné", matricule: "CI-001" },
        { id: "student-2", firstName: "Moussa", lastName: "Yao", matricule: "CI-002" },
      ],
    } as Awaited<ReturnType<typeof listStudents>>)
    vi.mocked(createSpontaneousGrade).mockResolvedValue({ kind: "bonus", adjustment: {} as never, target: null })
  })

  describe("choix de l’élève", () => {
    it("montre des squelettes pendant le chargement, sans pied de panneau", () => {
      vi.mocked(listStudents).mockReturnValue(new Promise(() => {}))
      renderSheet()
      expect(screen.getByRole("status")).toHaveTextContent("Chargement de la classe…")
      expect(screen.queryByTestId("spontaneous-summary")).not.toBeInTheDocument()
      expect(screen.getByRole("button", { name: "Fermer" })).toBeInTheDocument()
    })

    it("propose d’effacer une recherche sans résultat", async () => {
      renderSheet()
      await screen.findByRole("button", { name: /KONÉ Awa/ })
      fireEvent.change(screen.getByRole("textbox", { name: "Rechercher un élève" }), { target: { value: "Traoré" } })
      expect(screen.getByText("Aucun élève trouvé")).toBeInTheDocument()
      expect(screen.getByText("Aucun élève de 6ème A ne correspond à « Traoré ».")).toBeInTheDocument()
      press("Effacer la recherche")
      expect(screen.getByRole("button", { name: /YAO Moussa/ })).toBeInTheDocument()
    })

    it("ne laisse pas noter un élève absent à l’appel de ce cours", async () => {
      vi.mocked(teacherScheduleApi.getStudentRollCall).mockResolvedValue([
        { student_id: "student-1", status: "absent" },
        { student_id: "student-2", status: "present" },
      ])
      renderSheet()
      const absent = await screen.findByRole("button", { name: /KONÉ Awa/ })
      await waitFor(() => expect(absent).toBeDisabled())
      expect(absent).toHaveTextContent("Absent à l’appel")
      expect(screen.getByRole("button", { name: /YAO Moussa/ })).toBeEnabled()
      expect(teacherScheduleApi.getStudentRollCall).toHaveBeenCalledWith("slot-1", "2026-10-13")
    })

    it("bloque la saisie tant que la présence du professeur n’est pas validée", async () => {
      renderSheet({ ...attendance, validation_status: "pending" } as TeacherAttendance)
      expect(await screen.findByText(/Votre présence à ce cours doit être confirmée et validée/)).toBeInTheDocument()
      expect(screen.getByRole("textbox", { name: "Rechercher un élève" })).toBeDisabled()
      expect(await screen.findByRole("button", { name: /KONÉ Awa/ })).toBeDisabled()
    })
  })

  describe("note sur 20", () => {
    it("indique ce qui manque, refuse une note hors limites et adapte le bouton", async () => {
      await openGrade()
      expect(summary()).toHaveTextContent("2 champs obligatoires restants : la note et le justificatif.")
      expect(screen.getByRole("button", { name: "Enregistrer la note" })).toBeDisabled()
      press("Interrogation orale")
      expect(summary()).toHaveTextContent("1 champ obligatoire restant : la note.")
      typeScore("22")
      expect(screen.getByRole("alert")).toHaveTextContent("La note doit être comprise entre 0 et 20.")
      expect(screen.getByRole("textbox", { name: "Note" })).toHaveAttribute("aria-invalid", "true")
      expect(summary()).toHaveTextContent("Corrigez la note pour continuer.")
      typeScore("15,5")
      expect(screen.queryByRole("alert")).not.toBeInTheDocument()
      expect(summary()).toHaveTextContent("KONÉ Awa · coefficient 1")
      expect(screen.getByRole("button", { name: "Enregistrer 15,5 / 20" })).toBeEnabled()
    })

    it("enregistre avec son coefficient, confirme, puis passe à un autre élève sans rien reporter", async () => {
      vi.mocked(createSpontaneousGrade).mockResolvedValue({ kind: "grade", evaluation: { id: "note-1" } })
      await openGrade()
      typeScore("15,5")
      press("Augmenter le coefficient")
      press("Exposé")
      expect(screen.getByRole("button", { name: "Exposé" })).toHaveAttribute("aria-pressed", "true")
      press("Enregistrer 15,5 / 20")

      await waitFor(() => expect(createSpontaneousGrade).toHaveBeenCalledWith(expect.objectContaining({
        kind: "grade", studentId: "student-1", score: 15.5, coefficient: 1.5, comment: "Exposé",
      })))
      expect(await screen.findByText("Note enregistrée")).toBeInTheDocument()
      expect(screen.getByText("Coefficient 1,5 · Exposé")).toBeInTheDocument()
      expect(window.localStorage.getItem("ivoiredu:spontaneous-mode:class-1:subject-1")).toBe("grade")

      press("Noter un autre élève")
      await pickStudent(/YAO Moussa/)
      expect(screen.getByRole("textbox", { name: "Note" })).toHaveValue("")
      expect(screen.getByRole("button", { name: "Exposé" })).toHaveAttribute("aria-pressed", "false")
    })

    it("accepte un motif écrit par le professeur", async () => {
      await openGrade()
      typeScore("12")
      press("Autre motif")
      fireEvent.change(screen.getByRole("textbox", { name: "Motif" }), { target: { value: "Récitation" } })
      press("Enregistrer 12 / 20")
      await waitFor(() => expect(createSpontaneousGrade).toHaveBeenCalledWith(expect.objectContaining({ comment: "Récitation" })))
    })
  })

  describe("bonus / malus : les quatre cas", () => {
    it("prochain et passés : le prochain est présélectionné", async () => {
      await openBonus()
      expect(screen.getByRole("radiogroup", { name: "S’applique à" })).toBeInTheDocument()
      expect(await radio(/Prochain devoir/)).toBeChecked()
      expect(screen.getByText("« Devoir 2 » du 20/10")).toBeInTheDocument()
      expect(screen.getByText("2 devoirs de cette période")).toBeInTheDocument()
      press("Participation")
      expect(summary()).toHaveTextContent("KONÉ Awa · Devoir 2")
      press("+2")
      press("Ajouter 2 pts")
      await waitFor(() => expect(createSpontaneousGrade).toHaveBeenCalledWith({
        lessonSlotId: "slot-1", subjectId: "subject-1", classId: "class-1", gradingPeriodId: "period-1",
        evaluationDate: "2026-10-13", studentId: "student-1", comment: "Participation",
        kind: "bonus", points: 2, evaluationId: null,
      }))
      expect(await screen.findByText("Points enregistrés")).toBeInTheDocument()
      expect(screen.getByText("En attente")).toBeInTheDocument()
    })

    it("prochain seulement : « Un devoir passé » est désactivé", async () => {
      withDevoirs(next)
      await openBonus()
      expect(await radio(/Prochain devoir/)).toBeChecked()
      expect(screen.getByRole("radio", { name: /Un devoir passé/ })).toBeDisabled()
    })

    it("passés seulement : le professeur choisit, même s’il n’y en a qu’un", async () => {
      withDevoirs(recent)
      await openBonus()
      expect(await radio(/Un devoir passé/)).toBeChecked()
      expect(screen.getByRole("radio", { name: /Prochain devoir/ })).toBeDisabled()
      press("Participation")
      expect(screen.getByRole("combobox", { name: "Devoir concerné" })).toHaveTextContent("Sélectionner un devoir")
      expect(summary()).toHaveTextContent("Choisissez le devoir concerné.")
      expect(screen.getByRole("button", { name: "Ajouter 1 pt" })).toBeDisabled()
      await choosePast(/Devoir 1 · 06\/10/)
      expect(summary()).toHaveTextContent("KONÉ Awa · Devoir 1")
      press("Ajouter 1 pt")
      await waitFor(() => expect(createSpontaneousGrade).toHaveBeenCalledWith(expect.objectContaining({ evaluationId: "e1" })))
    })

    it("aucun devoir : les points sont enregistrés à rattacher plus tard", async () => {
      withDevoirs()
      await openBonus()
      expect(await screen.findByText("À rattacher plus tard")).toBeInTheDocument()
      expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument()
      press("Participation")
      expect(summary()).toHaveTextContent("KONÉ Awa · à rattacher plus tard")
      press("Ajouter 1 pt")
      await waitFor(() => expect(createSpontaneousGrade).toHaveBeenCalledWith(expect.objectContaining({ evaluationId: null, attachLater: true })))
      expect(await screen.findByText("À rattacher")).toBeInTheDocument()
      expect(screen.getByText("Ils ne comptent dans aucune note tant qu’ils ne sont pas rattachés.")).toBeInTheDocument()
    })

    it("liste les devoirs passés du plus récent au plus ancien", async () => {
      await openBonus()
      fireEvent.click(await radio(/Un devoir passé/))
      fireEvent.keyDown(screen.getByRole("combobox", { name: "Devoir concerné" }), { key: "ArrowDown" })
      expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["Devoir 1 · 06/10", "Interrogation 1 · 29/09"])
    })

    it("n’annonce pas « à rattacher » tant que les devoirs ne sont pas connus", async () => {
      vi.mocked(fetchEvaluationsScope).mockReturnValue(new Promise(() => {}))
      await openBonus()
      press("Participation")
      expect(screen.queryByText("À rattacher plus tard")).not.toBeInTheDocument()
      expect(screen.getByRole("button", { name: "Ajouter 1 pt" })).toBeDisabled()
    })

    it("retire des points libres avec « Autre », boutons − / + compris", async () => {
      await openBonus()
      expect(screen.queryByRole("button", { name: "Retirer un point" })).not.toBeInTheDocument()
      press("−2")
      press("Autre")
      press("Retirer un point")
      press("Perturbation")
      expect(screen.getByRole("button", { name: "Retirer 3 pts" })).toBeEnabled()
      fireEvent.change(screen.getByRole("textbox", { name: "Points" }), { target: { value: "0" } })
      expect(summary()).toHaveTextContent("Corrigez les points pour continuer.")
    })
  })

  describe("envoi et fermeture", () => {
    const ready = async () => {
      await openBonus()
      await radio(/Prochain devoir/)
      press("Participation")
    }

    it("ne part qu’une fois, bouton occupé pendant la requête", async () => {
      vi.mocked(createSpontaneousGrade).mockReturnValue(new Promise(() => {}))
      await ready()
      press("Ajouter 1 pt")
      const busy = await screen.findByRole("button", { name: "Enregistrement…" })
      expect(busy).toBeDisabled()
      expect(busy).toHaveAttribute("aria-busy", "true")
      fireEvent.click(busy)
      expect(createSpontaneousGrade).toHaveBeenCalledTimes(1)
    })

    it("après une coupure, garde la saisie et propose de réessayer", async () => {
      vi.mocked(createSpontaneousGrade).mockRejectedValueOnce(new ApiError("Network Error", { cause: new AxiosError("Network Error") }))
      await ready()
      press("+2")
      press("Ajouter 2 pts")
      expect(await screen.findByRole("alert")).toHaveTextContent("La note n’a pas été enregistrée. Vérifiez votre connexion et réessayez.")
      expect(screen.getByRole("button", { name: "Participation" })).toHaveAttribute("aria-pressed", "true")
      press("Réessayer")
      await waitFor(() => expect(createSpontaneousGrade).toHaveBeenCalledTimes(2))
      expect(vi.mocked(createSpontaneousGrade).mock.calls[1][0]).toMatchObject({ points: 2, comment: "Participation" })
    })

    it("affiche le message métier du serveur au-dessus du bouton", async () => {
      const message = "Cet élève est absent ou dispensé pour ce devoir."
      vi.mocked(createSpontaneousGrade).mockRejectedValue(new ApiError(message, {
        status: 409, cause: new AxiosError(message, undefined, undefined, undefined, { status: 409, data: {} } as AxiosResponse),
      }))
      await ready()
      press("Ajouter 1 pt")
      expect(await screen.findByRole("alert")).toHaveTextContent(message)
      expect(screen.getByRole("button", { name: "Ajouter 1 pt" })).toBeEnabled()
    })

    it("demande confirmation avant de fermer une saisie en cours", async () => {
      await ready()
      press("Fermer")
      const dialog = await screen.findByRole("alertdialog", { name: "Abandonner la saisie ?" })
      expect(onOpenChange).not.toHaveBeenCalled()
      fireEvent.click(within(dialog).getByRole("button", { name: "Abandonner" }))
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it("ferme directement quand rien n’est saisi", async () => {
      renderSheet()
      await pickStudent()
      press("Fermer")
      expect(onOpenChange).toHaveBeenCalledWith(false)
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    })

    it("changer de type ou d’élève n’envoie aucune valeur masquée", async () => {
      await openBonus()
      fireEvent.click(await radio(/Un devoir passé/))
      await choosePast(/Devoir 1/)
      press("Participation")
      press("Note sur 20")
      expect(screen.getByRole("button", { name: "Participation" })).toHaveAttribute("aria-pressed", "false")
      press("Bonus / malus")
      press("Changer")
      await pickStudent(/YAO Moussa/)
      expect(screen.getByRole("combobox", { name: "Devoir concerné" })).toHaveTextContent("Sélectionner un devoir")
      expect(summary()).toHaveTextContent("Choisissez le devoir concerné.")
    })
  })
})
