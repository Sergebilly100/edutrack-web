import { fireEvent, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { describe, expect, it, vi } from "vitest"

const fetchMock = vi.hoisted(() => vi.fn())
vi.mock("../finance.api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../finance.api")>()),
  fetchChangeHistory: fetchMock,
}))

import { actorLabel, summarizeChange } from "../change-history"
import { ChangeHistory } from "../components/ChangeHistory"

const NBSP = /[\u00A0\u202F]/g
const plain = (value: string) => value.replace(NBSP, " ")
const event = (action: string, before: Record<string, unknown> | null, after: Record<string, unknown>) =>
  ({ id: action, action, actorName: "KONÉ Awa", actorRole: "director", createdAt: "2026-11-16T09:30:00.000Z", before, after })

/** Décision de Serge (16/11) : « qui » et « quand » sur chaque écran, en clair. */
describe("summarizeChange", () => {
  it("décrit un plan de frais modifié, un numéro Mobile Money changé et les réglages des alertes", () => {
    const plan = summarizeChange(event("tuition.plan.updated", { totalAmount: 100000, scheduleSteps: [{}] }, { totalAmount: 120000, scheduleSteps: [{}, {}] }))
    expect(plan.title).toBe("Frais du niveau modifiés")
    expect(plan.lines.map(plain)).toEqual(["Total : 100 000 FCFA → 120 000 FCFA", "Échéances : 1 → 2"])

    const provider = summarizeChange(event("payment_provider.updated", { provider: "wave", merchantNumber: "0700000001", hasCredentials: true }, { provider: "wave", merchantNumber: "0700000002", hasCredentials: true }))
    expect(provider).toEqual({ title: "Canal Wave modifié", lines: ["Numéro : 0700000001 → 0700000002"] })

    const alerts = summarizeChange(event("parent_alerts.settings.updated", { smsUnitPriceFcfa: 1000, mandatoryAtEnrollment: false, imposedDurationMonths: null, showOnSchoolReceipt: false }, { smsUnitPriceFcfa: 1500, mandatoryAtEnrollment: true, imposedDurationMonths: 3, showOnSchoolReceipt: false }))
    expect(alerts.lines.map(plain)).toEqual([
      "Tarif mensuel par enfant : 1 000 FCFA → 1 500 FCFA",
      "Obligatoire à l’inscription : non → oui",
      "Période imposée : aucune → 3 mois",
    ])
  })

  it("décrit une remise accordée avec son motif et nomme l'auteur avec son rôle", () => {
    const granted = summarizeChange(event("tuition.override.created", null, { type: "discount", discountAmount: 10000, reason: "Fratrie" }))
    expect(granted.title).toBe("Ajustement des frais accordé")
    expect(granted.lines.map(plain)).toEqual(["remise de 10 000 FCFA", "Motif : Fratrie"])
    expect(actorLabel({ actorName: "KONÉ Awa", actorRole: "director" })).toBe("KONÉ Awa (direction)")
    expect(actorLabel({ actorName: null, actorRole: null })).toBe("Utilisateur supprimé")
  })
})

describe("ChangeHistory", () => {
  it("affiche la dernière modification puis l'historique complet dans un panneau", async () => {
    fetchMock.mockResolvedValue([
      event("payment_provider.updated", { provider: "wave", merchantNumber: "0700000001" }, { provider: "wave", merchantNumber: "0700000002" }),
      { ...event("payment_provider.updated", null, { provider: "wave", merchantNumber: "0700000001" }), id: "first", createdAt: "2026-11-10T08:00:00.000Z" },
    ])
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ChangeHistory subject={{ subject: "payment_provider", provider: "wave" }} label="Canal Wave" /></QueryClientProvider>)
    expect(await screen.findByText(/Dernière modification : KONÉ Awa \(direction\), le 16 nov\. 2026/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Voir l’historique (2)" }))
    const list = await screen.findByRole("list", { name: "Historique : Canal Wave" })
    expect(list).toHaveTextContent("Canal Wave modifié")
    expect(list).toHaveTextContent("Numéro Wave enregistré")
  })

  it("dit clairement quand rien n'a encore été modifié", async () => {
    fetchMock.mockResolvedValue([])
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ChangeHistory subject={{ subject: "parent_alerts" }} label="Alertes" /></QueryClientProvider>)
    expect(await screen.findByText("Aucune modification enregistrée.")).toBeInTheDocument()
  })
})

describe("summarizeChange : minimum de caisse et paiement rétrodaté (Lot 3)", () => {
  it("consigne le minimum de caisse fixé avec une remise ou un échéancier (avant → après)", () => {
    const granted = summarizeChange(event("tuition.override.created", null, {
      type: "discount", discountAmount: 20000, reason: "Accord", enrollmentMinimumAmount: 33333, previousEnrollmentMinimumAmount: null,
    }))
    expect(granted.lines.map(plain)).toEqual(["remise de 20 000 FCFA", "Minimum de caisse : règle par défaut du plan → 33 333 FCFA", "Motif : Accord"])

    const schedule = summarizeChange(event("tuition.student_schedule.updated", null, {
      scheduleSteps: [{}, {}], reason: "Étalement", enrollmentMinimumAmount: 40000, previousEnrollmentMinimumAmount: 30000,
    }))
    expect(schedule.lines.map(plain)).toEqual(["2 échéance(s)", "Minimum de caisse : 30 000 FCFA → 40 000 FCFA", "Motif : Étalement"])
  })

  it("n'ajoute aucune ligne de minimum quand l'accord n'y touche pas", () => {
    const granted = summarizeChange(event("tuition.override.created", null, { type: "discount", discountAmount: 10000, reason: "Fratrie" }))
    expect(granted.lines.map(plain)).toEqual(["remise de 10 000 FCFA", "Motif : Fratrie"])
  })

  it("décrit un paiement saisi à une date antérieure : date, jour de saisie, reçu", () => {
    const backdated = summarizeChange(event("payment.backdated", null, {
      amount: 30000, paymentDate: "2026-11-20", recordedAt: "2026-11-26T10:00:00.000Z", receiptNumber: "REC-20261126-0007",
    }))
    expect(backdated.title).toBe("Paiement saisi à une date antérieure")
    expect(backdated.lines.map(plain)).toEqual(["30 000 FCFA daté du 20/11/2026, saisi le 26/11/2026", "Reçu : REC-20261126-0007"])
  })
})

