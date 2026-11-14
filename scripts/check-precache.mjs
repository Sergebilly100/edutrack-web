#!/usr/bin/env node
// Audit F-T5-08 : contrôle du précache PWA sur le build réel (dist/).
// 1. Aucun fichier exclu du précache n'est chargé STATIQUEMENT par la coque (entrée de
//    index.html) ni par un écran professeur : sinon l'app ou le hors-ligne prof casserait.
// 2. Le lecteur QR (pointage hors ligne) et les écrans professeurs restent précachés.
// 3. Affiche la taille du précache.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

const dist = path.resolve(process.argv[2] ?? 'dist')
const assets = path.join(dist, 'assets')
const source = readFileSync(path.resolve('src/pwa-precache.ts'), 'utf8')
const excluded = [...source.matchAll(/^\s+"([A-Za-z-]+)",$/gm)].map((m) => m[1])
const chunkName = (file) => file.replace(/-[A-Za-z0-9_-]{8}\.js$/, '')
const isExcluded = (file) => excluded.includes(chunkName(file))

const files = readdirSync(assets).filter((file) => file.endsWith('.js'))
const staticImports = new Map(files.map((file) => {
  const code = readFileSync(path.join(assets, file), 'utf8')
  const deps = [...code.matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g)].map((m) => m[1])
  return [file, deps]
}))
const closure = (roots) => {
  const seen = new Set()
  const stack = [...roots]
  while (stack.length > 0) {
    const file = stack.pop()
    if (seen.has(file)) continue
    seen.add(file)
    for (const dep of staticImports.get(file) ?? []) stack.push(dep)
  }
  return seen
}

const html = readFileSync(path.join(dist, 'index.html'), 'utf8')
const entry = [...html.matchAll(/src="\/assets\/([^"]+\.js)"/g)].map((m) => m[1])
const TEACHER = ['AttendancePage', 'TeacherDashboardPage', 'FirstLoginPasswordPage', 'AccountPage', 'qr-vendor']
const teacherRoots = files.filter((file) => TEACHER.includes(chunkName(file)))
const missingTeacher = TEACHER.filter((name) => !teacherRoots.some((file) => chunkName(file) === name))

const needed = closure([...entry, ...teacherRoots])
const broken = [...needed].filter(isExcluded)
// Imports dynamiques depuis les écrans professeurs (hors coque, dont le routeur charge déjà
// tous les écrans à la demande) : un écran exclu chargé ainsi manquerait hors ligne.
const shell = closure(entry)
const lazyFromTeacher = [...needed]
  .filter((file) => !shell.has(file))
  .flatMap((file) => [...readFileSync(path.join(assets, file), 'utf8').matchAll(/import\(\s*"\.\/([^"]+\.js)"\s*\)/g)].map((m) => m[1]))
  .filter(isExcluded)

const sw = readFileSync(path.join(dist, 'sw.js'), 'utf8')
const precached = [...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1])
const notPrecached = [...needed].filter((file) => !precached.includes(`assets/${file}`))
const leaked = precached.filter((url) => url.startsWith('assets/') && isExcluded(url.slice('assets/'.length)))
const bytes = precached.reduce((sum, url) => {
  try { return sum + statSync(path.join(dist, url)).size } catch { return sum }
}, 0)

console.log(`Précache : ${precached.length} fichiers, ${Math.round(bytes / 1024)} Kio ; exclus : ${excluded.length} écrans/paquets`)
const problems = [
  ...missingTeacher.map((name) => `écran professeur introuvable dans le build : ${name}`),
  ...broken.map((file) => `exclu mais chargé par la coque ou un écran professeur : ${file}`),
  ...lazyFromTeacher.map((file) => `exclu mais chargé à la demande par un écran professeur : ${file}`),
  ...notPrecached.map((file) => `nécessaire hors ligne mais non précaché : ${file}`),
  ...leaked.map((url) => `exclu mais encore précaché : ${url}`),
]
for (const problem of problems) console.error(problem)
process.exit(problems.length > 0 ? 1 : 0)
