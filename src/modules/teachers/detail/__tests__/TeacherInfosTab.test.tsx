import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { AxiosError } from "axios"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { getTeacherById, resetTeacherPassword, updateTeacher } from "@/modules/teachers/teachers.api"

import { formatLastUpdate, resolveTeacherFieldError, TeacherInfosTab } from "../TeacherInfosTab"

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
Element.prototype.scrollIntoView = vi.fn()

vi.mock("@/modules/teachers/teachers.api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/modules/teachers/teachers.api")>(),
  getTeacherById: vi.fn(),
  updateTeacher: vi.fn(),
  resetTeacherPassword: vi.fn(),
}))
vi.mock("@/modules/academic/academic.api", () => ({
  listSubjects: vi.fn().mockResolvedValue([{ id: "s1", levelId: "l1", levelName: "6e", name: "Français", coefficient: 2 }]),
  listClasses: vi.fn().mockResolvedValue({
    activeSchoolYear: { id: "y1" },
    classes: [{ id: "c1", name: "6ème A", studentCount: 20, isActive: true, level: { id: "l1", name: "6e" }, schoolYear: { id: "y1" }, homeroomTeacher: null }],
  }),
}))

const teacher = {
  id: "t1", firstName: "Mariam", lastName: "Coulibaly", fullName: "Mariam Coulibaly", matricule: null, birthDate: null, sex: null,
  nationality: null, birthPlace: null, phone: null, email: "m@demo.example", type: "permanent", subjects: ["Français"],
  teachingAssignments: [{ subjectId: "s1", subjectName: "Français", classId: "c1", className: "6ème A" }], homeroomClasses: [],
  hourlyRate: null, monthlySalary: 180000, isActive: true, isBlocked: false, blockReason: null, blockedAt: null, username: "mc",
  updatedAt: "2026-10-01T18:47:00Z", updatedBy: "u1", updatedByName: null,
}

const onDirtyChange = vi.fn()
/** Le séparateur de milliers fr-FR est une espace insécable fine : on la normalise. */
const inputValue = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value.replace(/\s/g, " ")
const renderTab = (over: Partial<Parameters<typeof TeacherInfosTab>[0]> = {}) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <TeacherInfosTab teacherId="t1" canEditTeacher canResetTeacherPassword editPhoneRequest={0} onDirtyChange={onDirtyChange} {...over} />
    </QueryClientProvider>
  )
}

