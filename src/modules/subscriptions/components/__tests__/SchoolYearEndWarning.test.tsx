import { render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/shared/hooks/useStudentLabel", () => ({
  useStudentLabels: () => ({ plural: "Élèves", pluralLower: "élèves", singular: "Élève", singularLower: "élève" }),
}))

import RenewSubscriptionModal from "../RenewSubscriptionModal"
import { endsAfterSchoolYear, SchoolYearEndWarning } from "../SchoolYearEndWarning"

/** Décision de Serge (16/11) : signaler, sans bloquer, un abonnement qui dépasse la fin de l'année. */
describe("SchoolYearEndWarning", () => {
  it("compare des dates civiles, égalité comprise", () => {
    expect(endsAfterSchoolYear("2027-07-14", "2027-06-30")).toBe(true)
    expect(endsAfterSchoolYear("2027-06-30", "2027-06-30")).toBe(false)
    expect(endsAfterSchoolYear(null, "2027-06-30")).toBe(false)
  })

  it("annonce la date de fin et la fin de l'année scolaire", () => {
    render(<SchoolYearEndWarning endsAt="2027-07-14" schoolYearEndDate="2027-06-30" schoolYearLabel="2026-2027" />)
    expect(screen.getByText(/se terminera le 14 juillet 2027, après la fin de l’année scolaire 2026-2027 \(30 juin 2027\)/)).toBeInTheDocument()
  })
})

describe("RenewSubscriptionModal - fin d'année", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-05-14T10:00:00Z")) })
  afterEach(() => vi.useRealTimers())

  // Sans parentId, la modale n'appelle pas l'aperçu serveur : elle garde le calcul local.
  const renderModal = (schoolYearEndDate: string) => render(
    <QueryClientProvider client={new QueryClient()}>
      <RenewSubscriptionModal open onOpenChange={vi.fn()} parentFullName="KONÉ Mariam" studentsCount={1}
        currentEndsAt="2027-05-01" unitPriceFcfa={1000} maxDurationMonths={2}
        schoolYearEndDate={schoolYearEndDate} schoolYearLabel="2026-2027" onSubmit={vi.fn()} />
    </QueryClientProvider>,
  )

  it("prévient quand le renouvellement se termine après la fin de l'année", () => {
    renderModal("2027-06-10")
    expect(screen.getByText(/après la fin de l’année scolaire 2026-2027/)).toBeInTheDocument()
  })

  it("reste silencieux quand le renouvellement se termine avant", () => {
    renderModal("2027-06-30")
    expect(screen.queryByText(/après la fin de l’année scolaire/)).not.toBeInTheDocument()
  })
})
