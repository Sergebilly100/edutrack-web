import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Plus, Trash } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { useToast } from "@/components/ui/use-toast"
import type { StudentItem } from "@/modules/students/students.api"
import { formatFcfa } from "@/shared/utils/formatting"
import { getStudentTuitionSchedule, grantTuitionOverride, replaceTuitionOverride, saveStudentTuitionSchedule, type AgreementRegisterEntry } from "../finance.api"
import { EMPTY_ENROLLMENT_MINIMUM, enrollmentMinimumValue, isEnrollmentMinimumValid } from "../enrollment-minimum"
import { Metric } from "./AgreementActionDialog"
import { EnrollmentMinimumField } from "./EnrollmentMinimumField"
import { StudentSearch } from "./StudentSearch"
import { userMessageOf } from "@/shared/api/api-error"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

type Installment = { dueDate: string; amount: number }

/** Élève imposé par l'écran appelant (ex. ligne de la liste des inscriptions) : pas de recherche. */
export type LockedAgreementStudent = { id: string; label: string; pendingEnrollment: boolean }

type AgreementModalProps = {
  schoolYearId: string
  editing: AgreementRegisterEntry | null
  open: boolean
  onChange: (open: boolean) => void
  lockedStudent?: LockedAgreementStudent | null
}

const isPendingEnrollment = (status: AgreementRegisterEntry["enrollment_status"]): boolean => status === "pending_cashier" || status === "pending_dossier"

/** Sélection de l'élève : celui de la ligne modifiée, celui imposé par l'écran, ou celui choisi dans la recherche. */
function StudentField({ schoolYearId, editing, lockedStudent, student, onChange }: { schoolYearId: string; editing: AgreementRegisterEntry | null; lockedStudent?: LockedAgreementStudent | null; student: StudentItem | null; onChange: (student: StudentItem | null) => void }) {
  const studentLabels = useStudentLabels()
  const fixedLabel = editing ? `${editing.student_name} · ${editing.matricule ?? "Sans matricule"}` : lockedStudent?.label
  return (
    <div>
      <Label id="agreement-student-label">{studentLabels.singular}</Label>
      <div className="mt-2">
        {fixedLabel ? <p aria-labelledby="agreement-student-label" className="rounded-md border bg-muted/40 px-3 py-2 text-sm font-medium">{fixedLabel}</p> : <StudentSearch schoolYearId={schoolYearId} includePendingEnrollments value={student} onChange={onChange} ariaLabel={`${studentLabels.singular} (nom ou matricule)`} />}
      </div>
    </div>
  )
}

/** Frais de l'élève pour l'année : reste à planifier, échéancier actif et minimum de caisse déjà fixé. */
function useAgreementContext(schoolYearId: string, studentId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["finance", "new-schedule", schoolYearId, studentId],
    queryFn: () => getStudentTuitionSchedule(studentId!, schoolYearId),
    enabled: enabled && Boolean(studentId),
  })
}

