import {
  Bell, BookText, CalendarCheck, ClipboardCheck, Coins, HandCoins, Handshake, LifeBuoy, ListChecks,
  NotebookPen, NotebookText, QrCode, ReceiptText, ScrollText, Smartphone, UserCog, Users,
} from "lucide-react"

import type { SchoolSmsMode } from "@/shared/lib/school-plan"
import type { Feature } from "./components/FeatureList"

export type DiscoverySlide = {
  title: string
  description: string
  illustration?: string
  preview?: { src: string; alt: string; caption: string }
  features: Feature[]
  note?: string
}

/** Les alertes aux parents dépendent du plan de l'école ; plan inconnu : aucune promesse de SMS. */
export const parentAlertsText = (smsMode: SchoolSmsMode | null | undefined): string => {
  if (smsMode === "free") return "SMS inclus dans votre plan."
  if (smsMode === "subscription") return "SMS par abonnement des parents."
  if (smsMode === "disabled") return "Pas de SMS : portail et notifications."
  return "Selon l’offre de votre école."
}

/** Découverte de l'application par le directeur, après l'assistant ou depuis le centre d'aide. */
export const directorDiscoverySlides = (smsMode: SchoolSmsMode | null | undefined): DiscoverySlide[] => [
  {
    title: "Votre tableau de bord",
    description: "En deux minutes, ce qui demande une décision.",
    preview: {
      src: "/illustrations/accueil/apercu-tableau-de-bord.webp",
      alt: "Aperçu du tableau de bord : présences, effectifs et évolution sur sept jours",
      caption: "Aperçu avec des données d’exemple",
    },
    features: [
      { icon: ListChecks, title: "Actions prioritaires", text: "Elles disparaissent quand le travail est fait." },
      { icon: Users, title: "Élèves et professeurs à suivre", text: "Selon vos règles." },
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
      { icon: BookText, title: "Journal et historique", text: "Export Excel ou PDF, reçus retrouvables." },
    ],
    note: "Pas de paiement en ligne dans l’application.",
  },
  {
    title: "De la classe au bulletin",
    description: "Les professeurs saisissent, vous contrôlez et publiez.",
    illustration: "/illustrations/accueil/direction-notes-bulletins.webp",
    features: [
      { icon: NotebookPen, title: "Évaluations et notes", text: "Suivi de saisie et rappels." },
      { icon: ScrollText, title: "Bulletins", text: "Rangs, PDF avec logo et cachet, réclamations de moyennes." },
      { icon: NotebookText, title: "Cahier de textes", text: "Valider, publier, relancer." },
      { icon: CalendarCheck, title: "Conduite et fin d’année", text: "Décisions de conduite et de passage." },
    ],
  },
  {
    title: "Informez les parents, déléguez à l’équipe",
    description: "Chacun ne voit que ce qui le concerne.",
    illustration: "/illustrations/accueil/direction-familles-equipe.webp",
    features: [
      { icon: Smartphone, title: "Portail parent", text: "Absences, notes, bulletins, frais." },
      { icon: Bell, title: "Alertes aux parents", text: parentAlertsText(smsMode) },
      { icon: UserCog, title: "Postes et droits", text: "Créez les comptes du personnel et cochez leurs droits." },
      { icon: LifeBuoy, title: "Aide intégrée", text: "Une aide et des visites guidées par page." },
    ],
  },
]
