// =====================================================
//  SERVEUR MCP NOMAD (version de test)
//  À remplacer par le vrai serveur de l'équipe MCP.
//  Contrat : stdio, lit data.json à la racine, expose des outils.
// =====================================================
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import fs from 'node:fs';

const server = new McpServer({ name: 'nomad-mcp', version: '1.0.0' });
const data = () => JSON.parse(fs.readFileSync('data.json', 'utf8'));
const texte = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj) }] });

server.registerTool(
    'get_vitals',
    { description: "Signes vitaux du corps de l'explorateur : rythme cardiaque, SpO2, température, tension, respiration, hydratation, fatigue, température de chaque membre, avec les seuils normaux. NE contient PAS le matériel." },
    async () => {
        const d = data();
        return texte({ vitals: d.vitals, membres: d.membres, seuils: d.seuils });
    }
);

server.registerTool(
    'get_equipment',
    { description: "État du MATÉRIEL et des réserves : eau, électrolytes, rations, crème solaire, batteries (tablette, combinaison), panneau solaire, balise GPS, trousse de secours, tente. Chaque objet a son niveau, son maximum et son seuil d'alerte. À utiliser pour toute question sur le matériel, l'équipement, les réserves ou les batteries." },
    async () => texte(data().equipment)
);

server.registerTool(
    'get_weather',
    { description: "Météo et environnement actuels : ciel, température, ressenti, vent, rafales, visibilité, pression, indice UV." },
    async () => texte(data().environnement)
);

server.registerTool(
    'get_trips',
    { description: "Étapes du voyage (départ, arrivée, distance, statut, progression) et position actuelle de l'explorateur. À utiliser pour les questions d'itinéraire, de distance ou pour savoir s'il peut continuer." },
    async () => {
        const d = data();
        return texte({ position: d.explorateur?.position, etapes: d.trips });
    }
);

server.registerTool(
    'get_explorer',
    { description: "Fiche de l'explorateur : identité, âge, groupe sanguin, allergies, mission en cours et jour de mission." },
    async () => texte(data().explorateur)
);

await server.connect(new StdioServerTransport());