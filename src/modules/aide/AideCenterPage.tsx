import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { HelpCircle, PlayCircle } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PRESENTATION_PATH } from "@/modules/welcome/welcome.paths"
import { EmptyState, PageLayout } from "@/shared/components"
import { matchesQuery, visibleAidePages } from "@/shared/aide/aide-registry"
import { useAidePages } from "@/shared/aide/useAidePages"
import { useAideViewer } from "@/shared/aide/useAide"
import { TeacherPageBand, useTeacherBand } from "@/shared/components/layout/TeacherBand"
import { cn } from "@/lib/utils"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

export default function AideCenterPage() {
  const studentLabels = useStudentLabels()
  const viewer = useAideViewer()
  const allPages = useAidePages()
  const [query, setQuery] = useState("")

  const groups = useMemo(() => {
    const pages = visibleAidePages(viewer, allPages ?? []).filter((page) => matchesQuery(page, query))
    const byEspace = new Map<string, typeof pages>()
    for (const page of pages) byEspace.set(page.espace, [...(byEspace.get(page.espace) ?? []), page])
    return [...byEspace.entries()]
  }, [viewer, query, allPages])

  // Espace professeur : le titre passe dans le bandeau bleu commun, le reste de la page est identique.
  const { hasShell } = useTeacherBand()
  const body = (
    <>
      {viewer.role === "director" || viewer.role === "staff" || viewer.role === "teacher" ? (
        <Button asChild variant="outline" className="min-h-[48px] w-full sm:w-auto">
          <Link to={PRESENTATION_PATH}>
            <PlayCircle aria-hidden="true" />
            Revoir la présentation
          </Link>
        </Button>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor="aide-centre-recherche">Que voulez-vous faire ?</Label>
        <Input id="aide-centre-recherche" type="search" className={cn("min-h-12 max-w-xl", hasShell && "rounded-field bg-card text-base shadow-none")} placeholder="Ex. paiement, bulletin, emploi du temps" value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>

      {groups.length === 0 ? (
        <EmptyState
          icon={HelpCircle}
          title="Aucune aide trouvée"
          description={query ? `Essayez un autre mot, par exemple « ${studentLabels.singularLower} » ou « absence ».` : "Aucune aide n'est disponible pour votre profil pour le moment."}
        />
      ) : (
        groups.map(([espace, pages]) => (
          <section key={espace} aria-label={espace} className="space-y-3">
            <h2 className={hasShell ? "text-section font-bold" : "text-lg font-semibold"}>{espace}</h2>
            <ul className="grid gap-3 md:grid-cols-2">
              {pages.map((page) => (
                <li key={page.id} className={cn("space-y-2 bg-card p-4", hasShell ? "rounded-card shadow-soft" : "rounded-lg border border-border")}>
                  <h3 className={hasShell ? "text-item font-bold" : "font-medium"}>{page.titre}</h3>
                  <p className="text-sm text-muted-foreground">{page.resume}</p>
                  {page.chemins[0].includes(":") ? (
                    <p className="text-sm text-muted-foreground">
                      {hasShell
                        ? "Cette page s'ouvre depuis une liste ou un dossier. Ouvrez-la, puis choisissez « Aide et support » dans le menu de votre profil."
                        : "Cette page s'ouvre depuis une liste ou un dossier. Ouvrez-la, puis cliquez sur « Aide »."}
                    </p>
                  ) : (
                    <Button asChild variant="outline" className={cn("min-h-12", hasShell && "w-full rounded-button bg-card font-bold shadow-none hover:translate-y-0")}>
                      <Link to={page.chemins[0]}>Ouvrir la page</Link>
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  )

  if (hasShell) {
    return (
      <div className="space-y-5">
        <TeacherPageBand title="Aide" subtitle="Trouvez comment faire, page par page." />
        {body}
      </div>
    )
  }
  return <PageLayout title="Aide" subtitle="Trouvez comment faire, page par page.">{body}</PageLayout>
}
