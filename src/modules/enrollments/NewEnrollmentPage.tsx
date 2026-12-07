import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, ArrowRight, CheckCircle2, CircleAlert, Loader2 } from "lucide-react"
import { Link, useLocation, useNavigate, useParams } from "react-router-dom"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { listClasses, listLevels, listSchoolYears } from "@/modules/academic/academic.api"
import { createStudent, getStudentById, updateStudent } from "@/modules/students/students.api"
import { apiErrorCode, userMessageOf } from "@/shared/api/api-error"
import { ConfirmActionDialog } from "@/shared/components/ConfirmActionDialog"
import { asideColumn, formColumn, formLayout } from "@/shared/components/form-screen/layout"
import { PageLayout } from "@/shared/components/PageLayout"
import { QueryErrorState } from "@/shared/components/QueryErrorState"
import { TourGuide } from "@/shared/components/TourGuide"
import { useLeaveGuard } from "@/shared/hooks/useLeaveGuard"
import { useNetworkStatus } from "@/shared/hooks/useNetworkStatus"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { useTourGuide } from "@/shared/hooks/useTourGuide"
import { birthDateIssue } from "@/shared/lib/date-validation"
import { discardEnrollmentClassDraft, readEnrollmentClassDraft, resolveEnrollmentClassReturn, saveEnrollmentClassDraft, type EnrollmentIdentityDraft } from "@/shared/lib/enrollment-class-flow"
import { identityToPayload } from "@/shared/lib/identity"
import { enrollmentNewTourSteps } from "@/shared/lib/tour-steps"
import { useAuthStore } from "@/shared/store/auth.store"
import { formatPersonName } from "@/shared/utils/person-name"
import { EnrollmentProgress } from "./components/EnrollmentProgress"
import { RequiredDocumentsCard, missingPiecesLabel } from "./components/new-enrollment/DocumentsStep"
import { enrollmentFieldErrors, FIELD_CONTROL_IDS, missingFieldsMessage, missingRequiredFields, recapSections, type FieldErrors, type FieldKey } from "./components/new-enrollment/enrollment-form.helpers"
import { DossierRecap, FormRecap } from "./components/new-enrollment/Recaps"
import { AssignmentCard, IdentityCard, ParentCard, type FormBinding } from "./components/new-enrollment/StudentFormCards"
import { createEnrollment, getEnrollment, listStudentDocuments, updateEnrollment, verifyStudentDocuments, type Enrollment } from "./enrollments.api"
import { countMissingMandatoryDocuments } from "./enrollments.helpers"
import { useDocumentUpload } from "./useDocumentUpload"
import { normalizeIvorianPhone } from "@/shared/utils/phone"

const EMPTY_FORM: EnrollmentIdentityDraft = {
  firstName: "", lastName: "", birthDate: "", matricule: "", parentName: "",
  parentPhone: "", parentEmail: "", parentName2: "", parentPhone2: "",
  sex: "", nationality: "", birthPlace: "",
  // « Non » présélectionné pour une nouvelle inscription ; l’utilisateur peut le modifier.
  isRepeating: "false",
}

const getError = (error: unknown) => userMessageOf(error, "Impossible d’enregistrer l’inscription.")

/** Ce qui compte comme saisie à protéger. */
const snapshotOf = (form: EnrollmentIdentityDraft, classId: string) => JSON.stringify([form, classId])

export default function NewEnrollmentPage() {
  const location = useLocation()
  return <EnrollmentForm key={location.key} />
}

