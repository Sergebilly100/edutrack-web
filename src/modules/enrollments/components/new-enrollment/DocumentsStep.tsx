import { useRef } from "react"
import type { UseQueryResult } from "@tanstack/react-query"
import { Camera, Check, CheckCircle2, CircleAlert, Eye, FileText, Loader2, RotateCcw } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { formatFileSize } from "@/modules/lesson-log/lesson-log.logic"
import { userMessageOf } from "@/shared/api/api-error"
import { FieldError } from "@/shared/components/form-screen/field-styles"
import { FormCard } from "@/shared/components/form-screen/FormCard"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { getStudentDocumentDownloadUrl, type StudentDocument } from "../../enrollments.api"
import { countMissingMandatoryDocuments } from "../../enrollments.helpers"
import type { useDocumentUpload } from "../../useDocumentUpload"

type Uploads = ReturnType<typeof useDocumentUpload>

/** Formats et taille acceptés par l'API (`ALLOWED_DOCUMENT_MIME`, 10 Mo). */
const FORMATS_HELP = "JPEG, PNG, WebP ou PDF lisible, 10 Mo maximum."

const pill = "inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-xs font-bold"

export const missingPiecesLabel = (count: number): string => {
  const plural = count > 1 ? "s" : ""
  return `${count} pièce${plural} obligatoire${plural} manquante${plural}`
}

type Renewal = { onRenew: (document: StudentDocument) => void; pending: boolean }

function DocumentRow({ document, uploads, canEdit, isOnline, renewal }: { document: StudentDocument; uploads: Uploads; canEdit: boolean; isOnline: boolean; renewal?: Renewal }) {
  const { toast } = useToast()
  const input = useRef<HTMLInputElement>(null)
  const row = uploads.rows[document.id]
  const sent = uploads.sent[document.id]
  const archived = document.isActive === false
  const received = document.status === "provided"
  const renew = document.status === "to_renew"
  const editable = canEdit && !archived

  const view = async () => {
    try {
      window.open(await getStudentDocumentDownloadUrl(document.id), "_blank", "noopener,noreferrer")
    } catch (error) {
      toast({ title: "Ouverture impossible", description: userMessageOf(error, "L’opération a échoué."), variant: "destructive" })
    }
  }

  return (
    <li
      aria-label={document.documentTypeName}
      data-status={document.status}
      className={cn(
        "flex flex-col gap-4 rounded-md border p-4 sm:flex-row sm:flex-wrap sm:items-center sm:p-5",
        received ? "border-success-border bg-success-tint" : "border-dashed border-input bg-muted/40",
      )}
    >
      <div className="flex min-w-0 flex-1 basis-60 items-start gap-4 sm:items-center">
        <span aria-hidden="true" className={cn("flex h-14 w-14 shrink-0 items-center justify-center rounded-md", received ? "bg-success-soft text-success-soft-foreground" : "bg-warning-soft text-warning-strong")}>
          <FileText className="h-6 w-6" />
        </span>
        <div className="min-w-0 space-y-1.5">
          <p className="break-words text-base font-semibold">{document.documentTypeName}</p>
          <div className="flex flex-wrap gap-2">
            <span className={cn(pill, "border border-input bg-card text-neutral-strong")}>{archived ? "Archivée" : document.isMandatory ? "Obligatoire" : "Facultatif"}</span>
            {received
              ? <span className={cn(pill, "bg-success-soft text-success-soft-foreground")}><Check aria-hidden="true" className="h-3.5 w-3.5" />Reçue</span>
              : <span className={cn(pill, "bg-warning-soft text-warning-strong")}>{renew ? "À renouveler" : "Manquante"}</span>}
          </div>
          {row?.pending
            ? <p role="status" className="flex items-center gap-1.5 text-[0.8125rem] font-medium"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />Envoi en cours…</p>
            : received
              ? <p className="break-all text-[0.8125rem] text-muted-foreground">{sent ? `${sent.name} · ${formatFileSize(sent.size)}` : document.providedAt ? `Ajoutée le ${new Date(document.providedAt).toLocaleDateString("fr-FR")}` : "Pièce enregistrée"}</p>
              : editable ? <p className="text-[0.8125rem] text-muted-foreground">{FORMATS_HELP}</p> : null}
          {row?.error ? <FieldError>{row.error}</FieldError> : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {editable && row?.error ? (
          <Button type="button" variant="outline" className="min-h-12 rounded-field font-bold" disabled={!isOnline} onClick={() => uploads.upload(document, row.file)}>
            <RotateCcw aria-hidden="true" className="h-4 w-4" />Réessayer
          </Button>
        ) : null}
        {editable ? (
          <>
            <input
              ref={input}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              type="file"
              accept="image/*,application/pdf"
              capture="environment"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) uploads.upload(document, file)
                event.target.value = ""
              }}
            />
            <Button type="button" variant={received ? "outline" : "default"} className={cn("min-h-12 flex-1 rounded-md px-5 sm:flex-none", received && "bg-card")} disabled={row?.pending || !isOnline} onClick={() => input.current?.click()}>
              {row?.pending ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : received ? null : <Camera aria-hidden="true" className="h-4 w-4" />}
              {received ? "Remplacer" : "Photo ou fichier"}
            </Button>
          </>
        ) : null}
        {received || document.r2Key || document.fileUrl ? (
          <Button type="button" variant="outline" size="icon" className="h-12 w-12 shrink-0 rounded-md bg-card" aria-label={`Voir le document : ${document.documentTypeName}`} onClick={() => void view()}>
            <Eye aria-hidden="true" className="h-5 w-5" />
          </Button>
        ) : null}
        {renewal && editable && received ? (
          <Button type="button" variant="ghost" className="min-h-12 rounded-md font-bold" disabled={renewal.pending || !isOnline} onClick={() => renewal.onRenew(document)}>
            À renouveler
          </Button>
        ) : null}
      </div>
    </li>
  )
}

