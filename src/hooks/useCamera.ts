import { useCallback, useEffect, useRef, useState } from 'react';
import type { CameraStatus } from '../types';

export interface CameraErrorInfo {
  status: CameraStatus;
  message: string;
}

export function useCamera() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const stopCamera = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => {
        track.stop();
      });
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setStatus('idle');
    setErrorMessage(null);
  }, []);

  const startCamera = useCallback(
    async (preferredFacing: 'environment' | 'user' = facingMode): Promise<CameraErrorInfo | null> => {
      stopCamera();
      setStatus('requesting');
      setErrorMessage(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        const message =
          'Camera is unavailable in this browser. Make sure you are on HTTPS or localhost with a supported browser.';
        setStatus('unavailable');
        setErrorMessage(message);
        return { status: 'unavailable', message };
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: preferredFacing },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch (primaryErr) {
          const domErr = primaryErr as DOMException;
          if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
            throw primaryErr;
          }
          // Retry without strict facing constraint for desktop webcams
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setFacingMode(preferredFacing);
        setStatus('active');
        return null;
      } catch (err) {
        const domErr = err as DOMException;
        if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
          const message =
            'Camera permission denied. Please enable camera access in your browser settings and try again.';
          setStatus('permission-denied');
          setErrorMessage(message);
          return { status: 'permission-denied', message };
        }
        if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
          const message = 'Camera is unavailable. No video input device was detected.';
          setStatus('unavailable');
          setErrorMessage(message);
          return { status: 'unavailable', message };
        }
        const message = 'Unable to initialize the camera stream. Please retry.';
        setStatus('error');
        setErrorMessage(message);
        return { status: 'error', message };
      }
    },
    [facingMode, stopCamera],
  );

  const toggleFacingMode = useCallback(async () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (status === 'active') {
      await startCamera(next);
    }
  }, [facingMode, startCamera, status]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  return {
    videoRef,
    status,
    errorMessage,
    facingMode,
    startCamera,
    stopCamera,
    toggleFacingMode,
  };
}
