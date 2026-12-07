import { useEffect, useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CalendarRange, CheckCircle2, Columns3, Info } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useToast } from "@/components/ui/use-toast"
import { userMessageOf } from "@/shared/api/api-error"
import { ColumnMappingFields } from "@/shared/components/ColumnMappingFields"
import { Spinner } from "@/shared/components/Spinner"
import { usePermissions } from "@/shared/hooks/usePermissions"
import { formatAcademicDate } from "@/shared/lib/academic-calendar"
import { todayInBusinessTimezone } from "@/shared/lib/business-date"
import {
  analyzePaymentImport,
  confirmPaymentImport,
  getPaymentMappingProfile,
  previewPaymentImport,
  savePaymentMappingProfile,
  type PaymentImportAnalysis,
  type PaymentImportPreview,
} from "../finance.api"
import { ImportStep, type ImportStepState } from "./payment-import/ImportStep"
import { PaymentImportFileStep } from "./payment-import/PaymentImportFileStep"
import { MethodTranslations, SavedProfileCard } from "./payment-import/PaymentMappingEditors"
import { PaymentImportResult, type PaymentImportOutcome } from "./payment-import/PaymentImportResult"
import { PaymentImportReview } from "./payment-import/PaymentImportReview"
import {
  PAYMENT_IMPORT_TARGET_LABELS,
  acceptedPaymentDateRange,
  draftFieldsFrom,
  draftFieldsFromProfile,
  finalizeFields,
  isMappingReady,
  withFileTranslations,
  type DraftMappingField,
  type DraftTranslation,
  type PaymentImportTarget,
} from "./payment-import/payment-import.model"

const PROFILE_QUERY_KEY = ["finance", "payment-import", "profile"] as const

type PaymentImportPanelProps = {
  /** Année active : l'import y enregistre toujours les paiements, quelle que soit l'année affichée. */
  activeYear?: { label: string; startDate: string; endDate: string } | null
  /** Libellé de l'année affichée sur la page, quand ce n'est pas l'année active. */
  displayedYearLabel?: string
}

