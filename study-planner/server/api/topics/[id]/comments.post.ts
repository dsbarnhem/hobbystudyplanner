import { z } from 'zod'
import { errorStatus } from '#shared/utils/changes'
import { MAX_COMMENT_CHARS } from '#shared/utils/comments'
import { SocialService } from '../../../services'

const bodySchema = z.object({ body: z.string().trim().min(1).max(MAX_COMMENT_CHARS), parentId: z.number().int().positive().optional() }).strict()

export default defineApiHandler(async (event) => {
  const input = await parseBody(event, bodySchema)
  const res = await SocialService.addComment(requireProfileId(event), parseId(event), input)
  if (!res.ok) return fail(event, errorStatus(res.error), res.error)
  return ok(res.data)
})
