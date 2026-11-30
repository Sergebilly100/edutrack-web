import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const useQRScannerMock = vi.fn()

vi.mock("@/shared/hooks/useQRScanner", () => {
  return {
    useQRScanner: (options: unknown) => useQRScannerMock(options),
  }
})

vi.mock("@/shared/hooks/use-toast", () => {
  return {
    toast: vi.fn(),
    useToast: vi.fn(),
  }
})

import QRScanner from "@/modules/attendance/QRScanner"

describe("QRScanner", () => {
  beforeEach(() => {
    vi.clearAllMocks()

    useQRScannerMock.mockReturnValue({
      startScan: vi.fn(async () => undefined),
      stopScan: vi.fn(async () => undefined),
      isScanning: false,
      lastResult: null,
      error: "Aucune caméra disponible sur cet appareil",
      hasPermission: false,
    })
  })

  it("shows manual error and does not call onTokenDetected when manual token is empty", () => {
    const onTokenDetected = vi.fn()

    render(
      <QRScanner
        scheduleId="schedule-1"
        scanType="start"
        onTokenDetected={onTokenDetected}
      />
    )

    fireEvent.click(screen.getByRole("button", { name: "Valider" }))

    expect(screen.getByText("Veuillez saisir un code QR valide")).toBeInTheDocument()
    expect(onTokenDetected).not.toHaveBeenCalled()
  })

  it("refuse un code incomplet avec un message qui renvoie au code imprimé sous le QR", () => {
    const onTokenDetected = vi.fn()
    render(<QRScanner scheduleId="schedule-1" scanType="start" onTokenDetected={onTokenDetected} />)

    fireEvent.change(screen.getByTestId("teacher-qr-manual-input"), { target: { value: "K7M2" } })
    fireEvent.click(screen.getByRole("button", { name: "Valider" }))

    expect(screen.getByText(/saisissez les 8 caractères imprimés sous le QR/)).toBeInTheDocument()
    expect(onTokenDetected).not.toHaveBeenCalled()
  })

  it("accepte le code tel qu'imprimé (avec tiret) ou recopié en minuscules, et l'envoie sans tiret", () => {
    const onTokenDetected = vi.fn()
    render(<QRScanner scheduleId="schedule-1" scanType="start" onTokenDetected={onTokenDetected} />)

    fireEvent.change(screen.getByTestId("teacher-qr-manual-input"), { target: { value: "k7m2-9qxp" } })
    fireEvent.click(screen.getByRole("button", { name: "Valider" }))

    expect(onTokenDetected).toHaveBeenCalledWith("K7M29QXP")
  })
})
