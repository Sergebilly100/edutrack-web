import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { beforeEach, expect, it, vi } from "vitest"

const api = vi.hoisted(() => ({
  notifications: vi.fn(),
  markRead: vi.fn(),
  markAll: vi.fn(),
}))
vi.mock("../parent.api", () => ({
  listParentNotifications: api.notifications,
  markParentNotificationRead: api.markRead,
  markAllParentNotificationsRead: api.markAll,
}))

import ParentNotificationsPanel from "../ParentNotificationsPanel"

function PaymentsRoute() {
  const location = useLocation()
  return <p>Payments student: {new URLSearchParams(location.search).get("student")}</p>
}

const unreadNotification = {
  id: "notification-one",
  type: "payment_reminder" as const,
  message: "Un versement est attendu.",
  createdAt: "2026-10-20T09:00:00.000Z",
  readAt: null,
  studentId: "student-target",
  studentName: "Awa",
}

const renderPanel = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/parent/dashboard"]}>
        <Routes>
          <Route path="/parent/dashboard" element={<ParentNotificationsPanel />} />
          <Route path="/parent/payments" element={<PaymentsRoute />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { view, queryClient }
}

beforeEach(() => {
  api.notifications.mockReset()
  api.markRead.mockReset()
  api.markAll.mockReset()
  api.notifications.mockResolvedValue({ notifications: [unreadNotification], unreadCount: 1 })
  api.markRead.mockResolvedValue(undefined)
  api.markAll.mockResolvedValue(undefined)
})

it("affiche le nombre de nouveautés sur la cloche et ouvre les notifications dans une fenêtre", async () => {
  const { view, queryClient } = renderPanel()
  try {
    const bell = await screen.findByRole("button", { name: "Voir les notifications (1 non lue)" })
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()

    fireEvent.click(bell)

    const popup = await screen.findByRole("dialog", { name: "Notifications" })
    expect(within(popup).getByText("1 non lue")).toBeInTheDocument()
    expect(within(popup).getByText("Rappel de scolarité")).toBeInTheDocument()
    expect(within(popup).getByText("Nouveau")).toBeInTheDocument()
    expect(within(popup).getByText("Un versement est attendu.")).toBeInTheDocument()
  } finally {
    view.unmount()
    queryClient.clear()
  }
})

it("redirige une relance financière vers le paiement de l’enfant concerné et ferme la fenêtre", async () => {
  const { view, queryClient } = renderPanel()
  try {
    fireEvent.click(await screen.findByRole("button", { name: /Voir les notifications/ }))
    fireEvent.click(await screen.findByRole("button", { name: /Rappel de scolarité/ }))

    expect(await screen.findByText("Payments student: student-target")).toBeInTheDocument()
    expect(api.markRead.mock.calls[0]?.[0]).toBe("notification-one")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  } finally {
    view.unmount()
    queryClient.clear()
  }
})

it("marque tout comme lu depuis la fenêtre", async () => {
  const { view, queryClient } = renderPanel()
  try {
    fireEvent.click(await screen.findByRole("button", { name: /Voir les notifications/ }))
    fireEvent.click(await screen.findByRole("button", { name: "Tout lire" }))
    await waitFor(() => expect(api.markAll).toHaveBeenCalledTimes(1))
  } finally {
    view.unmount()
    queryClient.clear()
  }
})

it("affiche un état vide explicite et se ferme avec Échap", async () => {
  api.notifications.mockResolvedValue({ notifications: [], unreadCount: 0 })
  const { view, queryClient } = renderPanel()
  try {
    fireEvent.click(await screen.findByRole("button", { name: "Voir les notifications" }))
    const popup = await screen.findByRole("dialog", { name: "Notifications" })
    expect(within(popup).getByText("Tout est lu")).toBeInTheDocument()
    expect(within(popup).getByText(/Aucune notification pour le moment/)).toBeInTheDocument()
    expect(within(popup).queryByRole("button", { name: "Tout lire" })).not.toBeInTheDocument()

    fireEvent.keyDown(document, { key: "Escape" })
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  } finally {
    view.unmount()
    queryClient.clear()
  }
})

it("propose de réessayer quand le chargement échoue", async () => {
  api.notifications.mockRejectedValue(new Error("offline"))
  const { view, queryClient } = renderPanel()
  try {
    fireEvent.click(await screen.findByRole("button", { name: "Voir les notifications" }))
    expect(await screen.findByText("Impossible de charger vos notifications.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }))
    await waitFor(() => expect(api.notifications.mock.calls.length).toBeGreaterThan(1))
  } finally {
    view.unmount()
    queryClient.clear()
  }
})
