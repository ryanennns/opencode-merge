import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"

export const MERGE_SKILL_PATH = fileURLToPath(new URL("../skills/merge/SKILL.md", import.meta.url))

export interface SkillDocument {
  readonly name: string
  readonly description: string
  readonly content: string
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

function unquote(value: string): string {
  const isQuoted = value.length >= 2 && (value.startsWith('"') || value.startsWith("'")) && value.endsWith(value[0]!)
  if (!isQuoted) {
    return value
  }

  return value.slice(1, -1)
}

function readFrontmatterFields(frontmatter: string): Map<string, string> {
  const fields = new Map<string, string>()

  for (const line of frontmatter.split(/\r?\n/)) {
    const separator = line.indexOf(":")
    if (separator === -1) {
      continue
    }

    const key = line.slice(0, separator).trim()
    const value = unquote(line.slice(separator + 1).trim())
    fields.set(key, value)
  }

  return fields
}

export function parseSkillDocument(markdown: string): SkillDocument {
  const match = FRONTMATTER.exec(markdown)
  if (!match) {
    throw new Error("The merge skill is missing its frontmatter.")
  }

  const fields = readFrontmatterFields(match[1]!)
  const name = fields.get("name")
  const description = fields.get("description")
  if (!name || !description) {
    throw new Error("The merge skill's frontmatter needs a name and a description.")
  }

  const content = markdown.slice(match[0].length).trim()

  return { name, description, content }
}

export async function readMergeSkill(path: string = MERGE_SKILL_PATH): Promise<SkillDocument> {
  const markdown = await readFile(path, "utf8")

  return parseSkillDocument(markdown)
}
