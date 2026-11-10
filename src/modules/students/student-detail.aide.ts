import type { AidePage } from "@/shared/aide/aide.types"

export const studentDetailAide: AidePage = {
  id: "student-detail",
  espace: "Vie scolaire",
  titre: "Fiche élève",
  chemins: ["/students/:studentId", "/students/:studentId/history"],
  roles: ["director", "staff"],
  requires: ["students.view"],
  visite: "student-detail",
  resume:
    "La fiche réunit tout ce que l'école sait d'un élève : identité, parent principal, situation financière, puis huit onglets (fil d'activité, absences, résultats, bulletins, paiements, dossier, infos parents, notifications). Utilisez-la pour suivre un élève ou corriger les coordonnées de ses parents.",
  taches: [
    {
      id: "a-traiter",
      titre: "Comment savoir ce qui reste à traiter pour un élève ?",
      etapes: [
        "Ouvrez l'onglet « Fil d'activité ».",
        "Lisez le bloc « À traiter pour cet élève » : solde en retard, absence ou pièce manquante.",
        "Cliquez sur le lien d'une ligne pour ouvrir l'onglet concerné.",
      ],
    },
    {
      id: "voir-absences",
      titre: "Comment voir les absences d'un élève ?",
      etapes: [
        "Ouvrez l'onglet « Absences ». La pastille orange compte les absences non justifiées.",
        "Repérez les jours colorés dans le calendrier du mois.",
        "Dans l'historique, filtrez par mois ou par statut (Absent, Justifié).",
      ],
      requires: ["attendance.view"],
      reserve: "Réservé aux personnes qui peuvent consulter les présences",
    },
    {
      id: "excuser-absence",
      titre: "Comment justifier une absence ?",
      etapes: [
        "Ouvrez l'onglet « Absences ».",
        "Cliquez sur « Justifier » sur la ligne de l'absence.",
        "Saisissez le motif de la justification.",
        "Confirmez.",
      ],
      requires: ["students.excuse"],
      reserve: "Réservé aux personnes qui peuvent justifier les absences",
    },
    {
      id: "lire-resultats",
      titre: "Comment lire les notes d'un élève ?",
      etapes: [
        "Ouvrez l'onglet « Résultats ».",
        "Lisez la synthèse : moyenne et rang par trimestre. « Provisoire » signale un trimestre en cours.",
        "Dans « Notes par matière », chaque pastille est une note sur 20 ; rouge sous 10.",
        "Cliquez sur « Liste détaillée » pour chercher une évaluation précise.",
      ],
      requires: ["evaluations.view"],
      reserve: "Réservé aux personnes qui peuvent consulter les évaluations",
    },
    {
      id: "modifier-contacts",
      titre: "Comment changer le téléphone d'un parent ?",
      etapes: [
        "Ouvrez l'onglet « Infos parents ».",
        "Cliquez sur « Modifier » sur la carte du parent.",
        "Corrigez le nom, le téléphone ou l'e-mail. Le téléphone identifie le compte.",
        "Cliquez sur « Enregistrer », ou sur « Annuler » pour tout abandonner.",
      ],
      requires: ["students.edit"],
      reserve: "Réservé aux personnes qui peuvent modifier les élèves",
    },
    {
      id: "renvoyer-message",
      titre: "Comment renvoyer un message échoué au parent ?",
      etapes: [
        "Ouvrez l'onglet « Notifications ».",
        "Repérez le message au statut « Échoué ».",
        "Cliquez sur « Renvoyer » sur sa ligne.",
      ],
      requires: ["attendance.view"],
      reserve: "Réservé aux personnes qui peuvent consulter les présences",
    },
    {
      id: "ajouter-piece",
      titre: "Comment ajouter une pièce au dossier ?",
      etapes: [
        "Ouvrez l'onglet « Dossier ». La pastille orange compte les pièces manquantes.",
        "Pour une pièce requise, cliquez sur « Ajouter la pièce » sur sa ligne.",
        "Pour un autre document, cliquez sur « Ajouter un document » ou déposez le fichier en bas de la carte.",
      ],
      requires: ["students.documents"],
      reserve: "Réservé aux personnes qui gèrent les dossiers",
    },
    {
      id: "annees-passees",
      titre: "Comment voir les années précédentes ?",
      etapes: [
        "Cliquez sur « Historique scolaire » en haut de la page.",
        "Choisissez l'année scolaire dans « Année scolaire consultée ».",
        "Parcourez les onglets : ils affichent les données de l'année choisie, en lecture seule.",
      ],
    },
  ],
  bonASavoir: [
    "Une valeur manquante s'affiche « — » : elle n'a pas encore été renseignée ou saisie.",
    "« Reste sur l'année » est le solde de toute l'année ; « Échéances en retard » ne compte que les échéances déjà échues.",
    "Dans l'historique scolaire, la fiche est en lecture seule et toutes les données suivent l'année choisie.",
    "Les onglets affichés dépendent de vos droits. Sans téléphone du parent, aucun message d'absence ne peut partir.",
  ],
}

export const studentsHistoryAide: AidePage = {
  id: "students-history",
  espace: "Vie scolaire",
  titre: "Tous les dossiers élèves",
  chemins: ["/students/history"],
  roles: ["director", "staff"],
  requires: ["students.view"],
  resume:
    "Cette page retrouve n'importe quel élève de l'école, même sans inscription cette année. Elle ouvre ensuite son dossier avec toutes ses années.",
  taches: [
    {
      id: "retrouver-dossier",
      titre: "Comment retrouver un ancien élève ?",
      etapes: [
        "Laissez « Tous les dossiers » sélectionné.",
        "Tapez le nom ou le matricule dans la zone de recherche.",
        "Choisissez une année ou un niveau pour réduire la liste.",
        "Cliquez sur l'élève pour ouvrir son dossier.",
      ],
    },
    {
      id: "inscrits-cette-annee",
      titre: "Comment voir seulement les inscrits de cette année ?",
      etapes: [
        "Cliquez sur « Inscrits cette année ».",
        "Cliquez sur un élève pour ouvrir son dossier.",
        "Cliquez sur « Voir les effectifs et absences » pour revenir à la liste des élèves.",
      ],
    },
  ],
  bonASavoir: [
    "Un élève sans inscription active reste consultable ici.",
    "Pour suivre les absences du mois, utilisez la page « Élèves ».",
  ],
}
