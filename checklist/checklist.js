
// Récupération de toutes les cases à cocher
const checkboxes = document.querySelectorAll(
    'input[type="checkbox"]'
);

// Récupération des éléments HTML
const progressBar = document.getElementById("progress-bar");
const progressText = document.getElementById("progress-text");
const resetBtn = document.getElementById("reset-btn");
const message = document.getElementById("message");


// Fonction permettant de calculer la progression
function updateProgress() {

    // Nombre total de cases
    const total = checkboxes.length;

    // Nombre de cases cochées
    const checked = document.querySelectorAll(
        'input[type="checkbox"]:checked'
    ).length;

    // Calcul du pourcentage
    const percentage = total > 0
        ? Math.round((checked / total) * 100)
        : 0;

    // Modification de la largeur de la barre
    progressBar.style.width = percentage + "%";

    // Actualisation du texte
    progressText.textContent =
        checked + " / " + total +
        " équipements préparés (" + percentage + " %)";

    // Affichage d'un message lorsque tout est coché
    if (percentage === 100) {

        message.textContent =
            "Bravo ! Tous les équipements sont cochés.";

    } else {

        message.textContent = "";

    }
}


// Fonction permettant de sauvegarder les cases
function saveChecklist() {

    checkboxes.forEach(function (checkbox) {

        // Sauvegarde de l'état de chaque case
        localStorage.setItem(
            "nomad-checklist-" + checkbox.id,
            checkbox.checked
        );

    });
}


// Fonction permettant de restaurer les cases
function loadChecklist() {

    checkboxes.forEach(function (checkbox) {

        // Récupération de l'état sauvegardé
        const saved = localStorage.getItem(
            "nomad-checklist-" + checkbox.id
        );

        // Restauration de l'état de la case
        checkbox.checked = saved === "true";

    });
}


// Détection des modifications des cases
checkboxes.forEach(function (checkbox) {

    checkbox.addEventListener("change", function () {

        updateProgress();
        saveChecklist();

    });

});


// Réinitialisation de la check-list
resetBtn.addEventListener("click", function () {

    checkboxes.forEach(function (checkbox) {

        // Décocher la case
        checkbox.checked = false;

        // Supprimer sa sauvegarde
        localStorage.removeItem(
            "nomad-checklist-" + checkbox.id
        );

    });

    // Remettre la progression à zéro
    updateProgress();

});


// Chargement des données au démarrage
loadChecklist();

// Actualisation de la progression au démarrage
updateProgress();
