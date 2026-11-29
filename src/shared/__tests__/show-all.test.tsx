import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { ShowAllButton } from "@/shared/components/ShowAllButton"
import { previewItems } from "@/shared/lib/preview-list"

describe("previewItems", () => {
  const items = [1, 2, 3, 4, 5]

  it("garde les premiers éléments et compte le reste", () => {
    expect(previewItems(items, false, 2)).toEqual({ visible: [1, 2], hiddenCount: 3 })
  })

  it("rend tout avec showAll, sans muter la source", () => {
    const result = previewItems(items, true, 2)
    expect(result).toEqual({ visible: items, hiddenCount: 0 })
    expect(result.visible).not.toBe(items)
  })
})

describe("ShowAllButton", () => {
  it("n'apparaît pas quand rien n'est masqué", () => {
    const { container } = render(<ShowAllButton showAll={false} hiddenCount={0} onToggle={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("propose d'afficher les autres puis de réduire", () => {
    const onToggle = vi.fn()
    const { rerender } = render(<ShowAllButton showAll={false} hiddenCount={3} onToggle={onToggle} />)
    const button = screen.getByRole("button", { name: "Afficher tout (3 autres)" })
    expect(button).toHaveAttribute("aria-expanded", "false")
    fireEvent.click(button)
    expect(onToggle).toHaveBeenCalledTimes(1)
    rerender(<ShowAllButton showAll hiddenCount={0} onToggle={onToggle} />)
    expect(screen.getByRole("button", { name: "Afficher moins" })).toHaveAttribute("aria-expanded", "true")
  })
})
