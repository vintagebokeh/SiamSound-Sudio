import readline from "node:readline";

const TARGET_MCP_URL =
  process.env.SIAMSOUND_MCP_URL || "http://127.0.0.1:3000/mcp";
const API_TOKEN = process.env.SIAMSOUND_API_TOKEN || "";

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let parsed: { id?: unknown; method?: string } | null = null;
  try {
    parsed = JSON.parse(trimmed);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (API_TOKEN) {
      headers.Authorization = `Bearer ${API_TOKEN}`;
    }

    const resp = await fetch(TARGET_MCP_URL, {
      method: "POST",
      headers,
      body: trimmed,
    });

    if (resp.status === 204) return;
    const text = await resp.text();
    if (text.trim()) {
      process.stdout.write(text.trim() + "\n");
    }
  } catch (err) {
    if (parsed && parsed.id !== undefined) {
      const errorPayload = {
        jsonrpc: "2.0",
        id: parsed.id,
        error: {
          code: -32000,
          message: err instanceof Error ? err.message : String(err),
        },
      };
      process.stdout.write(JSON.stringify(errorPayload) + "\n");
    }
  }
});
