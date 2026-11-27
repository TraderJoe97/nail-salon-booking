import { NextRequest } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createSalonMcpServer } from "@/mcp/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function resolveMcpScope(req: NextRequest): "client" | "admin" {
  const expectedKey = process.env.MCP_ADMIN_API_KEY?.trim();
  if (!expectedKey) return "client";
  const authHeader = req.headers.get("authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const headerKey = req.headers.get("x-mcp-api-key")?.trim() ?? "";
  if (bearer === expectedKey || headerKey === expectedKey) {
    return "admin";
  }
  return "client";
}

async function handleMcpRequest(req: NextRequest): Promise<Response> {
  const scope = resolveMcpScope(req);
  const server = createSalonMcpServer(scope);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // Stateless mode ideal for Vercel Serverless
  });

  await server.connect(transport);
  return transport.handleRequest(req);
}

export async function POST(req: NextRequest) {
  return handleMcpRequest(req);
}

export async function GET(req: NextRequest) {
  return handleMcpRequest(req);
}

export async function DELETE(req: NextRequest) {
  return handleMcpRequest(req);
}
