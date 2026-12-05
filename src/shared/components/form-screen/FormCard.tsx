import type { HTMLAttributes, ReactNode } from "react"

import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"

type Props = Omit<HTMLAttributes<HTMLElement>, "title"> & {
  titleId: string
  title: string
  /** Pastille placée à côté du titre. */
  badge?: ReactNode
  description?: string
  bodyClassName?: string
  children: ReactNode
}

/** Carte de saisie : en-tête séparé, puis contenu. */
export function FormCard({ titleId, title, badge, description, bodyClassName, className, children, ...rest }: Props) {
  return (
    <Card className={cn("overflow-hidden rounded-md shadow-card", className)} {...rest}>
      <section aria-labelledby={titleId}>
        <div className="border-b px-5 py-5 sm:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <h2 id={titleId} className="text-[1.0625rem] font-semibold">{title}</h2>
            {badge}
          </div>
          {description ? <p className="mt-1 text-[0.8125rem] text-muted-foreground">{description}</p> : null}
        </div>
        <div className={cn("space-y-5 p-5 sm:p-6", bodyClassName)}>{children}</div>
      </section>
    </Card>
  )
}
