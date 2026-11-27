import { fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import CourseCard from "@/modules/attendance/components/CourseCard"
import type { ScheduleSlot, TeacherAttendance } from "@/modules/attendance/attendance.api"
import { useRollCallStore } from "@/shared/store/rollCall.store"

vi.mock("@/shared/hooks/useStudentLabel", () => ({
  useStudentLabels: () => ({ singularLower: "élève", pluralLower: "élèves" }),
}))

const today = new Date().toISOString().slice(0, 10)
// Créneau couvrant toute la journée (00:00-23:59) : « en cours » à toute heure du test (08:05 le rendait rouge avant 8 h 05).
const slot: ScheduleSlot = {
  id: "schedule-1", class_id: "class-1", class_name: "6ème A", subject_name: "Mathématiques",
  room_id: "room-1", room_name: "Salle 1", day_of_week: 2, start_time: "00:00", end_time: "23:59", date: today,
}
const checkedIn: TeacherAttendance = {
  schedule_id: slot.id, status: "present", date: today, checked_in_at: new Date().toISOString(),
  validation_status: "not_required", student_rollcall_done: true,
}

describe("CourseCard · présentation", () => {
  beforeEach(() => {
    useRollCallStore.setState({ flows: {}, startScans: {}, closed: {} })
  })

  it("sépare l'horaire (début / fin), la matière, la classe et la salle", () => {
    render(<CourseCard slot={slot} onStartCourse={vi.fn()} />)
    const card = screen.getByTestId("teacher-course-card-schedule-1")
    expect(within(card).getByText("00h00")).toBeInTheDocument()
    expect(within(card).getByText("23h59")).toBeInTheDocument()
    expect(within(card).getByText("Mathématiques")).toBeInTheDocument()
    expect(within(card).getByText("6ème A")).toBeInTheDocument()
    expect(within(card).getByText("Salle 1")).toBeInTheDocument()
  })

  it("garde « Démarrer le cours » comme unique action principale d'un cours en cours non pointé", () => {
    const onStartCourse = vi.fn()
    render(<CourseCard slot={slot} onStartCourse={onStartCourse} />)
    const start = screen.getByTestId("teacher-start-course-schedule-1")
    expect(start).toHaveTextContent("Démarrer le cours")
    fireEvent.click(start)
    expect(onStartCourse).toHaveBeenCalledWith(slot)
    expect(screen.queryByTestId("teacher-edit-rollcall-schedule-1")).not.toBeInTheDocument()
  })

  it("range « Modifier l'appel » et « Note spontanée » en boutons carrés à côté de l'action principale", () => {
    const onEditRollCall = vi.fn()
    const onAddSpontaneousGrade = vi.fn()
    render(
      <CourseCard
        slot={slot}
        attendance={checkedIn}
        onStartCourse={vi.fn()}
        onEditRollCall={onEditRollCall}
        onAddSpontaneousGrade={onAddSpontaneousGrade}
      />,
    )
    const edit = screen.getByTestId("teacher-edit-rollcall-schedule-1")
    const grade = screen.getByTestId("teacher-spontaneous-grade-schedule-1")
    expect(edit.parentElement).toBe(grade.parentElement)
    // Boutons carrés (icône seule) : le nom accessible reste le libellé.
    expect(edit).toHaveAccessibleName("Modifier l'appel")
    expect(grade).toHaveAccessibleName("Note spontanée")
    expect(edit).toHaveTextContent(/^$/)
    fireEvent.click(edit)
    expect(onEditRollCall).toHaveBeenCalledWith(slot)
  })

  it("n'affiche aucune zone d'action vide quand il n'y a rien à faire", () => {
    const { container } = render(
      <CourseCard slot={slot} attendance={{ ...checkedIn, checked_out_at: new Date().toISOString() }} onStartCourse={vi.fn()} />,
    )
    expect(container.querySelector("button")).toBeNull()
  })

  it("annonce un appel différé par un rappel et propose de le faire", () => {
    useRollCallStore.getState().markRollCallPending(slot.id, today)
    render(<CourseCard slot={slot} attendance={{ ...checkedIn, student_rollcall_done: false }} onStartCourse={vi.fn()} />)
    expect(screen.getByText(/Appel élèves à faire rapidement/)).toBeInTheDocument()
    expect(screen.getByTestId("teacher-rollcall-schedule-1")).toHaveTextContent("Faire le pointage des élèves")
  })
})
