import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  getYearResults: vi.fn(), updateStudent: vi.fn(), getParentAccess: vi.fn(),
  listPayments: vi.fn(), getSchedule: vi.fn(), listPlans: vi.fn(), listClasses: vi.fn(),
  listStudentDocuments: vi.fn(), listDocuments: vi.fn(), retrySms: vi.fn(), listReportCards: vi.fn(),
}))

vi.mock("@/modules/students/students.api", async (original) => ({
  ...(await original<typeof import("@/modules/students/students.api")>()),
  getStudentYearResults: mocks.getYearResults, updateStudent: mocks.updateStudent, getStudentParentAccess: mocks.getParentAccess,
  retrySmsNotification: mocks.retrySms, listStudentReportCards: mocks.listReportCards,
}))
vi.mock("@/modules/finance/finance.api", async (original) => ({
  ...(await original<typeof import("@/modules/finance/finance.api")>()),
  listPayments: mocks.listPayments, getStudentTuitionSchedule: mocks.getSchedule, listTuitionPlans: mocks.listPlans, requestPaymentReceipt: vi.fn(),
}))
vi.mock("@/modules/academic/academic.api", () => ({ listClasses: mocks.listClasses }))
vi.mock("@/modules/enrollments/enrollments.api", async (original) => ({
  ...(await original<typeof import("@/modules/enrollments/enrollments.api")>()),
  listStudentDocuments: mocks.listStudentDocuments,
}))
vi.mock("@/shared/api/documents.api", async (original) => ({ ...(await original<typeof import("@/shared/api/documents.api")>()), listDocuments: mocks.listDocuments }))
vi.mock("@/modules/enrollments/components/DocumentChecklist", () => ({ DocumentChecklist: () => <div>checklist</div> }))
vi.mock("@/shared/components/DocumentList", () => ({ DocumentList: ({ searchTerm }: { searchTerm?: string }) => <div>liste documents {searchTerm}</div> }))
vi.mock("@/shared/components/DocumentUpload", () => ({ DocumentUpload: () => <div>zone de dépôt</div> }))
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock("@/modules/subscriptions/components/ParentAccessResetDialog", () => ({ ParentAccessResetDialog: () => null }))

import { ResultsTab } from "@/modules/students/profile/components/ResultsTab"
import { ReportCardsTab } from "@/modules/students/profile/components/ReportCardsTab"
import { PaymentsTab } from "@/modules/students/profile/components/PaymentsTab"
import { DossierTab } from "@/modules/students/profile/components/DossierTab"
import { ParentsTab } from "@/modules/students/profile/components/ParentsTab"
import { NotificationsTab } from "@/modules/students/profile/components/NotificationsTab"
import { AbsencesTab } from "@/modules/students/profile/components/AbsencesTab"
import { StudentProfileHeader } from "@/modules/students/profile/components/StudentProfileHeader"
import type { StudentAbsenceRecord, StudentYearResults } from "@/modules/students/students.api"

const wrap = (node: ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>,
)

beforeEach(() => vi.clearAllMocks())

