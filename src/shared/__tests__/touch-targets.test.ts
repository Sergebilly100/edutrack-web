// @vitest-environment node
import { readFileSync } from "node:fs"
import path from "node:path"

import postcss from "postcss"
import tailwindcss from "tailwindcss"
import loadConfig from "tailwindcss/loadConfig"
import { describe, expect, it } from "vitest"

// jsdom ne calcule pas la mise en page : on vérifie le contrat CSS qui produit la zone tactile de 48 px.
const compile = async (classes: string) => {
  const config = loadConfig(path.resolve(process.cwd(), "tailwind.config.js"))
  const source = readFileSync(path.resolve(process.cwd(), "src/index.css"), "utf8")
  const result = await postcss([tailwindcss({ ...config, content: [{ raw: classes, extension: "html" }] })])
    .process(source, { from: undefined })
  return result.root
}

const declarations = (root: postcss.Root, selector: (value: string) => boolean) => {
  const found: Record<string, string> = {}
  root.walkRules((rule) => {
    if (selector(rule.selector)) rule.walkDecls((decl) => { found[decl.prop] = decl.value })
  })
  return found
}

describe("zones tactiles de 48 px", () => {
  it("publie la taille minimale demandée à côté de min-height et min-width", async () => {
    const root = await compile('<div class="min-h-12 min-h-[52px] min-w-12"></div>')

    expect(declarations(root, (s) => s === ".min-h-12")).toMatchObject({ "min-height": "3rem", "--declared-min-h": "3rem" })
    expect(declarations(root, (s) => s === ".min-h-\\[52px\\]")).toMatchObject({ "min-height": "52px", "--declared-min-h": "52px" })
    expect(declarations(root, (s) => s === ".min-w-12")).toMatchObject({ "min-width": "3rem", "--declared-min-w": "3rem" })
  })

  it("garde le dessin à 40 px au moins sans rabaisser un élément plus grand", async () => {
    const root = await compile("<div></div>")

    expect(declarations(root, (s) => s.startsWith("button:not("))["min-height"]).toBe("max(40px, var(--declared-min-h))")
  })

  it("étend la zone tactile à 48 px sans toucher à la position des éléments déjà placés", async () => {
    const root = await compile("<div></div>")
    const zone = declarations(root, (s) => s.startsWith(":where(") && s.endsWith("::after") && s.includes("a:is("))

    expect(zone).toMatchObject({ position: "absolute", width: "max(100%, min(48px, 100% + 10px))", height: "max(100%, 48px)" })
    // :where() : spécificité nulle, donc .absolute / .fixed / .sticky restent prioritaires.
    expect(declarations(root, (s) => s.startsWith(":where(") && !s.endsWith("::after") && s.includes('[role="tab"]') && s.includes("a:is(")))
      .toEqual({ position: "relative" })
  })
})
