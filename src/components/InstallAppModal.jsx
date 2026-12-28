/**
 * Modal guiding users through installing AttendLoop as a Progressive Web App (PWA).
 */
import React from 'react';
import { CheckCircle2, Download, Monitor, Share, Smartphone, X } from 'lucide-react';
import { MotionModal } from '../motion';
import BrandLogo from './BrandLogo';

export default function InstallAppModal({
  open,
  onClose,
  pwa,
}) {
  const { isInstalled, canPromptNative, installing, promptInstall, platform } = pwa;

  async function handleNativeInstall() {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      onClose?.();
    }
  }

  let steps = [];
  let headline = 'Add AttendLoop to your Desktop';
  let subtitle =
    'Open AttendLoop directly from your desktop or taskbar in its own app window, with no browser tabs in the way when projecting QR codes.';

  if (platform.isIOS) {
    headline = 'Add AttendLoop to your Home Screen';
    subtitle = 'Open AttendLoop like a native app right from your iPhone or iPad Home Screen.';
    steps = [
      'Tap the Share button at the bottom (or top) of Safari.',
      'Scroll down and tap "Add to Home Screen".',
      'Tap "Add" in the top-right corner to place AttendLoop on your screen.',
    ];
  } else if (platform.isAndroid) {
    headline = 'Install AttendLoop on your Phone';
    subtitle = 'Add AttendLoop to your Android home screen for instant one-tap access before class.';
    steps = [
      'Tap the three-dot menu (⋮) in the top-right corner of Chrome.',
      'Tap "Install app" or "Add to Home screen".',
      'Confirm by tapping "Install".',
    ];
  } else if (platform.isSafari && platform.isMac) {
    steps = [
      'In Safari’s top menu bar, click File → Add to Dock…',
      'Or click the Share icon in the toolbar and choose "Add to Dock".',
      'Click "Add". AttendLoop will appear in your Mac Dock and Applications.',
    ];
  } else if (platform.isEdge) {
    steps = [
      'Click the "App available" icon on the right side of the Edge address bar (or open Menu ⋯ → Apps).',
      'Click "Install AttendLoop" and confirm "Install".',
      'Check "Create Desktop shortcut" or "Pin to taskbar" for one-click access before every lecture.',
    ];
  } else if (platform.isFirefox) {
    steps = [
      'Firefox does not have a built-in desktop app installer.',
      'For the best one-click Desktop App experience, open this page in Google Chrome or Microsoft Edge and click "Add to Desktop".',
      'Or drag the padlock icon in the address bar straight onto your Desktop to create a shortcut.',
    ];
  } else {
    steps = [
      'Click the Install icon (computer with a down arrow) on the right side of the Chrome address bar.',
      'Or open the browser menu (⋮) → Cast, save, and share → Install AttendLoop…',
      'Click "Install" to add AttendLoop directly to your Desktop and Start Menu / Dock.',
    ];
  }

  return (
    <MotionModal
      open={open}
      onClose={onClose}
      style={{ maxWidth: 460 }}
      ariaLabelledBy="install-app-modal-title"
    >
      <div className="modal-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="confirm-icon" aria-hidden="true">
            {platform.isIOS || platform.isAndroid ? <Smartphone size={16} /> : <Monitor size={16} />}
          </div>
          <h2 id="install-app-modal-title" className="modal-title">
            {headline}
          </h2>
        </div>
        <button
          type="button"
          className="btn btn-ghost icon-btn"
          onClick={onClose}
          aria-label="Close install dialog"
        >
          <X size={16} />
        </button>
      </div>

      <div className="install-modal-brand-banner">
        <BrandLogo size={28} />
        <span className="install-modal-badge">Desktop &amp; Mobile App</span>
      </div>

      {isInstalled ? (
        <div className="alert alert-success" style={{ marginBottom: 18 }}>
          <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
          <span>AttendLoop is already installed on this device.</span>
        </div>
      ) : (
        <>
          <p style={{ fontSize: '0.88rem', color: 'var(--ink-secondary)', lineHeight: 1.6, marginBottom: 16 }}>
            {subtitle}
          </p>

          {canPromptNative ? (
            <div style={{ marginBottom: 16 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%', justifyContent: 'center', padding: '11px 16px' }}
                onClick={handleNativeInstall}
                disabled={installing}
              >
                <Download size={16} />
                <span>{installing ? 'Opening installer...' : 'Install AttendLoop now'}</span>
              </button>
            </div>
          ) : (
            <ol className="install-steps-list">
              {steps.map((step, idx) => (
                <li key={idx}>
                  <span className="install-step-num" aria-hidden="true">
                    {idx + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          )}

          {platform.isIOS && (
            <div className="install-tip-row">
              <Share size={14} />
              <span>Tip: Open this page in Safari on iPhone or iPad to add it to your Home Screen.</span>
            </div>
          )}
        </>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </MotionModal>
  );
}
