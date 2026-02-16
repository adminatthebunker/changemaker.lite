import { useState, useEffect, useRef, useCallback, RefObject } from 'react';

// Extend HTMLVideoElement to include captureStream
interface HTMLVideoElementWithCapture extends HTMLVideoElement {
  captureStream(): MediaStream;
}

/**
 * ICE server configuration
 * Using free Google STUN servers for NAT traversal
 */
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

interface SignalMessage {
  type: 'offer' | 'answer' | 'ice-candidate' | 'join' | 'leave' | 'participant_joined' | 'participant_left' | 'error' | 'webcam_request' | 'webcam_approved' | 'webcam_denied' | 'host_webcam_stopped';
  from: number;
  to?: number;
  data: unknown;
  timestamp?: string;
}

interface PendingWebcamRequest {
  userId: number;
  username: string;
  requestedAt: Date;
}

interface UseWebRTCHostProps {
  partyId: number;
  videoRef: RefObject<HTMLVideoElement>;
  onError: (error: string) => void;
  enabled: boolean; // Only start streaming when enabled
  userId: number; // Host user ID for signaling messages
  onParticipantStreamReceived?: (participantId: number, stream: MediaStream | null) => void;
}

interface UseWebRTCHostReturn {
  isConnected: boolean;
  participantCount: number;
  startStreaming: () => void;
  stopStreaming: () => void;
  // Webcam controls
  isWebcamActive: boolean;
  isMicActive: boolean;
  webcamError: string | null;
  webcamStream: MediaStream | null;
  startWebcam: (options?: { video?: boolean; audio?: boolean }) => Promise<{ success: boolean; error?: string }>;
  stopWebcam: () => void;
  toggleWebcam: () => Promise<void>;
  toggleMic: () => void;
  // Participant streams
  participantStreams: Map<number, MediaStream>;
  // Webcam request approval
  pendingWebcamRequests: PendingWebcamRequest[];
  approveWebcamRequest: (participantId: number) => void;
  denyWebcamRequest: (participantId: number, reason?: string) => void;
}