export function PaymentImportPanel({ activeYear, displayedYearLabel }: PaymentImportPanelProps = {}) {
  const { toast } = useToast()
  const { hasPermission } = usePermissions()
  const queryClient = useQueryClient()
  const profileQuery = useQuery({ queryKey: PROFILE_QUERY_KEY, queryFn: getPaymentMappingProfile })
  const [file, setFile] = useState<File | null>(null)
  const [analysis, setAnalysis] = useState<PaymentImportAnalysis | null>(null)
  const [analyzeError, setAnalyzeError] = useState<string | null>(null)
  const [preview, setPreview] = useState<PaymentImportPreview | null>(null)
  const [outcome, setOutcome] = useState<PaymentImportOutcome | null>(null)
  const [fields, setFields] = useState<DraftMappingField[]>([])
  const [mappingOpen, setMappingOpen] = useState(true)
  const [profileOpen, setProfileOpen] = useState(false)
  // Doublons probables que l'utilisateur demande d'importer quand même : aucun par défaut.
  const [confirmedRows, setConfirmedRows] = useState<number[]>([])
  useEffect(() => { setConfirmedRows([]) }, [preview])
  useEffect(() => {
    if (profileQuery.data !== undefined && !file) setFields(draftFieldsFromProfile(profileQuery.data))
  }, [profileQuery.data, file])

  const methodField = fields.find((field) => field.targetField === "method")
  const fileMethods = analysis && methodField?.sourceColumnLabel ? analysis.distinctValuesByColumn[methodField.sourceColumnLabel] ?? [] : []
  const ready = isMappingReady(fields)

  const reset = () => {
    setFile(null); setAnalysis(null); setAnalyzeError(null); setPreview(null); setOutcome(null)
    setFields(draftFieldsFromProfile(profileQuery.data)); setMappingOpen(true)
  }

  const analyzeMutation = useMutation({
    mutationFn: analyzePaymentImport,
    onSuccess: (data) => {
      const matched = draftFieldsFrom(data.matchedFields).map((field) => {
        if (field.targetField !== "method" || !field.sourceColumnLabel) return field
        return { ...field, translations: withFileTranslations(field.translations, data.distinctValuesByColumn?.[field.sourceColumnLabel] ?? []) }
      })
      setAnalysis(data); setPreview(null); setFields(matched)
      // Profil reconnu en entier : la correspondance se résume, elle reste modifiable.
      setMappingOpen(!isMappingReady(matched))
    },
    onError: (error) => {
      const message = userMessageOf(error, "Vérifiez qu’il s’agit d’un fichier Excel contenant une ligne d’en-têtes.")
      setAnalyzeError(message)
      toast({ title: "Fichier illisible", description: message, variant: "destructive" })
    },
  })
  const saveMutation = useMutation({
    mutationFn: () => savePaymentMappingProfile({ label: profileQuery.data?.label ?? undefined, fields: finalizeFields(fields) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_KEY }); setProfileOpen(false)
      toast({ title: "Profil de mapping enregistré" })
    },
    onError: (error) => toast({ title: "Profil incomplet", description: userMessageOf(error, "Vérifiez toutes les correspondances."), variant: "destructive" }),
  })
  const previewMutation = useMutation({
    mutationFn: async () => {
      await savePaymentMappingProfile({ label: file?.name, fields: finalizeFields(fields) })
      return previewPaymentImport(file!)
    },
    onSuccess: async (data) => {
      setPreview(data); setMappingOpen(false)
      await queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_KEY })
    },
    onError: (error) => toast({ title: "Aperçu impossible", description: userMessageOf(error, "Vérifiez le mapping."), variant: "destructive" }),
  })
  const confirmMutation = useMutation({
    mutationFn: () => confirmPaymentImport(file!, confirmedRows),
    onSuccess: async (result) => {
      toast({
        title: `${result.createdCount} paiement${result.createdCount > 1 ? "s" : ""} importé${result.createdCount > 1 ? "s" : ""}`,
        description: result.errors.length ? `${result.errors.length} ligne(s) ignorée(s).` : "Toutes les lignes ont été traitées.",
      })
      setOutcome({ fileName: file?.name ?? "", createdCount: result.createdCount, totalRows: result.totalRows, errors: result.errors })
      setPreview(null)
      await queryClient.invalidateQueries({ queryKey: ["finance"] })
    },
    onError: (error) => toast({ title: "Import impossible", description: userMessageOf(error, "Le fichier a été revalidé sans pouvoir être importé."), variant: "destructive" }),
  })

  const selectFile = (selected: File) => {
    setFile(selected); setAnalysis(null); setAnalyzeError(null); setPreview(null); setOutcome(null)
    analyzeMutation.mutate(selected)
  }
  // Toute modification de la correspondance rend l'aperçu périmé : il sera régénéré.
  const updateColumn = (targetField: PaymentImportTarget, sourceColumnLabel: string) => {
    setPreview(null)
    setFields((current) => current.map((field) => {
      if (field.targetField !== targetField) return field
      if (targetField !== "method" || !analysis) return { ...field, sourceColumnLabel }
      return { ...field, sourceColumnLabel, translations: withFileTranslations([], analysis.distinctValuesByColumn[sourceColumnLabel] ?? []).map((item) =>
        field.translations.find((known) => known.sourceValue === item.sourceValue) ?? item) }
    }))
  }
  const updateTranslations = (update: (translations: DraftTranslation[]) => DraftTranslation[]) => {
    setPreview(null)
    setFields((current) => current.map((field) => field.targetField === "method" ? { ...field, translations: update(field.translations) } : field))
  }
  const changeTranslation = (index: number, patch: Partial<DraftTranslation>) =>
    updateTranslations((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item))

  const today = todayInBusinessTimezone()
  const dateRange = activeYear ? acceptedPaymentDateRange(activeYear, today) : null
  const fileState: ImportStepState = analysis ? "done" : "active"
  const mappingState: ImportStepState = !analysis ? "pending" : preview ? "done" : "active"
  const reviewState: ImportStepState = preview ? "active" : "pending"

  return (
    <section className="space-y-5">
      <div className="space-y-4 rounded-lg border bg-card p-4 shadow-sm sm:p-5">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold" data-tour="finance-import">Import des paiements</h2>
          <p className="text-sm text-muted-foreground">
            Enregistrez en une fois les versements tenus dans le fichier Excel de votre caisse. Rien n’est enregistré avant votre confirmation.
          </p>
        </div>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          <li className="flex items-start gap-2">
            <Columns3 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <span>Cinq colonnes obligatoires : matricule, montant, date, référence et mode de paiement.</span>
          </li>
          <li className="flex items-start gap-2">
            <CalendarRange className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <span>
              {dateRange
                ? <>Paiements datés du <strong className="font-medium">{formatAcademicDate(dateRange.from)}</strong> au <strong className="font-medium">{formatAcademicDate(dateRange.to)}</strong>{dateRange.endsToday ? " (aujourd’hui)" : ""} : jamais dans le futur.</>
                : "Paiements datés dans l’année active, jamais dans le futur."}
            </span>
          </li>
        </ul>
        {activeYear === null ? (
          <Alert variant="destructive">
            <Info className="h-4 w-4" />
            <AlertDescription>Aucune année scolaire active : ouvrez l’année avant d’importer des paiements.</AlertDescription>
          </Alert>
        ) : activeYear && displayedYearLabel ? (
          <Alert>
            <Info className="h-4 w-4" />
            <AlertDescription>
              Les paiements importés sont enregistrés dans l’année active <strong>{activeYear.label}</strong>, pas dans l’année affichée ({displayedYearLabel}).
            </AlertDescription>
          </Alert>
        ) : null}
      </div>

      {outcome ? (
        <PaymentImportResult outcome={outcome} canViewHistory={hasPermission("payments.view")} onRestart={reset} />
      ) : (
        <>
          <ImportStep index={1} title="Fichier de la caisse" state={fileState} tour="finance-import-file"
            description={analysis ? undefined : "Choisissez le fichier .xlsx exporté de votre caisse."}>
            <PaymentImportFileStep
              file={file}
              analysis={analysis}
              isAnalyzing={analyzeMutation.isPending}
              analyzeError={analyzeError}
              disabled={activeYear === null || previewMutation.isPending || confirmMutation.isPending}
              onSelect={selectFile}
              onClear={reset}
            />
          </ImportStep>

          <ImportStep index={2} title="Correspondance des colonnes" state={mappingState}
            description={!analysis ? "Disponible une fois le fichier lu." : "Indiquez quelle colonne du fichier contient chaque information."}
            summary="5 colonnes associées">
            {mappingOpen ? (
              <>
                <ColumnMappingFields
                  fields={fields}
                  headers={analysis?.headers ?? []}
                  idPrefix="payment-mapping"
                  labels={PAYMENT_IMPORT_TARGET_LABELS}
                  onChange={updateColumn}
                />
                {fileMethods.length > 0 ? (
                  <div className="space-y-2">
                    <h4 className="font-semibold">Traduction des modes de paiement</h4>
                    <p className="text-sm text-muted-foreground">Associez chaque libellé du fichier à un mode IvoirEdu.</p>
                    <MethodTranslations translations={methodField?.translations ?? []} fileValues={fileMethods} onChange={changeTranslation} />
                  </div>
                ) : null}
              </>
            ) : (
              <div className="space-y-3">
                <p className="flex items-start gap-2 text-sm font-medium text-success-soft-foreground">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  Correspondances enregistrées : elles seront reprises automatiquement au prochain import.
                </p>
                {preview ? null : <dl className="grid gap-2 sm:grid-cols-2">
                  {fields.map((field) => (
                    <div key={field.targetField} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
                      <dt className="text-muted-foreground">{PAYMENT_IMPORT_TARGET_LABELS[field.targetField]}</dt>
                      <dd className="min-w-0 truncate font-medium">{field.sourceColumnLabel}</dd>
                    </div>
                  ))}
                </dl>}
                <Button type="button" variant="outline" className="min-h-12" onClick={() => setMappingOpen(true)}>Modifier les correspondances</Button>
              </div>
            )}
            {!preview ? (
              <Button className="min-h-12" disabled={!ready || previewMutation.isPending || !file} onClick={() => previewMutation.mutate()}>
                {previewMutation.isPending ? <Spinner size="sm" className="mr-2" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                {previewMutation.isPending ? "Vérification des lignes…" : "Enregistrer et générer l’aperçu"}
              </Button>
            ) : null}
          </ImportStep>

          <ImportStep index={3} title="Vérification et import" state={reviewState}
            description={preview ? `${preview.totalRows} ligne${preview.totalRows > 1 ? "s" : ""} vérifiée${preview.totalRows > 1 ? "s" : ""} : contrôlez le résultat avant d’importer.` : "Disponible après l’aperçu."}>
            {preview ? (
              <PaymentImportReview
                preview={preview}
                confirmedRows={confirmedRows}
                onConfirmedRowsChange={setConfirmedRows}
                isConfirming={confirmMutation.isPending}
                onConfirm={() => confirmMutation.mutate()}
              />
            ) : null}
          </ImportStep>

          {!file && profileQuery.data ? (
            <SavedProfileCard
              label={profileQuery.data.label}
              fields={fields}
              open={profileOpen}
              onOpenChange={setProfileOpen}
              ready={ready}
              isSaving={saveMutation.isPending}
              onColumnChange={(target, column) => setFields((current) => current.map((field) => field.targetField === target ? { ...field, sourceColumnLabel: column } : field))}
              onTranslationChange={changeTranslation}
              onTranslationRemove={(index) => updateTranslations((items) => items.filter((_, itemIndex) => itemIndex !== index))}
              onTranslationAdd={() => updateTranslations((items) => [...items, { sourceValue: "", targetValue: "cash" }])}
              onSave={() => saveMutation.mutate()}
            />
          ) : null}
        </>
      )}
    </section>
  )
}
