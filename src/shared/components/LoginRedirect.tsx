import { Navigate, useLocation } from "react-router-dom"

import { getLoginPathForPathname } from "@/shared/lib/login-path"

/** Redirige un visiteur non connecté vers la page de connexion de son portail. */
export function LoginRedirect() {
  const location = useLocation()
  return <Navigate to={getLoginPathForPathname(location.pathname)} replace />
}
