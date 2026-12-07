import type { AidePage } from "@/shared/aide/aide.types"

/** Aide intégrée du cahier de textes : direction (suivi, paramètres), professeur (liste, rédaction), parent. */

export const lessonLogDirectionAide: AidePage = {
  id: "lesson-log-direction",
  espace: "Académique",
  titre: "Cahier de textes",
  chemins: ["/academic/cahier-de-textes"],
  roles: ["director", "staff"],
  requires: ["cahier_textes.consulter"],
  visite: "lesson-log-direction",
  resume:
    "Cette page suit la rédaction du cahier de textes : chaque cours assuré doit être renseigné par son professeur. Vous voyez les séances en retard, vous relancez les professeurs et vous validez les séances avant qu’elles soient visibles des parents.",
  prerequis: [
    "Une séance n’apparaît que si le cours a été pointé comme assuré par le professeur.",
    "La validation par la direction se règle dans les paramètres du cahier de textes (activée par défaut).",
  ],
  taches: [
    {
      id: "relancer",
      titre: "Comment relancer les professeurs qui n’ont pas rédigé ?",
      etapes: [
        "Ouvrez l’onglet « En retard » ou « À rédiger ».",
        "Cochez les séances, puis cliquez sur « Relancer ».",
        "Choisissez un modèle de message et le moment d’envoi.",
        "Cliquez sur « Envoyer » : le rappel arrive dans l’application du professeur.",
      ],
      requires: ["cahier_textes.relancer"],
      reserve: "Les rappels sont réservés aux personnes qui ont le droit de relancer.",
    },
    {
      id: "valider",
      titre: "Comment valider et publier une séance ?",
      etapes: [
        "Ouvrez l’onglet « À valider ».",
        "Cliquez sur une séance pour lire son contenu, le travail à faire et les pièces jointes.",
        "Cliquez sur « Valider et publier » : les parents de la classe la voient.",
        "Pour plusieurs séances, cochez-les puis cliquez sur « Valider et publier ».",
      ],
      requires: ["cahier_textes.valider"],
      reserve: "La validation est réservée aux personnes qui ont le droit de valider.",
    },
    {
      id: "corriger",
      titre: "Comment demander une correction au professeur ?",
      etapes: [
        "Ouvrez la séance.",
        "Cliquez sur « Demander une correction ».",
        "Écrivez ce qu’il faut changer, puis envoyez.",
        "La séance affiche « Correction demandée » jusqu’à sa modification par le professeur.",
      ],
      requires: ["cahier_textes.valider"],
    },
  ],
  bonASavoir: [
    "Une séance est « En retard » quand elle n’est pas rédigée 48 h après la fin du cours (seuil réglable).",
    "Une séance modifiée après sa publication reste visible des parents et affiche « Modifiée » : vous pouvez valider la modification.",
    "Les rappels sont des notifications dans l’application : aucun SMS ni e-mail.",
    "Les pièces jointes se téléchargent par un lien temporaire de quelques minutes.",
  ],
}

export const lessonLogSettingsAide: AidePage = {
  id: "lesson-log-settings",
  espace: "Académique",
  titre: "Paramètres du cahier de textes",
  chemins: ["/academic/cahier-de-textes/parametres"],
  roles: ["director", "staff"],
  requires: ["cahier_textes.parametrer"],
  resume:
    "Cette page règle le cahier de textes de l’école : seuil de retard, validation par la direction, rappels automatiques, notifications des parents et pièces jointes.",
  taches: [
    {
      id: "validation",
      titre: "Comment publier sans validation de la direction ?",
      etapes: [
        "Désactivez « Validation par la direction avant publication ».",
        "Cliquez sur « Enregistrer ».",
        "Les séances envoyées par les professeurs sont alors publiées aussitôt aux parents.",
      ],
    },
    {
      id: "rappel-auto",
      titre: "Comment relancer automatiquement chaque jour ?",
      etapes: [
        "Activez le rappel automatique.",
        "Choisissez l’heure, puis cliquez sur « Enregistrer ».",
        "Chaque jour à cette heure, les professeurs en retard reçoivent un rappel.",
      ],
    },
  ],
  bonASavoir: [
    "Les parents ne reçoivent rien pendant la plage sans notification (20:00 à 07:00 par défaut) : tout est regroupé au matin.",
    "Notes et cahier de textes partent en résumés (12:30 et 18:00 par défaut) ; un travail à la maison pour le prochain jour de cours part tout de suite.",
    "Au-delà du plafond par enfant et par jour, les notifications sont regroupées dans un « Résumé du jour ».",
  ],
}

