import { ArrowRight, LogIn, Network, Sparkles, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useAuth } from './AuthProvider';

interface DevPersona {
  key: string;
  name: string;
  subtitle: string;
  initials: string;
  accentGradient: string;
}

const DEV_PERSONAS: readonly DevPersona[] = [
  {
    key: 'maja',
    name: 'Maja Kowalska',
    subtitle: '3D Designer · Poland',
    initials: 'MK',
    accentGradient: 'linear-gradient(135deg, #ec4899 0%, #8b5cf6 100%)',
  },
  {
    key: 'henrik',
    name: 'Henrik Solberg',
    subtitle: 'Developer · Norway',
    initials: 'HS',
    accentGradient: 'linear-gradient(135deg, #0ea5e9 0%, #6366f1 100%)',
  },
  {
    key: 'sofia',
    name: 'Sofia Lindqvist',
    subtitle: 'Project Manager · US',
    initials: 'SL',
    accentGradient: 'linear-gradient(135deg, #10b981 0%, #06b6d4 100%)',
  },
];

export function SignInScreen() {
  const { authMode, isInitializing, authError, signInDev, signInEntra } = useAuth();
  const [customName, setCustomName] = useState('');
  const [isSubmittingEntra, setIsSubmittingEntra] = useState(false);

  const trimmedCustom = customName.trim();

  function handleCustomSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!trimmedCustom) {
      return;
    }
    signInDev(`custom:${trimmedCustom}`);
  }

  async function handleEntraSignIn() {
    setIsSubmittingEntra(true);
    try {
      await signInEntra();
    } catch {
      // Error message is surfaced via authError in context.
    } finally {
      setIsSubmittingEntra(false);
    }
  }

  return (
    <div className="vg-signin-shell vg-canvas-bg">
      <div className="vg-signin-card vg-glass" role="main" aria-label="ViscoGraph sign in">
        <div className="vg-signin-brand">
          <div className="vg-brand-mark" aria-hidden="true">
            <Network size={22} strokeWidth={2.2} />
          </div>
          <div>
            <h1 className="vg-signin-title">ViscoGraph</h1>
            <p className="vg-signin-subtitle">Visco Knowledge Graph · Real-time workspace</p>
          </div>
        </div>

        {authError ? (
          <div className="vg-error-banner" role="alert">
            {authError}
          </div>
        ) : null}

        {isInitializing ? (
          <div style={{ color: 'var(--vg-text-muted)', fontSize: '13px' }}>
            Checking authentication session…
          </div>
        ) : authMode === 'DevMock' ? (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span className="vg-badge-dev">
                <Sparkles size={12} aria-hidden="true" />
                DevMock Session (per-tab)
              </span>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--vg-text-muted)' }}>
                Pick a teammate persona to enter the graph. Open another browser tab to sign in as
                someone else simultaneously.
              </p>
            </div>

            <div className="vg-persona-list" role="group" aria-label="Development personas">
              {DEV_PERSONAS.map((persona) => (
                <button
                  key={persona.key}
                  type="button"
                  className="vg-persona-btn"
                  onClick={() => signInDev(persona.key)}
                >
                  <span className="vg-persona-left">
                    <span
                      className="vg-avatar-pill"
                      style={{ background: persona.accentGradient }}
                      aria-hidden="true"
                    >
                      {persona.initials}
                    </span>
                    <span>
                      <span className="vg-persona-name">{persona.name}</span>
                      <span className="vg-persona-role">{persona.subtitle}</span>
                    </span>
                  </span>
                  <ArrowRight size={16} color="var(--vg-text-muted)" aria-hidden="true" />
                </button>
              ))}
            </div>

            <div className="vg-divider">or join with a custom name</div>

            <form className="vg-custom-form" onSubmit={handleCustomSubmit}>
              <input
                type="text"
                className="vg-input"
                placeholder="Your display name…"
                aria-label="Custom display name"
                value={customName}
                maxLength={120}
                onChange={(e) => setCustomName(e.target.value)}
              />
              <button
                type="submit"
                className="vg-btn-primary"
                disabled={!trimmedCustom}
                title="Sign in with custom name"
              >
                <UserPlus size={15} aria-hidden="true" />
                Enter
              </button>
            </form>
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--vg-text-muted)' }}>
              Sign in with your Visco Microsoft Entra ID account to view and edit the shared
              knowledge graph.
            </p>
            <button
              type="button"
              className="vg-btn-primary"
              disabled={isSubmittingEntra}
              onClick={() => void handleEntraSignIn()}
            >
              <LogIn size={16} aria-hidden="true" />
              {isSubmittingEntra ? 'Signing in…' : 'Sign in with Microsoft'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
