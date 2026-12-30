/** The AI jobs in the app, by `feature` in the AI log. For the admin pages. */
export const AI_AGENTS: Record<string, { name: string; goal: string; trigger: string; for: 'Student' | 'You'; /** Works with Levi's instructions, which the admin can edit. */ levi?: true }> = {
  chat: { name: 'Levi chat', goal: 'Answers questions and proposes plans.', trigger: 'The student asks', for: 'Student', levi: true },
  plan_explanation: { name: 'Plan explained', goal: "Explains the options of the student's own change.", trigger: 'A plan opens', for: 'Student', levi: true },
  checkin: { name: 'Daily check-in', goal: 'Speaks up when an exam needs attention.', trigger: 'First visit of the day, only with a reason', for: 'Student', levi: true },
  note_buttons: { name: 'Note buttons', goal: 'Helps with one study note.', trigger: 'The student presses a button', for: 'Student' },
  revision_summary: { name: 'Revision summary', goal: 'Sums up the topic notes before a test.', trigger: 'A revision task opens', for: 'Student' },
  daily_review: { name: 'Levi report', goal: 'Reads the chats and says what could be better.', trigger: 'Once a day after chats, or by hand', for: 'You' }
}

export const agentName = (feature: string) => AI_AGENTS[feature]?.name ?? feature

export const usd = (n: number) => `$${n.toFixed(n < 0.1 ? 4 : 2)}`
export const num = (n: number) => n.toLocaleString('en-GB')
export const seconds = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`)
