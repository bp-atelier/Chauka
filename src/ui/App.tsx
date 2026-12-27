import { useEffect, useRef } from 'preact/hooks';
import type { GameSettings } from '../types/contracts';
import { useGameStore } from '../state/gameStore';
import { HudOverlay } from './HudOverlay';
import { VictoryBanner } from './VictoryBanner';
import { SettingsModal } from './SettingsModal';
import { AboutModal } from './AboutModal';
import './styles.css';

export interface AppProps {
  onCanvasReady?: (canvas: HTMLCanvasElement) => void;
  onRematch?: () => void;
  onRestartMatch?: () => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onResetView?: () => void;
  onSettingsChange?: (settings: GameSettings) => void;
  onApplyUpdate?: () => void;
  onClearCache?: () => void | Promise<void>;
}

const noop = () => {};

export function App({
  onCanvasReady = noop,
  onRematch = noop,
  onRestartMatch = noop,
  onZoomIn = noop,
  onZoomOut = noop,
  onResetView = noop,
  onSettingsChange = noop,
  onApplyUpdate = noop,
  onClearCache = noop,
}: AppProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const hydrate = useGameStore((s) => s.hydrate);
  const setIsOnline = useGameStore((s) => s.setIsOnline);
  const isOnline = useGameStore((s) => s.isOnline);
  const updateAvailable = useGameStore((s) => s.updateAvailable);
  const toastMessage = useGameStore((s) => s.toastMessage);
  const setToastMessage = useGameStore((s) => s.setToastMessage);
  const activeModal = useGameStore((s) => s.activeModal);
  const refreshStorageInfo = useGameStore((s) => s.refreshStorageInfo);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (canvasRef.current) {
      onCanvasReady(canvasRef.current);
    }
  }, [onCanvasReady]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [setIsOnline]);

  useEffect(() => {
    if (activeModal === 'about') {
      void refreshStorageInfo();
    }
  }, [activeModal, refreshStorageInfo]);

  useEffect(() => {
    if (!toastMessage) {
      return;
    }
    const timer = window.setTimeout(() => {
      setToastMessage(null);
    }, 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage, setToastMessage]);

  const showToastStack = !isOnline || updateAvailable || Boolean(toastMessage);

  return (
    <div class="chauka-root">
      <canvas id="chauka-canvas" ref={canvasRef} />

      <HudOverlay
        onZoomIn={onZoomIn}
        onZoomOut={onZoomOut}
        onResetView={onResetView}
      />

      <VictoryBanner onRematch={onRematch} />

      <SettingsModal
        onSettingsChange={onSettingsChange}
        onRestartMatch={onRestartMatch}
      />

      <AboutModal onClearCache={onClearCache} />

      {showToastStack && (
        <div class="toast-stack" aria-live="polite">
          {!isOnline && (
            <div class="toast toast--offline" role="status">
              <span>Offline mode — Chauka plays fully offline.</span>
            </div>
          )}

          {updateAvailable && (
            <div class="toast toast--update" role="status">
              <span>A new version of Chauka is ready.</span>
              <button
                type="button"
                class="toast__action"
                onClick={onApplyUpdate}
              >
                Update
              </button>
            </div>
          )}

          {toastMessage && (
            <div class="toast" role="status">
              <span>{toastMessage}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
