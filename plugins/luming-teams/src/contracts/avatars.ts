import type { MemberInput } from './configuration.ts';

const faces = {
  whale:
    '<rect width="48" height="48" rx="12" fill="#dbedff"/><path d="M6 25c0-7 6-11 14-11h11l8-5-1 9 4 3-6 3c-1 8-7 12-16 12-8 0-14-4-14-11Z" fill="#3485cb"/><circle cx="15" cy="23" r="1.8" fill="#163d53"/><path d="M11 29c4 3 8 4 13 3" stroke="#e9f7ff" stroke-width="2" fill="none" stroke-linecap="round"/>',
  chick:
    '<rect width="48" height="48" rx="12" fill="#fff0c9"/><path d="M25 11c-9 0-15 6-15 15s6 13 14 13 15-5 15-13-6-15-14-15Z" fill="#f4bd45"/><path d="m22 28 8-3v6Z" fill="#e68647"/><circle cx="19" cy="21" r="2" fill="#6b4835"/><circle cx="31" cy="21" r="2" fill="#6b4835"/>',
  owl: '<rect width="48" height="48" rx="12" fill="#ede5fb"/><path d="m11 10 10 7 3-1 3 1 10-7v17c0 9-6 13-13 13s-13-4-13-13Z" fill="#8670bb"/><circle cx="18" cy="25" r="7" fill="#faf4ff"/><circle cx="30" cy="25" r="7" fill="#faf4ff"/><circle cx="18" cy="25" r="2.7" fill="#4e3d6f"/><circle cx="30" cy="25" r="2.7" fill="#4e3d6f"/><path d="m21 31 3 5 3-5Z" fill="#f2bb53"/>',
  fox: '<rect width="48" height="48" rx="12" fill="#ffe6d8"/><path d="m8 8 16 8 16-8-4 21-12 12-12-12Z" fill="#e6874d"/><path d="M8 23c8 0 13 4 16 11 3-7 8-11 16-11L24 41Z" fill="#fff2dc"/><path d="m14 13 7 5-8 4Zm20 0-7 5 8 4Z" fill="#ffd6bc"/><circle cx="18" cy="26" r="1.8" fill="#66382f"/><circle cx="30" cy="26" r="1.8" fill="#66382f"/><circle cx="24" cy="35" r="2.4" fill="#66382f"/>',
  frog: '<rect width="48" height="48" rx="12" fill="#d9f3e7"/><path d="M7 29c0-5 3-9 7-11a7 7 0 1 1 12-6 7 7 0 1 1 9 7c4 3 6 6 6 10 0 7-7 11-17 11S7 36 7 29Z" fill="#4ca58c"/><circle cx="17" cy="17" r="4" fill="#f4fff7"/><circle cx="31" cy="17" r="4" fill="#f4fff7"/><circle cx="17" cy="17" r="1.8" fill="#244d43"/><circle cx="31" cy="17" r="1.8" fill="#244d43"/><path d="M15 29c4 5 14 5 18 0" stroke="#244d43" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="11" cy="27" r="2" fill="#91d3ae"/><circle cx="37" cy="27" r="2" fill="#91d3ae"/>',
  rabbit:
    '<rect width="48" height="48" rx="12" fill="#fce1ec"/><rect x="13" y="5" width="9" height="22" rx="4.5" fill="#d879a0"/><rect x="26" y="5" width="9" height="22" rx="4.5" fill="#d879a0"/><path d="M17.5 10v9m13-9v9" stroke="#f8c5d9" stroke-width="3" stroke-linecap="round"/><ellipse cx="24" cy="30" rx="15" ry="12" fill="#d879a0"/><ellipse cx="24" cy="34" rx="7.5" ry="5" fill="#fbe3ec"/><circle cx="17" cy="28" r="1.8" fill="#6e3652"/><circle cx="31" cy="28" r="1.8" fill="#6e3652"/><path d="m21.5 32 5 0-2.5 2.5Z" fill="#6e3652"/>',
  panda:
    '<rect width="48" height="48" rx="12" fill="#e5e9f0"/><circle cx="12" cy="14" r="6" fill="#596573"/><circle cx="36" cy="14" r="6" fill="#596573"/><ellipse cx="24" cy="26" rx="17" ry="15" fill="#fafbfc"/><ellipse cx="17" cy="25" rx="5" ry="6" transform="rotate(23 17 25)" fill="#596573"/><ellipse cx="31" cy="25" rx="5" ry="6" transform="rotate(-23 31 25)" fill="#596573"/><circle cx="17" cy="24" r="1.7" fill="#fafbfc"/><circle cx="31" cy="24" r="1.7" fill="#fafbfc"/><ellipse cx="24" cy="32" rx="2.7" ry="2" fill="#454f5d"/><path d="m20.5 35 3.5-1 3.5 1" stroke="#596573" stroke-width="1.5" fill="none" stroke-linecap="round"/>',
  bear: '<rect width="48" height="48" rx="12" fill="#f4e5d7"/><circle cx="12" cy="14" r="7" fill="#b58159"/><circle cx="36" cy="14" r="7" fill="#b58159"/><circle cx="12" cy="14" r="3.7" fill="#e5b88f"/><circle cx="36" cy="14" r="3.7" fill="#e5b88f"/><ellipse cx="24" cy="27" rx="17" ry="15" fill="#b58159"/><ellipse cx="24" cy="33" rx="9" ry="6" fill="#ecd0ae"/><circle cx="17" cy="25" r="1.9" fill="#51392c"/><circle cx="31" cy="25" r="1.9" fill="#51392c"/><ellipse cx="24" cy="30.5" rx="3" ry="2.3" fill="#51392c"/><path d="M24 33v2m-4 0c1.5 2 2.5 2 4 0 1.5 2 2.5 2 4 0" stroke="#51392c" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
} satisfies Record<MemberInput['avatar'], string>;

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
