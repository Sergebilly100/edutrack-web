import { Banknote, Landmark, Smartphone } from "lucide-react"

import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

export type CashMethod = "cash" | "mobile_money" | "bank_transfer"

/** Modes acceptés par l'API pour un paiement d'inscription (`confirmEnrollmentPayment`). */
const methods: ReadonlyArray<{ value: CashMethod; label: string; icon: typeof Banknote }> = [
  { value: "cash", label: "Espèces", icon: Banknote },
  { value: "mobile_money", label: "Mobile money", icon: Smartphone },
  { value: "bank_transfer", label: "Virement", icon: Landmark },
]

export function CashMethodField({ value, onChange }: { value: CashMethod; onChange: (method: CashMethod) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend id="enrollment-payment-method-legend" className="mb-2 text-sm font-bold">Mode de paiement</legend>
      <RadioGroup
        value={value}
        onValueChange={(next) => onChange(next as CashMethod)}
        aria-labelledby="enrollment-payment-method-legend"
        className="grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3"
      >
        {methods.map(({ value: method, label, icon: Icon }) => (
          <Label
            key={method}
            htmlFor={`enrollment-payment-method-${method}`}
            className="relative flex min-h-[3.75rem] cursor-pointer items-center justify-center gap-2 rounded-field border border-input bg-card px-3 text-center text-sm font-bold has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-info-tint has-[[data-state=checked]]:text-brand-strong has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2"
          >
            {/* La carte entière est la cible ; le rond Radix reste le contrôle radio, masqué à l'œil. */}
            <RadioGroupItem id={`enrollment-payment-method-${method}`} value={method} className="sr-only" />
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
            {label}
          </Label>
        ))}
      </RadioGroup>
    </fieldset>
  )
}
