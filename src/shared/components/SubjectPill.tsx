import { cn } from "@/lib/utils"

const PALETTE = [
  "bg-indigo-50 text-indigo-900 dark:bg-indigo-950 dark:text-indigo-200",
  "bg-violet-50 text-violet-900 dark:bg-violet-950 dark:text-violet-200",
  "bg-teal-50 text-teal-900 dark:bg-teal-950 dark:text-teal-200",
  "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  "bg-rose-50 text-rose-900 dark:bg-rose-950 dark:text-rose-200",
  "bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
] as const

/** Attribue une couleur stable à chaque matière (ordre alphabétique) pour les légendes. */
export const buildSubjectToneIndex = (subjects: ReadonlyArray<string>): Map<string, number> => {
  const unique = [...new Set(subjects)].sort((a, b) => a.localeCompare(b, "fr"))
  return new Map(unique.map((subject, index) => [subject, index % PALETTE.length]))
}

/** Pastille de matière : le texte porte le sens, la couleur ne fait que distinguer. */
export function SubjectPill({ name, toneIndex = 0, className }: { name: string; toneIndex?: number; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold",
        PALETTE[toneIndex % PALETTE.length],
        className
      )}
    >
      {name}
    </span>
  )
}
