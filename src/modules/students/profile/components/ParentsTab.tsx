import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { UserPlus } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { SectionCard, ToneBadge } from "@/modules/students/profile/components/profile-shared"
import {
  getStudentParentAccess, getStudentParentAccessStatuses, resetStudentParentAccess, updateStudent,
  type StudentDetail, type StudentParentAccessAccount,
} from "@/modules/students/students.api"
import { ParentAccessResetDialog, type ParentAccessDialogTarget } from "@/modules/subscriptions/components/ParentAccessResetDialog"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { formatIvorianPhone, isValidOptionalPhone, normalizeIvorianPhone, PHONE_INVALID_MESSAGE, phoneHref } from "@/shared/utils/phone"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { PhoneInput } from "@/shared/components/PhoneInput"

type Slot = "primary" | "secondary"

type ParentValues = { name: string; phone: string; email: string }

const isValidOptionalEmail = (email: string) => !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

const valuesOf = (student: Pick<StudentDetail, "parentName" | "parentPhone" | "parentEmail" | "parentName2" | "parentPhone2">, slot: Slot): ParentValues =>
  slot === "primary"
    ? { name: student.parentName ?? "", phone: normalizeIvorianPhone(student.parentPhone ?? ""), email: student.parentEmail ?? "" }
    : { name: student.parentName2 ?? "", phone: normalizeIvorianPhone(student.parentPhone2 ?? ""), email: "" }

const hasParent = (values: ParentValues) => Boolean(values.name.trim() || values.phone.trim())

type ParentsTabProps = {
  studentId: string
  student: Pick<StudentDetail, "parentName" | "parentPhone" | "parentEmail" | "parentName2" | "parentPhone2">
  canEdit: boolean
  /** Comptes du portail : réservés à ceux qui peuvent modifier l'élève, hors archive. */
  canManageAccess: boolean
}

