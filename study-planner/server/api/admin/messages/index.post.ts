import { z } from 'zod'
import { MAX_PARENT_MESSAGE_CHARS } from '#shared/utils/social-news'
import { sendParentMessage } from '../../../utils/parent-messages'

/** `profileId` null = every student. */
const bodySchema = z.object({ profileId: z.number().int().positive().nullable(), body: z.string().trim().min(1).max(MAX_PARENT_MESSAGE_CHARS) }).strict()

export default defineAdminHandler(async (event) => {
  const { profileId, body } = await parseBody(event, bodySchema)
  const sent = await sendParentMessage(profileId, body)
  return sent ? ok({ sent }) : fail(event, 404, 'not_found')
})