describe("StudentProfileHeader", () => {
  const base = { firstName: "Estelle", lastName: "KOUASSI", matricule: "DEMO-0071", birthDate: "2010-02-23", sex: "F" as const, nationality: "CI", birthPlace: "Abidjan", isActive: true, parentName: "Parent Kouassi", parentPhone: "2250700000071", parentEmail: "p@demo.example" }

  it("affiche « — » pour les champs d’identité vides, sans pastille « Fiche incomplète »", () => {
    render(<StudentProfileHeader student={{ ...base, sex: null, nationality: null, birthPlace: null }} className="3ème A" yearLabel="2026" isRepeating={null} />)
    const identity = screen.getByLabelText("Identité")
    expect(within(identity).getAllByText("—").length).toBeGreaterThanOrEqual(4)
    expect(screen.queryByText(/Fiche incomplète/)).not.toBeInTheDocument()
  })

  it("affiche le parent principal avec un lien tel: et sans bouton Appeler", () => {
    render(<StudentProfileHeader student={base} className="3ème A" yearLabel="2026" isRepeating={false} />)
    expect(screen.getByRole("link", { name: "+225 07 00 00 00 71" })).toHaveAttribute("href", "tel:+2250700000071")
    expect(screen.queryByRole("button", { name: /Appeler/ })).not.toBeInTheDocument()
  })

  it("distingue le reste sur l’année et masque le dernier paiement s’il est inconnu", () => {
    render(<StudentProfileHeader student={base} className="3ème A" yearLabel="2026" isRepeating={false}
      finance={{ totalDue: 300_000, confirmedPaid: 200_000, remainingDue: 100_000, standing: "late" }} />)
    expect(screen.getByText("Échéances en retard")).toBeInTheDocument()
    expect(screen.getByText("Reste sur l’année")).toBeInTheDocument()
    expect(screen.queryByText("Dernier paiement")).not.toBeInTheDocument()
    expect(screen.getByText("67 %")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /paiement/i })).not.toBeInTheDocument()
  })
})

const results: StudentYearResults = {
  studentId: "s", schoolYearId: "y",
  periods: [
    { id: "t1", label: "Trimestre 1", startDate: "2025-09-01", endDate: "2025-12-15", isCurrent: false, isFuture: false },
    { id: "t2", label: "Trimestre 2", startDate: "2026-01-05", endDate: "2026-03-30", isCurrent: true, isFuture: false },
  ],
  evaluations: [
    { id: "e1", gradingPeriodId: "t1", periodLabel: "Trimestre 1", subjectName: "Français", label: "Devoir de classe", evaluationDate: "2025-10-22", teacherName: null, score: 17.5, maxScore: 20, coefficient: 2 },
    { id: "e2", gradingPeriodId: "t1", periodLabel: "Trimestre 1", subjectName: "Anglais", label: "Interro", evaluationDate: "2025-11-12", teacherName: null, score: 8, maxScore: 20, coefficient: 1 },
    ...Array.from({ length: 12 }, (_, index) => ({ id: `x${index}`, gradingPeriodId: "t2", periodLabel: "Trimestre 2", subjectName: "Français", label: `Contrôle ${index}`, evaluationDate: `2026-02-${String(index + 1).padStart(2, "0")}`, teacherName: null, score: 12, maxScore: 20, coefficient: 1 })),
  ],
  averages: [
    { id: "g1", gradingPeriodId: "t1", periodLabel: "Trimestre 1", subjectName: null, average: 13.4, rank: 9 },
    { id: "g2", gradingPeriodId: "t2", periodLabel: "Trimestre 2", subjectName: null, average: 12, rank: 3 },
  ],
  conduct: [{ id: "c1", gradingPeriodId: "t1", periodLabel: "Trimestre 1", note: 17, coefficient: 1 }],
}

