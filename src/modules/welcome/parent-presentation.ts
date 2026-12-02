import {
  CalendarClock, CalendarDays, CalendarX2, CircleHelp, FileText, HandCoins, Home, NotebookText, ReceiptText,
  School, ScrollText, Wallet,
} from "lucide-react"

import type { SchoolSmsMode } from "@/shared/lib/school-plan"
import type { PresentationSlide } from "./components/PresentationFlow"
import { illustrationPath } from "./staff-windows"

/** Dernier écran : ce que le parent reçoit dépend du plan de l'école ; plan inconnu, aucune promesse de SMS. */
export const parentAlertsSlide = (smsMode: SchoolSmsMode | null | undefined): PresentationSlide => {
  if (smsMode === "free") {
    return {
      title: "Vos alertes sont incluses",
      description: "Les SMS d’absence arrivent sans abonnement de votre part, avec les notifications sur ce téléphone.",
      illustration: illustrationPath("parent-alertes"),
      features: [],
      offersDeviceSetup: true,
    }
  }
  if (smsMode === "subscription") {
    return {
      title: "Vos alertes, par abonnement",
      description: "Il faut un abonnement actif par enfant pour les alertes et la connexion.",
      illustration: illustrationPath("parent-abonnement"),
      features: [
        { icon: CalendarClock, title: "Où suivre", text: "Compte : date de fin et jours restants." },
        { icon: School, title: "Renouveler", text: "Auprès de l’administration de l’école." },
      ],
      offersDeviceSetup: true,
    }
  }
  return {
    title: "Restez informé",
    description: smsMode === "disabled"
      ? "Votre école n’envoie pas de SMS. Vous gardez vos pages et les notifications sur ce téléphone."
      : "Les SMS dépendent de l’offre de votre école. Vous gardez vos pages et les notifications sur ce téléphone.",
    illustration: illustrationPath("parent-alertes"),
    features: [],
    offersDeviceSetup: true,
  }
}

/** Première connexion du parent, puis « Revoir la présentation » depuis le menu du profil. */
export const parentSlides = (smsMode: SchoolSmsMode | null | undefined): PresentationSlide[] => [
  {
    title: "Bienvenue",
    description: "La scolarité de votre enfant, depuis votre téléphone. Plusieurs enfants sous un seul compte.",
    illustration: illustrationPath("parent-bienvenue"),
    features: [],
  },
  {
    title: "Chaque jour",
    description: "Touchez le nom d’un enfant pour passer de l’un à l’autre.",
    illustration: illustrationPath("parent-quotidien"),
    features: [
      { icon: Home, title: "Accueil", text: "Cours du jour, dernière absence, bulletin, frais." },
      { icon: CalendarX2, title: "Absences", text: "Mois par mois, justifiées ou non." },
      { icon: CalendarDays, title: "Emploi du temps", text: "La semaine, avec l’état de présence." },
      { icon: NotebookText, title: "Cahier de textes", text: "Cours vus, devoirs, pièces jointes." },
    ],
  },
  {
    title: "Notes et bulletins",
    description: "Visibles une fois validés ou publiés par l’école.",
    illustration: illustrationPath("parent-resultats"),
    features: [
      { icon: ScrollText, title: "Notes", text: "Moyennes validées et détail des évaluations." },
      { icon: FileText, title: "Bulletins", text: "Moyenne, rang et PDF à télécharger." },
      { icon: CircleHelp, title: "Un doute ?", text: "Parlez-en à l’école : elle ouvre la réclamation." },
    ],
  },
  {
    title: "Frais et paiements",
    description: "Pour savoir où vous en êtes.",
    illustration: illustrationPath("parent-frais"),
    features: [
      { icon: Wallet, title: "Situation", text: "Total, déjà versé, reste à payer, échéances." },
      { icon: ReceiptText, title: "Reçus", text: "Téléchargeables depuis l’historique." },
      { icon: HandCoins, title: "Régler", text: "À la caisse de l’école : espèces, Mobile Money, virement." },
    ],
    note: "On ne paie pas dans l’application.",
  },
  parentAlertsSlide(smsMode),
]
