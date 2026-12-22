import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface IntroLoaderProps {
  onComplete: () => void;
}

export function IntroLoader({ onComplete }: IntroLoaderProps) {
  const reducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const logoRef = useRef<HTMLDivElement | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (reducedMotion || params.get('autostart') === '1') {
      setHidden(true);
      onComplete();
      return;
    }

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        onComplete: () => {
          setHidden(true);
          onComplete();
        },
      });

      tl.fromTo(
        '.loader-particle',
        {
          opacity: 0,
          scale: 0.2,
          x: (i) => Math.cos(i * 0.9) * 140,
          y: (i) => Math.sin(i * 0.9) * 90,
        },
        {
          opacity: 0.9,
          scale: 1,
          x: 0,
          y: 0,
          duration: 0.72,
          stagger: 0.025,
          ease: 'power3.out',
        },
      )
        .fromTo(
          logoRef.current,
          { opacity: 0, scale: 0.94 },
          { opacity: 1, scale: 1, duration: 0.55, ease: 'power2.out' },
          '-=0.45',
        )
        .to(containerRef.current, {
          opacity: 0,
          duration: 0.45,
          delay: 0.35,
          ease: 'power2.inOut',
        });
    }, containerRef);

    return () => ctx.revert();
  }, [reducedMotion, onComplete]);

  if (hidden) return null;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#050505]"
    >
      <div className="relative flex flex-col items-center justify-center">
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          {Array.from({ length: 18 }).map((_, idx) => (
            <span
              key={idx}
              className="loader-particle absolute h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: idx % 2 === 0 ? '#8B5CF6' : '#22D3EE',
              }}
            />
          ))}
        </div>
        <div ref={logoRef} className="relative text-center">
          <div className="font-display text-3xl font-semibold tracking-[0.14em] text-white sm:text-4xl">
            BLIND ASSIST
          </div>
          <p className="mt-2 text-xs text-[#A1A1AA]">
            Preparing spatial audio interface
          </p>
        </div>
      </div>
    </div>
  );
}
