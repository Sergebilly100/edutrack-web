import type { FocusEvent, ReactNode } from "react"

import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { FieldError, fieldClass, invalidFieldClass } from "./field-styles"

export type ControlProps = {
  id: string
  className: string
  "aria-invalid": true | undefined
  "aria-required": true | undefined
  "aria-describedby": string | undefined
  onBlur: (event: FocusEvent<HTMLElement>) => void
}

type Props = {
  id: string
  label: string
  required?: boolean
  optional?: boolean
  help?: ReactNode
  error?: string | null
  /** Le champ a été quitté. Ouvrir sa liste déroulante ne compte pas comme le quitter. */
  onLeave?: () => void
  className?: string
  children: (control: ControlProps) => ReactNode
}

/** Libellé au-dessus, contrôle de 52 px, puis aide et erreur reliées au contrôle. */
export function FormField({ id, label, required, optional, help, error, onLeave, className, children }: Props) {
  const described = [error ? `${id}-error` : null, help ? `${id}-help` : null].filter(Boolean).join(" ")
  return (
    <div className={cn("min-w-0 space-y-2", className)}>
      <Label htmlFor={id} className="block text-sm font-bold">
        {label}
        {required ? <span className="text-danger-strong"> *</span> : null}
        {optional ? <span className="font-normal text-muted-foreground"> (facultatif)</span> : null}
      </Label>
      {children({
        id,
        className: cn(fieldClass, "h-[3.25rem] w-full", error && invalidFieldClass),
        "aria-invalid": error ? true : undefined,
        "aria-required": required ? true : undefined,
        "aria-describedby": described || undefined,
        onBlur: (event) => { if (event.currentTarget.getAttribute("aria-expanded") !== "true") onLeave?.() },
      })}
      {error ? <div id={`${id}-error`}><FieldError>{error}</FieldError></div> : null}
      {help ? <p id={`${id}-help`} className="text-[0.8125rem] text-muted-foreground">{help}</p> : null}
    </div>
  )
}
