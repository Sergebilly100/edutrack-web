import { useEffect, useState } from "react"

/** Heure courante rafraîchie chaque minute : les listes « au fil des heures » se mettent à jour sans recharger. */
export function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}
