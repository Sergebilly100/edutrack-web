import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { isAxiosError } from "axios"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/ui/use-toast"
import TeacherForm, { type TeacherFormServerError } from "@/modules/teachers/components/TeacherForm"
import { getTeacherById, resetTeacherPassword, updateTeacher, type TeacherListItem, type TeacherUpsertPayload } from "@/modules/teachers/teachers.api"
import { ConfirmActionDialog, QueryErrorState, StatusPill } from "@/shared/components"
import { SEX_LABELS, formatNationality } from "@/shared/lib/identity"
import { formatPersonName } from "@/shared/utils/person-name"

const SERVER_ERROR_MESSAGES: Record<string, string> = {
  TEACHER_TYPE_CHANGE_BLOCKED: "Changement de type impossible : tous les salaires du professeur doivent d'abord être marqués comme payés.",
  HOURLY_RATE_REQUIRED: "Le taux horaire est obligatoire pour un professeur vacataire.",
  MONTHLY_SALARY_REQUIRED: "Le salaire fixe est obligatoire pour un professeur permanent.",
}

const SERVER_ERROR_FIELDS: Record<string, TeacherFormServerError["field"]> = {
  PHONE_ALREADY_EXISTS: "phone",
  EMAIL_ALREADY_EXISTS: "email",
  HOURLY_RATE_REQUIRED: "hourlyRate",
  MONTHLY_SALARY_REQUIRED: "monthlySalary",
  TEACHER_TYPE_CHANGE_BLOCKED: "type",
  DUPLICATE_TEACHING_ASSIGNMENT: "assignmentBlocks",
}

const readPayload = (error: unknown): { code: string | null; message: string | null } => {
  if (!isAxiosError(error)) return { code: null, message: null }
  const payload = error.response?.data as { code?: unknown; error?: unknown } | undefined
  return {
    code: typeof payload?.code === "string" ? payload.code : null,
    message: typeof payload?.error === "string" && payload.error.trim() ? payload.error : null,
  }
}

/** Erreur du serveur rattachée à un champ du formulaire (affichée sous ce champ). */
export const resolveTeacherFieldError = (error: unknown): TeacherFormServerError | null => {
  const { code, message } = readPayload(error)
  const field = code ? SERVER_ERROR_FIELDS[code] : undefined
  if (!code || !field) return null
  return { field, message: SERVER_ERROR_MESSAGES[code] ?? message ?? "Valeur invalide." }
}

const resolveGenericMessage = (error: unknown): string => {
  const { code, message } = readPayload(error)
  if (code === "BAD_REQUEST") return "Certaines informations sont invalides. Vérifiez le formulaire puis réessayez."
  return message ?? "Impossible de mettre à jour les informations"
}

const TO_FILL = "À renseigner"

function ReadValue({ label, value }: { label: string; value: string | null | undefined }) {
  const filled = Boolean(value && value.trim())
  return (
    <div className="space-y-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={filled ? "text-base font-semibold" : "text-base text-muted-foreground"}>{filled ? value : TO_FILL}</dd>
    </div>
  )
}

const formatBirthDate = (value: string | null): string | null =>
  value ? new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" }) : null

const formatAmount = (value: number | null): string | null => (value ? `${new Intl.NumberFormat("fr-FR").format(value)} FCFA` : null)

const formatPhone = (value: string | null): string | null => {
  if (!value) return null
  return value.startsWith("225") ? `+225 ${value.slice(3)}` : value
}

export const formatLastUpdate = (teacher: Pick<TeacherListItem, "updatedAt" | "updatedByName">): string | null => {
  if (!teacher.updatedAt) return null
  const date = new Date(teacher.updatedAt)
  if (Number.isNaN(date.getTime())) return null
  const day = date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Africa/Abidjan" })
  const time = date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" })
  return `Dernière modification le ${day} à ${time}${teacher.updatedByName ? ` par ${teacher.updatedByName}` : ""}`
}

const groupAssignments = (teacher: TeacherListItem): Array<{ subject: string; classes: string[] }> => {
  const groups = new Map<string, string[]>()
  for (const assignment of teacher.teachingAssignments) {
    groups.set(assignment.subjectName, [...(groups.get(assignment.subjectName) ?? []), assignment.className])
  }
  for (const subject of teacher.subjects) if (!groups.has(subject)) groups.set(subject, [])
  return [...groups.entries()].map(([subject, classes]) => ({ subject, classes: [...new Set(classes)].sort((a, b) => a.localeCompare(b, "fr")) }))
}

type Props = {
  teacherId: string
  canEditTeacher: boolean
  canResetTeacherPassword: boolean
  /** Incrémenté par l'en-tête (« Ajouter » le téléphone) pour ouvrir l'édition sur le téléphone. */
  editPhoneRequest: number
  onDirtyChange: (dirty: boolean) => void
}

