import { Hand, Mail, MessageSquare, type LucideIcon } from "lucide-react"

import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { cn } from "@/lib/utils"
import type { ParentAccessDelivery } from "@/modules/subscriptions/parent-access-channels"

export type DeliveryOption = { value: ParentAccessDelivery; description: string; disabled: boolean }

const LABELS: Record<ParentAccessDelivery, { title: string; icon: LucideIcon }> = {
  sms: { title: "SMS", icon: MessageSquare },
  email: { title: "E-mail", icon: Mail },
  manual: { title: "En main propre", icon: Hand },
}

export function AccessDeliveryChoice({ options, value, onChange, disabled = false }: {
  options: DeliveryOption[]
  value: ParentAccessDelivery
  onChange: (value: ParentAccessDelivery) => void
  /** Pendant la préparation de l'accès : le choix est figé. */
  disabled?: boolean
}) {
  return (
    <RadioGroup aria-label="Mode de transmission des identifiants" value={value} onValueChange={(next) => onChange(next as ParentAccessDelivery)} disabled={disabled} className="grid gap-3 sm:grid-cols-3">
      {options.map((option) => {
        const { title, icon: Icon } = LABELS[option.value]
        const selected = option.value === value
        const id = `delivery-${option.value}`
        return (
          <Label key={option.value} htmlFor={id} className={cn(
            "relative flex min-h-12 cursor-pointer flex-col items-start gap-2 rounded-md border bg-card p-4 font-normal transition-colors",
            selected ? "border-primary bg-brand-tint" : "hover:bg-muted/50",
            option.disabled && "cursor-not-allowed opacity-60 hover:bg-card",
          )}>
            <RadioGroupItem id={id} value={option.value} disabled={option.disabled} aria-label={title} className="absolute right-3 top-3 h-5 w-5" />
            <span aria-hidden="true" className={cn("flex h-10 w-10 items-center justify-center rounded-md", selected ? "bg-card text-primary" : "bg-neutral-soft text-neutral-strong")}>
              <Icon className="h-5 w-5" />
            </span>
            <span className="text-sm font-bold">{title}</span>
            <span className="break-words text-xs text-muted-foreground">{option.description}</span>
          </Label>
        )
      })}
    </RadioGroup>
  )
}