export function NewOverrideModal({ schoolYearId, editing, open, onChange, lockedStudent = null }: AgreementModalProps) {
  const studentLabels = useStudentLabels()
  const client = useQueryClient()
  const { toast } = useToast()
  const [student, setStudent] = useState<StudentItem | null>(null)
  const [type, setType] = useState<"discount" | "total">("discount")
  const [amount, setAmount] = useState("")
  const [reason, setReason] = useState("")
  const [minimum, setMinimum] = useState(EMPTY_ENROLLMENT_MINIMUM)
  const resetForm = () => { setStudent(null); setType("discount"); setAmount(""); setReason(""); setMinimum(EMPTY_ENROLLMENT_MINIMUM) }
  const close = (next: boolean) => { if (!next) resetForm(); onChange(next) }
  useEffect(() => {
    if (open && editing) {
      setType(editing.override_total_amount > 0 ? "total" : "discount")
      setAmount(String(editing.override_total_amount > 0 ? editing.override_total_amount : editing.discount_amount))
      setReason("")
      setStudent(null)
    }
  }, [editing, open])
  const studentId = editing?.student_id ?? lockedStudent?.id ?? student?.id
  const pending = editing ? isPendingEnrollment(editing.enrollment_status) : lockedStudent ? lockedStudent.pendingEnrollment : student?.pendingEnrollment === true
  const context = useAgreementContext(schoolYearId, studentId, open && pending)
  const minimumValue = enrollmentMinimumValue(minimum, pending)
  const chooseStudent = (next: StudentItem | null) => { setStudent(next); setMinimum(EMPTY_ENROLLMENT_MINIMUM) }
  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        studentId: studentId!,
        schoolYearId,
        ...(type === "discount" ? { discountAmount: Number(amount) } : { overrideTotalAmount: Number(amount) }),
        ...(minimumValue !== undefined ? { enrollmentMinimumAmount: minimumValue } : {}),
        reason: reason.trim(),
      }
      return editing ? replaceTuitionOverride(payload) : grantTuitionOverride(payload)
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["finance"] })
      await client.invalidateQueries({ queryKey: ["enrollments"] })
      toast({ title: editing ? "Ajustement remplacé" : "Ajustement enregistré", description: editing ? "L’ancien ajustement est conservé dans l’historique." : pending ? "Il s’appliquera à la confirmation de l’inscription en caisse." : "Le registre et le dossier financier ont été actualisés." })
      close(false)
    },
    onError: (error) => toast({ title: "Ajustement impossible", description: userMessageOf(error, "Vérifiez les informations saisies."), variant: "destructive" }),
  })
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Modifier l’ajustement individuel" : "Nouvel ajustement individuel"}</DialogTitle>
          <DialogDescription>{editing ? "Le nouvel ajustement remplacera l’accord actif, sans effacer son historique." : `Cette décision est tracée et recalcule le montant dû de l’${studentLabels.singularLower}.`}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <StudentField schoolYearId={schoolYearId} editing={editing} lockedStudent={lockedStudent} student={student} onChange={chooseStudent} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="agreement-override-type">Type</Label>
              <Select value={type} onValueChange={(value) => setType(value as "discount" | "total")}>
                <SelectTrigger id="agreement-override-type" className="mt-2 min-h-12"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="discount">Remise sur frais</SelectItem>
                  <SelectItem value="total">Montant total personnalisé</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="agreement-override-amount">Montant FCFA</Label>
              <Input id="agreement-override-amount" className="mt-2 min-h-12" inputMode="numeric" value={amount} onChange={(event) => setAmount(event.target.value.replace(/\D/g, ""))} />
            </div>
          </div>
          {pending ? <EnrollmentMinimumField value={minimum} onChange={setMinimum} editing={Boolean(editing)} current={context.data?.enrollmentMinimumAmount} /> : null}
          <div>
            <Label htmlFor="agreement-override-reason">{editing ? "Motif de la modification obligatoire" : "Motif obligatoire"}</Label>
            <Textarea id="agreement-override-reason" className="mt-2" value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>Annuler</Button>
          <Button disabled={!studentId || Number(amount) <= 0 || !reason.trim() || !isEnrollmentMinimumValid(minimum, pending) || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? "Enregistrement…" : editing ? "Remplacer l’ajustement" : "Accorder"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function NewScheduleModal({ schoolYearId, editing, open, onChange, lockedStudent = null }: AgreementModalProps) {
  const client = useQueryClient()
  const { toast } = useToast()
  const [student, setStudent] = useState<StudentItem | null>(null)
  const [reason, setReason] = useState("")
  const [steps, setSteps] = useState<Installment[]>([{ dueDate: "", amount: 0 }])
  const [minimum, setMinimum] = useState(EMPTY_ENROLLMENT_MINIMUM)
  const resetForm = () => { setStudent(null); setReason(""); setSteps([{ dueDate: "", amount: 0 }]); setMinimum(EMPTY_ENROLLMENT_MINIMUM) }
  const close = (next: boolean) => { if (!next) resetForm(); onChange(next) }
  const studentId = editing?.student_id ?? lockedStudent?.id ?? student?.id
  const pending = editing ? isPendingEnrollment(editing.enrollment_status) : lockedStudent ? lockedStudent.pendingEnrollment : student?.pendingEnrollment === true
  const current = useAgreementContext(schoolYearId, studentId, open)
  const chooseStudent = (next: StudentItem | null) => { setStudent(next); setMinimum(EMPTY_ENROLLMENT_MINIMUM) }
  useEffect(() => {
    if (!open || !editing || !current.data) return
    if (!current.data.agreement?.scheduleSteps.length) { setSteps([]); return }
    let previousCumulative = current.data.confirmedPaid
    setSteps(current.data.agreement.scheduleSteps.map((step) => {
      const amount = Math.max(0, step.cumulativeAmountExpected - previousCumulative)
      previousCumulative = step.cumulativeAmountExpected
      return { dueDate: step.dueDate, amount }
    }))
    setReason("")
  }, [editing?.id, current.data?.agreement?.id, current.data?.confirmedPaid, open])
  const remainingToPlan = current.data?.remainingToPlan ?? 0
  const total = steps.reduce((sum, step) => sum + step.amount, 0)
  const hasActualSchedule = !editing || Boolean(current.data?.agreement?.scheduleSteps.length)
  const minimumIsValid = isEnrollmentMinimumValid(minimum, pending, remainingToPlan)
  const valid = Boolean(
    studentId && current.isSuccess && hasActualSchedule && steps.length > 0 && reason.trim() && remainingToPlan > 0 && total === remainingToPlan && minimumIsValid
      && steps.every((step, index) => step.dueDate && step.amount > 0 && (!steps[index - 1] || step.dueDate > steps[index - 1]!.dueDate)),
  )
  const minimumValue = enrollmentMinimumValue(minimum, pending)
  const mutation = useMutation({
    mutationFn: () => saveStudentTuitionSchedule({
      studentId: studentId!,
      schoolYearId,
      reason: reason.trim(),
      installments: steps,
      ...(minimumValue !== undefined ? { enrollmentMinimumAmount: minimumValue } : {}),
    }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["finance"] })
      await client.invalidateQueries({ queryKey: ["enrollments"] })
      toast({ title: editing ? "Échéancier remplacé" : "Échéancier négocié enregistré", description: editing ? "L’ancien échéancier reste disponible dans l’historique." : pending ? "Il s’appliquera à la confirmation de l’inscription en caisse." : "Les échéances et les relances ont été recalculées." })
      close(false)
    },
    onError: (error) => toast({ title: "Échéancier impossible", description: userMessageOf(error, "Vérifiez les dates et les montants."), variant: "destructive" }),
  })
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[85dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Modifier l’échéancier négocié" : current.data?.agreement ? "Remplacer l’échéancier négocié" : "Nouvel échéancier négocié"}</DialogTitle>
          <DialogDescription>Seul le reste à payer est planifié : les paiements déjà confirmés ne sont jamais reprogrammés.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <StudentField schoolYearId={schoolYearId} editing={editing} lockedStudent={lockedStudent} student={student} onChange={chooseStudent} />
          {studentId ? current.isLoading ? <Skeleton className="h-24 w-full" /> : (
            <>
              <div className="grid gap-3 rounded-lg bg-muted/50 p-3 sm:grid-cols-2">
                <Metric label="Frais de scolarité" value={formatFcfa(current.data?.totalTuitionAmount ?? 0)} />
                <Metric label="Déjà encaissé" value={formatFcfa(current.data?.confirmedPaid ?? 0)} />
                <Metric label="Total à couvrir" value={formatFcfa(remainingToPlan)} />
                <Metric label="Total saisi" value={formatFcfa(total)} />
              </div>
              {editing && !hasActualSchedule ? <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">Le calendrier de cet échéancier n’est pas disponible. Aucune échéance n’est inventée ; actualisez le registre avant de le modifier.</p> : null}
              {current.data?.agreement && !editing ? <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">Un échéancier actif existe. L’enregistrement le remplacera de façon atomique ; l’ancien restera consultable dans l’historique.</p> : null}
              {remainingToPlan <= 0 ? <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">Aucun échéancier ne peut être créé : il ne reste aucun montant de scolarité à planifier.</p> : null}
            </>
          ) : null}
          {pending && studentId && current.isSuccess ? <EnrollmentMinimumField value={minimum} onChange={setMinimum} max={remainingToPlan} editing={Boolean(editing)} current={current.data?.enrollmentMinimumAmount} /> : null}
          <div>
            <Label htmlFor="agreement-schedule-reason">{editing ? "Motif de la modification obligatoire" : "Motif obligatoire"}</Label>
            <Textarea id="agreement-schedule-reason" className="mt-2" value={reason} maxLength={1000} onChange={(event) => setReason(event.target.value)} />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium leading-none">Échéances</p>
              <Button type="button" size="sm" variant="outline" disabled={Boolean(editing && !hasActualSchedule)} onClick={() => setSteps((items) => [...items, { dueDate: "", amount: 0 }])}><Plus className="mr-1 h-4 w-4" />Ajouter</Button>
            </div>
            {steps.map((step, index) => (
              <div role="group" aria-label={`Échéance ${index + 1}`} className="grid grid-cols-[1fr_1fr_auto] gap-2" key={index}>
                <Input type="date" aria-label={`Date de l’échéance ${index + 1}`} value={step.dueDate} onChange={(event) => setSteps((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, dueDate: event.target.value } : item))} />
                <Input inputMode="numeric" aria-label={`Montant de l’échéance ${index + 1} (FCFA)`} placeholder="Montant FCFA" value={step.amount || ""} onChange={(event) => setSteps((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, amount: Number(event.target.value.replace(/\D/g, "")) } : item))} />
                <Button type="button" className="min-h-9 w-9" variant="destructive" aria-label={`Supprimer l’échéance ${index + 1}`} disabled={steps.length === 1} onClick={() => setSteps((items) => items.filter((_, itemIndex) => itemIndex !== index))}><Trash className="h-4 w-4" /></Button>
              </div>
            ))}
          </div>
          {studentId && current.isSuccess && total !== remainingToPlan ? <p className="text-sm text-amber-700">{formatFcfa(Math.abs(remainingToPlan - total))}{total > remainingToPlan ? " en trop" : " reste à planifier"}.</p> : null}
        </div>
        <DialogFooter className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => close(false)}>Annuler</Button>
          <Button disabled={!valid || mutation.isPending} onClick={() => mutation.mutate()}>{mutation.isPending ? "Enregistrement…" : editing || current.data?.agreement ? "Remplacer l’échéancier" : "Enregistrer"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
