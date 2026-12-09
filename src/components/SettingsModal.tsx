import React, { useRef, useState } from 'react';
import {
  Camera,
  Database,
  Download,
  LogOut,
  Monitor,
  Moon,
  Server,
  Sun,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import type { LocalProfile, ThemePreference } from '../db/database';
import { ANIMAL_AVATARS, getAnimalDataUrl } from '../identity/animals';
import { compressImageToDataUrl } from '../identity/profile';
import type { ServerRuntimeInfo, SignalingStatus } from '../network/signalingClient';
import { Avatar } from './Avatar';

interface SettingsModalProps {
  profile: LocalProfile;
  signalingStatus: SignalingStatus;
  signalingUrl: string;
  serverInfo: ServerRuntimeInfo | null;
  storageInfo: { supported: boolean; persisted: boolean; usageBytes?: number; quotaBytes?: number };
  onClose: () => void;
  onUpdateProfile: (updates: {
    displayName?: string;
    avatarColor?: string;
    animalId?: string;
    avatarDataUrl?: string | null;
    theme?: ThemePreference;
    customSignalingUrl?: string;
    allowNetworkDiscovery?: boolean;
  }) => Promise<void>;
  onExportBackup: () => Promise<string>;
  onClearHistory: () => Promise<void>;
  onLogOut: () => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  profile,
  signalingStatus,
  signalingUrl,
  serverInfo,
  storageInfo,
  onClose,
  onUpdateProfile,
  onExportBackup,
  onClearHistory,
  onLogOut,
}) => {
  const [nameDraft, setNameDraft] = useState(profile.displayName);
  const [animalDraft, setAnimalDraft] = useState(profile.animalId);
  const [urlDraft, setUrlDraft] = useState(profile.customSignalingUrl ?? '');
  const [confirmClear, setConfirmClear] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateProfile({
      displayName: nameDraft,
      animalId: animalDraft,
      customSignalingUrl: urlDraft,
    });
    onClose();
  };

  const handleExport = async () => {
    const json = await onExportBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `straytext-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-200 bg-white/95 px-5 py-4 backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-950/95">
          <h3 className="text-base font-bold tracking-tight text-zinc-950 dark:text-white">
            profile & settings
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-900"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-5 p-5">
          {/* Avatar & Name */}
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-zinc-50 p-4 dark:bg-zinc-900">
            <div className="relative">
              <Avatar
                name={nameDraft || profile.displayName}
                color={profile.avatarColor}
                animalId={animalDraft}
                dataUrl={profile.avatarDataUrl}
                size="xl"
              />
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const { dataUrl } = await compressImageToDataUrl(f, 220, 0.85);
                    await onUpdateProfile({ avatarDataUrl: dataUrl });
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="absolute right-0 bottom-0 flex h-7 w-7 items-center justify-center rounded-full bg-zinc-900 text-white shadow-md hover:bg-zinc-700 dark:bg-white dark:text-zinc-950"
                title="Upload custom photo"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
            </div>

            {profile.avatarDataUrl && (
              <button
                type="button"
                onClick={() => void onUpdateProfile({ avatarDataUrl: null })}
                className="text-xs font-bold text-red-500 hover:underline"
              >
                use animal icon instead
              </button>
            )}

            <div className="w-full space-y-1.5">
              <label
                htmlFor="profile-name"
                className="block text-[11px] font-bold tracking-wider text-zinc-400 uppercase"
              >
                your name
              </label>
              <input
                id="profile-name"
                type="text"
                maxLength={48}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm font-bold text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-white dark:focus:border-white"
              />
            </div>

            <div className="w-full space-y-2 pt-1">
              <span className="block text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
                animal icon
              </span>
              <div className="grid grid-cols-6 gap-2">
                {ANIMAL_AVATARS.map((animal) => (
                  <button
                    key={animal.id}
                    type="button"
                    title={animal.label}
                    onClick={() => {
                      setAnimalDraft(animal.id);
                      if (profile.avatarDataUrl) {
                        void onUpdateProfile({ avatarDataUrl: null, animalId: animal.id });
                      }
                    }}
                    className={`flex items-center justify-center rounded-full p-0.5 transition hover:scale-110 ${
                      animalDraft === animal.id && !profile.avatarDataUrl
                        ? 'ring-2 ring-zinc-900 ring-offset-2 dark:ring-white dark:ring-offset-zinc-900'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={getAnimalDataUrl(animal.id)}
                      alt={animal.label}
                      className="h-9 w-9 rounded-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>

            <p className="w-full truncate font-mono text-[10.5px] text-zinc-400">
              id: {profile.peerId}
            </p>
          </div>

          {/* Theme */}
          <div className="space-y-2">
            <span className="block text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
              theme
            </span>
            <div className="grid grid-cols-3 rounded-xl bg-zinc-100 p-1 text-xs font-bold dark:bg-zinc-900">
              {(
                [
                  { id: 'system', label: 'System', Icon: Monitor },
                  { id: 'light', label: 'Light', Icon: Sun },
                  { id: 'dark', label: 'Dark', Icon: Moon },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => void onUpdateProfile({ theme: id })}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
                    profile.theme === id
                      ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-white'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Account */}
          <div className="space-y-2 rounded-2xl border border-zinc-200 p-3.5 dark:border-zinc-800">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                <UserRound className="h-3.5 w-3.5" />
                account
              </span>
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10.5px] font-bold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                {profile.accountUsername
                  ? `@${profile.accountUsername}`
                  : profile.isGuest
                    ? 'guest'
                    : 'local'}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {profile.accountUsername
                ? 'Your name, photo and theme are saved for this account on this device.'
                : 'Sign in to keep your name, photo and theme. A guest name is not saved to an account.'}
            </p>
            <button
              type="button"
              onClick={() => void onLogOut()}
              className="flex items-center gap-1.5 rounded-xl bg-zinc-100 px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              log out
            </button>
          </div>

          {/* Network Mode */}
          <div className="space-y-2 rounded-2xl border border-zinc-200 p-3.5 dark:border-zinc-800">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                <Server className="h-3.5 w-3.5" />
                discovery
              </span>
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10.5px] font-bold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                {serverInfo?.mode === 'hosted' ? 'hosted' : 'local wi-fi'} ({signalingStatus})
              </span>
            </div>
            <p className="truncate font-mono text-[11px] text-zinc-400">{signalingUrl}</p>

            <input
              type="text"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="custom server url (optional)"
              className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-white dark:focus:border-white"
            />

            <label className="flex cursor-pointer items-center justify-between pt-1">
              <div>
                <span className="block text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  same-network discovery in hosted mode
                </span>
                <span className="block text-[11px] text-zinc-400">
                  optional fallback when using straytext.xyz remotely
                </span>
              </div>
              <input
                type="checkbox"
                checked={profile.allowNetworkDiscovery}
                onChange={(e) =>
                  void onUpdateProfile({ allowNetworkDiscovery: e.target.checked })
                }
                className="h-4 w-4 accent-zinc-900 dark:accent-white"
              />
            </label>
          </div>

          {/* Local Storage */}
          <div className="space-y-2.5 rounded-2xl border border-zinc-200 p-3.5 dark:border-zinc-800">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-800 dark:text-zinc-200">
                <Database className="h-3.5 w-3.5" />
                device storage
              </span>
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10.5px] font-bold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                {storageInfo.persisted ? 'persistent' : 'local'}
              </span>
            </div>

            {storageInfo.usageBytes !== undefined && (
              <p className="text-[11px] text-zinc-500">
                used locally: {(storageInfo.usageBytes / (1024 * 1024)).toFixed(2)} MB
                {storageInfo.quotaBytes
                  ? ` of ${(storageInfo.quotaBytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
                  : ''}
              </p>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleExport()}
                className="flex items-center gap-1.5 rounded-xl bg-zinc-100 px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                <Download className="h-3.5 w-3.5" />
                export json
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="flex items-center gap-1.5 rounded-xl bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-500/20 dark:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  clear chats
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    await onClearHistory();
                    setConfirmClear(false);
                  }}
                  className="rounded-xl bg-red-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-700"
                >
                  confirm erase
                </button>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2 text-xs font-bold text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-full bg-zinc-900 px-5 py-2 text-xs font-bold text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-950"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
