import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import TeacherCheckInFlow from "@/modules/attendance/components/TeacherCheckInFlow"
import CourseCard from "@/modules/attendance/components/CourseCard"
import { teacherScheduleApi, type ScheduleSlot, type TeacherAttendance } from "@/modules/attendance/attendance.api"
import { useRollCallStore } from "@/shared/store/rollCall.store"

const toastMock = vi.fn()

vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: toastMock }) }))
vi.mock("@/shared/hooks/use-toast", () => ({ toast: vi.fn(), useToast: vi.fn() }))

// Caméra refusée : le cas de la capture 2 (saisie manuelle affichée en double).
vi.mock("@/shared/hooks/useQRScanner", () => ({
  useQRScanner: () => ({
    startScan: vi.fn(async () => undefined),
    stopScan: vi.fn(async () => undefined),
    isScanning: false,
    lastResult: null,
    error: "Autorisez l'accès à la caméra dans les paramètres de votre navigateur",
    hasPermission: false,
  }),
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
  id: "schedule-1", class_id: "class-1", class_name: "3ème A",
  subject_name: "SVT", room_id: "room-1", room_name: "Salle 3",
  day_of_week: 1, start_time: "00:00", end_time: "23:59", date: new Date().toISOString().slice(0, 10),
}

const renderFlow = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TeacherCheckInFlow open slot={slot} onClose={vi.fn()} />
    </QueryClientProvider>,
  )

// Code de secours tel qu'imprimé sous le QR : 64 caractères hexadécimaux.
const ROOM_CODE = "b".repeat(64)

const submitManualCode = async () => {
  fireEvent.click(screen.getByTestId("teacher-checkin-submit"))
  const input = await screen.findByTestId("teacher-qr-manual-input")
  fireEvent.change(input, { target: { value: ROOM_CODE } })
  fireEvent.click(screen.getByTestId("teacher-qr-manual-submit"))
}

describe("TeacherCheckInFlow pointage tardif et saisie manuelle", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useRollCallStore.setState({ flows: {}, startScans: {}, closed: {} })
    vi.mocked(teacherScheduleApi.getTeacherAttendancePolicy).mockResolvedValue({
      allow_teacher_qr_skip: false, geo_check_enabled: false,
    } as Awaited<ReturnType<typeof teacherScheduleApi.getTeacherAttendancePolicy>>)
    vi.mocked(teacherScheduleApi.scanQr).mockResolvedValue({ room_mismatch: false } as Awaited<ReturnType<typeof teacherScheduleApi.scanQr>>)
    vi.mocked(teacherScheduleApi.getMyAttendanceForDate).mockResolvedValue([])
    vi.mocked(teacherScheduleApi.getStudentsByClass).mockResolvedValue([])
    vi.mocked(teacherScheduleApi.getStudentRollCall).mockResolvedValue([])
  })

  it("n'affiche qu'une seule zone de saisie manuelle quand la caméra est refusée", async () => {
    vi.mocked(teacherScheduleApi.checkIn).mockResolvedValue({ status: "present", late_minutes: 0, geo_status: "not_checked" })
    renderFlow()

    fireEvent.click(screen.getByTestId("teacher-checkin-submit"))
    await screen.findByTestId("teacher-qr-manual-input")

    expect(screen.getAllByRole("textbox")).toHaveLength(1)
    expect(screen.getAllByText(/code manuellement/i)).toHaveLength(1)
    expect(screen.queryByTestId("teacher-checkin-manual-qr-input")).not.toBeInTheDocument()
  })

  it("ferme le sheet de scan pendant la question « appel maintenant ou plus tard » puis le rouvre à l'appel", async () => {
    vi.mocked(teacherScheduleApi.checkIn).mockResolvedValue({ status: "present", late_minutes: 0, geo_status: "not_checked" })
    renderFlow()
    await submitManualCode()

    expect(await screen.findByText(/maintenant \?/i, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByTestId("teacher-checkin-flow")).not.toBeInTheDocument()
    expect(toastMock).toHaveBeenCalledWith(expect.objectContaining({ title: "Présence confirmée" }))

    fireEvent.click(screen.getByRole("button", { name: "Faire l'appel maintenant" }))
    expect(await screen.findByTestId("teacher-checkin-step-3")).toBeInTheDocument()
  })

  it("n'annonce pas de présence confirmée quand le serveur enregistre le pointage absent (après la fin du cours)", async () => {
    vi.mocked(teacherScheduleApi.checkIn).mockResolvedValue({ status: "absent", late_minutes: null, geo_status: "not_checked" })
    renderFlow()
    await submitManualCode()

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Pointage après la fin du cours", variant: "destructive" }),
      ),
    )
    expect(toastMock).not.toHaveBeenCalledWith(expect.objectContaining({ title: "Présence confirmée" }))
    expect(await screen.findByText(/compté absent/i, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(screen.queryByText(/Votre présence est confirmée/)).not.toBeInTheDocument()
  })
})

describe("CourseCard pointage reçu après la fin du cours", () => {
  const pastSlot: ScheduleSlot = { ...slot, date: "2026-11-23", start_time: "08:30", end_time: "09:30" }
  const baseAttendance: TeacherAttendance = {
    schedule_id: pastSlot.id, status: "absent", date: pastSlot.date, validation_status: "not_required",
  }

  it("distingue un pointage tardif d'un cours jamais pointé", () => {
    const { rerender } = render(
      <CourseCard slot={pastSlot} attendance={{ ...baseAttendance, checked_in_at: "2026-11-23T09:30:49.000Z" }} onStartCourse={vi.fn()} />,
    )
    expect(screen.getByText("Pointé après la fin du cours")).toBeInTheDocument()
    expect(screen.queryByText("Non pointé")).not.toBeInTheDocument()

    rerender(<CourseCard slot={pastSlot} attendance={baseAttendance} onStartCourse={vi.fn()} />)
    expect(screen.getByText("Non pointé")).toBeInTheDocument()
  })
})
