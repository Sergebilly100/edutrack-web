import { useEffect, useMemo, useRef, useState } from "react"
import { useLocation, useNavigate, useParams } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Camera, Check, CheckCircle2, ChevronDown, CircleAlert, CloudOff, FileText, History, Info, Mic, MicOff, Paperclip, PenLine, Trash2, Upload } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { ConfirmActionDialog } from "@/shared/components/ConfirmActionDialog"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { Spinner } from "@/shared/components/Spinner"
import { TeacherPageBand } from "@/shared/components/layout/TeacherBand"
import { useNetworkStatus } from "@/shared/hooks/useNetworkStatus"
import { OfflineMutationQueuedError, useOfflineMutation } from "@/shared/hooks/useOfflineMutation"
import { todayInBusinessTimezone } from "@/shared/lib/business-date"
import { useAuthStore } from "@/shared/store/auth.store"
import { OFFLINE_QUEUE_KEYS } from "@/shared/store/offline-processors"
import { lessonLogReturnFrom } from "./lesson-log-return"
import { errorMessageOf } from "./lesson-log-errors"
import { clearLessonLogDraft, loadLessonLogDraft, persistLessonLogDraft } from "./lesson-log-draft"
import {
  deleteTeacherAttachment,
  deleteTeacherDraft,
  downloadAsTeacher,
  fetchTeacherSessionContext,
  saveTeacherEntry,
  uploadTeacherAttachment,
  type HomeworkType,
  type SaveEntryInput,
  type SaveEntryResult,
} from "./lesson-log.api"
import {
  HOMEWORK_TYPES,
  HOMEWORK_TYPE_LABEL,
  addDays,
  compressImageForUpload,
  dictationBlocker,
  dictationErrorMessage,
  fileKindLabel,
  formatFileSize,
  formatShortDate,
  openSignedDownload,
  teacherEntryBadge,
} from "./lesson-log.logic"
import { LessonLogStatusPill } from "./components/LessonLogStatusPill"

type SpeechRecognitionLike = {
  lang: string
  interimResults: boolean
  continuous: boolean
  start: () => void
  stop: () => void
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> ; resultIndex: number }) => void) | null
  onend: (() => void) | null
  onerror: ((event: { error?: string }) => void) | null
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike

/** Dictée vocale : Web Speech API (fr-FR). Bouton masqué si le navigateur ne la propose pas. */
const speechRecognitionCtor = (): SpeechRecognitionCtor | null => {
  if (typeof window === "undefined") return null
  const candidate = (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor })
  return candidate.SpeechRecognition ?? candidate.webkitSpeechRecognition ?? null
}

const CHIP = "min-h-11 rounded-full border-input px-4 text-sm font-semibold shadow-none hover:translate-y-0"
const CHIP_ON = "border-primary bg-brand-soft text-brand-strong hover:bg-brand-soft hover:text-brand-strong"
const CARD = "rounded-card bg-card shadow-soft"

const appendText = (current: string, addition: string): string => {
  const base = current.trimEnd()
  if (!base) return addition
  return /[.!?:;]$/.test(base) ? `${base} ${addition}` : `${base}. ${addition}`
}

type SyncState = "idle" | "local" | "queued" | "sent"

