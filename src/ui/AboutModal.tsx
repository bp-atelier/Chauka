import { useEffect, useRef, useState } from 'preact/hooks';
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
  const [tipOpen, setTipOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (activeModal !== 'about') {
      setTipOpen(false);
      setCopiedUpi(false);
    }
  }, [activeModal]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (activeModal !== 'about') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (tipOpen) {
          setTipOpen(false);
        } else {
          setActiveModal('none');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal, tipOpen, setActiveModal]);

  if (activeModal !== 'about') {
    return null;
  }

  const handleClose = () => {
    setTipOpen(false);
    setActiveModal('none');
  };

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
      setToastMessage('UPI ID copied');
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedUpi(false);
        copyTimerRef.current = null;
      }, 1800);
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

  const qrSrc = `${import.meta.env.BASE_URL}upi-qr.png`;

  return (
    <div
      class="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={tipOpen ? 'tip-modal-title' : 'about-modal-title'}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          if (tipOpen) {
            setTipOpen(false);
          } else {
            handleClose();
          }
        }
      }}
    >
      {tipOpen ? (
        <div class="modal-card tip-card">
          <button
            type="button"
            class="modal-close tip-close"
            aria-label="Close Send a Tip"
            onClick={() => setTipOpen(false)}
          >
            ×
          </button>

          <div class="tip-header">
            <span class="tip-kicker">With Gratitude</span>
            <h2 id="tip-modal-title" class="tip-title">
              Send a Tip
            </h2>
            <p class="tip-intro">
              If you enjoy playing Chauka, a small tip helps support future updates and new indie apps.
            </p>
          </div>

          <div class="tip-qr-card">
            <img
              src={qrSrc}
              alt="UPI QR code for Bishal Poonia"
              class="tip-qr-img"
              width={156}
              height={156}
              decoding="async"
            />
            <span class="tip-qr-caption">{APP_META.upiApps}</span>
          </div>

          <div class="tip-details">
            <div class="tip-detail-row">
              <span class="tip-detail-label">Payee Name</span>
              <span class="tip-detail-value">{APP_META.upiPayeeName}</span>
            </div>
            <div class="tip-detail-row">
              <span class="tip-detail-label">UPI ID</span>
              <span class="tip-detail-upi">
                <code class="upi-id" title={APP_META.upiId}>
                  {APP_META.upiId}
                </code>
                <button
                  type="button"
                  class={`btn-copy ${copiedUpi ? 'btn-copy--copied' : ''}`}
                  onClick={handleCopyUpi}
                >
                  {copiedUpi ? '✓ Copied' : 'Copy'}
                </button>
              </span>
            </div>
            <div class="tip-detail-row">
              <span class="tip-detail-label">Note</span>
              <span class="tip-detail-value">{APP_META.upiNote}</span>
            </div>
          </div>

          <p class="tip-offline-note" style="margin-top: 8px; margin-bottom: 8px;">
            In India? Scan with any UPI app, or copy the UPI ID and paste it in Paytm / PhonePe / GPay / BHIM. Outside India or paying by card/PayPal? Use Buy Me a Coffee.
          </p>

          <div class="tip-actions" style="grid-template-columns: 1fr;">
            <a
              class="tip-action-btn tip-action-btn--coffee"
              href={APP_META.buyMeACoffeeUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Buy Me a Coffee
            </a>
          </div>

          {!isOnline && (
            <p class="tip-offline-note">
              You are offline. The QR code and UPI ID work anytime; external links need internet.
            </p>
          )}

          <p class="tip-closing">
            Thank you sincerely for your kindness and support.
          </p>
        </div>
      ) : (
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
            {/* Developer Info & Support */}
            <div class="section-card">
              <h3 class="section-title">Developer Info &amp; Credits</h3>
              <p class="about-bio">
                Crafted by <strong>{APP_META.developerName}</strong>. {APP_META.developerBio}
              </p>
              <div class="support-btn-grid">
                <a
                  class="support-btn support-btn--website"
                  href={APP_META.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  My Website
                </a>
                <button
                  type="button"
                  class="support-btn support-btn--tip"
                  onClick={() => setTipOpen(true)}
                >
                  Send a Tip
                </button>
              </div>
              <div class="link-list">
                <a
                  class="chip-link"
                  href={APP_META.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  GitHub Source
                </a>
              </div>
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
      )}
    </div>
  );
}
