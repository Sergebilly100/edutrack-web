import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }))
vi.mock("@/shared/api/client", () => ({ apiClient: { get: getMock } }))
// Le setup global simule useStudentLabel : ce test vérifie la vraie implémentation.
vi.unmock("@/shared/hooks/useStudentLabel")

import { useCanExportData } from "@/shared/hooks/useCanExportData"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

function Consumer() {
  const labels = useStudentLabels()
  const canExport = useCanExportData()
  return <p>{`${labels.plural} / export ${canExport ? "oui" : "non"}`}</p>
}

// Audit F-T11-04 : libellé élève et droit d'export lisent la même requête /school/info.
describe("GET /school/info partagé", () => {
  it("un seul appel pour le libellé élève et le droit d'export", async () => {
    getMock.mockResolvedValue({ data: { teaching_type: "superieur", can_export_data: false } })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={client}><Consumer /></QueryClientProvider>)

    expect(await screen.findByText("Étudiants / export non")).toBeInTheDocument()
    expect(getMock).toHaveBeenCalledTimes(1)
    expect(getMock).toHaveBeenCalledWith("/school/info")
  })
})