export default function TeacherLessonLogEditorPage() {
  const { scheduleId = "", sessionDate = "" } = useParams()
  const key = useMemo(() => ({ scheduleId, sessionDate }), [scheduleId, sessionDate])
  const navigate = useNavigate()
  const origin = lessonLogReturnFrom(useLocation().state)
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const { isOnline } = useNetworkStatus()
  const userId = useAuthStore((state) => state.user?.id) ?? "anonymous"
  const contextQuery = useQuery({ queryKey: ["lesson-log", "teacher", "context", scheduleId, sessionDate], queryFn: () => fetchTeacherSessionContext(key) })
  const context = contextQuery.data

  const [content, setContent] = useState("")
  const [hasHomework, setHasHomework] = useState(false)
  const [homeworkType, setHomeworkType] = useState<HomeworkType>("exercises")
  const [homeworkDescription, setHomeworkDescription] = useState("")
  const [dueDate, setDueDate] = useState<string | null>(null)
  const [customDate, setCustomDate] = useState(false)
  const [alsoFor, setAlsoFor] = useState<string[]>([])
  const [homeworkOpen, setHomeworkOpen] = useState(true)
  const [attachmentsOpen, setAttachmentsOpen] = useState(true)
  const [syncState, setSyncState] = useState<SyncState>("idle")
  const [restored, setRestored] = useState(false)
  const [entryId, setEntryId] = useState<string | null>(null)
  const [listening, setListening] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const hydrated = useRef(false)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const SpeechCtor = speechRecognitionCtor()

  // Remplissage initial : brouillon local (plus récent) sinon l'entrée enregistrée.
  useEffect(() => {
    if (!context || hydrated.current) return
    hydrated.current = true
    const entry = context.entry
    setEntryId(entry?.id ?? null)
    const local = loadLessonLogDraft(userId, key)
    const serverTime = entry ? Date.parse(entry.updatedAt) : 0
    if (local && local.savedAt > serverTime) {
      setContent(local.content)
      setHasHomework(local.hasHomework)
      setHomeworkType(local.homeworkType)
      setHomeworkDescription(local.homeworkDescription)
      setDueDate(local.dueDate)
      setAlsoFor(local.alsoFor.filter((item) => context.otherClasses.some((other) => `${other.scheduleId}_${other.sessionDate}` === item)))
      setRestored(true)
      setSyncState("local")
      return
    }
    if (entry) {
      setContent(entry.content)
      setHasHomework(Boolean(entry.homework))
      setHomeworkType(entry.homework?.type ?? "exercises")
      setHomeworkDescription(entry.homework?.description ?? "")
      setDueDate(entry.homework?.dueDate ?? null)
    }
  }, [context, key, userId])

  // Sauvegarde locale continue (chaque modification).
  useEffect(() => {
    if (!hydrated.current) return
    persistLessonLogDraft(userId, key, { content, hasHomework, homeworkType, homeworkDescription, dueDate, alsoFor, savedAt: Date.now() })
    setSyncState((state) => (state === "queued" ? state : "local"))
  }, [content, hasHomework, homeworkType, homeworkDescription, dueDate, alsoFor, userId, key])

  useEffect(() => () => recognitionRef.current?.stop(), [])

  const buildInput = (action: "draft" | "submit"): SaveEntryInput & { entryId?: string | null } => ({
    entryId,
    scheduleId, sessionDate, content, action,
    homework: hasHomework ? { type: homeworkType, description: homeworkDescription.trim(), dueDate } : null,
    alsoFor: action === "submit" ? alsoFor.map((item) => {
      const [otherSchedule, otherDate] = item.split("_")
      return { scheduleId: otherSchedule!, sessionDate: otherDate! }
    }) : [],
  })

  const saveMutation = useOfflineMutation<SaveEntryResult, SaveEntryInput & { entryId?: string | null }>(saveTeacherEntry, { queueKey: OFFLINE_QUEUE_KEYS.lessonLogSave })

  const save = async (action: "draft" | "submit") => {
    if (action === "submit" && !content.trim()) {
      toast({ title: "Contenu du cours requis", description: "Décrivez ce qui a été vu avant d’envoyer.", variant: "destructive", duration: 6000 })
      return
    }
    if (action === "submit" && hasHomework && !homeworkDescription.trim()) {
      setHomeworkOpen(true)
      toast({ title: "Travail à faire incomplet", description: "Décrivez le travail, ou désactivez « Il y a du travail à la maison ».", variant: "destructive", duration: 6000 })
      return
    }
    try {
      const result = await saveMutation.mutateAsync(buildInput(action))
      clearLessonLogDraft(userId, key)
      setEntryId(result.entry.id)
      setSyncState("sent")
      void queryClient.invalidateQueries({ queryKey: ["lesson-log"] })
      const status = result.entry.status
      toast({
        title: action === "draft" ? "Brouillon enregistré" : status === "published" ? "Séance publiée aux parents" : "Séance envoyée pour validation",
        description: result.duplicated.length > 0
          ? `Aussi pour ${result.duplicated.map((item) => item.className).join(", ")}.${result.skipped.length ? ` ${result.skipped.length} classe(s) ignorée(s) : déjà rédigée(s).` : ""}`
          : undefined,
      })
      if (action === "submit") navigate(origin.to)
    } catch (error) {
      if (error instanceof OfflineMutationQueuedError) {
        setSyncState("queued")
        toast({ title: "Enregistré sur ce téléphone", description: "La séance sera envoyée automatiquement au retour de la connexion." })
        return
      }
      toast({ title: "Séance non enregistrée", description: errorMessageOf(error, "Réessayez."), variant: "destructive", duration: 6000 })
    }
  }

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      let id = entryId
      if (!id) {
        // Une pièce jointe se rattache à une entrée : le brouillon est créé d'abord.
        const draft = await saveTeacherEntry({ ...buildInput("draft"), entryId: null })
        id = draft.entry.id
        setEntryId(id)
      }
      const prepared = await compressImageForUpload(file)
      return uploadTeacherAttachment(id, prepared.blob, prepared.name)
    },
    onSuccess: () => {
      toast({ title: "Pièce jointe ajoutée" })
      void queryClient.invalidateQueries({ queryKey: ["lesson-log", "teacher", "context", scheduleId, sessionDate] })
    },
    onError: (error) => toast({ title: "Pièce jointe refusée", description: errorMessageOf(error, "Réessayez."), variant: "destructive", duration: 6000 }),
  })
  const removeAttachment = useMutation({
    mutationFn: (attachmentId: string) => deleteTeacherAttachment(entryId!, attachmentId),
    onSuccess: () => {
      toast({ title: "Pièce jointe retirée" })
      void queryClient.invalidateQueries({ queryKey: ["lesson-log", "teacher", "context", scheduleId, sessionDate] })
    },
    onError: (error) => toast({ title: "Suppression impossible", description: errorMessageOf(error, "Réessayez."), variant: "destructive", duration: 6000 }),
  })
  const downloadMutation = useMutation({
    mutationFn: downloadAsTeacher,
    onSuccess: (result) => openSignedDownload(result.url),
    onError: (error) => toast({ title: "Téléchargement impossible", description: errorMessageOf(error, "Réessayez."), variant: "destructive", duration: 6000 }),
  })
  const deleteMutation = useMutation({
    mutationFn: () => deleteTeacherDraft(entryId!),
    onSuccess: () => {
      clearLessonLogDraft(userId, key)
      toast({ title: "Brouillon supprimé" })
      void queryClient.invalidateQueries({ queryKey: ["lesson-log"] })
      navigate(origin.to)
    },
    onError: (error) => toast({ title: "Suppression impossible", description: errorMessageOf(error, "Réessayez."), variant: "destructive", duration: 6000 }),
  })

  const dictationFailed = (description: string) =>
    toast({ title: "Dictée indisponible", description, variant: "destructive", duration: 8000 })

  const toggleDictation = () => {
    if (!SpeechCtor) return
    if (listening) {
      recognitionRef.current?.stop()
      return
    }
    const blocker = dictationBlocker({ secureContext: window.isSecureContext, online: isOnline })
    if (blocker) {
      dictationFailed(blocker)
      return
    }
    const recognition = new SpeechCtor()
    recognition.lang = "fr-FR"
    recognition.interimResults = false
    recognition.continuous = false
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results).slice(event.resultIndex).map((result) => result[0]?.transcript ?? "").join(" ").trim()
      if (transcript) setContent((current) => (current.trim() ? `${current.trimEnd()} ${transcript}` : transcript))
    }
    recognition.onend = () => setListening(false)
    recognition.onerror = (event) => {
      setListening(false)
      const message = dictationErrorMessage(event.error)
      if (message) dictationFailed(message)
    }
    recognitionRef.current = recognition
    try {
      recognition.start()
      setListening(true)
    } catch {
      // start() lève si une reconnaissance tourne déjà ou si le navigateur la refuse.
      dictationFailed(dictationErrorMessage(undefined)!)
    }
  }

  const onFiles = (files: FileList | null) => {
    const file = files?.[0]
    if (file) uploadMutation.mutate(file)
    if (photoInput.current) photoInput.current.value = ""
    if (fileInput.current) fileInput.current.value = ""
  }

  if (contextQuery.isLoading) {
    return (
      <>
        <TeacherPageBand title="Rédiger la séance" back={origin} />
        <div role="status" aria-label="Chargement de la séance" className="space-y-4"><Skeleton className="h-48 rounded-card" /><Skeleton className="h-32 rounded-card" /></div>
      </>
    )
  }
  if (contextQuery.isError || !context) {
    return (
      <>
        <TeacherPageBand title="Rédiger la séance" back={origin} />
        <QueryErrorState title="Séance indisponible" message={errorMessageOf(contextQuery.error, "Vérifiez la connexion puis réessayez.")} onRetry={() => void contextQuery.refetch()} isRetrying={contextQuery.isFetching} />
      </>
    )
  }

  const { session, entry, settings, previousEntry, nextCourseDate, otherClasses } = context
  const attachments = entry?.attachments ?? []
  const today = todayInBusinessTimezone()
  const dueChips = [
    ...(nextCourseDate ? [{ id: "next", label: `Prochain cours · ${formatShortDate(nextCourseDate)}`, date: nextCourseDate }] : []),
    { id: "2d", label: "Dans 2 jours", date: addDays(today, 2) },
    { id: "1w", label: "Dans 1 semaine", date: addDays(today, 7) },
  ]
  const selectedChip = customDate ? null : dueChips.find((chip) => chip.date === dueDate)?.id ?? null
  const classCount = 1 + alsoFor.length
  const submitLabel = settings.validationRequired
    ? "Envoyer pour validation"
    : entry?.status === "published" ? "Enregistrer la modification" : `Enregistrer pour ${classCount} classe${classCount > 1 ? "s" : ""}`
  const badge = entry ? teacherEntryBadge(entry.status, entry.correctionRequested) : null
  const busy = saveMutation.isPending || uploadMutation.isPending

  return (
    <>
      <TeacherPageBand title="Rédiger la séance" back={origin} tourId="teacher-lesson-log-editor">
        <div className="flex items-center justify-between gap-3 rounded-card bg-white/15 p-4">
          <div className="min-w-0">
            <p className="truncate text-xl font-semibold">{session.subjectName} · {session.className}</p>
            <p className="truncate text-sm text-band-muted">{formatShortDate(session.sessionDate)} · {session.startTime} - {session.endTime}{session.roomName ? ` · ${session.roomName}` : ""}</p>
          </div>
          <LessonLogStatusPill tone="success" icon={CheckCircle2}>Assurée</LessonLogStatusPill>
        </div>
      </TeacherPageBand>

      <div className="space-y-4 pb-28">
        <div aria-live="polite" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {!isOnline ? <span className="inline-flex items-center gap-1 font-semibold text-warning-strong"><CloudOff className="h-4 w-4" aria-hidden="true" />Hors ligne : la saisie est gardée sur ce téléphone.</span> : null}
          {syncState === "local" ? <span>{restored ? "Brouillon de ce téléphone restauré · " : ""}Enregistré sur ce téléphone</span> : null}
          {syncState === "queued" ? <span className="font-semibold text-warning-strong">Envoi en attente du réseau</span> : null}
          {syncState === "sent" ? <span className="inline-flex items-center gap-1 text-success-soft-foreground"><Check className="h-4 w-4" aria-hidden="true" />Enregistré</span> : null}
          {badge ? <LessonLogStatusPill tone={badge.tone}>{badge.label}</LessonLogStatusPill> : null}
        </div>

        {entry?.correctionRequested && entry.correctionComment ? (
          <div role="status" className="flex gap-3 rounded-card border border-danger-border bg-danger-tint p-4 text-danger-strong">
            <CircleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p><span className="font-bold">Correction demandée par la direction : </span>{entry.correctionComment}</p>
          </div>
        ) : null}

        <section className={cn(CARD, "space-y-4 p-4")} aria-labelledby="ll-content-title" data-tour="teacher-lesson-log-content">
          <header>
            <h2 id="ll-content-title" className="text-section font-semibold">Contenu du cours</h2>
            <p className="text-sm text-muted-foreground">Ce qui a été vu en classe</p>
          </header>
          <div className="relative">
            <Label htmlFor="ll-content" className="sr-only">Contenu du cours</Label>
            <Textarea id="ll-content" value={content} onChange={(event) => setContent(event.target.value)} rows={5} maxLength={10_000}
              placeholder="Ex. Proportionnalité : coefficient de proportionnalité…" className={cn("rounded-field text-base", SpeechCtor && "pr-16")} />
            {SpeechCtor ? (
              <Button type="button" variant="secondary" size="icon" className={cn("absolute right-2 top-2 h-10 w-12 rounded-field", listening && "bg-danger-soft text-danger-strong")}
                aria-label={listening ? "Arrêter la dictée" : "Dicter le contenu"} aria-pressed={listening} onClick={toggleDictation}>
                {listening ? <MicOff className="h-5 w-5" aria-hidden="true" /> : <Mic className="h-5 w-5" aria-hidden="true" />}
              </Button>
            ) : null}
          </div>
          {previousEntry ? (
            <div className="flex items-center gap-3 rounded-card bg-info-tint p-3">
              <History className="h-5 w-5 shrink-0 text-brand-strong" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">Dernière séance ({formatShortDate(previousEntry.sessionDate)})</p>
                <p className="line-clamp-2 text-sm text-muted-foreground">{previousEntry.content}</p>
              </div>
              <Button type="button" variant="outline" className="min-h-10 shrink-0 rounded-button font-bold text-brand-strong"
                onClick={() => setContent((current) => (current.trim() ? appendText(current, previousEntry.content) : previousEntry.content))}>Continuer</Button>
            </div>
          ) : null}
          {settings.contentSuggestions.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-muted-foreground" id="ll-suggestions-label">Suggestions</p>
              <div className="flex flex-wrap gap-2" role="group" aria-labelledby="ll-suggestions-label">
                {settings.contentSuggestions.map((suggestion) => (
                  <Button key={suggestion} type="button" variant="outline" className={CHIP} onClick={() => setContent((current) => appendText(current, suggestion))}>+ {suggestion}</Button>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        <Collapsible open={homeworkOpen} onOpenChange={setHomeworkOpen} className={CARD} data-tour="teacher-lesson-log-homework">
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" className="h-auto min-h-16 w-full justify-start gap-3 rounded-card p-4 text-left hover:translate-y-0 hover:bg-transparent" aria-expanded={homeworkOpen}>
              <span aria-hidden="true" className="flex h-10 w-12 shrink-0 items-center justify-center rounded-field bg-brand-soft text-brand-strong"><PenLine className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1"><span className="block text-section font-semibold">Travail à faire</span><span className="block text-sm font-normal text-muted-foreground">Facultatif</span></span>
              {hasHomework ? <LessonLogStatusPill tone="warning">{HOMEWORK_TYPE_LABEL[homeworkType]}</LessonLogStatusPill> : null}
              <ChevronDown className={cn("h-5 w-5 shrink-0 transition-transform", homeworkOpen && "rotate-180")} aria-hidden="true" />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-4 border-t p-4">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="ll-has-homework" className="text-item font-semibold">Il y a du travail à la maison</Label>
              <Switch id="ll-has-homework" checked={hasHomework} onCheckedChange={(checked) => {
                setHasHomework(checked)
                if (checked && !dueDate) setDueDate(nextCourseDate ?? addDays(today, 2))
              }} />
            </div>
            {hasHomework ? (
              <>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Type de travail">
                  {HOMEWORK_TYPES.map((type) => (
                    <Button key={type} type="button" variant="outline" aria-pressed={homeworkType === type} className={cn(CHIP, homeworkType === type && CHIP_ON)} onClick={() => setHomeworkType(type)}>
                      {homeworkType === type ? <Check className="h-4 w-4" aria-hidden="true" /> : null}{HOMEWORK_TYPE_LABEL[type]}
                    </Button>
                  ))}
                </div>
                <div>
                  <Label htmlFor="ll-homework" className="sr-only">Description du travail à la maison</Label>
                  <Textarea id="ll-homework" value={homeworkDescription} onChange={(event) => setHomeworkDescription(event.target.value)} rows={2} maxLength={2000}
                    placeholder="Ex. Exercices 8 et 9 page 53" className="rounded-field text-base" />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-muted-foreground" id="ll-due-label">Pour le</p>
                  <div className="flex flex-wrap gap-2" role="group" aria-labelledby="ll-due-label">
                    {dueChips.map((chip) => (
                      <Button key={chip.id} type="button" variant="outline" aria-pressed={selectedChip === chip.id} className={cn(CHIP, selectedChip === chip.id && CHIP_ON)}
                        onClick={() => { setCustomDate(false); setDueDate(chip.date) }}>
                        {selectedChip === chip.id ? <Check className="h-4 w-4" aria-hidden="true" /> : null}{chip.label}
                      </Button>
                    ))}
                    <Button type="button" variant="outline" aria-pressed={customDate || (dueDate !== null && selectedChip === null)} className={cn(CHIP, (customDate || (dueDate !== null && selectedChip === null)) && CHIP_ON)} onClick={() => setCustomDate(true)}>Choisir une date</Button>
                  </div>
                  {customDate || (dueDate !== null && selectedChip === null) ? (
                    <div className="space-y-1">
                      <Label htmlFor="ll-due-date">Date d’échéance</Label>
                      <Input id="ll-due-date" type="date" min={session.sessionDate} value={dueDate ?? ""} className="min-h-11 max-w-48" onChange={(event) => setDueDate(event.target.value || null)} />
                    </div>
                  ) : null}
                </div>
              </>
            ) : null}
          </CollapsibleContent>
        </Collapsible>

        <Collapsible open={attachmentsOpen} onOpenChange={setAttachmentsOpen} className={CARD} data-tour="teacher-lesson-log-attachments">
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" className="h-auto min-h-16 w-full justify-start gap-3 rounded-card p-4 text-left hover:translate-y-0 hover:bg-transparent" aria-expanded={attachmentsOpen}>
              <span aria-hidden="true" className="flex h-10 w-12 shrink-0 items-center justify-center rounded-field bg-brand-soft text-brand-strong"><Paperclip className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1"><span className="block text-section font-semibold">Pièces jointes</span><span className="block text-sm font-normal text-muted-foreground">Images et PDF</span></span>
              {attachments.length > 0 ? <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-muted px-2 text-sm font-semibold">{attachments.length}</span> : null}
              <ChevronDown className={cn("h-5 w-5 shrink-0 transition-transform", attachmentsOpen && "rotate-180")} aria-hidden="true" />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-3 border-t p-4">
            {!isOnline ? <p className="text-sm text-muted-foreground">Les pièces jointes s’ajoutent avec une connexion.</p> : null}
            <div className="grid grid-cols-2 gap-3">
              <input ref={photoInput} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => onFiles(event.target.files)} />
              <input ref={fileInput} type="file" accept={settings.allowedMimeTypes.join(",")} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => onFiles(event.target.files)} />
              <Button type="button" variant="outline" className="h-auto min-h-20 flex-col gap-2 rounded-card border-dashed font-semibold text-brand-strong"
                disabled={!isOnline || uploadMutation.isPending || attachments.length >= settings.maxFilesPerEntry} onClick={() => photoInput.current?.click()}>
                <Camera className="h-6 w-6" aria-hidden="true" />Photo du tableau
              </Button>
              <Button type="button" variant="outline" className="h-auto min-h-20 flex-col gap-2 rounded-card border-dashed font-semibold text-brand-strong"
                disabled={!isOnline || uploadMutation.isPending || attachments.length >= settings.maxFilesPerEntry} onClick={() => fileInput.current?.click()}>
                <Upload className="h-6 w-6" aria-hidden="true" />Fichier ou PDF
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{settings.maxFilesPerEntry} fichiers au plus, {settings.maxFileSizeMb} Mo chacun. Les photos sont allégées avant l’envoi.</p>
            {uploadMutation.isPending ? <p role="status" className="flex items-center gap-2 text-sm"><Spinner size="sm" />Envoi de la pièce jointe…</p> : null}
            {attachments.length > 0 ? (
              <ul className="space-y-2">
                {attachments.map((attachment) => (
                  <li key={attachment.id} className="flex items-center gap-3 rounded-card border p-3">
                    <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-field bg-brand-soft text-brand-strong"><FileText className="h-5 w-5" /></span>
                    <Button type="button" variant="ghost" className="h-auto min-h-11 min-w-0 flex-1 justify-start whitespace-normal p-0 text-left hover:translate-y-0 hover:bg-transparent"
                      onClick={() => downloadMutation.mutate(attachment.id)}>
                      <span className="min-w-0"><span className="block truncate font-bold">{attachment.fileName}</span><span className="block text-sm font-normal text-muted-foreground">{fileKindLabel(attachment.mimeType)} · {formatFileSize(attachment.sizeBytes)}</span></span>
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="h-10 w-12 shrink-0 text-danger-strong" aria-label={`Retirer ${attachment.fileName}`}
                      disabled={removeAttachment.isPending} onClick={() => removeAttachment.mutate(attachment.id)}>
                      <Trash2 className="h-5 w-5" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </CollapsibleContent>
        </Collapsible>

        {otherClasses.length > 0 && entry?.status !== "published" ? (
          <section className={cn(CARD, "space-y-3 p-4")} aria-labelledby="ll-also-title" data-tour="teacher-lesson-log-also">
            <h2 id="ll-also-title" className="text-section font-semibold">Publier aussi pour</h2>
            <p className="text-sm text-muted-foreground">Vos autres classes de la même matière (séance à rédiger la plus récente).</p>
            <ul className="space-y-1">
              {otherClasses.map((other) => {
                const value = `${other.scheduleId}_${other.sessionDate}`
                return (
                  <li key={value}>
                    <label className="flex min-h-12 items-center gap-3">
                      <Checkbox checked={alsoFor.includes(value)} onCheckedChange={(checked) => setAlsoFor((current) => checked === true ? [...new Set([...current, value])] : current.filter((item) => item !== value))} />
                      <span className="min-w-0"><span className="block truncate font-bold">{other.className}</span><span className="block text-sm text-muted-foreground">{formatShortDate(other.sessionDate)} · {other.startTime}</span></span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </section>
        ) : null}

        {settings.validationRequired ? (
          <p className="flex items-start gap-2 rounded-card bg-info-tint p-3 text-sm text-brand-strong"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Publiée aux parents après validation de la direction</p>
        ) : null}

        {entry?.status === "draft" ? (
          <Button type="button" variant="ghost" className="min-h-10 gap-2 text-danger-strong" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />Supprimer le brouillon
          </Button>
        ) : null}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-lg gap-3">
          <Button type="button" variant="outline" className="min-h-14 flex-1 rounded-button text-base font-bold" disabled={busy || entry?.status === "published"} onClick={() => void save("draft")}>Brouillon</Button>
          <Button type="button" className="min-h-14 flex-[2] gap-2 rounded-button text-base font-bold" disabled={busy} onClick={() => void save("submit")} data-tour="teacher-lesson-log-submit">
            {saveMutation.isPending ? <Spinner size="sm" className="text-primary-foreground" /> : <CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
            {saveMutation.isPending ? "Enregistrement…" : submitLabel}
          </Button>
        </div>
      </div>

      <ConfirmActionDialog open={deleteOpen} onOpenChange={setDeleteOpen} title="Supprimer ce brouillon ?" description="Le texte et les pièces jointes de ce brouillon seront retirés." confirmLabel="Supprimer" variant="destructive" isPending={deleteMutation.isPending} onConfirm={() => deleteMutation.mutate()} />
    </>
  )
}
