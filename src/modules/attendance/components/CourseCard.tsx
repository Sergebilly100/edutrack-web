import { CircleAlert, ClipboardEdit, ClipboardList, Flag, ListChecks, NotebookText, PenLine, Play, RotateCw, Users } from "lucide-react"

import { StatusBadge } from "@/shared/components/StatusBadge"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { hasValidatedTeacherPresence, isCheckInAfterCourseEnd, type ScheduleSlot, type TeacherAttendance } from "@/modules/attendance/attendance.api"
import { AbsentIcon, LateIcon, PresentIcon, RoomIcon } from "@/shared/components/icons"
import { useRollCallStore } from "@/shared/store/rollCall.store"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

interface CourseCardProps {
  onEditRollCall?: (slot: ScheduleSlot) => void
  slot: ScheduleSlot
  attendance?: TeacherAttendance
  onStartCourse: (slot: ScheduleSlot) => void
  onAddSpontaneousGrade?: (slot: ScheduleSlot) => void
  /** Repères de la visite guidée : posés sur la première carte seulement. */
  tourAnchors?: boolean
  /** Cahier de textes : accès à la séance d'un cours assuré, mis en évidence s'il est à rédiger. */
  lessonLog?: { pending: boolean; onOpen: (slot: ScheduleSlot) => void }
  /** Rappel d'un devoir prévu sur ce cours (« Évaluation prévue »), tant que le cours n'est pas fini. */
  evaluationReminder?: string
}

/** Pastille de statut : même habillage que « Planning du jour » (accueil), icône conservée pour ne pas dépendre de la couleur. */
const CHIP = "rounded-full border-transparent px-2.5 py-1 text-xs font-bold"
/** Rappel d'une action attendue (appel, pointage à compléter) : sur fond de carte pour rester lisible sur la teinte ambre. */
const REMINDER = "mt-3 flex items-start gap-2 rounded-field border px-3 py-2 text-xs font-semibold leading-snug"
const PRIMARY_ACTION = "h-auto min-h-10 w-full min-w-0 justify-center gap-2 whitespace-normal rounded-button px-4 text-item font-bold"
/** Actions secondaires : boutons carrés de 48 px (icône seule, nom accessible porté par aria-label). */
const ICON_ACTION = "h-10 w-10 shrink-0 rounded-button border-input bg-card p-0 text-brand-strong shadow-none hover:translate-y-0 hover:bg-card hover:text-brand-strong [&_svg]:size-5"

type CourseStatus = "upcoming" | "starting_soon" | "now" | "done" | "missed"

const ROLLCALL_GRACE_AFTER_END_MS = 15 * 60 * 1000 // Durée pendant laquelle le bouton de pointage reste disponible après la fin du cours, pour permettre de faire l'appel en cas d'oubli immédiat
const ABSENCE_NOTIFICATIONS_AFTER_END_MS = 20 * 60 * 1000 // Durée pendant laquelle les notifications d'absence sont envoyées après la fin du cours
const FINISH_WINDOW_AFTER_END_MS = 30 * 60 * 1000 // Durée pendant laquelle la fenêtre de fin est accessible après la fin du cours
const SPONTANEOUS_GRADE_WINDOW_AFTER_END_MS = 24 * 60 * 60 * 1000

const toDateKey = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

const toDateTime = (dateKey: string, time: string) => {
  const [hours, minutes] = time.split(":")
  const date = new Date(dateKey)
  date.setHours(Number(hours) || 0, Number(minutes) || 0, 0, 0)
  return date
}

const formatTime = (time: string) => {
  const [hours, minutes] = time.split(":")
  return `${String(hours).padStart(2, "0")}h${String(minutes).padStart(2, "0")}`
}

const getStatus = (
  slot: ScheduleSlot,
  attendance: TeacherAttendance | undefined,
  now: Date,
  closed = false
): CourseStatus => {
  const courseDateKey = slot.date
  if (!courseDateKey) return "upcoming"
  const start = toDateTime(courseDateKey, slot.start_time)
  const end = toDateTime(courseDateKey, slot.end_time)
  const startWindow = new Date(start.getTime() - 5 * 60 * 1000)

  const hasCheckIn =
    attendance?.status === "present" || attendance?.status === "late"

  // Fin de cours enregistrée (serveur ou cet appareil) : terminé, même avant l'heure de fin.
  if (hasCheckIn && (closed || now >= end)) return "done"
  if (now >= startWindow && now < start) return "starting_soon"
  if (now >= start && now <= end) return "now"
  if (now > end) return "missed"
  return "upcoming"
}

