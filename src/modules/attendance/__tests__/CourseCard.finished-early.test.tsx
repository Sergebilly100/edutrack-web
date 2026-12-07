import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import CourseCard from "@/modules/attendance/components/CourseCard"
import type { ScheduleSlot, TeacherAttendance } from "@/modules/attendance/attendance.api"
import { useRollCallStore } from "@/shared/store/rollCall.store"

vi.mock("@/shared/hooks/useStudentLabel", () => ({
  useStudentLabels: () => ({ singularLower: "élève", pluralLower: "élèves" }),
}))

const today = new Date().toISOString().slice(0, 10)
// Créneau couvrant toute la journée : le cours est toujours « en cours » à l'heure du test.
const slot: ScheduleSlot = {
  id: "schedule-1", class_id: "class-1", class_name: "6ème A", subject_name: "Mathématiques",
  room_id: "room-1", room_name: "Salle 1", day_of_week: 2, start_time: "00:00", end_time: "23:59", date: today,
}
const checkedIn: TeacherAttendance = {
  schedule_id: slot.id, status: "present", date: today, checked_in_at: new Date().toISOString(),
  validation_status: "not_required", student_rollcall_done: true,
}

describe("CourseCard · cours terminé avant l'heure de fin", () => {
  beforeEach(() => {
    useRollCallStore.setState({ flows: {}, startScans: {}, closed: {} })
  })

  it("affiche le cours comme terminé dès que la fin est enregistrée côté serveur", () => {
    render(<CourseCard slot={slot} attendance={{ ...checkedIn, checked_out_at: new Date().toISOString() }} onStartCourse={vi.fn()} />)
    expect(screen.queryByText("En cours")).not.toBeInTheDocument()
    expect(screen.getByTestId("teacher-course-status-schedule-1")).toHaveTextContent("Présent")
    expect(screen.queryByTestId("teacher-finish-course-schedule-1")).not.toBeInTheDocument()
  })

  it("affiche le cours comme terminé dès la fin envoyée depuis l'appareil (hors ligne compris)", () => {
    useRollCallStore.getState().markClosed(slot.id, today)
    render(<CourseCard slot={slot} attendance={checkedIn} onStartCourse={vi.fn()} />)
    expect(screen.queryByText("En cours")).not.toBeInTheDocument()
    expect(screen.getByTestId("teacher-course-status-schedule-1")).toHaveTextContent("Présent")
  })

  it("rappelle l'évaluation prévue tant que le cours n'est pas terminé", () => {
    const { rerender } = render(<CourseCard slot={slot} attendance={checkedIn} onStartCourse={vi.fn()} evaluationReminder="Évaluation prévue" />)
    expect(screen.getByTestId("teacher-course-evaluation-schedule-1")).toHaveTextContent("Évaluation prévue")
    rerender(<CourseCard slot={slot} attendance={{ ...checkedIn, checked_out_at: new Date().toISOString() }} onStartCourse={vi.fn()} evaluationReminder="Évaluation prévue" />)
    expect(screen.queryByTestId("teacher-course-evaluation-schedule-1")).not.toBeInTheDocument()
  })

  it("reste « En cours » tant que le cours n'est pas terminé", () => {
    render(<CourseCard slot={slot} attendance={checkedIn} onStartCourse={vi.fn()} />)
    expect(screen.getByText("En cours")).toBeInTheDocument()
  })
})