describe("ResultsTab", () => {
  it("affiche la synthèse, la moyenne provisoire et les pastilles de notes avec texte alternatif complet", async () => {
    mocks.getYearResults.mockResolvedValue(results)
    wrap(<ResultsTab studentId="s" schoolYearId="y" schoolYearLabel="2025-2026" headcountByPeriodLabel={new Map([["Trimestre 1", 24]])} />)
    expect(screen.getByText("Chargement…")).toBeInTheDocument()
    expect(await screen.findByText("13,40")).toBeInTheDocument()
    expect(screen.getByText("rang 9ème / 24")).toBeInTheDocument()
    expect(screen.getByText(/Provisoire · 12 notes/)).toBeInTheDocument()
    expect(screen.getByRole("img", { name: "17,5 sur 20, Devoir de classe, 22 oct." })).toBeInTheDocument()
    expect(screen.getByRole("img", { name: /8 sur 20, Interro.*sous la moyenne/ })).toBeInTheDocument()
    expect(screen.queryByRole("tab", { name: "Évaluations" })).not.toBeInTheDocument()
  })

  it("explique l’absence de données, sans case « — » ni 0, quand rien n’est saisi", async () => {
    mocks.getYearResults.mockResolvedValue({ ...results, evaluations: [], averages: [], conduct: [] })
    wrap(<ResultsTab studentId="s" schoolYearId="y" schoolYearLabel="2025-2026" />)
    expect(await screen.findByText("Aucun résultat pour le moment")).toBeInTheDocument()
    expect(within(screen.getByRole("list", { name: "Périodes de l’année" })).getAllByRole("listitem")).toHaveLength(2)
    expect(screen.queryByText("—")).not.toBeInTheDocument()
    expect(screen.queryByText("0,00")).not.toBeInTheDocument()
    expect(screen.queryByRole("table")).not.toBeInTheDocument()
  })

  it("garde les notes saisies sans moyenne, et n’affiche aucune synthèse vide", async () => {
    mocks.getYearResults.mockResolvedValue({ ...results, averages: [], conduct: [] })
    wrap(<ResultsTab studentId="s" schoolYearId="y" schoolYearLabel="2025-2026" />)
    expect(await screen.findByText(/Aucune moyenne n’est encore disponible/)).toBeInTheDocument()
    expect(screen.queryByLabelText("Synthèse des moyennes")).not.toBeInTheDocument()
    expect(screen.getByRole("table")).toBeInTheDocument()
  })

  it("bascule vers la liste détaillée, triée, filtrable et paginée", async () => {
    mocks.getYearResults.mockResolvedValue(results)
    wrap(<ResultsTab studentId="s" schoolYearId="y" schoolYearLabel="2025-2026" />)
    fireEvent.click(await screen.findByRole("button", { name: "Liste détaillée" }))
    expect(screen.getByText("Page 1 / 2")).toBeInTheDocument()
    const firstRow = screen.getAllByRole("row")[1]
    expect(within(firstRow).getByText("Contrôle 11")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }))
    expect(screen.getByText("Page 2 / 2")).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText("Rechercher une évaluation"), { target: { value: "interro" } })
    expect(screen.getByText("Page 1 / 1")).toBeInTheDocument()
    expect(screen.getByText("Interro")).toBeInTheDocument()
  })

  it("propose de réessayer en cas d’erreur", async () => {
    mocks.getYearResults.mockRejectedValue(new Error("boom"))
    wrap(<ResultsTab studentId="s" schoolYearId="y" schoolYearLabel="2025-2026" />)
    expect(await screen.findByText("Résultats indisponibles")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }))
    await waitFor(() => expect(mocks.getYearResults).toHaveBeenCalledTimes(2))
  })
})

describe("ReportCardsTab", () => {
  it("explique l’absence de bulletin publié et liste les périodes attendues, sans case « — »", async () => {
    mocks.listReportCards.mockResolvedValue([])
    mocks.getYearResults.mockResolvedValue({ ...results, evaluations: [], averages: [], conduct: [] })
    wrap(<ReportCardsTab studentId="s" schoolYearId="y" className="3ème A" canViewResults />)
    const periods = await screen.findByRole("list", { name: "Bulletins attendus" })
    expect(screen.getByText("Aucun bulletin publié")).toBeInTheDocument()
    expect(within(periods).getByText("En attente de publication")).toBeInTheDocument()
    expect(within(periods).getByText("En cours")).toBeInTheDocument()
    expect(screen.queryByText("—")).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Disponible/ })).not.toBeInTheDocument()
  })
})

