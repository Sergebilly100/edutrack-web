import type { AidePage } from "@/shared/aide/aide.types"

export const subscriptionsAide: AidePage = {
  id: "subscriptions",
  espace: "Finance",
  titre: "Abonnements parents",
  chemins: ["/subscriptions"],
  roles: ["director", "staff"],
  requires: ["subscriptions.view"],
  visite: "subscriptions",
  resume:
    "Cette page gère les abonnements des parents aux alertes d'absence en temps réel : créer un abonnement, le prolonger ou le renouveler, modifier le contact ou l'annuler. Les cartes du haut donnent la situation d'un coup d'œil, dont les parents à surveiller. Dans le menu : Finance › « Abonnements parents ». L'onglet « Revenus » apparaît si vous avez le droit de les consulter.",
  prerequis: [
    "La fonction « Alertes Parents » doit être activée par IvoirEdu, et son tarif défini dans Paramètres. Sinon la page affiche « Fonctionnalité non activée ».",
  ],
  taches: [
    {
      id: "creer-abonnement",
      titre: "Comment créer un abonnement ?",
      etapes: [
        "Cliquez sur le bouton « Nouvel abonnement » en haut de page.",
        "Choisissez le parent, ou créez-le avec son nom et son numéro de téléphone.",
        "Suivez les trois étapes en haut de la fenêtre : parent, élèves et durée, paiement.",
        "À l'étape 2, choisissez la classe et l'élève, puis la durée de l'abonnement.",
        "À l'étape 3, touchez la méthode de paiement, puis vérifiez le récapitulatif.",
        "Cliquez sur « Créer l'abonnement », puis « Copier les accès » et transmettez-les au parent.",
      ],
      requires: ["subscriptions.create"],
      reserve: "Réservé aux personnes qui peuvent créer des abonnements",
    },
    {
      id: "retrouver-parent",
      titre: "Comment retrouver un parent ?",
      etapes: [
        "Tapez son nom ou son téléphone dans « Retrouver un parent ».",
        "Filtrez par état de l'accès ou par mois de souscription.",
        "Cliquez sur « Voir dossier » pour ouvrir sa fiche.",
      ],
    },
    {
      id: "surveiller",
      titre: "Comment repérer les abonnements à surveiller ?",
      etapes: [
        "Regardez la carte « À surveiller » : abonnements échus ou expirant sous 7 jours.",
        "Dans la liste, la colonne « Jours restants » passe à l'orange sous 8 jours.",
        "Cliquez sur « Prolonger » ou « Renouveler » sur la ligne concernée.",
      ],
    },
    {
      id: "renouveler",
      titre: "Comment prolonger ou renouveler un abonnement ?",
      etapes: [
        "Repérez le parent dans la liste.",
        "Cliquez sur « Prolonger » si l'abonnement est encore actif, ou sur « Renouveler » s'il a expiré.",
        "Choisissez la durée et le paiement, vérifiez les dates, puis confirmez.",
      ],
      requires: ["subscriptions.renew"],
      reserve: "Réservé aux personnes qui peuvent renouveler les abonnements",
    },
    {
      id: "annuler",
      titre: "Comment annuler un abonnement ?",
      etapes: [
        "Ouvrez le menu d'actions du parent.",
        "Choisissez « Annuler l'abonnement ».",
        "Saisissez le motif, obligatoire, puis confirmez.",
      ],
      requires: ["subscriptions.cancel"],
      reserve: "Réservé aux personnes qui peuvent annuler les abonnements",
    },
  ],
  bonASavoir: [
    "Un abonnement n'est annulable que dans les 7 jours suivant la souscription.",
    "L'annulation désactive tout de suite l'accès du parent pour cette souscription.",
    "Le badge de statut indique : actif, expire bientôt ou expiré.",
    "Une prolongation commence au lendemain de l'échéance : le parent reste couvert sans interruption.",
  ],
}

export const subscriptionRevenueAide: AidePage = {
  id: "subscription-revenue",
  espace: "Finance",
  titre: "Revenus abonnements",
  chemins: ["/subscriptions/revenue"],
  roles: ["director", "staff"],
  requires: ["subscriptions.revenue"],
  visite: "subscription-revenue",
  resume:
    "Cette page suit les revenus des abonnements parents, mois par mois, la commission d'IvoirEdu et les reversements déjà effectués. Dans le menu : Finance › « Abonnements parents », puis l'onglet « Revenus ».",
  taches: [
    {
      id: "changer-mois",
      titre: "Comment voir un autre mois ?",
      etapes: [
        "Utilisez les flèches à côté du mois affiché.",
        "Les quatre cartes du haut, le détail et les reversements se mettent à jour.",
        "Vérifiez le bandeau de commission s'il apparaît.",
      ],
    },
    {
      id: "detail-abonnements",
      titre: "Comment voir le détail des abonnements encaissés ?",
      etapes: [
        "Ouvrez l'onglet « Détail abonnements ».",
        "Lisez le parent, la date d'encaissement, la durée, le montant et le moyen.",
        "Vérifiez les trois cartes en haut : abonnements, total encaissé, parents uniques.",
      ],
    },
    {
      id: "exporter-bilan",
      titre: "Comment exporter le bilan des reversements ?",
      etapes: [
        "Cliquez sur « Exporter bilan ».",
        "Choisissez le mois de début et le mois de fin.",
        "Lancez l'export.",
      ],
    },
  ],
  bonASavoir: [
    "La carte « Reste à reverser » est orange quand un montant reste dû, rouge s'il est en retard, verte une fois la commission réglée.",
    "Un reversement en attente ou en retard est signalé par un bandeau : contactez IvoirEdu pour le régulariser.",
    "L'historique des reversements est enregistré par IvoirEdu après chaque versement.",
  ],
}
