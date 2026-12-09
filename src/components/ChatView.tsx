import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Download,
  FileText,
  Info,
  Paperclip,
  RefreshCw,
  Reply,
  Search,
  Smile,
  Users,
  X,
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  db,
  type LocalProfile,
  type StoredAttachment,
  type StoredConversation,
  type StoredMessage,
  type StoredPeer,
} from '../db/database';
import type { DiscoveredPeer } from '../network/signalingClient';
import type { PeerConnectionStatus } from '../network/webrtcManager';
import { Avatar } from './Avatar';
import { EmojiPicker, TAPBACK_EMOJIS } from './EmojiPicker';

interface ChatViewProps {
  profile: LocalProfile;
  conversation: StoredConversation;
  discoveredPeers: DiscoveredPeer[];
  rtcStatuses: Record<string, PeerConnectionStatus>;
  typingPeerIds: string[];
  onBackMobile: () => void;
  onOpenInfo: () => void;
  onSendMessage: (params: { text: string; replyToId?: string; files?: File[] }) => Promise<void>;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onTyping: (isTyping: boolean) => void;
  onMarkRead: () => void;
  onRequestAttachment: (attachmentId: string, messageId: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDividerTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `Today ${timeStr}`;

  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (
    d.getFullYear() === yest.getFullYear() &&
    d.getMonth() === yest.getMonth() &&
    d.getDate() === yest.getDate()
  ) {
    return `Yesterday ${timeStr}`;
  }
  return `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} ${timeStr}`;
}

function isEmojiOnly(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 16) return false;
  const stripped = trimmed.replace(/\s+/g, '');
  if (/[a-zA-Z0-9]/.test(stripped)) return false;
  try {
    const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
    const graphemes = Array.from(seg.segment(stripped));
    return graphemes.length >= 1 && graphemes.length <= 3 && /\p{Emoji}/u.test(stripped);
  } catch {
    return false;
  }
}

