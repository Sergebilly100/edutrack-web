/**
 * Audit T12 (C6) : processeurs globaux de la file hors ligne (`offline-processors.ts`).
 *
 * Chaque action critique mise en file (3 étapes prof, paie, EDT, validations,
 * justification d'absence) doit être rejouée vers le bon appel d'API, avec les
 * arguments d'origine, une seule fois, puis rafraîchir les écrans concernés.
 * Les refus de la file elle-même (401/403/4xx) sont couverts par
 * `offline.audit-t5.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const idbMemory = new Map<string, string>()
vi.mock("idb-keyval", () => ({
  get: vi.fn(async (key: string) => idbMemory.get(key) ?? null),
  set: vi.fn(async (key: string, value: string) => { idbMemory.set(key, value) }),
  del: vi.fn(async (key: string) => { idbMemory.delete(key) }),
}))

const api = vi.hoisted(() => ({
  bulkStudents: vi.fn(), checkIn: vi.fn(), checkOut: vi.fn(), qrScan: vi.fn(), qrSkip: vi.fn(),
  computeSalaries: vi.fn(), updateSalaryStatus: vi.fn(),
  deleteScheduleSlot: vi.fn(), deleteScheduleSlotFromDate: vi.fn(), updateScheduleSlot: vi.fn(),
  excuseAbsence: vi.fn(), approveValidation: vi.fn(), rejectValidation: vi.fn(), saveTeacherEntry: vi.fn(),
  invalidateQueries: vi.fn(), currentUserId: { value: "prof-A" as string | undefined },
}))

vi.mock("@/modules/attendance/attendance.api", () => ({
  bulkStudents: api.bulkStudents, checkIn: api.checkIn, checkOut: api.checkOut, qrScan: api.qrScan, qrSkip: api.qrSkip,
}))
vi.mock("@/modules/salaries/salaries.api", () => ({
  computeSalaries: api.computeSalaries, updateSalaryStatus: api.updateSalaryStatus,
}))
vi.mock("@/modules/schedule/schedule.api", () => ({
  deleteScheduleSlot: api.deleteScheduleSlot, deleteScheduleSlotFromDate: api.deleteScheduleSlotFromDate,
  updateScheduleSlot: api.updateScheduleSlot,
}))
vi.mock("@/modules/students/students.api", () => ({ excuseAbsence: api.excuseAbsence }))
vi.mock("@/modules/validations/validations.api", () => ({
  approveValidation: api.approveValidation, rejectValidation: api.rejectValidation,
}))
vi.mock("@/modules/lesson-log/lesson-log.api", () => ({ saveTeacherEntry: api.saveTeacherEntry }))
vi.mock("@/shared/api/query-client", () => ({ queryClient: { invalidateQueries: api.invalidateQueries } }))
vi.mock("@/shared/store/auth.store", () => ({
  useAuthStore: { getState: () => ({ user: api.currentUserId.value ? { id: api.currentUserId.value } : null }) },
}))

import { ApiError } from "@/shared/api/client"
import { installOfflineProcessors, OFFLINE_QUEUE_KEYS } from "@/shared/store/offline-processors"
import { syncOfflineQueue, useOfflineStore, type OfflineQueueItem } from "@/shared/store/offline.store"

const K = OFFLINE_QUEUE_KEYS
let sequence = 0
const enqueue = (queueKey: string, variables: unknown, ownerId: string | undefined = "prof-A") => {
  const item: OfflineQueueItem = { id: `item-${++sequence}`, queueKey, variables, timestamp: sequence, ownerId }
  useOfflineStore.getState().addToQueue(item)
  return item
}
const invalidatedKeys = () => api.invalidateQueries.mock.calls.map(([options]) => JSON.stringify(options.queryKey))

beforeEach(() => {
  idbMemory.clear()
  sequence = 0
  useOfflineStore.setState({ queue: [], rejected: [], _hasHydrated: true })
  api.currentUserId.value = "prof-A"
  for (const fn of Object.values(api)) if (typeof fn === "function") fn.mockReset().mockResolvedValue({ ok: true })
  vi.spyOn(console, "warn").mockImplementation(() => undefined)
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  installOfflineProcessors()
})

afterEach(() => vi.restoreAllMocks())

describe("C6 - rejeu des actions critiques mises en file hors ligne", () => {
  const checkInPayload = { scheduleId: "s1", clientTimestamp: "2026-11-14T08:01:00.000Z" }
  const scan = { scheduleId: "s1", qrToken: "qr", scanType: "start" }
  const skip = { scheduleId: "s1", reason: "QR illisible", scanType: "end" }
  const bulk = { scheduleId: "s1", date: "2026-11-14", students: [{ studentId: "e1", status: "absent" }] }
  const checkOut = { scheduleId: "s1", clientTimestamp: "2026-11-14T09:00:00.000Z" }

  it.each([
    ["paie : salaire payé", K.salaryMarkPaid, { id: "sal-1", status: "paid", requestId: "r-1" }, api.updateSalaryStatus, [{ id: "sal-1", status: "paid", requestId: "r-1" }], '["salaries"]'],
    ["paie : calcul du mois", K.salaryCompute, "2026-11", api.computeSalaries, ["2026-11"], '["salaries"]'],
    ["EDT : modification", K.scheduleUpdate, { scheduleId: "s1", payload: { startTime: "08:00" } }, api.updateScheduleSlot, ["s1", { startTime: "08:00" }], '["schedule"]'],
    ["EDT : suppression", K.scheduleDelete, "s1", api.deleteScheduleSlot, ["s1"], '["schedule"]'],
    ["EDT : suppression à partir d'une date", K.scheduleDeleteFromDate, { scheduleId: "s1", effectiveFrom: "2026-11-16", deleteScope: "this_and_following" }, api.deleteScheduleSlotFromDate, ["s1", "2026-11-16", "this_and_following"], '["schedule"]'],
    ["prof : pointage d'arrivée", K.attendanceCheckin, checkInPayload, api.checkIn, [checkInPayload], '["teacher-attendance"]'],
    ["prof : scan QR de début", K.attendanceQrScan, scan, api.qrScan, [scan], '["attendance"]'],
    ["prof : QR de début passé", K.attendanceQrSkip, skip, api.qrSkip, [skip], '["attendance"]'],
    ["prof : scan QR de fin", K.attendanceQrEndScan, { ...scan, scanType: "end" }, api.qrScan, [{ ...scan, scanType: "end" }], '["attendance"]'],
    ["prof : QR de fin passé", K.attendanceQrEndSkip, skip, api.qrSkip, [skip], '["attendance"]'],
    ["prof : appel des élèves", K.attendanceStudentsBulk, bulk, api.bulkStudents, [bulk], '["students"]'],
    ["prof : départ", K.attendanceCheckout, checkOut, api.checkOut, [checkOut], '["salaries"]'],
    ["direction : validation approuvée", K.validationApprove, { attendanceId: "a1", validatedHours: 1 }, api.approveValidation, [{ attendanceId: "a1", validatedHours: 1 }], '["validations"]'],
    ["direction : validation refusée", K.validationReject, { attendanceId: "a1", reason: "Absent" }, api.rejectValidation, [{ attendanceId: "a1", reason: "Absent" }], '["validations"]'],
    ["absence élève justifiée", K.studentAbsenceExcuse, { id: "abs-1", reason: "Certificat médical" }, api.excuseAbsence, ["abs-1", "Certificat médical"], '["students"]'],
  ])("%s : rejouée une fois avec les arguments d'origine, puis retirée et rafraîchie", async (_label, queueKey, variables, apiFn, expectedArgs, refreshedKey) => {
    enqueue(queueKey, variables)
    await expect(syncOfflineQueue()).resolves.toBe(1)
    expect(apiFn).toHaveBeenCalledTimes(1)
    expect(apiFn).toHaveBeenCalledWith(...expectedArgs)
    expect(useOfflineStore.getState().queue).toHaveLength(0)
    expect(invalidatedKeys()).toContain(refreshedKey)
  })

  it("couvre chaque clé déclarée : aucune action mise en file ne reste sans processeur", async () => {
    for (const queueKey of Object.values(K)) enqueue(queueKey, { scheduleId: "s1", id: "x", reason: "r", payload: {} })
    await expect(syncOfflineQueue()).resolves.toBe(Object.values(K).length)
    expect(useOfflineStore.getState().queue).toHaveLength(0)
    expect(console.warn).not.toHaveBeenCalledWith(expect.stringContaining("No processor registered"))
  })

  it("rejoue dans l'ordre chronologique les 3 étapes du prof (arrivée, appel, départ)", async () => {
    const order: string[] = []
    api.checkIn.mockImplementation(async () => { order.push("arrivée") })
    api.bulkStudents.mockImplementation(async () => { order.push("appel") })
    api.checkOut.mockImplementation(async () => { order.push("départ") })
    const checkout = enqueue(K.attendanceCheckout, { scheduleId: "s1" })
    const checkin = enqueue(K.attendanceCheckin, { scheduleId: "s1" })
    const call = enqueue(K.attendanceStudentsBulk, { scheduleId: "s1" })
    useOfflineStore.setState({ queue: [{ ...checkout, timestamp: 3 }, { ...checkin, timestamp: 1 }, { ...call, timestamp: 2 }] })
    await syncOfflineQueue()
    expect(order).toEqual(["arrivée", "appel", "départ"])
  })

  it("installe les processeurs une seule fois : un second appel ne double pas le rejeu", async () => {
    installOfflineProcessors()
    installOfflineProcessors()
    enqueue(K.attendanceCheckin, { scheduleId: "s1" })
    await syncOfflineQueue()
    expect(api.checkIn).toHaveBeenCalledTimes(1)
  })

  it("ne rejoue jamais l'action d'un autre utilisateur du même appareil (identité lue dans la session)", async () => {
    enqueue(K.salaryMarkPaid, { id: "sal-1", status: "paid" }, "directeur-B")
    await expect(syncOfflineQueue()).resolves.toBe(0)
    expect(api.updateSalaryStatus).not.toHaveBeenCalled()
    expect(useOfflineStore.getState().queue).toHaveLength(1)
    api.currentUserId.value = "directeur-B"
    await expect(syncOfflineQueue()).resolves.toBe(1)
    expect(api.updateSalaryStatus).toHaveBeenCalledTimes(1)
  })

  it("un refus définitif (409) d'un salaire déjà payé est montré, sans rejeu ni blocage des actions suivantes", async () => {
    api.updateSalaryStatus.mockRejectedValue(new ApiError("Déjà payé", {
      status: 409, code: "SALARY_ALREADY_PAID",
      cause: Object.assign(new Error("HTTP 409"), { response: { status: 409, data: { code: "SALARY_ALREADY_PAID" } } }),
    }))
    enqueue(K.salaryMarkPaid, { id: "sal-1", status: "paid" })
    enqueue(K.attendanceCheckin, { scheduleId: "s1" })
    await expect(syncOfflineQueue()).resolves.toBe(1)
    expect(api.updateSalaryStatus).toHaveBeenCalledTimes(1)
    expect(api.checkIn).toHaveBeenCalledTimes(1)
    expect(useOfflineStore.getState().queue).toHaveLength(0)
    expect(useOfflineStore.getState().rejected).toEqual([
      expect.objectContaining({ queueKey: K.salaryMarkPaid, status: 409, code: "SALARY_ALREADY_PAID" }),
    ])
  })
})
