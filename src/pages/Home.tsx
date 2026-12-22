import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowRight,
  Compass,
  Eye,
  Lock,
  Radio,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import { GlassHero } from '../components/GlassHero';
import { useAuth } from '../hooks/useAuth';
import { useReducedMotion } from '../hooks/useReducedMotion';

gsap.registerPlugin(ScrollTrigger);

interface HomeProps {
  onNavigate: (path: string, sectionId?: string) => void;
}

const FEATURES = [
  {
    icon: Eye,
    title: 'Real-Time Object Detection',
    description:
      'Runs the TensorFlow.js COCO-SSD model directly in your browser to identify people, chairs, doors, vehicles, phones, and everyday items.',
    span: 'lg:col-span-2',
  },
  {
    icon: Volume2,
    title: 'Intelligent Voice Assistance',
    description:
      'Uses natural Web Speech synthesis with adjustable speed, volume, and smart anti-repetition cooldowns.',
    span: 'lg:col-span-1',
  },
  {
    icon: Compass,
    title: 'Direction Awareness',
    description:
      'Divides the live camera frame into left, ahead, and right zones based on each bounding box center.',
    span: 'lg:col-span-1',
  },
  {
    icon: Radio,
    title: 'Distance Estimation',
    description:
      'Offers rough visual closeness cues from relative object size while transparently communicating monocular camera limits.',
    span: 'lg:col-span-2',
  },
  {
    icon: ShieldCheck,
    title: 'Accessible Interface',
    description:
      'Built with semantic HTML, keyboard focus rings, ARIA live announcements, large touch targets, and an optional high-contrast theme.',
    span: 'lg:col-span-2',
  },
  {
    icon: Lock,
    title: 'Privacy-Focused Experience',
    description:
      'Camera frames stay on your device for local inference. No video footage or snapshots are ever uploaded or stored.',
    span: 'lg:col-span-1',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Open Blind Assist',
    description: 'Launch the platform from your smartphone, tablet, or desktop browser.',
  },
  {
    step: '02',
    title: 'Activate your device camera',
    description: 'Grant camera permission only when you press Start Assistance.',
  },
  {
    step: '03',
    title: 'AI detects surrounding objects',
    description: 'On-device TensorFlow.js identifies visible objects continuously.',
  },
  {
    step: '04',
    title: 'Identify approximate position',
    description: 'The system maps each object to left, ahead, or right with rough closeness.',
  },
  {
    step: '05',
    title: 'Listen to clear voice guidance',
    description: 'Spoken descriptions summarize the most important objects without clutter.',
  },
];

