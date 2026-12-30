import { resourceMetadata } from '../../mcp/oauth'

export default defineEventHandler((event) => resourceMetadata(getRequestURL(event).origin))
