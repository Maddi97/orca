/**
 * Standing instructions every Orca agent gets so the Control Panel's agent board stays true.
 * The board is derived from what Orca already tracks (workspace links, pull request state and
 * whether an agent waits for an answer), so agents keep it current by keeping those links right.
 */
export const AGENT_BOARD_INSTRUCTIONS = `## Agent board (required)

The user tracks all agent work on Orca's Control Panel agent board (To do, In progress, Human, Staging, Done). The board is built from this workspace's links, so keep them current:

1. As soon as you know which ticket you work on, link it to this workspace before other work:
   - Jira: \`orca reference add <ISSUE-KEY> --worktree active\`
   - GitHub issue: \`orca worktree set --worktree active --issue <number>\`
   - Linear: \`orca worktree set --worktree active --linear-issue <identifier>\`
   If there is no ticket yet, say so and ask the user whether to create one.
2. Open every pull request as a draft (\`gh pr create --draft\`) and link it: \`orca worktree set --worktree active --pr <number>\`. Mark it ready (\`gh pr ready\`) only when the work is complete and checks pass. Draft and ready pull requests show in Staging; merged ones move to Done.
3. When you need a decision, an answer or approval from the user, stop and ask in this chat. A waiting agent shows in the Human column and the user opens this chat from there.
4. Do not work on a ticket that another workspace already has linked unless the user asks you to.`

/** Adds the agent board section after a chat's own instructions. */
export function withAgentBoardInstructions(text: string | null): string {
  return text ? `${text}\n\n${AGENT_BOARD_INSTRUCTIONS}` : AGENT_BOARD_INSTRUCTIONS
}
