import type { ReactNode } from 'react';
import type { MascotKey } from './mascotData';

/*
  Claymorphism look: every shape has a soft radial gradient (light top left, darker bottom right),
  a small glossy highlight, and a gentle shadow. All twelve are original drawings.
*/
type Tone = [light: string, base: string, dark: string];

function Clay({ id, tone }: { id: string; tone: Tone }) {
  return (
    <radialGradient id={id} cx="0.35" cy="0.28" r="0.85">
      <stop offset="0" stopColor={tone[0]} />
      <stop offset="0.55" stopColor={tone[1]} />
      <stop offset="1" stopColor={tone[2]} />
    </radialGradient>
  );
}

const INK = '#3b2a2a';

function Eyes({ y = 54, gap = 11, r = 3.4 }: { y?: number; gap?: number; r?: number }) {
  return (
    <>
      {[50 - gap, 50 + gap].map((x) => (
        <g key={x}>
          <circle cx={x} cy={y} r={r} fill={INK} />
          <circle cx={x - r * 0.3} cy={y - r * 0.35} r={r * 0.32} fill="#fff" />
        </g>
      ))}
    </>
  );
}

function Cheeks({ y = 62, gap = 17 }: { y?: number; gap?: number }) {
  return (
    <>
      <ellipse cx={50 - gap} cy={y} rx="4.4" ry="3" fill="#ff8fa3" opacity="0.5" />
      <ellipse cx={50 + gap} cy={y} rx="4.4" ry="3" fill="#ff8fa3" opacity="0.5" />
    </>
  );
}

function Smile({ y = 64 }: { y?: number }) {
  return <path d={`M44.5 ${y} Q50 ${y + 5} 55.5 ${y}`} fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />;
}

function Shine({ x = 38, y = 40 }: { x?: number; y?: number }) {
  return <ellipse cx={x} cy={y} rx="7" ry="3.6" fill="#fff" opacity="0.38" transform={`rotate(-30 ${x} ${y})`} />;
}

type Art = (u: string) => ReactNode;

