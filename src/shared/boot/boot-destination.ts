const PUBLIC_PATHS = new Set(["/site", "/maintenance"])

/** Site public : il n'attend pas le logo et n'affiche pas les états de connexion. */
export const isPublicPage = (pathname: string, isPublicDomain: boolean): boolean =>
  PUBLIC_PATHS.has(pathname) || (pathname === "/" && isPublicDomain)

/** Portail parent : aucune session n'y est mémorisée pour une ouverture hors ligne. */
export const isParentPortalPath = (pathname: string): boolean =>
  pathname === "/parent" || pathname.startsWith("/parent/")
