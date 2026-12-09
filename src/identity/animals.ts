export interface AnimalAvatarDef {
  id: string;
  label: string;
  bg: string;
  svg: string;
}

const ANIMAL_DEFS: AnimalAvatarDef[] = [
  {
    id: 'shiba',
    label: 'Shiba Dog',
    bg: '#FDE68A',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect width="120" height="120" fill="#FDE68A"/>
      <path d="M26 48 L22 18 L48 34 Z" fill="#D97706"/>
      <path d="M94 48 L98 18 L72 34 Z" fill="#D97706"/>
      <path d="M29 44 L27 25 L43 36 Z" fill="#FDE68A"/>
      <path d="M91 44 L93 25 L77 36 Z" fill="#FDE68A"/>
      <ellipse cx="60" cy="68" rx="38" ry="34" fill="#EA8C2A"/>
      <path d="M24 72 Q60 54 96 72 Q94 102 60 102 Q26 102 24 72 Z" fill="#FFFBEB"/>
      <circle cx="44" cy="58" r="4.5" fill="#18181B"/>
      <circle cx="76" cy="58" r="4.5" fill="#18181B"/>
      <circle cx="45.5" cy="56.5" r="1.5" fill="#FFFFFF"/>
      <circle cx="77.5" cy="56.5" r="1.5" fill="#FFFFFF"/>
      <ellipse cx="42" cy="50" rx="5" ry="2.5" fill="#FFFBEB"/>
      <ellipse cx="78" cy="50" rx="5" ry="2.5" fill="#FFFBEB"/>
      <ellipse cx="60" cy="70" rx="6.5" ry="4.5" fill="#18181B"/>
      <path d="M53 79 Q60 85 67 79" fill="none" stroke="#18181B" stroke-width="2.8" stroke-linecap="round"/>
      <ellipse cx="36" cy="72" rx="5" ry="3" fill="#FCA5A5" opacity="0.65"/>
      <ellipse cx="84" cy="72" rx="5" ry="3" fill="#FCA5A5" opacity="0.65"/>
    </svg>`,
  },
  {
    id: 'tabby',
    label: 'Ginger Cat',
    bg: '#FED7AA',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect width="120" height="120" fill="#FED7AA"/>
      <path d="M25 52 L24 18 L50 36 Z" fill="#EA580C"/>
      <path d="M95 52 L96 18 L70 36 Z" fill="#EA580C"/>
      <path d="M30 48 L29 26 L45 38 Z" fill="#FDBA74"/>
      <path d="M90 48 L91 26 L75 38 Z" fill="#FDBA74"/>
      <ellipse cx="60" cy="68" rx="36" ry="33" fill="#F97316"/>
      <path d="M54 36 L60 47 L66 36" fill="none" stroke="#9A3412" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M26 62 L38 64 M26 70 L38 70 M94 62 L82 64 M94 70 L82 70" stroke="#9A3412" stroke-width="2.5" stroke-linecap="round"/>
      <ellipse cx="60" cy="76" rx="18" ry="14" fill="#FFF7ED"/>
      <circle cx="44" cy="60" r="4.8" fill="#18181B"/>
      <circle cx="76" cy="60" r="4.8" fill="#18181B"/>
      <circle cx="45.5" cy="58.5" r="1.6" fill="#FFFFFF"/>
      <circle cx="77.5" cy="58.5" r="1.6" fill="#FFFFFF"/>
      <path d="M55 71 L65 71 L60 76 Z" fill="#FB7185"/>
      <path d="M54 81 Q60 85 60 76 Q60 85 66 81" fill="none" stroke="#18181B" stroke-width="2.3" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'golden',
    label: 'Golden Retriever',
    bg: '#FEF08A',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect width="120" height="120" fill="#E0F2FE"/>
      <ellipse cx="24" cy="64" rx="12" ry="26" transform="rotate(14 24 64)" fill="#B45309"/>
      <ellipse cx="96" cy="64" rx="12" ry="26" transform="rotate(-14 96 64)" fill="#B45309"/>
      <circle cx="60" cy="64" r="36" fill="#FBBF24"/>
      <ellipse cx="60" cy="74" rx="22" ry="18" fill="#FEF3C7"/>
      <circle cx="45" cy="56" r="4.5" fill="#18181B"/>
      <circle cx="75" cy="56" r="4.5" fill="#18181B"/>
      <circle cx="46.5" cy="54.5" r="1.5" fill="#FFFFFF"/>
      <circle cx="76.5" cy="54.5" r="1.5" fill="#FFFFFF"/>
      <ellipse cx="60" cy="69" rx="7" ry="5" fill="#18181B"/>
      <path d="M52 79 Q60 87 68 79" fill="none" stroke="#18181B" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M56 82 Q60 93 64 82 Z" fill="#FB7185"/>
    </svg>`,
  },
  {
    id: 'siamese',
    label: 'Siamese Cat',
    bg: '#E9D5FF',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect width="120" height="120" fill="#E9D5FF"/>
      <path d="M26 52 L22 18 L48 36 Z" fill="#44403C"/>
      <path d="M94 52 L98 18 L72 36 Z" fill="#44403C"/>
      <ellipse cx="60" cy="66" rx="35" ry="33" fill="#F5F5F4"/>
      <ellipse cx="60" cy="68" rx="24" ry="20" fill="#57534E"/>
      <circle cx="46" cy="61" r="5" fill="#38BDF8"/>
      <circle cx="74" cy="61" r="5" fill="#38BDF8"/>
      <circle cx="46" cy="61" r="2.6" fill="#09090B"/>
      <circle cx="74" cy="61" r="2.6" fill="#09090B"/>
      <circle cx="47.2" cy="59.5" r="1.2" fill="#FFFFFF"/>
      <circle cx="75.2" cy="59.5" r="1.2" fill="#FFFFFF"/>
      <path d="M56 72 L64 72 L60 76 Z" fill="#FDA4AF"/>
      <path d="M24 68 L39 70 M24 74 L39 74 M96 68 L81 70 M96 74 L81 74" stroke="#A8A29E" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'pug',
    label: 'Pug Dog',
    bg: '#DCFCE7',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect width="120" height="120" fill="#DCFCE7"/>
      <path d="M22 50 Q20 28 38 35 L32 58 Z" fill="#27272A"/>
      <path d="M98 50 Q100 28 82 35 L88 58 Z" fill="#27272A"/>
      <ellipse cx="60" cy="66" rx="37" ry="33" fill="#E7D3B8"/>
      <ellipse cx="60" cy="72" rx="22" ry="17" fill="#3F3F46"/>
      <circle cx="41" cy="59" r="5.5" fill="#18181B"/>
      <circle cx="79" cy="59" r="5.5" fill="#18181B"/>
      <circle cx="42.5" cy="57.2" r="1.8" fill="#FFFFFF"/>
      <circle cx="80.5" cy="57.2" r="1.8" fill="#FFFFFF"/>
      <ellipse cx="60" cy="67" rx="6" ry="4" fill="#09090B"/>
      <path d="M53 76 Q60 81 67 76" fill="none" stroke="#E4E4E7" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M56 79 Q60 90 64 79 Z" fill="#FB7185"/>
    </svg>`,
  },
  {
    id: 'blackcat',
    label: 'Tuxedo Cat',
    bg: '#BAE6FD',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect width="120" height="120" fill="#BAE6FD"/>
      <path d="M25 52 L22 18 L48 36 Z" fill="#18181B"/>
      <path d="M95 52 L98 18 L72 36 Z" fill="#18181B"/>
      <path d="M29 48 L28 26 L44 38 Z" fill="#F472B6"/>
      <path d="M91 48 L92 26 L76 38 Z" fill="#F472B6"/>
      <ellipse cx="60" cy="67" rx="36" ry="33" fill="#18181B"/>
      <path d="M38 78 Q60 66 82 78 Q80 99 60 100 Q40 99 38 78 Z" fill="#FFFFFF"/>
      <circle cx="44" cy="59" r="5.2" fill="#FACC15"/>
      <circle cx="76" cy="59" r="5.2" fill="#FACC15"/>
      <ellipse cx="44" cy="59" rx="2.2" ry="4.2" fill="#09090B"/>
      <ellipse cx="76" cy="59" rx="2.2" ry="4.2" fill="#09090B"/>
      <path d="M56 72 L64 72 L60 76 Z" fill="#F472B6"/>
      <path d="M22 65 L37 67 M22 72 L37 72 M98 65 L83 67 M98 72 L83 72" stroke="#D4D4D8" stroke-width="2" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'fox',
    label: 'Red Fox',
    bg: '#D1FAE5',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect width="120" height="120" fill="#D1FAE5"/>
      <path d="M24 52 L20 16 L49 36 Z" fill="#C2410C"/>
      <path d="M96 52 L100 16 L71 36 Z" fill="#C2410C"/>
      <path d="M28 47 L26 24 L44 37 Z" fill="#18181B"/>
      <path d="M92 47 L94 24 L76 37 Z" fill="#18181B"/>
      <path d="M23 64 Q60 28 97 64 Q88 98 60 100 Q32 98 23 64 Z" fill="#EA580C"/>
      <path d="M25 68 Q45 64 60 88 Q75 64 95 68 Q85 98 60 100 Q35 98 25 68 Z" fill="#FFFFFF"/>
      <circle cx="44" cy="59" r="4.3" fill="#18181B"/>
      <circle cx="76" cy="59" r="4.3" fill="#18181B"/>
      <circle cx="45.5" cy="57.5" r="1.4" fill="#FFFFFF"/>
      <circle cx="77.5" cy="57.5" r="1.4" fill="#FFFFFF"/>
      <circle cx="60" cy="79" r="5" fill="#18181B"/>
    </svg>`,
  },
  {
    id: 'panda',
    label: 'Giant Panda',
    bg: '#F3E8FF',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect width="120" height="120" fill="#F3E8FF"/>
      <circle cx="30" cy="34" r="14" fill="#18181B"/>
      <circle cx="90" cy="34" r="14" fill="#18181B"/>
      <ellipse cx="60" cy="66" rx="38" ry="34" fill="#FFFFFF"/>
      <ellipse cx="43" cy="61" rx="11" ry="13" transform="rotate(-18 43 61)" fill="#18181B"/>
      <ellipse cx="77" cy="61" rx="11" ry="13" transform="rotate(18 77 61)" fill="#18181B"/>
      <circle cx="44" cy="60" r="3.5" fill="#FFFFFF"/>
      <circle cx="76" cy="60" r="3.5" fill="#FFFFFF"/>
      <circle cx="44" cy="60" r="1.8" fill="#18181B"/>
      <circle cx="76" cy="60" r="1.8" fill="#18181B"/>
      <ellipse cx="60" cy="73" rx="6" ry="4" fill="#18181B"/>
      <path d="M53 81 Q60 86 67 81" fill="none" stroke="#18181B" stroke-width="2.5" stroke-linecap="round"/>
      <ellipse cx="33" cy="74" rx="5" ry="3" fill="#FDA4AF" opacity="0.7"/>
      <ellipse cx="87" cy="74" rx="5" ry="3" fill="#FDA4AF" opacity="0.7"/>
    </svg>`,
  },
  {
    id: 'bunny',
    label: 'White Bunny',
    bg: '#FCE7F3',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect width="120" height="120" fill="#FCE7F3"/>
      <ellipse cx="44" cy="30" rx="10" ry="24" transform="rotate(-8 44 30)" fill="#FFFFFF"/>
      <ellipse cx="76" cy="30" rx="10" ry="24" transform="rotate(8 76 30)" fill="#FFFFFF"/>
      <ellipse cx="44" cy="31" rx="5" ry="17" transform="rotate(-8 44 31)" fill="#F9A8D4"/>
      <ellipse cx="76" cy="31" rx="5" ry="17" transform="rotate(8 76 31)" fill="#F9A8D4"/>
      <ellipse cx="60" cy="73" rx="35" ry="30" fill="#FFFFFF"/>
      <circle cx="45" cy="68" r="4.2" fill="#18181B"/>
      <circle cx="75" cy="68" r="4.2" fill="#18181B"/>
      <circle cx="46.2" cy="66.8" r="1.4" fill="#FFFFFF"/>
      <circle cx="76.2" cy="66.8" r="1.4" fill="#FFFFFF"/>
      <ellipse cx="60" cy="76" rx="4.5" ry="3.2" fill="#F472B6"/>
      <path d="M54 83 Q60 87 66 83" fill="none" stroke="#18181B" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'koala',
    label: 'Koala',
    bg: '#E0E7FF',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect width="120" height="120" fill="#E0E7FF"/>
      <circle cx="25" cy="54" r="18" fill="#9CA3AF"/>
      <circle cx="95" cy="54" r="18" fill="#9CA3AF"/>
      <circle cx="25" cy="55" r="10" fill="#F3F4F6"/>
      <circle cx="95" cy="55" r="10" fill="#F3F4F6"/>
      <ellipse cx="60" cy="66" rx="34" ry="32" fill="#9CA3AF"/>
      <circle cx="44" cy="60" r="4.2" fill="#18181B"/>
      <circle cx="76" cy="60" r="4.2" fill="#18181B"/>
      <ellipse cx="60" cy="68" rx="8" ry="12" fill="#27272A"/>
      <path d="M55 84 Q60 87 65 84" fill="none" stroke="#27272A" stroke-width="2.3" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'owl',
    label: 'Barn Owl',
    bg: '#FEF3C7',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect width="120" height="120" fill="#FEF3C7"/>
      <ellipse cx="60" cy="66" rx="38" ry="36" fill="#92400E"/>
      <path d="M30 42 L24 25 L45 36 Z" fill="#78350F"/>
      <path d="M90 42 L96 25 L75 36 Z" fill="#78350F"/>
      <circle cx="44" cy="59" r="15" fill="#FFFBEB"/>
      <circle cx="76" cy="59" r="15" fill="#FFFBEB"/>
      <circle cx="46" cy="59" r="6" fill="#18181B"/>
      <circle cx="74" cy="59" r="6" fill="#18181B"/>
      <circle cx="47.5" cy="57" r="2" fill="#FFFFFF"/>
      <circle cx="75.5" cy="57" r="2" fill="#FFFFFF"/>
      <path d="M54 68 L66 68 L60 79 Z" fill="#F59E0B"/>
    </svg>`,
  },
  {
    id: 'frog',
    label: 'Tree Frog',
    bg: '#ECFCCB',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
      <rect width="120" height="120" fill="#ECFCCB"/>
      <circle cx="38" cy="40" r="14" fill="#4ADE80"/>
      <circle cx="82" cy="40" r="14" fill="#4ADE80"/>
      <ellipse cx="60" cy="70" rx="38" ry="29" fill="#4ADE80"/>
      <ellipse cx="60" cy="78" rx="28" ry="17" fill="#DCFCE7"/>
      <circle cx="38" cy="40" r="9" fill="#FFFFFF"/>
      <circle cx="82" cy="40" r="9" fill="#FFFFFF"/>
      <circle cx="38" cy="40" r="4.5" fill="#18181B"/>
      <circle cx="82" cy="40" r="4.5" fill="#18181B"/>
      <path d="M44 70 Q60 80 76 70" fill="none" stroke="#166534" stroke-width="3" stroke-linecap="round"/>
      <ellipse cx="33" cy="67" rx="5" ry="3" fill="#FCA5A5" opacity="0.7"/>
      <ellipse cx="87" cy="67" rx="5" ry="3" fill="#FCA5A5" opacity="0.7"/>
    </svg>`,
  },
];

const DATA_URL_CACHE = new Map<string, string>();

export const ANIMAL_AVATARS = ANIMAL_DEFS;

export function getAnimalDataUrl(animalId?: string): string {
  const def = ANIMAL_DEFS.find((a) => a.id === animalId) ?? ANIMAL_DEFS[0];
  let cached = DATA_URL_CACHE.get(def.id);
  if (!cached) {
    cached = `data:image/svg+xml;utf8,${encodeURIComponent(def.svg)}`;
    DATA_URL_CACHE.set(def.id, cached);
  }
  return cached;
}

export function pickRandomAnimalId(): string {
  return ANIMAL_DEFS[Math.floor(Math.random() * ANIMAL_DEFS.length)].id;
}