const AttachmentBubbleContent: React.FC<{
  msg: StoredMessage;
  attachment?: StoredAttachment;
  isSelf: boolean;
  onOpenImage: (url: string, fileName: string) => void;
  onRequestRetry: (attachmentId: string, messageId: string) => void;
}> = ({ msg, attachment, isSelf, onOpenImage, onRequestRetry }) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!attachment?.blob) {
      setObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(attachment.blob);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [attachment?.blob]);

  const meta = msg.attachmentMeta;
  if (!meta) return null;

  if (meta.isImage) {
    const src = objectUrl ?? attachment?.thumbnailDataUrl ?? meta.thumbnailDataUrl;
    const isComplete = attachment?.transferState === 'complete' && Boolean(objectUrl);

    return (
      <div className="mb-1 overflow-hidden rounded-2xl">
        {src ? (
          <div className="relative">
            <img
              src={src}
              alt={meta.fileName}
              onClick={() => isComplete && objectUrl && onOpenImage(objectUrl, meta.fileName)}
              className={`max-h-72 w-full max-w-[280px] rounded-2xl object-cover ${
                isComplete ? 'cursor-zoom-in' : 'opacity-80 blur-[1px]'
              }`}
            />
            {!isComplete && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/35 text-xs font-medium text-white backdrop-blur-xs">
                {attachment?.transferState === 'transferring' ? (
                  <span>
                    receiving… {Math.round(((attachment.bytesTransferred ?? 0) / Math.max(1, meta.size)) * 100)}%
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onRequestRetry(meta.attachmentId, msg.id)}
                    className="flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 backdrop-blur-md hover:bg-white/30"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Fetch Photo ({formatBytes(meta.size)})
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex h-36 w-56 items-center justify-center rounded-2xl bg-black/10 text-xs dark:bg-white/10">
            loading photo…
          </div>
        )}
      </div>
    );
  }

  const isComplete = attachment?.transferState === 'complete' && Boolean(objectUrl);
  const progress =
    meta.size > 0
      ? Math.min(100, Math.round(((attachment?.bytesTransferred ?? 0) / meta.size) * 100))
      : 100;

  return (
    <div
      className={`mb-1 flex min-w-[210px] items-center gap-2.5 rounded-xl px-2.5 py-2 ${
        isSelf
          ? 'bg-white/12 dark:bg-black/10'
          : 'bg-black/[0.05] dark:bg-white/[0.08]'
      }`}
    >
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
          isSelf
            ? 'bg-white/20 text-white dark:bg-black/15 dark:text-zinc-950'
            : 'bg-zinc-900/10 text-zinc-900 dark:bg-white/15 dark:text-white'
        }`}
      >
        <FileText className="h-4.5 w-4.5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-bold">{meta.fileName}</p>
        <p className="text-[11px] opacity-70">
          {formatBytes(meta.size)}
          {attachment?.transferState === 'transferring' && ` • ${progress}%`}
        </p>
      </div>
      {isComplete && objectUrl ? (
        <a
          href={objectUrl}
          download={meta.fileName}
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${
            isSelf
              ? 'bg-white/20 text-white hover:bg-white/30 dark:bg-black/15 dark:text-zinc-950'
              : 'bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-950'
          }`}
          title="Download file"
        >
          <Download className="h-4 w-4" />
        </a>
      ) : (
        <button
          type="button"
          onClick={() => onRequestRetry(meta.attachmentId, msg.id)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/10 transition hover:bg-black/20 dark:bg-white/15"
          title="Request file"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};

export const ChatView: React.FC<ChatViewProps> = ({
  profile,
  conversation,
  discoveredPeers,
  rtcStatuses,
  typingPeerIds,
  onBackMobile,
  onOpenInfo,
  onSendMessage,
  onToggleReaction,
  onTyping,
  onMarkRead,
  onRequestAttachment,
}) => {
  const [draft, setDraft] = useState('');
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [replyToMsg, setReplyToMsg] = useState<StoredMessage | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reactionTargetId, setReactionTargetId] = useState<string | null>(null);
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [searchMatchIdx, setSearchMatchIdx] = useState(0);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; fileName: string } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [sendAnimating, setSendAnimating] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const isTypingRef = useRef(false);

  const messages = useLiveQuery(
    () =>
      db.messages
        .where('[conversationId+createdAt]')
        .between([conversation.id, 0], [conversation.id, Number.MAX_SAFE_INTEGER])
        .toArray(),
    [conversation.id]
  );

  const attachments = useLiveQuery(
    () => db.attachments.where('conversationId').equals(conversation.id).toArray(),
    [conversation.id]
  );

  const peers = useLiveQuery(() => db.peers.toArray(), []);

  const peerMap = useMemo(() => {
    const map = new Map<string, StoredPeer>();
    for (const p of peers ?? []) map.set(p.peerId, p);
    return map;
  }, [peers]);

  const attachmentMap = useMemo(() => {
    const map = new Map<string, StoredAttachment>();
    for (const a of attachments ?? []) map.set(a.id, a);
    return map;
  }, [attachments]);

  const messageMap = useMemo(() => {
    const map = new Map<string, StoredMessage>();
    for (const m of messages ?? []) map.set(m.id, m);
    return map;
  }, [messages]);

  useEffect(() => {
    if (messages && messages.length > 0) {
      onMarkRead();
    }
  }, [conversation.id, messages?.length, onMarkRead]);

  const prevMsgCountRef = useRef(0);
  useEffect(() => {
    prevMsgCountRef.current = 0;
    setReplyToMsg(null);
    setShowInChatSearch(false);
    setChatSearchQuery('');
    requestAnimationFrame(() => {
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    });
  }, [conversation.id]);

  useEffect(() => {
    const count = messages?.length ?? 0;
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 180;
    if (count > prevMsgCountRef.current && (nearBottom || prevMsgCountRef.current === 0)) {
      requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight;
      });
    }
    prevMsgCountRef.current = count;
  }, [messages?.length, typingPeerIds.length]);

  const searchMatches = useMemo(() => {
    const q = chatSearchQuery.trim().toLowerCase();
    if (!q || !messages) return [];
    return messages.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        (m.attachmentMeta?.fileName.toLowerCase().includes(q) ?? false)
    );
  }, [chatSearchQuery, messages]);

  const jumpToMessage = (messageId: string) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(messageId);
      window.setTimeout(() => setHighlightedMsgId(null), 1600);
    }
  };

  useEffect(() => {
    if (searchMatches.length > 0 && searchMatchIdx < searchMatches.length) {
      jumpToMessage(searchMatches[searchMatchIdx].id);
    }
  }, [searchMatchIdx, searchMatches]);

  const otherParticipantIds = conversation.participantIds.filter((id) => id !== profile.peerId);
  const readyCount = otherParticipantIds.filter((id) => rtcStatuses[id] === 'connected').length;
  const onlineCount = otherParticipantIds.filter((id) =>
    discoveredPeers.some((dp) => dp.peer.peerId === id)
  ).length;

  const headerStatus =
    conversation.type === 'group'
      ? `${conversation.participantIds.length} people · ${Math.max(readyCount, onlineCount)} online`
      : readyCount > 0
        ? 'online'
        : onlineCount > 0
          ? 'connecting…'
          : 'offline';

  const avatarStatus: 'p2p' | 'online' | 'offline' =
    readyCount > 0 ? 'p2p' : onlineCount > 0 ? 'online' : 'offline';

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(130, textareaRef.current.scrollHeight)}px`;
    }

    if (val.trim().length > 0) {
      if (!isTypingRef.current) {
        isTypingRef.current = true;
        onTyping(true);
      }
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = window.setTimeout(() => {
        isTypingRef.current = false;
        onTyping(false);
      }, 2200);
    } else if (isTypingRef.current) {
      isTypingRef.current = false;
      onTyping(false);
    }
  };

  const handleSend = async () => {
    const text = draft.trim();
    const files = stagedFiles;
    if (!text && files.length === 0) return;

    setSendAnimating(true);
    window.setTimeout(() => setSendAnimating(false), 320);

    setDraft('');
    setStagedFiles([]);
    const replyId = replyToMsg?.id;
    setReplyToMsg(null);
    setShowEmojiPicker(false);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';

    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTyping(false);
    }

    await onSendMessage({ text, replyToId: replyId, files });
    requestAnimationFrame(() => {
      if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
    });
  };

  const lastOutgoingMessageId = useMemo(() => {
    if (!messages) return null;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].senderId === profile.peerId && messages[i].kind !== 'system') {
        return messages[i].id;
      }
    }
    return null;
  }, [messages, profile.peerId]);

  const otherPeer = otherParticipantIds.length === 1 ? peerMap.get(otherParticipantIds[0]) : undefined;

  return (
    <div
      className="relative flex h-full flex-1 flex-col bg-white dark:bg-zinc-950"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) {
          setStagedFiles((prev) => [...prev, ...files]);
        }
      }}
      onClick={() => {
        setShowEmojiPicker(false);
        setReactionTargetId(null);
      }}
    >
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-black/10 backdrop-blur-xs dark:bg-white/5">
          <div className="rounded-2xl border-2 border-dashed border-zinc-900 bg-white px-8 py-6 text-center shadow-xl dark:border-white dark:bg-zinc-900">
            <Paperclip className="mx-auto mb-2 h-7 w-7 text-zinc-900 dark:text-white" />
            <p className="text-sm font-bold text-zinc-950 dark:text-white">
              drop files to send
            </p>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="z-20 flex shrink-0 items-center justify-between border-b border-zinc-200/80 bg-white/90 px-3 py-2.5 backdrop-blur-xl dark:border-zinc-800/80 dark:bg-zinc-950/90">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBackMobile}
            className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-900 transition hover:bg-zinc-100 md:hidden dark:text-white dark:hover:bg-zinc-900"
            aria-label="Back to chats"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>

          {conversation.type === 'group' && !conversation.avatarDataUrl ? (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-950">
              <Users className="h-4.5 w-4.5" />
            </div>
          ) : (
            <Avatar
              name={conversation.title}
              color={conversation.avatarColor}
              animalId={otherPeer?.animalId}
              dataUrl={conversation.avatarDataUrl ?? otherPeer?.avatarDataUrl}
              size="sm"
              status={avatarStatus}
              deviceType={otherPeer?.deviceType}
            />
          )}

          <button type="button" onClick={onOpenInfo} className="min-w-0 text-left">
            <h2 className="truncate text-[16px] font-bold tracking-tight text-zinc-950 dark:text-white">
              {conversation.title}
            </h2>
            <p className="truncate text-[11.5px] font-medium text-zinc-400">
              {headerStatus}
            </p>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowInChatSearch((s) => !s)}
            title="Search conversation"
            className={`flex h-8.5 w-8.5 items-center justify-center rounded-full transition ${
              showInChatSearch
                ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950'
                : 'text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-900'
            }`}
          >
            <Search className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenInfo}
            title="Conversation info"
            className="flex h-8.5 w-8.5 items-center justify-center rounded-full text-zinc-600 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            <Info className="h-4.5 w-4.5" />
          </button>
        </div>
      </header>

      {/* In-Chat Search */}
      {showInChatSearch && (
        <div className="flex items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-4 py-2 dark:border-zinc-800 dark:bg-zinc-900">
          <Search className="h-4 w-4 text-zinc-400" />
          <input
            type="text"
            autoFocus
            value={chatSearchQuery}
            onChange={(e) => {
              setChatSearchQuery(e.target.value);
              setSearchMatchIdx(0);
            }}
            placeholder="find in chat…"
            className="flex-1 bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100"
          />
          {chatSearchQuery && (
            <span className="text-xs text-zinc-400 tabular-nums">
              {searchMatches.length === 0
                ? '0'
                : `${searchMatchIdx + 1}/${searchMatches.length}`}
            </span>
          )}
          <button
            type="button"
            disabled={searchMatches.length === 0}
            onClick={() =>
              setSearchMatchIdx((i) => (i - 1 + searchMatches.length) % searchMatches.length)
            }
            className="rounded-md p-1 text-zinc-500 hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={searchMatches.length === 0}
            onClick={() => setSearchMatchIdx((i) => (i + 1) % searchMatches.length)}
            className="rounded-md p-1 text-zinc-500 hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setShowInChatSearch(false);
              setChatSearchQuery('');
            }}
            className="rounded-md p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Messages */}
      <div
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          setShowScrollBottom(el.scrollHeight - el.scrollTop - el.clientHeight > 260);
        }}
        className="flex-1 overflow-y-auto px-3 py-4 sm:px-6"
      >
        {!messages || messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <Avatar
              name={conversation.title}
              color={conversation.avatarColor}
              animalId={otherPeer?.animalId}
              dataUrl={conversation.avatarDataUrl ?? otherPeer?.avatarDataUrl}
              size="lg"
            />
            <p className="mt-3 text-base font-bold tracking-tight text-zinc-900 dark:text-white">
              say hi to {conversation.title}
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              messages stay on your devices
            </p>
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col">
            {messages.map((msg, idx) => {
              const prev = idx > 0 ? messages[idx - 1] : undefined;
              const next = idx < messages.length - 1 ? messages[idx + 1] : undefined;

              const showTimeDivider =
                !prev || msg.createdAt - prev.createdAt > 15 * 60 * 1000;

              if (msg.kind === 'system') {
                return (
                  <React.Fragment key={msg.id}>
                    {showTimeDivider && (
                      <div className="my-3 text-center text-[11px] font-medium text-zinc-400">
                        {formatDividerTime(msg.createdAt)}
                      </div>
                    )}
                    <div className="my-2 text-center">
                      <span className="inline-block rounded-full bg-zinc-100 px-3 py-1 text-[11.5px] text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400">
                        {msg.text}
                      </span>
                    </div>
                  </React.Fragment>
                );
              }

              const isSelf = msg.senderId === profile.peerId;
              const sameSenderAsPrev =
                prev &&
                prev.kind !== 'system' &&
                prev.senderId === msg.senderId &&
                msg.createdAt - prev.createdAt < 3 * 60 * 1000;
              const sameSenderAsNext =
                next &&
                next.kind !== 'system' &&
                next.senderId === msg.senderId &&
                next.createdAt - msg.createdAt < 3 * 60 * 1000;

              const showTail = !sameSenderAsNext;
              const showGroupSenderName =
                conversation.type === 'group' && !isSelf && !sameSenderAsPrev;
              const senderPeer = peerMap.get(msg.senderId);
              const replyOriginal = msg.replyToId ? messageMap.get(msg.replyToId) : undefined;
              const attachment = msg.attachmentId ? attachmentMap.get(msg.attachmentId) : undefined;
              const emojiOnly = msg.kind === 'text' && !msg.replyToId && isEmojiOnly(msg.text);
              const reactionEntries = Object.entries(msg.reactions ?? {}).filter(
                ([, users]) => users.length > 0
              );

              const isSearchHit =
                chatSearchQuery.trim().length > 0 &&
                (msg.text.toLowerCase().includes(chatSearchQuery.trim().toLowerCase()) ||
                  (msg.attachmentMeta?.fileName
                    .toLowerCase()
                    .includes(chatSearchQuery.trim().toLowerCase()) ??
                    false));

              const isHighlighted = highlightedMsgId === msg.id;

              return (
                <React.Fragment key={msg.id}>
                  {showTimeDivider && (
                    <div className="my-3 text-center text-[11px] font-medium text-zinc-400">
                      {formatDividerTime(msg.createdAt)}
                    </div>
                  )}

                  <div
                    id={`msg-${msg.id}`}
                    className={`group relative flex flex-col ${
                      isSelf
                        ? 'animate-bubble-send items-end'
                        : 'animate-bubble-recv items-start'
                    } ${sameSenderAsPrev ? 'mt-0.5' : 'mt-2.5'} ${
                      reactionEntries.length > 0 ? 'mb-3' : ''
                    } ${
                      isHighlighted
                        ? 'rounded-2xl ring-2 ring-zinc-900 ring-offset-4 dark:ring-white dark:ring-offset-zinc-950'
                        : ''
                    }`}
                  >
                    {showGroupSenderName && (
                      <span className="mb-0.5 ml-10 text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                        {senderPeer?.displayName ?? msg.senderName}
                      </span>
                    )}

                    <div
                      className={`flex max-w-[82%] items-end gap-2 sm:max-w-[70%] ${
                        isSelf ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      {conversation.type === 'group' && !isSelf && (
                        <div className="w-7 shrink-0">
                          {showTail && (
                            <Avatar
                              name={senderPeer?.displayName ?? msg.senderName}
                              color={senderPeer?.avatarColor ?? '#8E8E93'}
                              animalId={senderPeer?.animalId}
                              dataUrl={senderPeer?.avatarDataUrl}
                              size="xs"
                            />
                          )}
                        </div>
                      )}

                      <div className="relative flex flex-col">
                        <div
                          onDoubleClick={() => setReactionTargetId(msg.id)}
                          className={`relative px-3.5 py-2 text-[14.5px] leading-[1.4] break-words transition ${
                            emojiOnly
                              ? 'bg-transparent px-1 py-0.5 text-4xl leading-none'
                              : isSelf
                                ? `rounded-[20px] bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 ${
                                    showTail ? 'rounded-br-[5px]' : ''
                                  }`
                                : `rounded-[20px] bg-zinc-100 text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100 ${
                                    showTail ? 'rounded-bl-[5px]' : ''
                                  }`
                          } ${isSearchHit ? 'ring-2 ring-amber-400' : ''}`}
                        >
                          {replyOriginal && (
                            <button
                              type="button"
                              onClick={() => jumpToMessage(replyOriginal.id)}
                              className={`mb-1.5 block w-full rounded-xl border-l-2 px-2.5 py-1 text-left text-xs ${
                                isSelf
                                  ? 'border-white/60 bg-white/12 text-white/90 dark:border-zinc-950/60 dark:bg-black/10 dark:text-zinc-900'
                                  : 'border-zinc-900 bg-black/[0.05] text-zinc-600 dark:border-white dark:bg-white/[0.08] dark:text-zinc-300'
                              }`}
                            >
                              <p className="font-bold">
                                {replyOriginal.senderId === profile.peerId
                                  ? 'You'
                                  : peerMap.get(replyOriginal.senderId)?.displayName ??
                                    replyOriginal.senderName}
                              </p>
                              <p className="truncate opacity-80">
                                {replyOriginal.text ||
                                  replyOriginal.attachmentMeta?.fileName ||
                                  'Attachment'}
                              </p>
                            </button>
                          )}

                          {msg.attachmentMeta && (
                            <AttachmentBubbleContent
                              msg={msg}
                              attachment={attachment}
                              isSelf={isSelf}
                              onOpenImage={(url, fileName) => setLightbox({ url, fileName })}
                              onRequestRetry={(attId, mId) => onRequestAttachment(attId, mId)}
                            />
                          )}

                          {msg.text && <p className="whitespace-pre-wrap">{msg.text}</p>}
                        </div>

                        {reactionEntries.length > 0 && (
                          <div
                            className={`z-10 -mt-2 flex flex-wrap gap-1 ${
                              isSelf ? 'justify-end pr-2' : 'justify-start pl-2'
                            }`}
                          >
                            {reactionEntries.map(([emoji, users]) => {
                              const iReacted = users.includes(profile.peerId);
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => onToggleReaction(msg.id, emoji)}
                                  className={`flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-xs shadow-xs transition hover:scale-105 ${
                                    iReacted
                                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                                      : 'border-zinc-200 bg-white text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100'
                                  }`}
                                >
                                  <span>{emoji}</span>
                                  {users.length > 1 && (
                                    <span className="text-[10px] font-bold tabular-nums">
                                      {users.length}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div
                        className={`flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 ${
                          reactionTargetId === msg.id ? 'opacity-100' : ''
                        }`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setReactionTargetId((cur) => (cur === msg.id ? null : msg.id))
                          }
                          title="React"
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          <Smile className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyToMsg(msg);
                            textareaRef.current?.focus();
                          }}
                          title="Reply"
                          className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 hover:bg-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          <Reply className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {reactionTargetId === msg.id && (
                      <div
                        className={`animate-modal-pop z-30 mt-1 flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-2 py-1 shadow-lg dark:border-zinc-800 dark:bg-zinc-900 ${
                          isSelf ? 'self-end' : 'ml-8 self-start'
                        }`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {TAPBACK_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              onToggleReaction(msg.id, emoji);
                              setReactionTargetId(null);
                            }}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-lg transition hover:scale-125 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    {isSelf && msg.id === lastOutgoingMessageId && (
                      <div className="mt-1 mr-1 text-[11px] font-medium text-zinc-400">
                        {msg.status === 'queued' && 'queued'}
                        {msg.status === 'sent' && 'sent'}
                        {msg.status === 'delivered' &&
                          (conversation.type === 'group'
                            ? `delivered to ${msg.deliveredTo.length}/${Math.max(1, otherParticipantIds.length)}`
                            : 'delivered')}
                        {msg.status === 'read' &&
                          (conversation.type === 'group'
                            ? `read by ${msg.readBy.length}/${Math.max(1, otherParticipantIds.length)}`
                            : `read ${new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}`)}
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            })}

            {typingPeerIds.length > 0 && (
              <div className="mt-2.5 flex items-center gap-2">
                <div className="inline-flex items-center gap-1 rounded-[20px] rounded-bl-[5px] bg-zinc-100 px-4 py-3 dark:bg-zinc-900">
                  <span className="typing-dot-1 h-2 w-2 rounded-full bg-zinc-400" />
                  <span className="typing-dot-2 h-2 w-2 rounded-full bg-zinc-400" />
                  <span className="typing-dot-3 h-2 w-2 rounded-full bg-zinc-400" />
                </div>
                {conversation.type === 'group' && (
                  <span className="text-[11px] text-zinc-400">
                    {typingPeerIds
                      .map((id) => peerMap.get(id)?.displayName ?? 'someone')
                      .join(', ')}{' '}
                    typing…
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {showScrollBottom && (
        <button
          type="button"
          onClick={() => {
            if (listRef.current) {
              listRef.current.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
            }
          }}
          className="absolute right-6 bottom-24 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-700 shadow-md transition hover:scale-105 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
          title="Jump to latest"
        >
          <ArrowDown className="h-4.5 w-4.5" />
        </button>
      )}

      {/* Composer */}
      <footer className="relative z-20 shrink-0 border-t border-zinc-200/80 bg-white/95 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:px-5 dark:border-zinc-800/80 dark:bg-zinc-950/95">
        {replyToMsg && (
          <div className="mx-auto mb-2 flex max-w-3xl items-center justify-between rounded-xl border-l-2 border-zinc-900 bg-zinc-100 px-3 py-1.5 text-xs dark:border-white dark:bg-zinc-900">
            <div className="min-w-0">
              <p className="font-bold text-zinc-900 dark:text-white">
                replying to{' '}
                {replyToMsg.senderId === profile.peerId
                  ? 'yourself'
                  : peerMap.get(replyToMsg.senderId)?.displayName ?? replyToMsg.senderName}
              </p>
              <p className="truncate text-zinc-500 dark:text-zinc-400">
                {replyToMsg.text || replyToMsg.attachmentMeta?.fileName || 'Attachment'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReplyToMsg(null)}
              className="ml-2 rounded-full p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {stagedFiles.length > 0 && (
          <div className="mx-auto mb-2 flex max-w-3xl flex-wrap gap-2">
            {stagedFiles.map((file, idx) => (
              <div
                key={`${file.name}-${idx}`}
                className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-900"
              >
                <FileText className="h-3.5 w-3.5 text-zinc-700 dark:text-zinc-300" />
                <span className="max-w-[160px] truncate font-bold text-zinc-800 dark:text-zinc-200">
                  {file.name}
                </span>
                <span className="text-zinc-400">{formatBytes(file.size)}</span>
                <button
                  type="button"
                  onClick={() => setStagedFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-zinc-400 hover:text-red-500"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {showEmojiPicker && (
          <div
            className="animate-modal-pop absolute right-4 bottom-16 z-30"
            onClick={(e) => e.stopPropagation()}
          >
            <EmojiPicker
              onSelect={(emoji) => {
                handleDraftChange(draft + emoji);
                textareaRef.current?.focus();
              }}
            />
          </div>
        )}

        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              if (files.length > 0) setStagedFiles((prev) => [...prev, ...files]);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Attach photo or file"
            aria-label="Attach file"
            className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-600 transition hover:bg-zinc-200 active:scale-95 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Paperclip className="h-4.5 w-4.5" />
          </button>

          <div className="flex flex-1 items-end rounded-[22px] border border-zinc-200 bg-zinc-50 px-3.5 py-1.5 transition focus-within:border-zinc-900 focus-within:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:focus-within:border-white dark:focus-within:bg-zinc-900">
            <textarea
              ref={textareaRef}
              rows={1}
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              onPaste={(e) => {
                const files = Array.from(e.clipboardData.files);
                if (files.length > 0) {
                  setStagedFiles((prev) => [...prev, ...files]);
                }
              }}
              placeholder="write a message..."
              className="max-h-32 w-full resize-none bg-transparent py-1 text-[14.5px] text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100"
            />

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowEmojiPicker((s) => !s);
              }}
              title="Emoji"
              aria-label="Emoji picker"
              className="ml-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:text-zinc-800 dark:hover:text-zinc-200"
            >
              <Smile className="h-5 w-5" />
            </button>
          </div>

          <button
            type="button"
            disabled={!draft.trim() && stagedFiles.length === 0}
            onClick={() => void handleSend()}
            aria-label="Send message"
            className={`mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white transition hover:bg-zinc-700 active:scale-90 disabled:bg-zinc-200 disabled:text-zinc-400 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600 ${
              sendAnimating ? 'animate-send-pulse' : ''
            }`}
          >
            <ArrowUp className="h-5 w-5 stroke-[2.5]" />
          </button>
        </div>
      </footer>

      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md"
          onClick={() => setLightbox(null)}
        >
          <div className="mb-3 flex w-full max-w-4xl items-center justify-between text-white">
            <span className="truncate text-sm font-bold">{lightbox.fileName}</span>
            <div className="flex items-center gap-2">
              <a
                href={lightbox.url}
                download={lightbox.fileName}
                onClick={(e) => e.stopPropagation()}
                className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold hover:bg-white/25"
              >
                <Download className="h-3.5 w-3.5" />
                Save
              </a>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <img
            src={lightbox.url}
            alt={lightbox.fileName}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] max-w-full rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
