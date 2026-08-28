const axios = require('axios');

exports.handler = async (event) => {
  try {
    const API_KEY = process.env.NEWSAPI_KEY; // Stocke ta clé API dans les variables d'environnement
    if (!API_KEY) {
      throw new Error("La clé API NewsAPI est manquante. Ajoute-la dans les variables d'environnement (NEWSAPI_KEY).");
    }

    // Récupère la date d'aujourd'hui au format YYYY-MM-DD
    const today = new Date();
    const todayISO = today.toISOString().split('T')[0]; // Ex: "2026-08-28"

    // Requête pour récupérer les articles de Le Monde et Libération publiés aujourd'hui
    const response = await axios.get(
      `https://newsapi.org/v2/everything?q=(lemonde.fr OR liberation.fr)&from=${todayISO}&to=${todayISO}&apiKey=${API_KEY}&language=fr&sortBy=publishedAt&pageSize=100`
    );

    if (!response.data.articles || response.data.articles.length === 0) {
      return {
        statusCode: 200,
        body: JSON.stringify({ message: "Aucun article trouvé pour aujourd'hui." }),
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        },
      };
    }

    // Formate les articles pour ton frontend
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
    console.error("Erreur avec NewsAPI :", error.message);
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: "Erreur lors de la récupération des articles",
        details: error.message,
        isNewsAPIError: error.response?.data?.message || null, // Message d'erreur de NewsAPI
      }),
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    };
  }
};