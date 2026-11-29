import type { ScheduleRow } from "./schedule.api"

/** Au-delà de ce nombre de cours simultanés, ils sont regroupés dans une seule carte. */
export const CLUSTER_THRESHOLD = 3

export const HOUR_HEIGHT = 64
const DEFAULT_GRID_START_HOUR = 7
const DEFAULT_GRID_END_HOUR = 18

export type SlotLayout = {
  slotId: string
  columnIndex: number
  columnCount: number
}

export type SlotCluster = {
  /** Identifiant stable : jour + début du regroupement. */
  id: string
  dayOfWeek: number
  startMinutes: number
  endMinutes: number
  slotIds: string[]
}

const toMinutes = (time: string): number => {
  const [h, m] = time.split(":")
  return (Number(h) || 0) * 60 + (Number(m) || 0)
}

/** Groupes de cours qui se chevauchent, de proche en proche, triés par heure de début. */
const groupOverlappingSlots = (slots: ScheduleRow[]): ScheduleRow[][] => {
  const sorted = [...slots].sort(
    (a, b) => toMinutes(a.timeSlot.startTime) - toMinutes(b.timeSlot.startTime)
  )
  const groups: ScheduleRow[][] = []
  let current: ScheduleRow[] = []
  let currentEnd = -1

  for (const slot of sorted) {
    const start = toMinutes(slot.timeSlot.startTime)
    const end = toMinutes(slot.timeSlot.endTime)
    if (start < currentEnd) {
      current.push(slot)
      currentEnd = Math.max(currentEnd, end)
    } else {
      if (current.length > 0) groups.push(current)
      current = [slot]
      currentEnd = end
    }
  }
  if (current.length > 0) groups.push(current)
  return groups
}

/** Place chaque cours d'un groupe dans la première sous-colonne libre. */
const layoutGroup = (group: ScheduleRow[]): Map<string, SlotLayout> => {
  const layouts = new Map<string, SlotLayout>()
  const columnEnds: number[] = []

  for (const slot of group) {
    const start = toMinutes(slot.timeSlot.startTime)
    const end = toMinutes(slot.timeSlot.endTime)
    let column = columnEnds.findIndex((columnEnd) => columnEnd <= start)
    if (column === -1) {
      column = columnEnds.length
      columnEnds.push(end)
    } else {
      columnEnds[column] = end
    }
    layouts.set(slot.id, { slotId: slot.id, columnIndex: column, columnCount: 0 })
  }

  for (const [id, layout] of layouts) {
    layouts.set(id, { ...layout, columnCount: columnEnds.length })
  }
  return layouts
}

/** Disposition en sous-colonnes de tous les cours d'une journée (sans regroupement). */
export const computeSlotLayouts = (slots: ScheduleRow[]): Map<string, SlotLayout> => {
  const result = new Map<string, SlotLayout>()
  for (const group of groupOverlappingSlots(slots)) {
    for (const [id, layout] of layoutGroup(group)) result.set(id, layout)
  }
  return result
}

export type DayDensity = {
  /** Cours affichés un par un, avec leur disposition. */
  layouts: Map<string, SlotLayout>
  singles: ScheduleRow[]
  /** Groupes de cours trop simultanés pour être dessinés côte à côte. */
  clusters: SlotCluster[]
}

/**
 * Sépare une journée en cours individuels et regroupements. Un groupe de cours qui se
 * chevauchent est regroupé quand plus de `threshold` cours ont lieu au même instant.
 */
