import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { STATUS_PILL } from "../lesson-log.logic"

/** Pastille de statut du cahier de textes (tokens du thème, lisible en clair et en sombre). */
export function LessonLogStatusPill({ tone, icon: Icon, children, className }: {
  tone: keyof typeof STATUS_PILL
  icon?: LucideIcon
  children: ReactNode
  className?: string
}) {
  return (
    <span className={cn("inline-flex min-h-7 max-w-full shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold leading-none", STATUS_PILL[tone], className)}>
      {Icon ? <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : null}
      {children}
    </span>
  )
}
