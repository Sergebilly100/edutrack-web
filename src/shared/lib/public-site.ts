const MAIN_DOMAIN_HOSTS = new Set([
  "ivoiredu.ci",
  "www.ivoiredu.ci",
  "dev.ivoiredu.novatrixsys.com",
])

const getPublicSiteHosts = (): Set<string> => {
  const configuredHosts = (import.meta.env.VITE_PUBLIC_SITE_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean)

  return new Set([...MAIN_DOMAIN_HOSTS, ...configuredHosts])
}

export const isMainPublicDomain = (): boolean => {

  if (import.meta.env.DEV) return true

  return getPublicSiteHosts().has(window.location.hostname.toLowerCase())

}