function ParentCard({ slot, title, studentId, values, canEdit, accessAccount }: {
  slot: Slot
  title: string
  studentId: string
  values: ParentValues
  canEdit: boolean
  accessAccount?: StudentParentAccessAccount
}) {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<ParentValues>(values)
  const idPrefix = `student-parent-${slot}`

  const dirty = draft.name !== values.name || draft.phone !== values.phone || draft.email !== values.email
  const phoneValid = isValidOptionalPhone(draft.phone)
  const emailValid = slot === "secondary" || isValidOptionalEmail(draft.email)

  const save = useMutation({
    mutationFn: () => {
      const name = draft.name.trim() || null
      const phone = draft.phone.trim() || null
      return updateStudent(studentId, slot === "primary"
        ? { parentName: name, parentPhone: phone, parentEmail: draft.email.trim() || null }
        : { parentName2: name, parentPhone2: phone })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["students", "detail", studentId] })
      await queryClient.invalidateQueries({ queryKey: ["students", "list"] })
      setEditing(false)
      toast({ title: "Contact parent mis à jour" })
    },
    onError: () => toast({ title: "Erreur", description: "Impossible de mettre à jour ce contact.", variant: "destructive" }),
  })

  const startEditing = () => { setDraft(values); setEditing(true) }
  const cancel = () => { setDraft(values); setEditing(false) }

  if (!editing && !hasParent(values)) {
    return (
      <section className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-5 text-center" aria-label={title}>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="text-sm text-muted-foreground">Aucun deuxième contact enregistré.</p>
        {canEdit ? <Button type="button" variant="outline" className="min-h-11" onClick={startEditing}><UserPlus className="mr-2 h-4 w-4" />Ajouter un parent</Button> : null}
      </section>
    )
  }

  if (!editing) {
    return (
      <SectionCard
        title={title}
        actions={<>
          {accessAccount?.accessSentAt ? <ToneBadge tone="success">Identifiants envoyés</ToneBadge> : null}
          {canEdit ? <Button type="button" variant="outline" className="min-h-11" onClick={startEditing}>Modifier</Button> : null}
        </>}
      >
        <dl className="space-y-2">
          <div><dt className="text-xs text-muted-foreground">Nom complet</dt><dd className="font-semibold">{values.name || "—"}</dd></div>
          <div>
            <dt className="text-xs text-muted-foreground">Téléphone</dt>
            <dd>{values.phone ? <a href={phoneHref(values.phone)} className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-2 hover:underline">{formatIvorianPhone(values.phone)}</a> : <span className="font-semibold">—</span>}</dd>
          </div>
          {slot === "primary" ? <div><dt className="text-xs text-muted-foreground">Email</dt><dd className="font-semibold">{values.email || "—"}</dd></div> : null}
        </dl>
      </SectionCard>
    )
  }

  return (
    <form
      className="space-y-4 rounded-lg border-2 border-primary bg-card p-4 sm:p-5"
      aria-label={`${title} · modification`}
      onSubmit={(event) => { event.preventDefault(); if (dirty && phoneValid && emailValid) save.mutate() }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">{title} · modification</h3>
        {dirty ? <ToneBadge tone="warning">Modifications non enregistrées</ToneBadge> : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-name`}>Nom complet</Label>
        <Input id={`${idPrefix}-name`} className="min-h-11" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-phone`}>Téléphone</Label>
        <PhoneInput id={`${idPrefix}-phone`} className="min-h-11" value={draft.phone} aria-invalid={!phoneValid} aria-describedby={`${idPrefix}-phone-help`} onValueChange={(phone) => setDraft({ ...draft, phone })} />
        <p id={`${idPrefix}-phone-help`} className={cn("text-xs", phoneValid ? "text-muted-foreground" : "text-destructive")}>
          {phoneValid ? "Le téléphone identifie le compte : le modifier peut rattacher un autre compte existant." : PHONE_INVALID_MESSAGE}
        </p>
      </div>
      {slot === "primary" ? (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-email`}>Email (facultatif)</Label>
          <Input id={`${idPrefix}-email`} className="min-h-11" type="email" inputMode="email" placeholder="parent@exemple.com" value={draft.email} aria-invalid={!emailValid} onChange={(event) => setDraft({ ...draft, email: event.target.value })} />
          {!emailValid ? <p className="text-xs text-destructive">Format email invalide.</p> : null}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={cancel} disabled={save.isPending}>Annuler</Button>
        <Button type="submit" className="min-h-11" disabled={!dirty || !phoneValid || !emailValid || save.isPending}>{save.isPending ? "Enregistrement…" : "Enregistrer"}</Button>
      </div>
    </form>
  )
}

export function ParentsTab({ studentId, student, canEdit, canManageAccess }: ParentsTabProps) {
  const studentLabels = useStudentLabels()
  const [target, setTarget] = useState<(ParentAccessDialogTarget & { initialAccess: boolean }) | null>(null)
  const accessQuery = useQuery({
    queryKey: ["students", "parent-access", studentId],
    queryFn: () => getStudentParentAccess(studentId),
    enabled: canManageAccess,
  })
  const primary = valuesOf(student, "primary")
  const accounts = accessQuery.data?.parents ?? []
  const primaryAccount = primary.phone ? accounts.find((account) => normalizeIvorianPhone(account.phone) === primary.phone) : undefined

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {/* key : l'édition repart des valeurs enregistrées quand la fiche est rechargée. */}
        <ParentCard key={`primary-${primary.name}-${primary.phone}-${primary.email}`} slot="primary" title="Parent principal" studentId={studentId} values={primary} canEdit={canEdit} accessAccount={primaryAccount} />
        <ParentCard key={`secondary-${student.parentName2}-${student.parentPhone2}`} slot="secondary" title="Parent secondaire" studentId={studentId} values={valuesOf(student, "secondary")} canEdit={canEdit} />
      </div>

      <Alert>
        <AlertDescription>
          Le parent principal correspond à un compte réel. Le compte est créé ou réutilisé selon le téléphone ; les accès sont envoyés uniquement lorsqu’un nouveau compte est créé.
        </AlertDescription>
      </Alert>

      {canManageAccess && accessQuery.isError ? (
        <QueryErrorState title="Accès parent indisponibles" message={`Impossible de charger les comptes parents liés à cet ${studentLabels.singularLower}.`} onRetry={() => void accessQuery.refetch()} isRetrying={accessQuery.isFetching} />
      ) : null}
      {canManageAccess && accessQuery.data?.available ? (
        <SectionCard title="Identifiants du portail parent" subtitle={`Envoyez ou réinitialisez l’accès des comptes parents liés à cet ${studentLabels.singularLower}.`}>
          {accounts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun compte parent éligible n’est lié à un {studentLabels.singularLower} confirmé.</p>
          ) : (
            <ul className="space-y-2">
              {accounts.map((parent) => (
                <li key={parent.id} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{parent.fullName}</p>
                    <p className="truncate text-sm text-muted-foreground">{formatIvorianPhone(parent.phone)}</p>
                    {parent.accessPending ? <p className="text-xs text-muted-foreground">Identifiants déjà en file d’envoi</p> : null}
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 shrink-0"
                    disabled={parent.accessPending}
                    onClick={() => setTarget({ parent_id: parent.id, full_name: parent.fullName, phone: parent.phone, email: parent.email, initialAccess: !parent.accessSentAt })}
                  >
                    {parent.accessPending ? "Envoi en cours" : parent.accessSentAt ? "Réinitialiser l’accès" : "Envoyer les identifiants"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      ) : null}

      {target ? (
        <ParentAccessResetDialog
          parent={target}
          initialAccess={target.initialAccess}
          statusScopeKey={`student-${studentId}`}
          onClose={() => setTarget(null)}
          resetAccess={(parentId, channels, manualOnly, signal) => resetStudentParentAccess(studentId, parentId, channels, manualOnly, signal)}
          getStatuses={(parentId, rotationId) => getStudentParentAccessStatuses(studentId, parentId, rotationId)}
          onSuccess={() => accessQuery.refetch()}
        />
      ) : null}
    </div>
  )
}
