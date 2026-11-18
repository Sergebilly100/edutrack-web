import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  role: "teacher" as "teacher" | "director",
  fetchNotifications: vi.fn(),
  markRead: vi.fn(),
  markAll: vi.fn(),
}))

vi.mock("@/shared/store/auth.store", () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector({ user: { role: mocks.role } }),
}))
vi.mock("@/modules/validations/validations.api", () => ({
  fetchTeacherNotifications: mocks.fetchNotifications,
  markTeacherNotificationRead: mocks.markRead,
  markAllTeacherNotificationsRead: mocks.markAll,
}))

import { TeacherNotificationBell } from "../TeacherNotificationBell"

const notification = {
  id: "teacher-notification-one",
  type: "attendance_rejected",
  message: "Votre présence a été refusée.",
  createdAt: "2026-10-20T09:00:00.000Z",
  readAt: null,
}

const renderBell = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <QueryClientProvider client={queryClient}>
        <Routes>
          <Route path="/dashboard" element={<TeacherNotificationBell />} />
          <Route path="/academic/notes" element={<p>Écran des notes</p>} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return { view, queryClient }
}

describe("TeacherNotificationBell", () => {
  beforeEach(() => {
    mocks.role = "teacher"
    mocks.fetchNotifications.mockReset()
    mocks.markRead.mockReset()
    mocks.markAll.mockReset()
    mocks.fetchNotifications.mockResolvedValue([notification])
    mocks.markRead.mockResolvedValue(undefined)
  })

  it("affiche la cloche du professeur avec son badge et ouvre la fenêtre des notifications", async () => {
    const { view, queryClient } = renderBell()
    try {
      fireEvent.click(await screen.findByRole("button", { name: "Mes notifications (1 non lue)" }))
      const popup = await screen.findByRole("dialog", { name: "Notifications" })
      expect(within(popup).getByText("Présence refusée")).toBeInTheDocument()
      expect(within(popup).getByText("Votre présence a été refusée.")).toBeInTheDocument()

      fireEvent.click(within(popup).getByRole("button", { name: /Présence refusée/ }))
      await waitFor(() => expect(mocks.markRead.mock.calls[0]?.[0]).toBe("teacher-notification-one"))

      fireEvent.click(within(popup).getByRole("button", { name: "Fermer les notifications" }))
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    } finally {
      view.unmount()
      queryClient.clear()
    }
  })

  it("présente une réclamation de bulletin et ouvre l’écran de correction au clic", async () => {
    mocks.fetchNotifications.mockResolvedValue([{
      id: "claim-notification", type: "custom", message: "La direction vous demande de vérifier les notes d’Anglais.",
      createdAt: "2026-11-18T09:00:00.000Z", readAt: null,
      metadata: { kind: "report_card_claim", url: "/academic/notes?classId=c1&gradingPeriodId=p1&claimId=r1" },
    }])
    const { view, queryClient } = renderBell()
    try {
      fireEvent.click(await screen.findByRole("button", { name: "Mes notifications (1 non lue)" }))
      const popup = await screen.findByRole("dialog", { name: "Notifications" })
      fireEvent.click(within(popup).getByRole("button", { name: /Correction de note demandée/ }))
      await waitFor(() => expect(mocks.markRead).toHaveBeenCalledWith("claim-notification", expect.anything()))
      expect(await screen.findByText("Écran des notes")).toBeInTheDocument()
    } finally {
      view.unmount()
      queryClient.clear()
    }
  })

  it("ne rend rien et ne charge rien pour un autre rôle (pages partagées avec la direction)", () => {
    mocks.role = "director"
    const { view, queryClient } = renderBell()
    try {
      expect(screen.queryByRole("button")).not.toBeInTheDocument()
      expect(mocks.fetchNotifications).not.toHaveBeenCalled()
    } finally {
      view.unmount()
      queryClient.clear()
    }
  })
})
