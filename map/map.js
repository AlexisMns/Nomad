
// ============================================
// NOMAD - MODULE DE NAVIGATION CARTOGRAPHIQUE
// ============================================


// ============================================
// 1. CONFIGURATION GÉNÉRALE
// ============================================

// Rayons des dangers en mètres
const RAYON_TEMPETE = 800;
const RAYON_EBOULEMENT = 500;

// Niveau de zoom initial
const ZOOM_INITIAL = 13;

// Coordonnées géographiques fictives
const explorateur = [-24.73, 15.32];
const camp = [-24.75, 15.35];
const tempete = [-24.71, 15.34];
const eboulement = [-24.74, 15.31];

// Points de passage alternatifs
const pointPassageEst = [-24.73, 15.36];
const pointPassageOuest = [-24.73, 15.29];


// ============================================
// 2. INITIALISATION DE LA CARTE
// ============================================

const map = L.map("map").setView(
    explorateur,
    ZOOM_INITIAL
);

// Fond cartographique OpenStreetMap
L.tileLayer(
    "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    {
        attribution: "&copy; OpenStreetMap contributors"
    }
).addTo(map);


// ============================================
// 3. CRÉATION DES MARQUEURS
// ============================================

// Fonction générique de création d'un marqueur
function creerMarqueur(position, couleur, rayon, message) {

    return L.circleMarker(position, {
        color: couleur,
        fillColor: couleur,
        fillOpacity: 0.8,
        radius: rayon
    })
    .addTo(map)
    .bindPopup(message);
}

// Marqueur de l'explorateur
const marqueurExplorateur = creerMarqueur(
    explorateur,
    "blue",
    10,
    "Position fictive de l'explorateur"
);

// Marqueur du camp de base
creerMarqueur(
    camp,
    "green",
    12,
    "Camp de base NOMAD"
);


// ============================================
// 4. CRÉATION DES ZONES DANGEREUSES
// ============================================

// Fonction générique de création d'une zone
function creerZoneDanger(position, couleur, rayon, opacite, message) {

    return L.circle(position, {
        color: couleur,
        fillColor: couleur,
        fillOpacity: opacite,
        radius: rayon
    })
    .addTo(map)
    .bindPopup(message);
}

// Zone de tempête de sable
creerZoneDanger(
    tempete,
    "red",
    RAYON_TEMPETE,
    0.3,
    "Danger : tempête de sable"
);

// Zone d'éboulement
creerZoneDanger(
    eboulement,
    "orange",
    RAYON_EBOULEMENT,
    0.4,
    "Danger : risque d'éboulement"
);


// ============================================
// 5. AFFICHAGE DES INFORMATIONS
// ============================================

// Affichage générique d'une distance
function afficherDistance(destination, idElement, libelle) {

    const position = marqueurExplorateur.getLatLng();

    const distance = map.distance(position, destination) / 1000;

    const element = document.getElementById(idElement);

    if (idElement === "distanceCamp") {

        element.textContent = distance.toFixed(2) + " km";

    } else {

        element.textContent =
            libelle + " : " + distance.toFixed(2) + " km";
    }
}


// Affichage des coordonnées de l'explorateur
function afficherCoordonnees() {

    const position = marqueurExplorateur.getLatLng();

    document.getElementById("coordonnees").textContent =
        "Latitude : " + position.lat.toFixed(5) +
        " | Longitude : " + position.lng.toFixed(5);
}



function afficherEtat(element, message, danger) {

    element.textContent = message;

    element.classList.toggle("status-danger", danger);

    element.classList.toggle("status-safe", !danger);
}


// ============================================
// 6. DÉTECTION DES DANGERS
// ============================================


function detecterDanger(
    danger,
    rayon,
    idElement,
    messageDanger,
    messageSecurite
) {

    const position = marqueurExplorateur.getLatLng();

    const distance = map.distance(position, danger);

    const etat = document.getElementById(idElement);

    if (distance <= rayon) {

        afficherEtat(etat, messageDanger, true);

    } else {

        afficherEtat(etat, messageSecurite, false);
    }
}



// ============================================
// 7. ALGORITHME DE NAVIGATION
// ============================================

// Vérification d'un danger sur un segment
function trajetTraverseDanger(depart, arrivee, danger, rayon) {

    // Projection des coordonnées sans arrondi en pixels
    const pointDepart = map.project(depart, ZOOM_INITIAL);
    const pointArrivee = map.project(arrivee, ZOOM_INITIAL);
    const pointDanger = map.project(danger, ZOOM_INITIAL);

    // Recherche du point le plus proche du danger
    const pointProche = L.LineUtil.closestPointOnSegment(
        pointDanger,
        pointDepart,
        pointArrivee
    );

    // Conversion en coordonnées géographiques
    const coordonneesProches = map.unproject(
        pointProche,
        ZOOM_INITIAL
    );

    // Distance minimale entre le trajet et le danger
    const distance = map.distance(
        coordonneesProches,
        danger
    );

    return distance <= rayon;
}


