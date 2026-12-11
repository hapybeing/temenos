import './styles/main.css';
import { RustKernel } from './engine/wasmBridge';
import { GreekAudioEngine } from './engine/GreekAudio';
import { PantheonScene } from './engine/PantheonScene';
import { UIController } from './ui/UIController';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
  const rust = await RustKernel.load();
  const audio = new GreekAudioEngine();

  let ui: UIController | null = null;
  const scene = new PantheonScene(canvas, rust, audio, {
    onRealmChanged: (idx) => ui?.syncRealm(idx),
    onModeChanged: (pantheon) => ui?.syncMode(pantheon),
    onTelemetry: (snap) => ui?.syncTelemetry(snap)
  });

  ui = new UIController(scene, audio);
}

void bootstrap();
