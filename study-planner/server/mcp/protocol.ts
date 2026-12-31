// The part of the Model Context Protocol that ChatGPT needs: JSON-RPC over plain HTTP POST, without sessions or streaming.
// Knows nothing about the planner; the tools are passed in.

const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26']

export interface McpToolInfo {
  name: string
  title: string
  description: string
  inputSchema: Record<string, unknown>
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean }
}

export interface McpServer {
  name: string
  instructions: string
  tools: McpToolInfo[]
  /** Runs one tool. `result.ok === false` is a problem the model can read and explain. */
  call: (name: string, args: unknown) => Promise<Record<string, unknown>>
}

type RpcId = string | number
export type RpcResponse = { jsonrpc: '2.0'; id: RpcId | null } & ({ result: unknown } | { error: { code: number; message: string } })

const rpcError = (id: RpcId | null, code: number, message: string): RpcResponse => ({ jsonrpc: '2.0', id, error: { code, message } })

/** Answers one message. Null for a notification: it gets no answer (HTTP 202). */
export async function handleRpc(message: unknown, server: McpServer): Promise<RpcResponse | null> {
  if (!message || typeof message !== 'object' || Array.isArray(message)) return rpcError(null, -32600, 'Invalid request')
  const { jsonrpc, id, method, params } = message as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: Record<string, unknown> }
  if (jsonrpc !== '2.0' || typeof method !== 'string') return rpcError(null, -32600, 'Invalid request')
  if (id === undefined) return null
  if (typeof id !== 'string' && typeof id !== 'number') return rpcError(null, -32600, 'Invalid request')

  const reply = (result: unknown): RpcResponse => ({ jsonrpc: '2.0', id, result })
  switch (method) {
    case 'initialize': {
      const asked = params?.protocolVersion
      return reply({
        protocolVersion: PROTOCOL_VERSIONS.find((v) => v === asked) ?? PROTOCOL_VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: server.name, version: '0.1.0' },
        instructions: server.instructions
      })
    }
    case 'ping':
      return reply({})
    case 'tools/list':
      return reply({ tools: server.tools })
    case 'tools/call': {
      const name = params?.name
      if (typeof name !== 'string' || !server.tools.some((t) => t.name === name)) return rpcError(id, -32602, 'Unknown tool')
      const result = await server.call(name, params?.arguments ?? {})
      return reply({ content: [{ type: 'text', text: JSON.stringify(result) }], isError: result.ok === false })
    }
    default:
      return rpcError(id, -32601, 'Method not found')
  }
}
