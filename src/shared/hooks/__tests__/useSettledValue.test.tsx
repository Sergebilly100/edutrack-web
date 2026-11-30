import { renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useSettledValue } from "../useSettledValue"

describe("useSettledValue", () => {
  it("suit la valeur tant que les données sont à jour", () => {
    const { result, rerender } = renderHook(({ value, placeholder }) => useSettledValue(value, placeholder), {
      initialProps: { value: "2026-10", placeholder: false },
    })
    expect(result.current).toBe("2026-10")
    rerender({ value: "2026-11", placeholder: false })
    expect(result.current).toBe("2026-11")
  })

  it("garde le libellé des données affichées pendant que le nouveau paramètre charge", () => {
    const { result, rerender } = renderHook(({ value, placeholder }) => useSettledValue(value, placeholder), {
      initialProps: { value: "2026-10", placeholder: false },
    })
    rerender({ value: "2026-11", placeholder: true })
    expect(result.current).toBe("2026-10")
    rerender({ value: "2026-11", placeholder: false })
    expect(result.current).toBe("2026-11")
  })
})
