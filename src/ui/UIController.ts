import { REALMS } from '../data/realms';
import { GreekAudioEngine } from '../engine/GreekAudio';
import { PantheonScene, TelemetrySnapshot } from '../engine/PantheonScene';

export class UIController {
  private spineNodes: HTMLButtonElement[] = [];
  private spineFill: HTMLElement;
  private spineDepth: HTMLElement;
  private placard: HTMLElement;
  private btnTour: HTMLButtonElement;
  private btnSound: HTMLButtonElement;
  private btnAwaken: HTMLButtonElement;
  private btnCodex: HTMLButtonElement;
  private codexDrawer: HTMLElement;
  private rustPill: HTMLElement;

  constructor(private scene: PantheonScene, private audio: GreekAudioEngine) {
    this.spineFill = document.getElementById('spine-fill') as HTMLElement;
    this.spineDepth = document.getElementById('spine-depth') as HTMLElement;
    this.placard = document.getElementById('placard') as HTMLElement;
    this.btnTour = document.getElementById('btn-tour') as HTMLButtonElement;
    this.btnSound = document.getElementById('btn-sound') as HTMLButtonElement;
    this.btnAwaken = document.getElementById('btn-awaken') as HTMLButtonElement;
    this.btnCodex = document.getElementById('btn-codex') as HTMLButtonElement;
    this.codexDrawer = document.getElementById('codex-drawer') as HTMLElement;
    this.rustPill = document.getElementById('rust-pill') as HTMLElement;

    this.buildOdysseySpine();
    this.bindControls();
    this.initMagneticCursor();
    this.syncRealm(0);
  }

  private buildOdysseySpine(): void {
    const container = document.getElementById('spine-nodes') as HTMLElement;
    container.innerHTML = '';
    this.spineNodes = REALMS.map((r, i) => {
      const btn = document.createElement('button');
      btn.className = 'spine-node' + (i === 0 ? ' active' : '');
      btn.innerHTML = `
        <span class="node-label">${r.shortName}</span>
        <span class="node-dot">${r.numeral}</span>
      `;
      btn.addEventListener('click', () => {
        this.scene.autoFly = false;
        this.syncAutoFlyUI();
        this.scene.flyToRealm(i, true);
      });
      container.appendChild(btn);
      return btn;
    });
  }

  private syncAutoFlyUI(): void {
    this.btnTour.textContent = this.scene.autoFly ? 'Auto-Fly: On' : 'Auto-Fly: Off';
    this.btnTour.classList.toggle('active', this.scene.autoFly);
  }

