import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ fetchContext: vi.fn(), toast: vi.fn() }))
vi.mock("@/modules/lesson-log/lesson-log.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/lesson-log/lesson-log.api")>()),
  fetchTeacherSessionContext: (...args: unknown[]) => mocks.fetchContext(...args),
}))
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }))

import TeacherLessonLogEditorPage from "@/modules/lesson-log/TeacherLessonLogEditorPage"
import { useAuthStore } from "@/shared/store/auth.store"

type FakeRecognition = {
  lang: string
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  onresult: ((event: unknown) => void) | null
  onend: (() => void) | null
  onerror: ((event: { error?: string }) => void) | null
}
let instances: FakeRecognition[] = []
class FakeSpeechRecognition {
  lang = ""
  interimResults = false
  continuous = false
  start = vi.fn()
  stop = vi.fn()
  onresult = null
  onend = null
  onerror = null
  constructor() { instances.push(this as unknown as FakeRecognition) }
}

const context = {
  session: {
    scheduleId: "s1", sessionDate: "2026-11-27", teacherId: "t1", teacherName: "Koffi", classId: "c1", className: "4ème A", levelId: "l1",
    subjectId: "m1", subjectName: "MATH", startTime: "07:30", endTime: "08:30", roomName: null, checkedInAt: null,
    status: "to_write", daysSinceSession: 0, lastReminderAt: null, entry: null,
  },
  entry: null, previousEntry: null, nextCourseDate: null, otherClasses: [],
  settings: { validationRequired: false, contentSuggestions: [], maxFileSizeMb: 10, maxFilesPerEntry: 5, allowedMimeTypes: ["application/pdf"] },
}

const mount = () => render(
  <MemoryRouter initialEntries={["/cahier-de-textes/s1/2026-11-27"]}>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Routes><Route path="/cahier-de-textes/:scheduleId/:sessionDate" element={<TeacherLessonLogEditorPage />} /></Routes>
    </QueryClientProvider>
  </MemoryRouter>,
)

const setSecureContext = (value: boolean) => Object.defineProperty(window, "isSecureContext", { value, configurable: true })

describe("Rédiger la séance — dictée vocale", () => {
  beforeEach(() => {
    instances = []
    window.localStorage.clear()
    mocks.toast.mockReset()
    mocks.fetchContext.mockReset().mockResolvedValue(context)
    vi.stubGlobal("webkitSpeechRecognition", FakeSpeechRecognition)
    setSecureContext(true)
    useAuthStore.setState({ user: { id: "prof-1", name: "Koffi", role: "teacher" } as never, permissions: ["cahier_textes.saisir"] })
  })
  afterEach(() => vi.unstubAllGlobals())

  it("hors https : explique pourquoi au lieu d'échouer en silence", async () => {
    setSecureContext(false)
    mount()
    fireEvent.click(await screen.findByRole("button", { name: "Dicter le contenu" }))
    expect(instances).toHaveLength(0)
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Dictée indisponible", description: expect.stringContaining("https") }))
  })

  it("ajoute le texte dicté au contenu", async () => {
    mount()
    const textarea = await screen.findByRole("textbox", { name: "Contenu du cours" })
    fireEvent.click(screen.getByRole("button", { name: "Dicter le contenu" }))
    const recognition = instances[0]!
    expect(recognition.lang).toBe("fr-FR")
    expect(recognition.start).toHaveBeenCalled()
    expect(screen.getByRole("button", { name: "Arrêter la dictée" })).toBeInTheDocument()
    act(() => recognition.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "les fractions" }], { isFinal: true })] }))
    act(() => recognition.onend?.())
    expect(textarea).toHaveValue("les fractions")
    expect(screen.getByRole("button", { name: "Dicter le contenu" })).toBeInTheDocument()
  })

  it("micro refusé : message précis ; arrêt volontaire : aucun message", async () => {
    mount()
    fireEvent.click(await screen.findByRole("button", { name: "Dicter le contenu" }))
    act(() => instances[0]!.onerror?.({ error: "not-allowed" }))
    expect(mocks.toast).toHaveBeenLastCalledWith(expect.objectContaining({ description: expect.stringContaining("micro est bloqué") }))

    mocks.toast.mockClear()
    fireEvent.click(screen.getByRole("button", { name: "Dicter le contenu" }))
    act(() => instances[1]!.onerror?.({ error: "aborted" }))
    expect(mocks.toast).not.toHaveBeenCalled()
  })
})
