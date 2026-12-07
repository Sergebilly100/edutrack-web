import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { MemoryRouter } from "react-router-dom"

const toastMock = vi.fn()

vi.mock("@/modules/auth/auth.api", () => ({
  updateMyProfile: vi.fn(),
}))

vi.mock("@/modules/settings/settings.api", () => ({
  changePassword: vi.fn(),
}))

vi.mock("@/components/ui/use-toast", () => ({
  useToast: () => ({ toast: toastMock }),
}))

vi.mock("@/shared/components", () => ({
  OfflineGuard: ({ children }: { children: ReactNode }) => <>{children}</>,
  OfflineIndicator: () => null,
}))

vi.mock("@/shared/store/auth.store", () => ({
  useAuthStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      user: {
        id: "teacher-1",
        name: "Mariam Coulibaly",
        role: "teacher",
        phone: "2250701000004",
        email: "mariam.coulibaly@sainte-marie.ci",
        profilePhotoUrl: null,
      },
      setUser: vi.fn(),
      setAccessToken: vi.fn(),
    }),
}))

import AccountPage from "@/modules/account/AccountPage"
import { updateMyProfile } from "@/modules/auth/auth.api"

const renderPage = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AccountPage />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe("Compte professeur", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("garde le sélecteur de photo hors du flux de largeur et l'action de sauvegarde dans le formulaire", () => {
    renderPage()

    const fileInput = document.querySelector('input[type="file"]')
    const saveButton = screen.getByRole("button", { name: "Enregistrer le profil" })

    expect(fileInput).toHaveClass("!absolute", "!w-px", "!h-px")
    expect(saveButton).not.toHaveClass("fixed")
    expect(screen.getByRole("button", { name: "Changer la photo de profil" })).toBeVisible()
  })

  describe("numéro de téléphone", () => {
    const submitPhone = async (value: string) => {
      renderPage()
      fireEvent.change(screen.getByLabelText("Numéro de téléphone"), { target: { value } })
      fireEvent.click(screen.getByRole("button", { name: "Enregistrer le profil" }))
    }

    it.each(["12345678", "0700", "abcdefghij"])("refuse un numéro incorrect (%s)", async (value) => {
      await submitPhone(value)
      expect(await screen.findByText(/Saisissez un numéro à 10 chiffres/)).toBeInTheDocument()
      expect(updateMyProfile).not.toHaveBeenCalled()
    })

    it("enregistre un numéro saisi à la locale au format complet 225…", async () => {
      vi.mocked(updateMyProfile).mockResolvedValue({ name: "Mariam Coulibaly", phone: "2250700000001" } as never)
      await submitPhone("07 00 00 00 01")
      await waitFor(() => expect(updateMyProfile).toHaveBeenCalledWith(expect.objectContaining({ phone: "2250700000001" })))
    })
  })
})
