import type { ReactNode } from "react"
import { CircleAlert } from "lucide-react"

export const fieldClass = "rounded-field px-4"

export const invalidFieldClass = "border-danger-strong ring-4 ring-danger-soft focus-visible:ring-4 focus-visible:ring-danger-soft"

export const FieldError = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="flex items-start gap-1.5 text-[0.8125rem] font-bold text-danger-strong">
    <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
    <span>{children}</span>
  </p>
)
