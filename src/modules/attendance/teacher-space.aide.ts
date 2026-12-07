import type { AidePage } from "@/shared/aide/aide.types"

const ESPACE = "Espace professeur"

export const teacherDashboardAide: AidePage = {
  id: "teacher-dashboard",
  espace: ESPACE,
  titre: "Aujourd'hui",
  chemins: ["/dashboard"],
  roles: ["teacher"],
  visite: "teacher-dashboard",
  resume:
    "Cette page résume votre journée : le cours en cours ou le prochain, ce qui reste à faire (appel, notes, conduite), le planning du jour (masqué les jours sans cours) et l'avancement de vos classes.",
  taches: [
    {
      id: "ouvrir-cours",
      titre: "Comment ouvrir mon cours du moment ?",
      etapes: [
        "Lisez la carte « Cours en cours » ou « Prochain cours ».",
        "Cliquez sur « Ouvrir le cours » ou « Préparer le cours ».",
        "Vous arrivez sur « Mes cours », où se fait le pointage.",
      ],
    },
    {
      id: "notes-classe",
      titre: "Comment saisir les notes d'une de mes classes ?",
      etapes: [
        "Descendez jusqu'à « Mes classes » : chaque classe montre où en est la saisie.",
        "Cliquez sur la classe voulue.",
        "L'espace de notes s'ouvre sur la période en cours.",
      ],
    },
    {
      id: "appel-a-faire",
      titre: "Comment retrouver l'appel qu'il me reste à faire ?",
      etapes: [
        "Repérez « Appel à faire » dans la liste « À faire » : l'heure limite y figure.",
        "Touchez la ligne : « Mes cours » s'ouvre sur le pointage.",
        "Faites l'appel avant l'heure limite, 15 minutes après la fin du cours.",
        "Passé ce délai, le cours affiche « Appel non fait » : prévenez la direction.",
      ],
    },
    {
      id: "avis-conduite",
      titre: "Comment renseigner les avis de conduite ?",
      etapes: [
        "Repérez la liste « À faire » : une ligne d'avis de conduite n'apparaît que si la revue est ouverte.",
        "Cliquez sur la ligne de la classe : elle indique le nombre d'avis restants.",
        "Saisissez une note et une observation pour chaque élève.",
      ],
    },
    {
      id: "lire-notifications",
      titre: "Comment lire mes notifications ?",
      etapes: [
        "Cliquez sur la cloche en haut à droite.",
        "Lisez les messages de l'école, par exemple une relance pour une note manquante.",
        "Ouvrez la page concernée pour traiter la demande.",
      ],
    },
  ],
  bonASavoir: [
    "Les cours listés sont ceux de l'emploi du temps : ils sont placés par la direction.",
    "L'appel n'est proposé que pendant le cours et 15 minutes après sa fin ; ensuite, le cours affiche « Appel non fait ».",
    "Les avis de conduite disparaissent de la liste « À faire » quand la revue est terminée.",
    "La ligne « Cahier de textes » compte les séances assurées à rédiger et ouvre le cahier, même quand tout est « À jour » ; l'icône cahier d'un cours ouvre sa séance.",
  ],
}

