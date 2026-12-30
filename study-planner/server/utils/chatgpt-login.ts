import type { H3Event } from 'h3'
import { loginRequestSchema, resourceOf, type LoginRequest } from '../mcp/oauth'
import { ApiError } from './api'

/** Checks what ChatGPT asked for in the address of the connect page, before the student sees anything or is sent anywhere. */
export function checkLoginRequest(event: H3Event, raw: unknown): { request: LoginRequest; origin: string } {
  const { origin } = getRequestURL(event)
  const parsed = loginRequestSchema.safeParse(raw)
  if (!parsed.success || parsed.data.resource !== resourceOf(origin)) throw new ApiError(400, 'connect_invalid')
  return { request: parsed.data, origin }
}
