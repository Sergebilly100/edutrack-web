import { describe, expect, it } from "vitest"

import { NAV_ITEMS, getNavItemsByRole, isNavItemActive } from "@/shared/components/layout/nav-items"

describe("menu latéral et imports", () => {
  it("ne propose plus d'entrée « Import de données » (l'import de l'EDT passe par l'emploi du temps)", () => {
    expect(NAV_ITEMS.map((item) => item.label)).not.toContain("Import de données")
    expect(NAV_ITEMS.map((item) => item.href)).not.toContain("/import")
    const director = getNavItemsByRole("director", ["import.schedule", "import.students", "import.teachers"])
    expect(director.map((item) => item.href)).not.toContain("/import")
    expect(director.map((item) => item.href)).toContain("/schedule")
  })

  it("allume « Emploi du temps » sur la page d'import de l'EDT, pas sur les imports d'amorçage", () => {
    const schedule = NAV_ITEMS.find((item) => item.href === "/schedule")!
    expect(isNavItemActive(schedule, "/schedule", "")).toBe(true)
    expect(isNavItemActive(schedule, "/import", "?type=schedule")).toBe(true)
    expect(isNavItemActive(schedule, "/imports", "")).toBe(true)
    expect(isNavItemActive(schedule, "/import", "?type=teachers")).toBe(false)
    expect(isNavItemActive(schedule, "/import", "?type=students")).toBe(false)
    expect(isNavItemActive(schedule, "/students", "")).toBe(false)
  })

  it("n'allume aucun autre item du menu sur la page d'import de l'EDT", () => {
    const director = getNavItemsByRole("director", ["schedule.view", "validations.view", "teachers.view"])
    const active = director.filter((item) => isNavItemActive(item, "/import", "?type=schedule"))
    expect(active.map((item) => item.href)).toEqual(["/schedule"])
  })
})
