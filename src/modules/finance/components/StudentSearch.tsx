import { formatPersonName } from "@/shared/utils/person-name"
import { useEffect, useId, useRef, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { Check, Search, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { listCashierCandidates, listFinancialProfiles, type StudentItem } from "@/modules/students/students.api"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

type StudentSearchProps = {
  schoolYearId: string
  includeBlockedReEnrollments?: boolean
  /** Ajoute les élèves dont l'inscription attend la caisse (remise / échéancier accordés avant le paiement). */
  includePendingEnrollments?: boolean
  value: StudentItem | null
  onChange: (student: StudentItem | null) => void
  inputRef?: React.Ref<HTMLInputElement>
  disabled?: boolean
  placeholder?: string
  /** Nom accessible du champ quand une étiquette visible le précède (sinon : le texte d'exemple). */
  ariaLabel?: string
  compact?: boolean
  /** Élève choisi (ou Entrée sur un élève déjà choisi) : la saisie passe au champ suivant. */
  onSelected?: (student: StudentItem) => void
}

const studentLabel = (student: StudentItem): string =>
  `${formatPersonName({ lastName: student.lastName, firstName: student.firstName })}${student.matricule ? ` · ${student.matricule}` : ""}`

export function StudentSearch({
  schoolYearId,
  includeBlockedReEnrollments = false,
  includePendingEnrollments = false,
  value,
  onChange,
  inputRef,
  disabled,
  placeholder = "Nom ou matricule",
  ariaLabel,
  compact = false,
  onSelected,
}: StudentSearchProps) {
  const studentLabels = useStudentLabels()
  const listId = useId()
  const wrapperRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState(value ? studentLabel(value) : "")
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const normalizedQuery = query.trim().replace(/\s+/g, " ")
  const searchQuery = useQuery({
    queryKey: ["finance", "student-search", schoolYearId, includeBlockedReEnrollments, includePendingEnrollments, normalizedQuery],
    queryFn: () => includeBlockedReEnrollments
      ? listCashierCandidates({ schoolYearId, search: normalizedQuery, limit: 8, isActive: true })
      : listFinancialProfiles({ schoolYearId, search: normalizedQuery, limit: 8, isActive: true, ...(includePendingEnrollments ? { includePendingEnrollments: true } : {}) }),
    enabled: Boolean(schoolYearId) && open && normalizedQuery.length >= 2 && !value,
    staleTime: 30_000,
    // Frappe en cours : les suggestions précédentes restent (atténuées) au lieu de disparaître à chaque lettre.
    placeholderData: keepPreviousData,
  })
  const students = searchQuery.data?.data ?? []
  // Les suggestions affichées sont celles d'un texte précédent : elles ne se valident pas à l'aveugle (touche Entrée).
  const suggestionsStale = searchQuery.isPlaceholderData

  useEffect(() => {
    if (value) setQuery(studentLabel(value))
  }, [value])

  const choose = (student: StudentItem) => {
    onChange(student)
    setQuery(studentLabel(student))
    setOpen(false)
    setActiveIndex(0)
    onSelected?.(student)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div ref={wrapperRef} className="relative">
      <Search className={cn("pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-muted-foreground", compact ? "h-3.5 w-3.5" : "h-4 w-4")} />
      <Input
        ref={inputRef}
        role="combobox"
        aria-label={ariaLabel ?? placeholder}
        aria-autocomplete="list"
        aria-controls={listId}
        aria-expanded={open}
        aria-activedescendant={open && students[activeIndex] ? `${listId}-${students[activeIndex].id}` : undefined}
        className={cn("pr-10", compact ? "h-10 pl-8 text-sm" : "min-h-10 pl-9")}
        value={query}
        disabled={disabled}
        placeholder={placeholder}
        onFocus={() => setOpen(!value && normalizedQuery.length >= 2)}
        onChange={(event) => {
          setQuery(event.target.value)
          if (value) onChange(null)
          setOpen(event.target.value.trim().length >= 2)
          setActiveIndex(0)
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && students.length > 0) {
            event.preventDefault()
            setOpen(true)
            setActiveIndex((current) => Math.min(current + 1, students.length - 1))
          } else if (event.key === "ArrowUp" && students.length > 0) {
            event.preventDefault()
            setActiveIndex((current) => Math.max(current - 1, 0))
          } else if (event.key === "Enter" && open && students[activeIndex] && !suggestionsStale) {
            event.preventDefault()
            choose(students[activeIndex])
          } else if (event.key === "Enter" && value) {
            event.preventDefault()
            onSelected?.(value)
          } else if (event.key === "Escape") {
            setOpen(false)
          }
        }}
      />
      {value ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn("absolute right-0 top-1/2 -translate-y-1/2", compact ? "h-10 w-10" : "h-12 w-12")}
          aria-label={`Effacer l’${studentLabels.singularLower} sélectionné`}
          // Hors de l'ordre de tabulation : Tab va directement de l'élève au montant
          // (modifier le texte du champ efface aussi l'élève choisi).
          tabIndex={-1}
          onClick={() => {
            onChange(null)
            setQuery("")
          }}
        >
          <X className="h-4 w-4" />
        </Button>
      ) : null}
        </div>
      </PopoverAnchor>
      {open ? (
        <PopoverContent
          id={listId}
          role="listbox"
          align="start"
          side="bottom"
          className="max-h-64 min-w-[var(--radix-popper-anchor-width)] overflow-y-auto"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          {searchQuery.isFetching ? <p className="px-3 py-2 text-sm text-muted-foreground">Recherche…</p> : null}
          {!searchQuery.isFetching && normalizedQuery.length >= 2 && students.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">{includeBlockedReEnrollments ? "Aucun inscrit confirmé ni dossier bloqué pour impayé trouvé." : includePendingEnrollments ? "Aucun inscrit confirmé ni inscription en attente de caisse trouvé pour cette année." : "Aucun inscrit confirmé trouvé pour cette année."}</p>
          ) : null}
          <div className={busyZoneClass(suggestionsStale)} aria-busy={suggestionsStale}>
          {students.map((student, index) => (
            <Button
              key={student.id}
              id={`${listId}-${student.id}`}
              type="button"
              variant="ghost"
              role="option"
              aria-selected={index === activeIndex}
              className={cn(
                "h-auto min-h-12 w-full justify-start gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors",
                index === activeIndex ? "bg-accent text-accent-foreground" : "hover:bg-accent/70",
              )}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => choose(student)}
            >
              <Check className={cn("h-4 w-4 shrink-0", index === activeIndex ? "opacity-100" : "opacity-0")} />
              <span className="min-w-0">
                <span className="block truncate font-medium">{formatPersonName({ lastName: student.lastName, firstName: student.firstName })}</span>
                <span className="block truncate text-xs text-muted-foreground">{student.className}{student.matricule ? ` · ${student.matricule}` : ""}</span>
                {student.pendingEnrollment ? <span className="block text-xs font-medium text-amber-700">Inscription en attente de caisse</span> : null}
                {student.blockedReEnrollment ? <span className="block text-xs font-medium text-amber-700">Réinscription bloquée · dette {student.paymentSchoolYearLabel}</span> : null}
              </span>
            </Button>
          ))}
          </div>
        </PopoverContent>
      ) : null}
    </Popover>
  )
}
