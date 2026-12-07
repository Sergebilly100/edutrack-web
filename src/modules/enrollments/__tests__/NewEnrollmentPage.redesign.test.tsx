import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { BrowserRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { ApiError } from "@/shared/api/api-error"

const mocks = vi.hoisted(() => ({
  getEnrollment: vi.fn(), createEnrollment: vi.fn(), updateEnrollment: vi.fn(), verify: vi.fn(),
  listDocuments: vi.fn(), upload: vi.fn(), download: vi.fn(),
  createStudent: vi.fn(), getStudent: vi.fn(), updateStudent: vi.fn(),
  years: vi.fn(), levels: vi.fn(), classes: vi.fn(), toast: vi.fn(),
}))
vi.mock("../enrollments.api", async (original) => ({
  ...(await original<typeof import("../enrollments.api")>()),
  getEnrollment: mocks.getEnrollment, createEnrollment: mocks.createEnrollment, updateEnrollment: mocks.updateEnrollment,
  verifyStudentDocuments: mocks.verify, listStudentDocuments: mocks.listDocuments, uploadStudentDocument: mocks.upload,
  getStudentDocumentDownloadUrl: mocks.download,
}))
vi.mock("@/modules/students/students.api", () => ({ createStudent: mocks.createStudent, getStudentById: mocks.getStudent, updateStudent: mocks.updateStudent }))
vi.mock("@/modules/academic/academic.api", () => ({ listSchoolYears: mocks.years, listLevels: mocks.levels, listClasses: mocks.classes }))
vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => true }) }))
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }))

import NewEnrollmentPage from "../NewEnrollmentPage"

const student = {
  id: "student-1", firstName: "Mohamed Ady", lastName: "Koffi", birthDate: "2014-03-14", matricule: "ETS-1",
  classId: "class-1", className: "6ème 1", sex: "M", nationality: "CI", birthPlace: "Abidjan",
  parentName: null as string | null, parentPhone: null as string | null, parentEmail: null, parentName2: null as string | null, parentPhone2: null as string | null,
}
const document_ = (over: Record<string, unknown> = {}) => ({
  id: "doc-1", studentId: "student-1", documentTypeId: "type-1", documentTypeName: "Extrait de naissance",
  isMandatory: true, isActive: true, status: "missing", fileUrl: null, r2Key: null, providedAt: null, notes: null, ...over,
})

function mount(path = "/enrollments/new") {
  window.history.replaceState({ idx: 0 }, "", path)
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <BrowserRouter>
        <Routes>
          <Route path="/enrollments/new" element={<NewEnrollmentPage />} />
          <Route path="/enrollments/:enrollmentId/edit" element={<NewEnrollmentPage />} />
          <Route path="/enrollments" element={<p>Liste des inscriptions</p>} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>,
  )
}
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const tick = () => new Promise((resolve) => setTimeout(resolve, 50))
async function choose(name: string, option: RegExp | string) {
  await waitFor(() => expect(screen.getByRole("combobox", { name })).toBeEnabled())
  fireEvent.keyDown(screen.getByRole("combobox", { name }), { key: "ArrowDown" })
  fireEvent.click(await screen.findByRole("option", { name: option }))
  await tick()
}
async function chooseCountry() {
  fireEvent.keyDown(screen.getByLabelText("Nationalité *"), { key: "ArrowDown" })
  fireEvent.click(await screen.findByRole("option", { name: "Côte d'Ivoire" }))
  await tick()
}
async function fillAll() {
  await screen.findByText("2026-2027")
  type("Nom *", "Koffi"); type("Prénom *", "Mohamed Ady"); type("Lieu de naissance *", "Abidjan")
  fireEvent.click(screen.getByRole("radio", { name: "Masculin" }))
  await choose("Classe visée *", /6ème 1/)
  await chooseCountry()
}
const submitButton = () => screen.getByRole("button", { name: /continuer$/ })
const recap = () => screen.getByRole("complementary", { name: "Récapitulatif du dossier" })

