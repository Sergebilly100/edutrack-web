import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const monthFormatter = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" })

/** « 2026-10 » → « Octobre 2026 ». */
export const formatMonthLabel = (month: string): string => {
  const [year, monthNumber] = month.split("-").map(Number)
  const label = monthFormatter.format(new Date(Date.UTC(year, monthNumber - 1, 1)))
  return label.charAt(0).toUpperCase() + label.slice(1)
}

type MonthSelectProps = {
  /** Mois proposés (AAAA-MM), déjà limités à l'année scolaire et triés. */
  months: readonly string[]
  /** Mois choisi (AAAA-MM) ; chaîne vide = tous les mois. */
  value: string
  onChange: (month: string) => void
  id?: string
  "aria-label"?: string
  triggerClassName?: string
}

/** Filtre « Tous les mois / Octobre 2026 / … » commun aux listes longues. */
export function MonthSelect({ months, value, onChange, id, "aria-label": ariaLabel, triggerClassName }: MonthSelectProps) {
  // Un mois absent de la liste (année changée) équivaut à « Tous les mois ».
  const active = months.includes(value) ? value : "all"
  return (
    <Select value={active} onValueChange={(next) => onChange(next === "all" ? "" : next)} disabled={months.length === 0}>
      <SelectTrigger id={id} aria-label={ariaLabel} className={triggerClassName}><SelectValue placeholder="Tous les mois" /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Tous les mois</SelectItem>
        {months.map((month) => <SelectItem key={month} value={month}>{formatMonthLabel(month)}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}
