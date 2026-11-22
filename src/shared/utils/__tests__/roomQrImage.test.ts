import { afterEach, describe, expect, it, vi } from "vitest"

import {
  composeRoomQrImage,
  fitTitle,
  ROOM_QR_BRAND_LABEL,
  ROOM_QR_IMAGE_QR_SIZE,
  wrapWords,
} from "../roomQrImage"

// Mesure factice : 10 px par caractère, indépendante de la police (jsdom n'a pas de vrai canvas).
const tenPxPerChar = () => (text: string) => text.length * 10

describe("wrapWords", () => {
  it("garde un titre court sur une seule ligne", () => {
    expect(wrapWords("Salle 101", 500, (t) => t.length * 10)).toEqual(["Salle 101"])
  })

  it("passe à la ligne entre les mots quand la largeur est dépassée", () => {
    expect(wrapWords("Laboratoire de physique chimie", 160, (t) => t.length * 10)).toEqual([
      "Laboratoire de",
      "physique chimie",
    ])
  })
})

describe("fitTitle", () => {
  it("prend la plus grande police quand le nom tient", () => {
    const fitted = fitTitle("Salle 101", 704, tenPxPerChar)
    expect(fitted.fontSize).toBe(64)
    expect(fitted.lines).toEqual(["Salle 101"])
  })

  it("réduit la police pour un nom long, sans dépasser la largeur", () => {
    const measureAt = (fontSize: number) => (text: string) => text.length * fontSize * 0.5
    const fitted = fitTitle("Amphithéâtre des sciences expérimentales", 704, measureAt)
    expect(fitted.lines.length).toBeLessThanOrEqual(3)
    for (const line of fitted.lines) {
      expect(measureAt(fitted.fontSize)(line)).toBeLessThanOrEqual(704)
    }
  })

  it("tronque avec « … » un nom démesuré", () => {
    const measureAt = (fontSize: number) => (text: string) => text.length * fontSize
    const fitted = fitTitle("mot ".repeat(80).trim(), 704, measureAt)
    expect(fitted.fontSize).toBe(32)
    expect(fitted.lines).toHaveLength(3)
    expect(fitted.lines[2]?.endsWith("…")).toBe(true)
    for (const line of fitted.lines) {
      expect(measureAt(fitted.fontSize)(line)).toBeLessThanOrEqual(704)
    }
  })
})

describe("composeRoomQrImage", () => {
  afterEach(() => vi.restoreAllMocks())

  const fakeContext = () => {
    const calls: Array<{ op: string; args: unknown[]; font: string }> = []
    const ctx = {
      font: "",
      fillStyle: "",
      textAlign: "",
      textBaseline: "",
      measureText: (text: string) => ({ width: text.length * 10 }),
      fillRect: () => undefined,
      fillText: (...args: unknown[]) => calls.push({ op: "fillText", args, font: ctx.font }),
      drawImage: (...args: unknown[]) => calls.push({ op: "drawImage", args, font: ctx.font }),
    }
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never)
    return calls
  }

  it("dessine le nom de la salle en grand au-dessus du QR, puis la mention IvoirEdu en tout petit", () => {
    const calls = fakeContext()
    const qr = document.createElement("canvas")

    const image = composeRoomQrImage(qr, "Salle 101")

    expect(image).not.toBeNull()
    expect(calls.map((call) => call.op)).toEqual(["fillText", "drawImage", "fillText"])

    const [title, qrDraw, brand] = calls
    expect(title?.args[0]).toBe("Salle 101")
    expect(qrDraw?.args[0]).toBe(qr)
    expect(qrDraw?.args.slice(3)).toEqual([ROOM_QR_IMAGE_QR_SIZE, ROOM_QR_IMAGE_QR_SIZE])
    expect(brand?.args[0]).toBe(ROOM_QR_BRAND_LABEL)

    // Le titre est placé au-dessus du QR ; la mention en dessous.
    expect(title?.args[2] as number).toBeLessThan(qrDraw?.args[2] as number)
    expect(brand?.args[2] as number).toBeGreaterThan((qrDraw?.args[2] as number) + ROOM_QR_IMAGE_QR_SIZE)

    // Titre en grand, mention en tout petit.
    const fontSize = (font: string) => Number(/(\d+)px/.exec(font)?.[1])
    expect(fontSize(title?.font ?? "")).toBeGreaterThanOrEqual(32)
    expect(fontSize(brand?.font ?? "")).toBeLessThanOrEqual(20)
    expect(fontSize(title?.font ?? "")).toBeGreaterThan(fontSize(brand?.font ?? "") * 2)
  })

  it("retourne null si le contexte 2D est indisponible", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null)
    expect(composeRoomQrImage(document.createElement("canvas"), "Salle 101")).toBeNull()
  })
})
