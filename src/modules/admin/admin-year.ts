/**
 * Console super admin : année plateforme (1er septembre → 31 août) et écart avec l'année N-1.
 * L'année choisie vit dans l'URL (`?annee=2025-2026`) : elle se partage entre le tableau de bord,
 * Revenus écoles et Revenus SMS, et survit au rechargement.
 */
import { useQuery } from "@tanstack/react-query"
import { useSearchParams } from "react-router-dom"

import { getConsoleSchoolYears } from "@/modules/admin/admin.api"

export const CONSOLE_YEAR_PARAM = "annee"

/**
 * Années proposées et année choisie. Tant que la liste n'est pas chargée, `schoolYear` est
 * indéfini ; si elle échoue, les écrans se chargent sur l'année en cours (sans paramètre).
 */
export const useConsoleSchoolYear = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const yearsQuery = useQuery({ queryKey: ["admin", "school-years"], queryFn: getConsoleSchoolYears })
  const requested = searchParams.get(CONSOLE_YEAR_PARAM)
  const years = yearsQuery.data?.years ?? []
  const schoolYear = years.some((year) => year.key === requested) ? requested! : yearsQuery.data?.currentKey
  return {
    years,
    schoolYear,
    isCurrentYear: !yearsQuery.data || schoolYear === yearsQuery.data.currentKey,
    /** Les requêtes de l'écran peuvent partir (année connue, ou liste indisponible). */
    ready: Boolean(schoolYear) || yearsQuery.isError,
    setSchoolYear: (key: string) => {
      const next = new URLSearchParams(searchParams)
      next.set(CONSOLE_YEAR_PARAM, key)
      setSearchParams(next, { replace: true })
    },
  }
}

/**
 * Écart en % avec N-1 pour `StatCard.trend`. Sans base N-1 (0), pas de pourcentage : l'écran
 * affiche la valeur N-1 en sous-titre.
 */
export const yearOverYearTrend = (current: number, previous: number | undefined, previousLabel: string) => {
  if (previous === undefined || previous === 0) return undefined
  return { value: Math.round(((current - previous) / previous) * 100), label: `vs ${previousLabel}` }
}

export const monthLabel = (month: string) => {
  const [year, monthNumber] = month.split("-").map(Number)
  return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year!, (monthNumber ?? 1) - 1, 1))
  )
}

/** Mois `AAAA-MM` de l'année plateforme `2025-2026`, de septembre à août. */
export const platformYearMonths = (schoolYear: string): string[] => {
  const startYear = Number(schoolYear.slice(0, 4))
  return Array.from({ length: 12 }, (_, index) => {
    const monthIndex = 8 + index
    return `${startYear + Math.floor(monthIndex / 12)}-${String((monthIndex % 12) + 1).padStart(2, "0")}`
  })
}
