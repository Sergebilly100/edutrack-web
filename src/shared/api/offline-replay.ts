/**
 * Audit F2-U4-06 (décision de Serge, 06/12/2026) : l'API ne retient l'heure déclarée d'un pointage
 * (`client_timestamp`) que pour une action rejouée depuis la file hors ligne ; en ligne, c'est l'heure du serveur.
 * Pendant le rejeu de la file, chaque requête porte l'en-tête `X-Offline-Replay: 1` (posé par le client HTTP).
 */
export const OFFLINE_REPLAY_HEADER = "X-Offline-Replay"

let replayDepth = 0

/** Exécute une action rejouée depuis la file hors ligne (ses requêtes portent l'en-tête). */
export async function runAsOfflineReplay<T>(work: () => Promise<T>): Promise<T> {
  replayDepth += 1
  try {
    return await work()
  } finally {
    replayDepth -= 1
  }
}

export const isOfflineReplayActive = (): boolean => replayDepth > 0
