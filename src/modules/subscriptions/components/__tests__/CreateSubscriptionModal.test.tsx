import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import CreateSubscriptionModal from "../CreateSubscriptionModal"

const { listParentsMock, listClassesMock, listStudentsMock } = vi.hoisted(() => ({
  listParentsMock: vi.fn(),
  listClassesMock: vi.fn(),
  listStudentsMock: vi.fn(),
}))

vi.mock("@/modules/subscriptions/subscriptions.api", async () => {
  const actual = await vi.importActual<typeof import("@/modules/subscriptions/subscriptions.api")>(
    "@/modules/subscriptions/subscriptions.api"
  )
  return {
    ...actual,
    listEnrolledParents: listParentsMock,
    listSubscriptionClasses: listClassesMock,
    listSubscriptionClassStudents: listStudentsMock,
  }
})

const createQueryClient = () => new QueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
})

const renderModal = (queryClient = createQueryClient()) => {
  return render(
    <QueryClientProvider client={queryClient}>
      <CreateSubscriptionModal
        open
        onOpenChange={vi.fn()}
        smsUnitPriceFcfa={500}
        onSubmit={vi.fn()}
      />
    </QueryClientProvider>
  )
}

describe("CreateSubscriptionModal", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listClassesMock.mockResolvedValue([{ id: "class-1", name: "6e A", students_count: 1 }, { id: "class-2", name: "4e B", students_count: 1 }])
    listStudentsMock.mockResolvedValue({ data: [], pagination: { page: 1, limit: 25, total: 0, totalPages: 0 } })
    listParentsMock.mockResolvedValue({
      data: [
        {
          phone: "2250700000001", full_name: "Awa Kouassi", email: null, subscription: null,
          students: [{ id: "student-1", full_name: "Yao Kouassi", class_id: "class-2", class_name: "4e B", matricule: "M-001" }, { id: "student-2", full_name: "Mia Kouassi", class_id: "class-1", class_name: "6e A", matricule: null }],
        },
        {
          phone: "2250700000002", full_name: "Koné Ibrahim", email: null,
          subscription: { id: "sub-1", parent_id: "parent-2", status: "active", ends_at: "2026-12-31" },
          students: [{ id: "student-3", full_name: "Fatou Koné", class_id: "class-1", class_name: "6e A", matricule: "M-003" }],
        },
      ],
      pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
    })
  })

  it("cherche dans les parents des élèves inscrits, affiche leurs enfants (classe) une seule fois", async () => {
    renderModal()

    fireEvent.change(screen.getByLabelText("Rechercher un parent lié à un élève"), { target: { value: "Awa" } })
    const parent = await screen.findByRole("button", { name: /Awa Kouassi/ }, { timeout: 2000 })
    expect(listParentsMock).toHaveBeenLastCalledWith(expect.objectContaining({ search: "Awa" }))
    // Chaque enfant a sa propre ligne (nom · classe · matricule) : plus de texte collé qui déborde sur le badge.
    expect(within(parent).getByText("Yao Kouassi · 4e B · M-001")).toHaveClass("block")
    expect(within(parent).getByText("Mia Kouassi · 6e A")).toHaveClass("block")
    expect(parent).toHaveClass("whitespace-normal")
    expect(screen.getAllByRole("button", { name: /Awa Kouassi/ })).toHaveLength(1)
    fireEvent.click(parent)
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }))

    // Élèves du parent déjà rattachés : récapitulatif sans liste de classe, aucune requête d'élèves inutile.
    expect(await screen.findByText("Élèves rattachés (2)")).toBeInTheDocument()
    expect(screen.getByText("Yao Kouassi")).toBeInTheDocument()
    expect(screen.queryByText("Classe (vous pouvez changer à tout moment)")).not.toBeInTheDocument()
    expect(listStudentsMock).not.toHaveBeenCalled()

    // « Ajouter un autre élève » ouvre la liste sur la classe du premier élève du parent (4e B), pas sur la première classe.
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un autre élève" }))
    expect(await screen.findByText("Classe (vous pouvez changer à tout moment)")).toBeInTheDocument()
    expect(screen.getByRole("combobox")).toHaveTextContent("4e B")
    await waitFor(() => expect(listStudentsMock).toHaveBeenCalledWith(expect.objectContaining({ class_id: "class-2" })))

    // Retirer tous les élèves rouvre automatiquement la liste.
    fireEvent.click(screen.getByRole("button", { name: "Retirer Yao Kouassi" }))
    fireEvent.click(screen.getByRole("button", { name: "Retirer Mia Kouassi" }))
    expect(screen.queryByText(/Élèves rattachés/)).not.toBeInTheDocument()
    expect(screen.getByText("Classe (vous pouvez changer à tout moment)")).toBeInTheDocument()
  })

  it("un parent déjà abonné affiche l’indicateur et un lien, sans pouvoir être sélectionné (pas de doublon)", async () => {
    const onViewExisting = vi.fn()
    const onOpenChange = vi.fn()
    render(<QueryClientProvider client={createQueryClient()}>
      <CreateSubscriptionModal open onOpenChange={onOpenChange} smsUnitPriceFcfa={500} onSubmit={vi.fn()} onViewExisting={onViewExisting} />
    </QueryClientProvider>)

    fireEvent.change(screen.getByLabelText("Rechercher un parent lié à un élève"), { target: { value: "kone" } })
    expect(await screen.findByText("Abonnement actif", {}, { timeout: 2000 })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Koné Ibrahim/ })).toBeDisabled()
    // Le badge suit directement le nom du parent ; l'action « Voir l'abonnement » reste à droite, hors du bouton de sélection.
    const parentButton = screen.getByRole("button", { name: /Koné Ibrahim/ })
    const badge = screen.getByText("Abonnement actif")
    expect(parentButton).toContainElement(badge)
    expect(badge.previousElementSibling).toHaveTextContent("Koné Ibrahim")
    expect(parentButton).not.toContainElement(screen.getByRole("button", { name: "Voir l’abonnement" }))
    fireEvent.click(screen.getByRole("button", { name: "Voir l’abonnement" }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onViewExisting).toHaveBeenCalledWith(expect.objectContaining({ phone: "2250700000002", subscription: expect.objectContaining({ parent_id: "parent-2" }) }))
  })

  it("plafonne la durée aux mois restants de l’année scolaire", async () => {
    render(<QueryClientProvider client={createQueryClient()}>
      <CreateSubscriptionModal open onOpenChange={vi.fn()} smsUnitPriceFcfa={500} onSubmit={vi.fn()} maxDurationMonths={2} schoolYearLabel="2025-2026" />
    </QueryClientProvider>)
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un autre parent" }))
    fireEvent.change(screen.getByLabelText("Nom complet"), { target: { value: "Autre Parent" } })
    fireEvent.change(screen.getByLabelText("Téléphone"), { target: { value: "2250700000009" } })
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }))
    const duration = await screen.findByRole("spinbutton")
    expect(duration).toHaveAttribute("max", "2")
    fireEvent.change(duration, { target: { value: "9" } })
    expect(duration).toHaveValue(2)
    expect(screen.getByText(/1 à 2, jusqu’à la fin de l’année scolaire 2025-2026/)).toBeInTheDocument()
  })

  it("permet de saisir un parent différent sans bloquer son numéro côté client", async () => {
    renderModal()

    fireEvent.click(screen.getByRole("button", { name: "Ajouter un autre parent" }))
    fireEvent.change(screen.getByLabelText("Nom complet"), { target: { value: "Autre Parent" } })
    fireEvent.change(screen.getByLabelText("Téléphone"), { target: { value: "2250700000001" } })

    expect(screen.getByRole("button", { name: "Continuer" })).toBeEnabled()
    expect(screen.queryByText(/Utiliser Renouveler/i)).not.toBeInTheDocument()
  })

  it("attend une saisie avant d’afficher les erreurs du nouveau parent", () => {
    renderModal()

    fireEvent.click(screen.getByRole("button", { name: "Ajouter un autre parent" }))

    expect(screen.queryByText("Minimum 2 caractères requis.")).not.toBeInTheDocument()
    expect(screen.queryByText("Saisissez un numéro à 10 chiffres, par exemple 07 01 23 45 67.")).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText("Nom complet"), { target: { value: "A" } })
    fireEvent.change(screen.getByLabelText("Téléphone"), { target: { value: "225" } })

    expect(screen.getByText("Minimum 2 caractères requis.")).toBeInTheDocument()
    expect(screen.getByText("Saisissez un numéro à 10 chiffres, par exemple 07 01 23 45 67.")).toBeInTheDocument()
  })

  it("réinitialise l'assistant après avoir consulté le dossier d'un parent déjà abonné", async () => {
    const queryClient = createQueryClient()
    const ui = (open: boolean) => (
      <QueryClientProvider client={queryClient}>
        <CreateSubscriptionModal open={open} onOpenChange={vi.fn()} smsUnitPriceFcfa={500} onSubmit={vi.fn()} onViewExisting={vi.fn()} />
      </QueryClientProvider>
    )
    const { rerender } = render(ui(true))
    const search = screen.getByLabelText("Rechercher un parent lié à un élève")
    fireEvent.change(search, { target: { value: "kone" } })
    fireEvent.click(await screen.findByRole("button", { name: "Voir l’abonnement" }, { timeout: 2000 }))

    rerender(ui(false))
    rerender(ui(true))
    expect(screen.getByLabelText("Rechercher un parent lié à un élève")).toHaveValue("")
    expect(screen.getByText("Étape 1 / 3")).toBeInTheDocument()
  })

  it("un abonnement expiré propose « Renouveler » ; un abonnement annulé peut être sélectionné pour un nouvel abonnement", async () => {
    const student = (id: string) => [{ id, full_name: "Élève", class_id: "class-1", class_name: "6e A", matricule: null }]
    listParentsMock.mockResolvedValue({
      data: [
        { phone: "2250700000003", full_name: "Parent Expiré", email: null, students: student("s-e"), subscription: { id: "sub-e", parent_id: "p-e", status: "expired", ends_at: "2026-03-31" } },
        { phone: "2250700000004", full_name: "Parent Annulé", email: null, students: student("s-a"), subscription: { id: "sub-a", parent_id: "p-a", status: "cancelled", ends_at: "2026-03-31" } },
      ],
      pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
    })
    const onRenew = vi.fn()
    render(<QueryClientProvider client={createQueryClient()}>
      <CreateSubscriptionModal open onOpenChange={vi.fn()} smsUnitPriceFcfa={500} onSubmit={vi.fn()} onRenew={onRenew} />
    </QueryClientProvider>)

    fireEvent.change(screen.getByLabelText("Rechercher un parent lié à un élève"), { target: { value: "parent" } })
    fireEvent.click(await screen.findByRole("button", { name: "Renouveler" }, { timeout: 2000 }))
    expect(onRenew).toHaveBeenCalledWith(expect.objectContaining({ phone: "2250700000003" }))
    expect(screen.getByRole("button", { name: /Parent Expiré/ })).toBeDisabled()
    expect(screen.getByRole("button", { name: /Parent Annulé/ })).toBeEnabled()
  })

  it("préremplit la recherche de parent avec le texte initial", async () => {
    render(<QueryClientProvider client={createQueryClient()}>
      <CreateSubscriptionModal open onOpenChange={vi.fn()} smsUnitPriceFcfa={500} onSubmit={vi.fn()} initialParentSearch="2250700000004" />
    </QueryClientProvider>)
    expect(screen.getByLabelText("Rechercher un parent lié à un élève")).toHaveValue("2250700000004")
  })


  it("l'étape 3 affiche le récapitulatif (méthode, total) et envoie le paiement à la création", async () => {
    listStudentsMock.mockResolvedValue({
      data: [{ id: "student-9", full_name: "Aya Test", class_name: "6e A", registration_number: "M-009" }],
      pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
    })
    const onSubmit = vi.fn().mockResolvedValue({ parent: { id: "p", full_name: "Autre Parent", phone: "2250700000009" }, subscription: { id: "s", total_amount_fcfa: 500, starts_at: "2026-12-06", ends_at: "2027-01-06" }, credentials: null })
    render(<QueryClientProvider client={createQueryClient()}>
      <CreateSubscriptionModal open onOpenChange={vi.fn()} smsUnitPriceFcfa={500} onSubmit={onSubmit} />
    </QueryClientProvider>)

    fireEvent.click(screen.getByRole("button", { name: "Ajouter un autre parent" }))
    fireEvent.change(screen.getByLabelText("Nom complet"), { target: { value: "Autre Parent" } })
    fireEvent.change(screen.getByLabelText("Téléphone"), { target: { value: "2250700000009" } })
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }))
    fireEvent.click(await screen.findByRole("checkbox", { name: /Aya Test/ }))
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }))

    expect(screen.getByText("Étape 3 / 3")).toBeInTheDocument()
    // Espèces est la méthode par défaut ; le récapitulatif la reprend.
    expect(screen.getByRole("combobox")).toHaveTextContent("Espèces")
    expect(screen.getByText("Méthode").nextElementSibling).toHaveTextContent("Espèces")
    expect(screen.getByText("Total").nextElementSibling).toHaveTextContent(/500 FCFA/)

    fireEvent.click(screen.getByRole("button", { name: "Créer l'abonnement" }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ payment_method: "cash", paid_now: true, student_ids: ["student-9"] })))
  })

  it("replie la liste de classe dès qu'un élève est choisi, et un bouton la rouvre", async () => {
    listStudentsMock.mockResolvedValue({
      data: [{ id: "student-9", full_name: "Aya Test", class_name: "6e A", registration_number: "M-009" }],
      pagination: { page: 1, limit: 25, total: 1, totalPages: 1 },
    })
    renderModal()
    fireEvent.click(screen.getByRole("button", { name: "Ajouter un autre parent" }))
    fireEvent.change(screen.getByLabelText("Nom complet"), { target: { value: "Autre Parent" } })
    fireEvent.change(screen.getByLabelText("Téléphone"), { target: { value: "2250700000009" } })
    fireEvent.click(screen.getByRole("button", { name: "Continuer" }))

    fireEvent.click(await screen.findByRole("checkbox", { name: /Aya Test/ }))
    expect(await screen.findByText("Élèves rattachés (1)")).toBeInTheDocument()
    expect(screen.queryByText("Classe (vous pouvez changer à tout moment)")).not.toBeInTheDocument()
    expect(screen.queryByRole("checkbox", { name: /Aya Test/ })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Ajouter un autre élève" }))
    expect(await screen.findByText("Classe (vous pouvez changer à tout moment)")).toBeInTheDocument()
  })
})
