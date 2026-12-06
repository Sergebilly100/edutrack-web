import { useRef } from "react"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { SkipLink } from "@/shared/components/SkipLink"
import { MAIN_CONTENT_ID } from "../useRouteFocus"

// La mémoire du dernier chemin est propre au module : un module neuf par test.
let useRouteFocus: typeof import("../useRouteFocus").useRouteFocus

const nextFrames = async (count = 3) => {
  for (let i = 0; i < count; i += 1) await act(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))))
}

function Shell() {
  const ref = useRef<HTMLElement>(null)
  useRouteFocus(ref)
  const navigate = useNavigate()
  return (
    <>
      <SkipLink />
      <nav>
        <button type="button" onClick={() => navigate("/eleves")}>Élèves</button>
        <button type="button" onClick={() => navigate("/vide")}>Sans titre</button>
        <button type="button" onClick={() => navigate("/accueil?onglet=2")}>Autre onglet</button>
      </nav>
      <main ref={ref} id={MAIN_CONTENT_ID} tabIndex={-1}>
        <Routes>
          <Route path="/accueil" element={<h1>Accueil</h1>} />
          <Route path="/eleves" element={<h1>Élèves</h1>} />
          <Route path="/vide" element={<p>Rien</p>} />
        </Routes>
      </main>
    </>
  )
}

const renderShell = () => render(<MemoryRouter initialEntries={["/accueil"]}><Shell /></MemoryRouter>)

describe("focus au changement d'écran", () => {
  beforeEach(async () => {
    vi.resetModules()
    useRouteFocus = (await import("../useRouteFocus")).useRouteFocus
  })

  it("ne bouge pas au premier affichage", async () => {
    renderShell()
    await nextFrames()
    expect(document.activeElement).toBe(document.body)
  })

  it("place le focus sur le titre du nouvel écran", async () => {
    renderShell()
    const link = screen.getByRole("button", { name: "Élèves" })
    link.focus()
    fireEvent.click(link)
    await nextFrames()
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Élèves" }))
  })

  it("se rabat sur le contenu principal quand l'écran n'a pas de titre", async () => {
    renderShell()
    fireEvent.click(screen.getByRole("button", { name: "Sans titre" }))
    await nextFrames(40)
    expect(document.activeElement).toBe(screen.getByRole("main"))
  })

  it("ne bouge pas quand seuls les paramètres de l'adresse changent", async () => {
    renderShell()
    const tab = screen.getByRole("button", { name: "Autre onglet" })
    tab.focus()
    fireEvent.click(tab)
    await nextFrames()
    expect(document.activeElement).toBe(tab)
  })

  it("fonctionne aussi quand chaque écran monte sa propre coquille (espace direction)", async () => {
    function OwnShell({ title, to }: { title: string; to: string }) {
      const ref = useRef<HTMLElement>(null)
      useRouteFocus(ref)
      const navigate = useNavigate()
      return <><button type="button" onClick={() => navigate(to)}>Aller</button><main ref={ref}><h1>{title}</h1></main></>
    }
    render(
      <MemoryRouter initialEntries={["/a"]}>
        <Routes>
          <Route path="/a" element={<OwnShell title="Écran A" to="/b" />} />
          <Route path="/b" element={<OwnShell title="Écran B" to="/a" />} />
        </Routes>
      </MemoryRouter>,
    )
    await nextFrames()
    expect(document.activeElement).toBe(document.body)
    fireEvent.click(screen.getByRole("button", { name: "Aller" }))
    await nextFrames()
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Écran B" }))
  })

  it("le lien d'évitement mène au contenu principal", () => {
    renderShell()
    fireEvent.click(screen.getByRole("link", { name: "Aller au contenu" }))
    expect(document.activeElement).toBe(screen.getByRole("main"))
  })
})
