import { ChevronDown, Plus, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { Spinner } from "@/shared/components/Spinner"
import type { PaymentMethod } from "../../finance.api"
import {
  PAYMENT_IMPORT_TARGET_LABELS,
  PAYMENT_METHOD_LABELS,
  type DraftMappingField,
  type DraftTranslation,
  type PaymentImportTarget,
} from "./payment-import.model"

type MethodTranslationsProps = {
  translations: DraftTranslation[]
  /** Valeurs du fichier : seules leurs traductions sont montrées (les autres restent mémorisées). */
  fileValues?: string[]
  /** Profil sans fichier : la valeur source se saisit, et des lignes s'ajoutent ou se retirent. */
  editableSource?: boolean
  onChange: (index: number, patch: Partial<DraftTranslation>) => void
  onRemove?: (index: number) => void
  onAdd?: () => void
}

export function MethodTranslations({ translations, fileValues, editableSource = false, onChange, onRemove, onAdd }: MethodTranslationsProps) {
  const rows = translations
    .map((translation, index) => ({ translation, index }))
    .filter(({ translation }) => !fileValues || fileValues.includes(translation.sourceValue))
  return (
    <div className="space-y-2">
      {rows.map(({ translation, index }) => (
        <div key={index} className="grid items-center gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_auto]">
          {editableSource ? (
            <Input aria-label="Valeur dans le fichier" className="min-h-12" value={translation.sourceValue} onChange={(event) => onChange(index, { sourceValue: event.target.value })} />
          ) : (
            <p className="font-medium">« {translation.sourceValue} »</p>
          )}
          <Select value={translation.targetValue} onValueChange={(value) => onChange(index, { targetValue: value as PaymentMethod })}>
            <SelectTrigger className="min-h-12" aria-label={`Mode IvoirEdu pour « ${translation.sourceValue} »`} aria-invalid={!translation.targetValue}>
              <SelectValue placeholder="Choisir le mode" />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
          {onRemove ? (
            <Button type="button" variant="ghost" size="icon" className="min-h-12 min-w-12" aria-label="Supprimer la traduction" onClick={() => onRemove(index)}>
              <Trash2 className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
      ))}
      {onAdd ? (
        <Button type="button" variant="outline" className="min-h-12" onClick={onAdd}>
          <Plus className="mr-2 h-4 w-4" />
          Ajouter une valeur
        </Button>
      ) : null}
    </div>
  )
}

type SavedProfileCardProps = {
  label: string | null
  fields: DraftMappingField[]
  open: boolean
  onOpenChange: (open: boolean) => void
  ready: boolean
  isSaving: boolean
  onColumnChange: (target: PaymentImportTarget, column: string) => void
  onTranslationChange: (index: number, patch: Partial<DraftTranslation>) => void
  onTranslationRemove: (index: number) => void
  onTranslationAdd: () => void
  onSave: () => void
}

/**
 * Correspondances mémorisées (profil) : consultables et modifiables sans fichier,
 * repliées par défaut pour ne pas encombrer le parcours d'import.
 */
export function SavedProfileCard(props: SavedProfileCardProps) {
  const method = props.fields.find((field) => field.targetField === "method")
  return (
    <Collapsible open={props.open} onOpenChange={props.onOpenChange} className="rounded-lg border bg-card shadow-sm">
      <CollapsibleTrigger asChild>
        <Button type="button" variant="ghost" className="flex h-auto min-h-12 w-full items-center justify-between gap-3 whitespace-normal rounded-lg p-4 text-left">
          <span className="min-w-0">
            <span className="block font-medium">Correspondances enregistrées</span>
            <span className="block text-sm font-normal text-muted-foreground">
              {props.label ?? "Profil paiements"} · reprises automatiquement à chaque import
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-sm font-normal text-muted-foreground">
            {props.open ? "Fermer" : "Modifier le profil"}
            <ChevronDown className={cn("h-4 w-4 transition-transform", props.open && "rotate-180")} />
          </span>
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-5 border-t p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {props.fields.map((field) => (
            <div key={field.targetField} className="space-y-2">
              <Label htmlFor={`profile-${field.targetField}`}>Colonne « {PAYMENT_IMPORT_TARGET_LABELS[field.targetField]} »</Label>
              <Input id={`profile-${field.targetField}`} className="min-h-12" value={field.sourceColumnLabel} onChange={(event) => props.onColumnChange(field.targetField, event.target.value)} />
            </div>
          ))}
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Traductions du mode de paiement</p>
          <MethodTranslations
            translations={method?.translations ?? []}
            editableSource
            onChange={props.onTranslationChange}
            onRemove={props.onTranslationRemove}
            onAdd={props.onTranslationAdd}
          />
        </div>
        <Button className="min-h-12" disabled={!props.ready || props.isSaving} onClick={props.onSave}>
          {props.isSaving ? <Spinner size="sm" className="mr-2" /> : null}
          Enregistrer le profil
        </Button>
      </CollapsibleContent>
    </Collapsible>
  )
}
