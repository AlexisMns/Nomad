// STUB DE TEST - à remplacer par le vrai serveur de l'équipe MCP
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import fs from 'node:fs';

const server = new McpServer({ name: 'nomad-mcp', version: '1.0.0' });
const data = () => JSON.parse(fs.readFileSync('data.json', 'utf8'));

server.registerTool('get_vitals', { description: "Signes vitaux actuels de l'explorateur" }, async () => ({
  content: [{ type: 'text', text: JSON.stringify(data().vitals) }],
}));

await server.connect(new StdioServerTransport());