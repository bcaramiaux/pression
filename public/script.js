async function fetchMedias() {
  try {
    const response = await fetch('/.netlify/functions/get-medias');
    if (!response.ok) {
      throw new Error(`Erreur HTTP : ${response.status}`);
    }
    const medias = await response.json();
    displayMedias(medias);
  } catch (error) {
    console.error("Erreur lors de la récupération des médias :", error);
    document.getElementById('medias-list').innerHTML =
      `<p style="color: red;">Erreur : Impossible de charger les articles. Veuillez réessayer plus tard.</p>`;
  }
}

function displayMedias(medias) {
  const mediasList = document.getElementById('medias-list');
  if (medias.length === 0) {
    mediasList.innerHTML = `<p>Aucun article trouvé pour aujourd'hui.</p>`;
    return;
  }

  // Formate la date en français (ex: 28/08/2026)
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