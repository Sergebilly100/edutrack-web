import type { CataloguePermission } from "../settings.api"

/** Résumé lisible des droits accordés ; la matrice juste en dessous sert à les modifier. */
export function GrantedPermissions({ selected, catalogue }: { selected: readonly string[]; catalogue: readonly CataloguePermission[] }) {
  const granted = catalogue.filter((entry) => entry.available && selected.includes(entry.key))
  const domains = new Map<string, string[]>()
  for (const entry of granted) domains.set(entry.domainLabel, [...(domains.get(entry.domainLabel) ?? []), entry.label])
  return (
    <section className="space-y-2 rounded-lg border border-border bg-muted/30 p-4" aria-label="Droits accordés à ce poste">
      <h3 className="text-sm font-semibold">Droits accordés à ce poste</h3>
      {granted.length === 0 ? <p className="text-sm text-muted-foreground">Aucun droit pour le moment : choisissez-les ci-dessous.</p> : (
        <dl className="space-y-1 text-sm">
          {[...domains].map(([domain, labels]) => (
            <div key={domain}><dt className="inline font-medium">{domain} : </dt><dd className="inline text-muted-foreground">{labels.join(", ")}</dd></div>
          ))}
        </dl>
      )}
    </section>
  )
}
