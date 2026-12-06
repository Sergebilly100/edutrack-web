import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Card } from "@/components/ui/card"
import { StateDot, type DotState } from "@/shared/components/form-screen/StateDot"
import { getInitials } from "@/shared/utils/avatar"
import type { StudentDocument } from "../../enrollments.api"
import { countMissingMandatoryDocuments } from "../../enrollments.helpers"
import { joinInFrench, missingRequiredFields, REQUIRED_FIELDS, type FieldErrors, type SectionState } from "./enrollment-form.helpers"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

type Row = { key?: string; title: string } & SectionState

const Rows = ({ rows }: { rows: Row[] }) => (
  <ul className="space-y-4">
    {rows.map((row) => (
      <li key={row.key ?? row.title} className="flex items-start gap-3">
        <StateDot state={row.state} className="mt-0.5 h-6 w-6" />
        <span className="min-w-0">
          <span className="block text-sm font-bold">{row.title}</span>
          <span className="block break-words text-[0.8125rem] text-muted-foreground">{row.detail}</span>
          <span className="sr-only">{row.state === "done" ? "Complet" : row.state === "warning" ? "À compléter" : "En attente"}</span>
        </span>
      </li>
    ))}
  </ul>
)

export function FormRecap({ identityTitle, sections, errors }: {
  identityTitle: string
  sections: { identity: SectionState; assignment: SectionState; parent: SectionState }
  errors: FieldErrors
}) {
  const missing = missingRequiredFields(errors)
  return (
    <div className="space-y-4" aria-live="polite">
      <Card className="rounded-md p-6 shadow-card">
        <Rows rows={[
          { title: identityTitle, ...sections.identity },
          { title: "Affectation", ...sections.assignment },
          { title: "Contact parent", ...sections.parent },
          { title: "Documents", state: "idle", detail: "Étape suivante" },
        ]} />
      </Card>
      <div className="rounded-md border border-primary/30 bg-info-tint p-5">
        <p className="font-extrabold text-brand-strong">{REQUIRED_FIELDS.length - missing.length} / {REQUIRED_FIELDS.length} champs obligatoires</p>
        <p className="mt-1 text-[0.8125rem] text-muted-foreground">
          {missing.length ? `Il reste ${joinInFrench(missing.map((field) => field.withArticle))}.` : "Tous les champs obligatoires sont renseignés."}
        </p>
      </div>
    </div>
  )
}

export function DossierRecap({ name, context, documents }: {
  name: string
  context: string
  documents: { state: DotState; detail: string }
}) {
  const studentLabels = useStudentLabels()
  return (
    <div className="space-y-4">
      <Card className="rounded-md p-6 shadow-md" aria-live="polite">
        <div className="mb-5 flex items-center gap-4 border-b pb-5">
          <Avatar className="h-14 w-14" aria-hidden="true">
            <AvatarFallback className="bg-brand-soft text-lg font-extrabold text-brand-strong">{getInitials(name || "?")}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="line-clamp-2 break-words text-lg font-semibold leading-tight" title={name}>{name}</p>
            <p className="truncate text-[0.8125rem] text-muted-foreground" title={context}>{context}</p>
          </div>
        </div>
        <Rows rows={[
          { title: `${studentLabels.singular} et classe`, state: "done", detail: "Informations enregistrées" },
          { title: "Documents", ...documents },
        ]} />
      </Card>
      <Card className="rounded-md p-6 shadow-md">
        <h2 className="text-[1.0625rem] font-semibold">Et ensuite ?</h2>
        <ol className="mt-4 space-y-4">
          {[
            "Terminer le dossier : les pièces sont vérifiées automatiquement.",
            "Depuis la liste des inscriptions, le bouton « Caisse » enregistre le paiement.",
          ].map((text, index) => (
            <li key={text} className="flex items-start gap-3 text-sm">
              <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-extrabold text-brand-strong">{index + 1}</span>
              <span>{text}</span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  )
}

export function DocumentsRecap({ documents }: { documents: StudentDocument[] }) {
  const tracked = documents.filter((document) => document.isActive !== false)
  const mandatory = tracked.filter((document) => document.isMandatory)
  const received = mandatory.length - countMissingMandatoryDocuments(documents)
  const plural = mandatory.length > 1 ? "s" : ""
  return (
    <div className="space-y-4" aria-live="polite">
      {tracked.length ? (
        <Card className="rounded-md p-6 shadow-card">
          <h2 className="mb-4 text-[1.0625rem] font-semibold">Suivi des pièces</h2>
          <Rows rows={tracked.map((document) => ({
            key: document.id,
            title: document.documentTypeName,
            state: document.status === "provided" ? "done" as const : document.isMandatory ? "warning" as const : "idle" as const,
            detail: document.status === "provided" ? "Reçue" : document.status === "to_renew" ? "À renouveler" : document.isMandatory ? "Manquante" : "Facultative, non reçue",
          }))} />
        </Card>
      ) : null}
      <div className="rounded-md border border-primary/30 bg-info-tint p-5">
        <p className="font-extrabold text-brand-strong">{mandatory.length ? `${received} / ${mandatory.length} pièce${plural} obligatoire${plural} reçue${received > 1 ? "s" : ""}` : "Aucune pièce obligatoire"}</p>
        <p className="mt-1 text-[0.8125rem] text-muted-foreground">{received < mandatory.length ? "Le dossier reste incomplet." : "Le dossier documentaire est complet."}</p>
      </div>
    </div>
  )
}
