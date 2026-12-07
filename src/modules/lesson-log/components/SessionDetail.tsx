import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Archive, Check, CircleAlert, Download, Eye, FileText, History, MessageSquareText, Send, ShieldCheck } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { ConfirmActionDialog } from "@/shared/components/ConfirmActionDialog"
import { EmptyState } from "@/shared/components/EmptyState"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { Spinner } from "@/shared/components/Spinner"
import { errorMessageOf } from "../lesson-log-errors"
import {
  archiveLessonLogEntry,
  downloadAsStaff,
  fetchLessonLogDetail,
  fetchReminderHistory,
  publishLessonLogEntries,
  requestLessonLogCorrection,
  type LessonLogAttachment,
  type LessonSpontaneousGrade,
  type SessionKey,
} from "../lesson-log.api"
import {
  HOMEWORK_TYPE_LABEL,
  directionBadge,
  fileKindLabel,
  formatFileSize,
  formatLongDate,
  formatShortDate,
  openSignedDownload,
  sessionSteps,
  spontaneousGradeLabel,
} from "../lesson-log.logic"
import { LessonLogStatusPill } from "./LessonLogStatusPill"

const dateTime = (value: string | null) => value
  ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" }).format(new Date(value)).replace(",", " à")
  : ""
const timeOf = (value: string | null) => value
  ? new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" }).format(new Date(value))
  : null

const HISTORY_LABEL: Record<string, string> = {
  draft_saved: "Brouillon enregistré",
  submitted: "Envoyée pour validation",
  published_automatically: "Publiée automatiquement",
  validated_and_published: "Validée et publiée",
  revalidated: "Modification validée",
  correction_requested: "Correction demandée",
  modified_after_publication: "Modifiée après publication",
  attachment_added: "Pièce jointe ajoutée",
  attachment_removed: "Pièce jointe retirée",
  archived: "Archivée",
}

type SessionDetailProps = {
  sessionKey: SessionKey
  can: { validate: boolean; remind: boolean }
  onRemind: () => void
  onChanged: () => void
}

const STEP_COLUMNS: Record<number, string> = { 3: "grid-cols-3", 4: "grid-cols-4" }