async function openDocuments() {
  mount("/enrollments/enrollment-1/edit")
  const save = await screen.findByRole("button", { name: "Enregistrer et continuer" })
  await waitFor(() => expect(save).toBeEnabled())
  fireEvent.click(save)
  await screen.findByRole("heading", { name: "Documents requis" })
}
const row = (name = "Extrait de naissance") => screen.findByRole("listitem", { name })
const pick = (element: HTMLElement, name = "extrait.pdf") => fireEvent.change(element.querySelector('input[type="file"]')!, {
  target: { files: [new File([new Uint8Array(240 * 1024)], name, { type: "application/pdf" })] },
})

beforeEach(() => {
  vi.clearAllMocks()
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() })
  const levels = [{ id: "level-6", name: "6ème" }, { id: "level-5", name: "5ème" }]
  mocks.years.mockResolvedValue([{ id: "year-1", label: "2026-2027", status: "active" }])
  mocks.levels.mockResolvedValue(levels)
  mocks.classes.mockResolvedValue({ activeSchoolYear: { id: "year-1" }, classes: [
    { id: "class-1", name: "6ème 1", isActive: true, level: levels[0], studentCount: 2 },
    { id: "class-2", name: "5ème A", isActive: true, level: levels[1], studentCount: 0 },
  ] })
  mocks.getEnrollment.mockResolvedValue({ id: "enrollment-1", studentId: "student-1", classId: "class-1", className: "6ème 1", schoolYearId: "year-1", schoolYearLabel: "2026-2027", status: "pending_cashier", isRepeating: false })
  mocks.getStudent.mockResolvedValue(student)
  mocks.createStudent.mockResolvedValue({ id: "student-1" })
  mocks.createEnrollment.mockResolvedValue({ enrollment: { id: "enrollment-1", studentId: "student-1", classId: "class-1", className: "6ème 1" }, missingMandatoryDocuments: [], documentWarning: null })
  mocks.updateStudent.mockResolvedValue({ id: "student-1" })
  mocks.updateEnrollment.mockResolvedValue({ id: "enrollment-1", studentId: "student-1", classId: "class-1", className: "6ème 1" })
  mocks.listDocuments.mockResolvedValue([document_()])
})

