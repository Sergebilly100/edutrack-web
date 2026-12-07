import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render, screen, within } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, expect, it, vi } from "vitest"

import { addDays } from "@/modules/lesson-log/lesson-log.logic"
import { todayInBusinessTimezone } from "@/shared/lib/business-date"

const api = vi.hoisted(() => ({ schedule: vi.fn(), overview: vi.fn(), upcoming: vi.fn() }))
vi.mock("../parent.api", () => ({
  listParentStudents: vi.fn().mockResolvedValue([
    { id: "student-1", first_name: "Aya", last_name: "Koné", class_name: "6ème A" },
  ]),
  getParentSubscriptionStatus: vi.fn().mockResolvedValue({ subscription: null, offer: { available: false, unit_price_fcfa: null, billing: "per_child_per_month" } }),
  getParentStats: vi.fn().mockResolvedValue({ absences_this_week: 1, absences_this_month: 1, absence_rate_month: 10, total_absences_year: 1 }),
  getParentOverview: api.overview,
  getParentSchedule: api.schedule,
  getParentUpcomingEvaluations: api.upcoming,
  getParentAbsences: vi.fn().mockResolvedValue([]),
}))

import ParentDashboardPage from "../ParentDashboardPage"

const slot = (time: string, subject: string, status: string) => ({ time, subject, subjectDisplay: subject, teacher: "Mme Koné", room: "Salle 1", status })
const renderPage = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(<MemoryRouter><QueryClientProvider client={queryClient}><ParentDashboardPage /></QueryClientProvider></MemoryRouter>)
  return { view, queryClient }
}

beforeEach(() => {
  sessionStorage.clear()
  api.upcoming.mockResolvedValue([])
  api.overview.mockResolvedValue({
    financial: { status: "late", daysLate: 4, totalPaid: 80000, totalDueYear: 300000, remainingDue: 220000, lastComputedAt: "2026-11-23" },
    latestPublishedReportCard: null,
  })
})

it("résume la journée : nombre d'absences en grand, pastille de synthèse et un statut par cours", async () => {
  api.schedule.mockResolvedValue({
    week_label: "Semaine courante",
    days: [{ day: todayInBusinessTimezone(), slots: [slot("08:30 - 09:30", "ANG", "present"), slot("09:45 - 10:45", "HG", "absent"), slot("10:45 - 11:45", "SVT", "upcoming")] }],
  })
  const { view, queryClient } = renderPage()
  try {
    expect(await screen.findByText("1 absence")).toBeInTheDocument()
    expect(screen.getByText("Au moins une absence enregistrée")).toBeInTheDocument()
    const rows = screen.getAllByRole("listitem").filter((row) => /ANG|HG|SVT/.test(row.textContent ?? ""))
    expect(rows).toHaveLength(3)
    expect(within(rows[0]!).getByText("Présent")).toBeInTheDocument()
    expect(within(rows[1]!).getByText("Absent")).toBeInTheDocument()
    expect(within(rows[2]!).getByText("À venir")).toBeInTheDocument()
  } finally {
    view.unmount()
    queryClient.clear()
  }
})

it("un jour sans absence est annoncé positivement, avec la phrase de l'application", async () => {
  api.schedule.mockResolvedValue({
    week_label: "Semaine courante",
    days: [{ day: todayInBusinessTimezone(), slots: [slot("08:30 - 09:30", "ANG", "present")] }],
  })
  const { view, queryClient } = renderPage()
  try {
    expect(await screen.findByText("0 absence")).toBeInTheDocument()
    expect(screen.getByText("Aucune absence sur les cours où l'appel a été fait.")).toBeInTheDocument()
  } finally {
    view.unmount()
    queryClient.clear()
  }
})

it("une erreur de chargement du jour n'est jamais présentée comme « aucun cours »", async () => {
  api.schedule.mockRejectedValue(new Error("Network Error"))
  const { view, queryClient } = renderPage()
  try {
    expect(await screen.findByText("Présence indisponible")).toBeInTheDocument()
    expect(screen.queryByText("Aucun cours aujourd'hui")).not.toBeInTheDocument()
  } finally {
    view.unmount()
    queryClient.clear()
  }
})

it("la carte Scolarité montre le reste dû, le statut et mène au paiement de l'enfant", async () => {
  api.schedule.mockResolvedValue({ week_label: "Semaine courante", days: [] })
  const { view, queryClient } = renderPage()
  try {
    const card = (await screen.findByText("Scolarité")).closest("a")
    expect(card).not.toBeNull()
    expect(card).toHaveAttribute("href", "/parent/payments?student=student-1")
    expect(card).toHaveTextContent(/220\s000\s*FCFA/)
    expect(within(card as HTMLElement).getByText("En retard")).toBeInTheDocument()
  } finally {
    view.unmount()
    queryClient.clear()
  }
})

it("signale dès l'accueil une évaluation de la semaine, avec le lien vers le cahier de textes", async () => {
  api.schedule.mockResolvedValue({ week_label: "Semaine courante", days: [] })
  const evaluation = (id: string, subject: string, days: number) =>
    ({ id, label: "Devoir", subject, date: addDays(todayInBusinessTimezone(), days), startTime: null, endTime: null })
  api.upcoming.mockResolvedValue([evaluation("e1", "Mathématiques", 1), evaluation("e2", "Anglais", 4), evaluation("e3", "SVT", 20)])
  const { view, queryClient } = renderPage()
  try {
    // Seules les évaluations des 7 prochains jours sont mises en avant.
    const notice = await screen.findByRole("link", { name: /2 évaluations à préparer.*Mathématiques · demain/ })
    expect(notice).toHaveAttribute("href", "/parent/cahier-de-textes?student=student-1")
    expect(screen.getByRole("link", { name: /Cahier de textes.*2 évaluations à préparer/ })).toBeInTheDocument()
  } finally {
    view.unmount()
    queryClient.clear()
  }
})
