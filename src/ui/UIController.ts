import { REALMS } from '../data/realms';
import { GreekAudioEngine } from '../engine/GreekAudio';
import { PantheonScene, TelemetrySnapshot } from '../engine/PantheonScene';

export class UIController {
  private tabs: HTMLButtonElement[] = [];
  private btnMode: HTMLButtonElement;
  private btnTour: HTMLButtonElement;
  private btnSound: HTMLButtonElement;
  private btnAwaken: HTMLButtonElement;
  private btnCodex: HTMLButtonElement;
  private codexDrawer: HTMLElement;
  private rustPill: HTMLElement;

  constructor(private scene: PantheonScene, private audio: GreekAudioEngine) {
    this.btnMode = document.getElementById('btn-mode') as HTMLButtonElement;
    this.btnTour = document.getElementById('btn-tour') as HTMLButtonElement;
    this.btnSound = document.getElementById('btn-sound') as HTMLButtonElement;
    this.btnAwaken = document.getElementById('btn-awaken') as HTMLButtonElement;
    this.btnCodex = document.getElementById('btn-codex') as HTMLButtonElement;
    this.codexDrawer = document.getElementById('codex-drawer') as HTMLElement;
    this.rustPill = document.getElementById('rust-pill') as HTMLElement;

    this.buildRealmDock();
    this.bindControls();
    this.initMagneticCursor();
    this.syncRealm(0);
  }

  private buildRealmDock(): void {
    const dock = document.getElementById('realm-dock') as HTMLElement;
    dock.innerHTML = '';
    this.tabs = REALMS.map((r, i) => {
      const btn = document.createElement('button');
      btn.className = 'realm-tab' + (i === 0 ? ' active' : '');
      btn.style.setProperty('--tab-color', r.accentHex);
      btn.innerHTML = `<img class="tab-thumb" src="${r.relicUri}" alt="${r.shortName}" onerror="this.style.display='none'" /><div class="tab-meta"><div class="tab-num">Realm ${r.numeral}</div><div class="tab-name">${r.shortName}</div></div>`;
      btn.addEventListener('click', () => { this.scene.setPantheonMode(false); this.scene.selectRealm(i, true); });
      dock.appendChild(btn);
      return btn;
    });
  }

  private bindControls(): void {
    const veil = document.getElementById('entry-veil') as HTMLElement;
    const enter = (withSound: boolean) => {
      veil.classList.add('hidden');
      if (withSound) { this.audio.setEnabled(true); this.btnSound.textContent = 'Sound: On'; this.btnSound.classList.add('active'); this.audio.playChordBurst(this.scene.activeRealm); }
    };
    document.getElementById('btn-enter-sound')?.addEventListener('click', () => enter(true));
    document.getElementById('btn-enter-silent')?.addEventListener('click', () => enter(false));

    this.btnSound.addEventListener('click', () => {
      const next = !this.audio.enabled;
      this.audio.setEnabled(next);
      this.btnSound.textContent = next ? 'Sound: On' : 'Sound: Off';
      this.btnSound.classList.toggle('active', next);
    });
    this.btnMode.addEventListener('click', () => this.scene.setPantheonMode(!this.scene.pantheonMode));
    this.btnTour.addEventListener('click', () => {
      this.scene.autoTour = !this.scene.autoTour;
      this.btnTour.textContent = this.scene.autoTour ? 'Cinema: On' : 'Cinema: Off';
      this.btnTour.classList.toggle('active', this.scene.autoTour);
    });

    const toggleCodex = (force?: boolean) => {
      const open = force !== undefined ? force : !this.codexDrawer.classList.contains('open');
      this.codexDrawer.classList.toggle('open', open);
      this.codexDrawer.setAttribute('aria-hidden', String(!open));
      this.btnCodex.classList.toggle('active', open);
    };
    this.btnCodex.addEventListener('click', () => toggleCodex());
    document.getElementById('btn-codex-close')?.addEventListener('click', () => toggleCodex(false));

    const setAwakenUI = (on: boolean) => { this.btnAwaken.classList.toggle('awakening', on); this.scene.setAwaken(on); };
    this.btnAwaken.addEventListener('pointerdown', (e) => { e.preventDefault(); setAwakenUI(true); });
    window.addEventListener('pointerup', () => setAwakenUI(false));

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') { e.preventDefault(); setAwakenUI(true); }
      else if (e.key >= '1' && e.key <= '5') { this.scene.setPantheonMode(false); this.scene.selectRealm(parseInt(e.key, 10) - 1, true); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') this.scene.selectRealm(this.scene.activeRealm + 1, true);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') this.scene.selectRealm(this.scene.activeRealm - 1, true);
      else if (e.key.toLowerCase() === 'p') this.scene.setPantheonMode(!this.scene.pantheonMode);
      else if (e.key.toLowerCase() === 'c') toggleCodex();
      else if (e.key === 'Escape') toggleCodex(false);
    });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') setAwakenUI(false); });
  }

  public syncRealm(idx: number): void {
    const r = REALMS[idx];
    document.documentElement.style.setProperty('--accent', r.accentHex);
    document.documentElement.style.setProperty('--accent-glow', r.accentHex + '55');
    (document.getElementById('placard-kicker') as HTMLElement).textContent = r.kicker;
    (document.getElementById('placard-greek') as HTMLElement).textContent = r.greek;
    (document.getElementById('placard-title') as HTMLElement).textContent = r.title;
    (document.getElementById('placard-desc') as HTMLElement).textContent = r.desc;
    (document.getElementById('codex-greek') as HTMLElement).textContent = r.greek;
    (document.getElementById('codex-title') as HTMLElement).textContent = r.title;
    (document.getElementById('codex-meta') as HTMLElement).textContent = r.codexMeta;
    (document.getElementById('codex-essay') as HTMLElement).textContent = r.codexEssay;
    this.tabs.forEach((t, i) => t.classList.toggle('active', i === idx));
  }

  public syncMode(pantheon: boolean): void {
    this.btnMode.textContent = pantheon ? 'Mode: Pantheon 360°' : 'Mode: Odyssey';
    this.btnMode.classList.toggle('active', pantheon);
  }

  public syncTelemetry(s: TelemetrySnapshot): void {
    this.rustPill.textContent = `RUST/WASM · ${s.rustMs.toFixed(2)} ms · ${s.fps} FPS`;
    (document.getElementById('st-sidereal') as HTMLElement).textContent = `${s.siderealRad.toFixed(2)} rad`;
    (document.getElementById('st-anomaly') as HTMLElement).textContent = `${s.anomalyRad.toFixed(2)} rad`;
    (document.getElementById('st-saros') as HTMLElement).textContent = `${s.sarosRad.toFixed(2)} rad`;
    (document.getElementById('st-ms') as HTMLElement).textContent = `${s.rustMs.toFixed(2)} ms`;
  }

  private initMagneticCursor(): void {
    const ring = document.getElementById('cursor-ring'), dot = document.getElementById('cursor-dot');
    if (!ring || !dot) return;
    let tx = window.innerWidth / 2, ty = window.innerHeight / 2, rx = tx, ry = ty;
    window.addEventListener('pointermove', (e) => {
      tx = e.clientX; ty = e.clientY;
      dot.style.left = `${tx}px`; dot.style.top = `${ty}px`;
      ring.classList.toggle('active', Boolean((e.target as HTMLElement)?.closest('button')));
    });
    const tick = () => { rx += (tx - rx) * 0.16; ry += (ty - ry) * 0.16; ring.style.left = `${rx}px`; ring.style.top = `${ry}px`; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
}
