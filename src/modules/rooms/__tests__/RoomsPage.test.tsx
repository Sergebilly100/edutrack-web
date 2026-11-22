import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { MemoryRouter } from "react-router-dom"
import { OnboardingContextProvider } from "@/modules/onboarding/OnboardingReturn"

const listRoomsMock = vi.fn()
const updateRoomMock = vi.fn()
const regenerateRoomQrMock = vi.fn()

vi.mock("@/modules/rooms/rooms.api", () => ({
  listRooms: () => listRoomsMock(),
  createRoom: vi.fn(),
  updateRoom: (roomId: string, payload: unknown) => updateRoomMock(roomId, payload),
  deleteRoom: vi.fn(),
  getRoomQr: vi.fn(),
  regenerateRoomQr: (roomId: string) => regenerateRoomQrMock(roomId),
}))

vi.mock("@/shared/hooks/usePermissions", () => ({
  usePermissions: () => ({
    hasPermission: (_perm: string) => true,
    refreshPermissions: vi.fn(),
  }),
}))

vi.mock("@/shared/components/QRCodeGenerator", () => ({
  QRCodeGenerator: ({ roomName }: { roomName: string }) => (
    <div data-testid="qr-generator">{roomName}</div>
  ),
}))

vi.mock("@/shared/components/OfflineGuard", () => ({
  OfflineGuard: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

vi.mock("@/shared/components/OfflineIndicator", () => ({
  OfflineIndicator: () => null,
}))

vi.mock("@/shared/components/TourGuide", () => ({
  TourGuide: () => <div data-testid="tour-guide" />,
}))

import RoomsPage from "@/modules/rooms/RoomsPage"
import { useAuthStore } from "@/shared/store/auth.store"
import type { RoomListItem } from "@/modules/rooms/rooms.api"

const createQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })

const renderRoomsPage = (onboardingFocus = false) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={["/rooms"]}>
        {onboardingFocus ? (
          <OnboardingContextProvider value={{ target: "/onboarding?step=3&school=A", focusStep: 3, schoolId: "A" }}>
            <RoomsPage />
          </OnboardingContextProvider>
        ) : <RoomsPage />}
      </MemoryRouter>
    </QueryClientProvider>
  )

const makeRoom = (overrides: Partial<RoomListItem> = {}): RoomListItem => ({
  id: "room-1",
  name: "Salle A",
  building: "Bâtiment Principal",
  capacity: 30,
  latitude: null,
  longitude: null,
  geoRadius: 100,
  isActive: true,
  createdAt: "2026-01-01T00:00:00Z",
  stats: { weeklySchedulesCount: 3, scansCount: 12, scansAlertThreshold: 2500, scansAlert: false },
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ user: null })
})

