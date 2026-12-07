import { useCallback, useEffect, useRef, useState } from "react"
import { Html5Qrcode } from "html5-qrcode"

type UseQRScannerOptions = {
  onDetected?: (token: string) => void
  scheduleId: string
  scanType: "start" | "end"
}

type UseQRScannerResult = {
  startScan: () => Promise<void>
  stopScan: () => Promise<void>
  isScanning: boolean
  lastResult: string | null
  error: string | null
  hasPermission: boolean | null
}

const QR_READER_ELEMENT_ID = "qr-reader"
export const QR_SCAN_TIMEOUT_MS = 30000

const PERMISSION_ERROR_MESSAGE =
  "Autorisez l'accès à la caméra dans les réglages de votre navigateur, puis réessayez"
const CAMERA_UNAVAILABLE_ERROR_MESSAGE = "Aucune caméra disponible sur cet appareil"
const INSECURE_CONTEXT_ERROR_MESSAGE =
  "La caméra n'est utilisable que sur une page sécurisée (HTTPS). Saisissez le code manuellement ou ouvrez l'application en HTTPS"
const CAMERA_BUSY_ERROR_MESSAGE =
  "La caméra est utilisée par une autre application. Fermez-la puis réessayez"
const UNSUPPORTED_BROWSER_ERROR_MESSAGE =
  "Ce navigateur ne permet pas d'accéder à la caméra. Saisissez le code manuellement"
export const QR_TIMEOUT_ERROR_MESSAGE = "QR code non reconnu après 30 secondes"

/**
 * Caméra arrière de préférence, sinon la seule disponible (ordinateur portable).
 * html5-qrcode n'accepte que `facingMode: "…"` ou `facingMode: { exact: "…" }` :
 * `{ ideal: "…" }` est rejeté avant même la demande d'accès (aucune caméra ne
 * s'ouvre). La forme texte est déjà une préférence non bloquante pour le navigateur.
 */
export const PREFERRED_CAMERA: MediaTrackConstraints = { facingMode: "environment" }

type Html5QrcodeCtor = typeof Html5Qrcode

type TestWindow = Window & {
  __EDUTRACK_HTML5_QRCODE__?: Html5QrcodeCtor
}

/** Erreurs getUserMedia qui signifient « cette contrainte/caméra précise n'est pas disponible ». */
const isConstraintOrMissingDeviceError = (error: unknown): boolean => {
  const text = describeError(error).toLowerCase()
  return (
    text.includes("overconstrained") ||
    text.includes("notfounderror") ||
    text.includes("devicesnotfound") ||
    text.includes("requested device not found")
  )
}

/** html5-qrcode rejette parfois avec une simple chaîne : on normalise en texte. */
function describeError(error: unknown): string {
  if (typeof error === "string") return error
  // DOMException (erreurs getUserMedia) n'hérite pas toujours d'Error selon le navigateur.
  if (typeof error === "object" && error !== null) {
    const { name, message } = error as { name?: unknown; message?: unknown }
    return `${typeof name === "string" ? name : ""} ${typeof message === "string" ? message : ""}`.trim()
  }
  return ""
}

/**
 * Pourquoi la caméra est inaccessible AVANT toute tentative. Hors contexte
 * sécurisé (HTTP sur une IP de réseau local, par ex.), iOS et Chrome ne
 * définissent pas `navigator.mediaDevices` : ce n'est PAS une caméra absente.
 */
function getCameraSupportError(): string | null {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return CAMERA_UNAVAILABLE_ERROR_MESSAGE
  }
  if (window.isSecureContext === false) {
    return INSECURE_CONTEXT_ERROR_MESSAGE
  }
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
    return UNSUPPORTED_BROWSER_ERROR_MESSAGE
  }
  return null
}

export function toScannerError(error: unknown): string {
  const text = describeError(error)
  const normalizedMessage = text.toLowerCase()

  if (!text) {
    return "Erreur inconnue lors du scan QR"
  }

  if (
    normalizedMessage.includes("notallowed") ||
    normalizedMessage.includes("permission") ||
    normalizedMessage.includes("denied")
  ) {
    return PERMISSION_ERROR_MESSAGE
  }

  if (normalizedMessage.includes("notreadable") || normalizedMessage.includes("not readable") || normalizedMessage.includes("trackstart")) {
    return CAMERA_BUSY_ERROR_MESSAGE
  }

  if (normalizedMessage.includes("securityerror") || normalizedMessage.includes("secure context")) {
    return INSECURE_CONTEXT_ERROR_MESSAGE
  }

  if (isConstraintOrMissingDeviceError(error) || normalizedMessage.includes("no camera")) {
    return CAMERA_UNAVAILABLE_ERROR_MESSAGE
  }

  return "Impossible de démarrer la caméra"
}

