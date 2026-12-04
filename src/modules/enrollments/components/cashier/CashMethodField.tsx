import { Banknote, Landmark, Smartphone } from "lucide-react"

import { ChoiceCards, type ChoiceOption } from "@/shared/components/form-screen/ChoiceCards"

export type CashMethod = "cash" | "mobile_money" | "bank_transfer"

/** Modes acceptés par l'API pour un paiement d'inscription (`confirmEnrollmentPayment`). */
const methods: ReadonlyArray<ChoiceOption<CashMethod>> = [
  { value: "cash", label: "Espèces", icon: Banknote },
  { value: "mobile_money", label: "Mobile money", icon: Smartphone },
  { value: "bank_transfer", label: "Virement", icon: Landmark },
]

export function CashMethodField({ value, onChange }: { value: CashMethod; onChange: (method: CashMethod) => void }) {
  return <ChoiceCards idPrefix="enrollment-payment-method" legend="Mode de paiement" value={value} options={methods} onChange={onChange} />
}
