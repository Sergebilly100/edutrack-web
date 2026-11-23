import { CalendarRange } from "lucide-react"

import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

type ConsoleYearSelectProps = {
  years: Array<{ key: string; label: string }>
  value: string | undefined
  onChange: (key: string) => void
  currentKey?: string
}

/** Sélecteur d'année plateforme (septembre → août) des écrans de la console super admin. */
export default function ConsoleYearSelect({ years, value, onChange, currentKey }: ConsoleYearSelectProps) {
  if (years.length === 0 || !value) return null
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
      <Label htmlFor="console-school-year" className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <CalendarRange className="h-4 w-4" aria-hidden="true" />
        Année scolaire
      </Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id="console-school-year" className="min-h-12 w-full sm:w-52" aria-label="Année scolaire">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {years.map((year) => (
            <SelectItem key={year.key} value={year.key}>
              {year.label}{year.key === currentKey ? " (en cours)" : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
