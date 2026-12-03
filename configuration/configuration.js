
// Clé utilisée pour sauvegarder les paramètres
const STORAGE_KEY = "nomad-config";


// Récupération des éléments HTML
const form = document.getElementById("config-form");
const username = document.getElementById("username");
const emergencyContact = document.getElementById("emergency-contact");
const darkMode = document.getElementById("dark-mode");
const language = document.getElementById("language");
const units = document.getElementById("units");
const gps = document.getElementById("gps");
const alerts = document.getElementById("alerts");
const resetBtn = document.getElementById("reset-btn");
const message = document.getElementById("message");


// Paramètres par défaut de NOMAD
const defaultConfig = {
    username: "",
    emergencyContact: "",
    darkMode: true,
    language: "fr",
    units: "km",
    gps: true,
    alerts: true
};


// Fonction permettant de modifier le thème
function applyTheme(isDarkMode) {

    if (isDarkMode) {

        // Activer le thème sombre
        document.body.classList.remove("light-mode");

    } else {

        // Activer le thème clair
        document.body.classList.add("light-mode");

    }
}


// Fonction permettant de récupérer les paramètres du formulaire
function getConfig() {

    return {
        username: username.value.trim(),
        emergencyContact: emergencyContact.value.trim(),
        darkMode: darkMode.checked,
        language: language.value,
        units: units.value,
        gps: gps.checked,
        alerts: alerts.checked
    };

}


// Fonction permettant de remplir le formulaire
function applyConfig(config) {

    username.value = config.username;
    emergencyContact.value = config.emergencyContact;
    darkMode.checked = config.darkMode;
    language.value = config.language;
    units.value = config.units;
    gps.checked = config.gps;
    alerts.checked = config.alerts;

    // Application du thème sélectionné
    applyTheme(config.darkMode);

}


// Fonction permettant de sauvegarder les paramètres
function saveConfig() {

    // Récupération des paramètres actuels
    const config = getConfig();

    try {

        // Conversion de l'objet JavaScript en JSON
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(config)
        );

        // Message de confirmation
        message.textContent =
            "Paramètres enregistrés avec succès !";

    } catch (error) {

        message.textContent =
            "Impossible de sauvegarder les paramètres.";

        console.error(error);

    }
}


// Fonction permettant de charger les paramètres
function loadConfig() {

    try {

        // Récupération des données sauvegardées
        const savedConfig = localStorage.getItem(STORAGE_KEY);

        if (savedConfig) {

            // Conversion du JSON en objet JavaScript
            const config = JSON.parse(savedConfig);

            // Fusion avec les paramètres par défaut
            applyConfig({
                ...defaultConfig,
                ...config
            });

        } else {

            // Aucun paramètre sauvegardé
            applyConfig(defaultConfig);

        }

    } catch (error) {

        // En cas d'erreur, utiliser les paramètres par défaut
        applyConfig(defaultConfig);

        console.error(error);

    }
}


// Détection du changement de thème
darkMode.addEventListener("change", function () {

    // Modification immédiate de l'apparence
    applyTheme(darkMode.checked);

});


// Détection des modifications du formulaire
form.addEventListener("input", function () {

    // Effacer l'ancien message de confirmation
    message.textContent = "";

});


// Détection de la validation du formulaire
form.addEventListener("submit", function (event) {

    // Empêcher le rechargement de la page
    event.preventDefault();

    // Sauvegarder les paramètres
    saveConfig();

});


// Réinitialisation des paramètres
resetBtn.addEventListener("click", function () {

    // Demander une confirmation à l'utilisateur
    const confirmation = confirm(
        "Veux-tu réinitialiser tous les paramètres ?"
    );

    if (confirmation) {

        try {

            // Supprimer les paramètres sauvegardés
            localStorage.removeItem(STORAGE_KEY);

            // Restaurer les paramètres par défaut
            applyConfig(defaultConfig);

            message.textContent =
                "Paramètres réinitialisés avec succès !";

        } catch (error) {

            message.textContent =
                "Impossible de réinitialiser les paramètres.";

            console.error(error);

        }
    }

});


// Chargement des paramètres au démarrage
loadConfig();
