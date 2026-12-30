import { loginServerMetadata } from '../../mcp/oauth'

export default defineEventHandler((event) => loginServerMetadata(getRequestURL(event).origin))
