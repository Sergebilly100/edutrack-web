import { describe, expect, it } from "vitest"

import { filterNavItemsByFeatures, getNavItemsByRole, isHrefInNav, isNavItemActive, navItemHrefs, NAV_ITEMS } from "../nav-items"
import { FINANCE_PATHS, financeYearSearch } from "@/modules/finance/finance.routes"
import type { PermissionKey } from "@/shared/store/auth.store"

const ALL = ["payments.view", "payments.record", "tuition.view", "salary.view", "subscriptions.view", "subscriptions.revenue"] as PermissionKey[]
const features = { subscriptionsEnabled: true, endOfYearReviewVisible: false }
const groupsOf = (items: ReturnType<typeof getNavItemsByRole>) => [...new Set(items.map((item) => item.group))]
const staffMenu = (permissions: string[]) => filterNavItemsByFeatures(getNavItemsByRole("staff", permissions as PermissionKey[]), features)
  .filter((item) => item.group === "Finance")
/** Entrée → [adresse d'arrivée, onglets visibles]. */
const describeMenu = (permissions: string[]) => staffMenu(permissions).map((item) => [item.label, item.href, item.views?.map((view) => view.label) ?? []])

describe("menu Finance : deux niveaux au plus (audit UI du 06/12)", () => {
  it("six entrées directes, Vue financière (tableau de bord financier) en tête, sans sous-groupe", () => {
    const finance = getNavItemsByRole("director", ALL).filter((item) => item.group === "Finance")
    expect(finance.map((item) => item.label)).toEqual(["Vue financière", "Encaissements", "Caisse et reçus", "Accords & ajustements", "Salaires professeurs", "Abonnements parents"])
    expect(NAV_ITEMS.some((item) => "section" in item)).toBe(false)
  })

  it("Caisse et reçus ouvre le Journal de caisse ; Vue financière regroupe le recouvrement", () => {
    const items = getNavItemsByRole("director", ALL)
    expect(items.find((item) => item.label === "Caisse et reçus")).toMatchObject({ href: FINANCE_PATHS.journal })
    expect(items.find((item) => item.label === "Caisse et reçus")?.views?.map((view) => view.label)).toEqual(["Journal de caisse", "Historique & reçus"])
    expect(items.find((item) => item.label === "Vue financière")?.views?.map((view) => view.label)).toEqual(["Vue financière", "Recouvrement détaillé"])
  })

  it("aucune page n'est perdue : chaque route Finance reste atteignable depuis le menu", () => {
    const reachable = getNavItemsByRole("director", ALL).flatMap(navItemHrefs)
    for (const href of [FINANCE_PATHS.dashboard, FINANCE_PATHS.recovery, FINANCE_PATHS.entry, FINANCE_PATHS.journal, FINANCE_PATHS.history, FINANCE_PATHS.agreements, "/salaries", "/subscriptions", "/subscriptions/revenue"]) {
      expect(reachable).toContain(href)
    }
  })

  it("range Abonnements parents dans Finance (plus de groupe à une seule entrée), masqué si la fonctionnalité est coupée", () => {
    const items = getNavItemsByRole("director", ALL)
    expect(groupsOf(items)).not.toContain("Abonnements")
    expect(groupsOf(items).slice(groupsOf(items).indexOf("Finance"))).toEqual(["Finance", "Administration"])
    expect(filterNavItemsByFeatures(items, { ...features, subscriptionsEnabled: false }).map((item) => item.label)).not.toContain("Abonnements parents")
    expect(filterNavItemsByFeatures(items, features).map((item) => item.label)).toContain("Abonnements parents")
  })
})

describe("menu piloté par les droits : une entrée n'apparaît que si une de ses vues est permise", () => {
  it.each([
    [["payments.record"], [["Encaissements", FINANCE_PATHS.entry, []]]],
    [["payments.view"], [
      ["Vue financière", FINANCE_PATHS.dashboard, ["Vue financière", "Recouvrement détaillé"]],
      ["Caisse et reçus", FINANCE_PATHS.journal, ["Journal de caisse", "Historique & reçus"]],
    ]],
    [["tuition.view"], [["Accords & ajustements", FINANCE_PATHS.agreements, []]]],
    [["salary.view"], [["Salaires professeurs", "/salaries", []]]],
    // Droit aux revenus seulement : même libellé, arrivée sur la seule vue permise, pas d'onglet Abonnements.
    [["subscriptions.revenue"], [["Abonnements parents", "/subscriptions/revenue", ["Revenus"]]]],
    [["subscriptions.view"], [["Abonnements parents", "/subscriptions", ["Abonnements"]]]],
    [["students.view"], []],
  ])("droits %j", (permissions, expected) => {
    expect(describeMenu(permissions)).toEqual(expected)
  })

  it("le directeur voit toutes les vues", () => {
    expect(getNavItemsByRole("director").find((item) => item.label === "Abonnements parents")?.views?.map((view) => view.label)).toEqual(["Abonnements", "Revenus"])
  })

  it("le garde des routes accepte une vue permise même sans entrée propre, et refuse une vue interdite", () => {
    const viewer = getNavItemsByRole("staff", ["payments.view"])
    expect(isHrefInNav(viewer, FINANCE_PATHS.history)).toBe(true)
    expect(isHrefInNav(viewer, FINANCE_PATHS.recovery)).toBe(true)
    expect(isHrefInNav(viewer, FINANCE_PATHS.entry)).toBe(false)
    const revenueOnly = getNavItemsByRole("staff", ["subscriptions.revenue"])
    expect(isHrefInNav(revenueOnly, "/subscriptions/revenue")).toBe(true)
    expect(isHrefInNav(revenueOnly, "/subscriptions")).toBe(false)
  })

  it("Abonnements ne s'allume pas sur Revenus via la vue Abonnements (adresse exacte)", () => {
    const item = getNavItemsByRole("director").find((entry) => entry.label === "Abonnements parents")!
    expect(isNavItemActive(item, "/subscriptions/revenue", "")).toBe(true)
    expect(isNavItemActive(item, "/subscriptions/abc", "")).toBe(false)
  })
})

describe("onglets Finance : l'année choisie suit le changement d'onglet", () => {
  it("passe l'année dans le paramètre lu par la page visée", () => {
    expect(financeYearSearch("y1")(FINANCE_PATHS.recovery)).toBe("?annee=y1")
    expect(financeYearSearch("y1")(FINANCE_PATHS.dashboard)).toBe("?schoolYearId=y1")
    expect(financeYearSearch("")(FINANCE_PATHS.history)).toBe("")
  })
})
