import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, useLocation } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ list: vi.fn(), respond: vi.fn(), toast: vi.fn() }))

vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }))
vi.mock("@/shared/hooks/useMediaQuery", () => ({ useMediaQuery: () => false }))
vi.mock("@/modules/academic/academic.api", () => ({
  TEACHER_CLAIMS_QUERY_KEY: ["academic", "teacher-claims"],
  listTeacherReportCardClaims: () => mocks.list(),
  respondToTeacherReportCardClaim: (...args: unknown[]) => mocks.respond(...args),
}))

import { TeacherClaimsPanel } from "@/modules/academic/components/TeacherClaimsPanel"

const claim = {
  id: "claim-1", classId: "class-1", className: "6ème A", subjectId: "subject-1", subjectName: "Anglais",
  gradingPeriodId: "period-1", periodLabel: "Trimestre 1", studentId: "student-1", studentName: "KOUAMÉ Serge",
  reason: "Le parent signale 8 au lieu de 18 au devoir 1.", decidedAt: "2026-11-18T08:00:00Z", phase: "before",
}

function LocationProbe() {
  const location = useLocation()
  return <p data-testid="location">{location.search}</p>
}

const renderPanel = (entry = "/academic/notes") => render(<MemoryRouter initialEntries={[entry]}>
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <TeacherClaimsPanel />
    <LocationProbe />
  </QueryClientProvider>
</MemoryRouter>)

describe("TeacherClaimsPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.list.mockResolvedValue([claim])
    mocks.respond.mockResolvedValue({ id: "claim-1", status: "corrected", outcome: "corrected" })
  })

  it("n’affiche rien sans réclamation", async () => {
    mocks.list.mockResolvedValue([])
    const { container } = renderPanel()
    await waitFor(() => expect(mocks.list).toHaveBeenCalled())
    expect(container.querySelector("section")).toBeNull()
  })

  it("montre le motif et l’élève, puis ouvre les notes de la classe concernée", async () => {
    renderPanel()
    expect(await screen.findByRole("heading", { name: "Correction demandée par la direction" })).toBeInTheDocument()
    expect(screen.getByText("Le parent signale 8 au lieu de 18 au devoir 1.")).toBeInTheDocument()
    expect(screen.getByText("KOUAMÉ Serge · Trimestre 1")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Voir les notes de la classe" }))
    expect(screen.getByTestId("location")).toHaveTextContent("tab=evaluations&classId=class-1&gradingPeriodId=period-1&claimId=claim-1")
    expect(screen.queryByRole("button", { name: "Voir les notes de la classe" })).not.toBeInTheDocument()
  })

  it("répond « note corrigée » en deux gestes", async () => {
    renderPanel()
    fireEvent.click(await screen.findByRole("button", { name: "Répondre" }))
    const sheet = await screen.findByRole("dialog", { name: "Répondre à la direction" })
    expect(within(sheet).getByRole("button", { name: /J’ai corrigé la note/ })).toHaveAttribute("aria-pressed", "true")
    fireEvent.click(within(sheet).getByRole("button", { name: "Envoyer ma réponse" }))
    await waitFor(() => expect(mocks.respond).toHaveBeenCalledWith("claim-1", { outcome: "corrected", comment: undefined }))
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Réponse envoyée à la direction" }))
  })

  it("exige une justification pour maintenir la note", async () => {
    renderPanel()
    fireEvent.click(await screen.findByRole("button", { name: "Répondre" }))
    const sheet = await screen.findByRole("dialog", { name: "Répondre à la direction" })
    fireEvent.click(within(sheet).getByRole("button", { name: /La note est juste/ }))
    fireEvent.click(within(sheet).getByRole("button", { name: "Envoyer ma réponse" }))
    expect(within(sheet).getByText("Expliquez en au moins 10 caractères pourquoi la note est maintenue.")).toBeInTheDocument()
    expect(within(sheet).getByLabelText("Pourquoi la note est juste")).toHaveAttribute("aria-invalid", "true")
    expect(mocks.respond).not.toHaveBeenCalled()
    fireEvent.change(within(sheet).getByLabelText("Pourquoi la note est juste"), { target: { value: "Copie revue, le barème est respecté." } })
    fireEvent.click(within(sheet).getByRole("button", { name: "Envoyer ma réponse" }))
    await waitFor(() => expect(mocks.respond).toHaveBeenCalledWith("claim-1", {
      outcome: "grade_maintained", comment: "Copie revue, le barème est respecté.",
    }))
  })

  it("garde la feuille ouverte et explique l’échec si la revalidation est impossible", async () => {
    mocks.respond.mockRejectedValue(new Error("1 note(s) d’évaluation restent à saisir avant le calcul ou la validation"))
    renderPanel()
    fireEvent.click(await screen.findByRole("button", { name: "Répondre" }))
    const sheet = await screen.findByRole("dialog", { name: "Répondre à la direction" })
    fireEvent.click(within(sheet).getByRole("button", { name: "Envoyer ma réponse" }))
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({
      title: "Réponse impossible", variant: "destructive",
    })))
    expect(screen.getByRole("dialog", { name: "Répondre à la direction" })).toBeInTheDocument()
  })
})
