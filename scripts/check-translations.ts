/**
 * Finds interface texts that are missing from a language file, so no screen shows English by accident.
 * It reads every t('...'), T('...') and tr('...') in src/ and checks each of the 14 language files.
 * Run it with `bun run check:i18n`. It fails when anything is missing.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const LANGS = ['pt', 'es', 'zh', 'fr', 'it', 'el', 'tr', 'vi', 'ko', 'hi', 'ar', 'bn', 'ur', 'sw']

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      if (name !== 'translations') walk(path, out)
    } else if (/\.(ts|tsx)$/.test(name) && !name.startsWith('marketAbi')) out.push(path)
  }
  return out
}

const keys = new Set<string>()
const patterns = [/\b(?:tr|T|t)\(\s*'((?:[^'\\]|\\.)*)'/g, /\b(?:tr|T|t)\(\s*"((?:[^"\\]|\\.)*)"\s*[,)]/g]
for (const file of walk('src')) {
  const source = readFileSync(file, 'utf8')
  for (const re of patterns) for (const m of source.matchAll(re)) keys.add(m[1].replace(/\\'/g, "'"))
}

let missing = 0
for (const lang of LANGS) {
  const table = readFileSync(`src/lib/translations/${lang}.ts`, 'utf8')
  const lost = [...keys].filter((k) => /[A-Za-z]{3}/.test(k) && !table.includes(`${JSON.stringify(k)}:`))
  if (lost.length > 0) {
    missing += lost.length
    console.error(`${lang}: ${lost.length} missing`)
    for (const k of lost.slice(0, 10)) console.error(`  - ${k.slice(0, 100)}`)
  }
}
if (missing > 0) process.exit(1)
console.log(`translations OK (${keys.size} texts, ${LANGS.length} languages)`)
