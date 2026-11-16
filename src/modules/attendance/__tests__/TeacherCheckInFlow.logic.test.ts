import { describe, expect, it } from "vitest"

import { resolveInitialStep, shouldMarkCheckinQrDoneOnSheetClose } from "@/modules/attendance/components/TeacherCheckInFlow"

describe("shouldMarkCheckinQrDoneOnSheetClose", () => {
  it("retourne false quand la modal est fermée en étape 1", () => {
    expect(
      shouldMarkCheckinQrDoneOnSheetClose({
        step: 1,
        isRollCallPending: false,
        isReadyToFinish: false,
      })
    ).toBe(false)
  })

  it("retourne false quand la modal est fermée en étape 2", () => {
    expect(
      shouldMarkCheckinQrDoneOnSheetClose({
        step: 2,
        isRollCallPending: false,
        isReadyToFinish: false,
      })
    ).toBe(false)
  })

  it("retourne true uniquement en étape 3 si l'appel n'est pas déjà différé", () => {
    expect(
      shouldMarkCheckinQrDoneOnSheetClose({
        step: 3,
        isRollCallPending: false,
        isReadyToFinish: false,
      })
    ).toBe(true)
  })

  it("retourne false si l'appel est déjà en attente (rollcall_pending)", () => {
    expect(
      shouldMarkCheckinQrDoneOnSheetClose({
        step: 3,
        isRollCallPending: true,
        isReadyToFinish: false,
      })
    ).toBe(false)
  })
})

describe("resolveInitialStep (retour terrain : fin de cours rouverte en check-in)", () => {
  const checkedIn = { schedule_id: "s1", status: "present" as const, student_rollcall_done: true, checked_out_at: null }

  it("ouvre la fin de cours quand le serveur a la présence et l'appel, sans état local", () => {
    expect(resolveInitialStep({ editRollCall: false, flowState: null, attendance: checkedIn })).toBe(4)
  })

  it("ouvre l'appel quand la présence est enregistrée mais l'appel non fait", () => {
    expect(resolveInitialStep({ editRollCall: false, flowState: null, attendance: { ...checkedIn, student_rollcall_done: false } })).toBe(3)
  })

  it("garde l'étape 1 pour un cours sans présence", () => {
    expect(resolveInitialStep({ editRollCall: false, flowState: null, attendance: undefined })).toBe(1)
  })

  it("respecte l'état local et la correction d'appel", () => {
    expect(resolveInitialStep({ editRollCall: true, flowState: null, attendance: checkedIn })).toBe(3)
    expect(resolveInitialStep({ editRollCall: false, flowState: "rollcall_pending", attendance: undefined })).toBe(3)
    expect(resolveInitialStep({ editRollCall: false, flowState: "ready_to_finish_without_rollcall", attendance: undefined })).toBe(4)
  })
})