export const teacherLessonLogAide: AidePage = {
  id: "teacher-lesson-log",
  espace: "Espace professeur",
  titre: "Cahier de textes",
  chemins: ["/cahier-de-textes"],
  roles: ["teacher"],
  visite: "teacher-lesson-log",
  resume:
    "Votre cahier de textes : pour chaque cours assuré, ce qui a été vu et le travail à faire. La direction le valide, puis les parents le voient.",
  taches: [
    {
      id: "rediger",
      titre: "Comment rédiger une séance ?",
      etapes: [
        "Dans la carte « À rédiger », touchez « Rédiger ».",
        "Écrivez le contenu du cours, ou dictez-le avec le micro.",
        "Ajoutez si besoin le travail à faire et une photo du tableau.",
        "Touchez « Envoyer pour validation ».",
      ],
    },
    {
      id: "filtrer",
      titre: "Comment voir une seule classe ?",
      etapes: [
        "Dans l’en-tête, choisissez la période.",
        "Choisissez ensuite la classe, ou « Toutes les classes ».",
        "La liste se met à jour aussitôt.",
      ],
    },
  ],
  bonASavoir: [
    "Une séance apparaît dès que le cours est pointé comme assuré.",
    "« En attente de validation » : la direction n’a pas encore publié la séance aux parents.",
    "Sans réseau, la saisie est gardée sur le téléphone et envoyée au retour de la connexion.",
  ],
}

export const teacherLessonLogEditorAide: AidePage = {
  id: "teacher-lesson-log-editor",
  espace: "Espace professeur",
  titre: "Rédiger la séance",
  chemins: ["/cahier-de-textes/:scheduleId/:sessionDate"],
  roles: ["teacher"],
  resume:
    "Cette page sert à renseigner une séance : contenu du cours, travail à faire, pièces jointes. Les raccourcis font gagner du temps.",
  taches: [
    {
      id: "raccourcis",
      titre: "Comment aller plus vite ?",
      etapes: [
        "« Continuer » reprend le texte de la dernière séance de cette classe.",
        "Les suggestions ajoutent une ligne toute prête.",
        "Pour l’échéance, touchez « Prochain cours », « Dans 2 jours » ou « Dans 1 semaine ».",
      ],
    },
    {
      id: "autres-classes",
      titre: "Comment publier la même séance pour une autre classe ?",
      etapes: [
        "Ouvrez la séance d’une de vos classes.",
        "Dans « Publier aussi pour », cochez les autres classes de la même matière.",
        "Envoyez : chaque classe reçoit la même séance et les mêmes pièces jointes.",
      ],
    },
    {
      id: "brouillon",
      titre: "Comment finir plus tard ?",
      etapes: [
        "Écrivez ce que vous avez déjà.",
        "Touchez « Brouillon ».",
        "La séance reste à rédiger : rien n’est envoyé à la direction.",
      ],
    },
  ],
  bonASavoir: [
    "Photos et PDF : 5 fichiers au plus, 10 Mo chacun par défaut ; les photos sont allégées avant l’envoi.",
    "Les pièces jointes demandent une connexion ; le texte, lui, est gardé sur le téléphone hors ligne.",
    "Une séance publiée peut encore être modifiée : la direction le voit et peut valider la modification.",
  ],
}

export const parentLessonLogAide: AidePage = {
  id: "parent-lesson-log",
  espace: "Portail parent",
  titre: "Cahier de textes",
  chemins: ["/parent/cahier-de-textes"],
  roles: ["parent"],
  visite: "parent-lesson-log",
  resume:
    "Ce qui a été vu en classe et le travail à faire, séance par séance, tel que l’école l’a publié.",
  taches: [
    {
      id: "devoirs",
      titre: "Comment voir le travail à la maison ?",
      etapes: [
        "Lisez en haut le nombre de travaux à rendre cette semaine.",
        "Touchez « Travail à la maison » pour ne garder que ces séances.",
        "Touchez une séance pour voir l’échéance.",
      ],
    },
    {
      id: "periode-mois",
      titre: "Comment retrouver les séances d’une période ou d’un mois ?",
      etapes: [
        "Sous le choix de l’enfant, ouvrez « Période » et choisissez un trimestre ou un semestre.",
        "Ou ouvrez « Mois » et choisissez un mois : il remplace alors la période.",
        "Pour tout revoir, choisissez « Toutes les périodes » ou « Tous les mois ».",
      ],
    },
    {
      id: "piece-jointe",
      titre: "Comment télécharger une pièce jointe ?",
      etapes: [
        "Touchez la séance.",
        "Descendez jusqu’à « Pièces jointes ».",
        "Touchez le bouton de téléchargement du fichier.",
      ],
    },
  ],
  bonASavoir: [
    "Seules les séances publiées par l’école apparaissent.",
    "Sans choix de période ni de mois, toutes les séances publiées de l’enfant sont affichées, les plus récentes d’abord.",
    "Quand vous changez de période ou de mois, la liste précédente reste affichée, atténuée, jusqu’à l’arrivée de la nouvelle : attendez qu’elle reprenne son aspect normal avant de toucher une séance.",
    "Les notifications du cahier de textes se règlent dans Compte, bloc « Notifications ».",
  ],
}
