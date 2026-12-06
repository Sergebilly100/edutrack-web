import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }))
vi.mock("@/shared/api/client", () => ({ apiClient: { get: getMock } }))
// Vrai hook : le terme vient de GET /school/info (teaching_type), pas du setup global.
vi.unmock("@/shared/hooks/useStudentLabel")

import { EnrollmentProgress } from "../EnrollmentProgress"

const renderFor = (teachingType: string) => {
  getMock.mockResolvedValue({ data: { teaching_type: teachingType } })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<QueryClientProvider client={client}><EnrollmentProgress currentStep={1} /></QueryClientProvider>)
}

describe("EnrollmentProgress : terme de l'école", () => {
  it("université : « Étudiant et classe »", async () => {
    renderFor("superieur")
    expect(await screen.findByText("Étudiant et classe")).toBeInTheDocument()
    expect(screen.queryByText(/élève/i)).not.toBeInTheDocument()
  })

  it("lycée : « Élève et classe »", async () => {
    renderFor("secondaire")
    await vi.waitFor(() => expect(getMock).toHaveBeenCalledWith("/school/info"))
    expect(screen.getByText("Élève et classe")).toBeInTheDocument()
  })
})