export function TeacherInfosTab({ teacherId, canEditTeacher, canResetTeacherPassword, editPhoneRequest, onDirtyChange }: Props) {
  const { toast } = useToast()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(canEditTeacher && editPhoneRequest > 0)
  const [focusPhone, setFocusPhone] = useState(editPhoneRequest > 0)
  const [dirty, setDirty] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false)
  const [resetResult, setResetResult] = useState<{ open: boolean; plainPassword?: string; email?: string | null; emailSent: boolean }>({ open: false, emailSent: false })

  useEffect(() => {
    if (editPhoneRequest > 0 && canEditTeacher) {
      setEditing(true)
      setFocusPhone(true)
    }
  }, [editPhoneRequest, canEditTeacher])

  useEffect(() => {
    onDirtyChange(editing && dirty)
  }, [editing, dirty, onDirtyChange])

  useEffect(() => {
    if (!(editing && dirty)) return undefined
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [editing, dirty])

  const teacherQuery = useQuery({
    queryKey: ["teacher", teacherId],
    queryFn: () => getTeacherById(teacherId),
    enabled: teacherId.trim().length > 0,
  })

  const updateMutation = useMutation({
    mutationFn: (payload: TeacherUpsertPayload) => updateTeacher(teacherId, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["teacher", teacherId] })
      await queryClient.invalidateQueries({ queryKey: ["teachers"] })
      setEditing(false)
      setFocusPhone(false)
      setDirty(false)
      toast({ title: "Informations mises à jour", duration: 3000 })
    },
    onError: (error: unknown) => {
      if (resolveTeacherFieldError(error)) return
      toast({ title: "Erreur", description: resolveGenericMessage(error), variant: "destructive" })
    },
  })

  const resetPasswordMutation = useMutation({
    mutationFn: () => resetTeacherPassword(teacherId),
    onSuccess: async (data) => {
      setResetConfirmOpen(false)
      await queryClient.invalidateQueries({ queryKey: ["teacher", teacherId] })
      setResetResult({ open: true, plainPassword: data.plainPassword, email: data.email, emailSent: data.emailSent })
    },
    onError: () => {
      setResetConfirmOpen(false)
      toast({ title: "Erreur", description: "Impossible de réinitialiser le mot de passe.", variant: "destructive" })
    },
  })

  const assignments = useMemo(() => (teacherQuery.data ? groupAssignments(teacherQuery.data) : []), [teacherQuery.data])

  if (teacherQuery.isLoading) {
    return (
      <div className="space-y-3" role="status">
        <p className="text-sm text-muted-foreground">Chargement…</p>
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  if (teacherQuery.isError || !teacherQuery.data) {
    return <QueryErrorState message="Impossible de charger les informations." onRetry={() => void teacherQuery.refetch()} isRetrying={teacherQuery.isFetching} />
  }

  const teacher = teacherQuery.data
  const hasEmail = Boolean(teacher.email?.trim())
  const lastUpdate = formatLastUpdate(teacher)
  const leaveEditing = () => {
    setEditing(false)
    setFocusPhone(false)
    setDirty(false)
    setDiscardOpen(false)
  }
  const accountLabel = !teacher.isActive ? "Inactif" : teacher.isBlocked ? "Bloqué" : "Actif"
  const accountTone = !teacher.isActive ? "neutral" : teacher.isBlocked ? "danger" : "success"

  const accountCard = (
        <Card data-tour="teacher-detail-account">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-lg">Compte</CardTitle>
            <StatusPill tone={accountTone}>{accountLabel}</StatusPill>
          </CardHeader>
          <CardContent className="space-y-3">
            {canResetTeacherPassword ? (
              <>
                <p className="text-sm text-muted-foreground">
                  Génère un mot de passe temporaire {hasEmail ? `envoyé à ${teacher.email}` : "(aucun email renseigné : il sera affiché à l'écran)"}.
                  Le professeur devra le changer à sa prochaine connexion.
                </p>
                <Button type="button" variant="outline" className="min-h-11" disabled={resetPasswordMutation.isPending} onClick={() => setResetConfirmOpen(true)}>
                  {resetPasswordMutation.isPending ? "Réinitialisation..." : "Réinitialiser le mot de passe"}
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Votre poste ne permet pas de réinitialiser le mot de passe.</p>
            )}
          </CardContent>
        </Card>
  )

  return (
    <div className="space-y-4" data-tour="teacher-detail-infos-form">
      {editing && canEditTeacher ? (
        <>
        <Card className="border-primary">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
            <CardTitle className="text-lg">Modifier les informations</CardTitle>
            {dirty ? <StatusPill tone="warning">Modifications non enregistrées</StatusPill> : null}
          </CardHeader>
          <CardContent>
            <TeacherForm
              initialValues={{
                firstName: teacher.firstName,
                lastName: teacher.lastName,
                matricule: teacher.matricule,
                birthDate: teacher.birthDate,
                sex: teacher.sex,
                nationality: teacher.nationality,
                birthPlace: teacher.birthPlace,
                phone: teacher.phone,
                email: teacher.email,
                type: teacher.type,
                subjects: teacher.subjects,
                teachingAssignments: teacher.teachingAssignments,
                isBlocked: teacher.isBlocked,
                isActive: teacher.isActive,
                hourlyRate: teacher.hourlyRate,
                monthlySalary: teacher.monthlySalary,
              }}
              isPending={updateMutation.isPending}
              submitLabel="Enregistrer"
              autoFocusField={focusPhone ? "phone" : undefined}
              footerNote={lastUpdate}
              onDirtyChange={setDirty}
              resolveServerError={resolveTeacherFieldError}
              onCancel={() => (dirty ? setDiscardOpen(true) : leaveEditing())}
              onSubmit={async (payload) => {
                await updateMutation.mutateAsync(payload)
              }}
            />
          </CardContent>
        </Card>
          {accountCard}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{lastUpdate ?? ""}</p>
            {canEditTeacher ? (
              <Button type="button" className="min-h-11" onClick={() => setEditing(true)}>Modifier</Button>
            ) : null}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-lg">Identité</CardTitle></CardHeader>
              <CardContent>
                <dl className="grid gap-4 sm:grid-cols-2">
                  <ReadValue label="Prénom" value={teacher.firstName} />
                  <ReadValue label="Nom" value={teacher.lastName} />
                  <ReadValue label="Date de naissance" value={formatBirthDate(teacher.birthDate)} />
                  <ReadValue label="Lieu de naissance" value={teacher.birthPlace} />
                  <ReadValue label="Sexe" value={teacher.sex ? SEX_LABELS[teacher.sex] : null} />
                  <ReadValue label="Nationalité" value={formatNationality(teacher.nationality, teacher.sex)} />
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-lg">Contact et contrat</CardTitle></CardHeader>
              <CardContent>
                <dl className="grid gap-4 sm:grid-cols-2">
                  <ReadValue label="Téléphone" value={formatPhone(teacher.phone)} />
                  <ReadValue label="Email" value={teacher.email} />
                  <ReadValue label="Type de contrat" value={teacher.type === "vacataire" ? "Vacataire" : "Permanent"} />
                  <ReadValue
                    label={teacher.type === "vacataire" ? "Taux horaire" : "Salaire fixe"}
                    value={formatAmount(teacher.type === "vacataire" ? teacher.hourlyRate : teacher.monthlySalary)}
                  />
                  <ReadValue label="Matricule" value={teacher.matricule} />
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="space-y-1">
                <CardTitle className="text-lg">Affectations pédagogiques</CardTitle>
                <p className="text-sm text-muted-foreground">Une matière par bloc, plusieurs classes possibles</p>
              </CardHeader>
              <CardContent className="space-y-3">
                {assignments.length === 0 ? <p className="text-muted-foreground">{TO_FILL}</p> : null}
                {assignments.map((group) => (
                  <div key={group.subject} className="flex flex-wrap items-center gap-3">
                    <span className="font-semibold">{group.subject}</span>
                    {group.classes.length === 0 ? <span className="text-sm text-muted-foreground">Aucune classe</span> : null}
                    {group.classes.map((className) => <StatusPill key={className} tone="neutral">{className}</StatusPill>)}
                  </div>
                ))}
              </CardContent>
            </Card>

            {accountCard}
          </div>
        </>
      )}

      <ConfirmActionDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Abandonner les modifications ?"
        description="Les modifications non enregistrées seront perdues."
        confirmLabel="Abandonner"
        variant="destructive"
        onConfirm={leaveEditing}
      />

      <ConfirmActionDialog
        open={resetConfirmOpen}
        onOpenChange={(open) => {
          if (!resetPasswordMutation.isPending) setResetConfirmOpen(open)
        }}
        title="Réinitialiser le mot de passe"
        description={`Cette action va générer un nouveau mot de passe temporaire pour ${formatPersonName({ lastName: teacher.lastName, firstName: teacher.firstName })}.`}
        consequences={[
          "L'ancien mot de passe est immédiatement invalidé : le professeur ne pourra plus se connecter avec.",
          hasEmail ? `Un email est envoyé à ${teacher.email} avec le nouveau mot de passe.` : "Aucun email renseigné : le nouveau mot de passe vous sera affiché à l'écran pour transmission manuelle.",
          "Le professeur devra changer ce mot de passe à sa prochaine connexion.",
        ]}
        confirmLabel="Confirmer la réinitialisation"
        pendingLabel="Réinitialisation..."
        isPending={resetPasswordMutation.isPending}
        onConfirm={() => resetPasswordMutation.mutate()}
      />

      <Dialog open={resetResult.open} onOpenChange={(open) => setResetResult((prev) => ({ ...prev, open }))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mot de passe réinitialisé</DialogTitle>
            <DialogDescription>
              {resetResult.emailSent
                ? `Un email a été envoyé à ${resetResult.email}. Vous pouvez aussi transmettre le mot de passe ci-dessous manuellement.`
                : "Aucun email n'a pu être envoyé. Transmettez le mot de passe ci-dessous au professeur."}
            </DialogDescription>
          </DialogHeader>
          {resetResult.plainPassword ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
              <p className="text-xs uppercase tracking-wide">Mot de passe temporaire</p>
              <p className="mt-1 font-mono text-lg font-semibold">{resetResult.plainPassword}</p>
              <p className="mt-2 text-xs">Notez-le immédiatement : il ne sera plus affiché après fermeture.</p>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" onClick={() => setResetResult((prev) => ({ ...prev, open: false }))}>Fermer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