function EnrollmentForm() {
  const location = useLocation()
  const user = useAuthStore((state) => state.user)
  const [returnDraft] = useState(() => readEnrollmentClassDraft(location.state, location.pathname))
  const [returnRestored, setReturnRestored] = useState(false)
  const [returnMessage, setReturnMessage] = useState<string | null>(() => location.state && !returnDraft ? "Le brouillon temporaire a expiré ou a été effacé après une actualisation. Rouvrez le dossier depuis les inscriptions." : null)
  const { enrollmentId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const { hasPermission } = usePermissions()
  const tour = useTourGuide("enrollment-new", hasPermission("enrollments.create") || hasPermission("enrollments.edit"))
  const studentLabels = useStudentLabels()
  const [step, setStep] = useState(1)
  const [schoolYearId, setSchoolYearId] = useState(returnDraft?.context.schoolYearId ?? "")
  const [levelId, setLevelId] = useState(returnDraft?.context.levelId ?? "")
  const [classId, setClassId] = useState("")
  const [form, setForm] = useState<EnrollmentIdentityDraft>(returnDraft?.form ?? EMPTY_FORM)
  const [birthInputError, setBirthInputError] = useState<string | null>(null)
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null)
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({})
  const [attempted, setAttempted] = useState(false)
  const [serverError, setServerError] = useState<{ matricule?: string; banner?: string }>({})
  const [savedSnapshot, setSavedSnapshot] = useState(() => snapshotOf(EMPTY_FORM, ""))
  const submitting = useRef(false)
  const { isOnline } = useNetworkStatus()
  const initializedEnrollmentId = useRef<string | null>(null)
  const historicalEnrollmentQuery = useQuery({
    queryKey: ["enrollments", "detail", enrollmentId],
    queryFn: () => getEnrollment(enrollmentId!),
    enabled: Boolean(enrollmentId),
  })
  const historicalStudentQuery = useQuery({
    queryKey: ["students", "detail", historicalEnrollmentQuery.data?.studentId],
    queryFn: () => getStudentById(historicalEnrollmentQuery.data!.studentId),
    enabled: Boolean(historicalEnrollmentQuery.data?.studentId),
  })

  const yearsQuery = useQuery({ queryKey: ["academic", "school-years", "enrollment"], queryFn: listSchoolYears, refetchOnMount: "always" })
  const activeYear = yearsQuery.data?.find((year) => year.status === "active")
  useEffect(() => {
    if (!enrollmentId && !returnDraft && yearsQuery.data) setSchoolYearId(activeYear?.id ?? "")
  }, [activeYear?.id, enrollmentId, returnDraft, yearsQuery.data])
  const levelsQuery = useQuery({ queryKey: ["academic", "levels", "enrollment"], queryFn: listLevels, refetchOnMount: "always" })
  const classesQuery = useQuery({
    queryKey: ["academic", "classes", "enrollment", schoolYearId],
    queryFn: () => listClasses(schoolYearId, { requireServer: Boolean(returnDraft) }),
    enabled: Boolean(schoolYearId),
    refetchOnMount: "always",
  })
  const availableClasses = useMemo(() => (classesQuery.data?.classes ?? []).filter((item) => item.isActive && (!levelId || item.level.id === levelId)), [classesQuery.data, levelId])
  const selectedClass = availableClasses.find((item) => item.id === classId)
  const canCreateClass = (user?.role === "director" || hasPermission("classes.create")) && (user?.role === "director" || hasPermission("classes.view"))
  const selectedYearActive = yearsQuery.data?.some((year) => year.id === schoolYearId && year.status === "active") && classesQuery.data?.activeSchoolYear?.id === schoolYearId
  const referencesPaused = yearsQuery.isPaused || levelsQuery.isPaused || classesQuery.isPaused
  const referencesLoading = referencesPaused || yearsQuery.isFetching || levelsQuery.isFetching || classesQuery.isFetching
  const referencesError = yearsQuery.isError || levelsQuery.isError || classesQuery.isError
  const returnPending = Boolean(returnDraft && !returnRestored)
  const canEditDraft = hasPermission("enrollments.edit") && hasPermission("students.edit")

  useEffect(() => {
    const historicalEnrollment = historicalEnrollmentQuery.data
    const student = historicalStudentQuery.data
    if (!enrollmentId || !student || initializedEnrollmentId.current === enrollmentId || !historicalEnrollment) return
    initializedEnrollmentId.current = enrollmentId
    if (historicalEnrollment) {
      setEnrollment(historicalEnrollment)
      setSchoolYearId(historicalEnrollment.schoolYearId)
      setClassId(historicalEnrollment.classId)
    }
    const stored: EnrollmentIdentityDraft = {
      firstName: student.firstName,
      lastName: student.lastName,
      birthDate: student.birthDate?.slice(0, 10) ?? "",
      matricule: student.matricule ?? "",
      parentName: student.parentName ?? "",
      parentPhone: normalizeIvorianPhone(student.parentPhone ?? ""),
      parentEmail: student.parentEmail ?? "",
      parentName2: student.parentName2 ?? "",
      parentPhone2: normalizeIvorianPhone(student.parentPhone2 ?? ""),
      sex: student.sex ?? "",
      nationality: student.nationality ?? "",
      birthPlace: student.birthPlace ?? "",
      // Inscription existante : on reflète la valeur enregistrée (null = non renseigné, aucune présélection).
      isRepeating: historicalEnrollment.isRepeating === true ? "true" : historicalEnrollment.isRepeating === false ? "false" : "",
    }
    setForm(returnDraft?.form ?? stored)
    setSavedSnapshot(snapshotOf(stored, historicalEnrollment.classId))
  }, [enrollmentId, historicalEnrollmentQuery.data, historicalStudentQuery.data, returnDraft])

  useEffect(() => {
    if (!levelId && selectedClass) setLevelId(selectedClass.level.id)
  }, [levelId, selectedClass])

  useEffect(() => {
    if (!returnDraft || returnRestored || referencesLoading || referencesError
      || !yearsQuery.data || !levelsQuery.data || !classesQuery.data
      || (enrollmentId && !historicalStudentQuery.data)
      || (enrollmentId && !historicalEnrollmentQuery.data)) return
    const result = resolveEnrollmentClassReturn(returnDraft, yearsQuery.data, levelsQuery.data, classesQuery.data)
    setReturnRestored(true)
    setClassId(result.classId)
    setLevelId(levelsQuery.data.some((level) => level.id === returnDraft.context.levelId) ? returnDraft.context.levelId : "")
    setReturnMessage(result.message)
    discardEnrollmentClassDraft(returnDraft.context.draftId)
  }, [returnDraft, returnRestored, referencesLoading, referencesError, yearsQuery.data, levelsQuery.data, classesQuery.data, enrollmentId, historicalStudentQuery.data, historicalEnrollmentQuery.data])

  const openClassCreation = () => {
    try {
      const context = saveEnrollmentClassDraft({
        form, classId, schoolYearId, levelId,
        returnTo: enrollment ? `/enrollments/${enrollment.id}/edit` : location.pathname,
      })
      navigate("/academic/classes", { state: context })
    } catch (error) {
      toast({ title: "Brouillon indisponible", description: userMessageOf(error, "Rouvrez le dossier depuis les inscriptions."), variant: "destructive" })
    }
  }

  const creationMutation = useMutation({
    mutationFn: async () => {
      if (!selectedClass || referencesLoading || referencesError || returnPending || (!enrollment && !selectedYearActive) || (returnDraft && !selectedYearActive)) {
        throw new Error("Vérifiez l’année, le niveau et la classe avant de continuer.")
      }
      const contextValidation = !enrollment || returnDraft ? { levelId, expectedActiveSchoolYearId: schoolYearId } : {}
      const studentPayload = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        ...(enrollment && form.birthDate === (historicalStudentQuery.data?.birthDate?.slice(0, 10) ?? "")
          ? {} : { birthDate: form.birthDate || null }),
        matricule: form.matricule.trim() || null,
        parentName: form.parentName.trim() || null,
        parentPhone: form.parentPhone.trim() || null,
        parentEmail: form.parentEmail.trim() || null,
        parentName2: form.parentName2.trim() || null,
        parentPhone2: form.parentPhone2.trim() || null,
        ...identityToPayload(form),
      }
      const isRepeating = form.isRepeating === "" ? null : form.isRepeating === "true"
      if (enrollment) {
        await updateStudent(enrollment.studentId, studentPayload)
        const updatedEnrollment = await updateEnrollment(enrollment.id, { classId, ...contextValidation, isRepeating })
        return { enrollment: updatedEnrollment, missingMandatoryDocuments: [], documentWarning: null, updated: true }
      }
      const student = await createStudent(studentPayload)
      return createEnrollment({ studentId: student.id, classId, schoolYearId, type: "new_registration", isRepeating, ...contextValidation })
    },
    onSuccess: async (result) => {
      setSavedSnapshot(snapshotOf(form, classId))
      setServerError({})
      setEnrollment(result.enrollment)
      setStep(2)
      await queryClient.invalidateQueries({ queryKey: ["enrollments"] })
      await queryClient.invalidateQueries({ queryKey: ["enrollments", "documents", result.enrollment.studentId] })
      toast({ title: "updated" in result ? "Informations mises à jour" : "Dossier créé", description: "Vous pouvez maintenant vérifier les pièces demandées pour ce niveau." })
    },
    onError: (error) => {
      if (apiErrorCode(error) === "MATRICULE_ALREADY_EXISTS") {
        setServerError({ matricule: getError(error) })
        document.getElementById("matricule")?.focus()
      } else setServerError({ banner: getError(error) })
      toast({ title: "Création impossible", description: getError(error), variant: "destructive" })
    },
    onSettled: () => { submitting.current = false },
  })

  const finishMutation = useMutation({
    mutationFn: () => verifyStudentDocuments(enrollment!.studentId),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["enrollments"] })
      await queryClient.invalidateQueries({ queryKey: ["enrollments", "documents", enrollment!.studentId] })
      toast({
        title: result.dossierComplete ? "Dossier complet" : "Dossier vérifié",
        description: result.notificationQueued
          ? "Le parent a été notifié des pièces obligatoires manquantes."
          : result.dossierComplete
            ? "Toutes les pièces obligatoires sont fournies."
            : "Des pièces obligatoires manquent, mais aucun numéro de parent n’est disponible pour la notification.",
      })
      navigate("/enrollments")
    },
    onError: (error) => toast({ title: "Vérification impossible", description: getError(error), variant: "destructive" }),
  })

  const birthDateUnchanged = Boolean(enrollment) && form.birthDate === (historicalStudentQuery.data?.birthDate?.slice(0, 10) ?? "")
  const existingBirthDateIssue = birthDateUnchanged ? birthDateIssue(form.birthDate) : null
  const birthDateError = (birthDateUnchanged ? null : birthDateIssue(form.birthDate)) ?? birthInputError
  const storedStudent = historicalStudentQuery.data
  const keepStoredSecondParent = Boolean(enrollment && storedStudent
    && form.parentName2 === (storedStudent.parentName2 ?? "") && form.parentPhone2 === normalizeIvorianPhone(storedStudent.parentPhone2 ?? ""))
  const errors: FieldErrors = {
    ...enrollmentFieldErrors(form, { classChosen: Boolean(classId && selectedClass), birthDateError, keepStoredSecondParent, studentLabels }),
    ...(serverError.matricule ? { matricule: serverError.matricule } : {}),
  }
  const yearLabel = yearsQuery.data?.find((year) => year.id === schoolYearId)?.label
    ?? (enrollmentId && historicalEnrollmentQuery.data?.schoolYearId === schoolYearId ? historicalEnrollmentQuery.data.schoolYearLabel : null)
  const referencesBlocked = referencesLoading || returnPending ? "Vérification de l’année et des classes en cours…"
    : referencesError ? "Les classes sont indisponibles. Réessayez après le chargement."
    : !schoolYearId || ((!enrollment || returnDraft) && !selectedYearActive) ? "Aucune année scolaire active n’est disponible pour cette inscription."
    : null
  const missing = missingRequiredFields(errors)
  const firstError = FIELD_CONTROL_IDS.find(([key]) => errors[key])
  const canSubmit = isOnline && !referencesBlocked && !firstError
  const status: { tone: "muted" | "warning" | "success"; text: string } = !isOnline
    ? { tone: "warning", text: "Vous êtes hors ligne. La saisie est conservée : reconnectez-vous pour continuer." }
    : referencesBlocked ? { tone: referencesLoading || returnPending ? "muted" : "warning", text: referencesBlocked }
    : missing.length ? { tone: "warning", text: missingFieldsMessage(missing) }
    : firstError ? { tone: "warning", text: errors[firstError[0]]! }
    : { tone: "success", text: "Les informations sont prêtes pour la suite du dossier." }

  const binding: FormBinding = {
    form,
    set: (key, value) => {
      setForm((current) => ({ ...current, [key]: value }))
      setServerError((current) => (key === "matricule" ? {} : { ...current, banner: undefined }))
    },
    errorOf: (key) => {
      // Une date fausse et un matricule refusé par le serveur se signalent sans attendre.
      if (key === "birthDate" || (key === "matricule" && serverError.matricule)) return errors[key] ?? null
      if (key === "isRepeating" && enrollmentId && form.isRepeating === "") return "À renseigner"
      return touched[key] || attempted ? errors[key] ?? null : null
    },
    leave: (key) => setTouched((current) => ({ ...current, [key]: true })),
  }

  const submit = () => {
    if (submitting.current || creationMutation.isPending) return
    if (!canSubmit) {
      setAttempted(true)
      if (firstError) document.getElementById(firstError[1])?.focus()
      return
    }
    // Le verrou vaut dès le premier envoi, avant que l'état « en cours » ne soit affiché.
    submitting.current = true
    setServerError({})
    creationMutation.mutate()
  }
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    submit()
  }
  // Bouton grisé : le navigateur n'envoie pas le formulaire sur Entrée. La tentative doit quand même montrer ce qui manque.
  const handleKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== "Enter" || canSubmit || !(event.target instanceof HTMLInputElement)) return
    event.preventDefault()
    submit()
  }

  const historicalLoading = Boolean(enrollmentId) && (historicalEnrollmentQuery.isLoading || historicalStudentQuery.isLoading)
  const historicalError = Boolean(enrollmentId) && (historicalEnrollmentQuery.isError || historicalStudentQuery.isError)
  const historicalConfirmed = historicalEnrollmentQuery.data?.status === "confirmed"
  const historicalForbidden = Boolean(enrollmentId) && !canEditDraft
  const showWizard = !historicalLoading && !historicalError && !historicalConfirmed && !historicalForbidden

  const leaveGuard = useLeaveGuard(showWizard && step === 1 && snapshotOf(form, classId) !== savedSnapshot)

  const studentId = step === 2 ? enrollment?.studentId ?? null : null
  const documentsQuery = useQuery({ queryKey: ["enrollments", "documents", studentId], queryFn: () => listStudentDocuments(studentId!), enabled: Boolean(studentId) })
  const uploads = useDocumentUpload(enrollment?.studentId ?? null)
  const documents = documentsQuery.data
  const mandatory = (documents ?? []).filter((item) => item.isActive !== false && item.isMandatory).length
  const missingDocuments = countMissingMandatoryDocuments(documents ?? [])
  const documentsRecap = !documents ? { state: "idle" as const, detail: documentsQuery.isError ? "Pièces indisponibles" : "Chargement des pièces…" }
    : missingDocuments ? { state: "warning" as const, detail: missingPiecesLabel(missingDocuments) }
    : { state: "done" as const, detail: mandatory ? `${mandatory} / ${mandatory} pièce${mandatory > 1 ? "s" : ""} obligatoire${mandatory > 1 ? "s" : ""} reçue${mandatory > 1 ? "s" : ""}` : "Aucune pièce obligatoire" }
  const studentName = formatPersonName({ lastName: form.lastName.trim(), firstName: form.firstName.trim() })
  const selectedLevel = levelsQuery.data?.find((level) => level.id === levelId)
  const sections = recapSections(form, errors, selectedClass ? [selectedClass.level.name, selectedClass.name].join(" · ") : selectedLevel?.name ?? null)

  return (
    <>
    <TourGuide steps={enrollmentNewTourSteps} run={tour.run} stepIndex={tour.stepIndex} onStepChange={tour.setStepIndex} onFinish={tour.markDone} />
    <PageLayout
      title={enrollmentId ? "Modifier l’inscription" : "Nouvelle inscription"}
      subtitle={
        enrollmentId
          ? "Corrigez l’identité, les contacts du parent ou la classe tant que l’inscription n’est pas finalisée."
          : `Renseignez l’${studentLabels.singularLower} et ses documents. Le passage en caisse se fait ensuite depuis la liste des inscriptions.`
      }
      actions={<Button variant="outline" asChild className="min-h-10"><Link to="/enrollments"><ArrowLeft className="h-4 w-4" />Retour</Link></Button>}
    >
      {historicalLoading ? (
        <div role="status" className={formLayout} aria-label="Chargement de l’inscription">
          <div className={formColumn}><Skeleton className="h-16 rounded-md" /><Skeleton className="h-96 rounded-md" /></div>
          <div className={asideColumn}><Skeleton className="h-52 rounded-md" /></div>
        </div>
      ) : null}
      {historicalError ? (
        <QueryErrorState
          message={`Impossible de charger l’inscription et les informations de l’${studentLabels.singularLower}.`}
          onRetry={() => { void historicalEnrollmentQuery.refetch(); void historicalStudentQuery.refetch() }}
          isRetrying={historicalEnrollmentQuery.isFetching || historicalStudentQuery.isFetching}
        />
      ) : null}
      {historicalForbidden ? <Alert variant="destructive"><AlertDescription>Votre poste doit autoriser la modification des inscriptions et des {studentLabels.pluralLower} pour ouvrir ce formulaire.</AlertDescription></Alert> : null}
      {historicalConfirmed ? <Alert><AlertDescription>Cette inscription est finalisée. Ses informations ne peuvent plus être modifiées depuis ce parcours.</AlertDescription></Alert> : null}
      {returnMessage ? <Alert><AlertDescription>{returnMessage}</AlertDescription></Alert> : null}
      {referencesError ? (
        <QueryErrorState
          message="Impossible de vérifier l’année, les niveaux et les classes. Réessayez avant de poursuivre."
          onRetry={() => { void yearsQuery.refetch(); void levelsQuery.refetch(); if (schoolYearId) void classesQuery.refetch() }}
          isRetrying={referencesLoading}
        />
      ) : null}
      {!yearsQuery.isLoading && !referencesError && !enrollmentId && !activeYear ? (
        <Alert variant="destructive"><AlertDescription>Aucune année scolaire active. Ouvrez une année scolaire avant de créer une inscription.</AlertDescription></Alert>
      ) : null}
      {returnPending && !referencesError ? (
        <p role="status" className="text-sm text-muted-foreground">
          {referencesPaused ? "Connexion nécessaire pour vérifier l’année, le niveau et la classe. Le dossier reste en attente." : "Vérification du dossier et de la classe auprès du serveur…"}
        </p>
      ) : null}

      {showWizard ? (
        <div className="space-y-3">
          {yearLabel ? (
            <p className="text-sm text-muted-foreground">
              {enrollmentId ? "Année du dossier" : "Année scolaire active"} <span className="ml-1 font-extrabold text-foreground">{yearLabel}</span>
            </p>
          ) : yearsQuery.isLoading ? <Skeleton className="h-5 w-56" /> : null}
          <div data-tour="enrollment-new-progress"><EnrollmentProgress currentStep={step} /></div>
        </div>
      ) : null}

      {showWizard && step === 1 ? (
        <div className={formLayout}>
          <aside aria-label="Récapitulatif du dossier" className={asideColumn}>
            <FormRecap identityTitle={`Identité de l’${studentLabels.singularLower}`} sections={sections} errors={errors} />
          </aside>
          <form noValidate onSubmit={handleSubmit} onKeyDown={handleKeyDown} aria-label={`${studentLabels.singular} et classe`} className={formColumn}>
            {serverError.banner ? (
              <div role="alert" className="flex items-start gap-2 rounded-md border border-danger-border bg-danger-soft p-4 text-sm font-medium text-danger-strong">
                <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /><span>{serverError.banner}</span>
              </div>
            ) : null}
            <IdentityCard binding={binding} title={`Identité de l’${studentLabels.singularLower}`} pluralLower={studentLabels.pluralLower}
              onBirthInput={setBirthInputError} birthDateHint={existingBirthDateIssue ? "Date existante à corriger. Vous pouvez enregistrer les autres informations sans la modifier." : null} />
            <AssignmentCard
              binding={binding}
              levels={levelsQuery.data ?? []}
              classes={availableClasses}
              levelId={levelId}
              classId={classId}
              onLevel={(value) => { setLevelId(value); setClassId(""); setReturnMessage(null) }}
              onClass={(value) => {
                setClassId(value)
                const selected = availableClasses.find((item) => item.id === value)
                if (selected) setLevelId(selected.level.id)
                setReturnMessage(null)
                setServerError((current) => ({ ...current, banner: undefined }))
              }}
              levelsLoading={levelsQuery.isLoading}
              classesLoading={classesQuery.isLoading}
              levelDisabled={returnPending}
              classDisabled={!schoolYearId || returnPending}
            >
              {schoolYearId && !referencesLoading && !referencesError && availableClasses.length === 0 ? (
                <div className="flex flex-col gap-3 rounded-md border border-danger-border bg-danger-soft p-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm font-medium text-danger-strong">
                    {levelId ? "Aucune classe pour ce niveau." : "Aucune classe pour l’année active."}{" "}
                    {!canCreateClass ? "Demandez au directeur d’en créer une." : !levelId ? "Choisissez un niveau pour en créer une." : null}
                  </p>
                  {canCreateClass && levelId && selectedYearActive ? (
                    <Button type="button" variant="outline" className="min-h-10 shrink-0 rounded-md" disabled={returnPending || creationMutation.isPending} onClick={openClassCreation}>Créer une classe</Button>
                  ) : null}
                </div>
              ) : null}
              {selectedClass ? (
                <p className="text-[0.8125rem] text-muted-foreground">
                  Effectif actuel confirmé : <span className="font-bold text-foreground">{selectedClass.studentCount} {selectedClass.studentCount === 1 ? studentLabels.singularLower : studentLabels.pluralLower}</span>. Les dossiers en attente de paiement ne sont pas comptés.
                </p>
              ) : null}
              {canCreateClass && levelId && selectedYearActive && availableClasses.length > 0 ? (
                <Button type="button" variant="outline" className="min-h-11 rounded-md" disabled={referencesLoading || referencesError || returnPending || creationMutation.isPending} onClick={openClassCreation}>Créer une classe</Button>
              ) : null}
            </AssignmentCard>
            <ParentCard binding={binding} />

            <Card data-tour="enrollment-new-submit" className="flex flex-col gap-3 rounded-card p-4 shadow-card sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p id="enrollment-form-status" aria-live="polite" className={cn("flex min-w-0 items-start gap-2 text-sm font-medium", status.tone === "warning" ? "text-warning-strong" : status.tone === "success" ? "text-success-soft-foreground" : "text-muted-foreground")}>
                {status.tone === "warning" ? <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /> : status.tone === "success" ? <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" /> : null}
                <span>{status.text}</span>
              </p>
              <Button type="submit" aria-describedby="enrollment-form-status" aria-busy={creationMutation.isPending} disabled={!canSubmit || creationMutation.isPending} className="min-h-14 w-full shrink-0 rounded-md px-8 text-base font-bold sm:w-auto">
                {creationMutation.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowRight className="h-5 w-5" />}
                {creationMutation.isPending ? (enrollment ? "Mise à jour…" : "Création du dossier…") : enrollment ? "Enregistrer et continuer" : "Créer et continuer"}
              </Button>
            </Card>
          </form>
        </div>
      ) : null}

      {showWizard && step === 2 && enrollment ? (
        <div className={formLayout}>
          <aside aria-label="Récapitulatif du dossier" className={asideColumn}>
            <DossierRecap name={studentName} context={[selectedClass?.name ?? enrollment.className, yearLabel].filter(Boolean).join(" · ")} documents={documentsRecap} />
          </aside>
          <div className={formColumn}>
            <RequiredDocumentsCard query={documentsQuery} uploads={uploads} canEdit={hasPermission("enrollments.edit")} isOnline={isOnline} />
            <Card className="flex flex-col-reverse gap-3 rounded-md p-4 shadow-card sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:px-6">
              {canEditDraft ? (
                <Button type="button" variant="outline" className="min-h-10 rounded-md bg-card px-6 font-bold" disabled={finishMutation.isPending} onClick={() => setStep(1)}>
                  <ArrowLeft className="h-4 w-4" />Modifier les informations
                </Button>
              ) : <span />}
              <div className="flex flex-col gap-2 sm:ml-auto sm:items-end">
                <Button type="button" className="min-h-14 rounded-md px-8 text-base font-bold" aria-describedby={missingDocuments ? "enrollment-incomplete-note" : undefined} aria-busy={finishMutation.isPending} disabled={finishMutation.isPending || !isOnline} onClick={() => finishMutation.mutate()}>
                  {finishMutation.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
                  {finishMutation.isPending ? "Vérification…" : "Terminer le dossier"}
                  {finishMutation.isPending ? null : <ArrowRight className="h-5 w-5" />}
                </Button>
                {missingDocuments ? <p id="enrollment-incomplete-note" className="text-[0.8125rem] text-muted-foreground sm:text-right">Le dossier sera enregistré comme incomplet.</p> : null}
              </div>
            </Card>
          </div>
        </div>
      ) : null}
    </PageLayout>

    <ConfirmActionDialog
      open={leaveGuard.isAsking}
      onOpenChange={(open) => { if (!open) leaveGuard.stay() }}
      title="Quitter sans enregistrer ?"
      description="La saisie de ce dossier n’est pas enregistrée. Si vous quittez la page, elle sera perdue."
      confirmLabel="Quitter la page"
      cancelLabel="Rester sur la page"
      onConfirm={leaveGuard.leave}
    />
    </>
  )
}
