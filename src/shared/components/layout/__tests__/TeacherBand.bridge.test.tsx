import { act, render } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { TeacherBandBridge, TeacherBandProvider, TeacherPageBand, TeacherScrollArea } from "../TeacherBand"

const shell = (screen: "bridged" | "plain") => (
  <MemoryRouter>
    <TeacherBandProvider>
      <TeacherScrollArea>
        {screen === "bridged" ? <><TeacherPageBand title="Accueil" /><TeacherBandBridge /></> : <TeacherPageBand title="Notes" />}
      </TeacherScrollArea>
    </TeacherBandProvider>
  </MemoryRouter>
)

// Le conteneur de l'en-tête : sa marge basse (pb-12 si l'écran chevauche, pb-6 sinon) ne doit pas bouger après l'arrivée de l'écran.
const slotOf = (container: HTMLElement) => container.querySelector("main > div > div") as HTMLElement

describe("TeacherBand – marge basse au passage d'un écran à l'autre", () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it("resserre la marge dès l'arrivée d'un écran sans chevauchement, sans attendre le repli différé", () => {
    const { container, rerender } = render(shell("bridged"))
    expect(slotOf(container)).toHaveClass("pb-12")
    rerender(shell("plain"))
    expect(slotOf(container)).toHaveClass("pb-6")
    expect(slotOf(container)).not.toHaveClass("pb-12")
    act(() => { vi.advanceTimersByTime(1000) })
    expect(slotOf(container)).toHaveClass("pb-6")
  })
})
