// Récupérer et afficher les médias depuis l'API
async function fetchMedias() {
  const response = await fetch('/.netlify/functions/get-medias');
  const medias = await response.json();
  const mediasList = document.getElementById('medias-list');

  mediasList.innerHTML = medias.map(media =>
    `<div class="media">
      <h3><a href="${media.lien}" target="_blank">${media.titre}</a></h3>
      <p>${media.description}</p>
      <small>Source : ${media.source}</small>
    </div>`
  ).join('');
}

// Charger les médias au démarrage
fetchMedias();