export const teacherAppAide: AidePage = {
  id: "teacher-app",
  espace: ESPACE,
  titre: "Mes cours : pointage",
  chemins: ["/attendance"],
  roles: ["teacher"],
  visite: "teacher-app",
  resume:
    "Cette page liste vos cours de la semaine et sert à pointer : votre présence, le pointage des élèves et la fin du cours. C'est ce pointage qui valide vos heures et alimente votre salaire.",
  prerequis: [
    "Vos cours doivent être placés dans l'emploi du temps par la direction, avec une salle.",
    "Chaque salle a un QR code affiché par l'école : sans lui, vous ne pouvez pas confirmer votre présence, sauf si l'école a rendu le scan facultatif.",
    "Hors connexion, le pointage est mis en attente puis synchronisé tout seul au retour du réseau.",
  ],
  taches: [
    {
      id: "ouvrir-cahier-de-textes",
      titre: "Comment retrouver mon cahier de textes ?",
      etapes: [
        "Sous le taux de conformité, touchez la ligne « Cahier de textes ».",
        "Elle reste affichée quand tout est rédigé : le badge indique alors « À jour ».",
        "Filtrez par période, classe ou mois, puis touchez le crayon d'une séance pour la modifier.",
      ],
    },
    {
      id: "pointer-debut",
      titre: "Comment pointer au début d'un cours ?",
      etapes: [
        "Choisissez le jour, puis cliquez sur « Démarrer le cours » sur la carte (dès 5 minutes avant le début).",
        "Cliquez sur « Je suis présent(e) ».",
        "Scannez le QR code de la salle : « Présence confirmée » s'affiche.",
        "Faites ensuite le pointage des élèves, ou choisissez « Le faire plus tard ».",
      ],
    },
    {
      id: "faire-appel",
      titre: "Comment faire l'appel des élèves ?",
      etapes: [
        "Après la présence, choisissez « Faire l'appel maintenant ».",
        "Touchez « Présent » ou « Absent » pour chaque élève.",
        "Le bouton de validation reste grisé tant qu'il reste des élèves à marquer.",
        "Cliquez sur « Valider l'appel » avec le nombre d'absents.",
      ],
    },
    {
      id: "appel-plus-tard",
      titre: "Comment faire l'appel plus tard ?",
      etapes: [
        "Choisissez « Le faire plus tard » dans la fenêtre qui s'ouvre.",
        "Revenez sur la carte du cours.",
        "Cliquez sur « Faire le pointage des élèves » avant l'heure limite : 15 minutes après la fin du cours.",
      ],
    },
    {
      id: "terminer-cours",
      titre: "Comment terminer un cours ?",
      etapes: [
        "Après l'appel validé, l'étape de fin du cours s'ouvre.",
        "Scannez le QR code de la salle, le même qu'au début.",
        "Cliquez sur « Terminer le cours ».",
        "Fenêtre fermée ? Utilisez « Terminer le cours » sur la carte, dans les 30 minutes après la fin.",
      ],
    },
    {
      id: "qr-impossible",
      titre: "Que faire si le scan du QR code ne marche pas ?",
      etapes: [
        "Dans l'étape « Salle », touchez « QR illisible ? Saisir le code manuellement ».",
        "Saisissez les 8 caractères imprimés sous le QR (ex. K7M2-9QXP), puis cliquez sur « Valider ».",
        "Pas de code sous le QR ? La direction doit réimprimer l'affiche.",
        "Si le bouton « Valider sans QR » est proposé, vous pouvez l'utiliser : l'école a rendu le scan facultatif.",
        "Sinon, prévenez la direction : elle pourra valider votre présence.",
      ],
    },
    {
      id: "corriger-appel",
      titre: "Comment corriger l'appel d'un élève ?",
      etapes: [
        "Ouvrez la carte du cours dont l'appel est fait.",
        "Cliquez sur « Modifier l'appel ».",
        "Changez le statut de l'élève, par exemple absent devenu présent.",
        "Validez de nouveau.",
      ],
    },
    {
      id: "note-spontanee",
      titre: "Comment donner une note spontanée à un élève ?",
      etapes: [
        "Une fois votre présence validée, cliquez sur « Note spontanée » sur la carte.",
        "Touchez l'élève dans la liste : la recherche accepte le nom, le prénom ou le matricule.",
        "« Note sur 20 » compte comme un devoir ; « Bonus / malus » modifie la note d'un devoir.",
        "Choisissez « Prochain devoir » ou « Un devoir passé » ; sans devoir, les points attendent.",
        "Choisissez le justificatif, ou « Autre motif » pour l'écrire, puis enregistrez.",
        "Après la confirmation, notez l'élève suivant ou touchez « Terminer ».",
      ],
    },
  ],
  bonASavoir: [
    "Sans scan de fin, votre présence passe en validation manuelle par la direction.",
    "La note spontanée reste possible jusqu'à 24 heures après la fin du cours ; un bonus / malus ne fait jamais dépasser 0 ni 20.",
    "« Poursuivre le pointage » reprend un pointage commencé ; un cours sans pointage apparaît « Non pointé » : prévenez la direction.",
    "La pastille « Évaluation prévue » rappelle un devoir programmé sur ce cours ; elle disparaît à la fin du cours.",
  ],
}

