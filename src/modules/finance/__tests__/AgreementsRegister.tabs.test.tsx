import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const listMock = vi.hoisted(() => vi.fn())
vi.mock("@/shared/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: () => false }) }))
vi.mock("../finance.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../finance.api")>()),
  listAgreementsRegister: listMock,
  getOverridesSummary: vi.fn().mockResolvedValue({ beneficiaries: 0, discountCount: 0, customTotalCount: 0, totalDiscounts: 0, lateCount: 0, lateAmount: 0, totalPaid: 0, remainingDue: 0 }),
}))
vi.mock("../components/StudentSearch", () => ({ StudentSearch: () => null }))
vi.mock("../components/AgreementDetailDialog", () => ({ AgreementDetailDialog: () => null }))

import { AgreementsRegister } from "../components/AgreementsRegister"

const emptyPage = { entries: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } }

const mount = (url: string) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
  <MemoryRouter initialEntries={[url]}><AgreementsRegister schoolYearId="y1" /></MemoryRouter></QueryClientProvider>)

const lastCall = () => listMock.mock.calls.at(-1)?.[0]

describe("AgreementsRegister – filtres séparés par onglet", () => {
  beforeEach(() => { listMock.mockReset().mockResolvedValue(emptyPage) })

  it("les filtres d'un onglet ne s'appliquent pas à l'autre et sont restaurés au retour", async () => {
    mount("/finance?view=agreements&kind=overrides&status=active&payment=late&q=kone")
    const input = await screen.findByLabelText("Rechercher un accord")
    await waitFor(() => expect(lastCall()).toMatchObject({ kind: "overrides", status: "active", payment: "late", search: "kone" }))
    expect(input).toHaveValue("kone")

    fireEvent.click(screen.getByRole("tab", { name: "Échéanciers négociés" }))
    await waitFor(() => expect(lastCall()).toMatchObject({ kind: "schedules", status: "all", payment: "all", search: "" }))
    expect(screen.getByLabelText("Rechercher un accord")).toHaveValue("")

    fireEvent.change(screen.getByLabelText("Rechercher un accord"), { target: { value: "abc" } })
    await waitFor(() => expect(lastCall()).toMatchObject({ kind: "schedules", search: "abc" }), { timeout: 1500 })

    fireEvent.click(screen.getByRole("tab", { name: "Remises et ajustements" }))
    await waitFor(() => expect(lastCall()).toMatchObject({ kind: "overrides", status: "active", payment: "late", search: "kone", page: 1 }))
    expect(screen.getByLabelText("Rechercher un accord")).toHaveValue("kone")

    fireEvent.click(screen.getByRole("tab", { name: "Échéanciers négociés" }))
    await waitFor(() => expect(lastCall()).toMatchObject({ kind: "schedules", status: "all", payment: "all", search: "abc" }))
    expect(screen.getByLabelText("Rechercher un accord")).toHaveValue("abc")
  })

  it("cliquer l'onglet déjà affiché ne réinitialise rien", async () => {
    mount("/finance?view=agreements&kind=overrides&status=withdrawn&q=fatou")
    await waitFor(() => expect(lastCall()).toMatchObject({ status: "withdrawn", search: "fatou" }))
    const calls = listMock.mock.calls.length
    fireEvent.click(screen.getByRole("tab", { name: "Remises et ajustements" }))
    expect(screen.getByLabelText("Rechercher un accord")).toHaveValue("fatou")
    expect(listMock.mock.calls.length).toBe(calls)
  })
})
