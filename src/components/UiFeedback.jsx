/**
 * Toast notification provider and confirmation dialog context helpers.
 */
import React, { createContext, useCallback, useContext, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, AlertCircle, Info, X, AlertTriangle } from 'lucide-react';
import { MotionModal, SPRING_SMOOTH, SPRING_MICRO } from '../motion';

const FeedbackContext = createContext(null);

export function FeedbackProvider({ children }) {
  const prefersReduced = useReducedMotion();
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback((message, type = 'info', durationMs = 3400) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    if (durationMs > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
    }
  }, []);

  const confirm = useCallback(({ title, message, confirmLabel = 'Confirm', danger = false }) => {
    return new Promise((resolve) => {
      setConfirmState({ title, message, confirmLabel, danger, resolve });
    });
  }, []);

  const handleConfirmChoice = (choice) => {
    if (confirmState) {
      confirmState.resolve(choice);
      setConfirmState(null);
    }
  };

  return (
    <FeedbackContext.Provider value={{ toast, confirm }}>
      {children}

      {/* Animated Toast Stack (spring enter/exit + swipe-to-dismiss) */}
      <div className="toast-stack" aria-live="polite">
        <AnimatePresence mode="popLayout" initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              className={`toast toast-${t.type} motion-toast`}
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.95 }}
              animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: 28, scale: 0.96 }}
              transition={SPRING_SMOOTH}
              drag={prefersReduced ? false : 'x'}
              dragConstraints={{ left: 0, right: 160 }}
              dragElastic={{ left: 0.05, right: 0.45 }}
              onDragEnd={(_, info) => {
                if (info.offset.x > 72 || info.velocity.x > 300) {
                  dismissToast(t.id);
                }
              }}
            >
              <span className="toast-icon">
                {t.type === 'success' ? (
                  <CheckCircle2 size={16} />
                ) : t.type === 'error' ? (
                  <AlertCircle size={16} />
                ) : (
                  <Info size={16} />
                )}
              </span>
              <span className="toast-msg">{t.message}</span>
              <motion.button
                type="button"
                className="toast-close"
                whileTap={{ scale: 0.88 }}
                transition={SPRING_MICRO}
                onClick={() => dismissToast(t.id)}
                aria-label="Dismiss notification"
              >
                <X size={14} />
              </motion.button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Custom In-App Confirmation Dialog with Spring Enter & Exit */}
      <MotionModal
        open={Boolean(confirmState)}
        onClose={() => handleConfirmChoice(false)}
        role="alertdialog"
      >
        {confirmState && (
          <>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div className={`confirm-icon ${confirmState.danger ? 'danger' : ''}`}>
                  <AlertTriangle size={16} />
                </div>
                <h3 className="modal-title">{confirmState.title || 'Please Confirm'}</h3>
              </div>
              <button
                type="button"
                className="btn btn-ghost icon-btn"
                onClick={() => handleConfirmChoice(false)}
                aria-label="Cancel confirmation dialog"
              >
                <X size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
            <p style={{ fontSize: '0.9rem', color: 'var(--ink-secondary)', lineHeight: 1.55, marginBottom: 22 }}>
              {confirmState.message}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleConfirmChoice(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`btn ${confirmState.danger ? 'btn-danger-solid' : 'btn-primary'}`}
                onClick={() => handleConfirmChoice(true)}
                autoFocus
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </>
        )}
      </MotionModal>
    </FeedbackContext.Provider>
  );
}

export function useFeedback() {
  const ctx = useContext(FeedbackContext);
  if (!ctx) {
    throw new Error('useFeedback must be used within FeedbackProvider');
  }
  return ctx;
}
