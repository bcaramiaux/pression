// Liste des flux RSS scrapés.
// Pour ajouter un média : ajoutez une ligne { source, url, categorie }.
// Un flux qui échoue n'empêche pas les autres de fonctionner ; les échecs sont
// renvoyés par l'API (champ "errors") et affichés en bas de la page.
module.exports = [
  // Quotidiens nationaux
  { source: 'Le Monde', url: 'https://www.lemonde.fr/rss/une.xml', categorie: 'Quotidien national' },
  { source: 'Libération', url: 'https://www.liberation.fr/arc/outboundfeeds/rss/?outputType=xml', categorie: 'Quotidien national' },
  { source: 'Le Figaro', url: 'https://www.lefigaro.fr/rss/figaro_actualites.xml', categorie: 'Quotidien national' },
  { source: 'Le Parisien', url: 'https://feeds.leparisien.fr/leparisien/rss', categorie: 'Quotidien national' },
  { source: 'Les Echos', url: 'https://syndication.lesechos.fr/rss/rss_une.xml', categorie: 'Quotidien national' },
  { source: 'La Croix', url: 'https://www.la-croix.com/RSS/UNIVERS', categorie: 'Quotidien national' },
  { source: "L'Humanité", url: 'https://www.humanite.fr/feed', categorie: 'Quotidien national' },
  { source: '20 Minutes', url: 'https://www.20minutes.fr/feeds/rss-une.xml', categorie: 'Quotidien national' },
  { source: "L'Opinion", url: 'https://www.lopinion.fr/index.rss', categorie: 'Quotidien national' },
  { source: 'La Tribune', url: 'https://www.latribune.fr/feed.xml', categorie: 'Quotidien national' },

  // Hebdomadaires et magazines
  { source: 'JDD', url: 'https://www.lejdd.fr/rss.xml', categorie: 'Hebdomadaire' },
  { source: "L'Obs", url: 'https://www.nouvelobs.com/a-la-une/rss.xml', categorie: 'Hebdomadaire' },
  { source: "L'Express", url: 'https://www.lexpress.fr/arc/outboundfeeds/rss/alaune.xml', categorie: 'Hebdomadaire' },
  { source: 'Le Point', url: 'https://www.lepoint.fr/rss.xml', categorie: 'Hebdomadaire' },
  { source: 'Marianne', url: 'https://www.marianne.net/rss.xml', categorie: 'Hebdomadaire' },
  { source: 'Valeurs actuelles', url: 'https://www.valeursactuelles.com/feed', categorie: 'Hebdomadaire' },
  { source: 'Challenges', url: 'https://www.challenges.fr/rss.xml', categorie: 'Hebdomadaire' },
  { source: 'Courrier international', url: 'https://www.courrierinternational.com/feed/all/rss.xml', categorie: 'Hebdomadaire' },
  { source: 'Le Monde diplomatique', url: 'https://www.monde-diplomatique.fr/rss/', categorie: 'Mensuel' },

  // Pure players
  { source: 'Mediapart', url: 'https://www.mediapart.fr/articles/feed', categorie: 'Pure player' },
  { source: 'HuffPost', url: 'https://www.huffingtonpost.fr/feeds/index.xml', categorie: 'Pure player' },
  { source: 'Slate', url: 'https://www.slate.fr/rss.xml', categorie: 'Pure player' },
  { source: 'Reporterre', url: 'https://reporterre.net/spip.php?page=backend', categorie: 'Pure player' },
  { source: 'Contexte', url: 'https://www.contexte.com/feed/', categorie: 'Pure player' },

  // Télévision et radio
  { source: 'franceinfo', url: 'https://www.francetvinfo.fr/titres.rss', categorie: 'TV / Radio' },
  { source: 'France 24', url: 'https://www.france24.com/fr/rss', categorie: 'TV / Radio' },
  { source: 'RFI', url: 'https://www.rfi.fr/fr/rss', categorie: 'TV / Radio' },
  { source: 'BFMTV', url: 'https://www.bfmtv.com/rss/news-24-7/', categorie: 'TV / Radio' },
  { source: 'Europe 1', url: 'https://www.europe1.fr/rss.xml', categorie: 'TV / Radio' },
  { source: 'CNews', url: 'https://www.cnews.fr/rss.xml', categorie: 'TV / Radio' },
  { source: 'France Inter', url: 'https://www.radiofrance.fr/franceinter/rss', categorie: 'TV / Radio' },
  { source: 'France Culture', url: 'https://www.radiofrance.fr/franceculture/rss', categorie: 'TV / Radio' },
  { source: 'TF1 Info', url: 'https://www.tf1info.fr/feeds/rss-une.xml', categorie: 'TV / Radio' },

  // Presse régionale
  { source: 'Ouest-France', url: 'https://www.ouest-france.fr/rss/une', categorie: 'Régional' },
  { source: 'Sud Ouest', url: 'https://www.sudouest.fr/rss.xml', categorie: 'Régional' },
  { source: 'La Dépêche', url: 'https://www.ladepeche.fr/rss.xml', categorie: 'Régional' },
  { source: 'La Voix du Nord', url: 'https://www.lavoixdunord.fr/rss.xml', categorie: 'Régional' },
  { source: 'Le Progrès', url: 'https://www.leprogres.fr/rss', categorie: 'Régional' },
  { source: 'Le Télégramme', url: 'https://www.letelegramme.fr/rss.xml', categorie: 'Régional' },
  { source: 'Nice-Matin', url: 'https://www.nicematin.com/rss', categorie: 'Régional' },
  { source: 'Les Dernières Nouvelles d\'Alsace', url: 'https://www.dna.fr/rss', categorie: 'Régional' },
  { source: 'Midi Libre', url: 'https://www.midilibre.fr/rss.xml', categorie: 'Régional' },

  // Agences et international francophone
  { source: 'Le Temps (CH)', url: 'https://www.letemps.ch/articles.rss', categorie: 'Francophone' },
  { source: 'Le Soir (BE)', url: 'https://www.lesoir.be/arc/outboundfeeds/rss/?outputType=xml', categorie: 'Francophone' },
  { source: 'Radio-Canada', url: 'https://ici.radio-canada.ca/rss/4159', categorie: 'Francophone' },
];
