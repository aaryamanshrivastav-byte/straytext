import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Hash, KeyRound, QrCode, Server, Smartphone, X } from 'lucide-react';
import type { LocalProfile } from '../db/database';
import type { ServerRuntimeInfo } from '../network/signalingClient';

interface PairingModalProps {
  profile: LocalProfile;
  serverInfo: ServerRuntimeInfo | null;
  activePairKey: { pairKey: string; expiresAt: number } | null;
  onClose: () => void;
  onInitiatePair: () => void;
  onJoinPairCode: (code: string) => void;
  onJoinRoom: (roomCode: string) => Promise<boolean>;
  onLeaveRoom: (roomCode: string) => Promise<void>;
  onSetCustomSignalingUrl: (url: string) => Promise<void>;
}

export const PairingModal: React.FC<PairingModalProps> = ({
  profile,
  serverInfo,
  activePairKey,
  onClose,
  onInitiatePair,
  onJoinPairCode,
  onJoinRoom,
  onLeaveRoom,
  onSetCustomSignalingUrl,
}) => {
  const [tab, setTab] = useState<'pair' | 'lan' | 'room'>('pair');
  const [codeInput, setCodeInput] = useState('');
  const [roomInput, setRoomInput] = useState('');
  const [serverUrlInput, setServerUrlInput] = useState(profile.customSignalingUrl ?? '');
  const [pairQrDataUrl, setPairQrDataUrl] = useState<string>('');
  const [lanQrDataUrl, setLanQrDataUrl] = useState<string>('');
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const primaryLanUrl =
    serverInfo?.lanUrls?.[0] ??
    (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');

  useEffect(() => {
    if (!activePairKey) {
      setPairQrDataUrl('');
      return;
    }
    const base = serverInfo?.lanUrls?.[0] ?? window.location.origin;
    const pairLink = `${base}/?pair=${activePairKey.pairKey}`;
    void QRCode.toDataURL(pairLink, { width: 200, margin: 1 }).then(setPairQrDataUrl);
  }, [activePairKey, serverInfo]);

  useEffect(() => {
    void QRCode.toDataURL(primaryLanUrl, { width: 210, margin: 1 }).then(setLanQrDataUrl);
  }, [primaryLanUrl]);

  const copy = (value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedText(value);
    window.setTimeout(() => setCopiedText(null), 1800);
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
          <div>
            <h3 className="text-base font-bold tracking-tight text-zinc-950 dark:text-white">
              pair & connect
            </h3>
            <p className="text-xs text-zinc-400">
              qr codes, 6-digit pairing, rooms, and local urls
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-900"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="px-5 pt-4">
          <div className="grid grid-cols-3 rounded-xl bg-zinc-100 p-1 text-xs font-bold dark:bg-zinc-900">
            <button
              type="button"
              onClick={() => setTab('pair')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                tab === 'pair'
                  ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-white'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              Pair Code
            </button>
            <button
              type="button"
              onClick={() => setTab('lan')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                tab === 'lan'
                  ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-white'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Open on Phone
            </button>
            <button
              type="button"
              onClick={() => setTab('room')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                tab === 'room'
                  ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-white'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              <Hash className="h-3.5 w-3.5" />
              Rooms / IP
            </button>
          </div>
        </div>

        <div className="p-5">
          {tab === 'pair' && (
            <div className="space-y-5">
              <div className="rounded-2xl bg-zinc-50 p-4 text-center dark:bg-zinc-900">
                {activePairKey ? (
                  <div className="space-y-3">
                    <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      enter this code or scan on your other device:
                    </p>
                    <div className="text-3xl font-bold tracking-[0.28em] text-zinc-950 tabular-nums dark:text-white">
                      {activePairKey.pairKey}
                    </div>
                    {pairQrDataUrl && (
                      <img
                        src={pairQrDataUrl}
                        alt="Pairing QR"
                        className="mx-auto h-40 w-40 rounded-xl bg-white p-2 shadow-xs"
                      />
                    )}
                    <button
                      type="button"
                      onClick={onInitiatePair}
                      className="text-xs font-bold text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                    >
                      new code
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <QrCode className="mx-auto h-8 w-8 text-zinc-900 dark:text-white" />
                    <p className="text-sm font-bold text-zinc-900 dark:text-white">
                      Pair a device
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Paired devices find each other automatically across sessions.
                    </p>
                    <button
                      type="button"
                      onClick={onInitiatePair}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-5 py-2 text-xs font-bold text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-950"
                    >
                      Generate 6-Digit Code & QR
                    </button>
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onJoinPairCode(codeInput);
                  setCodeInput('');
                }}
                className="space-y-2"
              >
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300">
                  enter code from another device
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="flex-1 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-center text-base font-bold tracking-[0.2em] text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-white dark:focus:border-white"
                  />
                  <button
                    type="submit"
                    disabled={codeInput.length !== 6}
                    className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-zinc-700 disabled:opacity-40 dark:bg-white dark:text-zinc-950"
                  >
                    Pair
                  </button>
                </div>
              </form>
            </div>
          )}

          {tab === 'lan' && (
            <div className="space-y-4 text-center">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Scan with your phone on the same wi-fi to open straytext:
              </p>
              {lanQrDataUrl && (
                <img
                  src={lanQrDataUrl}
                  alt="LAN Access QR"
                  className="mx-auto h-44 w-44 rounded-2xl border border-zinc-200 bg-white p-2 shadow-sm"
                />
              )}

              <div className="space-y-2 text-left">
                {(serverInfo?.lanUrls?.length ? serverInfo.lanUrls : [primaryLanUrl]).map((u) => (
                  <div
                    key={u}
                    className="flex items-center justify-between rounded-xl bg-zinc-100 px-3 py-2 text-xs dark:bg-zinc-900"
                  >
                    <span className="truncate font-mono text-zinc-800 dark:text-zinc-200">{u}</span>
                    <button
                      type="button"
                      onClick={() => copy(u)}
                      className="ml-2 flex shrink-0 items-center gap-1 font-bold text-zinc-900 dark:text-white"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copiedText === u ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'room' && (
            <div className="space-y-5">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await onJoinRoom(roomInput);
                  if (ok) setRoomInput('');
                }}
                className="space-y-2"
              >
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-300">
                  5-character room
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={5}
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    placeholder="A7K9P"
                    className="flex-1 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-center text-sm font-bold tracking-[0.2em] text-zinc-900 uppercase outline-none focus:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-white dark:focus:border-white"
                  />
                  <button
                    type="submit"
                    disabled={roomInput.length !== 5}
                    className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-bold text-white hover:bg-zinc-700 disabled:opacity-40 dark:bg-white dark:text-zinc-950"
                  >
                    Join
                  </button>
                </div>

                {profile.joinedRooms && profile.joinedRooms.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {profile.joinedRooms.map((r) => (
                      <span
                        key={r}
                        className="inline-flex items-center gap-1 rounded-full bg-zinc-200 px-2.5 py-1 text-xs font-bold text-zinc-900 dark:bg-zinc-800 dark:text-white"
                      >
                        #{r}
                        <button
                          type="button"
                          onClick={() => void onLeaveRoom(r)}
                          className="hover:text-red-500"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </form>

              <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-zinc-600 dark:text-zinc-300">
                  <Server className="h-3.5 w-3.5" />
                  Manual Server Address
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={serverUrlInput}
                    onChange={(e) => setServerUrlInput(e.target.value)}
                    placeholder="ws://192.168.1.42:3000/ws"
                    className="flex-1 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-white dark:focus:border-white"
                  />
                  <button
                    type="button"
                    onClick={() => void onSetCustomSignalingUrl(serverUrlInput)}
                    className="rounded-xl bg-zinc-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-950"
                  >
                    Connect
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
