import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ANIMAL_AVATARS, getAnimalDataUrl } from '../identity/animals';

interface OnboardingModalProps {
  initialAnimalId: string;
  onComplete: (params: { displayName: string; animalId: string }) => Promise<void>;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  initialAnimalId,
  onComplete,
}) => {
  const [name, setName] = useState('');
  const [animalId, setAnimalId] = useState(initialAnimalId);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    await onComplete({ displayName: trimmed, animalId });
  };

  return (
    <div className="flex h-full w-full flex-col justify-between bg-white px-6 py-8 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="flex items-center justify-between">
        <span className="text-lg font-bold tracking-tight">straytext</span>
        <span className="text-xs font-medium text-zinc-400">straytext.xyz</span>
      </div>

      <form
        onSubmit={handleSubmit}
        className="animate-modal-pop mx-auto w-full max-w-md space-y-7"
      >
        <div className="space-y-2">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            what&apos;s your name?
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            People on the same Wi-Fi will see this name and your animal icon.
          </p>
        </div>

        {/* Name input */}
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
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="enter your name..."
            className="w-full bg-transparent text-xl font-bold tracking-tight text-zinc-900 outline-none placeholder:font-normal placeholder:text-zinc-300 dark:text-white dark:placeholder:text-zinc-700"
          />
        </div>

        {/* Animal picker */}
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

        <button
          type="submit"
          disabled={!name.trim() || submitting}
          className="group inline-flex w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-6 py-3.5 text-sm font-bold tracking-tight text-white transition hover:bg-zinc-800 active:scale-[0.98] disabled:bg-zinc-200 disabled:text-zinc-400 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600"
        >
          <span>{submitting ? 'joining...' : 'continue'}</span>
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </button>
      </form>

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
