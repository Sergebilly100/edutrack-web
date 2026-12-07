import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

type ScannerInstanceMock = {
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  clear: ReturnType<typeof vi.fn>
}

const { scannerInstances, getCamerasMock } = vi.hoisted(() => ({
  scannerInstances: [] as ScannerInstanceMock[],
  getCamerasMock: vi.fn(async () => [{ id: "cam-1", label: "Back camera" }]),
}))

vi.mock("idb-keyval", () => {
  return {
    get: vi.fn(async () => null),
    set: vi.fn(async () => undefined),
    del: vi.fn(async () => undefined),
  }
})

vi.mock("@/shared/hooks/useNetworkStatus", () => {
  return {
    useNetworkStatus: () => ({ isOnline: true, wasOffline: false }),
  }
})

vi.mock("html5-qrcode", () => {
  const Html5QrcodeMock = vi.fn().mockImplementation(() => {
    const instance: ScannerInstanceMock = {
      start: vi.fn(async () => undefined),
      stop: vi.fn(async () => undefined),
      clear: vi.fn(async () => undefined),
    }

    scannerInstances.push(instance)
    return instance
  })

  Object.assign(Html5QrcodeMock, { getCameras: getCamerasMock })

  return {
    Html5Qrcode: Html5QrcodeMock,
  }
})

import { PREFERRED_CAMERA, QR_TIMEOUT_ERROR_MESSAGE, toScannerError, useQRScanner } from "@/shared/hooks/useQRScanner"

describe("useQRScanner", () => {
  beforeEach(() => {
    scannerInstances.length = 0
    getCamerasMock.mockReset()
    getCamerasMock.mockResolvedValue([{ id: "cam-1", label: "Back camera" }])
    document.body.innerHTML = ""
    vi.clearAllMocks()
    vi.useRealTimers()
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => undefined),
      },
    })
  })

  it("startScan called twice does not keep two active instances", async () => {
    document.body.innerHTML = '<div id="qr-reader"></div>'

    const { result } = renderHook(() =>
      useQRScanner({
        scheduleId: "schedule-1",
        scanType: "start",
      })
    )

    await act(async () => {
      await result.current.startScan()
    })

    await act(async () => {
      await result.current.startScan()
    })

    expect(scannerInstances).toHaveLength(2)
    expect(scannerInstances[0].stop).toHaveBeenCalledTimes(1)
    expect(scannerInstances[0].clear).toHaveBeenCalledTimes(1)
    expect(scannerInstances[1].start).toHaveBeenCalledTimes(1)
    expect(result.current.isScanning).toBe(true)
  })

  it("sets timeout error after 30 seconds and stops scanning", async () => {
    vi.useFakeTimers()
    document.body.innerHTML = '<div id="qr-reader"></div>'

    const { result } = renderHook(() =>
      useQRScanner({
        scheduleId: "schedule-1",
        scanType: "end",
      })
    )

    await act(async () => {
      await result.current.startScan()
    })

    expect(result.current.isScanning).toBe(true)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30001)
    })

    expect(result.current.error).toBe(QR_TIMEOUT_ERROR_MESSAGE)
    expect(result.current.isScanning).toBe(false)

    vi.useRealTimers()
  }, 10000)

  it("distingue un contexte non sécurisé (HTTP) d'une caméra absente", async () => {
    document.body.innerHTML = '<div id="qr-reader"></div>'
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: false })
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined })

    const { result } = renderHook(() => useQRScanner({ scheduleId: "s", scanType: "start" }))
    await act(async () => {
      await result.current.startScan()
    })

    expect(result.current.error).toContain("HTTPS")
    expect(result.current.error).not.toContain("Aucune caméra")
    expect(scannerInstances).toHaveLength(0)
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: true })
  })

  it("ne conclut pas à l'absence de caméra quand enumerateDevices est vide avant permission", async () => {
    document.body.innerHTML = '<div id="qr-reader"></div>'
    getCamerasMock.mockResolvedValue([])

    const { result } = renderHook(() => useQRScanner({ scheduleId: "s", scanType: "start" }))
    await act(async () => {
      await result.current.startScan()
    })

    expect(scannerInstances[0].start).toHaveBeenCalledTimes(1)
    expect(result.current.isScanning).toBe(true)
  })

  it("ouvre la caméra avec un réglage accepté par la vraie bibliothèque html5-qrcode", async () => {
    document.body.innerHTML = '<div id="qr-reader"></div>'
    const actual = await vi.importActual<typeof import("html5-qrcode")>("html5-qrcode")
    // Validation interne exécutée par start() avant toute demande d'accès à la caméra.
    const prototype = actual.Html5Qrcode.prototype as unknown as {
      createVideoConstraints: (config: string | MediaTrackConstraints) => MediaTrackConstraints
    }

    const { result } = renderHook(() => useQRScanner({ scheduleId: "s", scanType: "start" }))
    await act(async () => {
      await result.current.startScan()
    })

    const firstConfig = scannerInstances[0].start.mock.calls[0][0] as string | MediaTrackConstraints
    expect(firstConfig).toEqual(PREFERRED_CAMERA)
    expect(() => prototype.createVideoConstraints.call({}, firstConfig)).not.toThrow()
    expect(prototype.createVideoConstraints.call({}, firstConfig)).toEqual({ facingMode: "environment" })
  })

  it("retente avec un identifiant de caméra quand facingMode est refusé", async () => {
    document.body.innerHTML = '<div id="qr-reader"></div>'
    const { Html5Qrcode } = await import("html5-qrcode")
    vi.mocked(Html5Qrcode).mockImplementationOnce(() => {
      const instance = {
        start: vi.fn(async () => {
          throw new Error("OverconstrainedError")
        }),
        stop: vi.fn(async () => undefined),
        clear: vi.fn(async () => undefined),
      }
      scannerInstances.push(instance)
      return instance as never
    })

    const { result } = renderHook(() => useQRScanner({ scheduleId: "s", scanType: "start" }))
    await act(async () => {
      await result.current.startScan()
    })

    expect(scannerInstances).toHaveLength(2)
    expect(scannerInstances[1].start.mock.calls[0][0]).toBe("cam-1")
    expect(result.current.isScanning).toBe(true)
  })

  it("traduit les erreurs getUserMedia en messages précis", () => {
    expect(toScannerError("NotAllowedError: Permission denied")).toContain("Autorisez")
    expect(toScannerError(new DOMException("x", "NotReadableError"))).toContain("autre application")
    expect(toScannerError("NotFoundError: Requested device not found")).toBe("Aucune caméra disponible sur cet appareil")
  })
})
