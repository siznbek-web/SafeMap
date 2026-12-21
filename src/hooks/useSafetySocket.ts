import { useCallback, useEffect, useRef, useState } from 'react';
import type { SafetyStateSnapshot, WsServerMessage } from '../types/safety.ts';
import { applyWsMessage } from '../utils/safetyLogic.ts';

const EMPTY_STATE: SafetyStateSnapshot = {
  incidents: [],
  patrols: [],
  alerts: [],
  lastAiReport: null,
  connectedClients: 0,
};

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export function useSafetySocket() {
  const [state, setState] = useState<SafetyStateSnapshot>(EMPTY_STATE);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const attemptsRef = useRef(0);
  const unmountedRef = useRef(false);

  const fetchSnapshot = useCallback(async () => {
    try {
      const response = await fetch('/api/state');
      if (!response.ok) {
        throw new Error('Сервер вернул ошибку загрузки данных.');
      }
      const data = (await response.json()) as SafetyStateSnapshot;
      if (!unmountedRef.current) {
        setState(data);
        setLoadError(null);
      }
    } catch (err) {
      if (!unmountedRef.current) {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Не удалось загрузить оперативную сводку.'
        );
      }
    } finally {
      if (!unmountedRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    void fetchSnapshot();

    const connect = () => {
      if (unmountedRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      try {
        const socket = new WebSocket(wsUrl);
        wsRef.current = socket;

        socket.onopen = () => {
          attemptsRef.current = 0;
          if (!unmountedRef.current) {
            setConnectionState('connected');
            setLoadError(null);
          }
        };

        socket.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data as string) as WsServerMessage;
            if (!unmountedRef.current) {
              setState((prev) => applyWsMessage(prev, message));
              setIsLoading(false);
            }
          } catch {
            // Ignore malformed message.
          }
        };

        socket.onclose = () => {
          if (unmountedRef.current) return;
          const nextAttempt = attemptsRef.current + 1;
          attemptsRef.current = nextAttempt;
          if (nextAttempt <= 6) {
            setConnectionState('reconnecting');
            const delayMs = Math.min(8000, 1000 * Math.pow(1.6, nextAttempt - 1));
            reconnectTimerRef.current = window.setTimeout(connect, delayMs);
          } else {
            setConnectionState('offline');
          }
        };

        socket.onerror = () => {
          socket.close();
        };
      } catch {
        setConnectionState('offline');
      }
    };

    connect();

    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [fetchSnapshot]);

  return {
    state,
    isLoading,
    loadError,
    connectionState,
    refetch: fetchSnapshot,
  };
}
