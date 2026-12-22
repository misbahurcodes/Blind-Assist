import { useAuth } from '../hooks/useAuth';

interface FooterProps {
  onNavigate: (path: string, sectionId?: string) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  const { user } = useAuth();

  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[#050505]">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <a
              href="#/"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/', 'top');
              }}
              className="font-display text-xl font-semibold tracking-tight text-white"
            >
              BLIND ASSIST
            </a>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-[#A1A1AA]">
              An experimental AI visual assistance platform designed to help blind and
              low-vision users interpret nearby surroundings through on-device object
              detection and natural voice feedback.
            </p>
          </div>

          <div className="md:col-span-3">
            <h2 className="font-display text-sm font-semibold text-white">Navigation</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-[#A1A1AA]">
              <li>
                <a
                  href="#features"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/', 'features');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Features
                </a>
              </li>
              <li>
                <a
                  href="#how-it-works"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/', 'how-it-works');
                  }}
                  className="hover:text-white transition-colors"
                >
                  How It Works
                </a>
              </li>
              <li>
                <a
                  href="#about"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/', 'about');
                  }}
                  className="hover:text-white transition-colors"
                >
                  About
                </a>
              </li>
              <li>
                <a
                  href="#/assistance"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/assistance');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Start Assistance
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <h2 className="font-display text-sm font-semibold text-white">Account & Privacy</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-[#A1A1AA]">
              {user ? (
                <>
                  <li>
                    <a
                      href="#/dashboard"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate('/dashboard');
                      }}
                      className="hover:text-white transition-colors"
                    >
                      Dashboard
                    </a>
                  </li>
                  <li>
                    <a
                      href="#/assistance"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate('/assistance');
                      }}
                      className="hover:text-white transition-colors"
                    >
                      Live Assistance
                    </a>
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <a
                      href="#/login"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate('/login');
                      }}
                      className="hover:text-white transition-colors"
                    >
                      Sign In
                    </a>
                  </li>
                  <li>
                    <a
                      href="#/signup"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate('/signup');
                      }}
                      className="hover:text-white transition-colors"
                    >
                      Create Account
                    </a>
                  </li>
                </>
              )}
              <li>
                <a
                  href="#/settings"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/settings');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Accessibility Settings
                </a>
              </li>
              <li>
                <a
                  href="#privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/', 'privacy');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Privacy Commitment
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 border-t border-[var(--border-subtle)] pt-8">
          <p className="max-w-4xl text-xs leading-relaxed text-[#A1A1AA]">
            Important Safety Notice: Blind Assist is an experimental accessibility prototype.
            It may miss objects or provide inaccurate descriptions. It does not replace a
            white cane, guide dog, or professional mobility assistance. Always use established
            mobility aids and remain aware of your surroundings.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 text-xs text-[#A1A1AA]">
            <span>© {new Date().getFullYear()} BLIND ASSIST</span>
            <span>Local object detection · Optional Deep Scan snapshots are never stored</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
