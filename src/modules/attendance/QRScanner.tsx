import { useMemo, useState } from "react"

import { StatusBadge } from "@/shared/components/StatusBadge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { toast } from "@/shared/hooks/use-toast"
import { useQRScanner } from "@/shared/hooks/useQRScanner"
import { normalizeRoomQrCodeInput } from "@/shared/utils/roomQrCode"

type QRScannerProps = {
  onTokenDetected?: (token: string) => void
  scheduleId: string
  scanType: "start" | "end"
  /** Affiche l'option saisie manuelle même si la caméra fonctionne */
  showManualFallback?: boolean
  /** Validation en cours côté parent : bloque le bouton de saisie manuelle. */
  isSubmitting?: boolean
}

export default function QRScanner({ onTokenDetected, scheduleId, scanType, showManualFallback, isSubmitting = false }: QRScannerProps) {
  const [manualCode, setManualCode] = useState("")
  const [manualError, setManualError] = useState<string | null>(null)
  const [manualOpen, setManualOpen] = useState(false)

  const { startScan, stopScan, isScanning, lastResult, error, hasPermission } = useQRScanner({
    scheduleId,
    scanType,
    onDetected: (token) => {
      onTokenDetected?.(token)
      toast({
        title: "QR code validé",
        description: "Token détecté avec succès.",
        variant: "default",
      })
    },
  })

  const shouldShowManualFallback =
    showManualFallback ||
    manualOpen ||
    hasPermission === false ||
    error === "Aucune caméra disponible sur cet appareil" ||
    error === "Autorisez l'accès à la caméra dans les paramètres de votre navigateur"

  const statusLabel = useMemo(() => {
    if (isScanning) {
      return "Recherche d'un QR code..."
    }

    if (lastResult) {
      return "QR détecté"
    }

    if (error) {
      return "Erreur de scan"
    }

    return "Scanner inactif"
  }, [error, isScanning, lastResult])

  const handleManualSubmit = () => {
    if (!manualCode.trim()) {
      setManualError("Veuillez saisir un code QR valide")
      return
    }

    const token = normalizeRoomQrCodeInput(manualCode)

    if (!token) {
      setManualError("Code incorrect : saisissez les 8 caractères imprimés sous le QR de la salle (ex. K7M2-9QXP).")
      return
    }

    setManualError(null)
    onTokenDetected?.(token)

    setManualCode("")
  }

  return (
    <div className="space-y-4 rounded-lg border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <StatusBadge tone="neutral" icon={null}>{statusLabel}</StatusBadge>

        {isScanning ? (
          <Button variant="ghost" className="min-h-[48px]" data-testid="teacher-qr-close-camera" onClick={() => void stopScan()}>
            Annuler
          </Button>
        ) : (
          <Button className="min-h-[40px] p-2" data-testid="teacher-qr-open-camera" onClick={() => void startScan()}>
            Ouvrir la caméra
          </Button>
        )}
      </div>

      <div className="relative overflow-hidden rounded-lg border border-border bg-muted/30">
        <div
          id="qr-reader"
          data-testid="teacher-qr-reader"
          className="mx-auto aspect-square max-h-[40dvh] w-full max-w-md rounded-lg bg-black/80"
        />

        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="aspect-square h-[70%] max-h-72 rounded-lg border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
        </div>

        {lastResult ? (
          <div className="pointer-events-none absolute inset-0 bg-green-500/20" />
        ) : null}

        {error ? (
          <div className="pointer-events-none absolute inset-0 bg-red-500/20" />
        ) : null}
      </div>

      {error ? (
        <p className="text-sm font-medium text-red-600">{error}</p>
      ) : null}

      {lastResult ? (
        <p className="break-all text-sm text-green-700">QR lu: {lastResult}</p>
      ) : null}

      {!shouldShowManualFallback ? (
        <Button variant="link"
          type="button"
          className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline transition-colors h-auto p-0 font-normal hover:translate-y-0"
          onClick={() => setManualOpen(true)}
        >
          QR illisible ? Saisir le code manuellement
        </Button>
      ) : null}

      {shouldShowManualFallback ? (
        <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm font-medium text-amber-800">Saisir le code manuellement</p>
          <div className="flex gap-2">
            <Input
              data-testid="teacher-qr-manual-input"
              value={manualCode}
              onChange={(event) => setManualCode(event.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleManualSubmit() }}
              placeholder="Code sous le QR (8 caractères)"
              autoFocus={manualOpen}
            />
            <Button
              type="button"
              variant="secondary"
              className="min-h-[40px] p-0"
              data-testid="teacher-qr-manual-submit"
              disabled={isSubmitting}
              onClick={handleManualSubmit}
            >
              {isSubmitting ? "Validation..." : "Valider"}
            </Button>
          </div>
          {manualError ? <p className="text-xs text-red-600">{manualError}</p> : null}
          {manualOpen && !showManualFallback ? (
            <Button variant="link"
              type="button"
              className="text-xs text-muted-foreground underline-offset-2 hover:underline h-auto p-0 font-normal hover:translate-y-0"
              onClick={() => { setManualOpen(false); setManualCode(""); setManualError(null) }}
            >
              ← Revenir au scan caméra
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
