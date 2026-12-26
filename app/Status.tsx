"use client";

import { useEffect, useRef } from "react";
import { Mark } from "./Interface";
import styles from "./status.module.css";

type StatusProps = {
  loading: boolean;
  error: string;
  dismiss: () => void;
};

const ERROR_MS = 8000;

export function Status({ loading, error, dismiss }: StatusProps) {
  const dismissRef = useRef(dismiss);
  useEffect(() => {
    dismissRef.current = dismiss;
  });

  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => dismissRef.current(), ERROR_MS);
    return () => window.clearTimeout(timer);
  }, [error]);

  return (
    <>
      {loading && (
        <div className={styles.loading} role="status" aria-live="polite">
          <Mark />
          <p className={styles.label}>Getting your room ready</p>
        </div>
      )}
      {error && (
        <div className={styles.toast} role="alert">
          <p className={styles.message}>{error}</p>
          <button type="button" className={styles.close} onClick={dismiss}>
            Dismiss
          </button>
        </div>
      )}
    </>
  );
}
