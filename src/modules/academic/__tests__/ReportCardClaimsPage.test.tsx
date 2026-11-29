import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  permissions: ["report_cards.view", "report_cards.publish"] as string[],
  desktop: true,
  listClaims: vi.fn(), createClaim: vi.fn(), decideClaim: vi.fn(), cancelClaim: vi.fn(), closeClaim: vi.fn(),
  detail: vi.fn(), listStudents: vi.fn(),
}))

vi.mock("@/shared/hooks/usePermissions", () => ({
  usePermissions: () => ({ hasPermission: (key: string) => mocks.permissions.includes(key) }),
}))
vi.mock("@/shared/hooks/useMediaQuery", () => ({ useMediaQuery: () => mocks.desktop }))
vi.mock("@/shared/store/auth.store", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector({ user: { id: "user-1", role: "director" } }),
}))
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock("@/modules/academic/academic.api", () => ({
  listSchoolYears: vi.fn().mockResolvedValue([{ id: "year-1", label: "2026–2027", status: "active" }]),
  listGradingPeriods: vi.fn().mockResolvedValue([{ id: "period-1", schoolYearId: "year-1", label: "Trimestre 1", startDate: "2026-09-01", endDate: "2026-12-31" }]),
  listGradingPeriodsForYear: vi.fn().mockResolvedValue([{ id: "period-1", schoolYearId: "year-1", label: "Trimestre 1", startDate: "2026-09-01", endDate: "2026-12-31" }]),
  listClasses: vi.fn().mockResolvedValue({ classes: [{ id: "class-1", name: "6ème A", schoolYear: { id: "year-1" }, level: { id: "level-1" } }] }),
  listReportCardClasses: vi.fn().mockResolvedValue([{ id: "class-1", name: "6ème A", isActive: true, level: { id: "level-1" } }]),
  listSubjects: vi.fn().mockResolvedValue([{ id: "subject-1", name: "Anglais", levelId: "level-1" }]),
  listReportCardClaims: (...args: unknown[]) => mocks.listClaims(...args),
  listReportCardClaimStudents: (...args: unknown[]) => mocks.listStudents(...args),
  createReportCardClaim: (...args: unknown[]) => mocks.createClaim(...args),
  decideReportCardClaim: (...args: unknown[]) => mocks.decideClaim(...args),
  cancelReportCardClaim: (...args: unknown[]) => mocks.cancelClaim(...args),
  closeReportCardClaim: (...args: unknown[]) => mocks.closeClaim(...args),
  getReportCardClaimDetail: (...args: unknown[]) => mocks.detail(...args),
}))

import ReportCardClaimsPage from "@/modules/academic/ReportCardClaimsPage"

const claim = {
  id: "claim-1", class_id: "class-1", class_name: "6ème A", subject_id: "subject-1",
  student_id: "student-1", student_name: "KOUAMÉ Serge", student_matricule: "DEMO-0014",
  subject_name: "Anglais", grading_period_id: "period-1", period_label: "Trimestre 1", school_year_id: "year-1",
  status: "open", phase: "before", reason: "Erreur sur une note saisie signalée",
  requested_by_user_id: "user-2", requested_by_name: "Secrétariat", decided_by_name: null, decision_reason: null,
  teacher_names: ["KONÉ Awa"], teacher_outcome: null, teacher_response: null,
  created_at: "2026-11-18T09:00:00Z", decided_at: null, revalidated_at: null, teacher_responded_at: null,
  cancelled_at: null, closed_at: null, regenerated_at: null, republished_at: null,
}

const renderPage = (entry = "/academic/report-card-claims") => render(<MemoryRouter initialEntries={[entry]}>
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ReportCardClaimsPage />
  </QueryClientProvider>
</MemoryRouter>)

/** Panneau de détail, une fois la réclamation chargée (le panneau existe dès le premier rendu). */
const loadedDetail = async () => {
  const detail = await screen.findByRole("region", { name: "Détail de la réclamation" })
  await within(detail).findByRole("heading", { level: 2 })
  return detail
}

