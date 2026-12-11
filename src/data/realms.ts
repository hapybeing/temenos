export interface RealmDefinition {
  id: number;
  slug: string;
  numeral: string;
  shortName: string;
  kicker: string;
  greek: string;
  title: string;
  desc: string;
  codexMeta: string;
  codexEssay: string;
  accentHex: string;
  primary: [number, number, number];
  secondary: [number, number, number];
  skyTop: [number, number, number];
  skyMid: [number, number, number];
  skyLow: [number, number, number];
  partA: [number, number, number];
  partB: [number, number, number];
  motionMode: number;
  freqs: number[];
  droneHz: number;
  vistaUri: string;
  relicUri: string;
  depthUri: string;
}

export const REALMS: RealmDefinition[] = [
  {
    id: 0, slug: 'helios', numeral: 'I', shortName: 'Helios',
    kicker: 'REALM I · ANCIENT LYDIAN HARMONIA', greek: 'ΗΛΙΟΣ · ΜΕΤΡΟΝ ΑΡΙΣΤΟΝ',
    title: 'Helios & The Golden Acropolis',
    desc: 'Blazing Aegean sunset pours liquid amber and crimson light across Pentelic marble colonnades overlooking turquoise cliffs.',
    codexMeta: 'Pentelic Marble & Solar Azimuth · c. 447–432 BCE · Delphic Maxim of Cleobulus',
    codexEssay: 'Before myth gives the sun a chariot, classical Greek architecture catches its azimuth on stone. The canonical 4:9 proportion of the Parthenon and the parabolic upward camber of the stylobate turn rigid limestone into a living optical instrument—where twenty sharp-arris Doric flutes catch raking golden-hour light like strings on a kithara.',
    accentHex: '#F6B951', primary: [1.0, 0.72, 0.28], secondary: [0.98, 0.34, 0.16],
    skyTop: [0.10, 0.05, 0.14], skyMid: [0.38, 0.14, 0.08], skyLow: [0.06, 0.03, 0.05],
    partA: [1.0, 0.88, 0.48], partB: [1.0, 0.44, 0.18], motionMode: 0.0,
    freqs: [130.81, 147.16, 165.56, 174.41, 196.22, 220.74, 248.34, 261.63], droneHz: 130.81,
    vistaUri: './assets/realms/helios_vista.webp', relicUri: './assets/realms/helios_relic.webp', depthUri: './assets/realms/helios_depth.webp'
  },
  {
    id: 1, slug: 'poseidon', numeral: 'II', shortName: 'Poseidon',
    kicker: 'REALM II · CHROMATIC DORIAN HARMONIA', greek: 'ΠΟΣΕΙΔΩΝ · ΑΒΥΣΣΟΣ ΑΙΓΑΙΟΥ',
    title: 'Poseidon & The Abyssal Sanctuary',
    desc: 'Radiant turquoise and emerald caustics pierce a sunken marble temple where the sea-god guards the luminous Aegean deep.',
    codexMeta: 'Sunken Sanctuary of Sounion & Aegean Caustics · Chromatic Tetrachord (32:27 · 243:224 · 28:27)',
    codexEssay: 'For the mariners of Attica, the sea was never empty space—it was the sovereign threshold of Poseidon Enosichthon, the Earth-Shaker. Beneath the surface, refracted sunlight weaves caustic lattices across fallen column drums, while Archytas’s chromatic Dorian tetrachord mirrors the eerie, microtonal pull of deep water.',
    accentHex: '#2EE6D6', primary: [0.18, 0.92, 0.86], secondary: [0.14, 0.48, 1.0],
    skyTop: [0.02, 0.07, 0.16], skyMid: [0.03, 0.24, 0.30], skyLow: [0.01, 0.04, 0.09],
    partA: [0.35, 1.0, 0.94], partB: [1.0, 0.84, 0.42], motionMode: 1.0,
    freqs: [164.81, 170.91, 185.41, 219.75, 247.22, 256.37, 278.12, 329.63], droneHz: 164.81,
    vistaUri: './assets/realms/poseidon_vista.webp', relicUri: './assets/realms/poseidon_relic.webp', depthUri: './assets/realms/poseidon_depth.webp'
  },
  {
    id: 2, slug: 'hephaestus', numeral: 'III', shortName: 'Hephaestus',
    kicker: 'REALM III · ANCIENT PHRYGIAN HARMONIA', greek: 'ΗΦΑΙΣΤΟΣ · ΚΟΣΜΟΣ ΚΑΙ ΣΑΡΟΣ',
    title: 'Hephaestus & The Celestial Forge',
    desc: 'Beneath Mount Olympus, the colossal gilded Antikythera astrolabe turns above rivers of molten copper, locking 254 lunar cycles to 19 solar years.',
    codexMeta: 'Antikythera Mechanism · c. 100 BCE · 60° Triangular-Tooth Bronze Gear Train',
    codexEssay: 'Recovered from an Aegean shipwreck, the Antikythera Mechanism reduced the heavens to hand-cut integer ratios: a 64-tooth solar drive meshing through 38, 48, 24, 127, and 32 teeth to compute 254 sidereal months per 19 tropical years, modulated by Hipparchus’s pin-and-slot epicycle for the Moon’s elliptical speed anomaly. Every gear turning at the center of this Pantheon is solved live in Rust WebAssembly.',
    accentHex: '#FF6B2B', primary: [1.0, 0.46, 0.16], secondary: [1.0, 0.80, 0.28],
    skyTop: [0.06, 0.02, 0.03], skyMid: [0.30, 0.09, 0.03], skyLow: [0.04, 0.01, 0.02],
    partA: [1.0, 0.54, 0.16], partB: [1.0, 0.88, 0.38], motionMode: 2.0,
    freqs: [146.83, 165.18, 174.02, 195.77, 220.25, 247.78, 261.03, 293.66], droneHz: 146.83,
    vistaUri: './assets/realms/hephaestus_vista.webp', relicUri: './assets/realms/hephaestus_relic.webp', depthUri: './assets/realms/hephaestus_depth.webp'
  },
  {
    id: 3, slug: 'olympus', numeral: 'IV', shortName: 'Olympus',
    kicker: 'REALM IV · HYPOLYDIAN HARMONIA', greek: 'ΝΙΚΗ · ΕΠΙ ΠΤΕΡΥΓΩΝ ΑΝΕΜΩΝ',
    title: 'Nike & The Clouds of Olympus',
    desc: 'Winged Victory stands upon a marble prow above iridescent rose-gold and amethyst clouds as golden laurel leaves ride the Olympian gale.',
    codexMeta: 'Nike of Samothrace · Parian Marble · c. 190 BCE',
    codexEssay: 'Carved from luminous Parian marble to command the prow of a stone warship, the Winged Victory of Samothrace captures the impossible fraction of a second where solid stone yields to wind. Wet-drapery folds cling against an unseen gale while swept feathered wings balance the tension between divine ascent and hubris.',
    accentHex: '#F29BFF', primary: [0.96, 0.62, 1.0], secondary: [1.0, 0.82, 0.48],
    skyTop: [0.14, 0.07, 0.24], skyMid: [0.40, 0.18, 0.30], skyLow: [0.08, 0.04, 0.10],
    partA: [1.0, 0.86, 0.58], partB: [0.98, 0.62, 1.0], motionMode: 3.0,
    freqs: [174.61, 196.44, 220.99, 248.62, 261.92, 294.66, 331.49, 349.23], droneHz: 174.61,
    vistaUri: './assets/realms/olympus_vista.webp', relicUri: './assets/realms/olympus_relic.webp', depthUri: './assets/realms/olympus_depth.webp'
  },
  {
    id: 4, slug: 'elysium', numeral: 'V', shortName: 'Elysium',
    kicker: 'REALM V · HYPODORIAN (SEIKILOS) HARMONIA', greek: 'ΠΕΡΣΕΦΟΝΗ · ΟΣΟΝ ΖΗΣ ΦΑΙΝΟΥ',
    title: 'Persephone & The Elysian Styx',
    desc: 'Ruby pomegranates and golden asphodel lanterns frame the mirror-still River Styx beneath a swirling indigo and starlight-gold galaxy.',
    codexMeta: 'Seikilos Epitaph & Hipparchan Star Catalogue · 2nd c. BCE – 1st c. CE',
    codexEssay: '“Ὅσον ζῇς, φαίνου — While you live, shine.” Carved into a marble column in Tralles, the Seikilos Epitaph preserves the oldest complete melody in Western antiquity. Here, its Hypodorian intervals echo across the still obsidian waters of the Styx, where Persephone’s pomegranates bloom beneath constellations catalogued by Hipparchus.',
    accentHex: '#9B7BFF', primary: [0.64, 0.50, 1.0], secondary: [0.98, 0.26, 0.50],
    skyTop: [0.03, 0.02, 0.11], skyMid: [0.15, 0.06, 0.28], skyLow: [0.02, 0.01, 0.06],
    partA: [0.70, 0.60, 1.0], partB: [1.0, 0.80, 0.44], motionMode: 4.0,
    freqs: [220.0, 247.5, 260.74, 293.33, 330.0, 347.65, 391.11, 440.0], droneHz: 110.0,
    vistaUri: './assets/realms/elysium_vista.webp', relicUri: './assets/realms/elysium_relic.webp', depthUri: './assets/realms/elysium_depth.webp'
  }
];
