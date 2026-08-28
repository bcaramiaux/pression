let medias = [
  { id: 1, titre: "Exemple 1", description: "Description 1" },
  { id: 2, titre: "Exemple 2", description: "Description 2" },
];

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const { titre, description } = JSON.parse(event.body);
  const newMedia = { id: medias.length + 1, titre, description };
  medias.push(newMedia);

  return {
    statusCode: 200,
    body: JSON.stringify(newMedia),
    headers: { 'Content-Type': 'application/json' },
  };
};