describe("TeacherInfosTab", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getTeacherById).mockResolvedValue(teacher as never)
  })

  it("affiche la lecture par défaut avec « À renseigner », le salaire formaté et la dernière modification", async () => {
    renderTab()
    expect(await screen.findByText("180 000")).toBeInTheDocument()
    expect(screen.getByText("FCFA")).toBeInTheDocument()
    expect(screen.getAllByText("À renseigner").length).toBeGreaterThan(3)
    expect(screen.getByText("Dernière modification le 01/10/2026 à 18:47")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Modifier" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Réinitialiser le mot de passe" })).toBeInTheDocument()
  })

  it("propose les informations manquantes en raccourcis « À compléter » qui ouvrent l'édition", async () => {
    renderTab()
    await screen.findByText("À compléter :")
    for (const label of ["Date de naissance", "Lieu de naissance", "Sexe", "Nationalité", "Matricule", "Téléphone"]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument()
    }
    fireEvent.click(screen.getByRole("button", { name: "Téléphone" }))
    expect(await screen.findByRole("button", { name: "Enregistrer" })).toBeInTheDocument()
  })

  it("masque les raccourcis « À compléter » sans permission d'édition", async () => {
    renderTab({ canEditTeacher: false })
    await screen.findByText("180 000")
    expect(screen.queryByText("À compléter :")).not.toBeInTheDocument()
  })

  it("garde la zone de réinitialisation du mot de passe visible en mode édition", async () => {
    renderTab()
    fireEvent.click(await screen.findByRole("button", { name: "Modifier" }))
    await screen.findByRole("button", { name: "Enregistrer" })
    expect(screen.getByRole("button", { name: "Réinitialiser le mot de passe" })).toBeInTheDocument()
  })

  it("cache « Modifier » sans permission d'édition", async () => {
    renderTab({ canEditTeacher: false })
    await screen.findByText("180 000")
    expect(screen.queryByRole("button", { name: "Modifier" })).not.toBeInTheDocument()
  })

  it("édition : Enregistrer reste inactif sans modification, placeholders d'exemple, préfixe +225 et salaire formaté", async () => {
    renderTab()
    fireEvent.click(await screen.findByRole("button", { name: "Modifier" }))
    const save = await screen.findByRole("button", { name: "Enregistrer" })
    expect(save).toBeDisabled()
    expect(screen.getByPlaceholderText("Ex. Abidjan")).toBeInTheDocument()
    expect(screen.getByPlaceholderText("Ex. MAT-2026-001")).toBeInTheDocument()
    expect(screen.getByPlaceholderText("Ex. 0701234567")).toBeInTheDocument()
    expect(screen.queryByPlaceholderText("2250701234567")).not.toBeInTheDocument()
    expect(screen.getByText("+225")).toBeInTheDocument()
    expect(inputValue("Salaire fixe")).toBe("180 000")
    expect(screen.getByText("Utilisé pour l'envoi des identifiants et la réinitialisation du mot de passe.")).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText("Salaire fixe"), { target: { value: "200000" } })
    await waitFor(() => expect(screen.getByRole("button", { name: "Enregistrer" })).toBeEnabled())
    expect(inputValue("Salaire fixe")).toBe("200 000")
    expect(screen.getByText("Modifications non enregistrées")).toBeInTheDocument()
  })

  it("envoie la valeur brute du salaire et le téléphone « 225… » puis revient en lecture", async () => {
    vi.mocked(updateTeacher).mockResolvedValue(teacher as never)
    renderTab()
    fireEvent.click(await screen.findByRole("button", { name: "Modifier" }))
    fireEvent.change(await screen.findByLabelText("Téléphone"), { target: { value: "0701234567" } })
    fireEvent.change(screen.getByLabelText("Salaire fixe"), { target: { value: "200 000" } })
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }))
    await waitFor(() => expect(updateTeacher).toHaveBeenCalledWith("t1", expect.objectContaining({ phone: "2250701234567", monthlySalary: 200000 })))
    expect(await screen.findByRole("button", { name: "Modifier" })).toBeInTheDocument()
  })

  it("affiche l'erreur du serveur sous le champ concerné", async () => {
    const error = new AxiosError("conflict", "409", undefined, undefined, {
      status: 409, statusText: "", headers: {}, config: {} as never, data: { code: "EMAIL_ALREADY_EXISTS", error: "Cet email est déjà utilisé" },
    })
    vi.mocked(updateTeacher).mockRejectedValue(error)
    renderTab()
    fireEvent.click(await screen.findByRole("button", { name: "Modifier" }))
    fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "autre@demo.example" } })
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }))
    expect(await screen.findByText("Cet email est déjà utilisé")).toBeInTheDocument()
  })

  it("demande confirmation avant d'annuler des modifications, sans confirmer s'il n'y en a pas", async () => {
    renderTab()
    fireEvent.click(await screen.findByRole("button", { name: "Modifier" }))
    fireEvent.click(await screen.findByRole("button", { name: "Annuler" }))
    expect(await screen.findByRole("button", { name: "Modifier" })).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Modifier" }))
    fireEvent.change(await screen.findByLabelText("Salaire fixe"), { target: { value: "190000" } })
    await waitFor(() => expect(onDirtyChange).toHaveBeenCalledWith(true))
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }))
    expect(await screen.findByText("Abandonner les modifications ?")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Abandonner" }))
    expect(await screen.findByRole("button", { name: "Modifier" })).toBeInTheDocument()
  })

  it("ouvre directement l'édition quand l'en-tête demande d'ajouter le téléphone", async () => {
    renderTab({ editPhoneRequest: 1 })
    expect(await screen.findByLabelText("Téléphone")).toBeInTheDocument()
  })

  it("réinitialise le mot de passe après confirmation", async () => {
    vi.mocked(resetTeacherPassword).mockResolvedValue({ emailSent: true, email: "m@demo.example", plainPassword: "Tmp-1234" })
    renderTab()
    fireEvent.click(await screen.findByRole("button", { name: "Réinitialiser le mot de passe" }))
    expect(resetTeacherPassword).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole("button", { name: "Confirmer la réinitialisation" }))
    await waitFor(() => expect(resetTeacherPassword).toHaveBeenCalledWith("t1"))
    expect(await screen.findByText("Tmp-1234")).toBeInTheDocument()
  })

  it("propose de réessayer si le chargement échoue", async () => {
    vi.mocked(getTeacherById).mockRejectedValue(new Error("x"))
    renderTab()
    expect(await screen.findByRole("button", { name: /Réessayer/ })).toBeInTheDocument()
  })
})

describe("helpers Infos", () => {
  it("ne rattache à un champ que les erreurs serveur connues", () => {
    const make = (code: string) => new AxiosError("x", "400", undefined, undefined, { status: 400, statusText: "", headers: {}, config: {} as never, data: { code, error: "msg" } })
    expect(resolveTeacherFieldError(make("PHONE_ALREADY_EXISTS"))?.field).toBe("phone")
    expect(resolveTeacherFieldError(make("MONTHLY_SALARY_REQUIRED"))?.field).toBe("monthlySalary")
    expect(resolveTeacherFieldError(make("BAD_REQUEST"))).toBeNull()
    expect(resolveTeacherFieldError(new Error("x"))).toBeNull()
  })

  it("n'ajoute l'auteur à la dernière modification que s'il existe", () => {
    expect(formatLastUpdate({ updatedAt: "2026-10-01T18:47:00Z", updatedByName: "Awa Koné" })).toBe("Dernière modification le 01/10/2026 à 18:47 par Awa Koné")
    expect(formatLastUpdate({ updatedAt: null, updatedByName: null })).toBeNull()
  })
})
