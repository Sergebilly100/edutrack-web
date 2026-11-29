import type { ScheduleRow } from "./schedule.api"

/**
 * Une couleur par matière, identique dans la grille, la liste et le panneau de regroupement.
 *
 * Les classes sont écrites en toutes lettres pour que Tailwind les détecte. Aucune couleur
 * hors échelle Tailwind (DESIGN.md §2). L'ordre place des teintes éloignées côte à côte :
 * deux matières voisines dans l'ordre alphabétique ne se ressemblent donc pas.
 */
export type SubjectColor = {
  /** Fond, bordure et texte d'une carte de cours. */
  card: string
  /** Pastille pleine, pour les listes et les regroupements. */
  dot: string
}

export const SUBJECT_PALETTE: readonly SubjectColor[] = [
  { card: "bg-blue-100 border-blue-300 text-blue-800 dark:bg-blue-950 dark:border-blue-700 dark:text-blue-300 hover:bg-blue-200 hover:text-blue-800 dark:hover:bg-blue-900", dot: "bg-blue-500" },
  { card: "bg-amber-100 border-amber-300 text-amber-800 dark:bg-amber-950 dark:border-amber-700 dark:text-amber-300 hover:bg-amber-200 hover:text-amber-800 dark:hover:bg-amber-900", dot: "bg-amber-500" },
  { card: "bg-purple-100 border-purple-300 text-purple-800 dark:bg-purple-950 dark:border-purple-700 dark:text-purple-300 hover:bg-purple-200 hover:text-purple-800 dark:hover:bg-purple-900", dot: "bg-purple-500" },
  { card: "bg-green-100 border-green-300 text-green-800 dark:bg-green-950 dark:border-green-700 dark:text-green-300 hover:bg-green-200 hover:text-green-800 dark:hover:bg-green-900", dot: "bg-green-500" },
  { card: "bg-rose-100 border-rose-300 text-rose-800 dark:bg-rose-950 dark:border-rose-700 dark:text-rose-300 hover:bg-rose-200 hover:text-rose-800 dark:hover:bg-rose-900", dot: "bg-rose-500" },
  { card: "bg-cyan-100 border-cyan-300 text-cyan-800 dark:bg-cyan-950 dark:border-cyan-700 dark:text-cyan-300 hover:bg-cyan-200 hover:text-cyan-800 dark:hover:bg-cyan-900", dot: "bg-cyan-500" },
  { card: "bg-orange-100 border-orange-300 text-orange-800 dark:bg-orange-950 dark:border-orange-700 dark:text-orange-300 hover:bg-orange-200 hover:text-orange-800 dark:hover:bg-orange-900", dot: "bg-orange-500" },
  { card: "bg-indigo-100 border-indigo-300 text-indigo-800 dark:bg-indigo-950 dark:border-indigo-700 dark:text-indigo-300 hover:bg-indigo-200 hover:text-indigo-800 dark:hover:bg-indigo-900", dot: "bg-indigo-500" },
  { card: "bg-teal-100 border-teal-300 text-teal-800 dark:bg-teal-950 dark:border-teal-700 dark:text-teal-300 hover:bg-teal-200 hover:text-teal-800 dark:hover:bg-teal-900", dot: "bg-teal-500" },
  { card: "bg-pink-100 border-pink-300 text-pink-800 dark:bg-pink-950 dark:border-pink-700 dark:text-pink-300 hover:bg-pink-200 hover:text-pink-800 dark:hover:bg-pink-900", dot: "bg-pink-500" },
  { card: "bg-lime-100 border-lime-300 text-lime-800 dark:bg-lime-950 dark:border-lime-700 dark:text-lime-300 hover:bg-lime-200 hover:text-lime-800 dark:hover:bg-lime-900", dot: "bg-lime-500" },
  { card: "bg-fuchsia-100 border-fuchsia-300 text-fuchsia-800 dark:bg-fuchsia-950 dark:border-fuchsia-700 dark:text-fuchsia-300 hover:bg-fuchsia-200 hover:text-fuchsia-800 dark:hover:bg-fuchsia-900", dot: "bg-fuchsia-500" },
  { card: "bg-sky-100 border-sky-300 text-sky-800 dark:bg-sky-950 dark:border-sky-700 dark:text-sky-300 hover:bg-sky-200 hover:text-sky-800 dark:hover:bg-sky-900", dot: "bg-sky-500" },
  { card: "bg-red-100 border-red-300 text-red-800 dark:bg-red-950 dark:border-red-700 dark:text-red-300 hover:bg-red-200 hover:text-red-800 dark:hover:bg-red-900", dot: "bg-red-500" },
  { card: "bg-yellow-100 border-yellow-300 text-yellow-800 dark:bg-yellow-950 dark:border-yellow-700 dark:text-yellow-300 hover:bg-yellow-200 hover:text-yellow-800 dark:hover:bg-yellow-900", dot: "bg-yellow-500" },
  { card: "bg-emerald-100 border-emerald-300 text-emerald-800 dark:bg-emerald-950 dark:border-emerald-700 dark:text-emerald-300 hover:bg-emerald-200 hover:text-emerald-800 dark:hover:bg-emerald-900", dot: "bg-emerald-500" },
]

/** Repli neutre pour une matière absente de la table (ne devrait pas arriver). */
export const NEUTRAL_SUBJECT_COLOR: SubjectColor = {
  card: "bg-slate-100 border-slate-300 text-slate-800 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300 hover:bg-slate-200 hover:text-slate-800 dark:hover:bg-slate-800",
  dot: "bg-slate-500",
}

export type SubjectColorMap = ReadonlyMap<string, SubjectColor>

/** Clé de matière : nom sans accents ni casse, pour qu'une matière n'ait jamais deux couleurs. */
export const subjectColorKey = (subjectName: string): string =>
  subjectName.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase()

/**
 * Attribue une couleur distincte à chaque matière, tant qu'il y en a moins que de couleurs
 * (16). Au-delà, les couleurs sont réutilisées dans l'ordre. Le résultat ne dépend que de
 * l'ensemble des matières (ordre alphabétique), jamais de l'ordre des cours reçus.
 */
export const buildSubjectColorMap = (subjectNames: Iterable<string>): SubjectColorMap => {
  const byKey = new Map<string, string>()
  for (const name of subjectNames) {
    const key = subjectColorKey(name)
    if (key && !byKey.has(key)) byKey.set(key, name)
  }
  const keys = [...byKey.keys()].sort((a, b) => a.localeCompare(b, "fr"))
  const result = new Map<string, SubjectColor>()
  keys.forEach((key, index) => {
    result.set(key, SUBJECT_PALETTE[index % SUBJECT_PALETTE.length] ?? NEUTRAL_SUBJECT_COLOR)
  })
  return result
}

export const getSubjectColor = (
  colors: SubjectColorMap,
  slot: Pick<ScheduleRow, "subject">
): SubjectColor => colors.get(subjectColorKey(slot.subject)) ?? NEUTRAL_SUBJECT_COLOR
