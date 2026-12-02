import { cn } from "@/lib/utils"
import { groupWindows, type StaffWindow } from "../staff-windows"

/** Ordinateur : les espaces accordés, avec la fenêtre présentée mise en évidence. */
export function StaffRail({ windows, currentHref }: { windows: StaffWindow[]; currentHref: string }) {
  return (
    <nav aria-label="Vos espaces" className="space-y-1 text-left">
      <p className="px-2 text-sm font-semibold text-foreground">Vos espaces</p>
      {groupWindows(windows).map(({ group, windows: entries }) => (
        <div key={group}>
          <p className="px-2 pb-1 pt-3 text-xs uppercase tracking-wide text-muted-foreground">{group}</p>
          <ul className="space-y-1">
            {entries.map((entry) => (
              <li
                key={entry.href}
                aria-current={entry.href === currentHref ? "step" : undefined}
                className={cn("flex min-h-[40px] items-center rounded-md px-2 text-sm text-foreground", entry.href === currentHref && "bg-primary/10 font-semibold text-primary")}
              >
                {entry.label}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}
