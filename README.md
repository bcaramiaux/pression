# pression

Revue de presse : récupère les titres des flux RSS de ~40 médias francophones et les affiche sur la période choisie (Aujourd'hui, Hier, 7/30/90 derniers jours ou dates personnalisées).

- `lib/feeds.js` : la liste des médias. Pour en ajouter un, ajoutez une ligne `{ source, url, categorie }`.
- `functions/get-rss.js` : `GET /api/get-rss?from=<ISO>&to=<ISO>&sources=Le Monde,RFI`.
- `functions/get-topics.js` : `GET /api/get-topics?from=<ISO>&to=<ISO>` — synthèse des sujets de la période, affichée sur la page `sujets.html`. Les sujets sont calculés dans `lib/topics.js` à partir des mots-clés que plusieurs médias partagent dans leurs titres (aucune API externe).
- `functions/get-llm-topics.js` : `GET /api/get-llm-topics?day=AAAA-MM-JJ` — résumés des sujets du jour écrits par un modèle de langue, affichés sur la page `resumes.html`.
- `scripts/llm-topics.js` + `.github/workflows/llm-topics.yml` : chaque matin, une GitHub Action installe Ollama avec un petit modèle libre (`qwen2.5:3b` par défaut, variable `OLLAMA_MODEL`), reprend les sujets par mots-clés des dernières 24 h et demande au modèle un nom et une synthèse de 2 à 3 phrases pour chacun. Un second appel décrit ensuite, pour chaque média qui a au moins deux articles sur le sujet, l'angle qu'il choisit (champ `angles`), et résume en une phrase ce qui distingue ces médias (champ `divergence`). Le résultat est vérifié puis enregistré dans la collection MongoDB `llm_topics`. Il faut le secret `MONGODB_URI` dans les réglages Actions du dépôt. Lancement manuel : onglet Actions > « Résumés des sujets (LLM) » > Run workflow.
- `functions/scrape-scheduled.js` : fonction planifiée (toutes les 15 min, voir `netlify.toml`) qui archive les articles dans MongoDB.

Un flux RSS ne contient que les derniers articles publiés. Pour remonter sur 7, 30 ou 90 jours, il faut la variable d'environnement `MONGODB_URI` sur Netlify : l'archive se remplit alors au fil du temps. Sans elle, le site scrape en direct et n'affiche que ce que les flux contiennent encore.
