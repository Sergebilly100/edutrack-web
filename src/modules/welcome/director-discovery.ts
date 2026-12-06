import {
  BadgeAlert, Bell, BookText, CalendarCheck, ChartLine, ClipboardCheck, Coins, HandCoins, Handshake, History,
  LifeBuoy, ListChecks, NotebookPen, NotebookText, QrCode, ReceiptText, ScrollText, Smartphone, TrendingUp,
  UserCog, Wallet,
} from "lucide-react"

import type { StudentLabels } from "@/shared/hooks/useStudentLabel"
import type { SchoolSmsMode } from "@/shared/lib/school-plan"
import { adaptStudentWording } from "@/shared/utils/student-label"
import type { Feature } from "./components/FeatureList"

export type DiscoverySlide = {
  title: string
  description: string
  illustration?: string
  preview?: { src: string; alt: string; caption: string; height: number }
  features: Feature[]
  note?: string
}

/** Les alertes aux parents dépendent du plan de l'école ; plan inconnu : aucune promesse de SMS. */
export const parentAlertsText = (smsMode: SchoolSmsMode | null | undefined): string => {
  if (smsMode === "free") return "SMS inclus dans votre plan."
  if (smsMode === "subscription") return "SMS/e-mails par abonnement des parents."
  if (smsMode === "disabled") return "Pas de SMS : portail et notifications."
  return "Selon l’offre de votre école."
}

/** Textes d'une diapositive au terme élève / étudiant de l'école. */
export const adaptDiscoverySlide = (slide: DiscoverySlide, labels: StudentLabels): DiscoverySlide => {
  const adapt = (text: string) => adaptStudentWording(text, labels)
  return {
    ...slide,
    title: adapt(slide.title),
    description: adapt(slide.description),
    preview: slide.preview ? { ...slide.preview, alt: adapt(slide.preview.alt), caption: adapt(slide.preview.caption) } : undefined,
    features: slide.features.map((feature) => ({ ...feature, title: adapt(feature.title), text: adapt(feature.text) })),
    note: slide.note === undefined ? undefined : adapt(slide.note),
  }
}

/** Hauteur de l'aperçu du tableau de bord pour 1200 px de large (montage de captures, données d'exemple ; à refaire si l'écran change). */
const PREVIEW_HEIGHT = 1268

/** Découverte de l'application par le directeur, après l'assistant ou depuis le centre d'aide. */
export const directorDiscoverySlides = (smsMode: SchoolSmsMode | null | undefined): DiscoverySlide[] => [
  {
    title: "Votre tableau de bord",
    description: "En deux minutes, ce qui demande une décision.",
    preview: {
      src: "/illustrations/accueil/apercu-tableau-de-bord.webp",
      alt: "Aperçu du tableau de bord : présences et effectifs, progression pédagogique, élèves et professeurs à risque, actions prioritaires et suivi financier",
      caption: "Aperçu avec des données d’exemple",
      height: PREVIEW_HEIGHT,
    },
    features: [
      { icon: CalendarCheck, title: "Présences en un coup d’œil", text: "Professeurs pointés, appels faits, élèves absents, cours du jour et tendance sur 7 jours." },
      { icon: TrendingUp, title: "Progression pédagogique", text: "Par niveau : moyenne et évolution, notes ≥ 10/20, matières clôturées, cahier de textes." },
      { icon: BadgeAlert, title: "Élèves et professeurs à risque", text: "Absentéisme, baisse de moyenne, paiements en retard. Absences et retards répétés des professeurs." },
      { icon: Wallet, title: "Vue financière", text: "Recouvrement et impayé à date, solde annuel restant, détail par niveau." },
      { icon: ListChecks, title: "Actions prioritaires", text: "Elles disparaissent quand le travail est fait." },
    ],
  },
  {
    title: "Ne payez que les cours donnés",
    description: "Le pointage par QR code prouve la présence.",
    illustration: "/illustrations/accueil/direction-heures-salaires.webp",
    features: [
      { icon: ClipboardCheck, title: "Validations horaires", text: "Approuver, tolérer, sanctionner, ou annuler une décision avec un motif." },
      { icon: Coins, title: "Salaires", text: "Vacataires sur les heures validées, permanents au fixe, paiement par tranches." },
      { icon: QrCode, title: "Salles et QR codes", text: "À imprimer et afficher à l’entrée de chaque salle." },
      { icon: Bell, title: "Alertes", text: "Retards et absences des professeurs, validations à traiter." },
    ],
  },
  {
    title: "Suivez chaque franc",
    description: "Les paiements reçus à la caisse sont enregistrés, avec reçu numéroté.",
    illustration: "/illustrations/accueil/direction-caisse.webp",
    features: [
      { icon: ReceiptText, title: "Encaissements", text: "Espèces, Mobile Money, virement." },
      { icon: HandCoins, title: "Recouvrement", text: "Qui est en retard, de combien, depuis quand." },
      { icon: Handshake, title: "Accords et ajustements", text: "Remise ou échéancier négocié, motif obligatoire." },
      { icon: BookText, title: "Caisse et reçus", text: "Journal de caisse et historique : export Excel ou PDF, reçus retrouvables." },
    ],
    note: "Pas de paiement en ligne dans l’application.",
  },
  {
    title: "De la classe au bulletin",
    description: "Les professeurs saisissent. Vous suivez chaque élève, contrôlez et publiez.",
    illustration: "/illustrations/accueil/direction-notes-bulletins.webp",
    features: [
      { icon: History, title: "Fil d’activité de l’élève", text: "Inscriptions, absences, paiements, bulletins, et ce qui reste à traiter." },
      { icon: ChartLine, title: "Résultats de l’élève", text: "Moyenne et rang par période, notes par matière, évolution." },
      { icon: NotebookPen, title: "Évaluations et bulletins", text: "Suivi de saisie, rappels, rangs, PDF avec logo et cachet, réclamations." },
      { icon: NotebookText, title: "Cahier de textes", text: "Valider, publier aux parents." },
      { icon: CalendarCheck, title: "Conduite et fin d’année", text: "Décisions de conduite et de passage." },
    ],
  },
  {
    title: "Informez les parents, déléguez à l’équipe",
    description: "Chacun ne voit que ce qui le concerne.",
    illustration: "/illustrations/accueil/direction-familles-equipe.webp",
    features: [
      { icon: Smartphone, title: "Portail parent", text: "Absences, résultats, bulletins, cahier de textes, frais et nouveautés de l’enfant." },
      { icon: Bell, title: "Alertes aux parents", text: parentAlertsText(smsMode) },
      { icon: UserCog, title: "Postes et droits", text: "Créez les comptes du personnel et cochez leurs droits." },
      { icon: LifeBuoy, title: "Aide intégrée", text: "Une aide et des visites guidées par page." },
    ],
  },
]
