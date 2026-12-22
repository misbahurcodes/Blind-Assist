import type { RefObject } from 'react';
import { CameraOff, Video } from 'lucide-react';
import type { CameraStatus, EnrichedDetection } from '../types';
import { DetectionOverlay } from './DetectionOverlay';

interface CameraViewProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  status: CameraStatus;
  errorMessage: string | null;
  detections: EnrichedDetection[];
  frameSize: { width: number; height: number };
  facingMode: 'environment' | 'user';
}

export function CameraView({
  videoRef,
  status,
  errorMessage,
  detections,
  frameSize,
  facingMode,
}: CameraViewProps) {
  const isActive = status === 'active';
  const isError =
    status === 'permission-denied' || status === 'unavailable' || status === 'error';

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[#07070d]">
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        aria-label="Live camera preview used for local object detection"
        className={`h-full w-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''} ${
          isActive ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {isActive && (
        <DetectionOverlay
          detections={detections}
          frameWidth={frameSize.width}
          frameHeight={frameSize.height}
          mirrored={facingMode === 'user'}
        />
      )}

      {/* Subtle directional zone markers when camera is active */}
      {isActive && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 grid grid-cols-3"
        >
          <div className="flex items-end justify-center border-r border-white/10 pb-2">
            <span className="font-mono text-[11px] font-medium text-white/75">Left</span>
          </div>
          <div className="flex items-end justify-center border-r border-white/10 pb-2">
            <span className="font-mono text-[11px] font-medium text-[#22D3EE]/90">
              Ahead
            </span>
          </div>
          <div className="flex items-end justify-center pb-2">
            <span className="font-mono text-[11px] font-medium text-white/75">Right</span>
          </div>
        </div>
      )}

      {!isActive && (
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          {isError ? (
            <>
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] text-[var(--danger)]">
                <CameraOff className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="mt-4 font-display text-lg font-semibold text-white">
                {status === 'permission-denied'
                  ? 'Camera Permission Denied'
                  : 'Camera Unavailable'}
              </p>
              <p className="mt-2 max-w-md text-sm text-[#A1A1AA]">
                {errorMessage || 'Check browser camera permissions and try again.'}
              </p>
            </>
          ) : status === 'requesting' ? (
            <>
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#22D3EE]/40 bg-[#22D3EE]/10 text-[#22D3EE]">
                <Video className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="mt-4 font-display text-lg font-semibold text-white">
                Requesting camera access...
              </p>
              <p className="mt-2 max-w-sm text-sm text-[#A1A1AA]">
                Approve the browser permission prompt to start local visual guidance.
              </p>
            </>
          ) : (
            <>
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[#101018] text-[#A1A1AA]">
                <Video className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="mt-4 font-display text-lg font-semibold text-white">
                Camera is ready
              </p>
              <p className="mt-2 max-w-md text-sm text-[#A1A1AA]">
                Select Start Assistance to open your camera for real-time on-device
                detection. Optional Deep Scan sends single snapshots only when signed in
                and enabled.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
