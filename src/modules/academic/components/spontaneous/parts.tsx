import type { ReactNode } from "react"
import { Check } from "lucide-react"

import { Label } from "@/components/ui/label"
import { RadioGroupItem } from "@/components/ui/radio-group"
import { cn } from "@/lib/utils"
import type { StudentItem } from "@/modules/students/students.api"

type Student = Pick<StudentItem, "firstName" | "lastName" | "matricule">

export function StudentAvatar({ student }: { student: Student }) {
  return (
    <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-extrabold text-brand-strong">
      {[student.lastName, student.firstName].map((part) => part.trim().charAt(0)).join("").toUpperCase()}
    </span>
  )
}

export function StudentIdentity({ name, matricule }: { name: string; matricule?: string | null }) {
  return (
    <span className="min-w-0 flex-1 text-left">
      <span className="block break-words text-[0.9375rem] font-bold">{name}</span>
      {matricule ? <span className="block text-[0.8125rem] font-normal text-muted-foreground">{matricule}</span> : null}
    </span>
  )
}

export function SheetCard({ titleId, title, children }: { titleId: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={titleId} className="space-y-3 rounded-card border bg-card p-4">
      <h3 id={titleId} className="text-[1.0625rem] font-bold">{title}</h3>
      {children}
    </section>
  )
}

/** Choix unique en carte : la carte entière est la cible, le rond Radix (masqué) reste le contrôle radio. */
export function RadioCard({ id, value, checked, disabled = false, title, description }: {
  id: string
  value: string
  checked: boolean
  disabled?: boolean
  title: string
  description: string
}) {
  return (
    <Label
      htmlFor={id}
      className={cn(
        "relative flex min-h-[3.5rem] cursor-pointer items-center gap-3 rounded-field border bg-card px-3 py-2.5 font-normal has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
        checked && "border-2 border-primary bg-info-tint",
        disabled && "cursor-not-allowed bg-field-disabled text-muted-foreground opacity-100",
      )}
    >
      <RadioGroupItem id={id} value={value} disabled={disabled} className="sr-only" />
      <span
        aria-hidden="true"
        className={cn("flex h-[1.375rem] w-[1.375rem] shrink-0 items-center justify-center rounded-full border-2", checked ? "border-primary bg-primary text-primary-foreground" : "border-input")}
      >
        {checked ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-bold">{title}</span>
        <span className="block text-[0.8125rem] text-muted-foreground">{description}</span>
      </span>
    </Label>
  )
}
