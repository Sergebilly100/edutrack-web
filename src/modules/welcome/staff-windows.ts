import { FINANCE_PATHS } from "@/modules/finance/finance.routes"
import { navItemHrefs, type NavItem } from "@/shared/components/layout/nav-items"
import type { PermissionKey } from "@/shared/store/auth.store"
import type { StudentLabels } from "@/shared/hooks/useStudentLabel"
import { adaptStudentWording } from "@/shared/utils/student-label"

/** Au-delà, un écran par groupe de menu : un compte très ouvert aurait sinon une vingtaine d'écrans. */
export const WINDOWS_PER_SCREEN_LIMIT = 5

export const illustrationPath = (name: string): string => `/illustrations/accueil/${name}.webp`

type Can = (...keys: PermissionKey[]) => boolean

type WindowGuide = {
  illustration: string
  /** Ce que la fenêtre permet ; une action n'est citée que si le droit correspondant est accordé. */
  text: (can: Can) => string
}

/** Liste lisible : « a », « a et b », « a, b et c ». */
const sentence = (parts: string[]): string => {
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} et ${parts[parts.length - 1]}` : parts[0] ?? ""
  return `${list.charAt(0).toLocaleUpperCase("fr")}${list.slice(1)}.`
}

const GUIDES: Record<string, WindowGuide> = {
  "/validations": {
    illustration: "direction-heures-salaires",
    text: (can) => can("validations.approve", "validations.reject")
      ? "Approuver ou rejeter les pointages à vérifier."
      : "Consulter les pointages à vérifier.",
  },
  "/enrollments": {
    illustration: "inscriptions",
    text: (can) => can("enrollments.create")
      ? "Inscrire et réinscrire, vérifier les documents."
      : "Consulter les dossiers d’inscription.",
  },
  "/students": {
    illustration: "eleves",
    text: (can) => can("students.excuse")
      ? "Consulter les fiches et justifier les absences."
      : "Consulter les fiches et les dossiers.",
  },
  "/teachers": {
    illustration: "direction-heures-salaires",
    text: (can) => can("teachers.create", "teachers.edit")
      ? "Gérer les fiches des professeurs."
      : "Consulter les fiches des professeurs.",
  },
  "/schedule": {
    illustration: "emploi-du-temps",
    text: (can) => can("schedule.edit")
      ? "Organiser les cours de la semaine, par classe et professeur."
      : "Consulter les cours de la semaine.",
  },
  "/rooms": {
    illustration: "salles-qr",
    text: (can) => can("rooms.create", "rooms.edit")
      ? "Gérer les salles et leurs QR codes."
      : "Consulter les salles et leurs QR codes.",
  },
  "/academic": {
    illustration: "emploi-du-temps",
    text: (can) => can("classes.create", "classes.edit", "school_years.edit")
      ? "Gérer les années, niveaux, classes et matières."
      : "Consulter les années, niveaux, classes et matières.",
  },
  "/academic/evaluations": {
    illustration: "direction-notes-bulletins",
    text: () => "Suivre la saisie des notes et relancer les professeurs.",
  },
  "/academic/cahier-de-textes": {
    illustration: "cahier-de-textes",
    text: (can) => sentence([
      "consulter les séances",
      ...(can("cahier_textes.valider") ? ["les valider"] : []),
      ...(can("cahier_textes.relancer") ? ["relancer les professeurs"] : []),
    ]),
  },
  "/academic/conduct": { illustration: "direction-notes-bulletins", text: () => "Arrêter les décisions de conduite." },
  "/academic/report-cards": {
    illustration: "direction-notes-bulletins",
    text: (can) => can("report_cards.publish") ? "Générer et publier les bulletins." : "Consulter les bulletins.",
  },
  "/academic/report-card-claims": {
    illustration: "direction-notes-bulletins",
    text: (can) => can("report_cards.publish")
      ? "Ouvrir les contestations de moyenne et en décider."
      : "Ouvrir et suivre les contestations de moyenne.",
  },
  "/end-of-year": {
    illustration: "direction-notes-bulletins",
    text: (can) => can("class_decisions.validate") ? "Prendre les décisions de passage." : "Consulter les décisions de passage.",
  },
  [FINANCE_PATHS.dashboard]: { illustration: "recouvrement-accords", text: () => "Encaissé, attendu et reste à payer." },
  [FINANCE_PATHS.recovery]: { illustration: "recouvrement-accords", text: () => "Retards par niveau, classe et élève." },
  [FINANCE_PATHS.entry]: { illustration: "direction-caisse", text: () => "Enregistrer un versement : un reçu numéroté est créé." },
  [FINANCE_PATHS.journal]: { illustration: "direction-caisse", text: () => "Les paiements d’une période, par mode ou par classe." },
  [FINANCE_PATHS.history]: { illustration: "direction-caisse", text: () => "Retrouver un paiement et son reçu." },
  [FINANCE_PATHS.agreements]: {
    illustration: "recouvrement-accords",
    text: (can) => can("tuition.grant_discount", "tuition.manage_student_schedule")
      ? "Accorder remises et échéanciers, avec motif."
      : "Consulter les accords avec les familles.",
  },
  "/salaries": {
    illustration: "direction-heures-salaires",
    text: (can) => sentence([
      "consulter les salaires",
      ...(can("salary.compute") ? ["les calculer"] : []),
      ...(can("salary.mark_paid") ? ["les marquer payés"] : []),
    ]),
  },
  "/subscriptions": {
    illustration: "direction-familles-equipe",
    text: (can) => can("subscriptions.create", "subscriptions.edit", "subscriptions.renew")
      ? "Gérer les abonnements des parents."
      : "Consulter les abonnements des parents.",
  },
  "/subscriptions/revenue": { illustration: "direction-familles-equipe", text: () => "Suivre les revenus des abonnements." },
  "/settings": { illustration: "parametres", text: () => "Les réglages qui vous sont ouverts." },
}

/** Fenêtre ajoutée au menu sans description : présentée sans rien promettre (un test le signale). */
const FALLBACK: WindowGuide = { illustration: "personnel-bienvenue", text: () => "À ouvrir depuis le menu." }

export const hasWindowGuide = (href: string): boolean => href in GUIDES

export type StaffWindow = {
  href: string
  label: string
  group: string
  icon: NavItem["icon"]
  text: string
  illustration: string
}

/** Les fenêtres accordées, dans l'ordre du menu. Le tableau de bord, ouvert à tous, n'en fait pas partie. */
export function describeStaffWindows(items: NavItem[], permissions: PermissionKey[], labels?: StudentLabels | null): StaffWindow[] {
  const can: Can = (...keys) => keys.some((key) => permissions.includes(key))
  return items
    .filter((item) => item.href !== "/dashboard")
    .map((item) => {
      // Entrée à plusieurs vues (ex. « Caisse et reçus ») : une phrase par vue accordée.
      const guides = navItemHrefs(item).flatMap((href) => GUIDES[href] ? [GUIDES[href]] : [])
      const shown = guides.length > 0 ? guides : [FALLBACK]
      return {
        href: item.href,
        label: item.label,
        group: item.group,
        icon: item.icon,
        text: adaptStudentWording(shown.map((guide) => guide.text(can)).join(" "), labels),
        illustration: illustrationPath(shown[0]!.illustration),
      }
    })
}

export type WindowGroup = { group: string; windows: StaffWindow[] }

export const groupWindows = (windows: StaffWindow[]): WindowGroup[] =>
  windows.reduce<WindowGroup[]>((groups, window) => {
    const existing = groups.find((entry) => entry.group === window.group)
    if (existing) existing.windows.push(window)
    else groups.push({ group: window.group, windows: [window] })
    return groups
  }, [])

/** Image d'un écran de groupe : celle de sa première fenêtre, sauf quand une autre dit mieux l'espace. */
const GROUP_ILLUSTRATIONS: Record<string, string> = { Académique: "direction-notes-bulletins" }

export const groupIllustration = ({ group, windows }: WindowGroup): string =>
  GROUP_ILLUSTRATIONS[group] ? illustrationPath(GROUP_ILLUSTRATIONS[group]) : windows[0].illustration

export type StaffScreen = { kind: "window"; window: StaffWindow } | ({ kind: "group" } & WindowGroup)

/** Un écran par fenêtre jusqu'à la limite, un écran par groupe de menu au-delà. */
export const staffScreens = (windows: StaffWindow[]): StaffScreen[] =>
  windows.length <= WINDOWS_PER_SCREEN_LIMIT
    ? windows.map((window) => ({ kind: "window", window }))
    : groupWindows(windows).map((entry) => ({ kind: "group", ...entry }))
