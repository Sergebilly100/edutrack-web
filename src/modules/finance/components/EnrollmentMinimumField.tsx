import { useId } from "react"

import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { formatFcfa } from "@/shared/utils/formatting"
import type { EnrollmentMinimumDraft } from "../enrollment-minimum"
import { useStudentLabels } from "@/shared/hooks/useStudentLabel"

type EnrollmentMinimumFieldProps = {
  value: EnrollmentMinimumDraft
  onChange: (value: EnrollmentMinimumDraft) => void
  /** Reste de scolarité plafonnant le montant, quand il est connu. */
  max?: number
  /** Modification d'un accord existant : décochée, le minimum déjà fixé n'est pas touché. */
  editing?: boolean
  /** Montant déjà fixé sur cette inscription : on l'annonce et on propose seulement de le mettre à jour. */
  current?: number
}

/** Option « Montant personnalisé à l'inscription » : proposée seulement pour un élève dont l'inscription attend la caisse. */
export function EnrollmentMinimumField({ value, onChange, max, editing = false, current }: EnrollmentMinimumFieldProps) {
  const studentLabels = useStudentLabels()
  const id = useId()
  const amount = Number(value.amount)
  const exceeds = value.enabled && max !== undefined && amount > max
  const alreadySet = current !== undefined
  const toggle = (enabled: boolean) => onChange({ enabled, amount: enabled && !value.amount && alreadySet ? String(current) : value.amount })
  return (
    <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-950 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
      {alreadySet ? (
        <p role="status" className="rounded-md border border-blue-300 bg-background px-3 py-2 text-sm text-foreground dark:border-blue-800">
          Un montant personnalisé à l’inscription est déjà accordé à cet {studentLabels.singularLower} : <strong className="whitespace-nowrap tabular-nums">{formatFcfa(current)}</strong>.
        </p>
      ) : null}
      <div className="flex items-start gap-3">
        <Checkbox
          id={`${id}-enabled`}
          className="mt-1 h-5 w-5"
          checked={value.enabled}
          onCheckedChange={(checked) => toggle(checked === true)}
        />
        <div className="space-y-1">
          <Label htmlFor={`${id}-enabled`} className="min-h-6 cursor-pointer font-semibold">{alreadySet ? "Mettre à jour ce montant" : "Montant personnalisé à l’inscription"}</Label>
          <p className="text-sm">
            {alreadySet
              ? "Décochée, le montant déjà accordé reste en place : c’est lui que la caisse exige."
              : `Inscription en attente de caisse : fixez le montant que la famille verse pour confirmer l’inscription, à la place du minimum du plan.${editing ? " Décochée, le minimum déjà fixé reste inchangé." : " Décochée, la caisse exige le minimum du plan."}`}
            {" "}Les alertes parents imposées s’ajoutent à ce montant.
          </p>
        </div>
      </div>
      {value.enabled ? (
        <div className="space-y-1">
          <Label htmlFor={`${id}-amount`}>{alreadySet ? "Nouveau montant à verser pour confirmer (FCFA)" : "Montant à verser pour confirmer (FCFA)"}</Label>
          <Input
            id={`${id}-amount`}
            className="min-h-12 bg-background text-foreground"
            inputMode="numeric"
            value={value.amount}
            aria-invalid={exceeds}
            aria-describedby={`${id}-help`}
            onChange={(event) => onChange({ ...value, amount: event.target.value.replace(/\D/g, "") })}
          />
          <p id={`${id}-help`} className={exceeds ? "text-sm text-destructive" : "text-sm"} role={exceeds ? "alert" : undefined}>
            {exceeds && max !== undefined ? `Le montant dépasse le reste de scolarité (${formatFcfa(max)}).` : max !== undefined ? `Au plus ${formatFcfa(max)} (reste de scolarité).` : "Au plus le reste de scolarité après l’accord."}
          </p>
        </div>
      ) : null}
    </div>
  )
}
