/**
 * Image PNG téléchargée du QR d'une salle : nom de la salle en grand au-dessus du QR,
 * mention « IvoirEdu - Gestion scolaire » en tout petit en pied de page.
 *
 * Le fichier est destiné à l'impression : le QR exige un contraste sombre sur clair quel que soit
 * le thème de l'application (mode sombre inclus), d'où une palette d'impression fixe, propre à
 * cette image et distincte des tokens d'interface.
 */

import { formatRoomManualCode } from "./roomQrCode"

export const ROOM_QR_BRAND_LABEL = "IvoirEdu - Gestion scolaire"

/** Côté (px) du QR dessiné dans l'image téléchargée : net à l'impression. */
export const ROOM_QR_IMAGE_QR_SIZE = 640

const PRINT_INK = "#000000"
const PRINT_PAPER = "#ffffff"
const PRINT_MUTED = "#6b7280"

const IMAGE_WIDTH = 800
const PADDING_X = 48
const PADDING_TOP = 56
const PADDING_BOTTOM = 36
const TITLE_GAP = 32
const BRAND_GAP = 24
const BRAND_FONT_SIZE = 18
const CODE_FONT_SIZE = 56
const CODE_LINE_HEIGHT = 68
const CODE_HINT = "Scan impossible ? Saisissez ce code :"
const CODE_HINT_FONT_SIZE = 20
const CODE_GAP = 20
const TITLE_MAX_FONT_SIZE = 64
const TITLE_MIN_FONT_SIZE = 32
const TITLE_FONT_STEP = 4
const TITLE_MAX_LINES = 3
const TITLE_LINE_HEIGHT_RATIO = 1.2
const FALLBACK_FONT_FAMILY = "sans-serif"

type MeasureText = (text: string) => number

/** Coupe `text` en lignes qui tiennent dans `maxWidth` (retour à la ligne sur les espaces). */
export function wrapWords(text: string, maxWidth: number, measure: MeasureText): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ""

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (current && measure(candidate) > maxWidth) {
      lines.push(current)
      current = word
    } else {
      current = candidate
    }
  }
  if (current) lines.push(current)

  return lines
}

/** Garantit que `line` tient dans `maxWidth`, en la raccourcissant avec « … » si besoin. */
function truncateToWidth(line: string, maxWidth: number, measure: MeasureText): string {
  if (measure(line) <= maxWidth) return line
  let base = line.replace(/…$/, "").trimEnd()
  while (base.length > 1 && measure(`${base}…`) > maxWidth) {
    base = base.slice(0, -1)
  }
  return `${base.trimEnd()}…`
}

export type FittedTitle = { fontSize: number; lines: string[] }

/**
 * Choisit la plus grande taille de police pour laquelle le titre tient sur au plus
 * `TITLE_MAX_LINES` lignes ; au pire, tronque la dernière ligne avec « … ».
 * `measureAt(fontSize)` renvoie la fonction de mesure de texte pour cette taille.
 */
export function fitTitle(
  text: string,
  maxWidth: number,
  measureAt: (fontSize: number) => MeasureText
): FittedTitle {
  for (let fontSize = TITLE_MAX_FONT_SIZE; fontSize >= TITLE_MIN_FONT_SIZE; fontSize -= TITLE_FONT_STEP) {
    const measure = measureAt(fontSize)
    const lines = wrapWords(text, maxWidth, measure)
    if (lines.length <= TITLE_MAX_LINES && lines.every((line) => measure(line) <= maxWidth)) {
      return { fontSize, lines }
    }
  }

  // Nom exceptionnellement long : taille minimale, dernière ligne tronquée avec « … ».
  const measure = measureAt(TITLE_MIN_FONT_SIZE)
  const wrapped = wrapWords(text, maxWidth, measure)
  const lines = wrapped.slice(0, TITLE_MAX_LINES)
  if (wrapped.length > TITLE_MAX_LINES) {
    lines[lines.length - 1] = `${lines[lines.length - 1]}…`
  }
  return {
    fontSize: TITLE_MIN_FONT_SIZE,
    lines: lines.map((line) => truncateToWidth(line, maxWidth, measure)),
  }
}