export const teacherNotesAide: AidePage = {
  id: "teacher-notes",
  espace: ESPACE,
  titre: "Notes et moyennes",
  chemins: ["/academic/notes"],
  roles: ["teacher"],
  visite: "teacher-notes",
  resume:
    "Cet espace regroupe vos notes : évaluations à programmer et à saisir, moyennes à calculer puis valider, notes spontanées, et conduite quand la revue est ouverte.",
  prerequis: [
    "La direction doit vous avoir attribué la classe et la matière : sinon la liste reste vide.",
    "Une période d'évaluation doit être ouverte pour la classe : voir Structure scolaire côté direction.",
    "L'onglet « Conduite » n'apparaît que pendant la revue de conduite : avis dans vos classes, note finale dans la classe dont vous décidez.",
  ],
  taches: [
    {
      id: "classe-prioritaire",
      titre: "Que signifie « À traiter en priorité » ?",
      etapes: [
        "Sur « Mes classes », la bannière désigne la classe la plus urgente.",
        "Elle indique le devoir non noté depuis le plus longtemps et la date de fin de période.",
        "Elle passe en rouge quand la période se termine dans 7 jours ou moins.",
        "Touchez-la pour ouvrir directement la classe concernée.",
      ],
    },
    {
      id: "programmer-evaluation",
      titre: "Comment programmer une évaluation ?",
      etapes: [
        "Dans « Évaluations », touchez votre classe dans « Mes classes » ; la période se choisit sous les onglets.",
        "Cliquez sur « Programmer une évaluation ».",
        "Choisissez la date, puis la matière et, si besoin, le créneau de cours.",
        "Donnez un libellé, par exemple « Devoir surveillé n°1 », et un coefficient.",
        "Cliquez sur « Programmer ».",
      ],
    },
    {
      id: "saisir-notes",
      titre: "Comment saisir les notes d'une évaluation ?",
      etapes: [
        "Dans « À traiter », touchez l'évaluation : la liste des élèves s'ouvre.",
        "Saisissez les notes : une coche indique une note enregistrée, une ligne bleutée une note non enregistrée.",
        "« Suivant » passe à l'élève suivant ; sur le dernier, le bouton devient « Terminer ».",
        "Touchez « Enregistrer » en bas pour valider toutes les notes saisies d'un coup.",
        "« À saisir » n'affiche que les élèves sans note ; « Effacer » retire une note.",
        "Vos notes tapées restent gardées sur le téléphone : elles reviennent si l'application se ferme.",
      ],
    },
    {
      id: "absent-dispense",
      titre: "Comment signaler un élève absent ou dispensé ?",
      etapes: [
        "Dans la saisie, touchez les trois points à droite de l'élève.",
        "Choisissez « Absent » ou « Dispensé » : l'élève compte comme saisi, sans zéro dans sa moyenne.",
        "Touchez « Retirer » pour le remettre à saisir et lui donner une note.",
        "Réservez ce choix aux élèves qui ne peuvent pas être notés : sinon, la note est obligatoire.",
      ],
    },
    {
      id: "modifier-evaluation",
      titre: "Comment corriger ou supprimer une évaluation ?",
      etapes: [
        "Touchez l'évaluation dans la liste.",
        "« Modifier l’évaluation » change le libellé, le coefficient ou la date, jusqu'au lendemain de l'évaluation.",
        "Ensuite, seule « Supprimer » reste possible : l'évaluation et ses notes ne comptent plus dans les moyennes.",
        "Ces actions ne sont plus possibles après la validation des moyennes de la matière.",
      ],
    },
    {
      id: "calculer-moyennes",
      titre: "Comment calculer puis valider mes moyennes ?",
      etapes: [
        "Ouvrez l'onglet « Moyennes » et choisissez la classe et la période.",
        "Sur la matière, cliquez sur « Démarrer le calcul » quand toutes les notes sont saisies.",
        "Vérifiez les notes par élève, puis les moyennes sur 20.",
        "Cliquez sur « Valider mes moyennes », puis confirmez : elles sont transmises à l'administration.",
      ],
    },
    {
      id: "notes-manquantes",
      titre: "Que faire s'il manque des notes ?",
      etapes: [
        "Lisez le message sur la carte de la matière : saisie à terminer ou évaluation à programmer.",
        "Cliquez sur « Saisir les notes » : chaque évaluation incomplète affiche son nombre d'élèves sans note.",
        "Pour un élève absent ou dispensé, choisissez « Absent » ou « Dispensé », ou saisissez sa note de rattrapage.",
        "Une évaluation créée par erreur bloque le calcul : supprimez-la depuis la saisie des notes.",
      ],
    },
    {
      id: "bonus-en-attente",
      titre: "Que faire d'un bonus / malus en attente ?",
      etapes: [
        "« À rattacher » : il n'y avait aucun devoir, c'est à vous de choisir l'évaluation.",
        "Programmez d'abord le devoir : ces points ne s'y rattachent jamais tout seuls.",
        "Dans « Notes spontanées », touchez la ligne, puis « Rattacher les points ».",
        "Choisissez l'évaluation et confirmez en bas : la moyenne de l'élève est recalculée.",
        "Des points « Prochain devoir » encore en attente rejoignent seuls le devoir programmé ensuite.",
        "Touchez « Annuler » pour retirer des points ; tant qu'ils attendent, le calcul reste bloqué.",
      ],
    },
    {
      id: "matiere-sans-evaluation",
      titre: "Que faire si je n'ai aucune évaluation sur la période ?",
      etapes: [
        "Ouvrez l'onglet « Moyennes » et choisissez la classe et la période.",
        "Sur la matière sans évaluation, touchez « Déclarer sans évaluation ».",
        "Confirmez : la matière est validée à vide, sans moyenne ni ligne de bulletin.",
        "La direction n'attend plus cette matière pour générer les bulletins de la classe.",
      ],
    },
    {
      id: "correction-demandee",
      titre: "Que faire quand la direction demande une correction ?",
      etapes: [
        "Une notification vous prévient ; la demande s'affiche en orange sur « Aujourd'hui » et dans « Notes ».",
        "Touchez la demande pour lire le motif, la date, l'élève et ses notes par évaluation.",
        "Touchez « Voir les notes de la classe » et corrigez la note si elle est fausse.",
        "Touchez « Répondre » et choisissez « J'ai corrigé la note » ou « La note est juste ».",
        "Si la note est juste, expliquez pourquoi. L'envoi revalide vos moyennes et prévient la direction.",
      ],
    },
    {
      id: "avis-conduite",
      titre: "Comment saisir les avis de conduite ?",
      etapes: [
        "Ouvrez l'onglet « Conduite » (visible quand la revue est ouverte).",
        "Choisissez la classe et la période.",
        "Pour chaque élève, saisissez la note sur 20 et une observation facultative.",
        "Pour une même note, cochez des élèves puis touchez « Appliquer à la sélection ».",
        "Touchez « Enregistrer » en bas : tous les avis modifiés sont enregistrés d'un coup.",
      ],
    },
    {
      id: "decision-conduite",
      titre: "Comment arrêter la note de conduite d'un élève ?",
      etapes: [
        "Décideur : choisissez votre classe (« note finale »), puis ouvrez le « Dossier de conduite » d'un élève.",
        "Touchez « Reprendre la moyenne des avis » pour pré-remplir la note, ou saisissez la vôtre.",
        "Touchez « Arrêter la note » (« Corriger la note » si elle est déjà arrêtée).",
        "Touchez « Élève suivant » pour enchaîner : le bouton indique les élèves restant à décider.",
      ],
    },
  ],
  bonASavoir: [
    "Après validation, les moyennes d'une matière ne se modifient plus : seule une correction demandée par la direction les rouvre.",
    "La saisie ouvre après le cours du devoir, présence confirmée (sinon, reprogrammez-le). Une période clôturée ne se modifie plus.",
    "« Absent » et « Dispensé » n'entrent dans aucune moyenne : n'en usez que si l'élève ne peut pas être noté.",
    "« Notes spontanées » n'apparaît que si vous en avez donné : touchez une ligne pour le détail.",
  ],
}

