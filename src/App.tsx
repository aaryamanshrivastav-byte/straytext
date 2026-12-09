import { useEffect, useState, useSyncExternalStore } from 'react';
import { QrCode, Users } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db/database';
import { messengerEngine } from './network/messengerEngine';
import { Sidebar } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { InfoDrawer } from './components/InfoDrawer';
import { PairingModal } from './components/PairingModal';
import { NewChatModal } from './components/NewChatModal';
import { SettingsModal } from './components/SettingsModal';
import { ToastContainer } from './components/ToastContainer';
import { AuthScreen } from './components/AuthScreen';

export function App() {
  const snapshot = useSyncExternalStore(
    messengerEngine.subscribe,
    messengerEngine.getSnapshot
  );

  const profile = useLiveQuery(() => db.profile.get('self'), []);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [showInfoDrawer, setShowInfoDrawer] = useState(false);
  const [showPairingModal, setShowPairingModal] = useState(false);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  const activeConversation = useLiveQuery(
    () => (activeConversationId ? db.conversations.get(activeConversationId) : undefined),
    [activeConversationId]
  );

  useEffect(() => {
    void messengerEngine.init();
  }, []);

  useEffect(() => {
    messengerEngine.setActiveConversation(activeConversationId);
    if (!activeConversationId) {
      setShowInfoDrawer(false);
    }
  }, [activeConversationId]);

  useEffect(() => {
    const theme = profile?.theme ?? 'system';
    const root = document.documentElement;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      root.classList.toggle('dark', dark);
    };

    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [profile?.theme]);

  if (!profile) {
    return (
      <div className="flex h-full items-center justify-center bg-white text-zinc-500 dark:bg-zinc-950 dark:text-zinc-400">
        <p className="text-sm font-bold tracking-tight">straytext</p>
      </div>
    );
  }

  if (!profile.hasCompletedOnboarding) {
    return (
      <AuthScreen
        initialAnimalId={profile.animalId}
        onSignIn={(username, pin) => messengerEngine.signIn(username, pin)}
        onSignUp={(username, pin) => messengerEngine.signUp(username, pin)}
        onGuest={(params) => messengerEngine.continueAsGuest(params)}
      />
    );
  }

  return (
    <div className="flex h-full w-full overflow-hidden bg-white text-zinc-950 dark:bg-zinc-950 dark:text-zinc-100">
      <div
        className={`${
          activeConversation ? 'hidden md:flex' : 'flex'
        } h-full w-full shrink-0 md:w-[320px] lg:w-[348px]`}
      >
        <Sidebar
          profile={profile}
          signalingStatus={snapshot.signalingStatus}
          serverInfo={snapshot.serverInfo}
          discoveredPeers={snapshot.discoveredPeers}
          latestLanPeer={snapshot.latestLanPeer}
          rtcStatuses={snapshot.rtcStatuses}
          typingByConversation={snapshot.typingByConversation}
          activeConversationId={activeConversationId}
          onSelectConversation={(id) => setActiveConversationId(id)}
          onSelectPeer={async (peerId) => {
            const convId = await messengerEngine.openOrCreateDirectConversation(peerId);
            setActiveConversationId(convId);
          }}
          onDismissLatestLanPeer={() => messengerEngine.dismissLatestLanPeer()}
          onOpenNewChat={() => setShowNewChatModal(true)}
          onOpenPairing={() => setShowPairingModal(true)}
          onOpenSettings={() => setShowSettingsModal(true)}
          onTogglePin={(id) => void messengerEngine.togglePinConversation(id)}
          onDeleteConversation={async (id) => {
            if (activeConversationId === id) setActiveConversationId(null);
            await messengerEngine.deleteConversation(id);
          }}
        />
      </div>

      <main
        className={`${
          activeConversation ? 'flex' : 'hidden md:flex'
        } min-w-0 flex-1 overflow-hidden`}
      >
        {activeConversation ? (
          <>
            <ChatView
              profile={profile}
              conversation={activeConversation}
              discoveredPeers={snapshot.discoveredPeers}
              rtcStatuses={snapshot.rtcStatuses}
              typingPeerIds={snapshot.typingByConversation[activeConversation.id] ?? []}
              onBackMobile={() => setActiveConversationId(null)}
              onOpenInfo={() => setShowInfoDrawer((s) => !s)}
              onSendMessage={(params) =>
                messengerEngine.sendMessage({
                  conversationId: activeConversation.id,
                  ...params,
                })
              }
              onToggleReaction={(messageId, emoji) =>
                void messengerEngine.toggleReaction(activeConversation.id, messageId, emoji)
              }
              onTyping={(isTyping) =>
                messengerEngine.sendTyping(activeConversation.id, isTyping)
              }
              onMarkRead={() => void messengerEngine.markConversationRead(activeConversation.id)}
              onRequestAttachment={(attId, msgId) =>
                void messengerEngine.requestAttachmentFromPeers(
                  attId,
                  msgId,
                  activeConversation.id
                )
              }
            />

            {showInfoDrawer && (
              <div className="fixed inset-0 z-30 flex justify-end bg-black/25 backdrop-blur-[1px] lg:static lg:bg-transparent lg:backdrop-blur-none">
                <InfoDrawer
                  profile={profile}
                  conversation={activeConversation}
                  discoveredPeers={snapshot.discoveredPeers}
                  rtcStatuses={snapshot.rtcStatuses}
                  getPeerStats={(pid) => messengerEngine.getPeerTransportStats(pid)}
                  onClose={() => setShowInfoDrawer(false)}
                  onUpdateGroup={(params) => messengerEngine.updateGroup(params)}
                  onLeaveGroup={async (groupId) => {
                    setActiveConversationId(null);
                    setShowInfoDrawer(false);
                    await messengerEngine.leaveGroup(groupId);
                  }}
                  onUnpairPeer={(pid) => messengerEngine.unpairPeer(pid)}
                />
              </div>
            )}
          </>
        ) : (
          /* Minimalist Empty State */
          <div className="flex flex-1 flex-col items-center justify-center bg-white p-8 text-center dark:bg-zinc-950">
            <h1 className="text-3xl font-bold tracking-tight text-zinc-950 dark:text-white">
              straytext
            </h1>
            <p className="mt-2 max-w-sm text-sm text-zinc-500 dark:text-zinc-400">
              pick someone nearby to start talking, or pair another device.
            </p>

            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowPairingModal(true)}
                className="inline-flex items-center gap-2 rounded-full border border-zinc-200 px-4 py-2 text-xs font-bold text-zinc-900 transition hover:bg-zinc-100 dark:border-zinc-800 dark:text-white dark:hover:bg-zinc-900"
              >
                <QrCode className="h-3.5 w-3.5" />
                open on phone
              </button>

              <button
                type="button"
                onClick={() => setShowNewChatModal(true)}
                className="inline-flex items-center gap-2 rounded-full bg-zinc-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-zinc-700 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-200"
              >
                <Users className="h-3.5 w-3.5" />
                new group
              </button>
            </div>

            <p className="mt-10 text-[11px] font-medium text-zinc-400">
              straytext.xyz
            </p>
          </div>
        )}
      </main>

      {showPairingModal && (
        <PairingModal
          profile={profile}
          serverInfo={snapshot.serverInfo}
          activePairKey={snapshot.activePairKey}
          onClose={() => setShowPairingModal(false)}
          onInitiatePair={() => messengerEngine.initiatePairing()}
          onJoinPairCode={(code) => messengerEngine.joinPairingCode(code)}
          onJoinRoom={(code) => messengerEngine.joinRoom(code)}
          onLeaveRoom={(code) => messengerEngine.leaveRoom(code)}
          onSetCustomSignalingUrl={(url) =>
            messengerEngine.updateProfile({ customSignalingUrl: url })
          }
        />
      )}

      {showNewChatModal && (
        <NewChatModal
          discoveredPeers={snapshot.discoveredPeers}
          rtcStatuses={snapshot.rtcStatuses}
          onClose={() => setShowNewChatModal(false)}
          onStartDirect={async (peerId) => {
            const convId = await messengerEngine.openOrCreateDirectConversation(peerId);
            setActiveConversationId(convId);
          }}
          onCreateGroup={async (params) => {
            const groupId = await messengerEngine.createGroup(params);
            setActiveConversationId(groupId);
          }}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          profile={profile}
          signalingStatus={snapshot.signalingStatus}
          signalingUrl={snapshot.signalingUrl}
          serverInfo={snapshot.serverInfo}
          storageInfo={snapshot.storageInfo}
          onClose={() => setShowSettingsModal(false)}
          onUpdateProfile={(updates) => messengerEngine.updateProfile(updates)}
          onExportBackup={() => messengerEngine.exportLocalBackup()}
          onClearHistory={async () => {
            setActiveConversationId(null);
            await messengerEngine.clearAllLocalHistory();
          }}
          onLogOut={async () => {
            setActiveConversationId(null);
            setShowSettingsModal(false);
            await messengerEngine.logOut();
          }}
        />
      )}

      <ToastContainer
        toasts={snapshot.toasts}
        onDismiss={(id) => messengerEngine.dismissToast(id)}
        onOpenConversation={(id) => setActiveConversationId(id)}
      />
    </div>
  );
}

export default App;
