import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import CourseCard from "@/modules/attendance/components/CourseCard"
import type { ScheduleSlot, TeacherAttendance } from "@/modules/attendance/attendance.api"

vi.mock("@/shared/hooks/useStudentLabel", () => ({
  useStudentLabels: () => ({ singularLower: "élève", pluralLower: "élèves" }),
}))

const today = new Date().toISOString().slice(0, 10)
const slot: ScheduleSlot = {
  id: "schedule-1", class_id: "class-1", class_name: "6ème A", subject_name: "Mathématiques",
  room_id: "room-1", room_name: "Salle 1", day_of_week: 2, start_time: "00:00", end_time: "23:59", date: today,
}
const confirmed: TeacherAttendance = {
  schedule_id: slot.id, status: "present", date: today, checked_in_at: new Date().toISOString(), validation_status: "not_required",
}

describe("CourseCard · note spontanée", () => {
  it("propose « Note spontanée » tant que de nouvelles notes sont possibles", () => {
    render(<CourseCard slot={slot} attendance={confirmed} onStartCourse={vi.fn()} onAddSpontaneousGrade={vi.fn()} />)
    expect(screen.getByTestId("teacher-spontaneous-grade-schedule-1")).toBeInTheDocument()
  })

  it("retire le bouton, sans message d’expiration, après l’arrêt des notes de fin d’année", () => {
    // La page ne transmet plus `onAddSpontaneousGrade` pour une classe dont le calcul final a commencé.
    render(<CourseCard slot={slot} attendance={confirmed} onStartCourse={vi.fn()} />)
    expect(screen.queryByTestId("teacher-spontaneous-grade-schedule-1")).not.toBeInTheDocument()
    expect(screen.queryByText(/note spontanée est expirée/)).not.toBeInTheDocument()
  })
})
