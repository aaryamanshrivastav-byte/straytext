import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';

export const TAPBACK_EMOJIS = ['❤️', '👍', '👎', '😂', '‼️', '❓'];

const EMOJI_GROUPS: Array<{ label: string; emojis: string[] }> = [
  {
    label: 'Smileys',
    emojis: [
      '😀', '😃', '😄', '😁', '😅', '😂', '🤣', '😊', '😇', '🙂', '😉', '😍',
      '🥰', '😘', '😋', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🤩', '🥳', '😏',
      '😒', '😔', '😢', '😭', '😤', '🤯', '😳', '🥺', '🤔', '🫡', '🤫', '😴',
    ],
  },
  {
    label: 'Gestures & Hearts',
    emojis: [
      '👍', '👎', '👏', '🙌', '🫶', '🤝', '🙏', '✌️', '🤞', '👌', '🤌', '💪',
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💔', '❤️‍🔥', '✨', '🔥',
    ],
  },
  {
    label: 'Objects & Tech',
    emojis: [
      '🎉', '🎊', '🎈', '🎁', '🏆', '🥇', '🚀', '⚡', '💡', '💻', '📱', '📷',
      '🎧', '🎵', '📌', '📎', '🔒', '🔑', '✅', '❌', '‼️', '❓', '💬', '🌊',
    ],
  },
];

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  onClose?: () => void;
}

export const EmojiPicker: React.FC<EmojiPickerProps> = ({ onSelect, onClose }) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return EMOJI_GROUPS;
    return EMOJI_GROUPS.filter((g) => g.label.toLowerCase().includes(q));
  }, [query]);

  return (
    <div
      className="w-72 rounded-2xl border border-black/10 bg-white/95 p-3 shadow-2xl backdrop-blur-2xl dark:border-white/15 dark:bg-zinc-900/95"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="relative mb-2.5">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter category..."
          className="w-full rounded-lg bg-zinc-100 py-1.5 pr-3 pl-8 text-xs text-zinc-900 outline-none placeholder:text-zinc-400 focus:ring-2 focus:ring-[#007AFF]/40 dark:bg-zinc-800 dark:text-zinc-100"
        />
      </div>

      <div className="max-h-60 space-y-3 overflow-y-auto pr-1">
        {filtered.map((group) => (
          <div key={group.label}>
            <p className="mb-1.5 px-1 text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
              {group.label}
            </p>
            <div className="grid grid-cols-6 gap-1">
              {group.emojis.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onSelect(emoji);
                    onClose?.();
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-xl transition hover:scale-110 hover:bg-zinc-100 active:scale-95 dark:hover:bg-zinc-800"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
