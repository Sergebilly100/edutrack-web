import { describe, expect, it, vi } from "vitest"

const { toastMock } = vi.hoisted(() => ({ toastMock: vi.fn() }))
vi.mock("@/components/ui/use-toast", () => ({ toast: toastMock }))

import { ApiError } from "@/shared/api/client"
import { errorMessage, toastError } from "../error-toast"

describe("toastError (audit F-T11-08)", () => {
  it("garde le message métier de l'API, masque les messages techniques", () => {
    expect(errorMessage(new ApiError("Absence déjà excusée.", { status: 409 }), "repli")).toBe("Absence déjà excusée.")
    expect(errorMessage(new ApiError("Network Error"), "repli")).toBe("repli")
    expect(errorMessage("boum", "repli")).toBe("repli")
  })

  it("toast d'erreur de 6 s avec « Réessayer » quand l'action peut être relancée", () => {
    const retry = vi.fn()
    toastError({ title: "Alerte non clôturée", error: new Error("Network Error"), retry })
    const call = toastMock.mock.calls[0]![0]
    expect(call).toMatchObject({ title: "Alerte non clôturée", variant: "destructive", duration: 6000 })
    expect(call.action.props.children).toBe("Réessayer")
    call.action.props.onClick()
    expect(retry).toHaveBeenCalledTimes(1)
  })
})
