import { useMemo } from "react"
import { ChevronRight, Search, UserRound, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { formatPersonName } from "@/shared/utils/person-name"
import type { StudentItem } from "@/modules/students/students.api"

import { StudentAvatar, StudentIdentity } from "./parts"

const SKELETON_WIDTHS = ["w-3/5", "w-3/4", "w-2/3", "w-4/5", "w-1/2"]

type Props = {
  students: StudentItem[]
  /** Élèves notés absents à l'appel de ce cours : affichés, mais pas notables. */
  absentIds?: ReadonlySet<string>
  className: string
  loading: boolean
  disabled: boolean
  search: string
  onSearch: (value: string) => void
  onPick: (studentId: string) => void
}

/** Première étape : toucher une ligne choisit l'élève et ouvre le formulaire. */
export function StudentPicker({ students, absentIds, className, loading, disabled, search, onSearch, onPick }: Props) {
  const labels = useStudentLabels()
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("fr")
    if (!query) return students
    return students.filter((student) =>
      `${formatPersonName(student)} ${student.matricule ?? ""}`.toLocaleLowerCase("fr").includes(query))
  }, [search, students])

  return (
    <section aria-labelledby="spontaneous-student" className="space-y-3">
      <h3 id="spontaneous-student" className="text-[1.0625rem] font-bold">{`Choisissez un ${labels.singularLower}`}</h3>
      <div className="relative">
        <Input
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label={`Rechercher un ${labels.singularLower}`}
          placeholder="Nom, prénom ou matricule"
          className="h-[3.25rem] rounded-field bg-card pl-11 pr-12"
          disabled={disabled}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
        {/* Après le champ, avec z-10 : un champ soulevé au focus recouvrirait sinon les icônes. */}
        <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        {search ? (
          <Button type="button" variant="ghost" aria-label="Effacer le texte" className="absolute right-1 top-1/2 z-10 h-11 w-11 -translate-y-1/2 p-0 text-muted-foreground hover:-translate-y-1/2" onClick={() => onSearch("")}>
            <X aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      {loading ? (
        <div role="status" className="divide-y overflow-hidden rounded-card border bg-card">
          <span className="sr-only">Chargement de la classe…</span>
          {SKELETON_WIDTHS.map((width) => (
            <div key={width} aria-hidden="true" className="flex min-h-[4.25rem] items-center gap-3 px-3.5">
              <Skeleton className="h-11 w-11 shrink-0 rounded-full bg-muted" />
              <span className="flex-1 space-y-2">
                <Skeleton className={`h-3 ${width} bg-muted`} />
                <Skeleton className="h-2.5 w-24 bg-muted" />
              </span>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-card border bg-card px-4 py-8 text-center">
          <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-brand-strong">
            <UserRound className="h-6 w-6" />
          </span>
          <p className="text-[1.0625rem] font-bold">{students.length === 0 ? `Aucun ${labels.singularLower} confirmé` : `Aucun ${labels.singularLower} trouvé`}</p>
          <p className="text-sm text-muted-foreground">
            {students.length === 0
              ? `La classe n’a pas encore d’${labels.singularLower} inscrit.`
              : `Aucun ${labels.singularLower} de ${className} ne correspond à « ${search.trim()} ».`}
          </p>
          {students.length > 0 ? (
            <Button type="button" className="h-[3.25rem] rounded-field px-6 font-bold" onClick={() => onSearch("")}>Effacer la recherche</Button>
          ) : null}
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-card border bg-card">
          {filtered.map((student) => {
            const absent = absentIds?.has(student.id) ?? false
            return (
            <li key={student.id}>
              <Button
                type="button"
                variant="ghost"
                disabled={disabled || absent}
                className="h-auto min-h-[4.25rem] w-full justify-start gap-3 rounded-none px-3.5 py-2 hover:translate-y-0 focus-visible:ring-inset focus-visible:ring-offset-0"
                onClick={() => onPick(student.id)}
              >
                <StudentAvatar student={student} />
                <StudentIdentity name={formatPersonName(student)} matricule={student.matricule} />
                {absent
                  ? <span className="shrink-0 text-xs font-bold text-warning-strong">Absent à l’appel</span>
                  : <ChevronRight aria-hidden="true" className="text-muted-foreground" />}
              </Button>
            </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
