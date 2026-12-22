import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

interface NavbarProps {
  currentPath: string;
  onNavigate: (path: string, sectionId?: string) => void;
}

export function Navbar({ currentPath, onNavigate }: NavbarProps) {
  const { user, isConfigured, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLink = (path: string, sectionId?: string) => {
    setMenuOpen(false);
    onNavigate(path, sectionId);
  };

  const handleLogout = async () => {
    setMenuOpen(false);
    await signOut();
    onNavigate('/');
  };

  return (
    <header className="sticky top-0 z-50 border-b border-[var(--border-subtle)] bg-[#050505]/95">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line brand wordmark */}
        <a
          href="#/"
          onClick={(e) => {
            e.preventDefault();
            handleLink('/');
          }}
          className="font-display text-lg font-semibold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          BLIND ASSIST
        </a>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#A1A1AA]"
        >
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/', 'top');
            }}
            className={`transition-colors hover:text-white whitespace-nowrap shrink-0 ${
              currentPath === '/' ? 'text-white' : ''
            }`}
          >
            Home
          </a>
          <a
            href="#features"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/', 'features');
            }}
            className="transition-colors hover:text-white whitespace-nowrap shrink-0"
          >
            Features
          </a>
          <a
            href="#how-it-works"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/', 'how-it-works');
            }}
            className="transition-colors hover:text-white whitespace-nowrap shrink-0"
          >
            How It Works
          </a>
          <a
            href="#about"
            onClick={(e) => {
              e.preventDefault();
              handleLink('/', 'about');
            }}
            className="transition-colors hover:text-white whitespace-nowrap shrink-0"
          >
            About
          </a>
          {user ? (
            <a
              href="#/dashboard"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/dashboard');
              }}
              className={`transition-colors hover:text-white whitespace-nowrap shrink-0 ${
                currentPath === '/dashboard' ? 'text-white' : ''
              }`}
            >
              Dashboard
            </a>
          ) : (
            <a
              href="#/login"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/login');
              }}
              className={`transition-colors hover:text-white whitespace-nowrap shrink-0 ${
                currentPath === '/login' ? 'text-white' : ''
              }`}
            >
              Sign In
            </a>
          )}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() => handleLink('/assistance')}
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--accent-contrast-text)] transition-colors hover:bg-[var(--accent-primary-hover)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Start Assistance
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleLink(isConfigured ? '/signup' : '/assistance')}
              className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--accent-contrast-text)] transition-colors hover:bg-[var(--accent-primary-hover)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Get Started
            </button>
          )}
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav-panel"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-white md:hidden cursor-pointer"
        >
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile drawer */}
      {menuOpen && (
        <nav
          id="mobile-nav-panel"
          aria-label="Mobile navigation"
          className="border-t border-[var(--border-subtle)] bg-[#0A0A10] px-4 py-5 md:hidden"
        >
          <div className="flex flex-col gap-1">
            <a
              href="#/"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/', 'top');
              }}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-base font-medium text-white hover:bg-white/5"
            >
              Home
            </a>
            <a
              href="#features"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/', 'features');
              }}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-base font-medium text-[#D4D4D8] hover:bg-white/5 hover:text-white"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/', 'how-it-works');
              }}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-base font-medium text-[#D4D4D8] hover:bg-white/5 hover:text-white"
            >
              How It Works
            </a>
            <a
              href="#about"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/', 'about');
              }}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-base font-medium text-[#D4D4D8] hover:bg-white/5 hover:text-white"
            >
              About
            </a>
            <a
              href="#/assistance"
              onClick={(e) => {
                e.preventDefault();
                handleLink('/assistance');
              }}
              className="flex min-h-[44px] items-center rounded-lg px-3 text-base font-medium text-[#22D3EE] hover:bg-white/5"
            >
              Live Assistance
            </a>

            <div className="mt-3 flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-4">
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleLink('/dashboard')}
                    className="min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] px-4 text-sm font-medium text-white"
                  >
                    Dashboard
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLink('/settings')}
                    className="min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] px-4 text-sm font-medium text-white"
                  >
                    Settings
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="min-h-[44px] w-full rounded-lg bg-[var(--danger-bg)] px-4 text-sm font-semibold text-[var(--danger)]"
                  >
                    Log Out
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleLink('/login')}
                    className="min-h-[44px] w-full rounded-lg border border-[var(--border-subtle)] px-4 text-sm font-medium text-white"
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLink(isConfigured ? '/signup' : '/assistance')}
                    className="min-h-[44px] w-full rounded-lg bg-[var(--accent-primary)] px-4 text-sm font-semibold text-[var(--accent-contrast-text)]"
                  >
                    Get Started
                  </button>
                </>
              )}
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
