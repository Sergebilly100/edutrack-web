import { useState } from "react"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { DeviceInviteDialog } from "../DeviceInviteDialog"
import { INVITE_DELAY_MS, readInviteState } from "../device-invite"

const device = vi.hoisted(() => ({ isInstalled: false, canPromptInstall: true, permission: "default" as NotificationPermission, isSubscribed: false, howToOpen: false }))

vi.mock("../useDeviceSetup", () => ({
  useDeviceSetup: () => ({
    install: { isInstalled: device.isInstalled, canPromptInstall: device.canPromptInstall },
    push: { isSupported: true, isSubscribed: device.isSubscribed, permission: device.permission, isBusy: false },
    installApp: vi.fn(async () => { if (!device.canPromptInstall) device.howToOpen = true }),
    enableNotifications: vi.fn(),
    howTo: { open: false, onOpenChange: vi.fn(), platform: "ios", browser: "safari", isUnsupportedBrowser: false },
  }),
}))

function Harness({ autoOpen = true }: { autoOpen?: boolean }) {
  const [open, setOpen] = useState(false)
  return <DeviceInviteDialog audience="parent" open={open} onOpenChange={setOpen} autoOpen={autoOpen} />
}

describe("DeviceInviteDialog", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.localStorage.clear()
    Object.assign(device, { isInstalled: false, canPromptInstall: true, permission: "default", isSubscribed: false, howToOpen: false })
  })
  afterEach(() => vi.useRealTimers())

  it("s'ouvre seule sur l'accueil après le délai et demande un choix", () => {
    render(<Harness />)
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    act(() => void vi.advanceTimersByTime(INVITE_DELAY_MS))
    expect(screen.getByRole("alertdialog", { name: "Installez IvoirEdu et activez les notifications" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /installer l’application/i })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /activer les notifications/i })).toBeInTheDocument()
  })

  it("« Plus tard » la referme et la reporte", () => {
    render(<Harness />)
    act(() => void vi.advanceTimersByTime(INVITE_DELAY_MS))
    fireEvent.click(screen.getByRole("button", { name: "Plus tard" }))
    expect(readInviteState("parent").snoozeCount).toBe(1)
    act(() => void vi.advanceTimersByTime(INVITE_DELAY_MS * 3))
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
  })

  it("ne s'ouvre pas hors de l'accueil ni quand tout est fait", () => {
    const { unmount } = render(<Harness autoOpen={false} />)
    act(() => void vi.advanceTimersByTime(INVITE_DELAY_MS * 2))
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    unmount()

    Object.assign(device, { isInstalled: true, permission: "granted", isSubscribed: true })
    render(<Harness />)
    act(() => void vi.advanceTimersByTime(INVITE_DELAY_MS * 2))
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
  })

  it("attend qu'aucune autre fenêtre ne soit ouverte", () => {
    const other = document.createElement("div")
    other.setAttribute("role", "dialog")
    other.setAttribute("data-state", "open")
    document.body.appendChild(other)
    render(<Harness />)
    act(() => void vi.advanceTimersByTime(INVITE_DELAY_MS))
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    other.remove()
    act(() => void vi.advanceTimersByTime(INVITE_DELAY_MS))
    expect(screen.getByRole("alertdialog")).toBeInTheDocument()
  })

  it("ne propose plus un choix déjà fait : il est indiqué comme fait", () => {
    device.isInstalled = true
    render(<Harness />)
    act(() => void vi.advanceTimersByTime(INVITE_DELAY_MS))
    expect(screen.getByRole("alertdialog", { name: "Activez les notifications" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /installer/i })).not.toBeInTheDocument()
    expect(screen.getByText("Application installée")).toBeInTheDocument()
  })

  it("sans invite du navigateur, se ferme avant d'ouvrir les instructions d'installation", () => {
    device.canPromptInstall = false
    render(<Harness />)
    act(() => void vi.advanceTimersByTime(INVITE_DELAY_MS))
    fireEvent.click(screen.getByRole("button", { name: /installer l’application/i }))
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    expect(device.howToOpen).toBe(true)
  })
})
