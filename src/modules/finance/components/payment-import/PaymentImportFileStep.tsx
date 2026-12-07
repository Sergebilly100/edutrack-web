import { useRef, useState, type DragEvent } from "react"
import { AlertCircle, FileSpreadsheet, Upload, X } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { Spinner } from "@/shared/components/Spinner"
import type { PaymentImportAnalysis } from "../../finance.api"
import { fileSizeLabel } from "./payment-import.model"

type PaymentImportFileStepProps = {
  file: File | null
  analysis: PaymentImportAnalysis | null
  isAnalyzing: boolean
  analyzeError: string | null
  disabled?: boolean
  onSelect: (file: File) => void
  onClear: () => void
}

const isXlsx = (file: File) => file.name.toLowerCase().endsWith(".xlsx")

/**
 * Choix du fichier de la caisse. Une fois choisi, le fichier reste affiché en carte
 * (nom, taille, nombre de lignes lues) : on voit sans ambiguïté ce qui sera importé.
 */
export function PaymentImportFileStep({ file, analysis, isAnalyzing, analyzeError, disabled = false, onSelect, onClear }: PaymentImportFileStepProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)
  const [formatError, setFormatError] = useState<string | null>(null)

  const select = (selected: File | undefined) => {
    if (!selected) return
    if (!isXlsx(selected)) {
      setFormatError(`« ${selected.name} » n’est pas un fichier Excel .xlsx.`)
      return
    }
    setFormatError(null)
    onSelect(selected)
  }
  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    setIsDragOver(false)
    if (!disabled) select(event.dataTransfer.files[0])
  }

  return (
    <div className="space-y-3">
      <Input
        ref={inputRef}
        id="payment-import-file"
        type="file"
        accept=".xlsx"
        className="peer sr-only"
        disabled={disabled || isAnalyzing}
        onChange={(event) => {
          select(event.target.files?.[0])
          // Permet de choisir à nouveau le même fichier après l'avoir corrigé.
          event.target.value = ""
        }}
      />
      {file ? (
        <div
          className={cn(
            "flex flex-col gap-4 rounded-lg border p-4 sm:flex-row sm:items-center",
            analyzeError ? "border-danger-border bg-danger-tint" : analysis ? "border-success-border bg-success-tint" : "bg-muted/30",
          )}
          aria-live="polite"
        >
          <span className={cn(
            "flex h-12 w-12 shrink-0 items-center justify-center rounded-lg",
            analyzeError ? "bg-card text-danger-strong" : "bg-success-soft text-success-soft-foreground",
          )}>
            {analyzeError ? <AlertCircle className="h-6 w-6" /> : <FileSpreadsheet className="h-6 w-6" />}
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="break-all font-semibold">{file.name}</p>
              {analysis && !analyzeError ? <Badge variant="outline" className="border-success-border bg-card text-success-soft-foreground">Fichier chargé</Badge> : null}
            </div>
            {isAnalyzing ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner size="sm" />Lecture du fichier…</p>
            ) : analyzeError ? (
              <p role="alert" className="text-sm text-danger-strong">{analyzeError}</p>
            ) : analysis ? (
              <p className="text-sm text-muted-foreground">
                {fileSizeLabel(file.size)} · {analysis.rowCount} ligne{analysis.rowCount > 1 ? "s" : ""} de paiement
                {analysis.sheetName ? <> · feuille « {analysis.sheetName} »</> : null}
              </p>
            ) : null}
          </div>
          <div className="flex gap-2 sm:shrink-0">
            <Button type="button" variant="outline" className="min-h-12 flex-1 sm:flex-none" disabled={isAnalyzing || disabled} onClick={() => inputRef.current?.click()}>
              Changer de fichier
            </Button>
            <Button type="button" variant="ghost" size="icon" className="min-h-12 min-w-12" aria-label="Retirer le fichier" disabled={isAnalyzing} onClick={onClear}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ) : (
        <Label
          htmlFor="payment-import-file"
          onDragOver={(event) => { event.preventDefault(); if (!disabled) setIsDragOver(true) }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          className={cn(
            "flex min-h-40 cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-6 text-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2",
            isDragOver ? "border-primary bg-primary/5" : "border-border bg-muted/30 hover:border-primary/50",
            disabled && "cursor-not-allowed opacity-70",
          )}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200">
            <Upload className="h-5 w-5" />
          </span>
          <span>
            <span className="block font-medium">Choisir le fichier Excel de la caisse</span>
            <span className="mt-1 block text-sm font-normal text-muted-foreground">
              Glissez-le ici ou touchez pour parcourir · format .xlsx avec une ligne d’en-têtes
            </span>
          </span>
        </Label>
      )}
      {formatError ? <p role="alert" className="text-sm text-danger-strong">{formatError}</p> : null}
    </div>
  )
}