export function RequiredDocumentsCard({ query, uploads, canEdit, isOnline, renewal }: {
  query: UseQueryResult<StudentDocument[]>
  uploads: Uploads
  canEdit: boolean
  isOnline: boolean
  /** Absent à la création du dossier : on ne renouvelle qu'une pièce d'un dossier déjà suivi. */
  renewal?: Renewal
}) {
  const documents = query.data
  const missing = countMissingMandatoryDocuments(documents ?? [])
  return (
    <FormCard titleId="required-documents-title" title="Documents requis" bodyClassName="space-y-4" data-tour="enrollment-new-documents">
      {query.isLoading || (query.isPending && !documents) ? (
        <div role="status" aria-label="Chargement des documents" className="space-y-4"><Skeleton className="h-28 rounded-card" /><Skeleton className="h-20 rounded-card" /></div>
      ) : !documents ? (
        <QueryErrorState message="Impossible de charger les documents du dossier." onRetry={() => void query.refetch()} isRetrying={query.isFetching} />
      ) : (
        <>
          {documents.length ? <ul className="space-y-3">{documents.map((document) => <DocumentRow key={document.id} document={document} uploads={uploads} canEdit={canEdit} isOnline={isOnline} renewal={renewal} />)}</ul> : null}
          <div role="status" data-complete={missing === 0} className={cn("flex items-start gap-3 rounded-md border p-4", missing ? "border-warning-border bg-warning-tint text-warning-strong" : "border-success-border bg-success-tint text-success-soft-foreground")}>
            {missing ? <CircleAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" /> : <CheckCircle2 aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />}
            <div>
              <p className="text-sm font-extrabold">{missing ? missingPiecesLabel(missing) : documents.length ? "Toutes les pièces obligatoires sont reçues" : "Aucune pièce n’est requise pour ce niveau."}</p>
              <p className="text-[0.8125rem]">État calculé à partir des pièces actuellement enregistrées.</p>
            </div>
          </div>
        </>
      )}
    </FormCard>
  )
}
