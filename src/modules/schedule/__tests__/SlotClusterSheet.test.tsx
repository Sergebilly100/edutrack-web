import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import SlotClusterCard from "../components/SlotClusterCard"
import SlotClusterSheet from "../components/SlotClusterSheet"
import type { ScheduleRow } from "../schedule.api"
import { buildSubjectColorMap, SUBJECT_PALETTE } from "../schedule.colors"

const row = (id: string, className: string, levelId: string, levelName: string, subject: string, teacher: string): ScheduleRow =>
  ({
    id,
    dayOfWeek: 1,
    subject,
    subjectDisplay: subject,
    class: { id: `c-${id}`, name: className, levelId, levelName },
    teacher: { id: `t-${id}`, name: teacher, matricule: null },
    timeSlot: { id: "ts", label: "07:30 – 08:30", startTime: "07:30", endTime: "08:30", sortOrder: 450 },
  }) as ScheduleRow

const slots = [
  row("1", "6e A", "l6", "6e", "Maths", "M. Yao"),
  row("2", "6e B", "l6", "6e", "Français", "Mme Bamba"),
  row("3", "5e A", "l5", "5e", "Anglais", "M. Traoré"),
]
const colors = buildSubjectColorMap(slots.map((s) => s.subject))

const setup = (onSlotClick = vi.fn()) => {
  render(
    <SlotClusterSheet open onOpenChange={vi.fn()} title="Lundi · 07:30 – 08:30" slots={slots} subjectColors={colors} onSlotClick={onSlotClick} />
  )
  return onSlotClick
}

describe("SlotClusterSheet", () => {
  it("liste tous les cours du regroupement", () => {
    setup()
    expect(screen.getByText("Lundi · 07:30 – 08:30")).toBeInTheDocument()
    expect(screen.getByText("3 cours en parallèle")).toBeInTheDocument()
    expect(screen.getByText(/6e A · Maths/)).toBeInTheDocument()
    expect(screen.getByText(/5e A · Anglais/)).toBeInTheDocument()
  })

  it("filtre par niveau", () => {
    setup()
    fireEvent.click(screen.getByRole("button", { name: "5e" }))
    expect(screen.queryByText(/6e A · Maths/)).not.toBeInTheDocument()
    expect(screen.getByText(/5e A · Anglais/)).toBeInTheDocument()
  })

  it("recherche par professeur sans tenir compte des accents", () => {
    setup()
    fireEvent.change(screen.getByLabelText("Rechercher dans ces cours"), { target: { value: "traore" } })
    expect(screen.getByText(/5e A · Anglais/)).toBeInTheDocument()
    expect(screen.queryByText(/6e B · Français/)).not.toBeInTheDocument()
  })

  it("affiche un état vide quand rien ne correspond", () => {
    setup()
    fireEvent.change(screen.getByLabelText("Rechercher dans ces cours"), { target: { value: "zzz" } })
    expect(screen.getByText("Aucun cours trouvé")).toBeInTheDocument()
  })

  it("ouvre le détail du cours cliqué", () => {
    const onSlotClick = setup()
    fireEvent.click(within(screen.getByRole("dialog")).getByText(/6e B · Français/))
    expect(onSlotClick).toHaveBeenCalledWith(slots[1])
  })
})

describe("SlotClusterCard", () => {
  it("annonce le nombre de cours et l'horaire", () => {
    const onClick = vi.fn()
    render(<SlotClusterCard count={20} timeLabel="07:30 – 08:30" subjectColors={SUBJECT_PALETTE.slice(0, 2)} onClick={onClick} />)
    const card = screen.getByRole("button", { name: /20 cours simultanés, 07:30 – 08:30/ })
    fireEvent.click(card)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it("réduit son contenu quand la carte est courte", () => {
    render(<SlotClusterCard count={20} timeLabel="07:30 – 08:00" subjectColors={[]} height={32} onClick={vi.fn()} />)
    expect(screen.queryByText("07:30 – 08:00")).not.toBeInTheDocument()
    expect(screen.getByText("20 cours")).toBeInTheDocument()
  })
})