describe("RoomsPage", () => {
  it("affiche le skeleton de chargement puis les données", async () => {
    listRoomsMock.mockResolvedValueOnce(new Promise(() => {}))

    renderRoomsPage()

    expect(screen.getByText(/chargement des salles/i)).toBeInTheDocument()
  })

  it("affiche l'état vide si aucune salle", async () => {
    listRoomsMock.mockResolvedValueOnce([])

    renderRoomsPage()

    await waitFor(() => {
      expect(screen.getByText(/^aucune salle$/i)).toBeInTheDocument()
    })
  })

  it("affiche la liste des salles avec noms et bâtiments", async () => {
    listRoomsMock.mockResolvedValueOnce([
      makeRoom({ id: "r1", name: "Salle 101", building: "Annexe" }),
      makeRoom({ id: "r2", name: "Salle 202", building: null }),
    ])

    renderRoomsPage()

    await waitFor(() => {
      expect(screen.getByText("Salle 101")).toBeInTheDocument()
      expect(screen.getByText("Salle 202")).toBeInTheDocument()
    })
  })

  it("masque le guide en mode assistant", async () => {
    listRoomsMock.mockResolvedValue([])
    renderRoomsPage(true)
    await screen.findByText(/^aucune salle$/i)
    expect(screen.queryByRole("button", { name: "Ouvrir l'aide de la page" })).not.toBeInTheDocument()
    expect(screen.queryByTestId("tour-guide")).not.toBeInTheDocument()
  })

  it("garde le guide dans la page normale", async () => {
    // L'aide de la page dépend de l'adresse (/rooms) et du rôle : sans eux le bouton n'existe pas.
    useAuthStore.setState({ user: { id: "u", role: "director", schemaName: "s", tenantId: "t" } as never })
    listRoomsMock.mockResolvedValue([])
    renderRoomsPage()
    await screen.findByText(/^aucune salle$/i)
    expect(screen.getByRole("button", { name: "Ouvrir l'aide de la page" })).toBeInTheDocument()
    expect(screen.getByTestId("tour-guide")).toBeInTheDocument()
  })

  it("met à jour le badge GPS immédiatement après ajout de coordonnées", async () => {
    // Salle sans GPS au départ
    listRoomsMock.mockResolvedValue([
      makeRoom({ id: "r1", name: "Salle GPS", latitude: null, longitude: null }),
    ])

    // updateRoom retourne la salle avec les nouvelles coordonnées
    updateRoomMock.mockResolvedValue(
      makeRoom({ id: "r1", name: "Salle GPS", latitude: 5.345, longitude: -4.012, geoRadius: 100 })
    )

    renderRoomsPage()

    // Attendre l'affichage initial : GPS non configuré
    await waitFor(() => {
      expect(screen.getByText("Salle GPS")).toBeInTheDocument()
    })
    expect(screen.getByText(/GPS non configuré/i)).toBeInTheDocument()

    // Ouvrir le dialog d'édition
    fireEvent.click(screen.getByRole("button", { name: /Modifier/i }))

    // Remplir les coordonnées GPS
    const latInput = await screen.findByLabelText(/Latitude GPS/i)
    const lonInput = screen.getByLabelText(/Longitude GPS/i)
    fireEvent.change(latInput, { target: { value: "5.345" } })
    fireEvent.change(lonInput, { target: { value: "-4.012" } })

    // Sauvegarder → ouvre le dialog de confirmation
    fireEvent.click(screen.getByRole("button", { name: /Sauvegarder/i }))

    // Confirmer
    const confirmButton = await screen.findByRole("button", { name: /Confirmer/i })
    fireEvent.click(confirmButton)

    // updateRoom doit avoir été appelé avec les bonnes coordonnées
    await waitFor(() => {
      expect(updateRoomMock).toHaveBeenCalledWith(
        "r1",
        expect.objectContaining({ latitude: 5.345, longitude: -4.012 })
      )
    })

    // Le badge doit passer à "GPS configuré" IMMÉDIATEMENT (sans attendre un refetch)
    await waitFor(() => {
      expect(screen.getByText(/GPS configuré/i)).toBeInTheDocument()
    })
    expect(screen.queryByText(/GPS non configuré/i)).not.toBeInTheDocument()
  })

  describe("suivi des scans du QR", () => {
    const alertStats = { weeklySchedulesCount: 3, scansCount: 2600, scansAlertThreshold: 2500, scansAlert: true }

    it("sans salle au seuil : nombre normal, pas d'alerte", async () => {
      listRoomsMock.mockResolvedValue([makeRoom({ id: "r1", stats: { ...alertStats, scansCount: 2499, scansAlert: false } })])

      renderRoomsPage()

      const count = await screen.findByTestId("room-scans-r1")
      expect(count).toHaveTextContent(/^2\s?499$/)
      expect(count).not.toHaveClass("text-red-600")
      expect(screen.queryByTestId("rooms-scan-alert")).not.toBeInTheDocument()
      expect(screen.queryByText(/Régénération conseillée/i)).not.toBeInTheDocument()
    })

    it("au seuil : nombre en rouge, badge et alerte conseillant la régénération", async () => {
      listRoomsMock.mockResolvedValue([
        makeRoom({ id: "r1", name: "Salle 101", stats: alertStats }),
        makeRoom({ id: "r2", name: "Salle 202" }),
      ])

      renderRoomsPage()

      const count = await screen.findByTestId("room-scans-r1")
      expect(count).toHaveTextContent(/^2\s?600$/)
      expect(count).toHaveClass("text-red-600")
      expect(screen.getByTestId("room-scans-r2")).not.toHaveClass("text-red-600")
      expect(screen.getByText("Régénération conseillée")).toBeInTheDocument()

      const alert = screen.getByTestId("rooms-scan-alert")
      expect(alert).toHaveTextContent("Le QR de la salle Salle 101 a atteint")
      expect(alert).toHaveTextContent(/2\s?500 scans/)
      expect(alert).not.toHaveTextContent("Salle 202")
    })

    it("régénérer le QR remet le compteur à zéro et retire l'alerte", async () => {
      listRoomsMock.mockResolvedValue([makeRoom({ id: "r1", name: "Salle 101", stats: alertStats })])
      regenerateRoomQrMock.mockResolvedValue({ roomName: "Salle 101", qrToken: "t".repeat(64), qrUrl: "https://x/scan" })

      renderRoomsPage()

      await screen.findByTestId("rooms-scan-alert")
      fireEvent.click(screen.getByRole("button", { name: /^Régénérer$/ }))
      fireEvent.click(await screen.findByRole("button", { name: "Régénérer le QR" }))

      await waitFor(() => expect(regenerateRoomQrMock).toHaveBeenCalledWith("r1"))
      await waitFor(() => expect(screen.queryByTestId("rooms-scan-alert")).not.toBeInTheDocument())
      expect(screen.getByTestId("room-scans-r1")).toHaveTextContent("0")
      expect(screen.queryByText("Régénération conseillée")).not.toBeInTheDocument()
    })
  })
})