describe("PaymentsTab", () => {
  const finance = { totalDue: 300_000, discountAmount: 30_000, confirmedPaid: 200_000, remainingDue: 100_000 }
  const payment = { id: "p1", studentId: "s", schoolYearId: "y", amount: 100_000, method: "mobile_money", source: "cashier_manual", status: "confirmed", providerReference: "DEMO-71-2", schoolReceiptReference: null, receiptNumber: "R-1", cancelledAt: null, cancellationReason: null, paymentDate: "2026-06-21", paidAt: null, createdAt: "2026-06-21T10:00:00Z" }
  const steps = [
    { dueDate: "2026-03-15", cumulativeAmountExpected: 100_000 },
    { dueDate: "2026-06-21", cumulativeAmountExpected: 200_000 },
    { dueDate: "2000-01-01", cumulativeAmountExpected: 300_000 },
  ]
  const props = { studentId: "s", classId: "c1", schoolYearId: "y", schoolYearLabel: "2026", finance, financeLoading: false, financeError: false, onRetryFinance: vi.fn(), canViewTuition: true }

  it("affiche remise, échéancier négocié, statuts d’échéances et reçu, sans boutons retirés", async () => {
    mocks.listPayments.mockResolvedValue([payment])
    mocks.getSchedule.mockResolvedValue({ agreement: { id: "a", scheduleSteps: steps }, totalTuitionAmount: 300_000, confirmedPaid: 200_000, remainingToPlan: 100_000, currency: "FCFA" })
    wrap(<PaymentsTab {...props} />)
    expect(await screen.findByText(/Remise accordée : −30\s000 FCFA/)).toBeInTheDocument()
    expect(screen.getByText(/Échéancier négocié : 3 versements de 100\s000 FCFA/)).toBeInTheDocument()
    const installments = await screen.findByRole("list", { name: "Suivi des échéances" })
    expect(within(installments).getAllByText("Payé")).toHaveLength(2)
    expect(screen.getByText("1 échéance en retard")).toBeInTheDocument()
    expect(screen.getByText("En retard")).toBeInTheDocument()
    expect(screen.getByText("Mobile Money")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Reçu PDF" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Enregistrer un paiement|Relevé de compte/ })).not.toBeInTheDocument()
  })

  it("n’affiche ni badge remise ni échéancier négocié quand il n’y en a pas, et utilise le plan du niveau", async () => {
    mocks.listPayments.mockResolvedValue([])
    mocks.getSchedule.mockResolvedValue({ agreement: null, totalTuitionAmount: 300_000, confirmedPaid: 0, remainingToPlan: 300_000, currency: "FCFA" })
    mocks.listClasses.mockResolvedValue({ classes: [{ id: "c1", level: { id: "lvl" } }] })
    mocks.listPlans.mockResolvedValue([{ levelId: "lvl", scheduleSteps: steps }])
    wrap(<PaymentsTab {...props} finance={{ ...finance, discountAmount: 0 }} />)
    expect(await screen.findByText("Versement 3")).toBeInTheDocument()
    expect(screen.queryByText(/Remise accordée/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Échéancier négocié/)).not.toBeInTheDocument()
    expect(screen.getByText("Aucun paiement enregistré")).toBeInTheDocument()
  })
})

describe("DossierTab", () => {
  it("affiche le compteur de pièces obligatoires et les autres documents, avec la recherche", async () => {
    mocks.listStudentDocuments.mockResolvedValue([
      { id: "d1", isMandatory: true, isActive: true, status: "missing" },
      { id: "d2", isMandatory: true, isActive: true, status: "provided" },
      { id: "d3", isMandatory: false, isActive: true, status: "missing" },
    ])
    mocks.listDocuments.mockResolvedValue([{ id: "x1" }, { id: "x2" }])
    wrap(<DossierTab studentId="s" canViewShared canViewEnrollment canManageShared canManageEnrollment historical={false} />)
    expect(await screen.findByText("1 / 2 obligatoires fournies")).toBeInTheDocument()
    expect(screen.getByText("Autres documents (2)")).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText("Rechercher un document"), { target: { value: "cert" } })
    expect(screen.getByText(/liste documents cert/)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Ajouter un document/ })).toBeInTheDocument()
  })

  it("affiche l’état vide avec invitation à ajouter", async () => {
    mocks.listStudentDocuments.mockResolvedValue([])
    mocks.listDocuments.mockResolvedValue([])
    wrap(<DossierTab studentId="s" canViewShared canViewEnrollment={false} canManageShared canManageEnrollment={false} historical={false} />)
    expect(await screen.findByText("Aucun document pour le moment")).toBeInTheDocument()
    expect(screen.getByText(/Ajoutez un certificat/)).toBeInTheDocument()
  })
})