describe("Nouvelle inscription · étape 1", () => {
  it("décompte les champs obligatoires et les nomme jusqu’à ce que le dossier soit prêt", async () => {
    mount()
    expect(await screen.findByText("1 / 7 champs obligatoires")).toBeInTheDocument()
    expect(screen.getByText("Il reste le nom, le prénom, le lieu de naissance, le sexe, la nationalité et la classe visée.")).toBeInTheDocument()
    expect(submitButton()).toBeDisabled()
    expect(within(recap()).getByText("Étape suivante")).toBeInTheDocument()
    await fillAll()
    expect(screen.getByText("7 / 7 champs obligatoires")).toBeInTheDocument()
    expect(screen.getByText("Les informations sont prêtes pour la suite du dossier.")).toBeInTheDocument()
    expect(within(recap()).getByText("6ème · 6ème 1")).toBeInTheDocument()
    expect(submitButton()).toBeEnabled()
  })

  it("signale un champ quitté, puis tout à la tentative d’envoi avec le focus sur le premier", async () => {
    mount()
    await screen.findByText("2026-2027")
    const firstName = screen.getByLabelText("Prénom *")
    expect(firstName).not.toHaveAttribute("aria-invalid")
    fireEvent.blur(firstName)
    expect(firstName).toHaveAttribute("aria-invalid", "true")
    expect(firstName).toHaveAccessibleDescription("Renseignez le prénom.")
    fireEvent.keyDown(firstName, { key: "Enter" })
    expect(screen.getByLabelText("Nom *")).toHaveFocus()
    expect(screen.getByText("Choisissez le sexe.")).toBeInTheDocument()
    expect(screen.getByText("Choisissez une classe.")).toBeInTheDocument()
    expect(mocks.createStudent).not.toHaveBeenCalled()
  })

  it("exige ensemble le nom et le téléphone de chaque parent", async () => {
    mount()
    await fillAll()
    type("Nom du parent", "Parent Koffi")
    fireEvent.blur(screen.getByLabelText("Téléphone"))
    expect(screen.getByLabelText("Téléphone")).toHaveAccessibleDescription("Complétez le nom et le téléphone du parent, ou laissez les deux champs vides.")
    expect(submitButton()).toBeDisabled()
    type("Téléphone", "2250700000000")
    expect(submitButton()).toBeEnabled()
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un second parent" }))
    type("Second téléphone", "2250500000000")
    fireEvent.blur(screen.getByLabelText("Nom du second parent"))
    expect(screen.getByLabelText("Nom du second parent")).toHaveAccessibleDescription("Complétez le nom et le téléphone du second parent, ou laissez les deux champs vides.")
    expect(submitButton()).toBeDisabled()
    type("Second téléphone", "")
    expect(screen.getByLabelText("Nom du second parent")).toBeInTheDocument()
    expect(submitButton()).toBeEnabled()
  })

  it("ne propose que les classes du niveau choisi", async () => {
    mount()
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Classe visée *" })).toBeEnabled())
    expect(screen.getByRole("combobox", { name: "Classe visée *" })).toHaveAccessibleDescription("Les classes proposées dépendent du niveau.")
    await choose("Niveau visé", "5ème")
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Classe visée *" }), { key: "ArrowDown" })
    expect(await screen.findByRole("option", { name: /5ème A/ })).toBeInTheDocument()
    expect(screen.queryByRole("option", { name: /6ème 1/ })).not.toBeInTheDocument()
  })

  it("ouvre d’emblée le second parent déjà renseigné, sans bloquer un ancien contact incomplet non modifié", async () => {
    mocks.getStudent.mockResolvedValue({ ...student, parentPhone2: "2250500000000" })
    mount("/enrollments/enrollment-1/edit")
    expect(await screen.findByLabelText("Second téléphone")).toHaveValue("05 00 00 00 00")
    await waitFor(() => expect(submitButton()).toBeEnabled())
    type("Second téléphone", "2250500000001")
    expect(submitButton()).toBeDisabled()
  })

  it("place le refus du matricule sur le champ, et les autres refus en bannière, saisie conservée", async () => {
    mocks.createStudent
      .mockRejectedValueOnce(new ApiError("Ce matricule est déjà utilisé par un autre élève", { status: 409, code: "MATRICULE_ALREADY_EXISTS" }))
      .mockRejectedValueOnce(new Error("Le serveur est indisponible."))
    mount()
    await fillAll()
    type("Matricule (facultatif)", "ETS-1")
    fireEvent.click(submitButton())
    const matricule = screen.getByLabelText("Matricule (facultatif)")
    await waitFor(() => expect(matricule).toHaveAttribute("aria-invalid", "true"))
    expect(matricule).toHaveFocus()
    expect(matricule).toHaveAccessibleDescription(/déjà utilisé/)
    expect(screen.getByLabelText("Nom *")).toHaveValue("Koffi")
    type("Matricule (facultatif)", "ETS-2")
    await waitFor(() => expect(submitButton()).toBeEnabled())
    fireEvent.click(submitButton())
    await waitFor(() => expect(screen.getAllByRole("alert").some((alert) => alert.textContent?.includes("Le serveur est indisponible."))).toBe(true))
    expect(matricule).not.toHaveAttribute("aria-invalid")
    expect(matricule).toHaveValue("ETS-2")
  })

  it("n’envoie qu’une fois malgré deux envois rapprochés", async () => {
    mocks.createStudent.mockReturnValue(new Promise(() => {}))
    mount()
    await fillAll()
    const form = screen.getByRole("form", { name: "Élève et classe" })
    fireEvent.submit(form); fireEvent.submit(form)
    await waitFor(() => expect(screen.getByRole("button", { name: /Création du dossier/ })).toBeDisabled())
    expect(mocks.createStudent).toHaveBeenCalledTimes(1)
  })

  it("demande confirmation avant de quitter une saisie non enregistrée", async () => {
    mount()
    await screen.findByText("2026-2027")
    type("Nom *", "Koffi")
    fireEvent.click(screen.getByRole("link", { name: "Retour" }))
    const dialog = await screen.findByRole("dialog", { name: "Quitter sans enregistrer ?" })
    fireEvent.click(within(dialog).getByRole("button", { name: "Rester sur la page" }))
    expect(screen.getByLabelText("Nom *")).toHaveValue("Koffi")
    fireEvent.click(screen.getByRole("link", { name: "Retour" }))
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Quitter la page" }))
    expect(await screen.findByText("Liste des inscriptions")).toBeInTheDocument()
  })

  it("quitte sans question tant que rien n’est saisi", async () => {
    mount()
    await screen.findByText("2026-2027")
    fireEvent.click(screen.getByRole("link", { name: "Retour" }))
    expect(await screen.findByText("Liste des inscriptions")).toBeInTheDocument()
  })

  it("bloque l’envoi hors ligne en gardant la saisie", async () => {
    mount()
    await fillAll()
    act(() => { window.dispatchEvent(new Event("offline")) })
    expect(screen.getByText(/Vous êtes hors ligne\. La saisie est conservée/)).toBeInTheDocument()
    expect(submitButton()).toBeDisabled()
    act(() => { window.dispatchEvent(new Event("online")) })
    expect(submitButton()).toBeEnabled()
  })

  it("nomme les groupes de choix, les cartes et l’étape en cours", async () => {
    mount()
    await screen.findByText("2026-2027")
    expect(screen.getByRole("radiogroup", { name: "Sexe *" })).toBeInTheDocument()
    expect(screen.getByRole("radiogroup", { name: "Redoublant pour cette année scolaire *" })).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: "Non" })).toBeChecked()
    for (const name of ["Identité de l’élève", "Affectation", "Contact parent"]) expect(screen.getByRole("region", { name })).toBeInTheDocument()
    const current = screen.getByRole("list", { name: "Progression de l’inscription" }).querySelector('[aria-current="step"]')
    expect(current).toHaveTextContent("Élève et classe")
    await waitFor(() => expect(submitButton()).toHaveAccessibleDescription(/champs obligatoires restants/))
  })
})

