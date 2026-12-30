import { homeChoiceSchema, saveHomeChoice } from '../../utils/easy-home'

/** Easy home: writes down what the student chose, for the trial. Changes nothing in the plan. */
export default defineApiHandler(async (event) => {
  const { today, ...choice } = await parseBody(event, homeChoiceSchema.extend({ today: isoDateSchema }))
  return (await saveHomeChoice(requireProfileId(event), today, choice)) ? ok({ saved: true }) : fail(event, 404, 'not_found')
})
