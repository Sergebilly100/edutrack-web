import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { ActivityItem } from "@/modules/students/profile/activity-feed"
import { ActivityTab } from "@/modules/students/profile/components/ActivityTab"

const item = (id: string, date: string): ActivityItem => ({
  id, kind: "absence", category: "absences", date, title: `Absence ${id}`, subtitle: null, badge: null, action: null,
})

const renderTab = (items: ActivityItem[]) => render(
  <ActivityTab items={items} todos={[]} isLoading={false} isError={false} onRetry={vi.fn()} availableTabs={new Set()} onOpenTab={vi.fn()} onReceipt={vi.fn()} isReceiptRunning={false} />,
)

describe("ActivityTab — filtre par mois", () => {
  it("n'affiche pas le filtre quand l'activité tient sur un seul mois", () => {
    renderTab([item("a", "2026-10-02"), item("b", "2026-10-09")])
    expect(screen.queryByRole("combobox", { name: "Filtrer par mois" })).not.toBeInTheDocument()
  })

  it("réduit la liste au mois choisi", () => {
    renderTab([item("a", "2026-10-02"), item("b", "2026-09-09")])
    expect(screen.getByText("Absence a")).toBeInTheDocument()
    expect(screen.getByText("Absence b")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("combobox", { name: "Filtrer par mois" }))
    fireEvent.click(within(screen.getByRole("listbox")).getByText("Septembre 2026"))
    expect(screen.queryByText("Absence a")).not.toBeInTheDocument()
    expect(screen.getByText("Absence b")).toBeInTheDocument()
  })
})
