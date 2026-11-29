import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import DayResourceView, { buildResourceColumns, type ResourceAxis } from "../components/DayResourceView"
import type { ScheduleRow } from "../schedule.api"
import { buildSubjectColorMap } from "../schedule.colors"

const row = (
  id: string,
  className: string,
  subject: string,
  teacher: string,
  room: string,
  day = 1,
  start = "07:30",
  end = "08:30"
): ScheduleRow =>
  ({
    id,
    dayOfWeek: day,
    subject,
    subjectDisplay: subject,
    class: { id: `c-${className}`, name: className, levelId: "l", levelName: "6e" },
    teacher: { id: `t-${teacher}`, name: teacher, matricule: null },
    room: { id: `r-${room}`, name: room, qrToken: "q" },
    timeSlot: { id: `ts-${id}`, label: start, startTime: start, endTime: end, sortOrder: 0 },
  }) as ScheduleRow

const slots = [
  row("1", "6e B", "Français", "Mme Bamba", "Salle 4"),
  row("2", "6e A", "Maths", "M. Yao", "Salle 3"),
  row("3", "6e A", "SVT", "Mme Koffi", "Labo", 1, "09:00", "10:00"),
  row("4", "5e A", "Anglais", "M. Traoré", "Salle 7", 2),
]

const setup = (axis: ResourceAxis = "class", overrides: Partial<Parameters<typeof DayResourceView>[0]> = {}) => {
  const props = {
    slots,
    day: "1",
    onDayChange: vi.fn(),
    axis,
    onAxisChange: vi.fn(),
    todayDayValue: null,
    subjectColors: buildSubjectColorMap(slots.map((s) => s.subject)),
    isBlockedTeacher: () => false,
    onSlotClick: vi.fn(),
    ...overrides,
  }
  render(<DayResourceView {...props} />)
  return props
}

describe("buildResourceColumns", () => {
  it("crée une colonne par classe ayant cours, triée par nom", () => {
    const columns = buildResourceColumns(slots.filter((s) => s.dayOfWeek === 1), "class")
    expect(columns.map((c) => c.label)).toEqual(["6e A", "6e B"])
    expect(columns[0]?.slots).toHaveLength(2)
  })

  it.each([
    ["teacher", ["M. Yao", "Mme Bamba", "Mme Koffi"]],
    ["room", ["Labo", "Salle 3", "Salle 4"]],
  ] as const)("regroupe par %s", (axis, expected) => {
    const labels = buildResourceColumns(slots.filter((s) => s.dayOfWeek === 1), axis).map((c) => c.label)
    expect([...labels].sort()).toEqual([...expected].sort())
  })

  it("ne crée aucune colonne sans cours", () => {
    expect(buildResourceColumns([], "class")).toEqual([])
  })
})

describe("DayResourceView", () => {
  it("affiche le résumé du jour et un cours par colonne de classe", () => {
    setup()
    expect(screen.getByText("3 cours · 2 classes")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Maths 6e A/ })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Français 6e B/ })).toBeInTheDocument()
  })

  it("n'affiche que les cours du jour choisi", () => {
    setup("class", { day: "2" })
    expect(screen.getByText("1 cours · 1 classe")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Maths/ })).not.toBeInTheDocument()
  })

  it("change de jour via les onglets", () => {
    const props = setup()
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Mar" }))
    fireEvent.click(screen.getByRole("tab", { name: "Mar" }))
    expect(props.onDayChange).toHaveBeenCalledWith("2")
  })

  it("change l'axe des colonnes", () => {
    const props = setup()
    fireEvent.click(screen.getByRole("button", { name: "Professeurs" }))
    expect(props.onAxisChange).toHaveBeenCalledWith("teacher")
    expect(screen.getByRole("button", { name: "Classes" })).toHaveAttribute("aria-pressed", "true")
  })

  it("ouvre le détail du cours cliqué", () => {
    const props = setup()
    fireEvent.click(screen.getByRole("button", { name: /Maths 6e A/ }))
    expect(props.onSlotClick).toHaveBeenCalledWith(slots[1])
  })

  it("montre un état vide quand le jour n'a aucun cours", () => {
    setup("class", { day: "5" })
    expect(screen.getByText("Aucun cours ce jour")).toBeInTheDocument()
  })

  it("affiche en tête de colonne le nom de la ressource", () => {
    setup("room")
    const headers = screen.getAllByTitle(/Salle|Labo/)
    expect(headers.map((h) => within(h).getByText(/Salle|Labo/).textContent).sort()).toEqual(["Labo", "Salle 3", "Salle 4"])
  })
})