const getHtml5QrcodeCtor = (): Html5QrcodeCtor => {
  if (typeof window === "undefined") {
    return Html5Qrcode
  }

  const override = (window as TestWindow).__EDUTRACK_HTML5_QRCODE__
  return override ?? Html5Qrcode
}

export function useQRScanner(options: UseQRScannerOptions): UseQRScannerResult {
  const [isScanning, setIsScanning] = useState(false)
  const [lastResult, setLastResult] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hasPermission, setHasPermission] = useState<boolean | null>(null)

  const scannerRef = useRef<Html5Qrcode | null>(null)
  const timeoutRef = useRef<number | null>(null)
  const isScanningRef = useRef(false)
  const onDetectedRef = useRef(options.onDetected)

  useEffect(() => {
    onDetectedRef.current = options.onDetected
  }, [options.onDetected])

  const clearScanTimeout = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
  }, [])

  const stopScan = useCallback(async () => {
    clearScanTimeout()

    const scanner = scannerRef.current

    if (!scanner) {
      isScanningRef.current = false
      setIsScanning(false)
      return
    }

    try {
      if (isScanningRef.current) {
        await scanner.stop()
      }
    } catch {
      // Ignore stop errors when the scanner is already stopped.
    }

    try {
      await scanner.clear()
    } catch {
      // Ignore clear errors.
    }

    scannerRef.current = null
    isScanningRef.current = false
    setIsScanning(false)
  }, [clearScanTimeout])

  const startScan = useCallback(async () => {
    setError(null)
    setLastResult(null)

    const supportError = getCameraSupportError()
    if (supportError) {
      setError(supportError)
      setHasPermission(false)
      return
    }

    // Libère toute caméra encore ouverte (relance du scan sans recharger la page).
    await stopScan()

    const readerElement = document.getElementById(QR_READER_ELEMENT_ID)
    if (!readerElement) {
      setError("Zone de scan introuvable")
      return
    }

    const Html5QrcodeImpl = getHtml5QrcodeCtor()
    // `enumerateDevices()` est vide tant que la permission n'est pas accordée
    // (iOS) : on ne s'en sert JAMAIS pour conclure qu'il n'y a pas de caméra
    // avant d'avoir demandé l'accès via start().
    const scanConfig = {
      fps: 10,
      qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
        const edge = Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.7)
        return { width: edge, height: edge }
      },
    }

    const onDecoded = (decodedText: string) => {
      clearScanTimeout()
      setLastResult(decodedText)
      setError(null)
      onDetectedRef.current?.(decodedText)

      void stopScan()
    }
    const onFrameError = () => {
      // Ignore scan frame errors and keep scanning.
    }

    const startWith = async (cameraConfig: string | MediaTrackConstraints): Promise<void> => {
      const scanner = new Html5QrcodeImpl(QR_READER_ELEMENT_ID, false)
      scannerRef.current = scanner
      await scanner.start(cameraConfig, scanConfig, onDecoded, onFrameError)
    }

    try {
      try {
        await startWith(PREFERRED_CAMERA)
      } catch (firstError) {
        if (!isConstraintOrMissingDeviceError(firstError)) {
          throw firstError
        }
        // Contrainte refusée : permission désormais accordée, la liste des
        // caméras est fiable → on retente avec un identifiant précis.
        await stopScan()
        const cameras = await Html5QrcodeImpl.getCameras()
        if (cameras.length === 0) {
          throw firstError
        }
        const backCamera = cameras.find((camera) => /back|rear|arrière|environment/i.test(camera.label))
        await startWith((backCamera ?? cameras[cameras.length - 1]).id)
      }

      isScanningRef.current = true
      setIsScanning(true)
      setHasPermission(true)

      timeoutRef.current = window.setTimeout(() => {
        setError(QR_TIMEOUT_ERROR_MESSAGE)
        void stopScan()
      }, QR_SCAN_TIMEOUT_MS)
    } catch (scanError) {
      setError(toScannerError(scanError))
      setHasPermission(false)
      await stopScan()
    }
  }, [clearScanTimeout, stopScan])

  useEffect(() => {
    return () => {
      void stopScan()
    }
  }, [stopScan])

  return {
    startScan,
    stopScan,
    isScanning,
    lastResult,
    error,
    hasPermission,
  }
}
