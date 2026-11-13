#!/usr/bin/env node
// Audit F-T11-02 : budget du chargement initial, mesuré sur ce que dist/index.html charge
// réellement (script d'entrée + modulepreload + CSS), compressé comme en production (gzip 6).
// Échoue si le budget est dépassé ou si un paquet réservé à certains écrans est préchargé.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

const dist = path.resolve(process.argv[2] ?? 'dist')
const BUDGET_KIB = Number(process.env.INITIAL_BUNDLE_BUDGET_KIB ?? 260)
const LAZY_ONLY = [/chart-vendor/, /qr-vendor/]

const html = readFileSync(path.join(dist, 'index.html'), 'utf8')
const files = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1])
let total = 0
for (const file of files) total += gzipSync(readFileSync(path.join(dist, file)), { level: 6 }).length
const kib = Math.round(total / 1024)
const eager = files.filter((file) => LAZY_ONLY.some((pattern) => pattern.test(file)))

console.log(`Chargement initial : ${files.length} fichiers, ${kib} Kio gzip (budget ${BUDGET_KIB} Kio)`)
if (eager.length > 0) console.error(`Préchargés à tort : ${eager.join(', ')}`)
if (kib > BUDGET_KIB) console.error('Budget dépassé')
process.exit(eager.length > 0 || kib > BUDGET_KIB ? 1 : 0)
