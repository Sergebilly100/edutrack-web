import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import TeacherCheckInFlow from "@/modules/attendance/components/TeacherCheckInFlow"
import { teacherScheduleApi, type ScheduleSlot, type TeacherAttendance } from "@/modules/attendance/attendance.api"
import { useRollCallStore } from "@/shared/store/rollCall.store"

vi.mock("@/modules/attendance/QRScanner", () => ({
  default: ({ onTokenDetected }: { onTokenDetected: (token: string) => void }) => (
    <button type="button" onClick={() => onTokenDetected("room-token")}>Confirmer la salle</button>
  ),
}))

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

const endScanned: TeacherAttendance = {
  schedule_id: slot.id, status: "present", date: slot.date, checked_in_at: new Date().toISOString(),
  validation_status: "not_required", student_rollcall_done: true,
  // Scan de fin déjà enregistré côté serveur lors d'une ouverture précédente.
  room_scan_end_at: new Date().toISOString(),
}

describe("TeacherCheckInFlow · scan de fin non suivi de « Terminer le cours »", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useRollCallStore.setState({ flows: {}, startScans: {}, closed: {} })
    useRollCallStore.getState().markReadyToFinish(slot.id, slot.date!)
    vi.mocked(teacherScheduleApi.getTeacherAttendancePolicy).mockResolvedValue({
      allow_teacher_qr_skip: false, geo_check_enabled: false,
    } as Awaited<ReturnType<typeof teacherScheduleApi.getTeacherAttendancePolicy>>)
    vi.mocked(teacherScheduleApi.scanQr).mockResolvedValue({ room_mismatch: false } as Awaited<ReturnType<typeof teacherScheduleApi.scanQr>>)
    vi.mocked(teacherScheduleApi.getStudentsByClass).mockResolvedValue([])
    vi.mocked(teacherScheduleApi.getStudentRollCall).mockResolvedValue([])
  })

  const renderFlow = (open: boolean, client: QueryClient) => (
    <QueryClientProvider client={client}>
      <TeacherCheckInFlow open={open} slot={slot} attendance={endScanned} onClose={vi.fn()} />
    </QueryClientProvider>
  )

  it("redemande le scan à la réouverture, même si un scan de fin est déjà enregistré", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const view = render(renderFlow(true, client))

    // Le scan n'est pas considéré comme acquis : le bouton de fin n'apparaît qu'après un scan.
    expect(await screen.findByRole("button", { name: "Confirmer la salle" })).toBeInTheDocument()
    expect(screen.queryByTestId("teacher-finish-course-submit")).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Confirmer la salle" }))
    expect(await screen.findByTestId("teacher-finish-course-submit")).toBeInTheDocument()

    // Fermeture sans « Terminer le cours », puis réouverture : nouveau scan exigé.
    view.rerender(renderFlow(false, client))
    view.rerender(renderFlow(true, client))
    expect(await screen.findByRole("button", { name: "Confirmer la salle" })).toBeInTheDocument()
    expect(screen.queryByTestId("teacher-finish-course-submit")).not.toBeInTheDocument()
    expect(teacherScheduleApi.checkOut).not.toHaveBeenCalled()
  })
})
