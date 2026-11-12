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

// Audit F-T7-02 : à la réouverture de l'appel, une absence justifiée par la vie
// scolaire reste affichée comme telle, n'est pas modifiable et n'est pas renvoyée.
describe("TeacherCheckInFlow - absence justifiée", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useRollCallStore.setState({ flows: {}, startScans: {} })
    vi.mocked(teacherScheduleApi.getTeacherAttendancePolicy).mockResolvedValue({
      allow_teacher_qr_skip: false, geo_check_enabled: false,
    } as Awaited<ReturnType<typeof teacherScheduleApi.getTeacherAttendancePolicy>>)
    vi.mocked(teacherScheduleApi.getMyAttendanceForDate).mockResolvedValue([])
    vi.mocked(teacherScheduleApi.getStudentsByClass).mockResolvedValue([
      { id: "s-excused", full_name: "Awa Justifiée" },
      { id: "s-absent", full_name: "Koffi Absent" },
    ] as Awaited<ReturnType<typeof teacherScheduleApi.getStudentsByClass>>)
    vi.mocked(teacherScheduleApi.getStudentRollCall).mockResolvedValue([
      { student_id: "s-excused", status: "excused" },
      { student_id: "s-absent", status: "absent" },
    ])
    vi.mocked(teacherScheduleApi.submitStudentAttendance).mockResolvedValue(
      {} as Awaited<ReturnType<typeof teacherScheduleApi.submitStudentAttendance>>,
    )
  })

  it("affiche l'élève excusé comme justifié, sans boutons, et ne l'envoie pas comme absent", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <TeacherCheckInFlow open editRollCall slot={slot} onClose={vi.fn()} />
      </QueryClientProvider>,
    )

    expect(await screen.findByTestId("teacher-student-excused-s-excused")).toHaveTextContent("Absence justifiée")
    expect(screen.queryByTestId("teacher-student-present-s-excused")).not.toBeInTheDocument()
    expect(screen.queryByTestId("teacher-student-absent-s-excused")).not.toBeInTheDocument()
    expect(screen.getByText(/1 justifié/)).toBeInTheDocument()

    const submit = screen.getByTestId("teacher-students-submit")
    await waitFor(() => expect(submit).toBeEnabled())
    fireEvent.click(submit)

    await waitFor(() => expect(teacherScheduleApi.submitStudentAttendance).toHaveBeenCalled())
    expect(vi.mocked(teacherScheduleApi.submitStudentAttendance).mock.calls[0]?.[0]).toMatchObject({
      absent_student_ids: ["s-absent"],
    })
  })
})
