import { useRef, useState } from "react"
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/use-toast"
import { copyText } from "@/shared/utils/clipboard"
import { formatRoomManualCode } from "@/shared/utils/roomQrCode"
import {
  composeRoomQrImage,
  ROOM_QR_BRAND_LABEL,
  ROOM_QR_IMAGE_QR_SIZE,
} from "@/shared/utils/roomQrImage"

type QRCodeGeneratorProps = {
  roomToken: string
  roomName: string
  /** Code de secours (8 caractères) fourni par le serveur ; absent : seul le QR est imprimé. */
  manualCode?: string
  building?: string
  size?: number
}

function sanitizeFilename(name: string) {
  return name
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
}

export function QRCodeGenerator({
  roomToken,
  roomName,
  manualCode,
  building,
  size = 200,
}: QRCodeGeneratorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [copied, setCopied] = useState(false)
  const { toast } = useToast()

  const handleDownload = () => {
    const qrCanvas = canvasRef.current
    if (!qrCanvas) return

    // Image finale : nom de la salle en grand, QR, mention IvoirEdu en tout petit.
    const sheet = composeRoomQrImage(qrCanvas, roomName, manualCode)
    if (!sheet) return

    sheet.toBlob((blob) => {
      if (!blob) return

      const link = document.createElement("a")
      const safeRoomName = sanitizeFilename(roomName) || "salle"
      const fileName = `edutrack-salle-${safeRoomName}.png`
      const objectUrl = URL.createObjectURL(blob)

      link.href = objectUrl
      link.download = fileName
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(objectUrl)
    }, "image/png")
  }

  const handleCopy = async () => {
    if (await copyText(roomToken)) setCopied(true)
    else toast({ title: "Copie impossible", description: "Sélectionnez et copiez le token affiché.", variant: "destructive" })
  }

  return (
    <div className="w-full mx-auto max-w-sm rounded-lg border border-border bg-card p-4 shadow-sm print:max-w-none print:border-0 print:p-0 print:shadow-none">
      <div
        data-testid="room-qr-sheet"
        className="flex flex-col items-center space-y-3 print:space-y-2"
      >
        <h3 className="w-full break-words text-center text-2xl font-bold leading-tight text-foreground print:text-4xl">
          {roomName}
        </h3>
        <QRCodeSVG value={roomToken} size={size} level="M" includeMargin />
        {manualCode ? (
          <div data-testid="room-qr-code" className="w-full text-center">
            <p className="text-[10px] text-muted-foreground print:text-xs">Scan impossible ? Saisissez ce code :</p>
            <p className="font-mono text-2xl font-bold tracking-[0.2em] text-foreground print:text-3xl">{formatRoomManualCode(manualCode)}</p>
          </div>
        ) : null}
        <p className="text-[10px] text-muted-foreground">{ROOM_QR_BRAND_LABEL}</p>
      </div>

      <div className="mt-3 w-full space-y-1 border-t border-border pt-3 text-center print:hidden">
        {building ? <p className="text-xs text-muted-foreground">{building}</p> : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2 print:hidden">
        <Button
          onClick={handleDownload}
          type="button"
          variant="secondary"
          size="lg"
          className="min-h-[48px] active:scale-95 transition-transform"
        >
          📥 Télécharger (PNG)
        </Button>
        <Button
          onClick={handleCopy}
          type="button"
          variant="ghost"
          size="lg"
          className="min-h-[48px] active:scale-95 transition-transform"
        >
          🔗 Copier le token
        </Button>
        {copied ? (
          <Badge
            className="animate-in fade-in border-green-200 bg-green-50 text-green-700 duration-200"
            onAnimationEnd={() => setCopied(false)}
          >
            Copié !
          </Badge>
        ) : null}
      </div>

      <div className="sr-only" aria-hidden>
        <QRCodeCanvas
          value={roomToken}
          size={ROOM_QR_IMAGE_QR_SIZE}
          level="M"
          includeMargin
          ref={canvasRef}
        />
      </div>
    </div>
  )
}
