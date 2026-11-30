import { act, render } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { TeacherBandProvider, TeacherPageBand, TeacherScrollArea, useTeacherBand } from "../TeacherBand"

function Probe() {
  const { page } = useTeacherBand()
  return <p data-testid="band-title">{page?.title ?? "aucun"}</p>
}

const shell = (screen: "a" | "b" | "none") => (
  <MemoryRouter>
    <TeacherBandProvider>
      <Probe />
      <TeacherScrollArea>
        {screen === "a" ? <TeacherPageBand title="Écran A" /> : null}
        {screen === "b" ? <TeacherPageBand title="Écran B" /> : null}
      </TeacherScrollArea>
    </TeacherBandProvider>
  </MemoryRouter>
)

describe("TeacherBand – passage d'un écran à l'autre", () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it("garde le bandeau du précédent écran jusqu'à ce que le suivant déclare le sien (pas de repli entre deux écrans)", () => {
    const { rerender, getByTestId } = render(shell("a"))
    expect(getByTestId("band-title")).toHaveTextContent("Écran A")

    // L'écran A part, le suivant (chargement) n'a pas encore déclaré son en-tête : le bandeau ne s'efface pas.
    rerender(shell("none"))
    act(() => { vi.advanceTimersByTime(200) })
    expect(getByTestId("band-title")).toHaveTextContent("Écran A")

    rerender(shell("b"))
    act(() => { vi.advanceTimersByTime(1000) })
    expect(getByTestId("band-title")).toHaveTextContent("Écran B")
  })

  it("replie le bandeau quand l'écran suivant n'en déclare aucun", () => {
    const { rerender, getByTestId } = render(shell("a"))
    rerender(shell("none"))
    act(() => { vi.advanceTimersByTime(1000) })
    expect(getByTestId("band-title")).toHaveTextContent("aucun")
  })
})