export function useWebRTCHost({
  partyId,
  videoRef,
  onError,
  enabled,
  userId,
  onParticipantStreamReceived,
}: UseWebRTCHostProps): UseWebRTCHostReturn {
  const [isConnected, setIsConnected] = useState(false);
  const [participantCount, setParticipantCount] = useState(0);
  const [participantStreams, setParticipantStreams] = useState<Map<number, MediaStream>>(new Map());

  // Webcam state
  const [isWebcamActive, setIsWebcamActive] = useState(false);
  const [isMicActive, setIsMicActive] = useState(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);

  // Pending webcam requests from participants
  const [pendingWebcamRequests, setPendingWebcamRequests] = useState<PendingWebcamRequest[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const peerConnectionsRef = useRef<Map<number, RTCPeerConnection>>(new Map());
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const streamTracksListenerRef = useRef<boolean>(false); // Track if we've set up addtrack listener

  // Webcam refs
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const webcamTrackRef = useRef<MediaStreamTrack | null>(null);
  const micTrackRef = useRef<MediaStreamTrack | null>(null);

  // Use refs to access latest values without causing effect re-runs
  const partyIdRef = useRef(partyId);
  const userIdRef = useRef(userId);
  const enabledRef = useRef(enabled);
  const videoRefRef = useRef(videoRef);
  const onErrorRef = useRef(onError);
  const onParticipantStreamReceivedRef = useRef(onParticipantStreamReceived);

  // Keep refs up to date
  useEffect(() => {
    partyIdRef.current = partyId;
    userIdRef.current = userId;
    enabledRef.current = enabled;
    videoRefRef.current = videoRef;
    onErrorRef.current = onError;
    onParticipantStreamReceivedRef.current = onParticipantStreamReceived;
  });

  /**
   * Send signaling message via WebSocket
   */
  const sendSignal = useCallback((message: SignalMessage) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message));
      console.log('[useWebRTCHost] Sent signal:', message.type, 'to:', message.to);
    } else {
      console.error('[useWebRTCHost] WebSocket not open, cannot send signal');
    }
  }, []);

  /**
   * Remove a track from all peer connections
   */
  const removeTrackFromAllPeers = useCallback((track: MediaStreamTrack) => {
    for (const [participantId, pc] of peerConnectionsRef.current) {
      const senders = pc.getSenders();
      const sender = senders.find(s => s.track === track);
      if (sender) {
        pc.removeTrack(sender);
        console.log(`[useWebRTCHost] Removed track from participant ${participantId}`);
      }
    }
  }, []);

  /**
   * Add a new track to all existing peer connections and renegotiate
   * Used for late-arriving tracks (e.g., audio tracks from captureStream)
   */
  const addTrackToAllPeers = useCallback(async (track: MediaStreamTrack, stream: MediaStream) => {
    for (const [participantId, pc] of peerConnectionsRef.current) {
      if (pc.connectionState === 'connected' || pc.connectionState === 'connecting') {
        // Check if track already added
        const existingSender = pc.getSenders().find(s => s.track?.id === track.id);
        if (!existingSender) {
          pc.addTrack(track, stream);
          console.log(`[useWebRTCHost] Added late ${track.kind} track to participant ${participantId}`);

          // Renegotiate to inform participant of new track
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendSignal({
              type: 'offer',
              from: userIdRef.current,
              to: participantId,
              data: { sdp: offer },
            });
            console.log('[useWebRTCHost] Sent renegotiation offer for new track to participant:', participantId);
          } catch (err) {
            console.error('[useWebRTCHost] Failed to renegotiate for new track:', err);
          }
        }
      }
    }
  }, [sendSignal]);

  /**
   * Add webcam tracks to all existing peer connections with renegotiation
   */
  const addWebcamToAllPeers = useCallback(async () => {
    const webcamTrack = webcamTrackRef.current;
    const micTrack = micTrackRef.current;
    const webcamStream = webcamStreamRef.current;

    if (!webcamStream) return;

    for (const [participantId, pc] of peerConnectionsRef.current) {
      if (pc.connectionState === 'connected' || pc.connectionState === 'connecting') {
        // Add webcam video track if available
        if (webcamTrack) {
          pc.addTrack(webcamTrack, webcamStream);
          console.log(`[useWebRTCHost] Added webcam track to participant ${participantId}`);
        }

        // Add mic audio track if available
        if (micTrack) {
          pc.addTrack(micTrack, webcamStream);
          console.log(`[useWebRTCHost] Added mic track to participant ${participantId}`);
        }

        // Renegotiate connection to inform participant of new tracks
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);

          sendSignal({
            type: 'offer',
            from: userIdRef.current,
            to: participantId,
            data: { sdp: offer },
          });

          console.log('[useWebRTCHost] Sent renegotiation offer to participant:', participantId);
        } catch (err) {
          console.error('[useWebRTCHost] Failed to renegotiate:', err);
        }
      }
    }
  }, [sendSignal]);

  /**
   * Start webcam and/or microphone capture
   */
  const startWebcam = useCallback(async (options: { video?: boolean; audio?: boolean } = { video: true, audio: true }) => {
    try {
      const constraints: MediaStreamConstraints = {
        video: options.video ? {
          width: { ideal: 320 },
          height: { ideal: 240 },
          facingMode: 'user',
          frameRate: { ideal: 24, max: 30 }
        } : false,
        audio: options.audio ? {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        } : false
      };

      console.log('[useWebRTCHost] Requesting webcam/mic with constraints:', constraints);
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      webcamStreamRef.current = stream;

      // Store individual tracks
      const videoTrack = stream.getVideoTracks()[0];
      const audioTrack = stream.getAudioTracks()[0];

      if (videoTrack) {
        webcamTrackRef.current = videoTrack;
        setIsWebcamActive(true);
        console.log('[useWebRTCHost] Webcam track acquired:', videoTrack.label);
      }

      if (audioTrack) {
        micTrackRef.current = audioTrack;
        setIsMicActive(true);
        console.log('[useWebRTCHost] Mic track acquired:', audioTrack.label);
      }

      // Add tracks to all existing peer connections
      await addWebcamToAllPeers();

      setWebcamError(null);
      return { success: true };
    } catch (err) {
      const error = err as Error;
      let message = 'Failed to access camera/microphone';

      if (error.name === 'NotAllowedError') {
        message = 'Camera/microphone permission denied';
      } else if (error.name === 'NotFoundError') {
        message = 'No camera/microphone found';
      } else if (error.name === 'NotReadableError') {
        message = 'Camera/microphone is already in use';
      }

      console.error('[useWebRTCHost] getUserMedia error:', error.name, error.message);
      setWebcamError(message);
      onErrorRef.current(message);
      return { success: false, error: message };
    }
  }, [addWebcamToAllPeers]);

  /**
   * Stop webcam and microphone capture
   */
  const stopWebcam = useCallback(async () => {
    console.log('[useWebRTCHost] Stopping webcam/mic');

    let needsRenegotiation = false;

    // Remove and stop webcam track
    if (webcamTrackRef.current) {
      removeTrackFromAllPeers(webcamTrackRef.current);
      webcamTrackRef.current.stop();
      webcamTrackRef.current = null;
      setIsWebcamActive(false);
      needsRenegotiation = true;
    }

    // Remove and stop mic track
    if (micTrackRef.current) {
      removeTrackFromAllPeers(micTrackRef.current);
      micTrackRef.current.stop();
      micTrackRef.current = null;
      setIsMicActive(false);
      needsRenegotiation = true;
    }

    // Stop the stream
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach(track => track.stop());
      webcamStreamRef.current = null;
    }

    // Send explicit webcam stopped signal to all participants
    // This ensures immediate UI update since WebRTC track removal doesn't fire 'ended' event
    if (needsRenegotiation) {
      sendSignal({
        type: 'host_webcam_stopped',
        from: userIdRef.current,
        data: {},
      });
      console.log('[useWebRTCHost] Sent host_webcam_stopped signal to all participants');
    }

    // Renegotiate with all participants to inform about removed tracks
    if (needsRenegotiation) {
      for (const [participantId, pc] of peerConnectionsRef.current) {
        if (pc.connectionState === 'connected' || pc.connectionState === 'connecting') {
          try {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);

            sendSignal({
              type: 'offer',
              from: userIdRef.current,
              to: participantId,
              data: { sdp: offer },
            });

            console.log('[useWebRTCHost] Sent renegotiation offer after stopping webcam to participant:', participantId);
          } catch (err) {
            console.error('[useWebRTCHost] Failed to renegotiate after stopping webcam:', err);
          }
        }
      }
    }

    setWebcamError(null);
  }, [removeTrackFromAllPeers, sendSignal]);

  /**
   * Toggle webcam on/off
   */
  const toggleWebcam = useCallback(async () => {
    if (isWebcamActive) {
      // Stop only webcam, keep mic if active
      if (webcamTrackRef.current) {
        removeTrackFromAllPeers(webcamTrackRef.current);
        webcamTrackRef.current.stop();
        webcamTrackRef.current = null;
        setIsWebcamActive(false);

        // Send explicit webcam stopped signal to all participants
        // This ensures immediate UI update since WebRTC track removal doesn't fire 'ended' event
        sendSignal({
          type: 'host_webcam_stopped',
          from: userIdRef.current,
          data: {},
        });
        console.log('[useWebRTCHost] Sent host_webcam_stopped signal (from toggleWebcam)');

        // Renegotiate with all participants to inform about removed track
        for (const [participantId, pc] of peerConnectionsRef.current) {
          if (pc.connectionState === 'connected' || pc.connectionState === 'connecting') {
            try {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              sendSignal({
                type: 'offer',
                from: userIdRef.current,
                to: participantId,
                data: { sdp: offer },
              });
              console.log('[useWebRTCHost] Sent renegotiation offer after toggleWebcam off to participant:', participantId);
            } catch (err) {
              console.error('[useWebRTCHost] Failed to renegotiate after toggleWebcam:', err);
            }
          }
        }
      }
    } else {
      // Start webcam with both video and audio enabled
      await startWebcam({ video: true, audio: true });
    }
  }, [isWebcamActive, isMicActive, startWebcam, removeTrackFromAllPeers, sendSignal]);

  /**
   * Toggle microphone on/off
   */
  const toggleMic = useCallback(() => {
    if (micTrackRef.current) {
      // Toggle enabled state (mute/unmute without removing track)
      micTrackRef.current.enabled = !micTrackRef.current.enabled;
      setIsMicActive(micTrackRef.current.enabled);
      console.log('[useWebRTCHost] Mic toggled:', micTrackRef.current.enabled ? 'on' : 'off');
    }
  }, []);

  /**
   * Approve a participant's webcam request
   */
  const approveWebcamRequest = useCallback((participantId: number) => {
    console.log('[useWebRTCHost] Approving webcam request from participant:', participantId);

    // Remove from pending requests
    setPendingWebcamRequests(prev => prev.filter(req => req.userId !== participantId));

    // Send approval message
    sendSignal({
      type: 'webcam_approved',
      from: userIdRef.current,
      to: participantId,
      data: {},
    });
  }, [sendSignal]);

  /**
   * Deny a participant's webcam request
   */
  const denyWebcamRequest = useCallback((participantId: number, reason?: string) => {
    console.log('[useWebRTCHost] Denying webcam request from participant:', participantId, reason);

    // Remove from pending requests
    setPendingWebcamRequests(prev => prev.filter(req => req.userId !== participantId));

    // Send denial message
    sendSignal({
      type: 'webcam_denied',
      from: userIdRef.current,
      to: participantId,
      data: { reason },
    });
  }, [sendSignal]);

  /**
   * Create peer connection for a participant
   * Uses refs to avoid recreating when props change
   */
  const createPeerConnection = useCallback(async (participantUserId: number) => {
    console.log('[useWebRTCHost] Creating peer connection for participant:', participantUserId);

    if (!mediaStreamRef.current) {
      console.error('[useWebRTCHost] No media stream available');
      return;
    }

    // Create new peer connection
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    // Add media stream tracks (video being streamed)
    const videoTracks = mediaStreamRef.current.getVideoTracks();
    const audioTracks = mediaStreamRef.current.getAudioTracks();
    console.log('[useWebRTCHost] Adding tracks to peer connection:', {
      videoTracks: videoTracks.length,
      audioTracks: audioTracks.length,
    });

    mediaStreamRef.current.getTracks().forEach(track => {
      console.log('[useWebRTCHost] Adding track:', track.kind, 'id:', track.id, 'enabled:', track.enabled);
      pc.addTrack(track, mediaStreamRef.current!);
    });

    // Add webcam/mic tracks if already active
    if (webcamStreamRef.current) {
      if (webcamTrackRef.current) {
        pc.addTrack(webcamTrackRef.current, webcamStreamRef.current);
        console.log('[useWebRTCHost] Added existing webcam track to new peer');
      }
      if (micTrackRef.current) {
        pc.addTrack(micTrackRef.current, webcamStreamRef.current);
        console.log('[useWebRTCHost] Added existing mic track to new peer');
      }
    }

    // Helper to cleanup participant stream
    const cleanupParticipantStream = (stream: MediaStream) => {
      const remainingTracks = stream.getTracks().filter(t => t.readyState === 'live');
      console.log('[useWebRTCHost] Checking participant stream, remaining live tracks:', remainingTracks.length);
      if (remainingTracks.length === 0) {
        console.log('[useWebRTCHost] Removing empty participant stream:', participantUserId);
        setParticipantStreams(prev => {
          const updated = new Map(prev);
          updated.delete(participantUserId);
          return updated;
        });
        onParticipantStreamReceivedRef.current?.(participantUserId, null);
      }
    };

    // Handle incoming tracks from participant (their webcam/mic)
    pc.ontrack = (event) => {
      console.log('[useWebRTCHost] Received track from participant:', participantUserId, event.track.kind);
      const [stream] = event.streams;
      if (stream) {
        console.log('[useWebRTCHost] Received participant stream:', stream.id);

        // Update participant streams map
        setParticipantStreams(prev => {
          const updated = new Map(prev);
          updated.set(participantUserId, stream);
          return updated;
        });

        // Notify via callback
        onParticipantStreamReceivedRef.current?.(participantUserId, stream);

        // Handle track ending
        event.track.addEventListener('ended', () => {
          console.log('[useWebRTCHost] Participant track ended:', participantUserId, event.track.kind);
          cleanupParticipantStream(stream);
        });

        // Handle track muted (can happen when track is removed)
        event.track.addEventListener('mute', () => {
          console.log('[useWebRTCHost] Participant track muted:', participantUserId, event.track.kind);
          // Small delay to allow for transient muting
          setTimeout(() => {
            if (event.track.muted && event.track.readyState === 'ended') {
              cleanupParticipantStream(stream);
            }
          }, 100);
        });

        // Listen for track removal from stream
        stream.addEventListener('removetrack', (e) => {
          console.log('[useWebRTCHost] Track removed from participant stream:', participantUserId, e.track.kind);
          cleanupParticipantStream(stream);
        });
      }
    };

    // Handle ICE candidates
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        console.log('[useWebRTCHost] Sending ICE candidate to participant:', participantUserId);
        sendSignal({
          type: 'ice-candidate',
          from: userIdRef.current,
          to: participantUserId,
          data: { candidate: event.candidate.toJSON() },
        });
      }
    };

    // Handle connection state changes
    pc.onconnectionstatechange = () => {
      console.log(`[useWebRTCHost] Peer ${participantUserId} connection state:`, pc.connectionState);

      if (pc.connectionState === 'failed') {
        console.error(`[useWebRTCHost] Connection to participant ${participantUserId} failed`);
        // Attempt ICE restart
        pc.restartIce();
      } else if (pc.connectionState === 'disconnected') {
        console.warn(`[useWebRTCHost] Participant ${participantUserId} disconnected`);
      } else if (pc.connectionState === 'closed') {
        // Clean up
        peerConnectionsRef.current.delete(participantUserId);
        setParticipantCount(peerConnectionsRef.current.size);
      }
    };

    // Handle ICE connection state changes
    pc.oniceconnectionstatechange = () => {
      console.log(`[useWebRTCHost] Peer ${participantUserId} ICE state:`, pc.iceConnectionState);
    };

    // Store peer connection
    peerConnectionsRef.current.set(participantUserId, pc);
    setParticipantCount(peerConnectionsRef.current.size);

    // Create and send offer
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      sendSignal({
        type: 'offer',
        from: userIdRef.current,
        to: participantUserId,
        data: { sdp: offer },
      });

      console.log('[useWebRTCHost] Sent offer to participant:', participantUserId);
    } catch (err) {
      console.error('[useWebRTCHost] Failed to create/send offer:', err);
      onErrorRef.current('Failed to create peer connection');
    }
  }, [sendSignal]); // Only depends on sendSignal which is stable

  /**
   * Handle incoming signaling messages
   */
  const handleSignalMessage = useCallback(async (message: SignalMessage) => {
    console.log('[useWebRTCHost] Received signal:', message.type, 'from:', message.from);

    switch (message.type) {
      case 'participant_joined': {
        const data = message.data as { userId: number; username: string; isHost: boolean };
        if (!data.isHost) {
          // New participant joined, create peer connection
          console.log('[useWebRTCHost] New participant joined:', data.username);
          await createPeerConnection(data.userId);
        }
        break;
      }

      case 'offer': {
        // Participant is renegotiating (e.g., adding/removing their webcam)
        const data = message.data as { sdp: RTCSessionDescriptionInit };
        const pc = peerConnectionsRef.current.get(message.from);

        if (pc) {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            console.log('[useWebRTCHost] Set remote description from participant renegotiation:', message.from);

            // Create and send answer
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);

            sendSignal({
              type: 'answer',
              from: userIdRef.current,
              to: message.from,
              data: { sdp: answer },
            });

            console.log('[useWebRTCHost] Sent answer to participant renegotiation:', message.from);

            // Check if participant webcam stream should be removed
            // (happens when participant turns off their webcam)
            const receivers = pc.getReceivers();
            const hasIncomingTracks = receivers.some(r => r.track && r.track.readyState === 'live');

            if (!hasIncomingTracks) {
              console.log('[useWebRTCHost] Participant has no incoming tracks after renegotiation:', message.from);
              setParticipantStreams(prev => {
                if (prev.has(message.from)) {
                  const updated = new Map(prev);
                  updated.delete(message.from);
                  return updated;
                }
                return prev;
              });
              onParticipantStreamReceivedRef.current?.(message.from, null);
            }
          } catch (err) {
            console.error('[useWebRTCHost] Failed to handle participant offer:', err);
          }
        }
        break;
      }

      case 'answer': {
        const data = message.data as { sdp: RTCSessionDescriptionInit };
        const pc = peerConnectionsRef.current.get(message.from);

        if (pc) {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            console.log('[useWebRTCHost] Set remote description for participant:', message.from);
          } catch (err) {
            console.error('[useWebRTCHost] Failed to set remote description:', err);
          }
        }
        break;
      }

      case 'ice-candidate': {
        const data = message.data as { candidate: RTCIceCandidateInit };
        const pc = peerConnectionsRef.current.get(message.from);

        if (pc) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
            console.log('[useWebRTCHost] Added ICE candidate from participant:', message.from);
          } catch (err) {
            console.error('[useWebRTCHost] Failed to add ICE candidate:', err);
          }
        }
        break;
      }

      case 'participant_left': {
        const data = message.data as { userId: number };
        const pc = peerConnectionsRef.current.get(data.userId);

        if (pc) {
          console.log('[useWebRTCHost] Participant left, closing connection:', data.userId);
          pc.close();
          peerConnectionsRef.current.delete(data.userId);
          setParticipantCount(peerConnectionsRef.current.size);
        }

        // Also remove any pending webcam requests from this participant
        setPendingWebcamRequests(prev => prev.filter(req => req.userId !== data.userId));
        break;
      }

      case 'webcam_request': {
        // Participant is requesting to share their webcam
        const data = message.data as { username: string };
        console.log('[useWebRTCHost] Received webcam request from:', data.username, '(userId:', message.from, ')');

        // Add to pending requests (avoid duplicates)
        setPendingWebcamRequests(prev => {
          const exists = prev.some(req => req.userId === message.from);
          if (exists) {
            return prev;
          }
          return [...prev, {
            userId: message.from,
            username: data.username,
            requestedAt: new Date(),
          }];
        });
        break;
      }
    }
  }, [createPeerConnection, sendSignal]);

  /**
   * Start streaming video to participants
   * Uses refs to always have access to latest values
   */
  const startStreaming = useCallback(async () => {
    const videoElement = videoRefRef.current?.current;
    if (!videoElement) {
      console.error('[useWebRTCHost] No video element available');
      onErrorRef.current('Video element not ready');
      return;
    }

    if (!enabledRef.current) {
      console.log('[useWebRTCHost] Streaming not enabled');
      return;
    }

    const currentPartyId = partyIdRef.current;

    // Check if video has enough data to capture
    if (videoElement.readyState < 2) {
      console.log('[useWebRTCHost] Waiting for video to load data...');
      // Wait for video to have current data
      videoElement.addEventListener('loadeddata', () => {
        console.log('[useWebRTCHost] Video data loaded, starting capture');
        startStreaming();
      }, { once: true });
      return;
    }

    console.log('[useWebRTCHost] Starting video capture (readyState:', videoElement.readyState, ')');

    try {
      // Capture video stream from video element
      const stream = (videoElement as HTMLVideoElementWithCapture).captureStream();

      const videoTracks = stream.getVideoTracks();
      const audioTracks = stream.getAudioTracks();

      console.log('[useWebRTCHost] Captured stream:', {
        totalTracks: stream.getTracks().length,
        videoTracks: videoTracks.length,
        audioTracks: audioTracks.length,
        videoTrackStates: videoTracks.map(t => ({ id: t.id, readyState: t.readyState, enabled: t.enabled })),
        audioTrackStates: audioTracks.map(t => ({ id: t.id, readyState: t.readyState, enabled: t.enabled })),
      });

      if (videoTracks.length === 0) {
        console.error('[useWebRTCHost] No video tracks in captured stream');
        onErrorRef.current('Failed to capture video stream');
        return;
      }

      // Warn if no audio tracks yet (they may come later when video starts playing)
      if (audioTracks.length === 0) {
        console.warn('[useWebRTCHost] No audio tracks captured yet - will listen for late audio tracks');
      }

      mediaStreamRef.current = stream;

      // Set up listener for late-arriving tracks (especially audio)
      // Audio tracks may not be available until the video is actually playing
      if (!streamTracksListenerRef.current) {
        stream.addEventListener('addtrack', (event) => {
          console.log('[useWebRTCHost] Late track added to captured stream:', event.track.kind, 'id:', event.track.id);
          // Add this new track to all existing peer connections
          addTrackToAllPeers(event.track, stream);
        });
        streamTracksListenerRef.current = true;
        console.log('[useWebRTCHost] Set up addtrack listener for late-arriving tracks');
      }

      // Get access token for ticket request
      const token = localStorage.getItem('accessToken');
      if (!token) {
        console.error('[useWebRTCHost] No access token found');
        onErrorRef.current('Authentication required');
        return;
      }

      // Acquire a short-lived ticket (avoids exposing JWT in WebSocket URL)
      console.log('[useWebRTCHost] Acquiring connection ticket...');
      const ticketResponse = await fetch(`/api/watch-party/${currentPartyId}/ticket`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!ticketResponse.ok) {
        console.error('[useWebRTCHost] Failed to acquire ticket:', ticketResponse.status);
        onErrorRef.current('Failed to authenticate connection');
        return;
      }

      const { ticket } = await ticketResponse.json();

      // Connect to signaling server with ticket (not JWT token)
      const wsUrl = `/api/watch-party/${currentPartyId}/signal?ticket=${encodeURIComponent(ticket)}`;
      console.log('[useWebRTCHost] Connecting to signaling server with ticket');

      const ws = new WebSocket(`${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}${wsUrl}`);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log('[useWebRTCHost] WebSocket connected');
        setIsConnected(true);

        // Clear any scheduled reconnect attempts
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
          reconnectTimeoutRef.current = null;
        }
      };

      ws.onmessage = (event) => {
        try {
          const message: SignalMessage = JSON.parse(event.data);
          handleSignalMessage(message);
        } catch (err) {
          console.error('[useWebRTCHost] Failed to parse message:', err);
        }
      };

      ws.onerror = (error) => {
        console.error('[useWebRTCHost] WebSocket error:', error);
        setIsConnected(false);
        onErrorRef.current('Connection error');
      };

      ws.onclose = () => {
        console.log('[useWebRTCHost] WebSocket closed');
        setIsConnected(false);

        // Attempt reconnect after 5 seconds if still enabled
        if (enabledRef.current) {
          console.log('[useWebRTCHost] Scheduling reconnect in 5 seconds');
          reconnectTimeoutRef.current = setTimeout(() => {
            console.log('[useWebRTCHost] Attempting reconnect');
            startStreaming();
          }, 5000);
        }
      };
    } catch (err) {
      console.error('[useWebRTCHost] Failed to start streaming:', err);
      onErrorRef.current('Failed to capture video stream');
    }
  }, [handleSignalMessage]); // Stable dependency - handleSignalMessage uses refs internally

  /**
   * Stop streaming and close all connections
   */
  const stopStreaming = useCallback(() => {
    console.log('[useWebRTCHost] Stopping streaming');

    // Stop webcam/mic first
    if (webcamTrackRef.current) {
      webcamTrackRef.current.stop();
      webcamTrackRef.current = null;
    }
    if (micTrackRef.current) {
      micTrackRef.current.stop();
      micTrackRef.current = null;
    }
    if (webcamStreamRef.current) {
      webcamStreamRef.current.getTracks().forEach(track => track.stop());
      webcamStreamRef.current = null;
    }
    setIsWebcamActive(false);
    setIsMicActive(false);

    // Close WebSocket
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    // Close all peer connections
    for (const pc of peerConnectionsRef.current.values()) {
      pc.close();
    }
    peerConnectionsRef.current.clear();

    // Stop media stream tracks
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }

    // Clear reconnect timeout
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }

    setIsConnected(false);
    setParticipantCount(0);
    setParticipantStreams(new Map());
  }, []);

  // Store latest callbacks in refs so we can use them without adding to dependencies
  const startStreamingRef = useRef(startStreaming);
  const stopStreamingRef = useRef(stopStreaming);
  useEffect(() => {
    startStreamingRef.current = startStreaming;
    stopStreamingRef.current = stopStreaming;
  });

  // Auto-start effect - ONLY depends on enabled to avoid spurious disconnects
  useEffect(() => {
    if (enabled && videoRefRef.current?.current) {
      startStreamingRef.current();
    } else if (!enabled) {
      stopStreamingRef.current();
    }

    return () => {
      stopStreamingRef.current();
    };
  }, [enabled]);

  return {
    isConnected,
    participantCount,
    startStreaming,
    stopStreaming,
    // Webcam controls
    isWebcamActive,
    isMicActive,
    webcamError,
    webcamStream: webcamStreamRef.current,
    startWebcam,
    stopWebcam,
    toggleWebcam,
    toggleMic,
    // Participant streams
    participantStreams,
    // Webcam request approval
    pendingWebcamRequests,
    approveWebcamRequest,
    denyWebcamRequest,
  };
}
