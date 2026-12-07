import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { Toaster } from "@/components/ui/toaster"
import { toast, TOAST_DURATION_MS, TOAST_ERROR_DURATION_MS } from "@/hooks/use-toast"

const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })

describe("disparition automatique des messages", () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it("retire un message seul, et une erreur un peu plus tard", () => {
    render(<Toaster />)
    act(() => { toast({ title: "Note enregistrée" }) })
    advance(TOAST_DURATION_MS + 100)
    expect(screen.queryByText("Note enregistrée")).not.toBeInTheDocument()

    act(() => { toast({ title: "Enregistrement impossible", variant: "destructive" }) })
    advance(TOAST_DURATION_MS + 100)
    expect(screen.getByText("Enregistrement impossible")).toBeInTheDocument()
    advance(TOAST_ERROR_DURATION_MS - TOAST_DURATION_MS)
    expect(screen.queryByText("Enregistrement impossible")).not.toBeInTheDocument()
  })

  it("le message suivant part toujours après qu'on a touché et fermé le précédent", () => {
    render(<Toaster />)
    act(() => { toast({ title: "Premier" }) })
    const item = screen.getByText("Premier").closest("li")!
    const close = item.querySelector<HTMLElement>("[toast-close]")!
    act(() => { fireEvent.pointerMove(item); close.focus(); fireEvent.click(close) })
    advance(1000)

    act(() => { toast({ title: "Second" }) })
    advance(TOAST_DURATION_MS + 100)
    expect(screen.queryByText("Second")).not.toBeInTheDocument()
  })
})
