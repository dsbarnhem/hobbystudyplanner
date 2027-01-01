/** Not everything fits: Levi helps to choose what to leave out. Opens the chat with his question in it. AI only runs when the student answers. */
export function useLeaveOut() {
  const { t } = useI18n()
  const { chatLog, assistantOpen } = usePlanner()

  function chooseWithLevi() {
    const text = t('ui.assistant.plan.leaveOutAsk')
    if (chatLog.value.at(-1)?.text !== text) chatLog.value.push({ role: 'assistant', text })
    assistantOpen.value = true
  }

  return { chooseWithLevi }
}
