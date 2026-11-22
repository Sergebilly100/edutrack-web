import { act, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { MemoryRouter, useNavigate } from "react-router-dom"
import { beforeEach, describe, expect, it } from "vitest"

import { useAutoCollapseSidebar } from "@/shared/components/layout/useAutoCollapseSidebar"
import { useSidebarStore } from "@/shared/store/sidebar.store"

const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={["/students"]}>{children}</MemoryRouter>

function renderAutoCollapse() {
  return renderHook(() => ({ navigate: useNavigate(), ...useAutoCollapseSidebar() }), { wrapper })
}

describe("useAutoCollapseSidebar", () => {
  beforeEach(() => {
    useSidebarStore.setState({ collapsed: false, pinned: false })
  })

  it("replie la barre non épinglée ouverte pour naviguer, dès le chargement", () => {
    renderAutoCollapse()
    expect(useSidebarStore.getState().collapsed).toBe(true)
  })

  it("replie à nouveau après un changement de page quand on l'a rouverte (clic sur un groupe)", () => {
    const { result } = renderAutoCollapse()
    act(() => useSidebarStore.getState().toggleCollapsed())
    expect(useSidebarStore.getState().collapsed).toBe(false)
    act(() => result.current.navigate("/finance"))
    expect(useSidebarStore.getState().collapsed).toBe(true)
  })

  it("ne touche pas à la barre épinglée", () => {
    useSidebarStore.setState({ collapsed: false, pinned: true })
    const { result } = renderAutoCollapse()
    act(() => result.current.navigate("/finance"))
    expect(useSidebarStore.getState().collapsed).toBe(false)
    expect(useSidebarStore.getState().pinned).toBe(true)
  })
})
