// src/hooks/useRateLimit.ts
import { useRef, useState, useCallback } from 'react';
import { showAlert } from '@/src/utils/alert';

/**
 * Limitador de peticiones anti doble-envío para formularios.
 * Bloquea reenvíos durante `cooldownMs` milisegundos tras cada ejecución.
 */
export function useRateLimit(cooldownMs = 2000) {
  const lastRunRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);
  const [isCoolingDown, setIsCoolingDown] = useState(false);

  const runGuarded = useCallback(
    async <T,>(action: () => Promise<T>, label = 'esta operación'): Promise<T | undefined> => {
      const now = Date.now();
      if (inFlightRef.current) return undefined;

      const elapsed = now - lastRunRef.current;
      if (lastRunRef.current > 0 && elapsed < cooldownMs) {
        const waitSec = Math.ceil((cooldownMs - elapsed) / 1000);
        showAlert('Espera un momento', `Por seguridad, aguarda ${waitSec}s antes de reintentar ${label}.`);
        return undefined;
      }

      inFlightRef.current = true;
      lastRunRef.current = now;
      setIsCoolingDown(true);

      try {
        return await action();
      } finally {
        inFlightRef.current = false;
        setTimeout(() => {
          setIsCoolingDown(false);
        }, cooldownMs);
      }
    },
    [cooldownMs]
  );

  return { isCoolingDown, runGuarded };
}