describe("Nouvelle inscription · étape 2", () => {
  it("présente nom, badges puis aide, avec le bandeau ambre et l’avertissement sous le bouton", async () => {
    mocks.listDocuments.mockResolvedValue([document_(), document_({ id: "doc-2", documentTypeId: "type-2", documentTypeName: "Photo d’identité", isMandatory: false })])
    await openDocuments()
    const missing = await row()
    expect(missing.textContent).toMatch(/Extrait de naissance.*Obligatoire.*Manquante.*10 Mo maximum/)
    expect(within(missing).getByRole("button", { name: "Photo ou fichier" })).toBeInTheDocument()
    expect(missing.querySelector('input[type="file"]')).toHaveAttribute("accept", "image/*,application/pdf")
    expect(missing.querySelector('input[type="file"]')).toHaveAttribute("capture", "environment")
    expect((await row("Photo d’identité")).textContent).toContain("Facultatif")
    const banner = screen.getByText("1 pièce obligatoire manquante", { selector: "p" }).closest("[data-complete]")
    expect(banner).toHaveAttribute("data-complete", "false")
    expect(banner).toHaveClass("bg-warning-tint")
    const finish = screen.getByRole("button", { name: "Terminer le dossier" })
    const note = screen.getByText("Le dossier sera enregistré comme incomplet.")
    expect(finish.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(finish).toBeEnabled()
    expect(within(recap()).getByText("KOFFI Mohamed Ady")).toBeInTheDocument()
    expect(within(recap()).getByText("6ème 1 · 2026-2027")).toBeInTheDocument()
    expect(within(recap()).getByText("Informations enregistrées")).toBeInTheDocument()
    expect(within(recap()).getByRole("heading", { name: "Et ensuite ?" })).toBeInTheDocument()
  })

  it("passe au vert et permet de voir et remplacer une pièce reçue", async () => {
    mocks.listDocuments.mockResolvedValue([document_({ status: "provided", r2Key: "k", providedAt: "2026-12-01T10:00:00Z" })])
    mocks.download.mockResolvedValue("https://files.test/doc")
    const open = vi.spyOn(window, "open").mockReturnValue(null)
    await openDocuments()
    const received = await row()
    expect(received.textContent).toMatch(/Reçue.*Ajoutée le 01\/12\/2026/)
    expect(within(received).getByRole("button", { name: "Remplacer" })).toBeInTheDocument()
    fireEvent.click(within(received).getByRole("button", { name: "Voir le document : Extrait de naissance" }))
    await waitFor(() => expect(open).toHaveBeenCalledWith("https://files.test/doc", "_blank", "noopener,noreferrer"))
    expect(screen.getByText("Toutes les pièces obligatoires sont reçues")).toBeInTheDocument()
    expect(within(recap()).getByText("1 / 1 pièce obligatoire reçue")).toBeInTheDocument()
    expect(screen.queryByText("Le dossier sera enregistré comme incomplet.")).not.toBeInTheDocument()
    open.mockRestore()
  })

  it("met à jour la ligne et le bandeau dès la fin de l’envoi, avec le nom et la taille", async () => {
    let finish!: () => void
    mocks.upload.mockReturnValue(new Promise<void>((resolve) => { finish = resolve }))
    await openDocuments()
    pick(await row())
    expect(await screen.findByText("Envoi en cours…")).toBeInTheDocument()
    mocks.listDocuments.mockResolvedValue([document_({ status: "provided", r2Key: "k" })])
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledWith("student-1", "type-1", expect.any(File)))
    await act(async () => { finish() })
    expect(await screen.findByText(/extrait\.pdf · 240.Ko/)).toBeInTheDocument()
    expect(screen.getByText("Toutes les pièces obligatoires sont reçues")).toBeInTheDocument()
  })

  it("affiche l’échec sur la ligne et réessaie avec le même fichier", async () => {
    mocks.upload.mockRejectedValueOnce(new Error("Le stockage des documents est indisponible.")).mockResolvedValue({})
    await openDocuments()
    pick(await row())
    const retry = await screen.findByRole("button", { name: "Réessayer" })
    expect(within(await row()).getByRole("alert")).toHaveTextContent("Le stockage des documents est indisponible.")
    fireEvent.click(retry)
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(2))
    expect(mocks.upload.mock.calls[1]![2].name).toBe("extrait.pdf")
    await waitFor(() => expect(screen.queryByRole("button", { name: "Réessayer" })).not.toBeInTheDocument())
  })

  it("garde la pièce reçue tant que son remplacement n’a pas réussi", async () => {
    mocks.listDocuments.mockResolvedValue([document_({ status: "provided", r2Key: "k" })])
    mocks.upload.mockRejectedValue(new Error("Envoi interrompu."))
    await openDocuments()
    pick(await row(), "nouveau.pdf")
    expect(await screen.findByText("Envoi interrompu.", { selector: "span" })).toBeInTheDocument()
    expect((await row()).textContent).toContain("Reçue")
    expect(screen.getByRole("button", { name: "Voir le document : Extrait de naissance" })).toBeInTheDocument()
  })

  it("propose de recharger les pièces quand la lecture échoue", async () => {
    mocks.listDocuments.mockRejectedValue(new Error("indisponible"))
    await openDocuments()
    const retry = await screen.findByRole("button", { name: "Réessayer" })
    mocks.listDocuments.mockResolvedValue([document_()])
    fireEvent.click(retry)
    expect(await row()).toBeInTheDocument()
  })

  it("revient à l’étape 1 avec les données conservées", async () => {
    await openDocuments()
    fireEvent.click(screen.getByRole("button", { name: "Modifier les informations" }))
    expect(screen.getByLabelText("Nom *")).toHaveValue("Koffi")
    expect(screen.getByLabelText("Lieu de naissance *")).toHaveValue("Abidjan")
    expect(screen.getByRole("radio", { name: "Masculin" })).toBeChecked()
    expect(screen.getByRole("combobox", { name: "Classe visée *" })).toHaveTextContent("6ème 1")
  })
})
