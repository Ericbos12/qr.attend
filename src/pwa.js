import { useEffect, useState } from 'react';

let deferredPrompt = null;
let initialized = false;
const listeners = new Set();

function isStandaloneMode() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.matchMedia?.('(display-mode: window-controls-overlay)')?.matches ||
      window.navigator?.standalone === true
  );
}

let installedState = isStandaloneMode();

function notify() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {}
  }
}

export function initPwa() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  installedState = isStandaloneMode();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    notify();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedState = true;
    notify();
  });

  try {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onChange = (e) => {
      if (e.matches) {
        installedState = true;
        deferredPrompt = null;
        notify();
      }
    };
    if (mq.addEventListener) {
      mq.addEventListener('change', onChange);
    } else if (mq.addListener) {
      mq.addListener(onChange);
    }
  } catch {}

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    });
  }
}

export function detectPlatform() {
  if (typeof navigator === 'undefined') {
    return { isMac: false, isWindows: true, isIOS: false, isAndroid: false, isSafari: false, isEdge: false, isChrome: true, isFirefox: false };
  }
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isMac = !isIOS && /Mac/i.test(ua);
  const isWindows = /Win/i.test(ua);
  const isEdge = /Edg\//i.test(ua);
  const isFirefox = /Firefox\//i.test(ua);
  const isChrome = !isEdge && /Chrome\//i.test(ua);
  const isSafari = !isChrome && !isEdge && /Safari\//i.test(ua);
  return { isMac, isWindows, isIOS, isAndroid, isSafari, isEdge, isChrome, isFirefox };
}

export function usePwaInstall() {
  const [, setTick] = useState(0);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    initPwa();
    const onUpdate = () => setTick((t) => t + 1);
    listeners.add(onUpdate);
    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  async function promptInstall() {
    if (installedState) return 'installed';
    if (!deferredPrompt) return 'manual';
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        deferredPrompt = null;
        installedState = true;
        notify();
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'manual';
    } finally {
      setInstalling(false);
    }
  }

  return {
    isInstalled: installedState,
    canPromptNative: Boolean(deferredPrompt) && !installedState,
    installing,
    promptInstall,
    platform: detectPlatform(),
  };
}