describe("ReportCardClaimsPage", () => {
  beforeAll(() => {
    Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() })
    Object.defineProperty(Element.prototype, "hasPointerCapture", { configurable: true, value: vi.fn() })
  })
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.desktop = true
    mocks.permissions = ["report_cards.view", "report_cards.publish"]
    mocks.listClaims.mockResolvedValue([claim])
    mocks.createClaim.mockResolvedValue({ id: "claim-2", status: "approved", phase: "before" })
    mocks.decideClaim.mockResolvedValue({ status: "approved" })
    mocks.cancelClaim.mockResolvedValue({ id: "claim-1", status: "cancelled" })
    mocks.closeClaim.mockResolvedValue({ id: "claim-1", closed: true })
    mocks.listStudents.mockResolvedValue([{ id: "student-1", fullName: "KOUAMÉ Serge" }])
    mocks.detail.mockResolvedValue({ claim, timeline: [
      { id: "a1", operation: "claim_created", created_at: "2026-11-18T09:00:00Z", actor_name: "Secrétariat",
        student_name: null, evaluation_label: null, old_value: null, new_value: { reason: "Erreur sur une note saisie signalée" } },
      { id: "a2", operation: "averages_recalculated", created_at: "2026-11-18T09:00:00Z", actor_name: "KONÉ Awa",
        student_name: null, evaluation_label: null, old_value: null, new_value: [{ average: 12 }] },
    ] })
  })

  it("présélectionne l’année active et la période courante, puis ouvre la première réclamation à traiter", async () => {
    renderPage()
    await waitFor(() => expect(mocks.listClaims).toHaveBeenCalledWith(expect.objectContaining({
      schoolYearId: "year-1", gradingPeriodId: "period-1",
    })))
    expect(await screen.findByRole("tab", { name: /À traiter\s*1/, selected: true })).toBeInTheDocument()
    const detail = screen.getByRole("region", { name: "Détail de la réclamation" })
    expect(within(detail).getByRole("heading", { name: "Anglais · 6ème A" })).toBeInTheDocument()
    expect(within(detail).getByText("KONÉ Awa")).toBeInTheDocument()
    expect(await within(detail).findByText("Réclamation signalée")).toBeInTheDocument()
  })

  it("n’affiche jamais d’identifiant ni de code technique dans l’historique", async () => {
    renderPage()
    const detail = await loadedDetail()
    await within(detail).findByText("Réclamation signalée")
    expect(detail.textContent).not.toMatch(/averages_|claim_created|[0-9a-f]{8}-[0-9a-f]{4}|\{"/)
  })

  it("envoie au professeur sans message obligatoire, puis range la réclamation chez le professeur", async () => {
    renderPage()
    const detail = await loadedDetail()
    expect(within(detail).getByRole("button", { name: "Refuser" })).toBeDisabled()
    // Une fois envoyée, la réclamation passe dans la file « Chez le professeur ».
    mocks.listClaims.mockResolvedValue([{ ...claim, status: "approved" }])
    fireEvent.click(within(detail).getByRole("button", { name: "Envoyer au professeur" }))
    await waitFor(() => expect(mocks.decideClaim).toHaveBeenCalledWith("claim-1", {
      decision: "approved", reason: "Erreur sur une note saisie signalée",
    }))
    expect(await screen.findByRole("tab", { name: /Chez le professeur\s*1/, selected: true })).toBeInTheDocument()
  })

  it("refuse avec un motif d’au moins 10 caractères", async () => {
    renderPage()
    const detail = await loadedDetail()
    fireEvent.change(within(detail).getByLabelText("Message de décision"), { target: { value: "court" } })
    expect(within(detail).getByRole("button", { name: "Refuser" })).toBeDisabled()
    fireEvent.change(within(detail).getByLabelText("Message de décision"), { target: { value: "Note vérifiée avec le parent" } })
    fireEvent.click(within(detail).getByRole("button", { name: "Refuser" }))
    await waitFor(() => expect(mocks.decideClaim).toHaveBeenCalledWith("claim-1", {
      decision: "refused", reason: "Note vérifiée avec le parent",
    }))
  })

  it("annonce le retrait des bulletins publiés et bloque l’envoi sans le droit exceptionnel", async () => {
    mocks.listClaims.mockResolvedValue([{ ...claim, status: "pending_exceptional_authorization", phase: "published" }])
    renderPage()
    const detail = await loadedDetail()
    expect(within(detail).getByText(/retire tous les bulletins publiés/)).toBeInTheDocument()
    expect(within(detail).getByRole("button", { name: "Envoyer au professeur" })).toBeDisabled()
  })

  it("range les réclamations par file et guide vers la régénération", async () => {
    mocks.listClaims.mockResolvedValue([
      { ...claim, id: "claim-a", status: "approved" },
      { ...claim, id: "claim-b", status: "corrected", phase: "published", subject_name: "Mathématiques", teacher_outcome: "corrected" },
      { ...claim, id: "claim-c", status: "cancelled", student_name: null },
    ])
    renderPage()
    expect(await screen.findByRole("tab", { name: /À traiter\s*1/ })).toHaveAttribute("aria-selected", "true")
    expect(screen.getByRole("tab", { name: /Chez le professeur\s*1/ })).toBeInTheDocument()
    expect(screen.getByRole("tab", { name: /Terminées\s*1/ })).toBeInTheDocument()
    const detail = screen.getByRole("region", { name: "Détail de la réclamation" })
    expect(within(detail).getByRole("link", { name: /Régénérer les bulletins de 6ème A/ }))
      .toHaveAttribute("href", "/academic/report-cards?schoolYearId=year-1&gradingPeriodId=period-1&classId=class-1")
    expect(within(detail).getByText("Note corrigée")).toBeInTheDocument()
  })

  it("garde une réclamation répondue dans « À traiter » jusqu’à sa clôture, puis la range dans « Terminées »", async () => {
    const answered = { ...claim, status: "corrected", teacher_outcome: "grade_maintained", teacher_response: "Copie revue.",
      teacher_responded_at: "2026-11-18T11:00:00Z" }
    mocks.listClaims.mockResolvedValue([answered])
    renderPage()
    expect(await screen.findByRole("tab", { name: /À traiter\s*1/, selected: true })).toBeInTheDocument()
    const detail = await loadedDetail()
    expect(within(detail).getByText("Copie revue.")).toBeInTheDocument()
    mocks.listClaims.mockResolvedValue([{ ...answered, closed_at: "2026-11-18T12:00:00Z" }])
    fireEvent.click(within(detail).getByRole("button", { name: "Clôturer la réclamation" }))
    await waitFor(() => expect(mocks.closeClaim).toHaveBeenCalledWith("claim-1"))
    expect(await screen.findByRole("tab", { name: /Terminées\s*1/, selected: true })).toBeInTheDocument()
    expect(screen.getByRole("tab", { name: /À traiter\s*0/ })).toBeInTheDocument()
  })

  it("ouvre la réclamation visée par le lien de la cloche", async () => {
    mocks.listClaims.mockResolvedValue([claim, { ...claim, id: "claim-teacher", status: "approved", subject_name: "SVT" }])
    renderPage("/academic/report-card-claims?claimId=claim-teacher")
    expect(await screen.findByRole("tab", { name: /Chez le professeur\s*1/, selected: true })).toBeInTheDocument()
    const detail = screen.getByRole("region", { name: "Détail de la réclamation" })
    expect(within(detail).getByRole("heading", { name: "SVT · 6ème A" })).toBeInTheDocument()
    expect(within(detail).getByText(/KONÉ Awa a été prévenu/)).toBeInTheDocument()
  })

  describe("avec beaucoup de réclamations", () => {
    const shownClaims = () => within(screen.getByRole("region", { name: "Files de réclamations" })).queryAllByRole("button", { name: /^Voir la réclamation/ })
    const many = Array.from({ length: 40 }, (_, index) => ({ ...claim, id: `claim-${index}`, subject_name: `Matière ${index}` }))

    it("n'affiche d'abord que les plus récentes, puis tout sur demande", async () => {
      mocks.listClaims.mockResolvedValue(many)
      renderPage()
      await waitFor(() => expect(shownClaims()).toHaveLength(15))
      expect(screen.getByRole("tab", { name: /À traiter\s*40/ })).toBeInTheDocument()
      fireEvent.click(screen.getByRole("button", { name: "Afficher tout (25 autres)" }))
      await waitFor(() => expect(shownClaims()).toHaveLength(40))
      fireEvent.click(screen.getByRole("button", { name: "Afficher moins" }))
      await waitFor(() => expect(shownClaims()).toHaveLength(15))
    })

    it("garde visible la réclamation ouverte par lien même au-delà de l'aperçu", async () => {
      mocks.listClaims.mockResolvedValue(many)
      renderPage("/academic/report-card-claims?claimId=claim-39")
      expect(await screen.findByRole("button", { name: /Voir la réclamation Matière 39/ })).toBeInTheDocument()
      expect(shownClaims()).toHaveLength(40)
    })
  })

  it("annule une réclamation non envoyée après confirmation", async () => {
    renderPage()
    const detail = await loadedDetail()
    fireEvent.click(within(detail).getByRole("button", { name: "Annuler la réclamation" }))
    const confirm = await screen.findByRole("alertdialog", { name: "Annuler cette réclamation ?" })
    fireEvent.click(within(confirm).getByRole("button", { name: "Annuler la réclamation" }))
    await waitFor(() => expect(mocks.cancelClaim).toHaveBeenCalledWith("claim-1"))
  })

  it("ouvre le détail dans un panneau sur mobile", async () => {
    mocks.desktop = false
    renderPage()
    expect(screen.queryByRole("region", { name: "Détail de la réclamation" })).not.toBeInTheDocument()
    fireEvent.click(await screen.findByRole("button", { name: "Voir la réclamation Anglais, KOUAMÉ Serge" }))
    expect(await screen.findByRole("dialog", { name: "Détail de la réclamation" })).toBeInTheDocument()
  })

  it("valide les champs manquants avant de créer", async () => {
    mocks.listClaims.mockResolvedValue([])
    renderPage()
    expect(await screen.findByText("Aucune réclamation")).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole("button", { name: "Nouvelle réclamation" })[0]!)
    const dialog = screen.getByRole("dialog", { name: "Nouvelle réclamation" })
    expect(within(dialog).getByText("Le professeur de la matière sera prévenu immédiatement.")).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole("button", { name: "Envoyer au professeur" }))
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Choisissez une classe, une période et une matière dont les moyennes sont validées.")
    expect(within(dialog).getByLabelText("Motif détaillé")).toHaveAttribute("aria-invalid", "true")
    expect(mocks.createClaim).not.toHaveBeenCalled()
  })

  it("ouvre le formulaire prérempli depuis la page Bulletins et crée une réclamation de classe", async () => {
    mocks.listClaims.mockResolvedValue([])
    renderPage("/academic/report-card-claims?schoolYearId=year-1&gradingPeriodId=period-1&classId=class-1&subjectId=subject-1")
    const dialog = await screen.findByRole("dialog", { name: "Nouvelle réclamation" })
    expect(within(dialog).getByRole("combobox", { name: "Classe" })).toHaveTextContent("6ème A")
    await waitFor(() => expect(within(dialog).getByRole("combobox", { name: "Matière" })).toHaveTextContent("Anglais"))
    fireEvent.click(within(dialog).getByRole("button", { name: "Toute la classe" }))
    fireEvent.change(within(dialog).getByLabelText("Motif détaillé"), { target: { value: "Moyenne de classe incohérente" } })
    fireEvent.click(within(dialog).getByRole("button", { name: "Envoyer au professeur" }))
    await waitFor(() => expect(mocks.createClaim).toHaveBeenCalledWith({
      classId: "class-1", subjectId: "subject-1", gradingPeriodId: "period-1", reason: "Moyenne de classe incohérente",
      studentId: undefined,
    }))
  })

  it("explique au personnel sans droit de décision que la direction validera", async () => {
    mocks.permissions = ["report_cards.view"]
    renderPage()
    const detail = await loadedDetail()
    expect(within(detail).queryByRole("button", { name: "Envoyer au professeur" })).not.toBeInTheDocument()
    expect(within(detail).getByText(/doit décider de cette réclamation/)).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole("button", { name: "Nouvelle réclamation" })[0]!)
    expect(screen.getByRole("button", { name: "Enregistrer la réclamation" })).toBeInTheDocument()
  })
})
