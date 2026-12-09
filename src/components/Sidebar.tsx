import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Pin,
  QrCode,
  Search,
  Settings,
  SquarePen,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type LocalProfile, type StoredConversation, type StoredPeer } from '../db/database';
import type { DiscoveredPeer, ServerRuntimeInfo, SignalingStatus } from '../network/signalingClient';
import type { PeerConnectionStatus } from '../network/webrtcManager';
import { Avatar } from './Avatar';

interface SidebarProps {
  profile: LocalProfile;
  signalingStatus: SignalingStatus;
  serverInfo: ServerRuntimeInfo | null;
  discoveredPeers: DiscoveredPeer[];
  latestLanPeer: { peerId: string; displayName: string; animalId?: string } | null;
  rtcStatuses: Record<string, PeerConnectionStatus>;
  typingByConversation: Record<string, string[]>;
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onSelectPeer: (peerId: string) => void;
  onDismissLatestLanPeer: () => void;
  onOpenNewChat: () => void;
  onOpenPairing: () => void;
  onOpenSettings: () => void;
  onTogglePin: (conversationId: string) => void;
  onDeleteConversation: (conversationId: string) => void;
}

function formatRelativeTime(ts: number): string {
  if (!ts) return '';
  const date = new Date(ts);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday';
  }
  const diffDays = Math.floor((now.getTime() - ts) / 86_400_000);
  if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export const Sidebar: React.FC<SidebarProps> = ({
  profile,
  signalingStatus,
  serverInfo,
  discoveredPeers,
  latestLanPeer,
  rtcStatuses,
  typingByConversation,
  activeConversationId,
  onSelectConversation,
  onSelectPeer,
  onDismissLatestLanPeer,
  onOpenNewChat,
  onOpenPairing,
  onOpenSettings,
  onTogglePin,
  onDeleteConversation,
}) => {
  const [searchQuery, setSearchQuery] = useState('');

  const conversations = useLiveQuery(async () => {
    const list = await db.conversations.toArray();
    return list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return (b.lastMessageAt || b.updatedAt) - (a.lastMessageAt || a.updatedAt);
    });
  }, []);

  const storedPeers = useLiveQuery(() => db.peers.toArray(), []);
  const peerMap = useMemo(() => {
    const map = new Map<string, StoredPeer>();
    for (const p of storedPeers ?? []) map.set(p.peerId, p);
    return map;
  }, [storedPeers]);

  const matchingConversationIdsFromMessages = useLiveQuery(async () => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const matches = await db.messages
      .filter((m) => m.text.toLowerCase().includes(q) || (m.attachmentMeta?.fileName.toLowerCase().includes(q) ?? false))
      .toArray();
    return new Set(matches.map((m) => m.conversationId));
  }, [searchQuery]);

  const filteredConversations = useMemo(() => {
    const list = conversations ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.lastMessageText.toLowerCase().includes(q) ||
        (matchingConversationIdsFromMessages?.has(c.id) ?? false)
    );
  }, [conversations, searchQuery, matchingConversationIdsFromMessages]);

  const filteredDiscovered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return discoveredPeers;
    return discoveredPeers.filter((dp) => dp.peer.displayName.toLowerCase().includes(q));
  }, [discoveredPeers, searchQuery]);

  const getConversationStatus = (conv: StoredConversation): 'p2p' | 'online' | 'offline' => {
    const others = conv.participantIds.filter((id) => id !== profile.peerId);
    if (others.some((id) => rtcStatuses[id] === 'connected')) return 'p2p';
    if (others.some((id) => discoveredPeers.some((dp) => dp.peer.peerId === id))) return 'online';
    return 'offline';
  };

  const statusText =
    signalingStatus !== 'connected'
      ? 'offline'
      : serverInfo?.mode === 'hosted'
        ? 'hosted'
        : 'on wi-fi';

  return (
    <aside className="flex h-full w-full flex-col border-r border-zinc-200/80 bg-zinc-50/90 dark:border-zinc-800/80 dark:bg-zinc-950">
      {/* Brand + Actions */}
      <div className="flex items-center justify-between px-4 pt-3.5 pb-1">
        <span className="text-[15px] font-bold tracking-tight text-zinc-950 dark:text-white">
          straytext
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onOpenPairing}
            title="Pair or connect device"
            aria-label="Pair Device"
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <QrCode className="h-[17px] w-[17px]" />
          </button>
          <button
            type="button"
            onClick={onOpenNewChat}
            title="New message"
            aria-label="New Message"
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-900 transition hover:bg-zinc-200/70 dark:text-white dark:hover:bg-zinc-800"
          >
            <SquarePen className="h-[17px] w-[17px]" />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            title="Settings"
            aria-label="Settings"
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 transition hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <Settings className="h-[17px] w-[17px]" />
          </button>
        </div>
      </div>

      {/* User Profile */}
      <div className="px-4 pt-1.5 pb-2">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-zinc-200/60 dark:hover:bg-zinc-900"
        >
          <Avatar
            name={profile.displayName}
            color={profile.avatarColor}
            animalId={profile.animalId}
            dataUrl={profile.avatarDataUrl}
            size="md"
            status={signalingStatus === 'connected' ? 'p2p' : 'offline'}
          />
          <div className="min-w-0 flex-1">
            <span
              data-testid="self-display-name"
              className="block truncate text-[16px] font-bold tracking-tight text-zinc-950 dark:text-white"
            >
              {profile.displayName}
            </span>
            <span className="text-[11.5px] font-medium text-zinc-500 dark:text-zinc-400">
              {statusText}
            </span>
          </div>
        </button>

        {/* "Say hi to [name]" prompt underneath user profile when a new LAN user is detected */}
        {latestLanPeer && (
          <div
            data-testid="say-hi-banner"
            className="animate-say-hi mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
          >
            <button
              type="button"
              onClick={() => {
                onSelectPeer(latestLanPeer.peerId);
                onDismissLatestLanPeer();
              }}
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
            >
              <Avatar
                name={latestLanPeer.displayName}
                color="#18181B"
                animalId={latestLanPeer.animalId ?? peerMap.get(latestLanPeer.peerId)?.animalId}
                dataUrl={peerMap.get(latestLanPeer.peerId)?.avatarDataUrl}
                size="xs"
              />
              <span className="truncate text-[12.5px] font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                Say hi to {latestLanPeer.displayName}
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            </button>
            <button
              type="button"
              onClick={onDismissLatestLanPeer}
              aria-label="Dismiss"
              className="rounded-full p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      {/* Search */}
      <div className="px-4 py-1.5">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="search"
            className="w-full rounded-xl bg-zinc-200/70 py-1.5 pr-8 pl-8 text-[13px] font-medium text-zinc-900 outline-none placeholder:font-normal placeholder:text-zinc-400 focus:bg-white focus:ring-1 focus:ring-zinc-900/20 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:bg-zinc-800 dark:focus:ring-white/20"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Nearby Devices */}
      <div className="px-4 pt-2 pb-2">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-bold tracking-wider text-zinc-400 uppercase">
            nearby ({filteredDiscovered.length})
          </span>
          <button
            type="button"
            onClick={onOpenPairing}
            className="text-[11px] font-bold text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white"
          >
            pair / qr
          </button>
        </div>

        {filteredDiscovered.length === 0 ? (
          <div className="flex items-center justify-between rounded-xl border border-dashed border-zinc-200 px-3 py-2 text-xs text-zinc-400 dark:border-zinc-800">
            <span>
              {signalingStatus === 'connected' ? 'nobody nearby yet' : 'offline'}
            </span>
            <button
              type="button"
              onClick={onOpenPairing}
              className="font-bold text-zinc-700 hover:underline dark:text-zinc-300"
            >
              connect
            </button>
          </div>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {filteredDiscovered.map(({ peer, scopes }) => {
              const stored = peerMap.get(peer.peerId);
              const isReady = rtcStatuses[peer.peerId] === 'connected';
              const scopeTag = scopes.has('paired')
                ? 'paired'
                : scopes.has('lan')
                  ? 'wi-fi'
                  : scopes.has('room')
                    ? 'room'
                    : 'net';

              return (
                <button
                  key={peer.peerId}
                  type="button"
                  onClick={() => onSelectPeer(peer.peerId)}
                  className="group flex w-16 shrink-0 flex-col items-center gap-1 rounded-xl p-1.5 transition hover:bg-zinc-200/60 active:scale-95 dark:hover:bg-zinc-900"
                  title={`${peer.displayName} (${peer.osLabel})`}
                >
                  <Avatar
                    name={peer.displayName}
                    color={peer.avatarColor}
                    animalId={peer.animalId ?? stored?.animalId}
                    dataUrl={stored?.avatarDataUrl}
                    size="md"
                    status={isReady ? 'p2p' : 'online'}
                    deviceType={peer.deviceType}
                  />
                  <span className="w-full truncate text-center text-[11px] font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                    {peer.displayName}
                  </span>
                  <span className="text-[9.5px] font-medium text-zinc-400">{scopeTag}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="mx-4 border-t border-zinc-200/70 dark:border-zinc-800/80" />

      {/* Conversations */}
      <div className="flex-1 overflow-y-auto px-2 py-2">
        {filteredConversations.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center px-6 text-center">
            <p className="text-[13px] font-bold text-zinc-700 dark:text-zinc-300">
              {searchQuery ? 'nothing matched' : 'no chats yet'}
            </p>
            <p className="mt-0.5 text-xs text-zinc-400">
              {searchQuery ? 'try another word' : 'tap someone above to say hi'}
            </p>
          </div>
        ) : (
          <div className="space-y-0.5">
            {filteredConversations.map((conv) => {
              const isSelected = conv.id === activeConversationId;
              const typingIds = typingByConversation[conv.id] ?? [];
              const otherId =
                conv.type === 'direct'
                  ? conv.participantIds.find((id) => id !== profile.peerId)
                  : undefined;
              const peerRecord = otherId ? peerMap.get(otherId) : undefined;
              const status = getConversationStatus(conv);

              return (
                <div
                  key={conv.id}
                  onClick={() => onSelectConversation(conv.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectConversation(conv.id);
                    }
                  }}
                  className={`group relative flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2.5 transition ${
                    isSelected
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                      : 'hover:bg-zinc-200/60 dark:hover:bg-zinc-900'
                  }`}
                >
                  <div className="flex w-2 shrink-0 items-center justify-center">
                    {conv.unreadCount > 0 && !isSelected && (
                      <span className="h-2 w-2 rounded-full bg-zinc-900 dark:bg-white" />
                    )}
                  </div>

                  {conv.type === 'group' && !conv.avatarDataUrl ? (
                    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-white dark:bg-zinc-700">
                      <Users className="h-5 w-5" />
                      {status !== 'offline' && (
                        <span
                          className={`absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-white dark:border-zinc-950 ${
                            status === 'p2p' ? 'bg-emerald-500' : 'bg-sky-500'
                          }`}
                        />
                      )}
                    </div>
                  ) : (
                    <Avatar
                      name={conv.title}
                      color={conv.avatarColor}
                      animalId={peerRecord?.animalId}
                      dataUrl={conv.avatarDataUrl ?? peerRecord?.avatarDataUrl}
                      size="md"
                      status={status}
                      deviceType={peerRecord?.deviceType}
                    />
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`truncate text-[14px] font-bold tracking-tight ${
                          isSelected
                            ? 'text-white dark:text-zinc-950'
                            : 'text-zinc-950 dark:text-white'
                        }`}
                      >
                        {conv.pinned && <Pin className="mr-1 inline h-3 w-3 opacity-70" />}
                        {conv.title}
                      </span>
                      <span
                        className={`shrink-0 text-[11px] tabular-nums ${
                          isSelected
                            ? 'text-zinc-300 dark:text-zinc-600'
                            : 'text-zinc-400'
                        }`}
                      >
                        {formatRelativeTime(conv.lastMessageAt || conv.updatedAt)}
                      </span>
                    </div>

                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p
                        className={`truncate text-[12.5px] ${
                          typingIds.length > 0
                            ? isSelected
                              ? 'text-zinc-200 italic dark:text-zinc-700'
                              : 'font-medium text-zinc-900 italic dark:text-zinc-100'
                            : isSelected
                              ? 'text-zinc-300 dark:text-zinc-600'
                              : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {typingIds.length > 0
                          ? 'typing…'
                          : conv.lastMessageText || 'no messages yet'}
                      </p>

                      {conv.unreadCount > 0 && (
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                            isSelected
                              ? 'bg-white text-zinc-950 dark:bg-zinc-950 dark:text-white'
                              : 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                          }`}
                        >
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className={`hidden items-center gap-0.5 group-hover:flex ${
                      isSelected ? 'text-zinc-300 dark:text-zinc-600' : 'text-zinc-400'
                    }`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onTogglePin(conv.id)}
                      title={conv.pinned ? 'Unpin' : 'Pin'}
                      className="rounded-md p-1 hover:bg-black/10 dark:hover:bg-white/10"
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteConversation(conv.id)}
                      title="Delete chat"
                      className="rounded-md p-1 hover:bg-black/10 hover:text-red-500 dark:hover:bg-white/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Author Footer */}
      <div className="border-t border-zinc-200/70 px-4 py-2.5 text-[11px] text-zinc-400 dark:border-zinc-800/80">
        made by{' '}
        <a
          href="https://aaryaman.xyz"
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-zinc-700 underline decoration-zinc-300 underline-offset-2 transition hover:text-zinc-950 dark:text-zinc-300 dark:decoration-zinc-700 dark:hover:text-white"
        >
          aaryaman shrivastav
        </a>
      </div>
    </aside>
  );
};
