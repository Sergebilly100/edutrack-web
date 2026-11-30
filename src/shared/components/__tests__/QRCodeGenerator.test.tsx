import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const composeMock = vi.hoisted(() => vi.fn())

vi.mock("@/shared/utils/roomQrImage", async () => {
  const actual = await vi.importActual<typeof import("@/shared/utils/roomQrImage")>("@/shared/utils/roomQrImage")
  return { ...actual, composeRoomQrImage: composeMock }
})

import { QRCodeGenerator } from "../QRCodeGenerator"

const TOKEN = "a".repeat(64)

beforeEach(() => {
  vi.clearAllMocks()
  // jsdom n'implémente pas le canvas : évite le bruit d'erreur de qrcode.react.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null)
})

describe("QRCodeGenerator", () => {
  it("affiche le nom de la salle en grand au-dessus du QR, puis la mention IvoirEdu en tout petit", () => {
    const { container } = render(<QRCodeGenerator roomName="Salle 101" roomToken={TOKEN} manualCode="K7M29QXP" />)

    const sheet = screen.getByTestId("room-qr-sheet")
    const heading = screen.getByRole("heading", { name: "Salle 101" })
    const brand = screen.getByText("IvoirEdu - Gestion scolaire")
    const qr = sheet.querySelector("svg")

    expect(sheet).toContainElement(heading)
    expect(sheet).toContainElement(brand)
    expect(qr).not.toBeNull()
    // Ordre dans l'image : nom, QR, mention.
    expect(heading.compareDocumentPosition(qr as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect((qr as Node).compareDocumentPosition(brand) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(heading).toHaveClass("text-2xl", "font-bold")
    expect(brand).toHaveClass("text-[10px]")
    // Le code de secours est dans la feuille imprimée, sous le QR et avant la mention IvoirEdu.
    const code = screen.getByTestId("room-qr-code")
    expect(sheet).toContainElement(code)
    expect(code).toHaveTextContent("K7M2-9QXP")
    expect((qr as Node).compareDocumentPosition(code) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(code.compareDocumentPosition(brand) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(container.querySelectorAll("[data-testid='room-qr-code'] p")).toHaveLength(2)
  })

  it("télécharge l'image composée (nom + QR + mention) sous un nom de fichier propre", () => {
    const toBlob = vi.fn((callback: (blob: Blob | null) => void) => callback(new Blob(["png"], { type: "image/png" })))
    composeMock.mockReturnValue({ toBlob })
    const createObjectURL = vi.fn(() => "blob:test")
    const revokeObjectURL = vi.fn()
    Object.assign(URL, { createObjectURL, revokeObjectURL })
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined)

    render(<QRCodeGenerator roomName="Salle Étoile 1" roomToken={TOKEN} manualCode="K7M29QXP" />)
    fireEvent.click(screen.getByRole("button", { name: /Télécharger/i }))

    expect(composeMock).toHaveBeenCalledTimes(1)
    expect(composeMock.mock.calls[0]?.[1]).toBe("Salle Étoile 1")
    expect(composeMock.mock.calls[0]?.[2]).toBe("K7M29QXP")
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), "image/png")
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test")
  })

  it("ne télécharge rien si l'image ne peut pas être composée", () => {
    composeMock.mockReturnValue(null)
    const createObjectURL = vi.fn()
    Object.assign(URL, { createObjectURL })

    render(<QRCodeGenerator roomName="Salle 101" roomToken={TOKEN} manualCode="K7M29QXP" />)
    fireEvent.click(screen.getByRole("button", { name: /Télécharger/i }))

    expect(createObjectURL).not.toHaveBeenCalled()
  })
})
