import { useState } from "react"
import { AlertCircle, CheckCircle2, CopyCheck, Upload } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { EmptyState } from "@/shared/components/EmptyState"
import { KeyFigure } from "@/shared/components/KeyFigure"
import { ShowAllButton } from "@/shared/components/ShowAllButton"
import { Spinner } from "@/shared/components/Spinner"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"
import { formatAcademicDate } from "@/shared/lib/academic-calendar"
import { formatFcfa } from "@/shared/utils/formatting"
import { adaptStudentWording } from "@/shared/utils/student-label"
import type { PaymentImportPreview } from "../../finance.api"
import { PAYMENT_METHOD_LABELS } from "./payment-import.model"

const PREVIEW_ROWS = 20

type ReviewTab = "valid" | "duplicates" | "errors"
type ValidRow = PaymentImportPreview["validRows"][number]

type PaymentImportReviewProps = {
  preview: PaymentImportPreview
  confirmedRows: number[]
  onConfirmedRowsChange: (rows: number[]) => void
  isConfirming: boolean
  onConfirm: () => void
}

/** Ouvre l'onglet qui demande une action : doublons à trancher, sinon lignes importées, sinon refus. */
const initialTab = (preview: PaymentImportPreview): ReviewTab =>
  (preview.possibleDuplicates?.length ?? 0) > 0 ? "duplicates" : preview.validRows.length > 0 ? "valid" : "errors"

