const TECHNICAL_VALIDATION_MESSAGES = new Set(["validation error", "bad request", "invalid request body"])

const VALIDATION_MESSAGE = "Vérifiez les informations saisies, puis réessayez."
const NETWORK_MESSAGE = "Vérifiez votre connexion internet, puis réessayez."
const GENERIC_MESSAGE = "Une erreur est survenue. Réessayez dans un instant."

/**
 * Message affichable à partir de la réponse de l'API (`serverMessage`) ou de l'erreur réseau
 * (`clientMessage`). Un message déjà écrit pour l'utilisateur est conservé ; les messages
 * techniques anglais (« Validation error », « Network Error », « Request failed with… ») sont remplacés.
 */
export const friendlyApiMessage = (serverMessage: string | undefined, clientMessage: string | undefined): string => {
  const server = serverMessage?.trim()
  if (server) {
    return TECHNICAL_VALIDATION_MESSAGES.has(server.toLowerCase()) ? VALIDATION_MESSAGE : server
  }
  const client = clientMessage?.trim() ?? ""
  if (/network error|timeout of|econnaborted|failed to fetch/i.test(client)) return NETWORK_MESSAGE
  return GENERIC_MESSAGE
}
