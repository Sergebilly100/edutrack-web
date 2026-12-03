import {
  Calculator, CalendarCheck, ClipboardList, Clock, LifeBuoy, MessageSquareText, NotebookText,
  Paperclip, PencilLine, Send, UserCheck,
} from "lucide-react"

import type { StudentLabels } from "@/shared/hooks/useStudentLabel"
import type { PresentationSlide } from "./components/PresentationFlow"
import { illustrationPath } from "./staff-windows"

/**
 * Première connexion du professeur, puis « Revoir la présentation ».
 * Les délais cités sont ceux de l'application : appel 15 min après le cours (serveur), fin de cours 30 min (écran).
 */
export const teacherSlides = (labels: StudentLabels): PresentationSlide[] => [
  {
    title: "Pointez en trois temps",
    description: `À votre arrivée, scannez le QR de la salle. Ensuite faite l'appel des ${labels.pluralLower}, puis scannez le QR à la fin du cours.`,
    illustration: illustrationPath("professeur-pointage"),
    features: [{ icon: Clock, title: "Les délais", text: "Appel jusqu’à 15 min après le cours, fin jusqu’à 30 min." }],
  },
  {
    title: "Pointez même sans réseau",
    description: "Les actions restent sur le téléphone et partent au retour du réseau. Une pastille indique ce qui attend.",
    illustration: illustrationPath("professeur-hors-ligne"),
    features: [],
  },
  {
    title: "Votre journée",
    description: "Le cours en cours, ce qu’il reste à faire, votre planning.",
    illustration: illustrationPath("professeur-journee"),
    features: [],
  },
  {
    title: "Vos notes, sur le téléphone",
    description: "Planifiez vos évaluations à l’avance et faites la saisie de vos notes. \n Votre saisie reste en brouillon jusqu’à l’enregistrement.",
    illustration: illustrationPath("professeur-notes"),
    features: [
      { icon: ClipboardList, title: "Évaluations", text: "Notes, « Absent » ou « Dispensé »." },
      { icon: PencilLine, title: "Notes spontanées", text: "Note sur 20, ou bonus et malus sur un devoir." },
      { icon: Calculator, title: "Moyennes", text: "Calculer puis valider ; ensuite elles sont figées." },
      { icon: MessageSquareText, title: "Réclamations", text: "Répondre ou corriger quand la direction le demande." },
    ],
  },
  {
    title: "Après chaque cours",
    description: "Moins d’une minute par séance.",
    illustration: illustrationPath("cahier-de-textes"),
    features: [
      { icon: NotebookText, title: "Cahier de textes", text: "Contenu écrit ou dicté, reprise de la précédente." },
      { icon: Paperclip, title: "Devoirs et pièces jointes", text: "Photo du tableau ou ficher PDF." },
      { icon: Send, title: "Validation", text: "La direction publie ensuite aux parents." },
      { icon: UserCheck, title: "Conduite", text: "Votre avis quand la revue est ouverte (arrêt des notes)." },
    ],
  },
  {
    title: "Restez informé",
    description: "La cloche signale les décisions sur vos heures, un scan de fin manquant et les notes attendues.",
    illustration: illustrationPath("professeur-alertes"),
    features: [],
    offersDeviceSetup: true,
  },
  {
    title: "Vous êtes prêt",
    description: "Pour revoir ces écrans : menu du profil, « Revoir la présentation ».",
    illustration: illustrationPath("professeur-pret"),
    features: [
      { icon: CalendarCheck, title: "Mes cours", text: "C’est là que se fait le pointage." },
      { icon: LifeBuoy, title: "Aide", text: "Une aide par page et des visites guidées." },
    ],
  },
]
