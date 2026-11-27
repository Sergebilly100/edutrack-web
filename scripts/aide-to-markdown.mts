/**
 * Génère les guides « écran par écran » à partir de l'aide intégrée à l'application (src/shared/aide/aide-pages.ts).
 * Source unique : ce que l'utilisateur lit dans l'application et dans la documentation est identique.
 *
 * Usage (depuis edutrack-web) : npx tsx scripts/aide-to-markdown.mts [dossier de sortie, défaut ../docs/guides]
 * Écrit : ecran-par-ecran-direction.md, ecran-par-ecran-professeur.md, ecran-par-ecran-parent.md
 */
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"

const { AIDE_PAGES } = await import("../src/shared/aide/aide-pages")

type Page = (typeof AIDE_PAGES)[number]
const outDir = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "../../docs/guides"))
mkdirSync(outDir, { recursive: true })
const today = new Date().toISOString().slice(0, 10)

const render = (title: string, intro: string, pages: Page[], order: string[]): string => {
  const rank = (espace: string) => (order.includes(espace) ? order.indexOf(espace) : order.length)
  const sorted = [...pages].sort((a, b) => rank(a.espace) - rank(b.espace))
  let md = `# ${title}\n\n> **Document généré** le ${today} par \`edutrack-web/scripts/aide-to-markdown.mts\` à partir de l'aide intégrée à l'application. Ne pas modifier à la main : corriger le texte d'aide dans le code (\`*.aide.ts\`) puis relancer le script.\n\n${intro}\n`
  let current = ""
  for (const page of sorted) {
    if (page.espace !== current) {
      current = page.espace
      md += `\n---\n\n# ${current}\n`
    }
    md += `\n## ${page.titre}\n\n${page.resume}\n`
    if (page.requires?.length) md += `\n*Droit nécessaire pour voir cette page : ${page.requires.map((key: string) => `\`${key}\``).join(" ou ")}.*\n`
    if (page.prerequis?.length) md += `\n**Avant de commencer**\n\n${page.prerequis.map((item: string) => `- ${item}`).join("\n")}\n`
    for (const task of page.taches) {
      md += `\n### ${task.titre}\n\n`
      if (task.requires?.length) md += `*Droit nécessaire : ${task.requires.map((key: string) => `\`${key}\``).join(" ou ")}.*\n\n`
      md += `${task.etapes.map((step: string, index: number) => `${index + 1}. ${step}`).join("\n")}\n`
    }
    if (page.bonASavoir.length) md += `\n**À savoir**\n\n${page.bonASavoir.map((item: string) => `- ${item}`).join("\n")}\n`
  }
  return md
}

const forRole = (role: string) => AIDE_PAGES.filter((page) => (page.roles ?? []).includes(role as never))

writeFileSync(
  path.join(outDir, "ecran-par-ecran-direction.md"),
  render(
    "Écran par écran : directeur et personnel de l'école",
    "Chaque page de l'application est décrite avec ses tâches courantes. Le directeur voit tout ; le personnel ne voit que les pages dont il a le droit (voir [catalogue des droits](../technique/permissions.md)). Pour une vue par métier plutôt que par page, lire le [guide du directeur](directeur.md) et le [guide du personnel](personnel.md).",
    forRole("director"),
    ["Pilotage", "Vie scolaire", "Gestion de l'école", "Finance", "Académique", "Configuration", "Mon compte"]
  )
)
writeFileSync(
  path.join(outDir, "ecran-par-ecran-professeur.md"),
  render(
    "Écran par écran : espace professeur",
    "L'espace professeur est une application installable sur téléphone, qui fonctionne sans réseau pour le pointage. Voir aussi le [guide du professeur](professeur.md).",
    forRole("teacher"),
    ["Espace professeur", "Mon compte"]
  )
)
writeFileSync(
  path.join(outDir, "ecran-par-ecran-parent.md"),
  render(
    "Écran par écran : portail parent",
    "Le portail parent montre à chaque famille la situation de ses enfants. Voir aussi le [guide du parent](parent.md).",
    forRole("parent"),
    ["Portail parent"]
  )
)
console.log(`direction ${forRole("director").length} pages, professeur ${forRole("teacher").length}, parent ${forRole("parent").length}`)