export function Home({ onNavigate }: HomeProps) {
  const { user, isConfigured } = useAuth();
  const pageRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (reducedMotion || !pageRef.current) return;

    const ctx = gsap.context(() => {
      gsap.from('.hero-stagger', {
        y: 20,
        opacity: 0,
        duration: 0.7,
        stagger: 0.08,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });

      gsap.utils.toArray<HTMLElement>('.reveal-section').forEach((section) => {
        gsap.from(section, {
          y: 24,
          opacity: 0,
          duration: 0.65,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: section,
            start: 'top 86%',
            once: true,
          },
        });
      });
    }, pageRef);

    return () => ctx.revert();
  }, [reducedMotion]);

  return (
    <main id="main-content" ref={pageRef} className="overflow-x-clip">
      {/* Hero Section */}
      <section
        id="top"
        className="relative mx-auto max-w-7xl px-4 pb-20 pt-10 sm:px-6 lg:px-8 lg:pb-28 lg:pt-14"
      >
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-6">
            <h1 className="hero-stagger font-display text-[clamp(2.5rem,5vw,4.25rem)] font-semibold leading-[1.06] tracking-tight text-white">
              See The World Through Sound.
            </h1>

            <p className="hero-stagger mt-6 max-w-xl text-base leading-relaxed text-[#D4D4D8] sm:text-lg">
              An intelligent AI companion that helps you understand your surroundings
              through real-time object detection and voice guidance.
            </p>

            <div className="hero-stagger mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() =>
                  onNavigate(user ? '/dashboard' : isConfigured ? '/signup' : '/assistance')
                }
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-7 text-sm font-semibold text-[var(--accent-contrast-text)] transition-colors hover:bg-[var(--accent-primary-hover)] whitespace-nowrap cursor-pointer"
              >
                {user ? 'Open Dashboard' : 'Get Started'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('/', 'features')}
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-[var(--border-strong)] bg-transparent px-7 text-sm font-semibold text-white transition-colors hover:bg-white/10 whitespace-nowrap cursor-pointer"
              >
                Explore Features
              </button>
            </div>

            <div className="hero-stagger mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#A1A1AA]">
              <span>On-device TensorFlow.js</span>
              <span aria-hidden="true">·</span>
              <span>Web Speech API</span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <button
                type="button"
                onClick={() => onNavigate('/assistance')}
                className="font-medium text-[#22D3EE] underline-offset-4 hover:underline cursor-pointer"
              >
                Launch camera assistance
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <GlassHero />
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section
        id="features"
        className="reveal-section border-t border-[var(--border-subtle)] bg-[#08080e]/60"
      >
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Designed for clarity, speed, and privacy.
            </h2>
            <p className="mt-4 text-base text-[#A1A1AA]">
              Every component works together in your browser to turn live visual scenes into
              calm, actionable spoken descriptions.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <article
                  key={feature.title}
                  className={`surface-card rounded-2xl p-7 transition-colors hover:border-white/20 ${feature.span}`}
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#181826] text-[#22D3EE]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-5 font-display text-xl font-semibold text-white">
                    {feature.title}
                  </h3>
                  <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[#A1A1AA]">
                    {feature.description}
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section
        id="how-it-works"
        className="reveal-section border-t border-[var(--border-subtle)]"
      >
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="grid gap-12 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <h2 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                How It Works
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#A1A1AA]">
                Five simple steps connect your device camera to real-time visual recognition
                and spoken spatial cues.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/assistance')}
                className="mt-7 inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[var(--border-strong)] px-6 text-sm font-semibold text-white transition-colors hover:bg-white/10 cursor-pointer"
              >
                Open Live Assistance
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <ol className="lg:col-span-8 divide-y divide-[var(--border-subtle)] border-t border-b border-[var(--border-subtle)]">
              {STEPS.map((item) => (
                <li
                  key={item.step}
                  className="grid gap-3 py-6 sm:grid-cols-[72px_1fr] sm:items-baseline"
                >
                  <span className="font-mono text-sm font-medium tabular-nums text-[#8B5CF6]">
                    {item.step}
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-semibold text-white">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-sm text-[#A1A1AA]">{item.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* About, Accessibility Statement & Privacy */}
      <section
        id="about"
        className="reveal-section border-t border-[var(--border-subtle)] bg-[#08080e]/60"
      >
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="grid gap-12 lg:grid-cols-2">
            <div>
              <h2 className="font-display text-3xl font-semibold tracking-tight text-white">
                About Blind Assist
              </h2>
              <p className="mt-4 text-base leading-relaxed text-[#D4D4D8]">
                Blind Assist explores how modern browser AI, spatial audio cues, and
                accessible web engineering can supplement daily situational awareness for
                blind and low-vision people using everyday smartphones.
              </p>
              <p className="mt-4 text-sm leading-relaxed text-[#A1A1AA]">
                All detection runs directly in your browser using TensorFlow.js and the
                COCO-SSD model. Accounts, preferences, and lightweight session logs are
                protected with Firebase Authentication and Cloud Firestore security rules.
              </p>
            </div>

            <div className="space-y-6">
              <div className="surface-card rounded-2xl p-6">
                <h3 className="font-display text-lg font-semibold text-white">
                  Accessibility Statement
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#D4D4D8]">
                  Blind Assist is an experimental accessibility prototype. It may miss
                  objects or provide inaccurate descriptions. It does not replace a white
                  cane, guide dog, or professional mobility assistance. Always use
                  established mobility aids and remain aware of your surroundings.
                </p>
              </div>

              <div id="privacy" className="surface-card rounded-2xl p-6">
                <h3 className="font-display text-lg font-semibold text-white">
                  Privacy by Architecture
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
                  Camera access is requested only after you activate assistance. Video frames
                  remain strictly inside browser memory for real-time detection and are
                  never transmitted to servers or stored in Firebase.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Final Conversion Band */}
      <section className="reveal-section border-t border-[var(--border-subtle)]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-20 sm:px-6 md:flex-row md:items-center lg:px-8">
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-white">
              Ready to try real-time audio guidance?
            </h2>
            <p className="mt-2 text-base text-[#A1A1AA]">
              Create an account to save voice preferences, or open live camera detection
              directly in your browser.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() =>
                onNavigate(user ? '/dashboard' : isConfigured ? '/signup' : '/assistance')
              }
              className="min-h-[48px] rounded-xl bg-[var(--accent-primary)] px-7 text-sm font-semibold text-[var(--accent-contrast-text)] transition-colors hover:bg-[var(--accent-primary-hover)] whitespace-nowrap cursor-pointer"
            >
              {user ? 'Open Dashboard' : 'Get Started'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/assistance')}
              className="min-h-[48px] rounded-xl border border-[var(--border-strong)] px-7 text-sm font-semibold text-white transition-colors hover:bg-white/10 whitespace-nowrap cursor-pointer"
            >
              Start Assistance
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
