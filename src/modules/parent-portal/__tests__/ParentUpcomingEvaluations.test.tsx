import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { getParentUpcomingEvaluations } from "../parent.api"
import { ParentUpcomingEvaluations } from "../ParentUpcomingEvaluations"

vi.mock("@/modules/parent-portal/parent.api", () => ({ getParentUpcomingEvaluations: vi.fn() }))

const renderBlock = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ParentUpcomingEvaluations studentId="student-1" />
  </QueryClientProvider>,
)

describe("ParentUpcomingEvaluations", () => {
  beforeEach(() => vi.clearAllMocks())

  it("liste les devoirs à préparer avec leur matière et leur horaire", async () => {
    vi.mocked(getParentUpcomingEvaluations).mockResolvedValue([
      { id: "e1", label: "Devoir 2", subject: "Mathématiques", date: "2099-01-12", startTime: "08:00", endTime: "09:00" },
    ])
    renderBlock()
    expect(await screen.findByRole("heading", { name: "Évaluations à préparer" })).toBeInTheDocument()
    expect(screen.getByText("Mathématiques")).toBeInTheDocument()
    expect(screen.getByText("Devoir 2")).toBeInTheDocument()
    expect(screen.getByText(/08:00 - 09:00/)).toBeInTheDocument()
  })

  it("n’affiche rien quand aucun devoir n’est prévu", async () => {
    vi.mocked(getParentUpcomingEvaluations).mockResolvedValue([])
    const { container } = renderBlock()
    await waitFor(() => expect(container).toBeEmptyDOMElement())
    expect(getParentUpcomingEvaluations).toHaveBeenCalledWith("student-1")
  })
})
