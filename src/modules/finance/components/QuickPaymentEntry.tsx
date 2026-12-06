import { formatPersonName } from "@/shared/utils/person-name"
import { useMemo, useRef, useState } from "react"
import { CheckCircle2, CircleAlert, CornerDownLeft, Loader2, Plus, RotateCcw } from "lucide-react"
import { useQueryClient } from "@tanstack/react-query"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useToast } from "@/components/ui/use-toast"
import type { StudentItem } from "@/modules/students/students.api"
import { formatFcfa } from "@/shared/utils/formatting"
import { addDaysIso, todayInBusinessTimezone } from "@/shared/lib/business-date"
import { generateId } from "@/shared/utils/generateId"
import { getFinancialStatus, recordPayment, type PaymentMethod } from "../finance.api"
import { StudentSearch } from "./StudentSearch"
import { userMessageOf } from "@/shared/api/api-error"
import { readPaymentDuplicate } from "../payment-duplicate"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

type EntryRow = {
  id: string
  student: StudentItem | null
  amount: string
  reference: string
  status: "draft" | "saving" | "saved" | "error"
  error?: string
  /** Le serveur a signalé un paiement ressemblant : la ligne n'est enregistrée qu'après confirmation explicite. */
  possibleDuplicate?: boolean
  debtRemainingDue?: number
  debtLoading?: boolean
}

const newRow = (): EntryRow => ({ id: generateId(), student: null, amount: "", reference: "", status: "draft" })

const methodLabels: Record<PaymentMethod, string> = {
  cash: "Espèces",
  mobile_money: "Mobile Money manuel",
  bank_transfer: "Virement bancaire",
}

/** Fenêtre de rétrodatage acceptée par l'API (même constante côté serveur : PAYMENT_BACKDATE_MAX_DAYS). */
export const PAYMENT_BACKDATE_MAX_DAYS = 30

type QuickPaymentEntryProps = {
  schoolYearId: string
  schoolYearLabel: string
  /** Début de l'année affichée : la date d'un paiement ne peut pas la précéder. */
  schoolYearStartDate?: string
  /** Élève pré-sélectionné sur la première ligne (ex. depuis le détail financier). */
  initialStudent?: StudentItem | null
}

