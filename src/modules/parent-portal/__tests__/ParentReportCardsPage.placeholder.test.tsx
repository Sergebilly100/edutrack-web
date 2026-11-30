import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, expect, it, vi } from "vitest"

const api = vi.hoisted(() => ({ students: vi.fn(), cards: vi.fn(), pdf: vi.fn() }))
vi.mock("../parent.api", () => ({
  listParentStudents: api.students,
  listParentReportCards: api.cards,
  requestParentReportCardPdf: api.pdf,
}))

import ParentReportCardsPage from "../ParentReportCardsPage"

const years = [{ id: "recent", label: "2026-2027" }, { id: "old", label: "2025-2026" }]
const card = (id: string, yearId: string, average: number) => ({
  id, periodLabel: "Trimestre 1", schoolYearId: yearId, schoolYearLabel: years.find((year) => year.id === yearId)?.label ?? "",
  generalAverage: average, rank: 1, classHeadcount: 2, publishedAt: "2026-10-01",
})
const average = (text: string) => (_content: string, element: Element | null) => element?.tagName === "P" && element.textContent === text

afterEach(() => { api.students.mockReset(); api.cards.mockReset(); api.pdf.mockReset() })

const setup = (slowOld: { release: (value: unknown) => void }) => {
  api.students.mockResolvedValue([{ id: "aya", first_name: "Aya", last_name: "Recette", class_name: "QA" }])
  api.cards.mockImplementation((_studentId: string, yearId?: string) => {
    if (yearId === "old") return new Promise((resolve) => { slowOld.release = resolve })
    return Promise.resolve({ reportCards: yearId === "recent" ? [card("aya-recent", "recent", 17)] : [], availableSchoolYears: years, inRevision: false })
  })
  return render(
    <MemoryRouter initialEntries={["/parent/report-cards?student=aya"]}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ParentReportCardsPage /></QueryClientProvider>
    </MemoryRouter>,
  )
}
const pickOldYear = async () => {
  fireEvent.click(await screen.findByRole("combobox", { name: "Année scolaire" }))
  fireEvent.click(screen.getByRole("option", { name: "2025-2026" }))
}

it("année : garde le bulletin affiché (atténué, sans squelette) pendant le chargement de l'autre année", async () => {
  const slow = { release: (_value: unknown) => undefined }
  setup(slow)
  expect(await screen.findByText(average("17,00/20"))).toBeInTheDocument()

  await pickOldYear()

  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
  expect(screen.getByText(average("17,00/20"))).toBeInTheDocument()
  expect(screen.queryByLabelText("Chargement des bulletins")).not.toBeInTheDocument()

  slow.release({ reportCards: [card("aya-old", "old", 13)], availableSchoolYears: years, inRevision: false })
  expect(await screen.findByText(average("13,00/20"))).toBeInTheDocument()
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull())
})

it("garde : le téléchargement d'un bulletin de l'année précédente est refusé pendant le chargement de la nouvelle", async () => {
  const slow = { release: (_value: unknown) => undefined }
  setup(slow)
  expect(await screen.findByText(average("17,00/20"))).toBeInTheDocument()

  await pickOldYear()
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
  fireEvent.click(screen.getByRole("button", { name: /Télécharger le PDF/ }))

  expect(api.pdf).not.toHaveBeenCalled()
})

it("année : l'état « aucun bulletin » est atténué lui aussi pendant le chargement de l'autre année", async () => {
  const slow = { release: (_value: unknown) => undefined }
  setup(slow)
  expect(await screen.findByText(average("17,00/20"))).toBeInTheDocument()
  // On part de l'année sans bulletin (vide) vers l'année chargée lentement.
  api.cards.mockImplementation((_studentId: string, yearId?: string) => {
    if (yearId === "old") return new Promise((resolve) => { slow.release = resolve })
    return Promise.resolve({ reportCards: [], availableSchoolYears: years, inRevision: false })
  })
  await pickOldYear()
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
  slow.release({ reportCards: [], availableSchoolYears: years, inRevision: false })
  expect(await screen.findByText("Aucun bulletin publié")).toBeInTheDocument()
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull())
})
