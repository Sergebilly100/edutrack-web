/** Types de professeurs de l'école (ou ayant une fiche ce mois) ; `null` tant qu'on ne les connaît pas. */
export type SalaryTypePresence = { vacataire: boolean; permanent: boolean } | null

/** Un écran sans vacataire (ou sans permanent) ne parle jamais de ce type. */
export function salaryPageSubtitle(presence: SalaryTypePresence): string {
  if (presence?.vacataire && presence.permanent) return "Pilotage mensuel des paies des vacataires et des permanents"
  if (presence?.vacataire) return "Pilotage mensuel des paies des vacataires"
  if (presence?.permanent) return "Pilotage mensuel des salaires fixes"
  return "Pilotage mensuel des paies des professeurs"
}

const VACATAIRE_HAV = "ces heures ne sont pas encore dans les salaires : traitez-les avant de payer le mois."
const PERMANENT_HAV = "ces heures n'y changent rien : elles comptent seulement dans leur assiduité."

export function salaryHavMessage(presence: SalaryTypePresence): string {
  if (presence?.vacataire && presence.permanent) {
    return `Pour les vacataires, ${VACATAIRE_HAV} Les permanents ont un salaire fixe, ${PERMANENT_HAV}`
  }
  if (presence?.vacataire) return "Ces heures ne sont pas encore dans les salaires : traitez-les avant de payer le mois."
  if (presence?.permanent) return `Vos professeurs ont un salaire fixe, ${PERMANENT_HAV}`
  return "Traitez-les avant de payer le mois."
}