export function QuickPaymentEntry({ schoolYearId, schoolYearLabel, schoolYearStartDate, initialStudent = null }: QuickPaymentEntryProps) {
  const studentLabels = useStudentLabels()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [method, setMethod] = useState<PaymentMethod>("cash")
  // Date des paiements de la feuille (saisie de paiements reçus les jours précédents) : aujourd'hui par défaut.
  const today = todayInBusinessTimezone()
  const [paymentDate, setPaymentDate] = useState(today)
  const windowStart = addDaysIso(today, -PAYMENT_BACKDATE_MAX_DAYS)
  const oldestDate = schoolYearStartDate && schoolYearStartDate > windowStart ? schoolYearStartDate : windowStart
  const dateInvalid = !paymentDate || paymentDate > today || paymentDate < oldestDate
  const isBackdated = !dateInvalid && paymentDate !== today
  const [rows, setRows] = useState<EntryRow[]>(() => [{ ...newRow(), student: initialStudent }])
  // Tableau (bureau) et cartes (téléphone) sont rendus tous les deux : on focalise
  // le champ visible. Retour Serge (14/11) : passer d'un champ à l'autre sans souris.
  const fieldRefs = useRef(new Map<string, HTMLInputElement>())
  const pendingRowIds = useRef(new Set<string>())
  const fieldRef = (rowId: string, field: "student" | "amount", layout: "table" | "card") => (element: HTMLInputElement | null) => {
    const key = `${rowId}:${field}:${layout}`
    if (element) fieldRefs.current.set(key, element)
    else fieldRefs.current.delete(key)
  }
  const focusField = (rowId: string, field: "student" | "amount") => requestAnimationFrame(() => {
    const candidates = (["table", "card"] as const).map((layout) => fieldRefs.current.get(`${rowId}:${field}:${layout}`))
    const visible = candidates.find((element) => element && element.offsetParent !== null) ?? candidates.find(Boolean)
    visible?.focus()
    if (field === "amount") visible?.select()
  })

  const savedRows = rows.filter((row) => row.status === "saved")
  const savedTotal = useMemo(
    () => savedRows.reduce((sum, row) => sum + Number(row.amount || 0), 0),
    [savedRows],
  )

  const updateRow = (id: string, patch: Partial<EntryRow>) => {
    setRows((current) => current.map((row) => row.id === id ? { ...row, ...patch } : row))
  }

  const selectStudent = async (rowId: string, student: StudentItem | null) => {
    updateRow(rowId, { student, amount: "", status: "draft", error: undefined, possibleDuplicate: false, debtRemainingDue: undefined, debtLoading: Boolean(student?.blockedReEnrollment) })
    if (!student?.blockedReEnrollment) return
    if (!student.paymentSchoolYearId) {
      updateRow(rowId, { debtLoading: false, error: "L’année de la dette est indisponible." })
      return
    }
    try {
      const debt = await getFinancialStatus(student.id, student.paymentSchoolYearId)
      setRows((current) => current.map((row) => row.id === rowId && row.student?.id === student.id
        ? { ...row, debtLoading: false, debtRemainingDue: debt.remainingDue,
          amount: row.amount || (debt.remainingDue > 0 ? String(debt.remainingDue) : ""),
          error: debt.remainingDue > 0 ? undefined : "Cette dette est déjà soldée. Actualisez la recherche." }
        : row))
    } catch (error) {
      setRows((current) => current.map((row) => row.id === rowId && row.student?.id === student.id
        ? { ...row, debtLoading: false, error: userMessageOf(error, "Impossible de lire le solde de cette dette.") }
        : row))
    }
  }

  const focusRow = (id: string) => focusField(id, "student")

  const addRowAfter = (id?: string) => {
    const created = newRow()
    setRows((current) => {
      if (!id) return [...current, created]
      const index = current.findIndex((row) => row.id === id)
      return [...current.slice(0, index + 1), created, ...current.slice(index + 1)]
    })
    focusRow(created.id)
  }

  const saveRow = async (row: EntryRow, options: { confirmDuplicate?: boolean } = {}) => {
    if (row.status === "saved" || pendingRowIds.current.has(row.id)) return
    const amount = Number(row.amount)
    if (dateInvalid) {
      updateRow(row.id, { status: "error", error: "Choisissez une date de paiement valide (pas dans le futur, au plus 30 jours en arrière)." })
      return
    }
    if (!row.student || !Number.isFinite(amount) || amount <= 0) {
      updateRow(row.id, { status: "error", error: `Sélectionnez un ${studentLabels.singularLower} et saisissez un montant positif.` })
      focusField(row.id, row.student ? "amount" : "student")
      return
    }
    if (row.student.blockedReEnrollment) {
      if (row.debtLoading || row.debtRemainingDue === undefined || !row.student.paymentSchoolYearId) {
        updateRow(row.id, { status: "error", error: "Attendez la vérification du solde de l’année précédente." })
        return
      }
      if (row.debtRemainingDue <= 0 || amount > row.debtRemainingDue) {
        updateRow(row.id, { status: "error", error: `Le montant doit être au plus égal au solde de ${formatFcfa(row.debtRemainingDue)}.` })
        focusField(row.id, "amount")
        return
      }
    }

    pendingRowIds.current.add(row.id)
    updateRow(row.id, { status: "saving", error: undefined, possibleDuplicate: false })
    try {
      const result = await recordPayment({
        studentId: row.student.id,
        schoolYearId: row.student.paymentSchoolYearId ?? schoolYearId,
        amount,
        method,
        ...(row.reference.trim() ? { schoolReceiptReference: row.reference.trim() } : {}),
        ...(isBackdated ? { paymentDate } : {}),
        ...(options.confirmDuplicate ? { confirmDuplicate: true } : {}),
      })
      updateRow(row.id, { status: "saved", debtRemainingDue: row.student.blockedReEnrollment ? result.financialStatus.remainingDue : undefined })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["finance", "payments"] }),
        queryClient.invalidateQueries({ queryKey: ["finance", "student-search"] }),
        queryClient.invalidateQueries({ queryKey: ["enrollments"] }),
      ])
      toast({
        title: row.student.blockedReEnrollment && result.financialStatus.remainingDue === 0 ? "Dette soldée, réinscription débloquée" : "Paiement enregistré",
        description: `${formatPersonName({ lastName: row.student.lastName, firstName: row.student.firstName })} · ${formatFcfa(amount)}${row.student.blockedReEnrollment ? ` · dette ${row.student.paymentSchoolYearLabel ?? "antérieure"}` : ""}`,
      })
      const index = rows.findIndex((item) => item.id === row.id)
      const next = rows[index + 1]
      if (next) focusRow(next.id)
      else addRowAfter(row.id)
    } catch (error) {
      const duplicate = readPaymentDuplicate(error)
      updateRow(row.id, {
        status: "error",
        error: userMessageOf(error, "Le paiement n’a pas pu être enregistré."),
        possibleDuplicate: duplicate?.kind === "probable",
      })
      if (duplicate) toast({ title: "Paiement déjà dans le système", description: "Vérifiez le message sur la ligne.", variant: "destructive" })
      focusField(row.id, "amount")
    } finally {
      pendingRowIds.current.delete(row.id)
    }
  }

  const resetSession = () => {
    const first = newRow()
    setPaymentDate(today)
    setRows([first])
    focusRow(first.id)
  }

  const rowStatus = (row: EntryRow) => {
    if (row.status === "saving") return <Loader2 className="h-4 w-4 animate-spin text-primary" aria-label="Enregistrement en cours" />
    if (row.status === "saved") return <CheckCircle2 className="h-4 w-4 text-green-600" aria-label="Paiement enregistré" />
    if (row.status === "error") return <CircleAlert className="h-4 w-4 text-red-600" aria-label="Erreur" />
    return <span className="h-2 w-2 rounded-full bg-muted-foreground/40" aria-label="Ligne à compléter" />
  }

  const rowError = (row: EntryRow, className: string) => row.error ? (
    <div className="mt-1 space-y-2">
      <p role="alert" className={className}>{row.error}</p>
      {row.possibleDuplicate ? (
        <Button type="button" variant="outline" size="sm" className="min-h-12 whitespace-normal" onClick={() => void saveRow(row, { confirmDuplicate: true })}>
          C’est un second versement : enregistrer
        </Button>
      ) : null}
    </div>
  ) : null

  return (
    <section className="space-y-5">
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm" data-tour="finance-entry-form">
        <div className="bg-[var(--surface-chrome)] px-4 py-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-4 pb-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl space-y-1">
              <h2 className="text-lg font-semibold">Saisie rapide</h2>
              <p className="text-xs text-muted-foreground">
                Recherchez un inscrit confirmé ou une réinscription bloquée par un impayé. Pour un dossier bloqué, le règlement est affecté à l’année de la dette.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-[minmax(15rem,1fr)_minmax(10rem,auto)_auto] lg:min-w-[40rem]">
              <div className="space-y-1.5">
                <Label htmlFor="quick-payment-method">Mode appliqué aux nouvelles lignes</Label>
                <Select value={method} onValueChange={(value) => setMethod(value as PaymentMethod)}>
                  <SelectTrigger id="quick-payment-method" className="min-h-10" data-tour="finance-entry-method"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(methodLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quick-payment-date">Date du paiement</Label>
                <Input
                  id="quick-payment-date"
                  type="date"
                  className="min-h-10"
                  value={paymentDate}
                  min={oldestDate}
                  max={today}
                  aria-invalid={dateInvalid}
                  aria-describedby="quick-payment-date-help"
                  disabled={rows.some((row) => row.status === "saving")}
                  onChange={(event) => setPaymentDate(event.target.value)}
                  data-tour="finance-entry-date"
                />
              </div>
              <div className="flex items-end">
                <Button type="button" variant="outline" className="min-h-10 w-full" onClick={resetSession} disabled={rows.some((row) => row.status === "saving")}>
                  <RotateCcw className="mr-2 h-4 w-4" />Nouvelle session
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <p id="quick-payment-date-help" role={dateInvalid ? "alert" : undefined} className={dateInvalid ? "text-sm text-destructive" : isBackdated ? "rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" : "sr-only"}>
        {dateInvalid
          ? `La date doit être comprise entre le ${oldestDate.split("-").reverse().join("/")} et aujourd’hui.`
          : isBackdated
            ? `Paiements enregistrés à la date du ${paymentDate.split("-").reverse().join("/")} : ils seront marqués « rétrodaté » (heure non enregistrée) et la modification sera consignée.`
            : "Les paiements sont enregistrés à la date d’aujourd’hui."}
      </p>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg border bg-muted/30 px-4 py-3 text-sm">
        <span><strong>{savedRows.length}</strong> paiement{savedRows.length > 1 ? "s" : ""} enregistré{savedRows.length > 1 ? "s" : ""}</span>
        <span className="font-semibold tabular-nums text-primary">{formatFcfa(savedTotal)}</span>
        <span className="text-muted-foreground">Dossiers {schoolYearLabel} · dettes antérieures affectées à leur année</span>
        <span className="ml-auto hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex"><CornerDownLeft className="h-3.5 w-3.5" /> Entrée valide la ligne</span>
      </div>

      <div className="hidden overflow-visible rounded-lg border bg-card shadow-sm md:block" data-tour="finance-entry-table">
        <Table className="min-w-[780px] overflow-visible">
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="w-10 text-center">État</TableHead>
              <TableHead className="w-[42%]">{studentLabels.singular}</TableHead>
              <TableHead className="w-[20%]">Montant</TableHead>
              <TableHead>Référence paiement</TableHead>
              <TableHead className="w-28"><span className="sr-only">Action</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => (
              <TableRow key={row.id} className={row.status === "saved" ? "bg-green-50/50 dark:bg-green-950/10" : row.status === "error" ? "bg-red-50/40 dark:bg-red-950/10" : ""}>
                <TableCell className="text-center">{rowStatus(row)}</TableCell>
                <TableCell className="overflow-visible">
                  <StudentSearch
                    schoolYearId={schoolYearId}
                    includeBlockedReEnrollments
                    compact
                    value={row.student}
                    disabled={row.status === "saving" || row.status === "saved"}
                    inputRef={fieldRef(row.id, "student", "table")}
                    onChange={(student) => { void selectStudent(row.id, student) }}
                    onSelected={() => focusField(row.id, "amount")}
                  />
                  {row.student?.blockedReEnrollment ? <p className="mt-1 text-xs text-amber-700">Dette {row.student.paymentSchoolYearLabel ?? "antérieure"} · {row.debtLoading ? "Vérification du solde…" : row.debtRemainingDue === undefined ? "Solde indisponible" : `Reste à régler : ${formatFcfa(row.debtRemainingDue)}`}</p> : null}
                  {rowError(row, "max-w-md whitespace-normal text-xs text-red-600")}
                </TableCell>
                <TableCell>
                  <Input
                    ref={fieldRef(row.id, "amount", "table")}
                    aria-label={`Montant ligne ${index + 1}`}
                    inputMode="numeric"
                    enterKeyHint="done"
                    className="h-10 tabular-nums"
                    placeholder="Ex. 25 000"
                    value={row.amount}
                    disabled={row.status === "saving" || row.status === "saved"}
                    onChange={(event) => updateRow(row.id, { amount: event.target.value.replace(/\D/g, ""), status: "draft", error: undefined, possibleDuplicate: false })}
                    onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void saveRow(row) } }}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    aria-label={`Référence école ligne ${index + 1}`}
                    className="h-10"
                    placeholder="Facultatif"
                    value={row.reference}
                    disabled={row.status === "saving" || row.status === "saved"}
                    onChange={(event) => updateRow(row.id, { reference: event.target.value, status: "draft", error: undefined, possibleDuplicate: false })}
                    onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void saveRow(row) } }}
                  />
                </TableCell>
                <TableCell className="text-right">
                  {row.status === "saved" ? <Badge variant="outline" className="border-green-200 bg-green-50 text-green-700">Validé</Badge> : (
                    <Button type="button" size="sm" variant="outline" className="min-h-10" disabled={row.status === "saving"} onClick={() => void saveRow(row)}>
                      Valider
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="space-y-3 md:hidden">
        {rows.map((row, index) => (
          <div key={row.id} className="space-y-3 rounded-lg border bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between"><span className="text-sm font-medium">Paiement {index + 1}</span>{rowStatus(row)}</div>
            <StudentSearch schoolYearId={schoolYearId} includeBlockedReEnrollments value={row.student} disabled={row.status === "saving" || row.status === "saved"} inputRef={fieldRef(row.id, "student", "card")} onChange={(student) => { void selectStudent(row.id, student) }} onSelected={() => focusField(row.id, "amount")} />
            {row.student?.blockedReEnrollment ? <p className="text-xs text-amber-700">Dette {row.student.paymentSchoolYearLabel ?? "antérieure"} · {row.debtLoading ? "Vérification du solde…" : row.debtRemainingDue === undefined ? "Solde indisponible" : `Reste à régler : ${formatFcfa(row.debtRemainingDue)}`}</p> : null}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label htmlFor={`amount-${row.id}`}>Montant</Label><Input ref={fieldRef(row.id, "amount", "card")} id={`amount-${row.id}`} inputMode="numeric" enterKeyHint="done" value={row.amount} disabled={row.status === "saving" || row.status === "saved"} onChange={(event) => updateRow(row.id, { amount: event.target.value.replace(/\D/g, ""), status: "draft", error: undefined, possibleDuplicate: false })} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void saveRow(row) } }} /></div>
              <div className="space-y-1.5"><Label htmlFor={`reference-${row.id}`}>Référence</Label><Input id={`reference-${row.id}`} enterKeyHint="done" value={row.reference} disabled={row.status === "saving" || row.status === "saved"} onChange={(event) => updateRow(row.id, { reference: event.target.value, status: "draft", error: undefined, possibleDuplicate: false })} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void saveRow(row) } }} /></div>
            </div>
            {rowError(row, "text-sm text-red-600")}
            {row.status === "saved" ? <div className="flex min-h-12 items-center gap-2 text-sm font-medium text-green-700"><CheckCircle2 className="h-4 w-4" />Paiement enregistré</div> : <Button type="button" className="min-h-12 w-full" disabled={row.status === "saving"} onClick={() => void saveRow(row)}>{row.status === "saving" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Enregistrer et continuer</Button>}
          </div>
        ))}
      </div>
      <div className="flex justify-end">
        <Button type="button" variant="default" className="min-h-10" onClick={() => addRowAfter()}><Plus className="mr-2 h-4 w-4" />Ajouter une ligne</Button>
      </div>

    </section>
  )
}
