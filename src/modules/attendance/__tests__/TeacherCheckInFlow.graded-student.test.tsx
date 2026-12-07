import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import TeacherCheckInFlow from "@/modules/attendance/components/TeacherCheckInFlow"
import { teacherScheduleApi, type ScheduleSlot } from "@/modules/attendance/attendance.api"
import { useRollCallStore } from "@/shared/store/rollCall.store"

vi.mock("@/modules/attendance/QRScanner", () => ({ default: () => null }))
vi.mock("@/shared/utils/indexedDB", () => ({ getRoomByToken: vi.fn().mockResolvedValue(null) }))
vi.mock("@/shared/hooks/useNetworkStatus", () => ({ useNetworkStatus: () => ({ isOnline: true }) }))
vi.mock("@/shared/hooks/useStudentLabel", () => ({
  useStudentLabels: () => ({ singularLower: "élève", pluralLower: "élèves" }),
}))

vi.mock("@/modules/attendance/attendance.api", async () => {
  const actual = await vi.importActual<typeof import("@/modules/attendance/attendance.api")>("@/modules/attendance/attendance.api")
  return {
    ...actual,
    teacherScheduleApi: {
      checkIn: vi.fn(), scanQr: vi.fn(), skipQr: vi.fn(),
      getTeacherAttendancePolicy: vi.fn(), getMyAttendanceForDate: vi.fn(),
      getStudentsByClass: vi.fn(), getStudentRollCall: vi.fn(),
      submitStudentAttendance: vi.fn(), checkOut: vi.fn(),
    },
  }
})

const slot: ScheduleSlot = {
  id: "schedule-1", class_id: "class-1", class_name: "6ème A",
  subject_name: "Mathématiques", room_id: "room-1", room_name: "Salle 1",
  day_of_week: 2, start_time: "00:00", end_time: "23:59", date: new Date().toISOString().slice(0, 10),
}

// Un élève noté pendant le cours (note spontanée, bonus / malus) était présent :
// l'appel le pré-coche présent et ne permet pas de le marquer absent (sa note serait annulée).
describe("TeacherCheckInFlow - élève noté pendant le cours", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useRollCallStore.setState({ flows: {}, startScans: {} })
    vi.mocked(teacherScheduleApi.getTeacherAttendancePolicy).mockResolvedValue({
      allow_teacher_qr_skip: false, geo_check_enabled: false,
    } as Awaited<ReturnType<typeof teacherScheduleApi.getTeacherAttendancePolicy>>)
    vi.mocked(teacherScheduleApi.getMyAttendanceForDate).mockResolvedValue([])
    vi.mocked(teacherScheduleApi.getStudentsByClass).mockResolvedValue([
      { id: "s-graded", full_name: "Aya Notée" },
      { id: "s-other", full_name: "Koffi Autre" },
    ] as Awaited<ReturnType<typeof teacherScheduleApi.getStudentsByClass>>)
    vi.mocked(teacherScheduleApi.getStudentRollCall).mockResolvedValue([
      { student_id: "s-graded", status: "unmarked", has_spontaneous_grade: true },
      { student_id: "s-other", status: "unmarked", has_spontaneous_grade: false },
    ])
    vi.mocked(teacherScheduleApi.submitStudentAttendance).mockResolvedValue(
      {} as Awaited<ReturnType<typeof teacherScheduleApi.submitStudentAttendance>>,
    )
  })

  it("pré-coche l'élève noté présent, verrouille « Absent » et ne l'envoie jamais absent", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <TeacherCheckInFlow open editRollCall slot={slot} onClose={vi.fn()} />
      </QueryClientProvider>,
    )

    expect(await screen.findByTestId("teacher-student-graded-s-graded")).toHaveTextContent("Noté pendant le cours")
    const absent = screen.getByTestId("teacher-student-absent-s-graded")
    expect(absent).toBeDisabled()
    fireEvent.click(absent)
    fireEvent.click(screen.getByTestId("teacher-student-absent-s-other"))

    const submit = screen.getByTestId("teacher-students-submit")
    await waitFor(() => expect(submit).toBeEnabled())
    fireEvent.click(submit)

    await waitFor(() => expect(teacherScheduleApi.submitStudentAttendance).toHaveBeenCalled())
    expect(vi.mocked(teacherScheduleApi.submitStudentAttendance).mock.calls[0]?.[0]).toMatchObject({
      absent_student_ids: ["s-other"],
    })
  })
})
