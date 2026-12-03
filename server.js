//console.log('ça tourne');
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';

const types = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};
const server = http.createServer((req, res) => {
    // Set the response HTTP header with HTTP status and Content type
    //res.writeHead(200, { 'Content-Type': 'text/html' });
    // Send the response body 
    //res.end(contenu);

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