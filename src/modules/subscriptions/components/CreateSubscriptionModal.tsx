import { useEffect, useMemo, useState } from "react"
import { addMonthsIso, todayInBusinessTimezone } from "@/shared/lib/business-date"
import { SchoolYearEndWarning } from "./SchoolYearEndWarning"
import { useQuery } from "@tanstack/react-query"
import { busyZoneClass } from "@/shared/components/BusyZone"
import { keepPreviousWithin } from "@/shared/lib/query-placeholder"
import { CheckCircle2, Copy, Lock, Search, TriangleAlert, UserCheck, UserPlus, X } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { useToast } from "@/components/ui/use-toast"
import { copyText } from "@/shared/utils/clipboard"
import {
  listEnrolledParents,
  listSubscriptionClasses,
  listSubscriptionClassStudents,
  type EnrolledParent,
} from "@/modules/subscriptions/subscriptions.api"
import { useDebounce } from "@/shared/hooks/useDebounce"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { userMessageOf } from "@/shared/api/api-error"
import { PAYMENT_METHOD_OPTIONS, ParentAvatar, Panel, RecapRow, WizardSteps } from "./subscription-ui"
import { formatIvorianPhone, PHONE_CI_REGEX, PHONE_INVALID_MESSAGE } from "@/shared/utils/phone"
import { PhoneInput } from "@/shared/components/PhoneInput"

type PaymentMethod = "cash" | "momo_mtn" | "momo_orange"
type DurationMonths = number

type StudentOption = {
  id: string
  fullName: string
  className: string
  registrationNumber: string | null
}

type CreateSubscriptionPayload = {
  full_name: string
  phone: string
  email?: string
  student_ids: string[]
  duration_months: DurationMonths
  payment_method: PaymentMethod
  paid_now: boolean
}

type CreateSubscriptionSuccess = {
  parent: { id: string; full_name: string; phone: string }
  subscription: { id: string; total_amount_fcfa: number; starts_at: string; ends_at: string }
  credentials: { phone: string; temp_password: string } | null
}

type SelectedParent = Pick<EnrolledParent, "full_name" | "phone" | "email">

type CreateSubscriptionModalProps = {
  /** Mois restants de l'année scolaire active (plafond de durée). */
  maxDurationMonths?: number
  schoolYearLabel?: string
  /** Fin de l'année scolaire active : un abonnement qui la dépasse est signalé (décision du 16/11). */
  schoolYearEndDate?: string
  /** Ouvre le dossier d'abonnement d'un parent déjà abonné (indépendant des filtres de la liste). */
  onViewExisting?: (parent: EnrolledParent) => void
  /** Renouvelle l'abonnement expiré d'un parent trouvé par la recherche (absent : pas de droit ou année terminée). */
  onRenew?: (parent: EnrolledParent) => void
  /** Texte placé dans la recherche de parent à l'ouverture (ex. téléphone d'un parent à réabonner). */
  initialParentSearch?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  smsUnitPriceFcfa: number | null
  isSubmitting?: boolean
  onSubmit: (payload: CreateSubscriptionPayload) => Promise<CreateSubscriptionSuccess>
  onGoToSettings?: () => void
}

