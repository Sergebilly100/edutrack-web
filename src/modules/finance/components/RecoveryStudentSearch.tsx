import { useEffect, useRef, useState } from "react"
import { useInfiniteQuery } from "@tanstack/react-query"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { keepPreviousWithin } from "@/shared/lib/query-placeholder"
import { Search, Users, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyState } from "@/shared/components/EmptyState"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { useDebounce } from "@/shared/hooks/useDebounce"
import type { StudentLabels } from "@/shared/hooks/useStudentLabel"
import { studentNoun, studentPlural } from "@/shared/utils/student-label"
import { searchRecoveryStudents } from "../finance.api"
import { FINANCE_PATHS } from "../finance.routes"
import { StudentRow } from "./RecoveryStudentsDialog"

const PAGE_LIMIT = 20
/** Longueur minimale du terme (même règle que l'API) : en dessous, rien n'est interrogé. */
export const RECOVERY_SEARCH_MIN_LENGTH = 2

type Props = {
  schoolYearId: string
  /** Niveau et classe choisis dans les filtres de la page : la recherche s'y limite. */
  levelId?: string
  classId?: string
  labels: StudentLabels
  /** Droit d'ouvrir le dossier financier d'un élève (payments.view). */
  canOpenStudent: boolean
}

/** Recherche d'un élève (nom ou matricule) dans tout le recouvrement, sans passer par niveau puis classe. */
export function RecoveryStudentSearch({ schoolYearId, levelId, classId, labels, canOpenStudent }: Props) {
  const [input, setInput] = useState("")
  // Les résultats flottent au-dessus de la page : ils se referment sur Échap ou dès qu'on sort de la recherche.
  const [open, setOpen] = useState(false)
  const sectionRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => { if (!sectionRef.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener("pointerdown", closeOutside)
    return () => document.removeEventListener("pointerdown", closeOutside)
  }, [open])
  const term = useDebounce(input.trim(), 300)
  // Les résultats disparaissent dès que le champ est vidé (sans attendre la pause du terme).
  const active = term.length >= RECOVERY_SEARCH_MIN_LENGTH && input.trim().length >= RECOVERY_SEARCH_MIN_LENGTH
  const query = useInfiniteQuery({
    queryKey: ["finance", "recovery", "student-search", schoolYearId, levelId ?? "", classId ?? "", term],
    queryFn: ({ pageParam }) => searchRecoveryStudents({ schoolYearId, search: term, levelId, classId, page: pageParam, limit: PAGE_LIMIT }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.pagination.page < last.pagination.totalPages ? last.pagination.page + 1 : undefined),
    enabled: Boolean(schoolYearId) && active,
    // Frappe ou filtre : on garde les résultats précédents (atténués). Autre année : on recharge.
    placeholderData: keepPreviousWithin((key) => key[3] === schoolYearId),
  })
  const students = query.data?.pages.flatMap((page) => page.students) ?? []
  const total = query.data?.pages[0]?.pagination.total ?? 0
  const noun = studentNoun(labels, 1)
  const hrefFor = (id: string) => (canOpenStudent ? `${FINANCE_PATHS.historyDetail(id)}?schoolYearId=${encodeURIComponent(schoolYearId)}` : null)

  return (
    <section
      ref={sectionRef}
      aria-label={`Rechercher un ${noun}`}
      data-tour="finance-recovery-search"
      className="relative w-full sm:min-w-[20rem] sm:flex-1"
      onKeyDown={(event) => { if (event.key === "Escape") setOpen(false) }}
      onBlur={(event) => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false) }}
    >
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="min-h-10 pl-9 pr-12"
          value={input}
          onChange={(event) => { setInput(event.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          placeholder={`Rechercher un ${noun} par nom ou matricule`}
          aria-label={`Rechercher un ${noun} dans le recouvrement`}
        />
        {input ? (
          <Button type="button" size="icon" variant="ghost" className="absolute inset-y-0 right-1 my-auto h-10 w-10" aria-label="Effacer la recherche" onClick={() => setInput("")}>
            <X className="h-4 w-4" />
          </Button>
        ) : null}
      </div>
      {open && input.trim().length > 0 ? (
        <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-[min(26rem,60dvh)] space-y-2 overflow-y-auto rounded-md border bg-popover p-3 text-popover-foreground shadow-lg">
          {!active ? (
            <p className="text-sm text-muted-foreground">Saisissez au moins {RECOVERY_SEARCH_MIN_LENGTH} caractères.</p>
          ) : null}
          {active && query.isLoading ? (
            <div aria-label="Recherche en cours" className="space-y-2">{Array.from({ length: 3 }).map((_, index) => <Skeleton key={index} className="h-14 w-full" />)}</div>
          ) : null}
          {active && query.isError ? <QueryErrorState message="Impossible de lancer la recherche." onRetry={() => void query.refetch()} /> : null}
          {active && !query.isLoading && !query.isError && students.length === 0 ? (
            <EmptyState icon={Users} title={`Aucun ${noun} trouvé`} message={`Aucun ${noun} ne correspond à « ${term} » avec les filtres choisis.`} classNameRendu="py-6" />
          ) : null}
          {active && students.length > 0 ? (
            <div className={busyZoneClass(query.isPlaceholderData)} aria-busy={query.isPlaceholderData}>
              <p className="mb-1 text-sm text-muted-foreground" role="status">{total} résultat{total > 1 ? "s" : ""}</p>
              <ul aria-label={`Résultats : ${studentPlural(labels)}`}>
                {students.map((student) => (
                  <StudentRow key={student.studentId} student={student} href={hrefFor(student.studentId)} detail={`${student.className} (${student.levelName})`} />
                ))}
              </ul>
              {query.hasNextPage ? (
                <Button type="button" variant="link" className="min-h-10 px-0" onClick={() => void query.fetchNextPage()} disabled={query.isFetchingNextPage}>
                  Afficher les résultats suivants
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