const ARTS: Record<MascotKey, { bg: string; art: Art }> = {
  bear: {
    bg: '#fde8d7',
    art: (u) => (
      <>
        <defs>
          <Clay id={`${u}f`} tone={['#e0a678', '#c68a5b', '#9c6740']} />
          <Clay id={`${u}m`} tone={['#fbe5cc', '#f2cfa9', '#d9ae82']} />
        </defs>
        <circle cx="26" cy="32" r="11" fill={`url(#${u}f)`} />
        <circle cx="74" cy="32" r="11" fill={`url(#${u}f)`} />
        <circle cx="26" cy="32" r="5.5" fill="#f2cfa9" />
        <circle cx="74" cy="32" r="5.5" fill="#f2cfa9" />
        <circle cx="50" cy="56" r="31" fill={`url(#${u}f)`} />
        <Shine />
        <ellipse cx="50" cy="65" rx="14" ry="11" fill={`url(#${u}m)`} />
        <ellipse cx="50" cy="60" rx="4.6" ry="3.4" fill={INK} />
        <Smile y={66} />
        <Eyes y={50} gap={12} />
        <Cheeks y={60} gap={22} />
      </>
    ),
  },
  bunny: {
    bg: '#fde4ee',
    art: (u) => (
      <>
        <defs>
          <Clay id={`${u}f`} tone={['#ffffff', '#f6e9ee', '#dcc5cf']} />
          <Clay id={`${u}e`} tone={['#ffd0dc', '#ffb3c6', '#e88aa5']} />
        </defs>
        <ellipse cx="36" cy="27" rx="8" ry="17" fill={`url(#${u}f)`} transform="rotate(-8 36 27)" />
        <ellipse cx="64" cy="27" rx="8" ry="17" fill={`url(#${u}f)`} transform="rotate(8 64 27)" />
        <ellipse cx="36" cy="29" rx="3.8" ry="11" fill={`url(#${u}e)`} transform="rotate(-8 36 29)" />
        <ellipse cx="64" cy="29" rx="3.8" ry="11" fill={`url(#${u}e)`} transform="rotate(8 64 29)" />
        <circle cx="50" cy="58" r="29" fill={`url(#${u}f)`} />
        <Shine y={44} />
        <Eyes y={56} gap={11} />
        <path d="M46.5 62 Q50 66 53.5 62 Q50 60 46.5 62Z" fill="#ff8fa3" />
        <path d="M50 64 V67 M50 67 Q46 70 44 67 M50 67 Q54 70 56 67" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
        <Cheeks y={64} gap={19} />
      </>
    ),
  },
  cat: {
    bg: '#fff0cf',
    art: (u) => (
      <>
        <defs>
          <Clay id={`${u}f`} tone={['#ffc98a', '#f5a65b', '#cc7c33']} />
        </defs>
        <path d="M21 46 L24 20 L44 33Z" fill={`url(#${u}f)`} strokeLinejoin="round" stroke="#f5a65b" strokeWidth="4" />
        <path d="M79 46 L76 20 L56 33Z" fill={`url(#${u}f)`} strokeLinejoin="round" stroke="#f5a65b" strokeWidth="4" />
        <path d="M27 38 L28 28 L37 34Z" fill="#ffb3c6" />
        <path d="M73 38 L72 28 L63 34Z" fill="#ffb3c6" />
        <circle cx="50" cy="57" r="30" fill={`url(#${u}f)`} />
        <Shine />
        <path d="M50 30 V38 M43 31 L44.5 38 M57 31 L55.5 38" stroke="#cc7c33" strokeWidth="2.4" strokeLinecap="round" />
        <Eyes y={54} gap={12} />
        <path d="M47.5 61 Q50 64 52.5 61Z" fill="#ff8fa3" />
        <path d="M50 63 Q46 68 42.5 65 M50 63 Q54 68 57.5 65" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M30 60 L18 58 M30 65 L19 68 M70 60 L82 58 M70 65 L81 68" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity="0.9" />
        <Cheeks y={63} gap={20} />
      </>
    ),
  },
  dog: {
    bg: '#e6f0ff',
    art: (u) => (
      <>
        <defs>
          <Clay id={`${u}f`} tone={['#f1cfa0', '#dcab6e', '#b57f3f']} />
          <Clay id={`${u}e`} tone={['#a8765a', '#8a5a40', '#63392a']} />
        </defs>
        <ellipse cx="22" cy="48" rx="10" ry="19" fill={`url(#${u}e)`} transform="rotate(14 22 48)" />
        <ellipse cx="78" cy="48" rx="10" ry="19" fill={`url(#${u}e)`} transform="rotate(-14 78 48)" />
        <circle cx="50" cy="55" r="29" fill={`url(#${u}f)`} />
        <ellipse cx="38" cy="50" rx="7.5" ry="8" fill={`url(#${u}e)`} opacity="0.85" />
        <Shine y={38} />
        <ellipse cx="50" cy="66" rx="14" ry="10.5" fill="#fbead2" />
        <ellipse cx="50" cy="61" rx="5.2" ry="3.6" fill={INK} />
        <path d="M50 64 V68 M50 68 Q46 71.5 43.5 68 M50 68 Q54 71.5 56.5 68" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
        <Eyes y={50} gap={12} />
        <Cheeks y={62} gap={23} />
      </>
    ),
  },
  penguin: {
    bg: '#dff3fb',
    art: (u) => (
      <>
        <defs>
          <Clay id={`${u}f`} tone={['#6b7fa6', '#455a82', '#2b3a58']} />
          <Clay id={`${u}b`} tone={['#ffffff', '#f4f7fb', '#d5dde8']} />
          <Clay id={`${u}o`} tone={['#ffd27a', '#ffae3d', '#e08a12']} />
        </defs>
        <ellipse cx="50" cy="56" rx="32" ry="34" fill={`url(#${u}f)`} />
        <ellipse cx="50" cy="63" rx="21" ry="24" fill={`url(#${u}b)`} />
        <path d="M30 44 Q50 34 70 44 Q64 58 50 56 Q36 58 30 44Z" fill={`url(#${u}b)`} />
        <Shine x={36} y={34} />
        <Eyes y={49} gap={11} />
        <path d="M43 57 Q50 53 57 57 Q50 66 43 57Z" fill={`url(#${u}o)`} />
        <Cheeks y={57} gap={19} />
        <ellipse cx="38" cy="90" rx="9" ry="4" fill={`url(#${u}o)`} />
        <ellipse cx="62" cy="90" rx="9" ry="4" fill={`url(#${u}o)`} />
      </>
    ),
  },
  frog: {
    bg: '#e3f6d8',
    art: (u) => (
      <>
        <defs>
          <Clay id={`${u}f`} tone={['#b6e68f', '#84cb5e', '#55a03a']} />
        </defs>
        <circle cx="33" cy="33" r="13" fill={`url(#${u}f)`} />
        <circle cx="67" cy="33" r="13" fill={`url(#${u}f)`} />
        <circle cx="33" cy="33" r="8" fill="#fff" />
        <circle cx="67" cy="33" r="8" fill="#fff" />
        <circle cx="34" cy="34" r="4.4" fill={INK} />
        <circle cx="66" cy="34" r="4.4" fill={INK} />
        <circle cx="32.6" cy="32.4" r="1.4" fill="#fff" />
        <circle cx="64.6" cy="32.4" r="1.4" fill="#fff" />
        <ellipse cx="50" cy="60" rx="33" ry="27" fill={`url(#${u}f)`} />
        <ellipse cx="38" cy="50" rx="8" ry="3.4" fill="#fff" opacity="0.35" transform="rotate(-25 38 50)" />
        <path d="M33 62 Q50 78 67 62" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="46" cy="52" r="1.3" fill="#55a03a" />
        <circle cx="54" cy="52" r="1.3" fill="#55a03a" />
        <Cheeks y={64} gap={25} />
      </>
    ),
  },
  panda: {
    bg: '#eef0f3',
    art: (u) => (
      <>
        <defs>
          <Clay id={`${u}f`} tone={['#ffffff', '#f6f6f6', '#d6d6d9']} />
          <Clay id={`${u}k`} tone={['#5a5a62', '#34343b', '#18181d']} />
        </defs>
        <circle cx="25" cy="32" r="11" fill={`url(#${u}k)`} />
        <circle cx="75" cy="32" r="11" fill={`url(#${u}k)`} />
        <circle cx="50" cy="56" r="31" fill={`url(#${u}f)`} />
        <ellipse cx="37" cy="53" rx="8" ry="10" fill={`url(#${u}k)`} transform="rotate(20 37 53)" />
        <ellipse cx="63" cy="53" rx="8" ry="10" fill={`url(#${u}k)`} transform="rotate(-20 63 53)" />
        <circle cx="38" cy="53" r="3.2" fill="#fff" />
        <circle cx="62" cy="53" r="3.2" fill="#fff" />
        <circle cx="38.4" cy="53.4" r="1.8" fill={INK} />
        <circle cx="61.6" cy="53.4" r="1.8" fill={INK} />
        <Shine y={38} />
        <ellipse cx="50" cy="64" rx="4.6" ry="3.2" fill={`url(#${u}k)`} />
        <path d="M50 67 V69 M50 69 Q46 72 43.5 69 M50 69 Q54 72 56.5 69" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
        <Cheeks y={66} gap={22} />
      </>
    ),
  },
  duck: {
    bg: '#fff6c9',
    art: (u) => (
      <>
        <defs>
          <Clay id={`${u}f`} tone={['#fff0a0', '#ffd84d', '#e7b020']} />
          <Clay id={`${u}o`} tone={['#ffc07a', '#ff9a3c', '#d9741a']} />
        </defs>
        <path d="M50 20 Q44 12 49 8 Q52 14 54 12 Q57 17 50 20Z" fill={`url(#${u}f)`} />
        <circle cx="50" cy="56" r="33" fill={`url(#${u}f)`} />
        <Shine y={38} />
        <Eyes y={49} gap={14} />
        <ellipse cx="50" cy="63" rx="14" ry="8.5" fill={`url(#${u}o)`} />
        <path d="M38 63 Q50 66 62 63" fill="none" stroke="#d9741a" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="46" cy="60.5" r="1.1" fill="#b85c10" />
        <circle cx="54" cy="60.5" r="1.1" fill="#b85c10" />
        <Cheeks y={60} gap={25} />
      </>
    ),
  },
  koala: {
    bg: '#e7edf3',
    art: (u) => (
      <>
        <defs>
          <Clay id={`${u}f`} tone={['#c9d1db', '#a3adba', '#78828f']} />
          <Clay id={`${u}n`} tone={['#4d4d58', '#2f2f38', '#17171c']} />
        </defs>
        <circle cx="21" cy="40" r="15" fill={`url(#${u}f)`} />
        <circle cx="79" cy="40" r="15" fill={`url(#${u}f)`} />
        <circle cx="21" cy="40" r="8" fill="#eef1f5" />
        <circle cx="79" cy="40" r="8" fill="#eef1f5" />
        <circle cx="50" cy="57" r="30" fill={`url(#${u}f)`} />
        <Shine y={40} />
        <Eyes y={52} gap={13} />
        <ellipse cx="50" cy="62" rx="7.5" ry="10" fill={`url(#${u}n)`} />
        <ellipse cx="47.5" cy="58.5" rx="2" ry="3" fill="#fff" opacity="0.4" />
        <Smile y={75} />
        <Cheeks y={64} gap={21} />
      </>
    ),
  },
  fox: {
    bg: '#ffe6d2',
    art: (u) => (
      <>
        <defs>
          <Clay id={`${u}f`} tone={['#ffb56e', '#f08a3c', '#c1601a']} />
          <Clay id={`${u}w`} tone={['#ffffff', '#fdf3e7', '#e6d2bc']} />
        </defs>
        <path d="M19 52 L23 17 L45 36Z" fill={`url(#${u}f)`} stroke="#f08a3c" strokeWidth="4" strokeLinejoin="round" />
        <path d="M81 52 L77 17 L55 36Z" fill={`url(#${u}f)`} stroke="#f08a3c" strokeWidth="4" strokeLinejoin="round" />
        <path d="M26 40 L26.5 28 L37 36Z" fill="#3b2a2a" opacity="0.85" />
        <path d="M74 40 L73.5 28 L63 36Z" fill="#3b2a2a" opacity="0.85" />
        <path d="M50 28 Q86 36 84 62 Q72 86 50 86 Q28 86 16 62 Q14 36 50 28Z" fill={`url(#${u}f)`} />
        <path d="M16 62 Q22 54 40 66 Q50 74 60 66 Q78 54 84 62 Q72 86 50 86 Q28 86 16 62Z" fill={`url(#${u}w)`} />
        <Shine y={42} />
        <Eyes y={54} gap={13} />
        <ellipse cx="50" cy="68" rx="4.4" ry="3.2" fill={INK} />
        <Cheeks y={64} gap={24} />
      </>
    ),
  },
  hamster: {
    bg: '#fdeadb',
    art: (u) => (
      <>
        <defs>
          <Clay id={`${u}f`} tone={['#ffe0bd', '#f5c28b', '#d39a5d']} />
          <Clay id={`${u}w`} tone={['#ffffff', '#fff6ea', '#ecd9c2']} />
        </defs>
        <circle cx="27" cy="31" r="10" fill={`url(#${u}f)`} />
        <circle cx="73" cy="31" r="10" fill={`url(#${u}f)`} />
        <circle cx="27" cy="31" r="5" fill="#ffb3c6" />
        <circle cx="73" cy="31" r="5" fill="#ffb3c6" />
        <ellipse cx="50" cy="58" rx="36" ry="30" fill={`url(#${u}f)`} />
        <path d="M50 30 Q60 36 50 46 Q40 36 50 30Z" fill={`url(#${u}w)`} />
        <ellipse cx="50" cy="68" rx="16" ry="12" fill={`url(#${u}w)`} />
        <Shine x={36} y={42} />
        <Eyes y={54} gap={13} />
        <path d="M47.5 61 Q50 64 52.5 61Z" fill="#ff8fa3" />
        <path d="M50 63 Q46 68 43 65 M50 63 Q54 68 57 65" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
        <Cheeks y={64} gap={25} />
      </>
    ),
  },
  capybara: {
    bg: '#f3e8da',
    art: (u) => (
      <>
        <defs>
          <Clay id={`${u}f`} tone={['#d4a77c', '#b98a60', '#8f6540']} />
          <Clay id={`${u}s`} tone={['#c79c71', '#a67a52', '#7c5736']} />
        </defs>
        <circle cx="28" cy="30" r="8" fill={`url(#${u}f)`} />
        <circle cx="72" cy="30" r="8" fill={`url(#${u}f)`} />
        <circle cx="28" cy="30" r="3.6" fill="#8f6540" />
        <circle cx="72" cy="30" r="3.6" fill="#8f6540" />
        <rect x="19" y="26" width="62" height="58" rx="28" fill={`url(#${u}f)`} />
        <Shine x={36} y={38} />
        <rect x="30" y="52" width="40" height="29" rx="14" fill={`url(#${u}s)`} />
        <ellipse cx="42" cy="58" rx="2.4" ry="3.2" fill={INK} />
        <ellipse cx="58" cy="58" rx="2.4" ry="3.2" fill={INK} />
        <path d="M44 70 Q50 74 56 70" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
        <Eyes y={44} gap={14} r={3.2} />
        <Cheeks y={54} gap={25} />
      </>
    ),
  },
};

type MascotProps = { mascot: MascotKey; uid: string };

/** The mascot drawn inside a round tile. Decorative: the person's name is always shown beside it. */
export function Mascot({ mascot, uid }: MascotProps) {
  const { bg, art } = ARTS[mascot];
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" role="presentation" focusable="false" aria-hidden="true">
      <defs>
        <clipPath id={`${uid}clip`}>
          <rect width="100" height="100" rx="26" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${uid}clip)`}>
        <rect width="100" height="100" fill={bg} />
        <ellipse cx="50" cy="94" rx="30" ry="5" fill="#000" opacity="0.08" />
        {art(uid)}
      </g>
    </svg>
  );
}
