import { describe, expect, it } from "vitest"

import { fromCourse, lessonLogReturnFrom } from "../lesson-log-return"

describe("retour depuis la rédaction d’une séance", () => {
  it("ramène au cours d’où le professeur est parti", () => {
    const from = fromCourse("2026-11-18", "slot-1")
    expect(lessonLogReturnFrom({ from })).toEqual({ to: "/attendance?date=2026-11-18&cours=slot-1", label: "Mon planning" })
  })

  it("revient au cahier de textes sans origine connue ou avec une adresse externe", () => {
    expect(lessonLogReturnFrom(null).to).toBe("/cahier-de-textes")
    expect(lessonLogReturnFrom({ from: { to: "https://exemple.test", label: "Ailleurs" } }).to).toBe("/cahier-de-textes")
  })
})
