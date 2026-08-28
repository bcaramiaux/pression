const medias = [
  { id: 1, titre: "Exemple 1", description: "Description 1" },
  { id: 2, titre: "Exemple 2", description: "Description 2" },
];

exports.handler = async (event) => {
  return {
    statusCode: 200,
    body: JSON.stringify(medias),
    headers: { 'Content-Type': 'application/json' },
  };
};
