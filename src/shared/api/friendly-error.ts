const TECHNICAL_VALIDATION_MESSAGES = new Set(["validation error", "bad request", "invalid request body"])

const VALIDATION_MESSAGE = "Vérifiez les informations saisies, puis réessayez."
const NETWORK_MESSAGE = "Vérifiez votre connexion internet, puis réessayez."
const GENERIC_MESSAGE = "Une erreur est survenue. Réessayez dans un instant."

/** Message français par statut HTTP, quand le serveur a répondu un texte technique (anglais). */
const STATUS_MESSAGES: Record<number, string> = {
  400: VALIDATION_MESSAGE,
  401: "Identifiants incorrects ou session expirée. Reconnectez-vous.",
  403: "Vous n’avez pas l’autorisation pour cette action. Contactez la direction si besoin.",
  404: "Élément introuvable : il a peut-être été supprimé. Actualisez la page.",
  409: "Ces données ont changé ou existent déjà. Actualisez la page, puis réessayez.",
  413: "Fichier ou contenu trop volumineux.",
  422: VALIDATION_MESSAGE,
  429: "Trop de tentatives. Patientez une minute, puis réessayez.",
}

// Repères du français (accents, mots outils, termes d'erreur usuels de l'API). Un message qui n'en
// contient aucun est un texte technique (anglais, code interne) : jamais affiché tel quel.
const FRENCH_HINT = /[àâäçéèêëîïôöùûüÿœ’]|\b(le|la|les|l|de|des|du|d|un|une|et|ou|en|au|aux|est|sont|pas|ne|ce|cet|cette|ces|vous|votre|vos|pour|par|dans|avec|sur|sans|aucun|aucune|introuvable|indisponible|manquant|manquante|requis|requise|inconnu|inconnue|invalide|incorrecte|interrompu|atteinte|fichier|erreur|seule|mot)\b/i

/**
 * Texte technique non destiné à l'utilisateur : message anglais de l'API (« Tenant not found »,
 * « Internal server error », messages de Fastify ou de Zod). Les messages de l'API rédigés en
 * français sont conservés tels quels.
 */
export const isTechnicalMessage = (message: string): boolean => {
  const text = message.trim()
  if (!text) return true
  if (TECHNICAL_VALIDATION_MESSAGES.has(text.toLowerCase())) return true
  return !FRENCH_HINT.test(text)
}

/**
 * Message affichable à partir de la réponse de l'API (`serverMessage`) ou de l'erreur réseau
 * (`clientMessage`). Un message déjà écrit pour l'utilisateur est conservé ; les messages
 * techniques anglais (« Validation error », « Tenant not found », « Network Error »,
 * « Request failed with… ») sont remplacés par une phrase française adaptée au statut HTTP.
 */
export const friendlyApiMessage = (serverMessage: string | undefined, clientMessage: string | undefined, status?: number): string => {
  const server = serverMessage?.trim()
  if (server && !isTechnicalMessage(server)) return server
  if (status !== undefined) return STATUS_MESSAGES[status] ?? GENERIC_MESSAGE
  if (server) return TECHNICAL_VALIDATION_MESSAGES.has(server.toLowerCase()) ? VALIDATION_MESSAGE : GENERIC_MESSAGE
  const client = clientMessage?.trim() ?? ""
  if (/network error|timeout of|econnaborted|failed to fetch/i.test(client)) return NETWORK_MESSAGE
  return GENERIC_MESSAGE
}
