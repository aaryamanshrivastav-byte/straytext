import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  Check,
  FileText,
  LogOut,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type LocalProfile, type StoredConversation, type StoredPeer } from '../db/database';
import { compressImageToDataUrl } from '../identity/profile';
import type { DiscoveredPeer } from '../network/signalingClient';
import type { PeerConnectionStatus, PeerTransportStats } from '../network/webrtcManager';
import { Avatar } from './Avatar';

interface InfoDrawerProps {
  profile: LocalProfile;
  conversation: StoredConversation;
  discoveredPeers: DiscoveredPeer[];
  rtcStatuses: Record<string, PeerConnectionStatus>;
  getPeerStats: (peerId: string) => Promise<PeerTransportStats | null>;
  onClose: () => void;
  onUpdateGroup: (params: {
    groupId: string;
    name?: string;
    avatarDataUrl?: string;
    addParticipantIds?: string[];
    removeParticipantIds?: string[];
  }) => Promise<void>;
  onLeaveGroup: (groupId: string) => Promise<void>;
  onUnpairPeer: (peerId: string) => Promise<void>;
}

export const InfoDrawer: React.FC<InfoDrawerProps> = ({
  profile,
  conversation,
  discoveredPeers,
  rtcStatuses,
  getPeerStats,
  onClose,
  onUpdateGroup,
  onLeaveGroup,
  onUnpairPeer,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [groupNameDraft, setGroupNameDraft] = useState(conversation.title);
  const [showAddMember, setShowAddMember] = useState(false);
  const [statsMap, setStatsMap] = useState<Record<string, PeerTransportStats | null>>({});
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const peers = useLiveQuery(() => db.peers.toArray(), []);
  const attachments = useLiveQuery(
    () =>
      db.attachments
        .where('conversationId')
        .equals(conversation.id)
        .filter((a) => a.transferState === 'complete')
        .reverse()
        .toArray(),
    [conversation.id]
  );

  const peerMap = useMemo(() => {
    const map = new Map<string, StoredPeer>();
    for (const p of peers ?? []) map.set(p.peerId, p);
    return map;
  }, [peers]);

  const otherIds = conversation.participantIds.filter((id) => id !== profile.peerId);
  const isAdmin = conversation.type === 'group' && conversation.adminId === profile.peerId;

  useEffect(() => {
    setGroupNameDraft(conversation.title);
  }, [conversation.title]);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      const next: Record<string, PeerTransportStats | null> = {};
      for (const pid of otherIds) {
        next[pid] = await getPeerStats(pid);
      }
      if (active) setStatsMap(next);
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [conversation.id, otherIds.join(','), getPeerStats]);

  const candidatePeersToAdd = useMemo(() => {
    const existing = new Set(conversation.participantIds);
    const merged = new Map<string, { peerId: string; displayName: string; avatarColor: string }>();
    for (const dp of discoveredPeers) {
      if (!existing.has(dp.peer.peerId)) merged.set(dp.peer.peerId, dp.peer);
    }
    for (const p of peers ?? []) {
      if (!existing.has(p.peerId) && !merged.has(p.peerId)) merged.set(p.peerId, p);
    }
    return Array.from(merged.values());
  }, [conversation.participantIds, discoveredPeers, peers]);

  const handleGroupAvatarUpload = async (file: File) => {
    const { dataUrl } = await compressImageToDataUrl(file, 220, 0.85);
    await onUpdateGroup({ groupId: conversation.id, avatarDataUrl: dataUrl });
  };

  const singleOtherPeer = otherIds.length === 1 ? peerMap.get(otherIds[0]) : undefined;

  return (
    <aside className="flex h-full w-full flex-col border-l border-zinc-200/80 bg-zinc-50/95 sm:w-80 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-3 dark:border-zinc-800">
        <h3 className="text-[14px] font-bold tracking-tight text-zinc-950 dark:text-white">
          {conversation.type === 'group' ? 'group info' : 'details'}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <div className="flex flex-col items-center text-center">
          <div className="relative">
            {conversation.type === 'group' && !conversation.avatarDataUrl ? (
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-950">
                <Users className="h-9 w-9" />
              </div>
            ) : (
              <Avatar
                name={conversation.title}
                color={conversation.avatarColor}
                animalId={singleOtherPeer?.animalId}
                dataUrl={conversation.avatarDataUrl ?? singleOtherPeer?.avatarDataUrl}
                size="xl"
              />
            )}

            {conversation.type === 'group' && (
              <>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleGroupAvatarUpload(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  title="Change group image"
                  className="absolute right-0 bottom-0 flex h-7 w-7 items-center justify-center rounded-full bg-zinc-900 text-white shadow-md hover:bg-zinc-700 dark:bg-white dark:text-zinc-950"
                >
                  <Camera className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>

          {conversation.type === 'group' && editingName ? (
            <div className="mt-3 flex items-center gap-1.5">
              <input
                type="text"
                value={groupNameDraft}
                onChange={(e) => setGroupNameDraft(e.target.value)}
                className="rounded-lg border border-zinc-900 bg-white px-2.5 py-1 text-sm font-bold text-zinc-900 outline-none dark:border-white dark:bg-zinc-900 dark:text-zinc-100"
                autoFocus
              />
              <button
                type="button"
                onClick={async () => {
                  await onUpdateGroup({ groupId: conversation.id, name: groupNameDraft });
                  setEditingName(false);
                }}
                className="rounded-lg bg-zinc-900 p-1.5 text-white dark:bg-white dark:text-zinc-950"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="mt-3 flex items-center gap-1.5">
              <h4 className="text-base font-bold tracking-tight text-zinc-950 dark:text-white">
                {conversation.title}
              </h4>
              {conversation.type === 'group' && (
                <button
                  type="button"
                  onClick={() => setEditingName(true)}
                  className="text-xs font-bold text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                >
                  edit
                </button>
              )}
            </div>
          )}

          {singleOtherPeer && (
            <p className="mt-0.5 text-xs text-zinc-400">
              {singleOtherPeer.osLabel} • {singleOtherPeer.isPaired ? 'paired' : 'nearby'}
            </p>
          )}
        </div>

        {conversation.type === 'group' && (
          <section className="rounded-2xl border border-zinc-200/80 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
                members ({conversation.participantIds.length})
              </span>
              <button
                type="button"
                onClick={() => setShowAddMember((s) => !s)}
                className="flex items-center gap-1 text-xs font-bold text-zinc-900 hover:underline dark:text-white"
              >
                <UserPlus className="h-3.5 w-3.5" />
                add
              </button>
            </div>

            {showAddMember && (
              <div className="mb-3 space-y-1 rounded-xl bg-zinc-50 p-2 dark:bg-zinc-800/70">
                <p className="text-[11px] font-medium text-zinc-400">invite someone:</p>
                {candidatePeersToAdd.length === 0 ? (
                  <p className="text-xs text-zinc-400">no other devices found</p>
                ) : (
                  candidatePeersToAdd.map((cp) => (
                    <button
                      key={cp.peerId}
                      type="button"
                      onClick={async () => {
                        await onUpdateGroup({
                          groupId: conversation.id,
                          addParticipantIds: [cp.peerId],
                        });
                        setShowAddMember(false);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs hover:bg-black/5 dark:hover:bg-white/10"
                    >
                      <span className="font-bold text-zinc-800 dark:text-zinc-100">
                        {cp.displayName}
                      </span>
                      <span className="font-bold text-zinc-500">invite</span>
                    </button>
                  ))
                )}
              </div>
            )}

            <div className="space-y-2">
              {conversation.participantIds.map((pid) => {
                const isMe = pid === profile.peerId;
                const p = isMe ? profile : peerMap.get(pid);
                const isConnected = isMe || rtcStatuses[pid] === 'connected';
                const isOnline =
                  isMe || discoveredPeers.some((dp) => dp.peer.peerId === pid);

                return (
                  <div key={pid} className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar
                        name={p?.displayName ?? 'Peer'}
                        color={p?.avatarColor ?? '#8E8E93'}
                        animalId={p?.animalId}
                        dataUrl={p?.avatarDataUrl}
                        size="xs"
                        status={isConnected ? 'p2p' : isOnline ? 'online' : 'offline'}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-zinc-900 dark:text-zinc-100">
                          {p?.displayName ?? pid.slice(0, 8)} {isMe && '(you)'}
                        </p>
                        <p className="text-[10.5px] text-zinc-400">
                          {conversation.adminId === pid ? 'admin • ' : ''}
                          {isMe
                            ? 'this device'
                            : isConnected
                              ? 'online'
                              : isOnline
                                ? 'nearby'
                                : 'offline'}
                        </p>
                      </div>
                    </div>

                    {isAdmin && !isMe && (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateGroup({
                            groupId: conversation.id,
                            removeParticipantIds: [pid],
                          })
                        }
                        title="Remove from group"
                        className="rounded-md p-1 text-zinc-400 hover:bg-red-500/10 hover:text-red-500"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Direct Connection Status */}
        <section className="rounded-2xl border border-zinc-200/80 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-2 flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-emerald-500" />
            <span className="text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
              connection
            </span>
          </div>
          {otherIds.map((pid) => {
            const st = statsMap[pid];
            const p = peerMap.get(pid);
            return (
              <div
                key={pid}
                className="mb-2 rounded-xl bg-zinc-50 p-2.5 text-[11px] last:mb-0 dark:bg-zinc-800/70"
              >
                <div className="mb-1 flex items-center justify-between font-bold text-zinc-800 dark:text-zinc-200">
                  <span>{p?.displayName ?? pid.slice(0, 8)}</span>
                  <span
                    className={
                      st?.chatChannelState === 'open' ? 'text-emerald-500' : 'text-zinc-400'
                    }
                  >
                    {st?.chatChannelState === 'open' ? 'Direct channel open' : st?.connectionState ?? 'offline'}
                  </span>
                </div>
                {st && (
                  <div className="grid grid-cols-2 gap-1 text-zinc-500 dark:text-zinc-400">
                    <span>State: {st.iceConnectionState}</span>
                    <span>
                      Path: {st.localCandidateType ?? '—'} → {st.remoteCandidateType ?? '—'}
                    </span>
                    <span>Sent: {st.bytesSent} B</span>
                    <span>Recv: {st.bytesReceived} B</span>
                  </div>
                )}
              </div>
            );
          })}
          <p className="mt-2 text-[10.5px] text-zinc-400">
            Messages go straight between devices and stay in local storage.
          </p>
        </section>

        {/* Shared Files */}
        <section className="rounded-2xl border border-zinc-200/80 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
          <span className="mb-2 block text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
            files & photos ({attachments?.length ?? 0})
          </span>
          {!attachments || attachments.length === 0 ? (
            <p className="text-xs text-zinc-400">nothing shared yet</p>
          ) : (
            <div className="space-y-1.5">
              {attachments.slice(0, 12).map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 rounded-lg bg-zinc-50 px-2 py-1.5 text-xs dark:bg-zinc-800/70"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  <span className="flex-1 truncate font-bold text-zinc-800 dark:text-zinc-200">
                    {att.fileName}
                  </span>
                  {att.blob && (
                    <a
                      href={URL.createObjectURL(att.blob)}
                      download={att.fileName}
                      className="font-bold text-zinc-900 hover:underline dark:text-white"
                    >
                      save
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {conversation.type === 'group' ? (
          <button
            type="button"
            onClick={() => void onLeaveGroup(conversation.id)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-500/10 py-2.5 text-xs font-bold text-red-600 transition hover:bg-red-500/20 dark:text-red-400"
          >
            <LogOut className="h-4 w-4" />
            leave group
          </button>
        ) : (
          singleOtherPeer?.isPaired && (
            <button
              type="button"
              onClick={() => void onUnpairPeer(singleOtherPeer.peerId)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-500/10 py-2.5 text-xs font-bold text-red-600 transition hover:bg-red-500/20 dark:text-red-400"
            >
              unpair device
            </button>
          )
        )}
      </div>
    </aside>
  );
};