const resolveFontFamily = (): string => {
  if (typeof document === "undefined") return FALLBACK_FONT_FAMILY
  return getComputedStyle(document.body).fontFamily || FALLBACK_FONT_FAMILY
}

/**
 * Dessine l'image finale : nom de la salle (en grand), QR, mention IvoirEdu (tout petit).
 * Retourne `null` si le contexte 2D du canvas est indisponible.
 */
export function composeRoomQrImage(qrCanvas: HTMLCanvasElement, roomName: string, manualCode?: string): HTMLCanvasElement | null {
  const measureCanvas = document.createElement("canvas")
  const measureCtx = measureCanvas.getContext("2d")
  if (!measureCtx) return null

  const fontFamily = resolveFontFamily()
  const contentWidth = IMAGE_WIDTH - PADDING_X * 2

  const title = fitTitle(roomName.trim() || "Salle", contentWidth, (fontSize) => {
    measureCtx.font = `700 ${fontSize}px ${fontFamily}`
    return (text) => measureCtx.measureText(text).width
  })

  const titleLineHeight = Math.round(title.fontSize * TITLE_LINE_HEIGHT_RATIO)
  const titleHeight = title.lines.length * titleLineHeight
  const qrSize = ROOM_QR_IMAGE_QR_SIZE
  const codeLines = manualCode ? [formatRoomManualCode(manualCode)] : []
  const codeHeight = codeLines.length > 0 ? CODE_GAP + CODE_HINT_FONT_SIZE + 8 + codeLines.length * CODE_LINE_HEIGHT : 0
  const height =
    PADDING_TOP + titleHeight + TITLE_GAP + qrSize + codeHeight + BRAND_GAP + BRAND_FONT_SIZE + PADDING_BOTTOM

  const canvas = document.createElement("canvas")
  canvas.width = IMAGE_WIDTH
  canvas.height = height
  const ctx = canvas.getContext("2d")
  if (!ctx) return null

  ctx.fillStyle = PRINT_PAPER
  ctx.fillRect(0, 0, IMAGE_WIDTH, height)

  ctx.textAlign = "center"
  ctx.textBaseline = "top"
  const centerX = IMAGE_WIDTH / 2

  ctx.fillStyle = PRINT_INK
  ctx.font = `700 ${title.fontSize}px ${fontFamily}`
  title.lines.forEach((line, index) => {
    ctx.fillText(line, centerX, PADDING_TOP + index * titleLineHeight)
  })

  const qrY = PADDING_TOP + titleHeight + TITLE_GAP
  ctx.drawImage(qrCanvas, (IMAGE_WIDTH - qrSize) / 2, qrY, qrSize, qrSize)

  let cursorY = qrY + qrSize
  if (codeLines.length > 0) {
    // Le code de secours est la seule issue du professeur quand le scan échoue : lisible, en police à chasse fixe.
    cursorY += CODE_GAP
    ctx.fillStyle = PRINT_MUTED
    ctx.font = `400 ${CODE_HINT_FONT_SIZE}px ${fontFamily}`
    ctx.fillText(CODE_HINT, centerX, cursorY)
    cursorY += CODE_HINT_FONT_SIZE + 8
    ctx.fillStyle = PRINT_INK
    ctx.font = `700 ${CODE_FONT_SIZE}px ui-monospace, Menlo, Consolas, monospace`
    ctx.letterSpacing = "6px"
    codeLines.forEach((line, index) => ctx.fillText(line, centerX, cursorY + index * CODE_LINE_HEIGHT))
    cursorY += codeLines.length * CODE_LINE_HEIGHT
  }

  ctx.letterSpacing = "0px"
  ctx.fillStyle = PRINT_MUTED
  ctx.font = `400 ${BRAND_FONT_SIZE}px ${fontFamily}`
  ctx.fillText(ROOM_QR_BRAND_LABEL, centerX, cursorY + BRAND_GAP)

  return canvas
}
