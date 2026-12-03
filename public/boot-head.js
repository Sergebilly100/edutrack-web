// Exécuté dans <head>, AVANT l'affichage (balise <script> synchrone dans index.html).
// Sécurité (03/12/2026) : ces deux blocs étaient en ligne dans index.html ; en fichier, la politique de sécurité
// du contenu (CSP, default.conf) peut interdire tout script en ligne (`script-src 'self'`), principal rempart contre le XSS.

// 1. Manifeste PWA selon l'espace (parent, professeur), pour installer l'application de cet espace.
(function () {
  var path = window.location.pathname;
  var manifest = path.indexOf("/parent") === 0
    ? "/manifest-parent.webmanifest"
    : path.indexOf("/attendance") === 0
      ? "/manifest-teacher.webmanifest"
      : null;
  if (!manifest) return;
  var link = document.querySelector('link[rel="manifest"]') || document.createElement("link");
  link.rel = "manifest";
  link.href = manifest;
  if (!link.parentNode) document.head.appendChild(link);
})();

// 2. Thème : posé avant le premier rendu pour éviter un éclair clair → sombre.
(function () {
  // Même lecture que ThemeProvider : clair par défaut ; l'ancienne clé ne compte que pour « dark ».
  let stored = "light";
  try {
    stored = localStorage.getItem("ivoiredu-theme")
      || (localStorage.getItem("edutrack-theme") === "dark" ? "dark" : "light");
  } catch (_error) {
    stored = "light";
  }
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const dark = stored === "dark" || (stored === "system" && prefersDark);
  if (dark) document.documentElement.classList.add("dark");
})();
