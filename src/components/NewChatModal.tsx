import React, { useMemo, useRef, useState } from 'react';
import { Camera, Check, MessageSquare, Users, X } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { compressImageToDataUrl } from '../identity/profile';
import type { DiscoveredPeer } from '../network/signalingClient';
import type { PeerConnectionStatus } from '../network/webrtcManager';
import { Avatar } from './Avatar';

interface NewChatModalProps {
  discoveredPeers: DiscoveredPeer[];
  rtcStatuses: Record<string, PeerConnectionStatus>;
  onClose: () => void;
  onStartDirect: (peerId: string) => Promise<void>;
  onCreateGroup: (params: {
    name: string;
    participantIds: string[];
    avatarDataUrl?: string;
  }) => Promise<void>;
}

export const NewChatModal: React.FC<NewChatModalProps> = ({
  discoveredPeers,
  rtcStatuses,
  onClose,
  onStartDirect,
  onCreateGroup,
}) => {
  const [mode, setMode] = useState<'direct' | 'group'>('direct');
  const [groupName, setGroupName] = useState('');
  const [groupAvatar, setGroupAvatar] = useState<string | undefined>();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const storedPeers = useLiveQuery(() => db.peers.toArray(), []);

  const allPeers = useMemo(() => {
    const map = new Map<
      string,
      {
        peerId: string;
        displayName: string;
        avatarColor: string;
        animalId?: string;
        avatarDataUrl?: string;
        osLabel: string;
        online: boolean;
        ready: boolean;
      }
    >();

    for (const p of storedPeers ?? []) {
      map.set(p.peerId, {
        peerId: p.peerId,
        displayName: p.displayName,
        avatarColor: p.avatarColor,
        animalId: p.animalId,
        avatarDataUrl: p.avatarDataUrl,
        osLabel: p.osLabel,
        online: false,
        ready: rtcStatuses[p.peerId] === 'connected',
      });
    }

    for (const dp of discoveredPeers) {
      const prev = map.get(dp.peer.peerId);
      map.set(dp.peer.peerId, {
        peerId: dp.peer.peerId,
        displayName: dp.peer.displayName,
        avatarColor: dp.peer.avatarColor,
        animalId: dp.peer.animalId ?? prev?.animalId,
        avatarDataUrl: prev?.avatarDataUrl,
        osLabel: dp.peer.osLabel,
        online: true,
        ready: rtcStatuses[dp.peer.peerId] === 'connected',
      });
    }

    return Array.from(map.values()).sort((a, b) => Number(b.online) - Number(a.online));
  }, [storedPeers, discoveredPeers, rtcStatuses]);

  const toggleMember = (peerId: string) => {
    setSelectedIds((prev) =>
      prev.includes(peerId) ? prev.filter((id) => id !== peerId) : [...prev, peerId]
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="animate-modal-pop w-full max-w-md overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <h3 className="text-base font-bold tracking-tight text-zinc-950 dark:text-white">
            new chat
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-900"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 rounded-xl bg-zinc-100 p-1 text-xs font-bold dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setMode('direct')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                mode === 'direct'
                  ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-white'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Direct
            </button>
            <button
              type="button"
              onClick={() => setMode('group')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                mode === 'group'
                  ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-white'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              New Group
            </button>
          </div>
        </div>

        <div className="p-5">
          {mode === 'group' && (
            <div className="mb-4 flex items-center gap-3">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const { dataUrl } = await compressImageToDataUrl(f, 220, 0.85);
                    setGroupAvatar(dataUrl);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-100 text-zinc-500 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-300"
              >
                {groupAvatar ? (
                  <img src={groupAvatar} alt="Group" className="h-full w-full object-cover" />
                ) : (
                  <Camera className="h-5 w-5" />
                )}
              </button>
              <input
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="group name"
                className="flex-1 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm font-bold text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-white dark:focus:border-white"
              />
            </div>
          )}

          <p className="mb-2 text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
            {mode === 'direct' ? 'people' : `members (${selectedIds.length})`}
          </p>

          <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
            {allPeers.length === 0 ? (
              <div className="rounded-2xl bg-zinc-50 p-6 text-center text-xs text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400">
                nobody nearby yet — open straytext on another device on the same wi-fi.
              </div>
            ) : (
              allPeers.map((p) => {
                const selected = selectedIds.includes(p.peerId);
                return (
                  <button
                    key={p.peerId}
                    type="button"
                    onClick={() => {
                      if (mode === 'direct') {
                        void onStartDirect(p.peerId);
                        onClose();
                      } else {
                        toggleMember(p.peerId);
                      }
                    }}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition ${
                      selected
                        ? 'bg-zinc-900/8 ring-1 ring-zinc-900/30 dark:bg-white/10 dark:ring-white/30'
                        : 'hover:bg-zinc-100 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Avatar
                        name={p.displayName}
                        color={p.avatarColor}
                        animalId={p.animalId}
                        dataUrl={p.avatarDataUrl}
                        size="sm"
                        status={p.ready ? 'p2p' : p.online ? 'online' : 'offline'}
                      />
                      <div>
                        <p className="text-sm font-bold text-zinc-950 dark:text-white">
                          {p.displayName}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          {p.osLabel} • {p.ready ? 'online' : p.online ? 'nearby' : 'offline'}
                        </p>
                      </div>
                    </div>

                    {mode === 'group' && (
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                          selected
                            ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                            : 'border-zinc-300 dark:border-zinc-600'
                        }`}
                      >
                        {selected && <Check className="h-3 w-3" />}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {mode === 'group' && (
            <button
              type="button"
              disabled={!groupName.trim() || selectedIds.length === 0}
              onClick={async () => {
                await onCreateGroup({
                  name: groupName.trim(),
                  participantIds: selectedIds,
                  avatarDataUrl: groupAvatar,
                });
                onClose();
              }}
              className="mt-4 w-full rounded-full bg-zinc-900 py-2.5 text-sm font-bold text-white transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-white dark:text-zinc-950"
            >
              Create Group
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
