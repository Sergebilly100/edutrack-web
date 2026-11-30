import { act, render } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { TeacherBandProvider, TeacherBandReserve, TeacherPageBand, TeacherScrollArea } from "../TeacherBand"

const shell = (screen: "loading" | "page") => (
  <MemoryRouter>
    <TeacherBandProvider>
      <TeacherScrollArea>
        {screen === "loading" ? <TeacherBandReserve /> : <TeacherPageBand title="Notes" />}
      </TeacherScrollArea>
    </TeacherBandProvider>
  </MemoryRouter>
)

// Le bandeau est la première div de <main> : « hidden » = absent (la page démarrait alors sous une simple cale).
const bandOf = (container: HTMLElement) => container.querySelector("main > div") as HTMLElement

describe("TeacherBand – place réservée pendant le chargement d'un écran", () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it("affiche le bandeau (et pas la cale) tant que l'écran charge, sans attendre son en-tête", () => {
    const { container } = render(shell("loading"))
    expect(bandOf(container)).not.toHaveClass("hidden")
    expect(container.querySelector("main > div[aria-hidden='true']")).toBeNull()
  })

  it("ne referme jamais le bandeau entre le chargement et l'écran : il passe de réservé à déclaré", () => {
    const { container, rerender, getByRole } = render(shell("loading"))
    rerender(shell("page"))
    expect(bandOf(container)).not.toHaveClass("hidden")
    expect(getByRole("heading", { name: "Notes" })).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(1000) })
    expect(bandOf(container)).not.toHaveClass("hidden")
  })
})