export const teacherCalculationAide: AidePage = {
  id: "teacher-calculation",
  espace: ESPACE,
  titre: "Calcul des moyennes",
  chemins: ["/academic/calculation"],
  roles: ["teacher"],
  visite: "teacher-calculation",
  resume:
    "Cette page calcule les moyennes d'une matière pour une classe et une période. Vous contrôlez les notes puis vous validez : les moyennes partent alors à l'administration.",
  prerequis: ["Toutes les notes des évaluations programmées doivent être saisies : sinon la validation reste grisée."],
  taches: [
    {
      id: "valider-moyennes",
      titre: "Comment valider mes moyennes ?",
      etapes: [
        "À l'étape « Notes par élève », touchez un élève pour relire ses notes, devoir par devoir.",
        "Cliquez sur « Voir les moyennes par élève ».",
        "À l'étape « Moyennes », consultez la répartition, filtrez, puis touchez un élève pour voir son rang.",
        "Cliquez sur « Valider mes moyennes », cochez « J'ai relu les moyennes », puis « Valider définitivement ».",
      ],
    },
    {
      id: "revenir-notes",
      titre: "Comment corriger une note avant de valider ?",
      etapes: [
        "Cliquez sur « Retour aux moyennes » en haut de la page.",
        "Sur la matière, cliquez sur « Saisir les notes » et corrigez la note.",
        "Revenez au calcul : la moyenne tient déjà compte de la correction.",
        "Relisez les moyennes, puis validez.",
      ],
    },
  ],
  bonASavoir: [
    "Après validation, les moyennes restent consultables mais ne sont plus modifiables.",
    "La fiche d'un élève montre sa moyenne, son rang et son « Évolution » face à la classe : T1, puis T1 et T2, puis T1, T2 et T3.",
    "Dans la fiche, « Élève suivant » enchaîne les élèves ; sur le dernier, « Terminer » ferme la fiche.",
    "Le message sous le bouton de validation indique ce qui manque.",
  ],
}
