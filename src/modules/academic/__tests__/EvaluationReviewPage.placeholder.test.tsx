import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { fetchOptions, fetchReview, fetchSpontaneous, remindTeacher, remindBatch } = vi.hoisted(() => ({ fetchOptions: vi.fn(), fetchReview: vi.fn(), fetchSpontaneous: vi.fn(), remindTeacher: vi.fn(), remindBatch: vi.fn() }))
vi.mock("@/modules/academic/evaluation-review.api", () => ({
  fetchReviewOptions: (...args: unknown[]) => fetchOptions(...args),
  fetchEvaluationReview: (...args: unknown[]) => fetchReview(...args),
  fetchSpontaneousReview: (...args: unknown[]) => fetchSpontaneous(...args),
  remindEvaluationTeacher: (...args: unknown[]) => remindTeacher(...args),
  remindEvaluationsBatch: (...args: unknown[]) => remindBatch(...args),
}))

import EvaluationReviewPage from "@/modules/academic/EvaluationReviewPage"
import { todayInAbidjan } from "@/modules/academic/evaluation-review.logic"

const options = {
  schoolYears: [{ id: "y1", label: "2026-2027", active: true }],
  gradingPeriods: [{ id: "p1", label: "Premier trimestre", schoolYearId: "y1", isCurrent: true, isFuture: false, hasEvaluations: true }],
  levels: [{ id: "l1", label: "6e" }], classes: [{ id: "c1", label: "6e A", levelId: "l1" }],
  subjects: [{ id: "s1", label: "Mathématiques", levelId: "l1" }], teachers: [{ id: "t1", label: "Professeur A" }],
}
const lateDate = (() => { const date = new Date(`${todayInAbidjan()}T00:00:00Z`); date.setUTCDate(date.getUTCDate() - 8); return date.toISOString().slice(0, 10) })()
const evaluation = (id: string, label: string) => ({
  id, label, date: lateDate, type: "scheduled", coefficient: 2,
  subject: { id: "s1", name: "Mathématiques" }, teacher: { id: "t1", name: "Professeur A" },
  class: { id: "c1", name: "6e A" }, level: { id: "l1", name: "6e" }, period: { id: "p1", name: "Premier trimestre" },
  notes: [{ studentId: "st2", studentName: "Koné Moussa", score: null, maxScore: null, comment: null }], expectedCount: 2, enteredCount: 1, lastReminderAt: null,
})
const review = (items: ReturnType<typeof evaluation>[]) => ({ items, summary: { evaluations: 40, grades: 1, missing: 1 }, policy: { graceDays: 7, lateDays: 14 }, page: 1, pageSize: 20, total: 40 })

const mount = () => render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><EvaluationReviewPage /></QueryClientProvider></MemoryRouter>)

describe("EvaluationReviewPage – changement de page", () => {
  beforeEach(() => {
    fetchOptions.mockReset().mockResolvedValue(options)
    fetchSpontaneous.mockReset().mockResolvedValue({ students: [], totalStudents: 0, totalNotes: 0, page: 1, pageSize: 20 })
    remindTeacher.mockReset().mockResolvedValue({ lastReminderAt: "2026-10-14T00:00:00Z" })
    remindBatch.mockReset()
  })

  it("garde la page d'évaluations affichée (atténuée, sans squelette) pendant le chargement de la suivante", async () => {
    let release: (value: ReturnType<typeof review>) => void = () => undefined
    fetchReview.mockReset()
      .mockResolvedValueOnce(review([evaluation("e1", "Devoir 1")]))
      .mockImplementationOnce(() => new Promise((resolve) => { release = resolve as typeof release }))
    mount()
    expect(await screen.findByRole("button", { name: /Devoir 1/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Suivant" }))

    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
    expect(screen.getByRole("button", { name: /Devoir 1/ })).toBeInTheDocument()
    expect(screen.queryByLabelText("Chargement des évaluations")).not.toBeInTheDocument()

    release(review([evaluation("e2", "Devoir 2")]))
    expect(await screen.findByRole("button", { name: /Devoir 2/ })).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull())
  })

  it("garde : la relance d'une évaluation de la page précédente n'ouvre aucune confirmation", async () => {
    fetchReview.mockReset()
      .mockResolvedValueOnce(review([evaluation("e1", "Devoir 1")]))
      .mockImplementationOnce(() => new Promise(() => undefined))
    mount()
    expect(await screen.findByRole("button", { name: /Devoir 1/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Suivant" }))
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull())
    fireEvent.click(screen.getByRole("button", { name: "Relancer" }))

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(remindTeacher).not.toHaveBeenCalled()
  })
})
