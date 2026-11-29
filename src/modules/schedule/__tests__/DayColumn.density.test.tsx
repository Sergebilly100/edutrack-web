import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import DayColumn from "../components/DayColumn"
import type { ScheduleRow } from "../schedule.api"
import { buildSubjectColorMap } from "../schedule.colors"

const row = (id: string, subject: string, start: string, end: string): ScheduleRow =>
  ({
    id,
    dayOfWeek: 1,
    subject,
    subjectDisplay: subject,
    class: { id: `c-${id}`, name: `Classe ${id}`, levelId: "l", levelName: "6e" },
    teacher: { id: `t-${id}`, name: `Prof ${id}`, matricule: null },
    room: { id: "r", name: "Salle", qrToken: "q" },
    timeSlot: { id: `ts-${id}`, label: `${start}`, startTime: start, endTime: end, sortOrder: 0 },
  }) as ScheduleRow

const renderColumn = (slots: ScheduleRow[], onClusterOpen = vi.fn()) => {
  render(
    <DayColumn
      day={{ value: 1, label: "Lun", date: new Date(2026, 10, 30) }}
      isToday={false}
      slots={slots}
      gridStartHour={7}
      gridEndHour={18}
      hourHeight={64}
      onSlotClick={vi.fn()}
      onSlotAdd={vi.fn()}
      isBlockedTeacher={() => false}
      subjectColors={buildSubjectColorMap(slots.map((s) => s.subject))}
      onClusterOpen={onClusterOpen}
    />
  )
  return onClusterOpen
}

describe("DayColumn avec beaucoup de cours simultanés", () => {
  const twenty = Array.from({ length: 20 }, (_, i) => row(`s${i}`, i % 2 ? "Maths" : "Français", "07:30", "08:30"))

  it("remplace 20 cours par une seule carte qui ouvre le regroupement", () => {
    const onClusterOpen = renderColumn([...twenty, row("seul", "SVT", "10:00", "11:00")])
    expect(screen.getAllByRole("button", { name: /simultanés/ })).toHaveLength(1)
    expect(screen.getByRole("button", { name: /^10:00 à 11:00, SVT/ })).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: /20 cours simultanés, 07:30 – 08:30/ }))
    expect(onClusterOpen).toHaveBeenCalledWith(expect.objectContaining({ dayOfWeek: 1, startMinutes: 450, endMinutes: 510 }))
  })

  it("donne des couleurs différentes à deux matières affichées côte à côte", () => {
    renderColumn([row("a", "Maths", "09:00", "10:00"), row("b", "Français", "09:00", "10:00")])
    const [maths, francais] = [
      screen.getByRole("button", { name: /Maths/ }),
      screen.getByRole("button", { name: /Français/ }),
    ]
    expect(maths.className).not.toBe(francais.className)
  })
})