// Vérification de l'ensemble des segments
function trajetEstValide(trajet) {

    for (let i = 0; i < trajet.length - 1; i++) {

        const depart = trajet[i];
        const arrivee = trajet[i + 1];

        // Vérification de la tempête
        if (
            trajetTraverseDanger(
                depart,
                arrivee,
                tempete,
                RAYON_TEMPETE
            )
        ) {
            return false;
        }

        // Vérification de l'éboulement
        if (
            trajetTraverseDanger(
                depart,
                arrivee,
                eboulement,
                RAYON_EBOULEMENT
            )
        ) {
            return false;
        }
    }

    return true;
}


// Calcul de la longueur totale d'un trajet en mètres
function calculerLongueurTrajet(trajet) {

    let distanceTotale = 0;

    for (let i = 0; i < trajet.length - 1; i++) {

        distanceTotale += map.distance(
            trajet[i],
            trajet[i + 1]
        );
    }

    return distanceTotale;
}


// Sélection du trajet valide le plus court
function choisirTrajet() {

    const position = marqueurExplorateur.getLatLng();

    // Liste des trajets candidats
    const trajets = [
        [position, camp],
        [position, pointPassageEst, camp],
        [position, pointPassageOuest, camp]
    ];

    let meilleurTrajet = [];
    let meilleureDistance = Infinity;

    for (const trajet of trajets) {

        if (trajetEstValide(trajet)) {

            const distance = calculerLongueurTrajet(trajet);

            if (distance < meilleureDistance) {

                meilleureDistance = distance;
                meilleurTrajet = trajet;
            }
        }
    }

    return meilleurTrajet;
}


// ============================================
// 8. AFFICHAGE DU TRAJET DE RETOUR
// ============================================

// Création d'une polyligne initialement vide
const cheminRetour = L.polyline([], {
    color: "blue",
    weight: 4,
    opacity: 0.8,
    dashArray: "10, 10"
}).addTo(map);


// Actualisation du trajet et de son état

function actualiserTrajet() {

    const trajet = choisirTrajet();

    cheminRetour.setLatLngs(trajet);

    const etat = document.getElementById("etatTrajet");

    const longueur = document.getElementById("longueurTrajet");

    if (trajet.length === 0) {

        afficherEtat(
            etat,
            "Aucun trajet valide disponible",
            true
        );

        longueur.textContent = "Indisponible";

        return;
    }

    afficherEtat(
        etat,
        "Trajet disponible",
        false
    );

    const distance = calculerLongueurTrajet(trajet) / 1000;

    longueur.textContent = distance.toFixed(2) + " km";
}



// ============================================
// DÉPLACEMENT DE L'EXPLORATEUR À LA SOURIS
// ============================================

map.on("click", function (event) {

    const latitude = event.latlng.lat;
    const longitude = event.latlng.lng;

    deplacerExplorateur(latitude, longitude);
});


// ============================================
// 9. ACTUALISATION GÉNÉRALE DE L'INTERFACE
// ============================================

function actualiserInterface() {

    afficherCoordonnees();

    afficherDistance(
        camp,
        "distanceCamp",
        "Distance du camp"
    );

    afficherDistance(
        tempete,
        "distanceTempete",
        "Distance de la tempête"
    );

    afficherDistance(
        eboulement,
        "distanceEboulement",
        "Distance de l'éboulement"
    );

    detecterDanger(
        tempete,
        RAYON_TEMPETE,
        "etatTempete",
        "DANGER : tempête de sable !",
        "Hors de la zone de tempête."
    );

    detecterDanger(
        eboulement,
        RAYON_EBOULEMENT,
        "etatEboulement",
        "DANGER : risque d'éboulement !",
        "Hors de la zone d'éboulement."
    );

    actualiserTrajet();
}


// ============================================
// 10. DÉPLACEMENT FICTIF DE L'EXPLORATEUR
// ============================================

function deplacerExplorateur(latitude, longitude) {

    const nouvellePosition = [latitude, longitude];

    // Déplacement du marqueur
    marqueurExplorateur.setLatLng(nouvellePosition);

    // Recentrage de la carte
    map.panTo(nouvellePosition);

    // Actualisation de toutes les informations
    actualiserInterface();
}


// ============================================
// 11. DÉMARRAGE DU MODULE NOMAD
// ============================================

actualiserInterface();
