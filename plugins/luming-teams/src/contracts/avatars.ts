const faces = {
  whale:
    '<rect width="48" height="48" rx="12" fill="#dbedff"/><path d="M6 25c0-7 6-11 14-11h11l8-5-1 9 4 3-6 3c-1 8-7 12-16 12-8 0-14-4-14-11Z" fill="#3485cb"/><circle cx="15" cy="23" r="1.8" fill="#163d53"/><path d="M11 29c4 3 8 4 13 3" stroke="#e9f7ff" stroke-width="2" fill="none" stroke-linecap="round"/>',
  chick:
    '<rect width="48" height="48" rx="12" fill="#fff0c9"/><path d="M25 11c-9 0-15 6-15 15s6 13 14 13 15-5 15-13-6-15-14-15Z" fill="#f4bd45"/><path d="m22 28 8-3v6Z" fill="#e68647"/><circle cx="19" cy="21" r="2" fill="#6b4835"/><circle cx="31" cy="21" r="2" fill="#6b4835"/>',
  owl: '<rect width="48" height="48" rx="12" fill="#ede5fb"/><path d="m11 10 10 7 3-1 3 1 10-7v17c0 9-6 13-13 13s-13-4-13-13Z" fill="#8670bb"/><circle cx="18" cy="25" r="7" fill="#faf4ff"/><circle cx="30" cy="25" r="7" fill="#faf4ff"/><circle cx="18" cy="25" r="2.7" fill="#4e3d6f"/><circle cx="30" cy="25" r="2.7" fill="#4e3d6f"/><path d="m21 31 3 5 3-5Z" fill="#f2bb53"/>',
  fox: '<rect width="48" height="48" rx="12" fill="#ffe6d8"/><path d="m8 8 16 8 16-8-4 21-12 12-12-12Z" fill="#e6874d"/><path d="M8 23c8 0 13 4 16 11 3-7 8-11 16-11L24 41Z" fill="#fff2dc"/><path d="m14 13 7 5-8 4Zm20 0-7 5 8 4Z" fill="#ffd6bc"/><circle cx="18" cy="26" r="1.8" fill="#66382f"/><circle cx="30" cy="26" r="1.8" fill="#66382f"/><circle cx="24" cy="35" r="2.4" fill="#66382f"/>',
};

export function memberIcon(avatar: string) {
  const face = Object.entries(faces).find(([name]) => name === avatar)?.[1];
  if (!face) {
    return [];
  }

  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">' + face + '</svg>';

  return [
    {
      src: 'data:image/svg+xml,' + encodeURIComponent(svg),
      mimeType: 'image/svg+xml',
      sizes: ['48x48'],
    },
  ];
}
