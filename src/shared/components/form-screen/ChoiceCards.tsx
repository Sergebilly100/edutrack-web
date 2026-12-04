import type { FocusEvent, ReactNode } from "react"
import { Check, type LucideIcon } from "lucide-react"

import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { cn } from "@/lib/utils"
import { FieldError, invalidFieldClass } from "./field-styles"

export type ChoiceOption<T extends string> = { value: T; label: string; icon?: LucideIcon }

type Props<T extends string> = {
  /** Préfixe des identifiants : chaque choix porte `${idPrefix}-${value}`. */
  idPrefix: string
  legend: ReactNode
  value: T | ""
  options: ReadonlyArray<ChoiceOption<T>>
  onChange: (value: T) => void
  /** Appelé quand le focus quitte le groupe entier. */
  onBlur?: () => void
  required?: boolean
  error?: string | null
  /** Coche sur le choix retenu, pour les choix sans icône propre. */
  checkmark?: boolean
  gridClassName?: string
}

/** Choix visibles en cartes : la carte entière est la cible, le rond Radix reste le contrôle radio. */
export function ChoiceCards<T extends string>({ idPrefix, legend, value, options, onChange, onBlur, required, error, checkmark, gridClassName }: Props<T>) {
  const handleBlur = (event: FocusEvent<HTMLFieldSetElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) onBlur?.()
  }
  return (
    <fieldset className="min-w-0" onBlur={handleBlur}>
      <legend id={`${idPrefix}-legend`} className="mb-2 text-sm font-bold">
        {legend}
        {required ? <span className="text-danger-strong">{"\u00a0"}*</span> : null}
      </legend>
      <RadioGroup
        value={value}
        onValueChange={(next) => onChange(next as T)}
        aria-labelledby={`${idPrefix}-legend`}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${idPrefix}-error` : undefined}
        className={cn("grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3", gridClassName)}
      >
        {options.map(({ value: option, label, icon: Icon }) => (
          <Label
            key={option}
            htmlFor={`${idPrefix}-${option}`}
            className={cn(
              "relative flex min-h-[3.25rem] cursor-pointer items-center justify-center gap-2 rounded-field border border-input bg-card px-3 text-center text-sm font-bold has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-info-tint has-[[data-state=checked]]:text-brand-strong has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
              error && invalidFieldClass,
            )}
          >
            <RadioGroupItem id={`${idPrefix}-${option}`} value={option} className="sr-only" />
            {Icon ? <Icon aria-hidden="true" className="h-4 w-4 shrink-0" /> : null}
            {checkmark && value === option ? <Check aria-hidden="true" className="h-4 w-4 shrink-0" /> : null}
            {label}
          </Label>
        ))}
      </RadioGroup>
      {error ? <div id={`${idPrefix}-error`} className="mt-2"><FieldError>{error}</FieldError></div> : null}
    </fieldset>
  )
}
