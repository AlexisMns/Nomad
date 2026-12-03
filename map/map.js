// ============================================
// NOMAD - Module de navigation cartographique
// ============================================




// 1. INITIALISATION DE LA CARTE


// Création de la carte dans le conteneur HTML "map"
// Centrage sur le désert du Namib avec un zoom de 13
const map = L.map('map').setView([-24.73, 15.32], 13);

// Ajout du fond cartographique OpenStreetMap
// Les paramètres z, x et y identifient les tuiles
// nécessaires à l'affichage de la carte
L.tileLayer(
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
        attribution: '&copy; OpenStreetMap contributors'
    }
).addTo(map);



// 2. COORDONNÉES GÉOGRAPHIQUES


// Position simulée de l'explorateur
// Format : [latitude, longitude]
const explorateur = [-24.73, 15.32];

// Position simulée du camp de base
const camp = [-24.75, 15.35];

// Position simulée de la tempête de sable
const tempete = [-24.71, 15.34];

// Position simulée du risque d'éboulement
const eboulement = [-24.74, 15.31];



// 3. MARQUEUR DE L'EXPLORATEUR


// Création et stockage du marqueur de l'explorateur
const marqueurExplorateur = L.circleMarker(explorateur, {
    color: "blue",
    fillColor: "blue",
    fillOpacity: 0.8,
    radius: 10
})
.addTo(map)
.bindPopup("Position de l'explorateur");


// 4. MARQUEUR DU CAMP DE BASE


// Création d'un marqueur circulaire vert
L.circleMarker(camp, {
    color: "green",
    fillColor: "green",
    fillOpacity: 0.8,
    radius: 12          // Rayon en pixels
})
.addTo(map)
.bindPopup("Camp de base NOMAD");



// 5. ZONE DANGEREUSE : TEMPÊTE DE SABLE


// Création d'une zone géographique rouge
// représentant une tempête de sable simulée
L.circle(tempete, {
    color: "red",
    fillColor: "red",
    fillOpacity: 0.3,
    radius: 800         // Rayon en mètres
})
.addTo(map)
.bindPopup("Danger : tempête de sable");



// 6. ZONE DANGEREUSE : ÉBOULEMENT


// Création d'une zone géographique orange
// représentant un risque d'éboulement simulé
L.circle(eboulement, {
    color: "orange",
    fillColor: "orange",
    fillOpacity: 0.4,
    radius: 500         // Rayon en mètres
})
.addTo(map)
.bindPopup("Danger : risque d'éboulement");



// 7. CALCUL DE LA DISTANCE ENTRE L'EXPLORATEUR ET LA TEMPÊTE DE SABLE

const distanceTempete = map.distance(marqueurExplorateur.getLatLng(), tempete);

const distanceTempeteKm = distanceTempete / 1000;

console.log("Distance de la tempête : " + distanceTempeteKm.toFixed(2) + " km");

// 8. CALCUL DE LA DISTANCE ENTRE L'EXPLORATEUR ET LE CAMP DE BASE

// Calcul de la distance jusqu'au camp
const distanceCamp = map.distance(marqueurExplorateur.getLatLng(), camp);

// Conversion en kilomètres
const distanceCampKm = distanceCamp / 1000;

// Affichage dans la console
console.log("Distance du camp : " + distanceCampKm.toFixed(2) + " km");


// 9. DÉTECTION DE L'ÉBOULEMENT

// Calcul de la distance
const distanceEboulement = map.distance(marqueurExplorateur.getLatLng(), eboulement);

// Rayon de la zone dangereuse
const rayonEboulement = 500;

// Détection du danger
if (distanceEboulement <= rayonEboulement) {
    alert("DANGER : risque d'éboulement !");
} else {
    console.log("Hors de la zone d'éboulement.");
}



// 11. NAVIGATION VERS LE CAMP DE BASE

// Création de la ligne entre l'explorateur et le camp
const cheminRetour = L.polyline([marqueurExplorateur.getLatLng(), camp], {
    color: "blue",
    weight: 4,
    opacity: 0.8,
    dashArray: "10, 10"
}).addTo(map);


// 1. NAVIGATION VERS LE DANGER

// Création de la ligne vers le danger
const cheminDanger = L.polyline([marqueurExplorateur.getLatLng(), tempete], {
    color: "red",
    weight: 4,
    opacity: 0.8,
    dashArray: "5, 10"
}).addTo(map);


// 10. SUIVI GPS EN TEMPS RÉEL

navigator.geolocation.watchPosition(function(position) {

    // Récupération des coordonnées GPS
    const latitude = position.coords.latitude;
    const longitude = position.coords.longitude;

    // Création de la nouvelle position
    const nouvellePosition = [latitude, longitude];

    // Actualisation du marqueur
    marqueurExplorateur.setLatLng(nouvellePosition);

    // Centrage de la carte sur l'explorateur
    map.panTo(nouvellePosition);

    // Actualisation du chemin vers le camp
    cheminRetour.setLatLngs([nouvellePosition, camp]);

}, function(erreur) {

    // Gestion des erreurs de géolocalisation
    console.log("Erreur GPS :", erreur.message);

});

