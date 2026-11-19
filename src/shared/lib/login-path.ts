/**
 * Page de connexion à utiliser selon l'espace où se trouve l'utilisateur.
 * Trois portails distincts : école (/login), super-admin (/admin/login) et
 * parents (/parent/login). Une déconnexion ou une session expirée doit ramener
 * l'utilisateur sur SA page de connexion, jamais sur celle d'un autre portail.
 */
export const SCHOOL_LOGIN_PATH = "/login"
export const ADMIN_LOGIN_PATH = "/admin/login"
export const PARENT_LOGIN_PATH = "/parent/login"

const isUnderSection = (pathname: string, section: string): boolean =>
  pathname === section || pathname.startsWith(`${section}/`)

export function getLoginPathForPathname(pathname: string): string {
  if (isUnderSection(pathname, "/admin")) return ADMIN_LOGIN_PATH
  if (isUnderSection(pathname, "/parent")) return PARENT_LOGIN_PATH
  return SCHOOL_LOGIN_PATH
}
