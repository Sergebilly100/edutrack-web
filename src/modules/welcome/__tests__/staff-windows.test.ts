import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, it } from "vitest"

import { getNavItemsByRole, NAV_ITEMS } from "@/shared/components/layout/nav-items"
import type { PermissionKey } from "@/shared/store/auth.store"
import { describeStaffWindows, groupIllustration, groupWindows, hasWindowGuide, staffScreens, WINDOWS_PER_SCREEN_LIMIT } from "@/modules/welcome/staff-windows"

const windowsFor = (permissions: PermissionKey[]) => describeStaffWindows(getNavItemsByRole("staff", permissions), permissions)
const textOf = (permissions: PermissionKey[], href: string) => windowsFor(permissions).find((window) => window.href === href)?.text

describe("fenêtres présentées au personnel", () => {
  it("chaque entrée de menu du personnel a sa description", () => {
    const missing = NAV_ITEMS.filter((item) => item.roles.includes("staff") && item.href !== "/dashboard" && !hasWindowGuide(item.href))
    expect(missing.map((item) => item.href)).toEqual([])
  })

  it("le tableau de bord, ouvert à tous, n’est pas présenté", () => {
    expect(windowsFor([])).toEqual([])
  })

  it("une action n’est citée que si le droit est accordé", () => {
    expect(textOf(["validations.view"], "/validations")).toBe("Consulter les pointages à vérifier.")
    expect(textOf(["validations.view", "validations.approve"], "/validations")).toBe("Approuver ou rejeter les pointages à vérifier.")
    expect(textOf(["enrollments.view"], "/enrollments")).toBe("Consulter les dossiers d’inscription.")
    expect(textOf(["salary.view"], "/salaries")).toBe("Consulter les salaires.")
    expect(textOf(["salary.view", "salary.compute", "salary.mark_paid"], "/salaries")).toBe("Consulter les salaires, les calculer et les marquer payés.")
    expect(textOf(["cahier_textes.consulter", "cahier_textes.relancer"], "/academic/cahier-de-textes")).toBe("Consulter les séances et relancer les professeurs.")
    expect(textOf(["report_cards.view"], "/academic/report-cards")).toBe("Consulter les bulletins.")
  })

  it("jusqu’à cinq fenêtres : un écran chacune ; au-delà : un écran par groupe", () => {
    const few = windowsFor(["students.view", "schedule.view", "rooms.view", "teachers.view", "validations.view"])
    expect(few).toHaveLength(WINDOWS_PER_SCREEN_LIMIT)
    expect(staffScreens(few).every((screen) => screen.kind === "window")).toBe(true)

    const many = windowsFor(["students.view", "schedule.view", "rooms.view", "teachers.view", "validations.view", "salary.view"])
    const screens = staffScreens(many)
    expect(screens.map((screen) => (screen.kind === "group" ? screen.group : "fenêtre"))).toEqual(["Pilotage", "Vie scolaire", "Finance"])
  })

  it("chaque image citée existe dans les fichiers de l’application", () => {
    const everything = describeStaffWindows(NAV_ITEMS.filter((item) => item.roles.includes("staff")), [])
    for (const path of [...everything.map((window) => window.illustration), ...groupWindows(everything).map(groupIllustration)]) {
      expect(existsSync(resolve(__dirname, "../../../../public", `.${path}`)), path).toBe(true)
    }
  })
})
