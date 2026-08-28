async function fetchMedias() {
  try {
    const response = await fetch('/.netlify/functions/get-rss');
    if (!response.ok) {
      throw new Error(`Erreur HTTP : ${response.status}`);
    }
    const data = await response.json(); // On renomme en "data" pour éviter la confusion

    // Vérifie si la réponse est un tableau (articles) ou un objet avec un message
    if (Array.isArray(data)) {
      displayMedias(data); // Si c'est un tableau, on l'affiche
    } else if (data.message) {
      // Si c'est un objet avec un message (ex: { message: "Aucun article..." })
      document.getElementById('medias-list').innerHTML = `<p>${data.message}</p>`;
    } else {
      // Cas inattendu
      document.getElementById('medias-list').innerHTML =
        `<p style="color: red;">Erreur : Format de réponse inattendu.</p>`;
    }
  } catch (error) {
    console.error("Erreur :", error);
    document.getElementById('medias-list').innerHTML =
      `<p style="color: red;">Erreur : ${error.message}</p>`;
  }
}

function displayMedias(medias) {
  const mediasList = document.getElementById('medias-list');
  if (medias.length === 0) {
    mediasList.innerHTML = `<p>Aucun article trouvé pour aujourd'hui.</p>`;
    return;
  }

  // Formate la date en français
  const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  mediasList.innerHTML = medias
    .map(
      (media) => {
        const date = new Date(media.date);
        const formattedDate = dateFormatter.format(date);

        return `
        <div class="media">
          <h3><a href="${media.lien}" target="_blank" rel="noopener noreferrer">${media.titre}</a></h3>
          <p>${media.description}</p>
          <small class="source">Source : ${media.source} | Publié le : ${formattedDate}</small>
        </div>
      `;
      }
    )
    .join('');
}

// Charger les médias au démarrage
document.addEventListener('DOMContentLoaded', fetchMedias);