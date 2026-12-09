import { Plugin, Skill } from "@opencode/plugin"
import { buildMergeObjective, normalizeTargets } from "./objective.ts"
import { MERGE_SKILL_PATH, readMergeSkill } from "./skill.ts"

type Ctx = Parameters<Plugin.Plugin["setup"]>[0]

const MERGE_DESCRIPTION = "queue a /goalq goal to watch PRs and merge each one once every check passes [PR numbers or URLs]"

async function isGoalqAvailable(ctx: Ctx): Promise<boolean> {
  const commands = await ctx.command.list()

  return commands.data.some((command) => command.name === "goalq")
}

async function registerMergeSkill(ctx: Ctx, skillPath: string): Promise<void> {
  const skill = await readMergeSkill(skillPath)

  await ctx.skill.transform((editor) => {
    editor.add({
      id: Skill.ID.make(skill.name),
      name: Skill.Name.make(skill.name),
      description: skill.description,
      path: Skill.Info.fields.path.make(skillPath),
      content: skill.content,
    })
  })
}

async function registerMergeCommand(ctx: Ctx): Promise<void> {
  await ctx.command.transform((editor) => {
    editor.add({
      name: "merge",
      description: MERGE_DESCRIPTION,
      execute: async ({ sessionID, prompt }) => {
        if (!(await isGoalqAvailable(ctx))) {
          throw new Error("/merge needs the goalq plugin's /goalq command, which is not loaded here.")
        }

        const requestedTargets = normalizeTargets(prompt.text)
        const objective = buildMergeObjective(requestedTargets)

        await ctx.session.command({ sessionID, name: "goalq", text: objective })
      },
    })
  })
}

export async function setupMerge(ctx: Ctx, skillPath: string = MERGE_SKILL_PATH): Promise<void> {
  await registerMergeSkill(ctx, skillPath)

  await registerMergeCommand(ctx)
}

export default Plugin.define({
  id: "merge",
  async setup(ctx) {
    await setupMerge(ctx)
  },
})
