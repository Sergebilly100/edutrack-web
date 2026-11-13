#!/usr/bin/env node
// Audit T11 : écarts aux règles UI d'AGENTS.md (n° 10 à 19), par fichier.
// Heuristiques textuelles : chaque compte est une piste à vérifier, pas un verdict.
// Usage : node scripts/audit/ui-rules.mjs [--json] [--files]
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

const SRC = path.resolve(process.argv[1], '../../../src')
const asJson = process.argv.includes('--json')
const showFiles = process.argv.includes('--files')

const walk = (dir) => readdirSync(dir).flatMap((entry) => {
  const full = path.join(dir, entry)
  if (statSync(full).isDirectory()) return entry === '__tests__' ? [] : walk(full)
  return /\.(tsx|ts)$/.test(entry) && !/\.(test|spec)\.tsx?$/.test(entry) ? [full] : []
})
const rel = (file) => path.relative(SRC, file).split(path.sep).join('/')
const files = walk(SRC).filter((file) => !rel(file).startsWith('components/ui/'))

/** Retire commentaires et chaînes de commentaires JSX pour limiter les faux positifs. */
const strip = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const rules = {
  hex: { label: 'Couleur hex en dur (n° 11)', test: (t, f) => f.endsWith('.tsx') ? (t.match(/["'`\s(]#[0-9a-fA-F]{3,8}\b/g) ?? []).length : 0 },
  inlineStyle: { label: 'Style inline (n° 10)', test: (t) => (t.match(/\bstyle=\{/g) ?? []).length },
  nativeButton: { label: '<button> natif (n° 13)', test: (t) => (t.match(/<button[\s>]/g) ?? []).length },
  fetchInComponent: {
    label: 'fetch/axios hors fichier .api.ts (n° 19)',
    test: (t, f) => (/\.api\.ts$|shared\/api\/|lib\/api/.test(f) ? 0 : (t.match(/\bfetch\(|\baxios\.(get|post|put|patch|delete)\(/g) ?? []).length),
  },
  effectFetch: {
    label: 'useEffect qui appelle une API (n° 19)',
    test: (t) => [...t.matchAll(/useEffect\(\s*\(\)\s*=>\s*\{([\s\S]{0,600}?)\}\s*,/g)]
      .filter((m) => /\bfetch\(|apiClient\.|axios\.|\bapi\.(get|post)|Api\.[a-z]+\(/.test(m[1])).length,
  },
  smallTouch: {
    label: 'Zone tactile < 48 px probable (n° 17)',
    test: (t) => (t.match(/size="(sm|icon)"|\bh-(5|6|7|8|9|10)\b(?![^"]*min-h-(12|\[48px\]))/g) ?? []).length,
  },
  mutationWithoutToast: {
    label: 'Mutation déclenchée sans toast dans le fichier (n° 16)',
    test: (t, f) => (f.endsWith('.tsx') && /\.mutate(Async)?\(/.test(t) && !/toast\(|notify|useMutationToast/.test(t) ? 1 : 0),
  },
}

const report = Object.fromEntries(Object.keys(rules).map((key) => [key, { total: 0, files: [] }]))
for (const file of files) {
  const text = strip(readFileSync(file, 'utf8'))
  for (const [key, rule] of Object.entries(rules)) {
    const count = rule.test(text, rel(file))
    if (count > 0) { report[key].total += count; report[key].files.push([rel(file), count]) }
  }
}

/** Pages : 3 états (chargement, erreur, vide) quand elles lisent des données. */
const pages = files.filter((file) => /Page\.tsx$/.test(file))
const pageStates = pages.map((file) => {
  const text = strip(readFileSync(file, 'utf8'))
  const readsData = /useQuery|use[A-Z][A-Za-z]+Query\(|useSuspenseQuery|use[A-Z][a-zA-Z]+\(\)/.test(text)
  return {
    page: rel(file),
    readsData,
    loading: /isLoading|isPending|Skeleton|Spinner|isFetching/.test(text),
    error: /isError|QueryErrorState|\berror\b/.test(text),
    empty: /EmptyState|length === 0|\.length \?|aucun|Aucun/.test(text),
  }
})

if (asJson) {
  console.log(JSON.stringify({ files: files.length, report, pageStates }, null, 2))
} else {
  console.log(`Fichiers analysés : ${files.length} (hors components/ui et tests)\n`)
  for (const [key, rule] of Object.entries(rules)) {
    const r = report[key]
    console.log(`${rule.label} : ${r.total} occurrence(s) dans ${r.files.length} fichier(s)`)
    if (showFiles) for (const [f, c] of r.files.sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`    ${c}\t${f}`)
  }
  const missing = pageStates.filter((p) => p.readsData && !(p.loading && p.error && p.empty))
  console.log(`\nPages : ${pageStates.length}, dont ${missing.length} sans les 3 états détectés`)
  for (const p of missing) console.log(`    ${p.page} : ${['loading', 'error', 'empty'].filter((k) => !p[k]).join(', ')} manquant(s)`)
}
