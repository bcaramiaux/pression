// Récupérer et afficher les médias
async function fetchMedias() {
  const response = await fetch('/.netlify/functions/get-medias');
  const medias = await response.json();
  const mediasList = document.getElementById('medias-list');
  mediasList.innerHTML = medias.map(media =>
    `<div class="media">
      <h3>${media.titre}</h3>
      <p>${media.description}</p>
    </div>`
  ).join('');
}

// Ajouter un média
document.getElementById('add-media-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const titre = document.getElementById('titre').value;
  const description = document.getElementById('description').value;

  await fetch('/.netlify/functions/add-media', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ titre, description }),
  });

  document.getElementById('titre').value = '';
  document.getElementById('description').value = '';
  fetchMedias();
});

// Charger les médias au démarrage
fetchMedias();
