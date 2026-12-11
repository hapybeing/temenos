# ΤΕΜΕΝΟΣ — The Living Pantheon of Ancient Greece

An interactive 3D Ancient Greek mythology art experience uniting **Three.js r170 WebGL2**, **`UnrealBloomPass` & Filmic Post-Processing**, **3D Depth-Parallax Living Fresco Dioramas**, a **real `THREE.Reflector` Planar Mirror Pantheon**, **Authentic Ancient Greek *Harmoniai* Procedural Web Audio**, and a **zero-dependency Rust/WASM physics & Antikythera kinematics engine**.

**Live Exhibition (GitHub Pages):** `https://hapybeing.github.io/temenos/`

## Quick Setup for Full High-Res Mythic Artworks
Unzip `temenos_assets_pack.zip` into the repository root so the 15 optimized WebP vistas, relics, and computed 3D depth maps live under `public/assets/realms/`, then commit & push to trigger GitHub Pages deployment:

```bash
unzip temenos_assets_pack.zip
git add public/assets/realms
git commit -m "Add high-res mythic WebP vistas, relics, and 3D depth relief maps"
git push
```

## Five Mythic Realms
1. **I. Ἠλιος — Helios & The Golden Acropolis** (*Ancient Lydian Harmonia*)
2. **II. Ποσειδῶν — Poseidon & The Abyssal Sanctuary** (*Chromatic Dorian Harmonia*)
3. **III. Ἥφαιστος — Hephaestus & The Celestial Forge** (*Ancient Phrygian Harmonia*)
4. **IV. Νίκη — Nike & The Clouds of Olympus** (*Hypolydian Harmonia*)
5. **V. Περσεφόνη — Persephone & The Elysian Styx** (*Hypodorian / Seikilos Harmonia*)

## Controls
- **Scroll / `1–5` / Arrow Keys** — Glide between the five mythic realms
- **Hold `Space` or `Hold · Awaken`** — Trigger chromatic-gold shockwave, UnrealBloom surge, particle vortex, and harmonic kithara chord burst
- **`P` or `Mode`** — Switch between **Odyssey** (full-screen 3D depth-parallax worlds) and **Pantheon 360°** (real `THREE.Reflector` mirror floor — orbit freely & click any 3D portal)
- **`C` or `Codex`** — Open the Curatorial Mythic Codex & live Rust/WASM Antikythera telemetry

## Local Development
```bash
npm install
npm run build:wasm
npm run dev
```