export const splitDayByDensity = (
  slots: ScheduleRow[],
  threshold: number = CLUSTER_THRESHOLD
): DayDensity => {
  const layouts = new Map<string, SlotLayout>()
  const singles: ScheduleRow[] = []
  const clusters: SlotCluster[] = []

  for (const group of groupOverlappingSlots(slots)) {
    const groupLayouts = layoutGroup(group)
    const columnCount = groupLayouts.values().next().value?.columnCount ?? 1

    if (columnCount > threshold) {
      const startMinutes = Math.min(...group.map((slot) => toMinutes(slot.timeSlot.startTime)))
      const endMinutes = Math.max(...group.map((slot) => toMinutes(slot.timeSlot.endTime)))
      const day = group[0]?.dayOfWeek ?? 0
      clusters.push({
        id: `${day}-${startMinutes}`,
        dayOfWeek: day,
        startMinutes,
        endMinutes,
        slotIds: group.map((slot) => slot.id),
      })
    } else {
      singles.push(...group)
      for (const [id, layout] of groupLayouts) layouts.set(id, layout)
    }
  }

  return { layouts, singles, clusters }
}

export const formatMinutes = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`

/** Regroupement d'une cellule de la vue liste (même jour, même créneau horaire). */
export const buildCellCluster = (cellSlots: ScheduleRow[]): SlotCluster | null => {
  const first = cellSlots[0]
  if (!first || cellSlots.length <= CLUSTER_THRESHOLD) return null
  return {
    id: `${first.dayOfWeek}-${toMinutes(first.timeSlot.startTime)}-list`,
    dayOfWeek: first.dayOfWeek,
    startMinutes: Math.min(...cellSlots.map((slot) => toMinutes(slot.timeSlot.startTime))),
    endMinutes: Math.max(...cellSlots.map((slot) => toMinutes(slot.timeSlot.endTime))),
    slotIds: cellSlots.map((slot) => slot.id),
  }
}

const DAY_NAMES = ["", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"] as const

/** Ex. « Lundi · 07:30 – 08:30 ». */
export const formatClusterTitle = (cluster: SlotCluster): string =>
  `${DAY_NAMES[cluster.dayOfWeek] ?? ""} · ${formatMinutes(cluster.startMinutes)} – ${formatMinutes(cluster.endMinutes)}`

/** Plage d'heures affichée : au moins 07h–18h, élargie si un cours sort de cet intervalle. */
export const toGridHourRange = (slots: ScheduleRow[]): { startHour: number; endHour: number } => {
  if (slots.length === 0) {
    return { startHour: DEFAULT_GRID_START_HOUR, endHour: DEFAULT_GRID_END_HOUR }
  }
  const minStart = Math.min(...slots.map((slot) => toMinutes(slot.timeSlot.startTime)))
  const maxEnd = Math.max(...slots.map((slot) => toMinutes(slot.timeSlot.endTime)))
  return {
    startHour: Math.min(Math.max(0, Math.floor(minStart / 60)), DEFAULT_GRID_START_HOUR),
    endHour: Math.max(Math.min(24, Math.ceil(maxEnd / 60)), DEFAULT_GRID_END_HOUR),
  }
}

const GUTTER = 2

/**
 * Position d'un cours dans une colonne : haut et hauteur depuis l'horaire réel, largeur
 * selon sa sous-colonne (2 px entre cartes). Valeurs calculées, donc passées en style.
 */
export const computeSlotBox = (
  slot: ScheduleRow,
  layout: SlotLayout | undefined,
  gridStartMinutes: number,
  hourHeight: number
) => {
  const start = toMinutes(slot.timeSlot.startTime)
  const end = toMinutes(slot.timeSlot.endTime)
  const columnCount = layout?.columnCount ?? 1
  const columnIndex = layout?.columnIndex ?? 0
  const widthPct = (1 / columnCount) * 100
  const leftPct = (columnIndex / columnCount) * 100
  return {
    top: ((start - gridStartMinutes) / 60) * hourHeight,
    height: ((end - start) / 60) * hourHeight,
    left: `calc(${leftPct}% + ${columnIndex > 0 ? GUTTER : 1}px)`,
    right: `calc(${100 - leftPct - widthPct}% + ${columnIndex < columnCount - 1 ? GUTTER : 1}px)`,
  }
}
