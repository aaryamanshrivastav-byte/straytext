import React, { useState } from 'react';
import { ArrowRight, KeyRound, UserRound } from 'lucide-react';
import { ANIMAL_AVATARS, getAnimalDataUrl } from '../identity/animals';

type AuthMode = 'signin' | 'create' | 'guest';

interface AuthScreenProps {
  initialAnimalId: string;
  onSignIn: (username: string, pin: string) => Promise<{ ok: boolean; error?: string }>;
  onSignUp: (username: string, pin: string) => Promise<{ ok: boolean; error?: string }>;
  onGuest: (params: { displayName: string; animalId: string }) => Promise<void>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialAnimalId,
  onSignIn,
  onSignUp,
  onGuest,
}) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [guestName, setGuestName] = useState('');
  const [animalId, setAnimalId] = useState(initialAnimalId);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const switchMode = (next: AuthMode) => {
    if (submitting) return;
    setMode(next);
    setError(null);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!username.trim() || pin.length < 1) {
      setError('Enter your name and PIN.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await onSignIn(username, pin);
    if (!result.ok) {
      setError(result.error ?? 'Could not sign in.');
      setSubmitting(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!username.trim()) {
      setError('Enter a name.');
      return;
    }
    if (pin.length < 4) {
      setError('Use at least 4 characters for the PIN.');
      return;
    }
    if (pin !== confirmPin) {
      setError('The two PINs do not match.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await onSignUp(username, pin);
    if (!result.ok) {
      setError(result.error ?? 'Could not create the account.');
      setSubmitting(false);
    }
  };

  const handleGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const trimmed = guestName.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setError(null);
    try {
      await onGuest({ displayName: trimmed, animalId });
    } catch {
      setError('Could not start the guest session.');
      setSubmitting(false);
    }
  };

  return (
    <div className="flex h-full w-full flex-col justify-between bg-white px-6 py-8 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="flex items-center justify-between">
        <span className="text-lg font-bold tracking-tight">straytext</span>
        <span className="text-xs font-medium text-zinc-400">straytext.xyz</span>
      </div>

      <div className="animate-modal-pop mx-auto w-full max-w-md space-y-6">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            {mode === 'guest' ? 'join as a guest' : mode === 'create' ? 'create your account' : 'welcome back'}
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {mode === 'guest'
              ? 'Pick a name. Nothing is saved to an account.'
              : mode === 'create'
                ? 'Your name, photo and theme stay on this device and come back when you sign in.'
                : 'Sign in with your name and PIN to keep your photo and settings.'}
          </p>
        </div>

        <div className="grid grid-cols-2 rounded-xl bg-zinc-100 p-1 text-xs font-bold dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => switchMode('signin')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
              mode !== 'guest'
                ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-white'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            account
          </button>
          <button
            type="button"
            onClick={() => switchMode('guest')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
              mode === 'guest'
                ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-white'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <UserRound className="h-3.5 w-3.5" />
            guest
          </button>
        </div>

        {mode === 'guest' ? (
          <form onSubmit={handleGuest} className="space-y-6">
            <div className="flex items-center gap-3 border-b-2 border-zinc-200 pb-2 transition focus-within:border-zinc-900 dark:border-zinc-800 dark:focus-within:border-white">
              <img
                src={getAnimalDataUrl(animalId)}
                alt="Selected avatar"
                className="h-12 w-12 shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/15"
              />
              <input
                type="text"
                autoFocus
                maxLength={48}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="enter your name..."
                className="w-full bg-transparent text-xl font-bold tracking-tight text-zinc-900 outline-none placeholder:font-normal placeholder:text-zinc-300 dark:text-white dark:placeholder:text-zinc-700"
              />
            </div>

            <div className="space-y-2.5">
              <span className="block text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
                pick your animal
              </span>
              <div className="grid grid-cols-6 gap-2.5">
                {ANIMAL_AVATARS.map((animal) => {
                  const selected = animal.id === animalId;
                  return (
                    <button
                      key={animal.id}
                      type="button"
                      onClick={() => setAnimalId(animal.id)}
                      title={animal.label}
                      className={`group flex items-center justify-center rounded-full p-0.5 transition duration-150 hover:scale-110 active:scale-95 ${
                        selected
                          ? 'ring-2 ring-zinc-900 ring-offset-2 dark:ring-white dark:ring-offset-zinc-950'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={getAnimalDataUrl(animal.id)}
                        alt={animal.label}
                        className="h-11 w-11 rounded-full object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {error && <p className="text-xs font-bold text-red-500">{error}</p>}

            <button
              type="submit"
              disabled={!guestName.trim() || submitting}
              className="group inline-flex w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-6 py-3.5 text-sm font-bold tracking-tight text-white transition hover:bg-zinc-800 active:scale-[0.98] disabled:bg-zinc-200 disabled:text-zinc-400 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600"
            >
              <span>{submitting ? 'joining...' : 'continue as guest'}</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          </form>
        ) : (
          <form
            onSubmit={mode === 'create' ? handleCreate : handleSignIn}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
                your name
              </label>
              <input
                type="text"
                autoFocus
                autoCapitalize="none"
                autoComplete="username"
                maxLength={24}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="your name"
                className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm font-bold text-zinc-900 outline-none placeholder:font-normal placeholder:text-zinc-300 focus:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-white dark:placeholder:text-zinc-700 dark:focus:border-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
                pin
              </label>
              <input
                type="password"
                autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                maxLength={64}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="at least 4 characters"
                className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm font-bold text-zinc-900 outline-none placeholder:font-normal placeholder:text-zinc-300 focus:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-white dark:placeholder:text-zinc-700 dark:focus:border-white"
              />
            </div>

            {mode === 'create' && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
                  repeat pin
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  maxLength={64}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                  placeholder="repeat the pin"
                  className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm font-bold text-zinc-900 outline-none placeholder:font-normal placeholder:text-zinc-300 focus:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-white dark:placeholder:text-zinc-700 dark:focus:border-white"
                />
              </div>
            )}

            {error && <p className="text-xs font-bold text-red-500">{error}</p>}

            <button
              type="submit"
              disabled={submitting || !username.trim() || pin.length < 4}
              className="group inline-flex w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-6 py-3.5 text-sm font-bold tracking-tight text-white transition hover:bg-zinc-800 active:scale-[0.98] disabled:bg-zinc-200 disabled:text-zinc-400 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600"
            >
              <span>
                {submitting
                  ? 'checking...'
                  : mode === 'create'
                    ? 'create account'
                    : 'sign in'}
              </span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>

            <button
              type="button"
              onClick={() => switchMode(mode === 'create' ? 'signin' : 'create')}
              className="w-full text-center text-xs font-bold text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
            >
              {mode === 'create'
                ? 'already have an account? sign in'
                : 'no account yet? create one'}
            </button>
          </form>
        )}
      </div>

      <div className="text-center text-xs text-zinc-400">
        made by{' '}
        <a
          href="https://aaryaman.xyz"
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-zinc-700 underline decoration-zinc-300 underline-offset-4 transition hover:text-zinc-950 dark:text-zinc-300 dark:decoration-zinc-700 dark:hover:text-white"
        >
          aaryaman shrivastav
        </a>
      </div>
    </div>
  );
};