const formatIsoDate = (isoDate: string) =>
  new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00.000Z`))

const formatFcfa = (value: number) =>
  `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(value)} FCFA`

const paymentMethodLabels: Record<PaymentMethod, string> = {
  cash: "Espèces",
  momo_mtn: "MTN MoMo",
  momo_orange: "Orange Money",
}

const emptyForm = {
  full_name: "",
  phone: "",
  email: "",
  student_ids: [] as string[],
  duration_months: 1 as DurationMonths,
  payment_method: "cash" as PaymentMethod,
  paid_now: true,
}

export default function CreateSubscriptionModal({
  maxDurationMonths,
  schoolYearLabel,
  schoolYearEndDate,
  onViewExisting,
  onRenew,
  initialParentSearch,
  open,
  onOpenChange,
  smsUnitPriceFcfa,
  isSubmitting = false,
  onSubmit,
  onGoToSettings,
}: CreateSubscriptionModalProps) {
  const studentLabels = useStudentLabels()
  const { toast } = useToast()
  const [step, setStep] = useState(1)
  const [form, setForm] = useState(emptyForm)
  const [selectedClassId, setSelectedClassId] = useState<string>("")
  const [studentSearch, setStudentSearch] = useState("")
  const [studentPage, setStudentPage] = useState(1)
  const [selectedStudentMap, setSelectedStudentMap] = useState<Record<string, StudentOption>>({})
  // Élèves déjà rattachés via le parent choisi : on n'affiche pas la liste de classe tant qu'on ne la demande pas.
  const [studentPickerOpen, setStudentPickerOpen] = useState(true)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [success, setSuccess] = useState<CreateSubscriptionSuccess | null>(null)
  const [parentMode, setParentMode] = useState<"existing" | "new">("existing")
  const [parentSearch, setParentSearch] = useState("")
  const [selectedParent, setSelectedParent] = useState<SelectedParent | null>(null)
  const [parentFormTouched, setParentFormTouched] = useState({
    fullName: false,
    phone: false,
    email: false,
  })

  useEffect(() => {
    if (open && initialParentSearch) setParentSearch(initialParentSearch)
  }, [open, initialParentSearch])

  const normalizedParentSearch = useDebounce(parentSearch.trim(), 300)
  const shouldSearchExistingParents =
    open && step === 1 && parentMode === "existing" && normalizedParentSearch.length >= 2
  const maxDuration = maxDurationMonths ?? 12

  const fullNameValid = form.full_name.trim().length >= 2
  const phoneValid = PHONE_CI_REGEX.test(form.phone.trim())
  const emailValid = form.email.trim().length === 0 || /.+@.+\..+/.test(form.email.trim())
  const studentsValid = form.student_ids.length > 0
  const priceConfigured = typeof smsUnitPriceFcfa === "number" && smsUnitPriceFcfa > 0

  const computedTotal = useMemo(() => {
    if (!smsUnitPriceFcfa) {
      return 0
    }
    return smsUnitPriceFcfa * form.student_ids.length * form.duration_months
  }, [form.duration_months, form.student_ids.length, smsUnitPriceFcfa])
  // Même calcul que l'API : début aujourd'hui, fin à la même date N mois plus tard.
  const projectedEndsAt = addMonthsIso(todayInBusinessTimezone(), form.duration_months)

  const classesQuery = useQuery({
    queryKey: ["subscriptions", "classes", "modal"],
    queryFn: () => listSubscriptionClasses(),
    enabled: open,
  })

  // Parents des élèves inscrits (même source que les dossiers d'inscription), pas seulement les abonnés existants.
  const enrolledParentsQuery = useQuery({
    queryKey: ["subscriptions", "enrolled-parents", normalizedParentSearch],
    queryFn: () => listEnrolledParents({ search: normalizedParentSearch, limit: 20 }),
    enabled: shouldSearchExistingParents,
    placeholderData: (previous) => previous,
  })

  const showStudentPicker = studentPickerOpen || form.student_ids.length === 0

  const classStudentsQuery = useQuery({
    queryKey: ["subscriptions", "students", "modal", selectedClassId, studentPage, studentSearch],
    queryFn: () =>
      listSubscriptionClassStudents({
        class_id: selectedClassId,
        page: studentPage,
        limit: 25,
        search: studentSearch.trim() || undefined,
      }),
    enabled: open && step === 2 && showStudentPicker && selectedClassId.length > 0,
    // Changement de page ou de recherche : on garde la liste précédente (atténuée). Changement de classe : on recharge.
    placeholderData: keepPreviousWithin((key) => key[3] === selectedClassId),
  })

  useEffect(() => {
    if (!open || step !== 2 || selectedClassId || !classesQuery.data?.length) {
      return
    }
    setSelectedClassId(classesQuery.data[0].id)
  }, [open, step, selectedClassId, classesQuery.data])

  const visibleStudents = useMemo(() => {
    return (classStudentsQuery.data?.data ?? []).map((item) => ({
      id: item.id,
      fullName: item.full_name,
      className: item.class_name,
      registrationNumber: item.registration_number,
    }))
  }, [classStudentsQuery.data?.data])
  const studentPagination = classStudentsQuery.data?.pagination
  const studentTotalPages = Math.max(1, studentPagination?.totalPages ?? 1)
  const studentTotal = studentPagination?.total ?? 0
  const studentPageStart =
    studentTotal === 0 ? 0 : ((studentPagination?.page ?? studentPage) - 1) * (studentPagination?.limit ?? 25) + 1
  const studentPageEnd = Math.min(
    (studentPagination?.page ?? studentPage) * (studentPagination?.limit ?? 25),
    studentTotal
  )
  const enrolledParents = shouldSearchExistingParents ? (enrolledParentsQuery.data?.data ?? []) : []

  const canGoStep2 =
    parentMode === "existing"
      ? selectedParent !== null
      : fullNameValid && phoneValid && emailValid
  const canGoStep3 = studentsValid && priceConfigured

  const resetState = () => {
    setStep(1)
    setForm(emptyForm)
    setSubmitError(null)
    setSuccess(null)
    setSelectedClassId("")
    setStudentSearch("")
    setStudentPage(1)
    setSelectedStudentMap({})
    setStudentPickerOpen(true)
    setParentMode("existing")
    setParentSearch("")
    setSelectedParent(null)
    setParentFormTouched({ fullName: false, phone: false, email: false })
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      resetState()
    }
    onOpenChange(nextOpen)
  }

  const handleStudentToggle = (student: StudentOption, checked: boolean) => {
    setForm((prev) => {
      if (checked) {
        return { ...prev, student_ids: [...new Set([...prev.student_ids, student.id])] }
      }
      return { ...prev, student_ids: prev.student_ids.filter((id) => id !== student.id) }
    })
    setSelectedStudentMap((prev) => {
      if (checked) {
        return { ...prev, [student.id]: student }
      }
      const next = { ...prev }
      delete next[student.id]
      return next
    })
  }

  const handleSubmit = async () => {
    setSubmitError(null)
    try {
      const result = await onSubmit({
        full_name: selectedParent?.full_name ?? form.full_name.trim(),
        phone: selectedParent?.phone ?? form.phone.trim(),
        ...((selectedParent?.email ?? form.email).trim().length > 0
          ? { email: (selectedParent?.email ?? form.email).trim() }
          : {}),
        student_ids: form.student_ids,
        duration_months: form.duration_months,
        payment_method: form.payment_method,
        paid_now: form.paid_now,
      })
      setSuccess(result)
    } catch (error) {
      const message = userMessageOf(error, "Impossible de créer l'abonnement")
      setSubmitError(message)
    }
  }

  const copyCredentials = async () => {
    if (!success?.credentials) {
      return
    }

    const text = `Téléphone : ${formatIvorianPhone(success.credentials.phone)}\nMot de passe : ${success.credentials.temp_password}`
    if (await copyText(text)) toast({ title: "Accès copiés", description: "Transmettez-les au parent par un moyen sûr." })
    else toast({ title: "Copie impossible", description: "Sélectionnez et copiez le texte affiché.", variant: "destructive" })
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden rounded-lg p-0 sm:max-w-3xl">
        <DialogHeader className="px-6 pb-4 pr-12 pt-6">
          <DialogTitle>Nouvel abonnement parent</DialogTitle>
          <DialogDescription>
            {`Créez une souscription parent et rattachez les ${studentLabels.pluralLower} en 3 étapes.`}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <WizardSteps current={success ? 3 : step} labels={["Infos parent", `${studentLabels.plural} & durée`, "Paiement"]} />

          {!success ? (
            <>
              {step === 1 ? (
                <section className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2" aria-label="Choix du parent">
                    <Button
                      type="button"
                      variant={parentMode === "existing" ? "default" : "outline"}
                      className="min-h-12 justify-start gap-2"
                      onClick={() => setParentMode("existing")}
                    >
                      <UserCheck className="h-4 w-4" /> Parent déjà enregistré
                    </Button>
                    <Button
                      type="button"
                      variant={parentMode === "new" ? "default" : "outline"}
                      className="min-h-12 justify-start gap-2"
                      onClick={() => {
                        setParentMode("new")
                        setSelectedParent(null)
                        setStudentPickerOpen(true)
                        setForm((current) => ({ ...current, student_ids: [] }))
                        setSelectedStudentMap({})
                        setParentFormTouched({ fullName: false, phone: false, email: false })
                      }}
                    >
                      <UserPlus className="h-4 w-4" /> Ajouter un autre parent
                    </Button>
                  </div>

                  {parentMode === "existing" ? (
                    <div className="space-y-3">
                      <div className="space-y-2">
                        <Label htmlFor="existing-parent-search" className="block text-sm">Rechercher un parent lié à un {studentLabels.singularLower}</Label>
                        <div className="relative">
                          <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id="existing-parent-search"
                            className="h-12 pl-10"
                            value={parentSearch}
                            onChange={(event) => setParentSearch(event.target.value)}
                            placeholder="Nom ou téléphone"
                          />
                        </div>
                      </div>

                      <div className={cn("max-h-72 space-y-2 overflow-y-auto", busyZoneClass(enrolledParentsQuery.isPlaceholderData))} aria-busy={enrolledParentsQuery.isPlaceholderData} aria-live="polite">
                        {parentSearch.trim().length < 2 ? (
                          <p className="rounded-lg border border-dashed bg-card p-4 text-sm text-muted-foreground">Saisissez au moins 2 caractères (nom, prénom ou téléphone).</p>
                        ) : null}
                        {shouldSearchExistingParents && enrolledParentsQuery.isLoading ? (
                          <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">Chargement des parents…</p>
                        ) : null}
                        {shouldSearchExistingParents && !enrolledParentsQuery.isLoading && enrolledParents.length === 0 ? (
                          <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
                            {`Aucun parent d'${studentLabels.singularLower} inscrit ne correspond. Choisissez « Ajouter un autre parent ».`}
                          </p>
                        ) : null}
                        {enrolledParents.map((parent) => {
                          const selected = selectedParent?.phone === parent.phone
                          const existing = parent.subscription
                          return (
                            <div key={parent.phone} className={cn("space-y-2 rounded-lg border bg-card p-3", selected && "border-primary bg-primary/10")}>
                              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  // Un abonnement annulé n'empêche pas d'en créer un nouveau ; actif ou expiré : voir / renouveler.
                                  disabled={Boolean(existing) && existing?.status !== "cancelled"}
                                  aria-pressed={selected}
                                  className="h-auto min-h-12 min-w-0 flex-1 items-start justify-start gap-3 whitespace-normal rounded-md px-2 py-2 text-left"
                                  onClick={() => {
                                    setSelectedParent({ full_name: parent.full_name, phone: parent.phone, email: parent.email })
                                    setSelectedClassId(parent.students[0]?.class_id ?? "")
                                    setStudentPage(1)
                                    setStudentSearch("")
                                    setStudentPickerOpen(false)
                                    setForm((current) => ({ ...current, student_ids: parent.students.map((student) => student.id) }))
                                    setSelectedStudentMap(Object.fromEntries(parent.students.map((student) => [
                                      student.id,
                                      { id: student.id, fullName: student.full_name, className: student.class_name, registrationNumber: student.matricule },
                                    ])))
                                  }}
                                >
                                  <ParentAvatar name={parent.full_name} />
                                  <span className="min-w-0 space-y-1">
                                    <span className="flex flex-wrap items-center gap-2">
                                      <span className="break-words font-medium">{parent.full_name}</span>
                                      {existing ? (
                                        <Badge variant="outline" className={existing.status === "active" ? "border-green-200 bg-green-50 text-green-700" : "border-amber-200 bg-amber-50 text-amber-800"}>
                                          {existing.status === "active" ? "Abonnement actif" : existing.status === "expired" ? "Abonnement expiré" : "Abonnement annulé"}
                                        </Badge>
                                      ) : null}
                                    </span>
                                    <span className="block text-xs font-normal text-muted-foreground">{formatIvorianPhone(parent.phone)}</span>
                                    <span className="block space-y-0.5 text-xs font-normal text-muted-foreground">
                                      {parent.students.map((student) => (
                                        <span key={student.id} className="block break-words">
                                          {student.full_name} · {student.class_name}{student.matricule ? ` · ${student.matricule}` : ""}
                                        </span>
                                      ))}
                                    </span>
                                  </span>
                                </Button>
                                {existing && onViewExisting ? (
                                  <Button type="button" size="sm" variant="outline" className="min-h-[48px] shrink-0" onClick={() => {
                                    onViewExisting(parent)
                                    // Fermeture via handleOpenChange : réinitialise l'assistant (parent, élèves, étape).
                                    handleOpenChange(false)
                                  }}>
                                    Voir l’abonnement
                                  </Button>
                                ) : null}
                                {existing?.status === "expired" && onRenew ? (
                                  <Button type="button" size="sm" className="min-h-[48px] shrink-0" onClick={() => {
                                    onRenew(parent)
                                    handleOpenChange(false)
                                  }}>
                                    Renouveler
                                  </Button>
                                ) : null}
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="parent-full-name" className="block text-sm">Nom complet</Label>
                        <Input
                          id="parent-full-name"
                          className="h-12"
                          value={form.full_name}
                          onChange={(event) => {
                            setForm((prev) => ({ ...prev, full_name: event.target.value }))
                            setParentFormTouched((current) => ({ ...current, fullName: true }))
                          }}
                          placeholder="Nom et prénom du parent"
                        />
                        {parentFormTouched.fullName && !fullNameValid ? <p className="text-[0.8125rem] text-danger-strong">Minimum 2 caractères requis.</p> : null}
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="parent-phone" className="block text-sm">Téléphone</Label>
                        <PhoneInput
                          id="parent-phone"
                          className="h-12"
                          value={form.phone}
                          onValueChange={(phone) => {
                            setForm((prev) => ({ ...prev, phone }))
                            setParentFormTouched((current) => ({ ...current, phone: true }))
                          }}
                        />
                        {parentFormTouched.phone && !phoneValid ? <p className="text-[0.8125rem] text-danger-strong">{PHONE_INVALID_MESSAGE}</p> : null}
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="parent-email" className="block text-sm">Email (optionnel)</Label>
                        <Input
                          id="parent-email"
                          className="h-12"
                          type="email"
                          value={form.email}
                          onChange={(event) => {
                            setForm((prev) => ({ ...prev, email: event.target.value }))
                            setParentFormTouched((current) => ({ ...current, email: true }))
                          }}
                          placeholder="parent@email.ci"
                        />
                        {parentFormTouched.email && !emailValid ? <p className="text-[0.8125rem] text-danger-strong">Email invalide.</p> : null}
                      </div>
                    </div>
                  )}
                </section>
              ) : null}

              {step === 2 ? (
                <section className="space-y-4">
                  {!priceConfigured ? (
                    <Alert variant="destructive">
                      <Lock className="h-4 w-4" />
                      <AlertDescription className="space-y-2">
                        <p>{`Tarif SMS non configuré. Configurez d'abord le tarif par ${studentLabels.singularLower}/mois.`}</p>
                        {onGoToSettings ? (
                          <Button size="sm" variant="outline" onClick={onGoToSettings}>
                            Ouvrir les paramètres
                          </Button>
                        ) : null}
                      </AlertDescription>
                    </Alert>
                  ) : null}

                  {form.student_ids.length > 0 ? (
                    <Panel className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-medium">{`${studentLabels.plural} rattachés (${form.student_ids.length})`}</p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-10 mb-2"
                          onClick={() => setStudentPickerOpen((current) => !current)}
                        >
                          {showStudentPicker ? "Masquer la liste de classe" : `Ajouter un autre ${studentLabels.singularLower}`}
                        </Button>
                      </div>
                      <ul className="space-y-1">
                        {form.student_ids.map((studentId) => {
                          const student = selectedStudentMap[studentId]
                          const name = student?.fullName ?? `${studentLabels.singular} sélectionné`
                          return (
                            <li key={studentId} className="flex items-center justify-between gap-2 rounded-md bg-primary/10 px-3">
                              <span className="min-w-0 text-sm">
                                <span className="block break-words font-medium">{name}</span>
                                {student?.className ? <span className="block text-xs text-muted-foreground">{student.className}{student.registrationNumber ? ` · ${student.registrationNumber}` : ""}</span> : null}
                              </span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-12 w-12 shrink-0"
                                aria-label={`Retirer ${name}`}
                                onClick={() =>
                                  handleStudentToggle(
                                    student ?? { id: studentId, fullName: studentLabels.singular, className: "", registrationNumber: null },
                                    false
                                  )
                                }
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </li>
                          )
                        })}
                      </ul>
                    </Panel>
                  ) : null}

                  {showStudentPicker ? (
                    <>
                      <div className="space-y-4 grid gap-4 sm:grid-cols-2" aria-label={`Choix des ${studentLabels.pluralLower}`}>
                        <div className="space-y-2 !m-0">
                          <Label className="block text-sm">Classe (vous pouvez changer à tout moment)</Label>
                          <Select
                            value={selectedClassId}
                            onValueChange={(value) => {
                              setSelectedClassId(value)
                              setStudentPage(1)
                              setStudentSearch("")
                            }}
                          >
                            <SelectTrigger className="h-10">
                              <SelectValue placeholder="Choisir une classe" />
                            </SelectTrigger>
                            <SelectContent>
                              {(classesQuery.data ?? []).map((classItem) => (
                                <SelectItem key={classItem.id} value={classItem.id}>
                                  {classItem.name} ({classItem.students_count})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-2 !m-0">
                          <Label className="block text-sm">{`${studentLabels.plural} à rattacher`}</Label>
                          <div className="relative">
                            <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                              className="h-10 pl-10"
                              value={studentSearch}
                              onChange={(event) => {
                                setStudentPage(1)
                                setStudentSearch(event.target.value)
                              }}
                              placeholder="Rechercher dans la classe"
                              disabled={!selectedClassId}
                            />
                          </div>
                          
                        </div>
                      </div>

                      <div className={cn("max-h-56 space-y-2 overflow-y-auto rounded-lg border bg-card p-3", busyZoneClass(classStudentsQuery.isPlaceholderData))} aria-busy={classStudentsQuery.isPlaceholderData}>
                        {!selectedClassId ? (
                          <p className="text-sm text-muted-foreground">{`Sélectionnez une classe pour afficher ses ${studentLabels.pluralLower}.`}</p>
                        ) : null}
                        {visibleStudents.map((student) => {
                          const checked = form.student_ids.includes(student.id)
                          return (
                            <label
                              key={student.id}
                              className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md border border-border/70 p-2 transition hover:bg-muted/50 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/10"
                            >
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(value) => {
                                  handleStudentToggle(student, value === true)
                                  // Élève choisi : la liste de classe se replie ; « Ajouter un autre élève » la rouvre.
                                  if (value === true) setStudentPickerOpen(false)
                                }}
                              />
                              <span className="flex-1 text-sm">
                                <span className="font-medium">{student.fullName}</span>
                                <span className="ml-2 text-muted-foreground">
                                  · {student.className} · Matricule: {student.registrationNumber ?? "-"}
                                </span>
                              </span>
                            </label>
                          )
                        })}
                        {classStudentsQuery.isLoading ? <p className="text-sm text-muted-foreground">Chargement…</p> : null}
                      </div>
                      {selectedClassId && studentTotal > 0 ? (
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <p className="text-xs text-muted-foreground">
                            Affichant {studentPageStart}-{studentPageEnd} sur {studentTotal} {studentLabels.pluralLower}
                          </p>
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setStudentPage((prev) => Math.max(1, prev - 1))}
                              disabled={classStudentsQuery.isFetching || studentPage <= 1}
                            >
                              Précédent
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setStudentPage((prev) => Math.min(studentTotalPages, prev + 1))}
                              disabled={classStudentsQuery.isFetching || studentPage >= studentTotalPages}
                            >
                              Suivant
                            </Button>
                          </div>
                        </div>
                      ) : null}
                      {!studentsValid ? <p className="text-[0.8125rem] text-danger-strong">{`Sélectionnez au moins un ${studentLabels.singularLower}.`}</p> : null}

                    </>

                  ) : null}


                  <Panel>
                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="subscription-duration" className="block text-sm">Durée (mois)</Label>
                        <Input
                          id="subscription-duration"
                          className="h-10"
                          type="number"
                          min={1}
                          max={maxDuration}
                          value={String(form.duration_months)}
                          onChange={(event) => {
                            const value = Number(event.target.value)
                            setForm((prev) => ({
                              ...prev,
                              duration_months: Number.isInteger(value) && value >= 1 ? Math.min(value, maxDuration) : 1,
                            }))
                          }}
                        />
                        <p className="text-xs text-muted-foreground">
                          {maxDurationMonths
                            ? `Saisissez le nombre de mois (1 à ${maxDurationMonths}, jusqu’à la fin de l’année scolaire${schoolYearLabel ? ` ${schoolYearLabel}` : ""}).`
                            : "Saisissez le nombre de mois (1 à 12)."}
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label className="block text-sm">Tarif total</Label>
                        <div className="flex min-h-10 items-center rounded-md border bg-muted/30 px-3 py-2 text-sm">
                          {form.student_ids.length} × {formatFcfa(smsUnitPriceFcfa ?? 0)} × {form.duration_months} mois = {" "}
                          <span className="font-semibold">{formatFcfa(computedTotal)}</span>
                        </div>
                      </div>
                      <SchoolYearEndWarning
                        className="sm:col-span-2"
                        endsAt={projectedEndsAt}
                        schoolYearEndDate={schoolYearEndDate}
                        schoolYearLabel={schoolYearLabel}
                      />
                    </div>
                  </Panel>
                </section>
              ) : null}

              {step === 3 ? (
                <section className="space-y-4">
                  <Panel>
                    <div className="space-y-2">
                      <Label className="block text-sm font-medium">Méthode de paiement</Label>
                      <Select
                        value={form.payment_method}
                        onValueChange={(value) => setForm((prev) => ({ ...prev, payment_method: value as PaymentMethod }))}
                      >
                        <SelectTrigger className="min-h-10">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PAYMENT_METHOD_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <label className="mt-4 flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-md border border-border px-3">
                      <span className="text-sm">Paiement reçu maintenant</span>
                      <Checkbox
                        checked={form.paid_now}
                        onCheckedChange={(value) => setForm((prev) => ({ ...prev, paid_now: value === true }))}
                      />
                    </label>
                  </Panel>

                  <Panel title="Récapitulatif" className="bg-muted/30">
                    <dl className="divide-y divide-border">
                      <RecapRow label="Parent">{selectedParent?.full_name ?? form.full_name ?? "-"}</RecapRow>
                      <RecapRow label={studentLabels.plural}>{form.student_ids.length}</RecapRow>
                      <RecapRow label="Durée">{form.duration_months} mois (jusqu’au {formatIsoDate(projectedEndsAt)})</RecapRow>
                      <RecapRow label="Méthode">{paymentMethodLabels[form.payment_method]}</RecapRow>
                      <RecapRow label="Total" strong>{formatFcfa(computedTotal)}</RecapRow>
                    </dl>
                  </Panel>

                  <SchoolYearEndWarning endsAt={projectedEndsAt} schoolYearEndDate={schoolYearEndDate} schoolYearLabel={schoolYearLabel} />

                  {submitError ? (
                    <Alert variant="destructive">
                      <TriangleAlert className="h-4 w-4" />
                      <AlertDescription>{submitError}</AlertDescription>
                    </Alert>
                  ) : null}
                </section>
              ) : null}

            </>
          ) : (
            <section className="space-y-4 rounded-lg border border-success-border bg-success-tint p-5 text-success-soft-foreground dark:border-green-900/40 dark:bg-green-950/30 dark:text-green-200">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5" />
                <p className="text-base font-semibold">Abonnement créé avec succès</p>
              </div>

              {success.credentials ? (
                <div className="rounded-md border border-success-border bg-white p-3 text-sm text-slate-800 dark:border-green-900/40 dark:bg-slate-900 dark:text-slate-100">
                  <p className="mb-2 font-medium">Accès parent créé</p>
                  <p>Téléphone : {formatIvorianPhone(success.credentials.phone)}</p>
                  <p>Mot de passe : {success.credentials.temp_password}</p>
                </div>
              ) : (
                <p className="text-sm">
                  Le compte parent existant a été réutilisé. Ses identifiants de connexion restent inchangés.
                </p>
              )}

              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                {success.credentials ? (
                  <Button type="button" variant="outline" onClick={copyCredentials} className="min-h-10 gap-2">
                    <Copy className="h-4 w-4" /> Copier les accès
                  </Button>
                ) : null}
                <Button type="button" onClick={() => handleOpenChange(false)}>
                  Fermer
                </Button>
              </div>
            </section>
          )}
        </div>
        {!success ? (
            <DialogFooter className="flex-col-reverse gap-2 border-t bg-background px-6 py-4 sm:flex-row sm:justify-between sm:space-x-0">
              <Button
                type="button"
                variant="outline"
                className="min-h-12"
                onClick={() => {
                  if (step === 1) {
                    handleOpenChange(false)
                    return
                  }
                  setStep((prev) => prev - 1)
                }}
              >
                {step === 1 ? "Annuler" : "Retour"}
              </Button>

              {step < 3 ? (
                <Button
                  type="button"
                  className="min-h-12"
                  onClick={() => setStep((prev) => prev + 1)}
                  disabled={(step === 1 && !canGoStep2) || (step === 2 && !canGoStep3)}
                >
                  Continuer
                </Button>
              ) : (
                <Button type="button" className="min-h-12" onClick={handleSubmit} disabled={isSubmitting || !canGoStep3}>
                  {isSubmitting ? "Création..." : "Créer l'abonnement"}
                </Button>
              )}
            </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

export type {
  CreateSubscriptionModalProps,
  CreateSubscriptionPayload,
  CreateSubscriptionSuccess,
  DurationMonths,
  PaymentMethod,
  StudentOption,
}
