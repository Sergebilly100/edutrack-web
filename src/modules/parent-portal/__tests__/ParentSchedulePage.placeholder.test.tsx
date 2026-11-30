import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import ParentSchedulePage from "../ParentSchedulePage"

const { listStudentsMock, getScheduleMock } = vi.hoisted(() => ({
  listStudentsMock: vi.fn(),
  getScheduleMock: vi.fn(),
}))

vi.mock("@/modules/parent-portal/parent.api", () => ({
  listParentStudents: listStudentsMock,
  getParentSchedule: getScheduleMock,
}))
vi.mock("@/shared/pwa/InstallPwaCard", () => ({ InstallPwaCard: () => null }))

const week = (subject: string, day: string) => ({
  week_label: "Semaine",
  days: [{ day, slots: [{ time: "08:00 - 09:00", subject, teacher: "Mme Koné", room: "A1", status: "upcoming" }] }],
})

const renderPage = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ParentSchedulePage />
  </QueryClientProvider>,
)

describe("ParentSchedulePage – changement de semaine ou d'enfant", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    listStudentsMock.mockResolvedValue([
      { id: "student-1", first_name: "Yao", last_name: "Kouassi", class_name: "6e A" },
      { id: "student-2", first_name: "Awa", last_name: "Kouassi", class_name: "4e B" },
    ])
  })

  it("semaine suivante : garde la semaine affichée (atténuée), sans squelette, puis affiche la nouvelle", async () => {
    let release: (value: ReturnType<typeof week>) => void = () => undefined
    getScheduleMock
      .mockResolvedValueOnce(week("Mathématiques", "2026-08-17"))
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve as typeof release }))
    renderPage()
    expect(await screen.findByText("Mathématiques")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Afficher la semaine suivante" }))

    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
    expect(screen.getByText("Mathématiques")).toBeInTheDocument()
    expect(screen.queryByText("Chargement des cours")).not.toBeInTheDocument()

    release(week("Physique", "2026-08-24"))
    expect(await screen.findByText("Physique")).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull())
  })

  it("autre enfant : l'emploi du temps du premier n'est jamais montré sous le nom du second", async () => {
    getScheduleMock
      .mockResolvedValueOnce(week("Mathématiques", "2026-08-17"))
      .mockImplementationOnce(() => new Promise(() => undefined))
    renderPage()
    expect(await screen.findByText("Mathématiques")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("radio", { name: /Awa/ }))

    await waitFor(() => expect(getScheduleMock).toHaveBeenCalledWith("student-2", expect.any(String)))
    expect(screen.queryByText("Mathématiques")).not.toBeInTheDocument()
  })
})
