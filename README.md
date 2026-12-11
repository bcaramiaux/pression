# pression

Revue de presse : récupère les titres des flux RSS de ~45 médias francophones et les affiche sur la période choisie (Aujourd'hui, Hier, 7/30/90 derniers jours ou dates personnalisées).

- `lib/feeds.js` : la liste des médias. Pour en ajouter un, ajoutez une ligne `{ source, url, categorie }`.
- `functions/get-rss.js` : `GET /api/get-rss?from=<ISO>&to=<ISO>&sources=Le Monde,RFI`.
- `functions/scrape-scheduled.js` : fonction planifiée (toutes les 15 min, voir `netlify.toml`) qui archive les articles dans MongoDB.

Un flux RSS ne contient que les derniers articles publiés. Pour remonter sur 7, 30 ou 90 jours, il faut la variable d'environnement `MONGODB_URI` sur Netlify : l'archive se remplit alors au fil du temps. Sans elle, le site scrape en direct et n'affiche que ce que les flux contiennent encore.
