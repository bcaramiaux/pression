const axios = require('axios');

exports.handler = async (event) => {
  try {
    const API_KEY = 'TA_CLE_API_NEWSAPI'; // Remplace par ta clé
    const today = new Date().toISOString().split('T')[0]; // Format YYYY-MM-DD

    // Récupère les articles de Le Monde et Libération
    const response = await axios.get(
      `https://newsapi.org/v2/everything?q=(lemonde.fr OR liberation.fr)&from=${today}&to=${today}&apiKey=${API_KEY}&language=fr&sortBy=publishedAt`
    );

    const medias = response.data.articles.map((article) => ({
      titre: article.title || "Titre inconnu",
      description: article.description || "Aucune description disponible",
      lien: article.url || "#",
      source: article.source.name || "Source inconnue",
      date: article.publishedAt || new Date().toISOString(),
    }));

    return {
      statusCode: 200,
      body: JSON.stringify(medias),
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    };
  } catch (error) {
    console.error("Erreur avec NewsAPI :", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: "Erreur lors de la récupération des articles",
        details: error.message,
      }),
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    };
  }
};