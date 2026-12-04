//console.log('ça tourne');
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import OpenAI from 'openai';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const ia = new OpenAI({
    apiKey: process.env.GEMINI_API_KEY,
    baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    maxRetries: 0,     // pas de réessai caché : on passe tout de suite au modèle suivant
    timeout: 30000,    // abandonne au bout de 30 secondes au lieu de 10 minutes
});

// On lance le serveur MCP de tes collègues et on récupère ses outils
const mcp = new Client({ name: 'nomad-back', version: '1.0.0' });
await mcp.connect(new StdioClientTransport({ command: 'node', args: ['mcp/mcp-server.js'] }));
const { tools } = await mcp.listTools();
const outils = tools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.inputSchema },
}));
console.log('Outils MCP :', outils.map((t) => t.function.name));

const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};
const server = http.createServer(async (req, res) => {
    // Set the response HTTP header with HTTP status and Content type
    //res.writeHead(200, { 'Content-Type': 'text/html' });
    // Send the response body 
    //res.end(contenu);


    /* Route API */
    if (req.url === '/api/data') {
        const data = JSON.parse(fs.readFileSync('data.json', 'utf8'));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data));
        return;
    }
    if (req.url === '/api/equipment') {
        const texte = fs.readFileSync('data.json', 'utf8');   // 1. lire le fichier (texte)
        const data = JSON.parse(texte);                       // 2. texte vers objet JS
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data.equipment));              // 3. objet vers texte, on n'envoie que le matériel
        return;       
    }
        if (req.url === '/api/trips') {
        const data = JSON.parse(fs.readFileSync('data.json', 'utf8'));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data.trips));
        return;
    }

    if (req.url === '/api/vitals') {
        const data = JSON.parse(fs.readFileSync('data.json', 'utf8'));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(data.vitals));
        return;
    }
        if (req.url === '/api/chat' && req.method === 'POST') {
                try {
            // 1. lire ce que le front envoie : { messages: [...] }
            let body = '';
            for await (const morceau of req) body += morceau;
            const messages = [
                { role: 'system', content: "Tu es l'assistant de bord d'un explorateur dans le désert du Namib. Utilise TOUJOURS l'outil qui correspond à la question (matériel → get_equipment, santé → get_vitals, météo → get_weather, itinéraire → get_trips), et plusieurs outils si la question le demande. Signale ce qui est proche d'un seuil d'alerte. Réponds court, en français." },
                ...JSON.parse(body).messages,
            ];

            // 2. boucle : l'IA peut demander des outils avant de répondre
            while (true) {
                const modeles = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.7-flash'];
                let reponse;
                for (const modele of modeles) {
                    try {
                        reponse = await ia.chat.completions.create({
                        model: modele,
                        messages,
                        reasoning_effort: 'low',
                        ...(outils.length > 0 ? { tools: outils } : {}),
                    });
                        break; // ça a marché → on sort de la boucle
                    } catch (err) {
                        if (err.status && err.status !== 503 && err.status !== 429) throw err;
                        console.warn(`⚠️ ${modele} surchargé, on essaie le suivant`);
                    }
                }
                if (!reponse) throw new Error('Tous les modèles sont surchargés');
                const msg = reponse.choices[0].message;
                messages.push(msg);

                // l'IA a fini → on renvoie sa réponse au front
                if (!msg.tool_calls || msg.tool_calls.length === 0) {
                    res.writeHead(200, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ reply: msg.content }));
                    return;
                }

                // l'IA veut des outils → on les appelle via le MCP
                for (const appel of msg.tool_calls) {
                    const args = JSON.parse(appel.function.arguments || '{}');
                    const r = await mcp.callTool({ name: appel.function.name, arguments: args });
                    const texte = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
                    messages.push({ role: 'tool', tool_call_id: appel.id, content: texte });
                }
            }
        } catch (err) {
            console.error(err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Erreur serveur' }));
        }
        return; 
    }

    /*     ---     */
    let url = req.url;
    if (url === '/') {
        url = '/index.html';
    }
    const chemin = path.join('public', url); // public/style.css
    //on empche de sortir de public
    if (!chemin.startsWith(path.join('public' + path.sep))) {
        res.writeHead(403, { 'Content-Type': 'text/html' });
        res.end('<h1>403 Interdit</h1>');
        return;
    }
    const ext = path.extname(chemin); // .css
    // page d'accueil demandé
    try {
        const fichier = fs.readFileSync(chemin);
        res.writeHead(200, { 'Content-Type': types[ext] || 'text/plain' });
        res.end(fichier);
    // autre = introuvable
    } catch (err) {
        res.writeHead(404, { 'Content-Type': 'text/html' });
        res.end('<h1>404 Not Found</h1>');
    }
});
server.listen(3000, () => {
  console.log('le serveur tourne sur http://localhost:3000/');
});