  private bindControls(): void {
    const veil = document.getElementById('entry-veil') as HTMLElement;
    if (new URLSearchParams(window.location.search).has('realm')) veil.classList.add('hidden');
    const enter = (withSound: boolean) => {
      veil.classList.add('hidden');
      this.scene.hasEntered = true;
      if (withSound) {
        this.audio.setEnabled(true);
        this.btnSound.textContent = 'Sound: On';
        this.btnSound.classList.add('active');
        this.audio.playChordBurst(this.scene.activeRealm);
      }
    };
    document.getElementById('btn-enter-sound')?.addEventListener('click', () => enter(true));
    document.getElementById('btn-enter-silent')?.addEventListener('click', () => enter(false));

    this.btnSound.addEventListener('click', () => {
      const next = !this.audio.enabled;
      this.audio.setEnabled(next);
      this.btnSound.textContent = next ? 'Sound: On' : 'Sound: Off';
      this.btnSound.classList.toggle('active', next);
    });

    this.btnTour.addEventListener('click', () => {
      this.scene.autoFly = !this.scene.autoFly;
      this.syncAutoFlyUI();
    });

    const toggleCodex = (force?: boolean) => {
      const open = force !== undefined ? force : !this.codexDrawer.classList.contains('open');
      this.codexDrawer.classList.toggle('open', open);
      this.codexDrawer.setAttribute('aria-hidden', String(!open));
      this.btnCodex.classList.toggle('active', open);
    };
    this.btnCodex.addEventListener('click', () => toggleCodex());
    document.getElementById('btn-codex-close')?.addEventListener('click', () => toggleCodex(false));

    const setAwakenUI = (on: boolean) => {
      this.btnAwaken.classList.toggle('awakening', on);
      this.scene.setAwaken(on);
    };
    this.btnAwaken.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      setAwakenUI(true);
    });
    window.addEventListener('pointerup', () => setAwakenUI(false));

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        setAwakenUI(true);
      } else if (e.key >= '1' && e.key <= '5') {
        this.scene.autoFly = false;
        this.syncAutoFlyUI();
        this.scene.flyToRealm(parseInt(e.key, 10) - 1, true);
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        this.scene.autoFly = false;
        this.syncAutoFlyUI();
        this.scene.flyToRealm(this.scene.activeRealm + 1, true);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        this.scene.autoFly = false;
        this.syncAutoFlyUI();
        this.scene.flyToRealm(this.scene.activeRealm - 1, true);
      } else if (e.key.toLowerCase() === 'c') {
        toggleCodex();
      } else if (e.key === 'Escape') {
        toggleCodex(false);
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') setAwakenUI(false);
    });
  }

  public syncRealm(idx: number): void {
    const r = REALMS[idx];
    document.documentElement.style.setProperty('--accent', r.accentHex);
    document.documentElement.style.setProperty('--accent-glow', r.accentHex + '55');
    (document.getElementById('placard-kicker') as HTMLElement).textContent = r.kicker.replace('REALM', 'SANCTUARY');
    (document.getElementById('placard-greek') as HTMLElement).textContent = r.greek;
    (document.getElementById('placard-title') as HTMLElement).textContent = r.title;
    (document.getElementById('placard-desc') as HTMLElement).textContent = r.desc;

    (document.getElementById('codex-greek') as HTMLElement).textContent = r.greek;
    (document.getElementById('codex-title') as HTMLElement).textContent = r.title;
    (document.getElementById('codex-meta') as HTMLElement).textContent = r.codexMeta;
    (document.getElementById('codex-essay') as HTMLElement).textContent = r.codexEssay;

    this.spineNodes.forEach((n, i) => n.classList.toggle('active', i === idx));
  }

  public syncMode(_pantheon: boolean): void {
    // Unified continuous 3D Odyssey world
  }

  public syncTelemetry(s: TelemetrySnapshot): void {
    this.rustPill.textContent = `RUST/WASM · ${s.rustMs.toFixed(2)} ms · ${s.fps} FPS`;
    (document.getElementById('st-sidereal') as HTMLElement).textContent = `${s.siderealRad.toFixed(2)} rad`;
    (document.getElementById('st-anomaly') as HTMLElement).textContent = `${s.anomalyRad.toFixed(2)} rad`;
    (document.getElementById('st-saros') as HTMLElement).textContent = `${s.sarosRad.toFixed(2)} rad`;
    (document.getElementById('st-ms') as HTMLElement).textContent = `${s.rustMs.toFixed(2)} ms`;

    const pct = Math.round(s.progress * 100);
    this.spineFill.style.height = `${Math.max(2, pct)}%`;
    this.spineDepth.textContent = `${String(pct).padStart(2, '0')}%`;

    // Breathe editorial typography softly based on 3D proximity to sanctuary
    const op = 0.35 + s.realmProximity * 0.65;
    this.placard.style.opacity = op.toFixed(2);
    this.syncAutoFlyUI();
  }

  private initMagneticCursor(): void {
    const ring = document.getElementById('cursor-ring');
    const dot = document.getElementById('cursor-dot');
    if (!ring || !dot) return;

    let tx = window.innerWidth / 2;
    let ty = window.innerHeight / 2;
    let rx = tx;
    let ry = ty;

    window.addEventListener('pointermove', (e) => {
      tx = e.clientX;
      ty = e.clientY;
      dot.style.left = `${tx}px`;
      dot.style.top = `${ty}px`;
      const overBtn = Boolean((e.target as HTMLElement)?.closest('button'));
      ring.classList.toggle('active', overBtn);
    });

    const tick = () => {
      rx += (tx - rx) * 0.16;
      ry += (ty - ry) * 0.16;
      ring.style.left = `${rx}px`;
      ring.style.top = `${ry}px`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
