import { useState } from 'preact/hooks';
import { APP_META } from '../config/appMeta';
import { useGameStore } from '../state/gameStore';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 KB (built-in)';
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface AboutModalProps {
  onClearCache: () => void | Promise<void>;
}

export function AboutModal({ onClearCache }: AboutModalProps) {
  const activeModal = useGameStore((s) => s.activeModal);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const stats = useGameStore((s) => s.stats);
  const isOnline = useGameStore((s) => s.isOnline);
  const storageUsedBytes = useGameStore((s) => s.storageUsedBytes);
  const clearCachedThemes = useGameStore((s) => s.clearCachedThemes);
  const setToastMessage = useGameStore((s) => s.setToastMessage);

  const [copiedUpi, setCopiedUpi] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  if (activeModal !== 'about') {
    return null;
  }

  const handleClose = () => setActiveModal('none');

  const handleCopyUpi = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(APP_META.upiId);
      } else {
        const input = document.createElement('textarea');
        input.value = APP_META.upiId;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopiedUpi(true);
      setToastMessage('UPI ID copied to clipboard.');
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      setToastMessage('Could not copy UPI ID.');
    }
  };

  const handleClearThemes = async () => {
    setClearing(true);
    try {
      await clearCachedThemes();
      await onClearCache();
    } finally {
      setClearing(false);
    }
  };

  return (
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <div class="modal-card">
        <div class="modal-header">
          <h2 id="about-modal-title" class="modal-title">
            About
            <span class="badge badge--version">
              {APP_META.appName} v{APP_META.version}
            </span>
          </h2>
          <button
            type="button"
            class="modal-close"
            aria-label="Close About"
            onClick={handleClose}
          >
            ×
          </button>
        </div>

        <div class="modal-body">
          {/* Developer Info & Credits */}
          <div class="section-card">
            <h3 class="section-title">Developer Info &amp; Credits</h3>
            <p class="about-bio">
              Crafted by <strong>{APP_META.developerName}</strong>. {APP_META.developerBio}
            </p>
            <div class="link-list">
              <a
                class="chip-link"
                href={`mailto:${APP_META.contactEmail}`}
              >
                Email: {APP_META.contactEmail}
              </a>
              <a
                class="chip-link"
                href={APP_META.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub
              </a>
              <a
                class="chip-link"
                href={APP_META.portfolioUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Portfolio
              </a>
            </div>
          </div>

          {/* Support Me */}
          <div class="section-card">
            <h3 class="section-title">Support Me</h3>

            <div class="upi-row">
              <span class="upi-id" title={APP_META.upiId}>
                UPI: {APP_META.upiId}
              </span>
              <button
                type="button"
                class="btn-secondary"
                onClick={handleCopyUpi}
              >
                {copiedUpi ? 'Copied!' : 'Copy'}
              </button>
            </div>

            {!isOnline && (
              <p class="offline-notice">
                You are offline. UPI ID is ready to copy, and external payment links require an internet connection.
              </p>
            )}

            <a
              class="chip-link"
              href={APP_META.kofiUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                justifyContent: 'center',
                padding: '10px 14px',
                borderColor: 'rgba(255, 90, 54, 0.36)',
                background: 'rgba(255, 90, 54, 0.14)',
              }}
            >
              Support {APP_META.upiPayeeName} on Ko-fi
            </a>
          </div>

          {/* Local Stats & Storage Manager */}
          <div class="section-card">
            <h3 class="section-title">Local Stats &amp; Storage</h3>

            <div class="stats-grid">
              <div class="stat-tile">
                <div class="stat-tile__value">{stats.currentWinStreak}</div>
                <div class="stat-tile__label">Current Streak</div>
              </div>
              <div class="stat-tile">
                <div class="stat-tile__value">{stats.bestWinStreak}</div>
                <div class="stat-tile__label">Best Streak</div>
              </div>
              <div class="stat-tile">
                <div class="stat-tile__value">{stats.totalChaukas}</div>
                <div class="stat-tile__label">Total Chaukas</div>
              </div>
              <div class="stat-tile">
                <div class="stat-tile__value">{stats.hardAiWins}</div>
                <div class="stat-tile__label">Hard AI Wins</div>
              </div>
            </div>

            <div class="storage-row">
              <span>Cached Themes: <strong>{formatBytes(storageUsedBytes)}</strong></span>
              <button
                type="button"
                class="btn-secondary"
                disabled={clearing}
                onClick={handleClearThemes}
              >
                {clearing ? 'Clearing...' : 'Clear Cached Themes'}
              </button>
            </div>
          </div>

          {/* Privacy Policy Accordion */}
          <div class="section-card">
            <button
              type="button"
              class="accordion-trigger"
              aria-expanded={privacyOpen}
              onClick={() => setPrivacyOpen((prev) => !prev)}
            >
              <span>Privacy Policy</span>
              <span aria-hidden="true">{privacyOpen ? '−' : '+'}</span>
            </button>
            {privacyOpen && (
              <div class="accordion-content">
                <p>
                  Chauka runs with zero telemetry, zero ads, and zero analytics tracking. Your player names, preferences, match stats, and unlocked finishes are stored 100% locally on your device using offline browser storage (IndexedDB and Cache API).
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
