import { useId } from "react"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  BILLING_CYCLE_LABELS,
  BILLING_CYCLE_PER,
  SCHOOL_BILLING_CYCLES,
  SCHOOL_PLAN_LIMITS,
  SCHOOL_SMS_MODES,
  SMS_MODE_DESCRIPTIONS,
  SMS_MODE_LABELS,
  SMS_MODE_PLAN_NUMBER,
  monthlyEquivalentFcfa,
  type SchoolBillingCycle,
  type SchoolSmsMode,
} from "@/shared/lib/school-plan"
import { DEFAULT_SUBSCRIPTION_COMMISSION_PCT, integerIn, type SchoolPlanDraft, type SchoolPlanDraftErrors } from "@/modules/admin/school-plan-draft"
import { formatFcfa } from "@/shared/utils/formatting"

type SchoolPlanFieldsProps = {
  value: SchoolPlanDraft
  onChange: (next: SchoolPlanDraft) => void
  /** Affichées après une tentative d'envoi (validation graduée). */
  errors?: SchoolPlanDraftErrors
  /** Utilisateurs actifs de l'école, pour signaler un quota inférieur à l'existant. */
  currentTeachers?: number
  currentStaff?: number
  disabled?: boolean
}

export default function SchoolPlanFields({
  value,
  onChange,
  errors = {},
  currentTeachers,
  currentStaff,
  disabled = false,
}: SchoolPlanFieldsProps) {
  const id = useId()
  const set = <K extends keyof SchoolPlanDraft>(key: K, next: SchoolPlanDraft[K]) => onChange({ ...value, [key]: next })
  const amount = integerIn(value.amountFcfa, 0, SCHOOL_PLAN_LIMITS.maxAmountFcfa)
  const maxTeachers = integerIn(value.maxTeachers, 1, SCHOOL_PLAN_LIMITS.maxTeachers)
  const maxStaff = integerIn(value.maxStaff, 1, SCHOOL_PLAN_LIMITS.maxStaff)

  return (
    <div className="space-y-5">
      <fieldset className="space-y-3" disabled={disabled}>
        <legend className="text-sm font-medium">Montant négocié</legend>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-amount`}>Montant à verser (FCFA)</Label>
            <Input
              id={`${id}-amount`}
              inputMode="numeric"
              placeholder="Ex. 150000"
              value={value.amountFcfa}
              aria-invalid={Boolean(errors.amountFcfa)}
              onChange={(event) => set("amountFcfa", event.target.value.replace(/\s/g, ""))}
            />
            {errors.amountFcfa ? <p className="text-xs text-destructive">{errors.amountFcfa}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-cycle`}>Périodicité du versement</Label>
            <Select value={value.billingCycle} onValueChange={(next) => set("billingCycle", next as SchoolBillingCycle)} disabled={disabled}>
              <SelectTrigger id={`${id}-cycle`} className="min-h-12"><SelectValue /></SelectTrigger>
              <SelectContent>
                {SCHOOL_BILLING_CYCLES.map((cycle) => (
                  <SelectItem key={cycle} value={cycle}>{BILLING_CYCLE_LABELS[cycle]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {amount !== null && amount > 0 ? (
          <p className="text-xs text-muted-foreground">
            {formatFcfa(amount)} {BILLING_CYCLE_PER[value.billingCycle]}
            {value.billingCycle !== "monthly"
              ? ` · soit ${formatFcfa(monthlyEquivalentFcfa(amount, value.billingCycle))} par mois (MRR)`
              : ""}
          </p>
        ) : null}
      </fieldset>

      <fieldset className="space-y-3" disabled={disabled}>
        <legend className="text-sm font-medium">Utilisateurs autorisés</legend>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-teachers`}>Professeurs (comptes actifs)</Label>
            <Input
              id={`${id}-teachers`}
              inputMode="numeric"
              placeholder="Ex. 40"
              value={value.maxTeachers}
              aria-invalid={Boolean(errors.maxTeachers)}
              onChange={(event) => set("maxTeachers", event.target.value.trim())}
            />
            {errors.maxTeachers ? <p className="text-xs text-destructive">{errors.maxTeachers}</p> : null}
            {maxTeachers !== null && currentTeachers !== undefined && currentTeachers > maxTeachers ? (
              <p className="text-xs text-amber-700">
                L’école compte déjà {currentTeachers} professeurs actifs : aucun nouveau compte ne pourra être créé ni réactivé.
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-staff`}>Staff administratif (comptes actifs)</Label>
            <Input
              id={`${id}-staff`}
              inputMode="numeric"
              placeholder="Ex. 5"
              value={value.maxStaff}
              aria-invalid={Boolean(errors.maxStaff)}
              onChange={(event) => set("maxStaff", event.target.value.trim())}
            />
            {errors.maxStaff ? <p className="text-xs text-destructive">{errors.maxStaff}</p> : null}
            {maxStaff !== null && currentStaff !== undefined && currentStaff > maxStaff ? (
              <p className="text-xs text-amber-700">
                L’école compte déjà {currentStaff} comptes staff actifs : aucun nouveau compte ne pourra être créé.
              </p>
            ) : null}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Le compte du directeur n’est pas compté.</p>
      </fieldset>

      <fieldset className="space-y-3" disabled={disabled}>
        <legend className="text-sm font-medium">Envoi de SMS</legend>
        <RadioGroup value={value.smsMode} onValueChange={(next) => onChange({
            ...value,
            smsMode: next as SchoolSmsMode,
            // Plan 3 : commission préremplie à 70 % tant que rien n'est saisi.
            commissionPct: next === "subscription" && value.commissionPct.trim() === ""
              ? DEFAULT_SUBSCRIPTION_COMMISSION_PCT
              : value.commissionPct,
          })} className="gap-2">
          {SCHOOL_SMS_MODES.map((mode) => (
            <div key={mode} className="flex items-start gap-3 rounded-md border p-3">
              <RadioGroupItem id={`${id}-sms-${mode}`} value={mode} className="mt-0.5" />
              <Label htmlFor={`${id}-sms-${mode}`} className="space-y-0.5 font-normal">
                <span className="block font-medium">Plan {SMS_MODE_PLAN_NUMBER[mode]} · {SMS_MODE_LABELS[mode]}</span>
                <span className="block text-xs text-muted-foreground">{SMS_MODE_DESCRIPTIONS[mode]}</span>
              </Label>
            </div>
          ))}
        </RadioGroup>
        {value.smsMode === "subscription" ? (
          <div className="space-y-1.5 md:max-w-xs">
            <Label htmlFor={`${id}-commission`}>Commission négociée (%)</Label>
            <Input
              id={`${id}-commission`}
              inputMode="decimal"
              placeholder="Ex. 20"
              value={value.commissionPct}
              aria-invalid={Boolean(errors.commissionPct)}
              onChange={(event) => set("commissionPct", event.target.value.trim())}
            />
            {errors.commissionPct ? <p className="text-xs text-destructive">{errors.commissionPct}</p> : null}
            <p className="text-xs text-muted-foreground">
              Part des abonnements parents reversée à IvoirEdu. 0 % : aucun reversement.
            </p>
          </div>
        ) : null}
      </fieldset>
    </div>
  )
}
