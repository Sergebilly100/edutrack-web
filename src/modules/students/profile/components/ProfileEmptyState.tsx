import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"

import { Card } from "@/components/ui/card"

/** Absence de données d'un onglet : une explication à la place de cartes remplies de « — ». */
export function ProfileEmptyState({ icon: Icon, title, message, children }: {
  icon: LucideIcon
  title: string
  message: string
  /** Détail facultatif (ex. état de chaque période). */
  children?: ReactNode
}) {
  return (
    <Card className="flex flex-col items-center gap-2 rounded-md px-4 py-10 text-center shadow-card">
      <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand-strong">
        <Icon className="h-6 w-6" />
      </span>
      <h3 className="mt-1 text-base font-semibold">{title}</h3>
      <p className="max-w-md text-sm text-muted-foreground">{message}</p>
      {children ? <div className="mt-3 w-full max-w-md">{children}</div> : null}
    </Card>
  )
}

/** Périodes de l'année et leur état, en une ligne chacune. */
export function PeriodStatusList({ label, rows }: { label: string; rows: Array<{ key: string; period: string; status: string; detail?: string }> }) {
  return (
    <ul aria-label={label} className="space-y-2 text-left">
      {rows.map((row) => (
        <li key={row.key} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md border bg-muted/40 px-4 py-3 text-sm">
          <span className="font-semibold">{row.period}</span>
          <span className="text-muted-foreground">{[row.status, row.detail].filter(Boolean).join(" · ")}</span>
        </li>
      ))}
    </ul>
  )
}