export default function CourseCard({ slot, attendance, onStartCourse, onEditRollCall, onAddSpontaneousGrade, tourAnchors = false, lessonLog, evaluationReminder }: CourseCardProps) {
  const studentLabels = useStudentLabels()
  const now = new Date()

  const courseDateKey = slot.date ?? ""
  const end = courseDateKey ? toDateTime(courseDateKey, slot.end_time) : new Date(0)
  const rollCallDeadline = new Date(end.getTime() + ROLLCALL_GRACE_AFTER_END_MS)
  const absenceNotificationsAt = new Date(end.getTime() + ABSENCE_NOTIFICATIONS_AFTER_END_MS)
  const finishWindowEnd = new Date(end.getTime() + FINISH_WINDOW_AFTER_END_MS)
  const rollCallStillOpen = now <= rollCallDeadline
  const finishWindowOpen = now <= finishWindowEnd

  const alreadyCheckedIn =
    attendance?.status === "present" || attendance?.status === "late"
  // Retour terrain : une fin de cours envoyée (ou en file hors ligne) clôt la carte
  // sans attendre que le serveur renvoie `checked_out_at`.
  const locallyClosed = useRollCallStore((s) => s.isClosed(slot.id, courseDateKey))
  const courseClosed = Boolean(attendance?.checked_out_at) || locallyClosed
  const status = getStatus(slot, attendance, now, courseClosed)
  const rollCallCompleted = Boolean(attendance?.student_rollcall_done) // Indique que le prof a validé le pointage (bouton "Terminer le cours" affiché) - même si le cours n'est pas officiellement "terminé" côté API (checked_out_at non rempli) parce qu'on est dans le flow ready_to_finish_without_rollcall par exemple

  const flowState = useRollCallStore((s) => s.getFlowState(slot.id, courseDateKey)) // "rollcall_pending", "checkin_qr_done", "ready_to_finish_without_rollcall", "ready_to_finish"
  const markReadyToFinishWithoutRollCall = useRollCallStore((s) => s.markReadyToFinishWithoutRollCall)
  const localFlowCanDriveUi = !courseClosed && !rollCallCompleted
  const rollCallPending = localFlowCanDriveUi && flowState === "rollcall_pending" // Le prof a choisi "Non, plus tard" dans la modale d'appel
  const checkinQrDone = localFlowCanDriveUi && flowState === "checkin_qr_done" // Le prof a scanné le QR de la salle mais n'a pas fini le flow
  const readyToFinish = !courseClosed && flowState === "ready_to_finish" // Le prof a scanné le QR de fin ou a choisi de finir sans scan, prêt à terminer le cours
  const readyToFinishWithoutRollCall = localFlowCanDriveUi && flowState === "ready_to_finish_without_rollcall"

  // ── Règles d'affichage des boutons ────────────────────────────────────────

  /**
   * Point 1 - "Démarrer le cours" uniquement quand le cours EST EN COURS.
   * Suppression de la fenêtre de 30 min avant : pas de bouton en "upcoming".
   * Conditions : cours actif (status === "now") + pas encore pointé
   *              + aucun flow en cours (pas de "Poursuivre")
   */
  const canStart =
    (status === "now" || status === "starting_soon") &&
    !alreadyCheckedIn &&
    !checkinQrDone &&
    !rollCallPending &&
    !readyToFinish

  /**
   * Point 5 - "Poursuivre le pointage" : étapes 1+2 faites, sheet fermé sans finir.
   * Le prof a pointé + scanné la salle mais a fermé le sheet avant l'appel.
   * Le flow n'est ni explicitement "plus tard" (rollcall_pending), ni terminé.
   */
  const canResume = checkinQrDone && rollCallStillOpen

  /**
   * Point 2 - "Faire le pointage des élèves" : appel différé explicitement.
   * Le prof a choisi "Non, plus tard" dans la modale.
   */
  const canDoRollCall = rollCallPending && rollCallStillOpen

  const canFinishWithoutRollCall =
    (rollCallPending || checkinQrDone || readyToFinishWithoutRollCall) &&
    now >= absenceNotificationsAt &&
    finishWindowOpen &&
    !courseClosed

  // Après un refresh, le store Zustand est vide mais room_scan_end_at indique
  // que le scan a été validé - on s'appuie dessus pour garder le bouton.
  const endQrDone = readyToFinishWithoutRollCall || !!attendance?.room_scan_end_at

  const canFinishCourse =
    finishWindowOpen &&
    !courseClosed &&
    (
      readyToFinish ||
      (
        alreadyCheckedIn &&
        rollCallCompleted &&
        !rollCallPending
      )
    )
    // endQrDone && // Le QR de fin a été validé ou on est dans le cas readyToFinishWithoutRollCall (flow terminé sans scan), et que la fenêtre de finish est encore ouverte
    // finishWindowOpen && // La fenêtre de finish est encore ouverte
    // !attendance?.checked_out_at 

  const presenceValidated = hasValidatedTeacherPresence(attendance)
  const canAddSpontaneousGrade =
    Boolean(onAddSpontaneousGrade) && presenceValidated && Boolean(courseDateKey) && now >= toDateTime(courseDateKey, slot.start_time)
      && now <= new Date(end.getTime() + SPONTANEOUS_GRADE_WINDOW_AFTER_END_MS)
  const spontaneousGradeExpired = Boolean(onAddSpontaneousGrade) && presenceValidated && Boolean(courseDateKey)
    && now > new Date(end.getTime() + SPONTANEOUS_GRADE_WINDOW_AFTER_END_MS)

  const handleFinishWithoutRollCall = () => {
    markReadyToFinishWithoutRollCall(slot.id, courseDateKey)
    onStartCourse(slot)
  }

  // ── Présentation ──────────────────────────────────────────────────────────

  const inProgress = (status === "now" || status === "starting_soon") && !rollCallPending && !checkinQrDone && !readyToFinish
  const rollCallReminder = rollCallPending && rollCallStillOpen
  const completeReminder = checkinQrDone && rollCallStillOpen

  // Une couleur = un sens (cf. StatusBadge) : ambre = action attendue, bleu = en cours, vert = fait, rouge = manquement.
  const accentClass = rollCallReminder
    ? "bg-status-upcoming"
    : completeReminder || (status === "now" || status === "starting_soon")
      ? "bg-primary"
      : status === "done"
        ? "bg-status-present"
        : status === "missed"
          ? "bg-status-absent"
          : "bg-border"

  const secondaryActions = [
    onEditRollCall && alreadyCheckedIn && rollCallCompleted && !courseClosed && rollCallStillOpen && status !== "done" ? (
      // Modifier l'appel : appel déjà fait, fenêtre encore ouverte, cours non terminé.
      // Permet de corriger un élève marqué absent qui est finalement arrivé.
      <Button
        key="edit-rollcall"
        type="button"
        variant="outline"
        className={ICON_ACTION}
        aria-label="Modifier l'appel"
        title="Modifier l'appel"
        data-testid={`teacher-edit-rollcall-${slot.id}`}
        onClick={() => onEditRollCall(slot)}
      >
        <ClipboardEdit aria-hidden="true" />
      </Button>
    ) : null,
    canAddSpontaneousGrade ? (
      <Button
        key="spontaneous-grade"
        type="button"
        variant="outline"
        className={ICON_ACTION}
        aria-label="Note spontanée"
        title="Note spontanée"
        data-testid={`teacher-spontaneous-grade-${slot.id}`}
        onClick={() => onAddSpontaneousGrade?.(slot)}
      >
        <PenLine aria-hidden="true" />
      </Button>
    ) : null,
    lessonLog && alreadyCheckedIn ? (
      <Button
        key="lesson-log"
        type="button"
        variant="outline"
        className={cn(ICON_ACTION, lessonLog.pending && "border-warning-border bg-warning-soft text-warning-strong hover:bg-warning-soft hover:text-warning-strong")}
        aria-label={lessonLog.pending ? "Cahier de textes : séance à rédiger" : "Cahier de textes"}
        title="Cahier de textes"
        data-testid={`teacher-lesson-log-${slot.id}`}
        onClick={() => lessonLog.onOpen(slot)}
      >
        <NotebookText aria-hidden="true" />
      </Button>
    ) : null,
  ].filter(Boolean)

  const hasPrimaryAction = canStart || canResume || canDoRollCall || canFinishWithoutRollCall || canFinishCourse
  const showEvaluationReminder = Boolean(evaluationReminder) && !courseClosed && now <= end

  return (
    <li
      data-testid={`teacher-course-card-${slot.id}`}
      data-course-id={slot.id}
      className={cn(
        "relative min-h-[80px] overflow-hidden rounded-card border bg-card p-3 pl-5 shadow-soft transition-[background-color,border-color,box-shadow] duration-150 ease-out-quint",
        inProgress && "border-primary",
        status === "missed" && "border-danger-border",
        status === "done" && "border-success-border",
        !inProgress && status !== "missed" && status !== "done" && "border-transparent",
        rollCallReminder && "border-warning-border bg-warning-tint",
        completeReminder && "border-info-border bg-info-tint",
      )}
    >
      {/* Liseré d'état : redouble la couleur du statut, le libellé reste la source du sens. */}
      <span aria-hidden="true" className={cn("absolute bottom-4 left-0 top-4 w-1.5 rounded-r-full", accentClass)} />

      {/* Infos du cours */}
      <div className="flex items-center gap-3" data-tour={tourAnchors ? "teacher-app-course-info" : undefined}>
        <div
          className={cn(
            "flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-field text-center tabular-nums",
            inProgress ? "bg-ink text-ink-foreground" : "border border-input bg-card text-muted-foreground",
          )}
        >
          <span className="text-sm font-extrabold leading-tight">{formatTime(slot.start_time)}</span>
          <span className="text-xs leading-tight">{formatTime(slot.end_time)}</span>
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-item font-extrabold leading-snug">{slot.subject_name}</p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm font-semibold text-muted-foreground">
            <span className="flex items-center gap-1">
              <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
              {slot.class_name}
            </span>
            <span className="flex items-center gap-1">
              <RoomIcon className="h-4 w-4 shrink-0" />
              {slot.room_name}
            </span>
          </p>
        </div>
      </div>

      {/* Statuts, rappels et boutons : un seul bloc (repère de la visite guidée). */}
      <div data-tour={tourAnchors ? "teacher-app-course-actions" : undefined}>
        {/* Statuts : un libellé court et une icône pour chaque état, jamais la couleur seule. */}
        <div className="mt-3 flex flex-wrap items-center gap-2 empty:hidden">
          {/* Devoir prévu pendant ce cours : à avoir en tête avant d'entrer en classe. */}
          {showEvaluationReminder ? (
            <StatusBadge tone="warning" icon={ClipboardList} className={CHIP} data-testid={`teacher-course-evaluation-${slot.id}`}>
              {evaluationReminder}
            </StatusBadge>
          ) : null}

          {/* Cours terminé avec pointage */}
          {status === "done" ? (
            <StatusBadge
              tone={attendance?.status === "late" ? "warning" : "success"}
              icon={attendance?.status === "late" ? LateIcon : PresentIcon}
              className={CHIP}
              data-testid={`teacher-course-status-${slot.id}`}
            >
              {attendance?.status === "late" ? "Présent avec retard" : "Présent"}
            </StatusBadge>
          ) : null}

          {/* Pointé + appel fait */}
          {alreadyCheckedIn && !rollCallPending && !checkinQrDone && status !== "done" ? (
            <StatusBadge tone="success" icon={PresentIcon} className={CHIP} data-testid={`teacher-course-status-${slot.id}`}>
              Présence confirmée
            </StatusBadge>
          ) : null}

          {/* Non pointé à la fin */}
          {status === "missed" && !alreadyCheckedIn && !checkinQrDone ? (
            <StatusBadge tone="danger" icon={AbsentIcon} className={CHIP}>
              {isCheckInAfterCourseEnd(attendance) ? "Pointé après la fin du cours" : "Non pointé"}
            </StatusBadge>
          ) : null}

          {/* Cours terminé, appel non effectué */}
          {status === "missed" && rollCallPending ? (
            <StatusBadge tone="warning" className={CHIP}>
              Appel non effectué
            </StatusBadge>
          ) : null}

          {/* Cours terminé, pointage incomplet : une action est attendue */}
          {(status === "missed" || !rollCallStillOpen) && checkinQrDone ? (
            <StatusBadge tone="warning" className={CHIP}>
              Pointage incomplet
            </StatusBadge>
          ) : null}

          {/* En cours normal */}
          {inProgress ? (
            <StatusBadge tone="info" icon={null} className={CHIP}>
              <span className="h-2 w-2 animate-pulse rounded-full bg-primary motion-reduce:animate-none" aria-hidden="true" />
              {status === "starting_soon" ? "Démarrage imminent" : "En cours"}
            </StatusBadge>
          ) : null}

          {/* Sans action principale, les boutons carrés se rangent à droite des statuts. */}
          {!hasPrimaryAction && secondaryActions.length > 0 ? <div className="ml-auto flex gap-2">{secondaryActions}</div> : null}
        </div>

        {/* Rappel appel en attente */}
        {rollCallReminder ? (
          <p className={cn(REMINDER, "border-warning-border bg-card text-warning-strong")}>
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {`Appel ${studentLabels.pluralLower} à faire rapidement (15 min après fin)`}
          </p>
        ) : null}

        {/* Rappel pointage non terminé */}
        {completeReminder ? (
          <p className={cn(REMINDER, "border-warning-border bg-card text-warning-strong")}>
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            Pointage à compléter
          </p>
        ) : null}

        {spontaneousGradeExpired ? (
          <p className="mt-3 text-xs text-muted-foreground">La fenêtre de note spontanée est expirée.</p>
        ) : null}

        {/* Actions : l'action principale prend la largeur (zone tactile de 48 px), les boutons carrés se rangent à sa droite. */}
        {hasPrimaryAction ? (
          <div className="mt-4 flex items-start gap-2">
            <div className="min-w-0 flex-1 space-y-2">
              {/* ── Démarrer le cours : uniquement quand le cours EST EN COURS (ou démarre dans 5 min) */}
              {canStart ? (
                <Button
                  type="button"
                  className={PRIMARY_ACTION}
                  data-testid={`teacher-start-course-${slot.id}`}
                  onClick={() => onStartCourse(slot)}
                >
                  <Play aria-hidden="true" />
                  Démarrer le cours
                </Button>
              ) : null}

              {/* ── Poursuivre le pointage : sheet fermé accidentellement avant l'appel */}
              {canResume ? (
                <Button
                  type="button"
                  className={PRIMARY_ACTION}
                  data-testid={`teacher-resume-course-${slot.id}`}
                  onClick={() => onStartCourse(slot)}
                >
                  <RotateCw aria-hidden="true" />
                  Poursuivre le pointage
                </Button>
              ) : null}

              {/* ── Faire le pointage des élèves : appel différé ("Non, plus tard") */}
              {canDoRollCall ? (
                <Button
                  type="button"
                  className={cn(PRIMARY_ACTION, "bg-warning-strong text-primary-foreground hover:bg-warning-strong/90")}
                  data-testid={`teacher-rollcall-${slot.id}`}
                  onClick={() => onStartCourse(slot)}
                >
                  <ListChecks aria-hidden="true" />
                  {`Faire le pointage des ${studentLabels.pluralLower}`}
                </Button>
              ) : null}

              {canFinishWithoutRollCall ? (
                <Button
                  type="button"
                  className={PRIMARY_ACTION}
                  data-testid={`teacher-finish-without-rollcall-${slot.id}`}
                  onClick={handleFinishWithoutRollCall}
                >
                  <Flag aria-hidden="true" />
                  Terminer le cours sans pointage
                </Button>
              ) : canFinishCourse ? ( // canFinishCourse est vrai si le QR de fin a été validé ou si on est dans le cas readyToFinishWithoutRollCall, et que la fenêtre de finish est encore ouverte
                <Button
                  type="button"
                  className={PRIMARY_ACTION}
                  data-testid={`teacher-finish-course-${slot.id}`}
                  onClick={() => onStartCourse(slot)} // Le même handler que pour démarrer le cours, qui gère aussi la fin en fonction du flowState
                >
                  <Flag aria-hidden="true" />
                  Terminer le cours
                </Button>
              ) : null}
            </div>
            {secondaryActions}
          </div>
        ) : null}
      </div>
    </li>
  )
}

export { getStatus }
