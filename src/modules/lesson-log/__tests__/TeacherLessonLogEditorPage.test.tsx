import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const api = vi.hoisted(() => ({ fetchContext: vi.fn(), save: vi.fn() }))
vi.mock("@/modules/lesson-log/lesson-log.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/lesson-log/lesson-log.api")>()),
  fetchTeacherSessionContext: (...args: unknown[]) => api.fetchContext(...args),
  saveTeacherEntry: (...args: unknown[]) => api.save(...args),
}))

import TeacherLessonLogEditorPage from "@/modules/lesson-log/TeacherLessonLogEditorPage"
import { useAuthStore } from "@/shared/store/auth.store"

const context = (validationRequired = true) => ({
  session: {
    scheduleId: "s1", sessionDate: "2026-11-27", teacherId: "t1", teacherName: "Koffi", classId: "c1", className: "4ème A", levelId: "l1",
    subjectId: "m1", subjectName: "MATH", startTime: "07:30", endTime: "08:30", roomName: "Salle 2", checkedInAt: null,
    status: "to_write", daysSinceSession: 0, lastReminderAt: null, entry: null,
  },
  entry: null,
  previousEntry: { id: "e0", sessionDate: "2026-11-25", content: "Proportionnalité : tableaux et coefficient." },
  nextCourseDate: "2026-12-01",
  otherClasses: [{ classId: "c2", className: "6ème A", scheduleId: "s2", sessionDate: "2026-11-27", startTime: "08:30" }],
  settings: { validationRequired, contentSuggestions: ["Correction des exercices", "Révisions"], maxFileSizeMb: 10, maxFilesPerEntry: 5, allowedMimeTypes: ["image/jpeg", "application/pdf"] },
})

const mount = () => render(
  <MemoryRouter initialEntries={["/cahier-de-textes/s1/2026-11-27"]}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Routes>
        <Route path="/cahier-de-textes/:scheduleId/:sessionDate" element={<TeacherLessonLogEditorPage />} />
        <Route path="/cahier-de-textes" element={<p>Liste</p>} />
      </Routes>
    </QueryClientProvider>
  </MemoryRouter>,
)

describe("Rédiger la séance", () => {
  beforeEach(() => {
    window.localStorage.clear()
    api.fetchContext.mockReset().mockResolvedValue(context())
    api.save.mockReset()
    useAuthStore.setState({ user: { id: "prof-1", name: "Koffi", role: "teacher" } as never, permissions: ["cahier_textes.saisir"] })
  })

  it("ouvre « Travail à faire » et « Pièces jointes » par défaut, avec la ligne de validation", async () => {
    mount()
    expect(await screen.findByText("MATH · 4ème A")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Travail à faire/ })).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByRole("button", { name: /Pièces jointes/ })).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByText("Publiée aux parents après validation de la direction")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Envoyer pour validation" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: /Travail à faire/ }))
    expect(screen.getByRole("button", { name: /Travail à faire/ })).toHaveAttribute("aria-expanded", "false")
  })

  it("suggestions et « Continuer » complètent le contenu ; le brouillon est gardé sur le téléphone", async () => {
    mount()
    const textarea = await screen.findByRole("textbox", { name: "Contenu du cours" })
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }))
    expect(textarea).toHaveValue("Proportionnalité : tableaux et coefficient.")
    fireEvent.click(screen.getByRole("button", { name: "+ Révisions" }))
    expect(textarea).toHaveValue("Proportionnalité : tableaux et coefficient. Révisions")
    await waitFor(() => {
      const saved = window.localStorage.getItem("ivoiredu:lesson-log-draft:prof-1:s1:2026-11-27")
      expect(JSON.parse(saved ?? "{}").content).toBe("Proportionnalité : tableaux et coefficient. Révisions")
    })
    expect(screen.getByText(/Enregistré sur ce téléphone/)).toBeInTheDocument()
  })

  it("devoir : échéance « Prochain cours » proposée, et envoi pour plusieurs classes", async () => {
    api.save.mockResolvedValue({ entry: { id: "e1", status: "submitted" }, duplicated: [{ entryId: "e2", className: "6ème A" }], skipped: [] })
    mount()
    fireEvent.change(await screen.findByRole("textbox", { name: "Contenu du cours" }), { target: { value: "Fractions" } })
    fireEvent.click(screen.getByRole("switch", { name: "Il y a du travail à la maison" }))
    expect(screen.getByRole("button", { name: /Prochain cours · mar\. 1 déc\./ })).toHaveAttribute("aria-pressed", "true")
    fireEvent.change(screen.getByLabelText("Description du travail à la maison"), { target: { value: "Exercices 8 et 9 page 53" } })
    fireEvent.click(screen.getByRole("checkbox"))
    fireEvent.click(screen.getByRole("button", { name: "Envoyer pour validation" }))
    await waitFor(() => expect(api.save.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      action: "submit", content: "Fractions",
      homework: { type: "exercises", description: "Exercices 8 et 9 page 53", dueDate: "2026-12-01" },
      alsoFor: [{ scheduleId: "s2", sessionDate: "2026-11-27" }],
    })))
    expect(await screen.findByText("Liste")).toBeInTheDocument()
    expect(window.localStorage.getItem("ivoiredu:lesson-log-draft:prof-1:s1:2026-11-27")).toBeNull()
  })

  it("validation désactivée : pas de ligne de validation, « Enregistrer pour N classes »", async () => {
    api.fetchContext.mockResolvedValue(context(false))
    mount()
    expect(await screen.findByRole("button", { name: "Enregistrer pour 1 classe" })).toBeInTheDocument()
    expect(screen.queryByText("Publiée aux parents après validation de la direction")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("checkbox"))
    expect(screen.getByRole("button", { name: "Enregistrer pour 2 classes" })).toBeInTheDocument()
  })
})