function Stepper({ steps }: { steps: Array<{ label: string; done: boolean }> }) {
  return (
    <ol className={cn("grid gap-2", STEP_COLUMNS[steps.length] ?? "grid-cols-4")} aria-label="Avancement de la séance">
      {steps.map((step) => (
        <li key={step.label} className="space-y-2">
          <span aria-hidden="true" className={cn("block h-1.5 rounded-full", step.done ? "bg-primary" : "bg-muted")} />
          <span className={cn("flex items-center gap-1 text-xs sm:text-sm", step.done ? "font-semibold text-foreground" : "text-muted-foreground")}>
            {step.done ? <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
            <span className="truncate">{step.label}</span>
            <span className="sr-only">{step.done ? " : fait" : " : à venir"}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}

/** Notes spontanées données pendant la séance : partie du résumé pédagogique, affichée seulement s'il y en a eu. */
function SpontaneousGradesSection({ grades }: { grades: LessonSpontaneousGrade[] }) {
  if (grades.length === 0) return null
  return (
    <section className="space-y-2" aria-labelledby="lesson-log-spontaneous-title">
      <h3 id="lesson-log-spontaneous-title" className="font-semibold">Notes spontanées · {grades.length}</h3>
      <ul className="divide-y overflow-hidden rounded-card border">
        {grades.map((grade, index) => (
          <li key={`${grade.studentId}-${grade.kind}-${index}`} className="flex items-start gap-3 p-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{grade.studentName}</span>
              <span className="block text-sm text-muted-foreground">
                {grade.kind === "grade" ? "Note sur 20" : "Bonus / malus"}{grade.comment ? ` · ${grade.comment}` : ""}
              </span>
            </span>
            <LessonLogStatusPill tone={grade.kind === "bonus" && (grade.points ?? 0) < 0 ? "danger" : grade.kind === "bonus" ? "success" : "neutral"}>
              {spontaneousGradeLabel(grade)}
            </LessonLogStatusPill>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function AttachmentRow({ attachment, onDownload, pending }: { attachment: LessonLogAttachment; onDownload: () => void; pending: boolean }) {
  return (
    <li className="flex items-center gap-3 rounded-card border bg-card p-3">
      <span aria-hidden="true" className="flex h-10 w-12 shrink-0 items-center justify-center rounded-field bg-danger-soft text-danger-strong"><FileText className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold" title={attachment.fileName}>{attachment.fileName}</span>
        <span className="block text-sm text-muted-foreground">{fileKindLabel(attachment.mimeType)} · {formatFileSize(attachment.sizeBytes)}</span>
      </span>
      <Button type="button" variant="outline" size="icon" className="h-10 w-12 shrink-0 rounded-button" aria-label={`Télécharger ${attachment.fileName}`} disabled={pending} onClick={onDownload}>
        {pending ? <Spinner size="sm" /> : <Download className="h-5 w-5" aria-hidden="true" />}
      </Button>
    </li>
  )
}

export function SessionDetail({ sessionKey, can, onRemind, onChanged }: SessionDetailProps) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [correctionOpen, setCorrectionOpen] = useState(false)
  const [comment, setComment] = useState("")
  const [historyOpen, setHistoryOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const detailQuery = useQuery({ queryKey: ["lesson-log", "detail", sessionKey.scheduleId, sessionKey.sessionDate], queryFn: () => fetchLessonLogDetail(sessionKey) })
  const historyQuery = useQuery({ queryKey: ["lesson-log", "reminders", sessionKey.scheduleId, sessionKey.sessionDate], queryFn: () => fetchReminderHistory(sessionKey), enabled: historyOpen })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["lesson-log"] })
    onChanged()
  }
  const publishMutation = useMutation({
    mutationFn: (entryId: string) => publishLessonLogEntries([entryId]),
    onSuccess: () => { toast({ title: "Séance validée et publiée aux parents" }); refresh() },
    onError: (error) => toast({ title: "Publication impossible", description: errorMessageOf(error, "Réessayez."), variant: "destructive", duration: 6000 }),
  })
  const correctionMutation = useMutation({
    mutationFn: requestLessonLogCorrection,
    onSuccess: () => { setCorrectionOpen(false); setComment(""); toast({ title: "Correction demandée au professeur" }); refresh() },
    onError: (error) => toast({ title: "Demande non envoyée", description: errorMessageOf(error, "Réessayez."), variant: "destructive", duration: 6000 }),
  })
  const archiveMutation = useMutation({
    mutationFn: archiveLessonLogEntry,
    onSuccess: () => { setArchiveOpen(false); toast({ title: "Séance archivée : elle n’est plus visible des parents" }); refresh() },
    onError: (error) => toast({ title: "Archivage impossible", description: errorMessageOf(error, "Réessayez."), variant: "destructive", duration: 6000 }),
  })
  const downloadMutation = useMutation({
    mutationFn: downloadAsStaff,
    onSuccess: (result) => openSignedDownload(result.url),
    onError: (error) => toast({ title: "Téléchargement impossible", description: errorMessageOf(error, "Réessayez."), variant: "destructive", duration: 6000 }),
  })

  if (detailQuery.isLoading) {
    return <div role="status" aria-label="Chargement de la séance" className="space-y-4"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-6 w-full" /><Skeleton className="h-32 w-full" /></div>
  }
  if (detailQuery.isError || !detailQuery.data) {
    return <QueryErrorState title="Séance indisponible" message={errorMessageOf(detailQuery.error, "Impossible de charger cette séance.")} onRetry={() => void detailQuery.refetch()} isRetrying={detailQuery.isFetching} />
  }

  const { session, entry, steps, lastReminder, teacherRecentEntries, validationRequired, spontaneousGrades = [] } = detailQuery.data
  const badge = directionBadge(session)
  const written = session.status === "to_validate" || session.status === "published"
  const canPublish = can.validate && entry && (entry.status === "submitted" || (entry.status === "published" && entry.modifiedAfterPublication))
  const lastPublishLabel = entry?.publishedAt ? `Visible par les parents depuis le ${dateTime(entry.publishedAt)}` : validationRequired ? "Pas encore visible par les parents" : "Visible après enregistrement"

  return (
    <article className="space-y-5" aria-labelledby="lesson-log-detail-title">
      <header className="space-y-1">
        <div className="flex items-start justify-between gap-3">
          <h2 id="lesson-log-detail-title" className="min-w-0 break-words text-2xl font-semibold">{session.subjectName} · {session.className}</h2>
          <LessonLogStatusPill tone={badge.tone} icon={session.status === "published" ? ShieldCheck : undefined}>{badge.label}</LessonLogStatusPill>
        </div>
        <p className="text-sm text-muted-foreground">
          {session.teacherName} · {formatLongDate(session.sessionDate).replace(/^./, (c) => c.toUpperCase())} · {session.startTime} - {session.endTime}{session.roomName ? ` · ${session.roomName}` : ""}
        </p>
      </header>

      <Stepper steps={sessionSteps(steps)} />

      {!written ? (
        <>
          <div role="status" className={cn("flex gap-3 rounded-card border p-4", session.status === "late" ? "border-danger-border bg-danger-tint text-danger-strong" : "border-warning-border bg-warning-tint text-warning-strong")}>
            <CircleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Aucune entrée au cahier de textes</p>
              <p className="text-sm">
                La séance a été assurée{timeOf(session.checkedInAt) ? ` (pointage à ${timeOf(session.checkedInAt)})` : ""} mais le contenu n’a pas été rédigé{entry?.status === "draft" ? " (brouillon non envoyé)" : ""}.
              </p>
            </div>
          </div>
          <SpontaneousGradesSection grades={spontaneousGrades} />
          <section className="space-y-1">
            <h3 className="font-semibold">Dernier rappel</h3>
            <p className="text-sm text-muted-foreground">
              {lastReminder ? `${lastReminder.isAutomatic ? "Rappel automatique" : `Envoyé par ${lastReminder.sentByName ?? "la direction"}`} le ${dateTime(lastReminder.sentAt)}.` : "Aucun rappel envoyé pour cette séance."}
            </p>
          </section>
          <section className="space-y-2">
            <h3 className="font-semibold">Dernières entrées de ce professeur</h3>
            {teacherRecentEntries.length === 0 ? <p className="text-sm text-muted-foreground">Aucune séance rédigée pour le moment.</p> : (
              <ul className="divide-y overflow-hidden rounded-card border">
                {teacherRecentEntries.map((item) => (
                  <li key={item.id} className="bg-muted/30 p-3">
                    <p className="truncate"><span className="font-semibold">{item.subjectName} · {item.className}</span> <span className="text-sm text-muted-foreground">· {formatShortDate(item.sessionDate)}</span></p>
                    <p className="line-clamp-2 text-sm text-muted-foreground">{item.content}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {can.remind ? (
            <div className="flex flex-wrap gap-3">
              <Button type="button" className="min-h-10 gap-2" onClick={onRemind}><Send className="h-4 w-4" aria-hidden="true" />Envoyer un rappel</Button>
              <Button type="button" variant="outline" className="min-h-10 gap-2" onClick={() => setHistoryOpen(true)}><History className="h-4 w-4" aria-hidden="true" />Historique des rappels</Button>
            </div>
          ) : null}
        </>
      ) : entry ? (
        <>
          {entry.correctionRequested ? (
            <div role="status" className="rounded-card border border-warning-border bg-warning-tint p-4 text-sm text-warning-strong">
              <p className="font-semibold">Correction demandée le {dateTime(entry.correctionRequestedAt)}</p>
              {entry.correctionComment ? <p>{entry.correctionComment}</p> : null}
            </div>
          ) : null}
          <section className="space-y-2">
            <h3 className="font-semibold">Contenu de la séance</h3>
            <p className="whitespace-pre-line break-words rounded-card bg-muted/50 p-4">{entry.content}</p>
          </section>
          {entry.homework ? (
            <section className="space-y-2">
              <h3 className="font-semibold">Travail à faire</h3>
              <div className="rounded-card border border-warning-border bg-warning-tint p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <LessonLogStatusPill tone="warning">{HOMEWORK_TYPE_LABEL[entry.homework.type]}</LessonLogStatusPill>
                  {entry.homework.dueDate ? <p className="text-right text-sm text-warning-strong">Pour le<br /><span className="font-semibold">{formatLongDate(entry.homework.dueDate)}</span></p> : null}
                </div>
                {entry.homework.description ? <p className="mt-2 break-words font-semibold">{entry.homework.description}</p> : null}
              </div>
            </section>
          ) : null}
          <SpontaneousGradesSection grades={spontaneousGrades} />
          <section className="space-y-2">
            <h3 className="font-semibold">Pièces jointes · {entry.attachments.length}</h3>
            {entry.attachments.length === 0 ? <p className="text-sm text-muted-foreground">Aucune pièce jointe.</p> : (
              <ul className="space-y-2">
                {entry.attachments.map((attachment) => (
                  <AttachmentRow key={attachment.id} attachment={attachment}
                    pending={downloadMutation.isPending && downloadMutation.variables === attachment.id}
                    onDownload={() => downloadMutation.mutate(attachment.id)} />
                ))}
              </ul>
            )}
          </section>
          <div className="flex flex-col gap-2 rounded-card bg-muted/50 p-4 text-sm text-muted-foreground sm:flex-row sm:justify-between">
            <span className="flex items-start gap-2"><Eye className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{lastPublishLabel}</span>
            <span>Rédigée par {entry.teacherName}{entry.submittedAt ? ` · ${dateTime(entry.submittedAt)}` : ""}</span>
          </div>
          {detailQuery.data.history.length > 0 ? (
            <details className="text-sm">
              <summary className="min-h-11 cursor-pointer py-2 font-semibold">Historique de la séance</summary>
              <ul className="space-y-1 pl-4 text-muted-foreground">
                {detailQuery.data.history.map((item, index) => (
                  <li key={`${item.action}-${index}`}>{HISTORY_LABEL[item.action] ?? item.action}{item.actorName ? ` · ${item.actorName}` : ""} · {dateTime(item.createdAt)}</li>
                ))}
              </ul>
            </details>
          ) : null}
          {can.validate ? (
            <div className="flex flex-wrap gap-3">
              {canPublish ? (
                <Button type="button" className="min-h-10 gap-2" disabled={publishMutation.isPending} onClick={() => publishMutation.mutate(entry.id)}>
                  {publishMutation.isPending ? <Spinner size="sm" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
                  {entry.status === "published" ? "Valider la modification" : "Valider et publier"}
                </Button>
              ) : null}
              <Button type="button" variant="outline" className="min-h-10 gap-2" onClick={() => setCorrectionOpen(true)}>
                <MessageSquareText className="h-4 w-4" aria-hidden="true" />Demander une correction
              </Button>
              {entry.status === "published" ? (
                <Button type="button" variant="ghost" className="min-h-10 gap-2 text-muted-foreground" onClick={() => setArchiveOpen(true)}>
                  <Archive className="h-4 w-4" aria-hidden="true" />Archiver
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : <EmptyState title="Entrée introuvable" message="Actualisez la liste." />}

      <Dialog open={correctionOpen} onOpenChange={setCorrectionOpen}>
        <DialogContent className="rounded-card">
          <DialogHeader>
            <DialogTitle>Demander une correction</DialogTitle>
            <DialogDescription>Le professeur reçoit votre commentaire dans l’application. La séance affiche « Correction demandée » jusqu’à sa modification.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="correction-comment">Commentaire</Label>
            <Textarea id="correction-comment" value={comment} onChange={(event) => setComment(event.target.value)} rows={4} maxLength={1000} placeholder="Ex. Précisez les exercices et la page du manuel." />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="min-h-10" onClick={() => setCorrectionOpen(false)}>Annuler</Button>
            <Button type="button" className="min-h-10" disabled={comment.trim().length < 3 || correctionMutation.isPending || !entry}
              onClick={() => entry && correctionMutation.mutate({ entryId: entry.id, comment: comment.trim() })}>
              {correctionMutation.isPending ? <Spinner size="sm" /> : null}Envoyer la demande
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="rounded-card">
          <DialogHeader>
            <DialogTitle>Historique des rappels</DialogTitle>
            <DialogDescription>{session.subjectName} · {session.className} · {formatShortDate(session.sessionDate)}</DialogDescription>
          </DialogHeader>
          {historyQuery.isLoading ? <Skeleton className="h-24 w-full" /> : historyQuery.isError ? (
            <QueryErrorState title="Historique indisponible" message="Réessayez." onRetry={() => void historyQuery.refetch()} />
          ) : (historyQuery.data ?? []).length === 0 ? <EmptyState title="Aucun rappel" message="Aucun rappel n’a été envoyé pour cette séance." /> : (
            <ul className="max-h-80 space-y-3 overflow-y-auto">
              {historyQuery.data!.map((item) => (
                <li key={item.id} className="rounded-card border p-3 text-sm">
                  <p className="font-semibold">{item.isAutomatic ? "Rappel automatique" : item.sentByName ?? "Direction"} · {item.status === "scheduled" ? `programmé pour le ${dateTime(item.scheduledFor)}` : dateTime(item.sentAt)}</p>
                  <p className="text-muted-foreground">{item.message}</p>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmActionDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title="Archiver cette séance ?"
        description="Elle ne sera plus visible des parents. La trace reste dans l’historique."
        confirmLabel="Archiver"
        isPending={archiveMutation.isPending}
        onConfirm={() => entry && archiveMutation.mutate(entry.id)}
      />
    </article>
  )
}