describe("ParentsTab", () => {
  const student = { parentName: "Parent Kouassi", parentPhone: "2250700000071", parentEmail: "p@demo.example", parentName2: null, parentPhone2: null }
  beforeEach(() => mocks.getParentAccess.mockResolvedValue({ available: false, parents: [] }))

  it("affiche la lecture puis l’édition, avec annulation et badge de modification", async () => {
    wrap(<ParentsTab studentId="s" student={student} canEdit canManageAccess={false} />)
    expect(screen.getByText("Parent Kouassi")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Ajouter un parent" })).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole("button", { name: "Modifier" })[0])
    expect(screen.getByText(/Le téléphone identifie le compte/)).toBeInTheDocument()
    expect(screen.queryByText("Modifications non enregistrées")).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText("Nom complet"), { target: { value: "Autre nom" } })
    expect(screen.getByText("Modifications non enregistrées")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }))
    expect(screen.getByText("Parent Kouassi")).toBeInTheDocument()
    expect(mocks.updateStudent).not.toHaveBeenCalled()
  })

  it("valide le téléphone sous le champ et n’enregistre pas une saisie invalide", () => {
    wrap(<ParentsTab studentId="s" student={student} canEdit canManageAccess={false} />)
    fireEvent.click(screen.getAllByRole("button", { name: "Modifier" })[0])
    fireEvent.change(screen.getByLabelText("Téléphone"), { target: { value: "12" } })
    expect(screen.getByText("Saisissez un numéro à 10 chiffres, par exemple 07 01 23 45 67.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled()
  })

  it("enregistre uniquement les champs du parent modifié", async () => {
    mocks.updateStudent.mockResolvedValue({})
    wrap(<ParentsTab studentId="s" student={student} canEdit canManageAccess={false} />)
    fireEvent.click(screen.getAllByRole("button", { name: "Modifier" })[0])
    fireEvent.change(screen.getByLabelText("Nom complet"), { target: { value: "Nouveau nom" } })
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer" }))
    await waitFor(() => expect(mocks.updateStudent).toHaveBeenCalledWith("s", { parentName: "Nouveau nom", parentPhone: "2250700000071", parentEmail: "p@demo.example" }))
  })

  it("masque Modifier sans permission d’édition", () => {
    wrap(<ParentsTab studentId="s" student={student} canEdit={false} canManageAccess={false} />)
    expect(screen.queryByRole("button", { name: "Modifier" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Ajouter un parent" })).not.toBeInTheDocument()
  })
})

describe("NotificationsTab", () => {
  it("affiche l’état vide", () => {
    wrap(<NotificationsTab studentId="s" rows={[]} canRetry />)
    expect(screen.getByText("Aucun message envoyé au parent")).toBeInTheDocument()
  })

  it("affiche les statuts réels, les cartes de synthèse et ne propose Renvoyer que pour un échec", () => {
    wrap(<NotificationsTab studentId="s" canRetry rows={[
      { id: "1", date: "2026-10-12T08:41:00Z", reason: "Estelle est absente", recipientPhone: "2250700000071", status: "sent" },
      { id: "2", date: "2026-07-04T10:15:00Z", reason: "Message échoué", recipientPhone: "2250700000071", status: "failed" },
      { id: "3", date: "2026-06-21T14:30:00Z", reason: "En file", recipientPhone: "2250700000071", status: "queued" },
    ]} />)
    expect(screen.getByText("Envoyé")).toBeInTheDocument()
    expect(screen.getByText("Échoué")).toBeInTheDocument()
    expect(screen.getByText("En attente")).toBeInTheDocument()
    expect(screen.getAllByRole("button", { name: "Renvoyer" })).toHaveLength(1)
    expect(screen.getByText("Dont échoués").nextSibling).toHaveTextContent("1")
    expect(screen.getByText("12 oct.")).toBeInTheDocument()
  })
})

describe("AbsencesTab", () => {
  const rows: StudentAbsenceRecord[] = [
    { id: "a1", date: "2026-10-12", subject: "Mathématique", teacherName: "Koné", className: "3A", startTime: "08:00:00", endTime: "09:00:00", status: "absent", excuseReason: null, smsPhone1: { phone: null, status: "not_sent", sentAt: null }, smsPhone2: { phone: null, status: "not_sent", sentAt: null } },
    { id: "a2", date: "2026-10-05", subject: "Anglais", teacherName: "Traoré", className: "3A", startTime: "10:00:00", endTime: "11:00:00", status: "excused", excuseReason: "raison familiale", smsPhone1: { phone: null, status: "not_sent", sentAt: null }, smsPhone2: { phone: null, status: "not_sent", sentAt: null } },
  ]
  const range = { from: "2026-09-01", to: "2027-06-30" }

  it("affiche les compteurs, le tableau Absent/Justifié et ne propose Justifier qu’avec la permission", () => {
    const onExcuse = vi.fn()
    const { rerender } = wrap(<AbsencesTab rows={rows} isLoading={false} isError={false} onRetry={vi.fn()} canExcuse onExcuse={onExcuse} range={range} yearLabel="2026-2027" />)
    expect(screen.getByText("Absences non justifiées").parentElement).toHaveTextContent("1")
    expect(screen.getAllByText("Justifié").length).toBeGreaterThan(0)
    expect(screen.getByText("raison familiale")).toBeInTheDocument()
    expect(screen.queryByText(/Taux de présence/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Justifier" }))
    expect(onExcuse).toHaveBeenCalledWith("a1")
    rerender(<QueryClientProvider client={new QueryClient()}><AbsencesTab rows={rows} isLoading={false} isError={false} onRetry={vi.fn()} canExcuse={false} onExcuse={onExcuse} range={range} /></QueryClientProvider>)
    expect(screen.queryByRole("button", { name: "Justifier" })).not.toBeInTheDocument()
  })

  it("affiche l’état vide de l’année", () => {
    wrap(<AbsencesTab rows={[]} isLoading={false} isError={false} onRetry={vi.fn()} canExcuse onExcuse={vi.fn()} range={range} yearLabel="2026-2027" />)
    expect(screen.getByText("Aucune absence enregistrée cette année")).toBeInTheDocument()
  })

  it("marque les jours du calendrier avec un texte accessible", () => {
    wrap(<AbsencesTab rows={rows} isLoading={false} isError={false} onRetry={vi.fn()} canExcuse onExcuse={vi.fn()} range={range} />)
    expect(screen.getByLabelText(/12 octobre : absent, Mathématique/)).toBeInTheDocument()
    expect(screen.getByLabelText(/5 octobre : absence justifiée, Anglais/)).toBeInTheDocument()
  })

  it("affiche un squelette « Chargement… » puis une erreur avec Réessayer", () => {
    const retry = vi.fn()
    const { rerender } = wrap(<AbsencesTab rows={[]} isLoading isError={false} onRetry={retry} canExcuse onExcuse={vi.fn()} range={range} />)
    expect(screen.getByText("Chargement…")).toBeInTheDocument()
    rerender(<QueryClientProvider client={new QueryClient()}><AbsencesTab rows={[]} isLoading={false} isError onRetry={retry} canExcuse onExcuse={vi.fn()} range={range} /></QueryClientProvider>)
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }))
    expect(retry).toHaveBeenCalled()
  })
})
