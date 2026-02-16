import { useState, useRef, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useWatchParty, WatchPartyReactionEventData } from '../hooks/useWatchParty';
import { useWebRTCHost } from '../hooks/useWebRTCHost';
import { useWebRTCParticipant } from '../hooks/useWebRTCParticipant';
import { WatchPartyChat } from '../components/WatchPartyChat';
import { WatchPartyParticipants } from '../components/WatchPartyParticipants';
import { FloatingReactions, useFloatingReactions } from '../components/FloatingReactions';
import { WatchPartyReactionButtons } from '../components/WatchPartyReactionButtons';
import { WatchPartyInviteFriendsModal } from '../components/WatchPartyInviteFriendsModal';

export function WatchPartyRoom() {
  const { partyId } = useParams<{ partyId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  // Video element refs
  const hostVideoRef = useRef<HTMLVideoElement>(null);
  const participantVideoRef = useRef<HTMLVideoElement>(null);

  // Webcam refs
  const hostWebcamPreviewRef = useRef<HTMLVideoElement>(null);
  const hostWebcamVideoRef = useRef<HTMLVideoElement>(null);
  const participantWebcamPreviewRef = useRef<HTMLVideoElement>(null);
  const participantWebcamRefs = useRef<Map<number, HTMLVideoElement>>(new Map());

  // Participant remote stream state
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [hostWebcamStream, setHostWebcamStream] = useState<MediaStream | null>(null);
  const [, setWebrtcError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(true); // Start muted for autoplay to work

  // Floating reactions state
  const { reactions: floatingReactions, addReaction } = useFloatingReactions();

  // Handle incoming reactions from SSE
  const handleReaction = useCallback((reaction: WatchPartyReactionEventData) => {
    addReaction({
      id: reaction.id,
      emoji: reaction.emoji,
      username: reaction.username,
    });
  }, [addReaction]);

  const {
    party,
    participants,
    chatMessages,
    isHost,
    isLoading,
    error,
    sendChatMessage,
    leaveParty,
    endParty,
    kickParticipant,
  } = useWatchParty(partyId ? parseInt(partyId) : null, {
    onReaction: handleReaction,
  });

  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showFriendInviteModal, setShowFriendInviteModal] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [webcamExpanded, setWebcamExpanded] = useState(false);

  // WebRTC should be enabled when party exists and is not ended
  // Status can be 'waiting', 'active', or 'paused' - all allow streaming
  const partyIsActive = !!party && party.status !== 'ended';
  const hostEnabled = isHost && partyIsActive;
  const participantEnabled = !isHost && partyIsActive;

  // WebRTC for host
  const {
    isConnected: isHostConnected,
    isWebcamActive: isHostWebcamActive,
    isMicActive: isHostMicActive,
    webcamStream: hostOwnWebcamStream,
    toggleWebcam: toggleHostWebcam,
    toggleMic: toggleHostMic,
    participantStreams,
    pendingWebcamRequests,
    approveWebcamRequest,
    denyWebcamRequest,
  } = useWebRTCHost({
    partyId: partyId ? parseInt(partyId) : 0,
    videoRef: hostVideoRef,
    onError: setWebrtcError,
    enabled: hostEnabled,
    userId: user?.id || 0,
  });

  // WebRTC for participant
  const {
    isConnected: isParticipantConnected,
    reconnect,
    isWebcamActive: isParticipantWebcamActive,
    isMicActive: isParticipantMicActive,
    webcamStream: participantOwnWebcamStream,
    webcamRequestPending,
    webcamApproved,
    webcamError: participantWebcamError,
    requestWebcam,
    cancelWebcamRequest,
    startWebcam: startParticipantWebcam,
    stopWebcam: stopParticipantWebcam,
    toggleMic: toggleParticipantMic,
  } = useWebRTCParticipant({
    partyId: partyId ? parseInt(partyId) : 0,
    onStreamReceived: setRemoteStream,
    onWebcamStreamReceived: setHostWebcamStream,
    onError: setWebrtcError,
    enabled: participantEnabled,
    userId: user?.id || 0,
    username: user?.username || 'Anonymous',
  });

  // Determine overall connection status
  const isConnected = isHost ? isHostConnected : isParticipantConnected;

  // Apply remote stream to participant video element
  useEffect(() => {
    if (!isHost && participantVideoRef.current && remoteStream) {
      console.log('[WatchPartyRoom] Setting remote stream to participant video element');
      console.log('[WatchPartyRoom] Remote stream tracks:', remoteStream.getTracks().map(t => ({
        kind: t.kind,
        id: t.id,
        enabled: t.enabled,
        muted: t.muted,
        readyState: t.readyState,
      })));
      participantVideoRef.current.srcObject = remoteStream;
    }
  }, [isHost, remoteStream]);

  // Apply host webcam preview stream (for host to see themselves)
  useEffect(() => {
    if (isHost && hostWebcamPreviewRef.current && hostOwnWebcamStream) {
      console.log('[WatchPartyRoom] Setting webcam stream to host preview element');
      hostWebcamPreviewRef.current.srcObject = hostOwnWebcamStream;
    }
  }, [isHost, hostOwnWebcamStream]);

  // Apply participant webcam preview stream (for participant to see themselves)
  useEffect(() => {
    if (!isHost && participantWebcamPreviewRef.current && participantOwnWebcamStream) {
      console.log('[WatchPartyRoom] Setting webcam stream to participant preview element');
      participantWebcamPreviewRef.current.srcObject = participantOwnWebcamStream;
    }
  }, [isHost, participantOwnWebcamStream]);

  // Apply participant streams to video elements for host to see
  useEffect(() => {
    if (isHost) {
      participantStreams.forEach((stream, participantId) => {
        const videoEl = participantWebcamRefs.current.get(participantId);
        if (videoEl && videoEl.srcObject !== stream) {
          console.log('[WatchPartyRoom] Setting participant stream:', participantId);
          videoEl.srcObject = stream;
          videoEl.play().catch(err => console.error('[WatchPartyRoom] Failed to play participant video:', err));
        }
      });
    }
  }, [isHost, participantStreams]);

  // Apply host webcam stream to participant overlay element
  useEffect(() => {
    if (!isHost && hostWebcamVideoRef.current && hostWebcamStream) {
      console.log('[WatchPartyRoom] Setting host webcam stream to participant overlay element');
      console.log('[WatchPartyRoom] Webcam stream tracks:', hostWebcamStream.getTracks().map(t => ({ kind: t.kind, id: t.id, readyState: t.readyState })));
      hostWebcamVideoRef.current.srcObject = hostWebcamStream;
      // autoPlay attribute handles playback - starts muted per browser policy
    }
  }, [isHost, hostWebcamStream]);

  // Add host mic audio to main video stream so participant hears it when unmuted
  useEffect(() => {
    if (!isHost && remoteStream && hostWebcamStream) {
      const micAudioTrack = hostWebcamStream.getAudioTracks()[0];
      if (micAudioTrack) {
        // Check if we've already added this track
        const existingTrack = remoteStream.getAudioTracks().find(t => t.id === micAudioTrack.id);
        if (!existingTrack) {
          console.log('[WatchPartyRoom] Adding host mic audio to main stream');
          remoteStream.addTrack(micAudioTrack);
        }
      }
    }
  }, [isHost, remoteStream, hostWebcamStream]);

  // Reset webcam expanded state when webcam turns off
  useEffect(() => {
    if (!hostOwnWebcamStream && !hostWebcamStream && !participantOwnWebcamStream) {
      setWebcamExpanded(false);
    }
  }, [hostOwnWebcamStream, hostWebcamStream, participantOwnWebcamStream]);

  // Track if we've already auto-started webcam after approval (to prevent restart loop)
  const hasAutoStartedWebcamRef = useRef(false);

  // Automatically start webcam when host approves participant's request (only once)
  useEffect(() => {
    if (!isHost && webcamApproved && !isParticipantWebcamActive && !hasAutoStartedWebcamRef.current) {
      console.log('[WatchPartyRoom] Webcam approved, starting webcam (first time)');
      hasAutoStartedWebcamRef.current = true;
      startParticipantWebcam();
    }
    // Reset the flag when approval is revoked (e.g., on disconnect)
    if (!webcamApproved) {
      hasAutoStartedWebcamRef.current = false;
    }
  }, [isHost, webcamApproved, isParticipantWebcamActive, startParticipantWebcam]);

  // Manual reconnect for participants
  const handleReconnect = useCallback(() => {
    console.log('[WatchPartyRoom] Manual reconnect triggered');
    reconnect();
  }, [reconnect]);

  // Copy invite link
  const copyInviteLink = async () => {
    if (!party) return;
    const url = `${window.location.origin}/watch-party/join/${party.inviteCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      // Fallback
      console.error('Failed to copy');
    }
  };

  // Leave party
  const handleLeave = async () => {
    const success = await leaveParty();
    if (success) {
      navigate('/watch-party');
    }
  };

  // End party
  const handleEnd = async () => {
    const success = await endParty();
    if (success) {
      // Navigate to summary page instead of lobby
      navigate(`/watch-party/${partyId}/summary`);
    }
  };

  // Loading state
  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center bg-gray-900">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-gray-400 mt-4">Loading party...</p>
        </div>
      </div>
    );
  }

  // Error state
  if (error || !party) {
    return (
      <div className="h-full flex items-center justify-center bg-gray-900">
        <div className="text-center max-w-md">
          <svg className="w-16 h-16 mx-auto text-red-500 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <h2 className="text-xl font-bold text-white mb-2">Unable to Join Party</h2>
          <p className="text-gray-400 mb-6">{error || 'Party not found'}</p>
          <button
            onClick={() => navigate('/watch-party')}
            className="text-purple-400 hover:text-purple-300"
          >
            Back to Lobby
          </button>
        </div>
      </div>
    );
  }

  // Party ended
  if (party.status === 'ended') {
    return (
      <div className="h-full flex items-center justify-center bg-gray-900">
        <div className="text-center max-w-md">
          <svg className="w-16 h-16 mx-auto text-gray-500 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <h2 className="text-xl font-bold text-white mb-2">Party Ended</h2>
          <p className="text-gray-400 mb-6">This watch party has ended.</p>
          <div className="flex items-center justify-center gap-4">
            <button
              onClick={() => navigate(`/watch-party/${partyId}/summary`)}
              className="px-4 py-2 text-sm bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors"
            >
              View Summary
            </button>
            <button
              onClick={() => navigate('/watch-party')}
              className="text-gray-400 hover:text-white transition-colors"
            >
              Back to Lobby
            </button>
          </div>
        </div>
      </div>
    );
  }

  const videoUrl = party.media
    ? (party.media.videoUrl || `/api/public/media/${party.media.id}/video`)
    : null;

  return (
    <div className="h-full flex flex-col bg-gray-900">
      {/* Header - compact */}
      <div className="flex items-center justify-between px-3 py-2 bg-gray-900 border-b border-gray-800">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowLeaveConfirm(true)}
            className="text-gray-400 hover:text-white transition-colors p-1"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </button>
          <span className="text-xs text-white truncate max-w-[180px] md:max-w-[300px]">
            {party.media?.filename || 'Watch Party'}
          </span>
          <span className="text-xs text-gray-500">•</span>
          <span className="text-xs text-gray-400">
            {party.host?.username || 'Unknown'}
            {isHost && <span className="text-purple-400"> (You)</span>}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Connection status */}
          <span className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-green-400' : 'bg-yellow-400'}`} />

          {/* Host webcam/mic controls */}
          {isHost && (
            <div className="flex items-center gap-1 ml-2">
              {/* Webcam toggle */}
              <button
                onClick={toggleHostWebcam}
                className={`p-1.5 rounded transition-colors ${
                  isHostWebcamActive
                    ? 'bg-purple-600 text-white'
                    : 'text-gray-400 hover:text-white hover:bg-gray-700'
                }`}
                title={isHostWebcamActive ? 'Turn off camera' : 'Turn on camera'}
              >
                {isHostWebcamActive ? (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3l18 18" />
                  </svg>
                )}
              </button>

              {/* Microphone toggle */}
              <button
                onClick={toggleHostMic}
                className={`p-1.5 rounded transition-colors ${
                  isHostMicActive
                    ? 'bg-purple-600 text-white'
                    : 'text-gray-400 hover:text-white hover:bg-gray-700'
                }`}
                title={isHostMicActive ? 'Mute microphone' : 'Unmute microphone'}
              >
                {isHostMicActive ? (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                  </svg>
                )}
              </button>
            </div>
          )}

          {/* Participant webcam/mic controls */}
          {!isHost && (
            <div className="flex items-center gap-1 ml-2">
              {/* Webcam request/toggle - different states */}
              {!webcamApproved && !isParticipantWebcamActive ? (
                // Not approved yet - show request or pending button
                webcamRequestPending ? (
                  <button
                    onClick={cancelWebcamRequest}
                    className="p-1.5 rounded bg-yellow-600/20 text-yellow-400 animate-pulse"
                    title="Cancel request"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </button>
                ) : participantWebcamError ? (
                  <button
                    onClick={requestWebcam}
                    className="p-1.5 rounded bg-red-600/20 text-red-400 hover:bg-red-600/30"
                    title={participantWebcamError}
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                  </button>
                ) : (
                  <button
                    onClick={requestWebcam}
                    className="p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-700 transition-colors"
                    title="Request camera permission"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3l18 18" />
                    </svg>
                  </button>
                )
              ) : (
                // Approved - show toggle button
                <button
                  onClick={() => {
                    if (isParticipantWebcamActive) {
                      stopParticipantWebcam();
                    } else {
                      startParticipantWebcam();
                    }
                  }}
                  className={`p-1.5 rounded transition-colors ${
                    isParticipantWebcamActive
                      ? 'bg-purple-600 text-white'
                      : 'text-gray-400 hover:text-white hover:bg-gray-700'
                  }`}
                  title={isParticipantWebcamActive ? 'Turn off camera' : 'Turn on camera'}
                >
                  {isParticipantWebcamActive ? (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3l18 18" />
                    </svg>
                  )}
                </button>
              )}

              {/* Microphone toggle - only available when webcam is approved or active */}
              {(webcamApproved || isParticipantWebcamActive) && (
                <button
                  onClick={toggleParticipantMic}
                  className={`p-1.5 rounded transition-colors ${
                    isParticipantMicActive
                      ? 'bg-purple-600 text-white'
                      : 'text-gray-400 hover:text-white hover:bg-gray-700'
                  }`}
                  title={isParticipantMicActive ? 'Mute microphone' : 'Unmute microphone'}
                >
                  {isParticipantMicActive ? (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                    </svg>
                  )}
                </button>
              )}
            </div>
          )}

          {/* Reconnect button (participants only) */}
          {!isHost && !isConnected && (
            <button
              onClick={handleReconnect}
              className="p-1 text-purple-400 hover:text-purple-300"
              title="Reconnect to host"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </button>
          )}

          {/* Invite button */}
          <button
            onClick={() => setShowInviteModal(true)}
            className="p-1 text-gray-400 hover:text-white"
            title="Invite"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
            </svg>
          </button>

          {/* End party button (host only) */}
          {isHost && (
            <button
              onClick={() => setShowEndConfirm(true)}
              className="px-2 py-0.5 text-xs bg-red-600 hover:bg-red-700 text-white rounded transition-colors"
            >
              End Party
            </button>
          )}
        </div>
      </div>

      {/* Pending webcam requests notification (host only) */}
      {isHost && pendingWebcamRequests.length > 0 && (
        <div className="bg-purple-900/50 border-b border-purple-800 px-3 py-2">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs text-purple-300 font-medium flex items-center gap-1.5">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
              Camera requests:
            </span>
            {pendingWebcamRequests.map((request) => (
              <div
                key={request.userId}
                className="flex items-center gap-2 bg-gray-800/70 rounded-lg px-2 py-1"
              >
                <span className="text-xs text-white font-medium">{request.username}</span>
                <button
                  onClick={() => approveWebcamRequest(request.userId)}
                  className="p-1 text-green-400 hover:text-green-300 hover:bg-green-900/30 rounded transition-colors"
                  title="Approve"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </button>
                <button
                  onClick={() => denyWebcamRequest(request.userId)}
                  className="p-1 text-red-400 hover:text-red-300 hover:bg-red-900/30 rounded transition-colors"
                  title="Deny"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main content */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Video area */}
        <div className="flex-1 bg-black flex items-center justify-center relative min-w-0">
          {/* Floating reactions overlay */}
          <FloatingReactions reactions={floatingReactions} />

          {isHost ? (
            // Host: Native HTML5 video element
            videoUrl ? (
              <>
                <video
                  ref={hostVideoRef}
                  src={videoUrl}
                  controls
                  autoPlay={false}
                  className="w-full h-full object-contain"
                  onPlay={() => {
                    console.log('[WatchPartyRoom] Host video started playing');
                    if (hostVideoRef.current) {
                      console.log('[WatchPartyRoom] Host video state:', {
                        muted: hostVideoRef.current.muted,
                        volume: hostVideoRef.current.volume,
                        paused: hostVideoRef.current.paused,
                      });
                    }
                  }}
                  onError={() => {
                    console.error('[WatchPartyRoom] Host video error');
                    setWebrtcError('Failed to load video');
                  }}
                />
                {/* Webcam bar at bottom - shows host's webcam and any participant webcams inline */}
                {(isHostWebcamActive || participantStreams.size > 0) && (
                  <div className="absolute bottom-4 right-4 z-30 flex items-end gap-2 animate-fade-in">
                    {/* Participant webcams (shown to host) */}
                    {Array.from(participantStreams.entries()).map(([participantId, _stream]) => {
                      const participant = participants.find(p => p.userId === participantId);
                      return (
                        <div
                          key={participantId}
                          className="relative rounded-lg overflow-hidden shadow-lg border-2 border-blue-500 transition-all duration-200"
                        >
                          <video
                            ref={el => {
                              if (el) participantWebcamRefs.current.set(participantId, el);
                            }}
                            autoPlay
                            playsInline
                            className={`object-cover transition-all duration-200 ${
                              webcamExpanded ? 'w-48 h-36' : 'w-32 h-24'
                            }`}
                          />
                          <div className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-black/60 rounded text-xs text-white flex items-center gap-1">
                            <span className="w-2 h-2 bg-blue-500 rounded-full animate-pulse" />
                            {participant?.username || `User ${participantId}`}
                          </div>
                        </div>
                      );
                    })}

                    {/* Host's own webcam preview */}
                    {isHostWebcamActive && hostOwnWebcamStream && (
                      <div
                        className="cursor-pointer"
                        onClick={() => setWebcamExpanded(!webcamExpanded)}
                      >
                        <div className="relative rounded-lg overflow-hidden shadow-lg border-2 border-purple-500 transition-all duration-200 origin-bottom-right">
                          <video
                            ref={hostWebcamPreviewRef}
                            autoPlay
                            muted
                            playsInline
                            className={`object-cover transform scale-x-[-1] transition-all duration-200 ${
                              webcamExpanded ? 'w-48 h-36' : 'w-32 h-24'
                            }`}
                          />
                          <div className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-black/60 rounded text-xs text-white flex items-center gap-1">
                            You
                            <svg className="w-3 h-3 ml-1 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              {webcamExpanded ? (
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                              ) : (
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                              )}
                            </svg>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <p className="text-gray-500">Video not available</p>
            )
          ) : (
            // Participant: Video element receives WebRTC stream
            <div className="w-full h-full relative">
              {remoteStream ? (
                <>
                  <video
                    ref={participantVideoRef}
                    autoPlay
                    playsInline
                    controls
                    muted={isMuted}
                    className="w-full h-full object-contain"
                  />
                  {/* Webcam bar at bottom - shows host webcam and participant's own webcam inline */}
                  {(hostWebcamStream || isParticipantWebcamActive) && (
                    <div className="absolute bottom-4 right-4 z-30 flex items-end gap-2 animate-fade-in">
                      {/* Host webcam (shown to participants) */}
                      {hostWebcamStream && (
                        <div
                          className="cursor-pointer"
                          onClick={() => setWebcamExpanded(!webcamExpanded)}
                        >
                          <div className="relative rounded-lg overflow-hidden shadow-lg border-2 border-purple-500 bg-gray-900 transition-all duration-200 origin-bottom-right">
                            <video
                              ref={hostWebcamVideoRef}
                              autoPlay
                              playsInline
                              muted={isMuted}
                              className={`object-cover transition-all duration-200 ${
                                webcamExpanded ? 'w-48 h-36' : 'w-32 h-24'
                              }`}
                              onLoadedMetadata={() => console.log('[WatchPartyRoom] Host webcam video metadata loaded')}
                              onPlay={() => console.log('[WatchPartyRoom] Host webcam video playing')}
                              onError={(e) => console.error('[WatchPartyRoom] Host webcam video error:', e)}
                            />
                            <div className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-black/60 rounded text-xs text-white flex items-center gap-1">
                              <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                              Host
                              <svg className="w-3 h-3 ml-1 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                {webcamExpanded ? (
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                                ) : (
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                                )}
                              </svg>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Participant's own webcam preview */}
                      {isParticipantWebcamActive && participantOwnWebcamStream && (
                        <div
                          className="cursor-pointer"
                          onClick={() => setWebcamExpanded(!webcamExpanded)}
                        >
                          <div className="relative rounded-lg overflow-hidden shadow-lg border-2 border-blue-500 transition-all duration-200 origin-bottom-right">
                            <video
                              ref={participantWebcamPreviewRef}
                              autoPlay
                              muted
                              playsInline
                              className={`object-cover transform scale-x-[-1] transition-all duration-200 ${
                                webcamExpanded ? 'w-48 h-36' : 'w-32 h-24'
                              }`}
                            />
                            <div className="absolute bottom-1 left-1 px-1.5 py-0.5 bg-black/60 rounded text-xs text-white flex items-center gap-1">
                              You
                              <svg className="w-3 h-3 ml-1 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                {webcamExpanded ? (
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                                ) : (
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                                )}
                              </svg>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  {/* Mute/Unmute toggle button */}
                  <button
                    onClick={() => {
                      const newMutedState = !isMuted;
                      setIsMuted(newMutedState);
                      // Debug audio state
                      if (participantVideoRef.current) {
                        const videoEl = participantVideoRef.current;
                        console.log('[WatchPartyRoom] Mute toggled:', {
                          newMutedState,
                          videoMuted: videoEl.muted,
                          videoVolume: videoEl.volume,
                          videoPaused: videoEl.paused,
                          videoSrcObject: videoEl.srcObject ? 'present' : 'null',
                        });
                        if (videoEl.srcObject) {
                          const stream = videoEl.srcObject as MediaStream;
                          console.log('[WatchPartyRoom] Stream audio tracks on unmute:', stream.getAudioTracks().map(t => ({
                            kind: t.kind,
                            id: t.id,
                            enabled: t.enabled,
                            muted: t.muted,
                            readyState: t.readyState,
                          })));
                        }
                      }
                    }}
                    className={`absolute bottom-4 left-4 p-3 rounded-full transition-all ${
                      isMuted
                        ? 'bg-red-600 hover:bg-red-700 animate-pulse'
                        : 'bg-gray-800/80 hover:bg-gray-700/80'
                    }`}
                    title={isMuted ? 'Click to unmute' : 'Click to mute'}
                  >
                    {isMuted ? (
                      <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                      </svg>
                    ) : (
                      <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                      </svg>
                    )}
                  </button>
                  {/* Initial unmute prompt */}
                  {isMuted && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="bg-black/70 px-6 py-4 rounded-xl text-center">
                        <p className="text-white text-lg font-medium mb-1">Video is muted</p>
                        <p className="text-gray-300 text-sm">Click the button below to unmute</p>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-col items-center justify-center gap-4 text-gray-400">
                  <svg className="w-16 h-16 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p>Waiting for host to start streaming...</p>
                  {isConnected && (
                    <p className="text-xs text-green-400">Connected • Waiting for video</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Chat sidebar */}
        {party.allowChat && (
          <div className="w-72 border-l border-gray-800 flex-shrink-0 hidden lg:flex pr-2">
            <WatchPartyChat
              messages={chatMessages}
              onSendMessage={sendChatMessage}
              currentUserId={user?.id}
            />
          </div>
        )}
      </div>

      {/* Participants and reactions bar - at root level for consistent visibility */}
      <div className="px-4 py-3 bg-gray-900 border-t border-gray-800 flex items-center justify-between gap-4 flex-shrink-0">
        {/* Participants - Left side */}
        <WatchPartyParticipants
          participants={participants}
          hostId={party.hostId}
          currentUserId={user?.id}
          maxParticipants={party.maxParticipants}
          isHost={isHost}
          onKick={kickParticipant}
        />

        {/* Reactions - Right side */}
        <WatchPartyReactionButtons
          partyId={partyId ? parseInt(partyId) : 0}
          disabled={!partyIsActive}
        />
      </div>

      {/* Invite Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/70" onClick={() => setShowInviteModal(false)} />
          <div className="relative bg-gray-900 rounded-xl p-6 max-w-md w-full mx-4">
            <h2 className="text-lg font-semibold text-white mb-4">Invite Friends</h2>

            {/* Direct friend invite button */}
            {isHost && (
              <button
                onClick={() => {
                  setShowInviteModal(false);
                  setShowFriendInviteModal(true);
                }}
                className="w-full mb-4 flex items-center justify-center gap-2 bg-purple-600 hover:bg-purple-700 text-white px-4 py-3 rounded-lg transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                </svg>
                Invite Friends Directly
              </button>
            )}

            <div className="border-t border-gray-800 pt-4">
              <p className="text-sm text-gray-400 mb-3">
                Or share this link:
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  readOnly
                  value={`${window.location.origin}/watch-party/join/${party.inviteCode}`}
                  className="flex-1 bg-gray-800 text-white text-sm rounded-lg px-4 py-2"
                />
                <button
                  onClick={copyInviteLink}
                  className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-lg transition-colors"
                >
                  {copiedInvite ? 'Copied!' : 'Copy'}
                </button>
              </div>
              <p className="text-xs text-gray-500 mt-3">
                Invite code: <span className="font-mono text-purple-400">{party.inviteCode}</span>
              </p>
            </div>

            <button
              onClick={() => setShowInviteModal(false)}
              className="w-full mt-4 px-4 py-2 text-sm text-gray-300 hover:text-white transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Friend Invite Modal */}
      {party && (
        <WatchPartyInviteFriendsModal
          isOpen={showFriendInviteModal}
          onClose={() => setShowFriendInviteModal(false)}
          partyId={party.id}
          existingParticipantIds={participants.map(p => p.userId)}
        />
      )}

      {/* Leave Confirm Modal */}
      {showLeaveConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/70" onClick={() => setShowLeaveConfirm(false)} />
          <div className="relative bg-gray-900 rounded-xl p-6 max-w-sm w-full mx-4">
            <h2 className="text-lg font-semibold text-white mb-2">Leave Party?</h2>
            <p className="text-sm text-gray-400 mb-4">
              {isHost
                ? 'As the host, leaving will end the party for everyone.'
                : 'Are you sure you want to leave this watch party?'}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowLeaveConfirm(false)}
                className="flex-1 px-4 py-2 text-sm text-gray-300 hover:text-white border border-gray-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleLeave}
                className="flex-1 px-4 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}

      {/* End Party Confirm Modal */}
      {showEndConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/70" onClick={() => setShowEndConfirm(false)} />
          <div className="relative bg-gray-900 rounded-xl p-6 max-w-sm w-full mx-4">
            <h2 className="text-lg font-semibold text-white mb-2">End Party?</h2>
            <p className="text-sm text-gray-400 mb-4">
              This will end the watch party for all participants. This action cannot be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowEndConfirm(false)}
                className="flex-1 px-4 py-2 text-sm text-gray-300 hover:text-white border border-gray-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleEnd}
                className="flex-1 px-4 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors"
              >
                End Party
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
