import { useEffect, useRef } from 'react';
import type { EnrichedDetection } from '../types';

interface DetectionOverlayProps {
  detections: EnrichedDetection[];
  frameWidth: number;
  frameHeight: number;
  mirrored?: boolean;
}

export function DetectionOverlay({
  detections,
  frameWidth,
  frameHeight,
  mirrored = false,
}: DetectionOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.clientWidth || 640;
    const height = canvas.clientHeight || 360;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (detections.length === 0 || frameWidth <= 0 || frameHeight <= 0) return;

    // Match object-cover scaling between intrinsic video dimensions and container
    const scale = Math.max(width / frameWidth, height / frameHeight);
    const drawnWidth = frameWidth * scale;
    const drawnHeight = frameHeight * scale;
    const offsetX = (width - drawnWidth) / 2;
    const offsetY = (height - drawnHeight) / 2;

    detections.forEach((det, index) => {
      const [bx, by, bw, bh] = det.bbox;
      let x = bx * scale + offsetX;
      const y = by * scale + offsetY;
      const w = bw * scale;
      const h = bh * scale;

      if (mirrored) {
        x = width - (x + w);
      }

      const isPrimary = index === 0;
      const level = det.proximityLevel;
      const strokeColor =
        level === 'danger'
          ? '#ef4444'
          : level === 'close'
            ? '#f59e0b'
            : level === 'medium'
              ? '#22d3ee'
              : '#a78bfa';

      // Crisp bounding box outline (thicker on urgent danger)
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = level === 'danger' ? 4 : level === 'close' ? 3 : isPrimary ? 2.5 : 1.8;
      ctx.strokeRect(x, y, w, h);

      // Subtle fill glow on danger box so it stands out immediately
      if (level === 'danger') {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
        ctx.fillRect(x, y, w, h);
      }

      // Corner reticle ticks
      const tick = Math.min(20, w * 0.25, h * 0.25);
      ctx.lineWidth = level === 'danger' ? 5 : isPrimary ? 4 : 2.5;
      ctx.beginPath();
      // top-left
      ctx.moveTo(x, y + tick);
      ctx.lineTo(x, y);
      ctx.lineTo(x + tick, y);
      // top-right
      ctx.moveTo(x + w - tick, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w, y + tick);
      // bottom-left
      ctx.moveTo(x, y + h - tick);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x + tick, y + h);
      // bottom-right
      ctx.moveTo(x + w - tick, y + h);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x + w, y + h - tick);
      ctx.stroke();

      // Label tag with optional approximate age group and STOP! indicator for danger
      const ageTag =
        det.spokenName === 'person' && det.ageEstimate
          ? ` (~${det.ageEstimate.label})`
          : '';
      const dangerPrefix = level === 'danger' ? 'STOP! ' : '';
      const sourceBadge = det.source === 'enhanced' ? '✦ ' : '';
      const labelText = `${dangerPrefix}${sourceBadge}${det.label}${ageTag} ${det.confidencePercent}% · ${det.direction}`;
      ctx.font = '600 12px "DM Sans", system-ui, sans-serif';
      const textWidth = ctx.measureText(labelText).width;
      const tagHeight = 24;
      const tagWidth = textWidth + 14;
      const tagY = Math.max(4, y - tagHeight - 4);
      const tagX = Math.max(4, Math.min(x, width - tagWidth - 4));

      ctx.fillStyle =
        level === 'danger' ? 'rgba(127, 29, 29, 0.94)' : 'rgba(5, 5, 10, 0.88)';
      ctx.fillRect(tagX, tagY, tagWidth, tagHeight);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = level === 'danger' ? 1.5 : 1;
      ctx.strokeRect(tagX, tagY, tagWidth, tagHeight);

      ctx.fillStyle = '#ffffff';
      ctx.fillText(labelText, tagX + 7, tagY + 16);
    });
  }, [detections, frameWidth, frameHeight, mirrored]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="detection-overlay-canvas"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