export function PaymentImportReview({ preview, confirmedRows, onConfirmedRowsChange, isConfirming, onConfirm }: PaymentImportReviewProps) {
  const studentLabels = useStudentLabels()
  const [tab, setTab] = useState<ReviewTab>(() => initialTab(preview))
  const [showAllValid, setShowAllValid] = useState(false)
  const duplicates = preview.possibleDuplicates ?? []
  const confirmedDuplicates = duplicates.filter((row) => confirmedRows.includes(row.rowNumber))
  const importCount = preview.validRows.length + confirmedDuplicates.length
  const importTotal = [...preview.validRows, ...confirmedDuplicates].reduce((sum, row) => sum + row.amount, 0)
  const visibleValid = showAllValid ? preview.validRows : preview.validRows.slice(0, PREVIEW_ROWS)

  return (
    <div className="space-y-5">
      {/* Trois chiffres côte à côte même sur mobile ; les précisions n'apparaissent qu'à partir de la tablette. */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <KeyFigure className="p-3 sm:p-4" label="À importer" value={importCount} tone={importCount > 0 ? "success" : "muted"}
          hint={<span className="hidden sm:inline">{importCount > 0 ? `Total ${formatFcfa(importTotal)}` : "Aucun paiement retenu"}</span>} />
        <KeyFigure className="p-3 sm:p-4" label="À vérifier" value={duplicates.length} tone={duplicates.length > 0 ? "warning" : "muted"}
          hint={<span className="hidden sm:inline">{duplicates.length > 0 ? "Doublons probables, importés seulement si cochés" : "Aucun doublon probable"}</span>} />
        <KeyFigure className="p-3 sm:p-4" label="Écartées" value={preview.errors.length} tone={preview.errors.length > 0 ? "danger" : "muted"}
          hint={<span className="hidden sm:inline">{preview.errors.length > 0 ? "Lignes ignorées, à corriger dans le fichier" : "Aucune ligne refusée"}</span>} />
      </div>

      <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm">
          {importCount > 0
            ? <><span className="font-semibold">{importCount} paiement{importCount > 1 ? "s" : ""}</span> pour <span className="font-semibold tabular-nums">{formatFcfa(importTotal)}</span> {importCount > 1 ? "seront enregistrés, avec un reçu chacun." : "sera enregistré, avec son reçu."}</>
            : duplicates.length > 0
              ? "Aucun paiement ne peut être importé en l’état : corrigez le fichier ou cochez les doublons à garder."
              : "Aucun paiement ne peut être importé en l’état : corrigez les lignes écartées dans le fichier."}
        </p>
        <Button className="min-h-12 sm:shrink-0" disabled={importCount === 0 || isConfirming} onClick={onConfirm}>
          {isConfirming ? <Spinner size="sm" className="mr-2" /> : <Upload className="mr-2 h-4 w-4" />}
          Importer {importCount} paiement{importCount > 1 ? "s" : ""}
        </Button>
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as ReviewTab)} className="space-y-4">
        <TabsList className="grid h-auto w-full grid-cols-3 rounded-lg bg-muted p-1">
          <TabsTrigger value="valid" className="min-h-12 px-2 text-xs sm:text-sm">À importer ({preview.validRows.length})</TabsTrigger>
          <TabsTrigger value="duplicates" className="min-h-12 px-2 text-xs sm:text-sm">À vérifier ({duplicates.length})</TabsTrigger>
          <TabsTrigger value="errors" className="min-h-12 px-2 text-xs sm:text-sm">Écartées ({preview.errors.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="valid" className="space-y-3">
          {preview.validRows.length === 0 ? (
            <EmptyState icon={<CheckCircle2 className="h-6 w-6 text-muted-foreground" />} title="Aucune ligne prête à importer" description="Toutes les lignes du fichier sont écartées ou à vérifier." classNameRendu="py-8" />
          ) : (
            <>
              <ValidRowsList rows={visibleValid} studentLabel={studentLabels.singular} />
              <ShowAllButton showAll={showAllValid} hiddenCount={preview.validRows.length - visibleValid.length} onToggle={() => setShowAllValid((value) => !value)} />
            </>
          )}
        </TabsContent>

        <TabsContent value="duplicates" className="space-y-3">
          {duplicates.length === 0 ? (
            <EmptyState icon={<CopyCheck className="h-6 w-6 text-muted-foreground" />} title="Aucun doublon probable" description="Aucune ligne ne ressemble à un paiement déjà enregistré." classNameRendu="py-8" />
          ) : (
            <div className="space-y-3 rounded-lg border border-warning-border bg-warning-tint p-4">
              <div className="space-y-1">
                <h4 className="font-semibold text-warning-strong">Paiements peut-être déjà enregistrés</h4>
                <p className="text-sm">Ces lignes ne seront pas importées. Cochez uniquement celles qui sont réellement un second versement.</p>
              </div>
              <ul className="space-y-2">
                {duplicates.map((row) => (
                  <li key={row.rowNumber}>
                    <Label htmlFor={`duplicate-${row.rowNumber}`} className="flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border bg-card p-3">
                      <Checkbox
                        id={`duplicate-${row.rowNumber}`}
                        checked={confirmedRows.includes(row.rowNumber)}
                        onCheckedChange={(checked) => onConfirmedRowsChange(checked === true
                          ? [...confirmedRows, row.rowNumber]
                          : confirmedRows.filter((item) => item !== row.rowNumber))}
                      />
                      <span className="min-w-0 space-y-1">
                        <span className="block font-medium">Ligne {row.rowNumber} · {row.studentName} · {formatFcfa(row.amount)} · réf. {row.reference}</span>
                        <span className="block text-sm font-normal text-muted-foreground">{adaptStudentWording(row.reason, studentLabels)}</span>
                      </span>
                    </Label>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </TabsContent>

        <TabsContent value="errors" className="space-y-3">
          {preview.errors.length === 0 ? (
            <EmptyState icon={<CheckCircle2 className="h-6 w-6 text-muted-foreground" />} title="Aucune ligne écartée" description="Toutes les lignes du fichier ont été comprises." classNameRendu="py-8" />
          ) : (
            <>
              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger-strong" />
                Ces lignes ne seront pas importées. Corrigez-les dans le fichier puis importez-le de nouveau : les paiements déjà importés seront écartés automatiquement.
              </p>
              <RejectedRowsList rows={preview.errors.map((error) => ({ ...error, reason: adaptStudentWording(error.reason, studentLabels) }))} />
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

function ValidRowsList({ rows, studentLabel }: { rows: ValidRow[]; studentLabel: string }) {
  return (
    <>
      <ul className="space-y-2 sm:hidden">
        {rows.map((row) => (
          <li key={row.rowNumber} className="rounded-lg border p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">{row.studentName}</p>
                <p className="text-xs text-muted-foreground">{row.matricule} · {row.className}</p>
              </div>
              <p className="shrink-0 font-semibold tabular-nums">{formatFcfa(row.amount)}</p>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Ligne {row.rowNumber} · {formatAcademicDate(row.paymentDate)} · {PAYMENT_METHOD_LABELS[row.method]} · réf. {row.reference}
            </p>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-lg border sm:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">Ligne</TableHead>
              <TableHead>{studentLabel}</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Mode</TableHead>
              <TableHead>Référence</TableHead>
              <TableHead className="text-right">Montant</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.rowNumber}>
                <TableCell className="tabular-nums text-muted-foreground">{row.rowNumber}</TableCell>
                <TableCell>
                  {row.studentName}
                  <span className="block text-xs text-muted-foreground">{row.matricule} · {row.className}</span>
                </TableCell>
                <TableCell className="whitespace-nowrap">{formatAcademicDate(row.paymentDate)}</TableCell>
                <TableCell>{PAYMENT_METHOD_LABELS[row.method]}</TableCell>
                <TableCell className="break-all">{row.reference}</TableCell>
                <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">{formatFcfa(row.amount)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  )
}

/** Lignes refusées : numéro de ligne du fichier et motif. Réutilisé après l'import. */
export function RejectedRowsList({ rows }: { rows: Array<{ rowNumber: number; reason: string }> }) {
  return (
    <ul className="divide-y rounded-lg border">
      {rows.map((row) => (
        <li key={`${row.rowNumber}-${row.reason}`} className="flex gap-3 p-3 text-sm">
          <span className="w-16 shrink-0 font-medium tabular-nums">Ligne {row.rowNumber}</span>
          <span className="min-w-0 break-words">{row.reason}</span>
        </li>
      ))}
    </ul>
  )
}
