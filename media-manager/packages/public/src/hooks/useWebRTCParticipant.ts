import { useState, useEffect, useRef, useCallback } from 'react';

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

interface UseWebRTCParticipantProps {
  partyId: number;
  onStreamReceived: (stream: MediaStream) => void;
  onWebcamStreamReceived?: (stream: MediaStream | null) => void;
  onError: (error: string) => void;
  enabled: boolean;
  userId: number; // Participant user ID for signaling messages
  username: string; // Participant username for webcam requests
}

interface UseWebRTCParticipantReturn {
  isConnected: boolean;
  reconnect: () => void;
  hostWebcamActive: boolean;
  // Participant webcam controls
  isWebcamActive: boolean;
  isMicActive: boolean;
  webcamError: string | null;
  webcamStream: MediaStream | null;
  // Request-based webcam flow
  webcamRequestPending: boolean;
  webcamApproved: boolean;
  requestWebcam: () => void;
  cancelWebcamRequest: () => void;
  startWebcam: (options?: { video?: boolean; audio?: boolean }) => Promise<{ success: boolean; error?: string }>;
  stopWebcam: () => void;
  toggleWebcam: () => Promise<void>;
  toggleMic: () => void;
}

export function useWebRTCParticipant({
  partyId,
  onStreamReceived,
  onWebcamStreamReceived,
  onError,
  enabled,
  userId,
  username,
}: UseWebRTCParticipantProps): UseWebRTCParticipantReturn {
  const [isConnected, setIsConnected] = useState(false);
  const [hostWebcamActive, setHostWebcamActive] = useState(false);

  // Participant webcam state
  const [isWebcamActive, setIsWebcamActive] = useState(false);
  const [isMicActive, setIsMicActive] = useState(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);

  // Webcam request approval state
  const [webcamRequestPending, setWebcamRequestPending] = useState(false);
  const [webcamApproved, setWebcamApproved] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Refs to track distinct streams (video vs webcam) from host
  const videoStreamRef = useRef<MediaStream | null>(null);
  const hostWebcamStreamRef = useRef<MediaStream | null>(null);

  // Participant's own webcam refs
  const participantWebcamStreamRef = useRef<MediaStream | null>(null);
  const participantWebcamTrackRef = useRef<MediaStreamTrack | null>(null);
  const participantMicTrackRef = useRef<MediaStreamTrack | null>(null);

  // Use refs to access latest values without causing effect re-runs
  const partyIdRef = useRef(partyId);
  const userIdRef = useRef(userId);
  const usernameRef = useRef(username);
  const enabledRef = useRef(enabled);
  const onStreamReceivedRef = useRef(onStreamReceived);
  const onWebcamStreamReceivedRef = useRef(onWebcamStreamReceived);
  const onErrorRef = useRef(onError);

  // Keep refs up to date
  useEffect(() => {
    partyIdRef.current = partyId;
    userIdRef.current = userId;
    usernameRef.current = username;
    enabledRef.current = enabled;
    onStreamReceivedRef.current = onStreamReceived;
    onWebcamStreamReceivedRef.current = onWebcamStreamReceived;
    onErrorRef.current = onError;
  });

  /**
   * Send signaling message via WebSocket
   */
  const sendSignal = useCallback((message: SignalMessage) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message));
      console.log('[useWebRTCParticipant] Sent signal:', message.type);
    } else {
      console.error('[useWebRTCParticipant] WebSocket not open, cannot send signal');
    }
  }, []);

  /**
   * Create peer connection with host
   * Uses refs to avoid recreating when props change
   */
  const createPeerConnection = useCallback(() => {
    console.log('[useWebRTCParticipant] Creating peer connection with host');

    // Close existing connection if any
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
    }

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    peerConnectionRef.current = pc;

    // Handle incoming media tracks
    pc.ontrack = (event) => {
      console.log('[useWebRTCParticipant] Received remote track:', event.track.kind, 'id:', event.track.id);
      console.log('[useWebRTCParticipant] Event streams count:', event.streams.length);

      const [stream] = event.streams;
      if (!stream) {
        console.warn('[useWebRTCParticipant] No stream in track event');
        return;
      }

      console.log('[useWebRTCParticipant] Received stream id:', stream.id, 'with', stream.getTracks().length, 'tracks');
      console.log('[useWebRTCParticipant] Current videoStreamRef:', videoStreamRef.current?.id);
      console.log('[useWebRTCParticipant] Current hostWebcamStreamRef:', hostWebcamStreamRef.current?.id);

      // First stream received is the main video (captured from video element)
      if (!videoStreamRef.current) {
        videoStreamRef.current = stream;
        console.log('[useWebRTCParticipant] Set as main video stream:', stream.id);
        onStreamReceivedRef.current(stream);
      }
      // Second distinct stream is the host's webcam overlay
      else if (stream.id !== videoStreamRef.current.id) {
        if (!hostWebcamStreamRef.current || hostWebcamStreamRef.current.id !== stream.id) {
          hostWebcamStreamRef.current = stream;
          setHostWebcamActive(true);
          console.log('[useWebRTCParticipant] Set as host webcam stream:', stream.id);
          console.log('[useWebRTCParticipant] Host webcam stream tracks:', stream.getTracks().map(t => ({ kind: t.kind, id: t.id, readyState: t.readyState })));
          onWebcamStreamReceivedRef.current?.(stream);
        }
      } else {
        console.log('[useWebRTCParticipant] Track added to existing video stream (same id)');
      }

      // Handle track ending (webcam turned off by host)
      event.track.addEventListener('ended', () => {
        console.log('[useWebRTCParticipant] Track ended:', event.track.kind, event.track.id);
        if (hostWebcamStreamRef.current && stream.id === hostWebcamStreamRef.current.id) {
          // Check if any video tracks remain in webcam stream
          const remainingTracks = hostWebcamStreamRef.current.getTracks().filter(t => t.readyState === 'live');
          if (remainingTracks.length === 0) {
            hostWebcamStreamRef.current = null;
            setHostWebcamActive(false);
            onWebcamStreamReceivedRef.current?.(null);
            console.log('[useWebRTCParticipant] Host webcam stream ended');
          }
        }
      });

      // Fallback: Listen for track mute (sometimes fires on remote track removal)
      event.track.addEventListener('mute', () => {
        console.log('[useWebRTCParticipant] Track muted:', event.track.kind, event.track.id);
        if (hostWebcamStreamRef.current && stream.id === hostWebcamStreamRef.current.id) {
          // Small delay to allow for transient muting vs actual removal
          setTimeout(() => {
            if (event.track.muted && event.track.readyState === 'ended') {
              const remainingTracks = hostWebcamStreamRef.current?.getTracks().filter(t => t.readyState === 'live') || [];
              if (remainingTracks.length === 0) {
                hostWebcamStreamRef.current = null;
                setHostWebcamActive(false);
                onWebcamStreamReceivedRef.current?.(null);
                console.log('[useWebRTCParticipant] Host webcam stream cleared after mute+ended');
              }
            }
          }, 100);
        }
      });

      // Fallback: Listen for track removal from the stream itself
      stream.addEventListener('removetrack', (e) => {
        console.log('[useWebRTCParticipant] Track removed from stream:', e.track.kind, e.track.id);
        if (hostWebcamStreamRef.current && stream.id === hostWebcamStreamRef.current.id) {
          const remainingTracks = hostWebcamStreamRef.current.getTracks().filter(t => t.readyState === 'live');
          if (remainingTracks.length === 0) {
            hostWebcamStreamRef.current = null;
            setHostWebcamActive(false);
            onWebcamStreamReceivedRef.current?.(null);
            console.log('[useWebRTCParticipant] Host webcam stream cleared after removetrack');
          }
        }
      });
    };

    // Handle ICE candidates
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        console.log('[useWebRTCParticipant] Sending ICE candidate to host');
        sendSignal({
          type: 'ice-candidate',
          from: userIdRef.current,
          to: undefined, // Host will be determined by server
          data: { candidate: event.candidate.toJSON() },
        });
      }
    };

    // Handle connection state changes
    pc.onconnectionstatechange = () => {
      console.log('[useWebRTCParticipant] Connection state:', pc.connectionState);

      if (pc.connectionState === 'connected') {
        console.log('[useWebRTCParticipant] Connected to host');
      } else if (pc.connectionState === 'failed') {
        console.error('[useWebRTCParticipant] Connection to host failed');
        onErrorRef.current('Connection to host failed');

        // Attempt ICE restart
        setTimeout(() => {
          if (pc.connectionState === 'failed') {
            console.log('[useWebRTCParticipant] Attempting ICE restart');
            pc.restartIce();
          }
        }, 3000);
      } else if (pc.connectionState === 'disconnected') {
        console.warn('[useWebRTCParticipant] Disconnected from host');
      }
    };

    // Handle ICE connection state changes
    pc.oniceconnectionstatechange = () => {
      console.log('[useWebRTCParticipant] ICE connection state:', pc.iceConnectionState);
    };

    return pc;
  }, [sendSignal]); // Only depends on sendSignal which is stable

  /**
   * Handle incoming signaling messages
   * Uses refs to avoid recreating when props change
   */
  const handleSignalMessage = useCallback(async (message: SignalMessage) => {
    console.log('[useWebRTCParticipant] Received signal:', message.type);

    switch (message.type) {
      case 'offer': {
        const data = message.data as { sdp: RTCSessionDescriptionInit };
        console.log('[useWebRTCParticipant] Received offer from host');

        // Create peer connection if not exists
        let pc = peerConnectionRef.current;
        if (!pc) {
          pc = createPeerConnection();
        }

        try {
          // Set remote description (offer)
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          console.log('[useWebRTCParticipant] Set remote description');

          // Create and send answer
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);

          sendSignal({
            type: 'answer',
            from: userIdRef.current,
            to: message.from, // Send back to host
            data: { sdp: answer },
          });

          console.log('[useWebRTCParticipant] Sent answer to host');

          // Check if host webcam stream should be removed (host stopped their webcam)
          // After renegotiation, check if we still have the webcam stream's tracks
          if (hostWebcamStreamRef.current) {
            // Check if the webcam stream tracks are all ended/inactive
            const webcamTracks = hostWebcamStreamRef.current.getTracks();
            const hasLiveTracks = webcamTracks.some(t => t.readyState === 'live');

            if (!hasLiveTracks) {
              console.log('[useWebRTCParticipant] Host webcam stream has no live tracks, clearing');
              hostWebcamStreamRef.current = null;
              setHostWebcamActive(false);
              onWebcamStreamReceivedRef.current?.(null);
            }
          }

          // Delayed check for track state (WebRTC track state updates are async)
          // This catches cases where the track state hasn't updated yet synchronously
          setTimeout(() => {
            if (hostWebcamStreamRef.current) {
              const webcamTracks = hostWebcamStreamRef.current.getTracks();
              const hasLiveTracks = webcamTracks.some(t => t.readyState === 'live');
              console.log('[useWebRTCParticipant] Delayed track check - hasLiveTracks:', hasLiveTracks, 'tracks:', webcamTracks.map(t => ({ kind: t.kind, readyState: t.readyState })));
              if (!hasLiveTracks) {
                console.log('[useWebRTCParticipant] Host webcam stream has no live tracks (delayed check), clearing');
                hostWebcamStreamRef.current = null;
                setHostWebcamActive(false);
                onWebcamStreamReceivedRef.current?.(null);
              }
            }
          }, 100);
        } catch (err) {
          console.error('[useWebRTCParticipant] Failed to handle offer:', err);
          onErrorRef.current('Failed to connect to host');
        }
        break;
      }

      case 'answer': {
        // Host responded to our renegotiation offer (when we added our webcam)
        const data = message.data as { sdp: RTCSessionDescriptionInit };
        const pc = peerConnectionRef.current;

        if (pc) {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
            console.log('[useWebRTCParticipant] Set remote description from host answer');
          } catch (err) {
            console.error('[useWebRTCParticipant] Failed to set remote description from answer:', err);
          }
        }
        break;
      }

      case 'ice-candidate': {
        const data = message.data as { candidate: RTCIceCandidateInit };
        const pc = peerConnectionRef.current;

        if (pc) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
            console.log('[useWebRTCParticipant] Added ICE candidate from host');
          } catch (err) {
            console.error('[useWebRTCParticipant] Failed to add ICE candidate:', err);
          }
        }
        break;
      }

      case 'participant_left': {
        // If host left, party is over
        const data = message.data as { userId: number };
        console.log('[useWebRTCParticipant] Participant left:', data.userId);
        // Check if it was the host who left
        // (We don't have direct access to hostId here, but if connection fails, we'll handle it in onconnectionstatechange)
        break;
      }

      case 'webcam_approved': {
        // Host approved our webcam request
        console.log('[useWebRTCParticipant] Webcam request approved by host');
        setWebcamRequestPending(false);
        setWebcamApproved(true);
        setWebcamError(null);
        break;
      }

      case 'webcam_denied': {
        // Host denied our webcam request
        const data = message.data as { reason?: string };
        const reason = data.reason || 'Request denied by host';
        console.log('[useWebRTCParticipant] Webcam request denied:', reason);
        setWebcamRequestPending(false);
        setWebcamApproved(false);
        setWebcamError(reason);
        break;
      }

      case 'host_webcam_stopped': {
        // Host explicitly stopped their webcam - immediately clear the stream
        // This is more reliable than waiting for track 'ended' events which don't fire on remote removal
        console.log('[useWebRTCParticipant] Received host_webcam_stopped signal - clearing webcam stream');
        hostWebcamStreamRef.current = null;
        setHostWebcamActive(false);
        onWebcamStreamReceivedRef.current?.(null);
        break;
      }
    }
  }, [createPeerConnection, sendSignal]); // Stable dependencies

  /**
   * Request permission to share webcam (sends request to host)
   */
  const requestWebcam = useCallback(() => {
    if (webcamRequestPending) {
      console.log('[useWebRTCParticipant] Webcam request already pending');
      return;
    }

    console.log('[useWebRTCParticipant] Requesting webcam permission from host');
    setWebcamRequestPending(true);
    setWebcamError(null);

    sendSignal({
      type: 'webcam_request',
      from: userIdRef.current,
      data: { username: usernameRef.current },
    });
  }, [webcamRequestPending, sendSignal]);

  /**
   * Cancel pending webcam request
   */
  const cancelWebcamRequest = useCallback(() => {
    console.log('[useWebRTCParticipant] Cancelling webcam request');
    setWebcamRequestPending(false);
    setWebcamApproved(false);
    setWebcamError(null);
  }, []);

  /**
   * Add participant webcam tracks to peer connection with renegotiation
   */
  const addWebcamToPeer = useCallback(async () => {
    const pc = peerConnectionRef.current;
    const webcamStream = participantWebcamStreamRef.current;
    const webcamTrack = participantWebcamTrackRef.current;
    const micTrack = participantMicTrackRef.current;

    if (!pc || !webcamStream) {
      console.log('[useWebRTCParticipant] No peer connection or webcam stream to add');
      return;
    }

    if (pc.connectionState !== 'connected' && pc.connectionState !== 'connecting') {
      console.log('[useWebRTCParticipant] Peer connection not ready:', pc.connectionState);
      return;
    }

    // Add webcam video track if available
    if (webcamTrack) {
      pc.addTrack(webcamTrack, webcamStream);
      console.log('[useWebRTCParticipant] Added webcam track to host connection');
    }

    // Add mic audio track if available
    if (micTrack) {
      pc.addTrack(micTrack, webcamStream);
      console.log('[useWebRTCParticipant] Added mic track to host connection');
    }

    // Participant sends new offer to host for renegotiation
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      sendSignal({
        type: 'offer',
        from: userIdRef.current,
        to: undefined, // Host will receive via server routing
        data: { sdp: offer },
      });

      console.log('[useWebRTCParticipant] Sent renegotiation offer to host');
    } catch (err) {
      console.error('[useWebRTCParticipant] Failed to renegotiate:', err);
    }
  }, [sendSignal]);

  /**
   * Remove track from peer connection
   */
  const removeTrackFromPeer = useCallback((track: MediaStreamTrack) => {
    const pc = peerConnectionRef.current;
    if (!pc) return;

    const senders = pc.getSenders();
    const sender = senders.find(s => s.track === track);
    if (sender) {
      pc.removeTrack(sender);
      console.log('[useWebRTCParticipant] Removed track from host connection');
    }
  }, []);

  /**
   * Start participant webcam and/or microphone capture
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

      console.log('[useWebRTCParticipant] Requesting webcam/mic with constraints:', constraints);
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      participantWebcamStreamRef.current = stream;

      // Store individual tracks
      const videoTrack = stream.getVideoTracks()[0];
      const audioTrack = stream.getAudioTracks()[0];

      if (videoTrack) {
        participantWebcamTrackRef.current = videoTrack;
        setIsWebcamActive(true);
        console.log('[useWebRTCParticipant] Webcam track acquired:', videoTrack.label);
      }

      if (audioTrack) {
        participantMicTrackRef.current = audioTrack;
        setIsMicActive(true);
        console.log('[useWebRTCParticipant] Mic track acquired:', audioTrack.label);
      }

      // Add tracks to peer connection with host
      await addWebcamToPeer();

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

      console.error('[useWebRTCParticipant] getUserMedia error:', error.name, error.message);
      setWebcamError(message);
      onErrorRef.current(message);
      return { success: false, error: message };
    }
  }, [addWebcamToPeer]);

  /**
   * Stop participant webcam and microphone capture
   */
  const stopWebcam = useCallback(async () => {
    console.log('[useWebRTCParticipant] Stopping webcam/mic');

    const pc = peerConnectionRef.current;
    let needsRenegotiation = false;

    // Remove and stop webcam track
    if (participantWebcamTrackRef.current) {
      removeTrackFromPeer(participantWebcamTrackRef.current);
      participantWebcamTrackRef.current.stop();
      participantWebcamTrackRef.current = null;
      setIsWebcamActive(false);
      needsRenegotiation = true;
    }

    // Remove and stop mic track
    if (participantMicTrackRef.current) {
      removeTrackFromPeer(participantMicTrackRef.current);
      participantMicTrackRef.current.stop();
      participantMicTrackRef.current = null;
      setIsMicActive(false);
      needsRenegotiation = true;
    }

    // Stop the stream
    if (participantWebcamStreamRef.current) {
      participantWebcamStreamRef.current.getTracks().forEach(track => track.stop());
      participantWebcamStreamRef.current = null;
    }

    // Renegotiate with host to inform about removed tracks
    if (needsRenegotiation && pc && (pc.connectionState === 'connected' || pc.connectionState === 'connecting')) {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        sendSignal({
          type: 'offer',
          from: userIdRef.current,
          to: undefined,
          data: { sdp: offer },
        });

        console.log('[useWebRTCParticipant] Sent renegotiation offer after stopping webcam');
      } catch (err) {
        console.error('[useWebRTCParticipant] Failed to renegotiate after stopping webcam:', err);
      }
    }

    setWebcamError(null);
  }, [removeTrackFromPeer, sendSignal]);

  /**
   * Toggle participant webcam on/off
   */
  const toggleWebcam = useCallback(async () => {
    if (isWebcamActive) {
      // Stop only webcam, keep mic if active
      if (participantWebcamTrackRef.current) {
        removeTrackFromPeer(participantWebcamTrackRef.current);
        participantWebcamTrackRef.current.stop();
        participantWebcamTrackRef.current = null;
        setIsWebcamActive(false);
      }
    } else {
      // Start webcam (mic state depends on current isMicActive)
      await startWebcam({ video: true, audio: !isMicActive ? false : isMicActive });
    }
  }, [isWebcamActive, isMicActive, startWebcam, removeTrackFromPeer]);

  /**
   * Toggle participant microphone on/off
   */
  const toggleMic = useCallback(() => {
    if (participantMicTrackRef.current) {
      // Toggle enabled state (mute/unmute without removing track)
      participantMicTrackRef.current.enabled = !participantMicTrackRef.current.enabled;
      setIsMicActive(participantMicTrackRef.current.enabled);
      console.log('[useWebRTCParticipant] Mic toggled:', participantMicTrackRef.current.enabled ? 'on' : 'off');
    }
  }, []);

  /**
   * Connect to signaling server
   * Uses refs to always have access to latest values
   */
  const connect = useCallback(async () => {
    // Use ref for enabled check to always have latest value
    if (!enabledRef.current) {
      console.log('[useWebRTCParticipant] Not enabled, skipping connection');
      return;
    }

    const currentPartyId = partyIdRef.current;
    console.log('[useWebRTCParticipant] Connecting to signaling server for party:', currentPartyId);

    const token = localStorage.getItem('accessToken');
    if (!token) {
      console.error('[useWebRTCParticipant] No access token found');
      onErrorRef.current('Authentication required');
      return;
    }

    try {
      // Acquire a short-lived ticket (avoids exposing JWT in WebSocket URL)
      console.log('[useWebRTCParticipant] Acquiring connection ticket...');
      const ticketResponse = await fetch(`/api/watch-party/${currentPartyId}/ticket`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!ticketResponse.ok) {
        console.error('[useWebRTCParticipant] Failed to acquire ticket:', ticketResponse.status);
        onErrorRef.current('Failed to authenticate connection');
        return;
      }

      const { ticket } = await ticketResponse.json();

      // Connect to signaling server with ticket (not JWT token)
      const wsUrl = `/api/watch-party/${currentPartyId}/signal?ticket=${encodeURIComponent(ticket)}`;
      console.log('[useWebRTCParticipant] Connecting to signaling server with ticket');

      const ws = new WebSocket(`${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}${wsUrl}`);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log('[useWebRTCParticipant] WebSocket connected');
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
          console.error('[useWebRTCParticipant] Failed to parse message:', err);
        }
      };

      ws.onerror = (error) => {
        console.error('[useWebRTCParticipant] WebSocket error:', error);
        setIsConnected(false);
        onErrorRef.current('Connection error');
      };

      ws.onclose = () => {
        console.log('[useWebRTCParticipant] WebSocket closed');
        setIsConnected(false);

        // Attempt reconnect after 5 seconds if still enabled
        if (enabledRef.current) {
          console.log('[useWebRTCParticipant] Scheduling reconnect in 5 seconds');
          reconnectTimeoutRef.current = setTimeout(() => {
            console.log('[useWebRTCParticipant] Attempting reconnect');
            connect();
          }, 5000);
        }
      };
    } catch (err) {
      console.error('[useWebRTCParticipant] Failed to connect:', err);
      onErrorRef.current('Connection failed');
    }
  }, [handleSignalMessage]); // Stable dependency - handleSignalMessage uses refs internally

  /**
   * Disconnect and cleanup
   */
  const disconnect = useCallback(() => {
    console.log('[useWebRTCParticipant] Disconnecting');

    // Stop participant webcam/mic first
    if (participantWebcamTrackRef.current) {
      participantWebcamTrackRef.current.stop();
      participantWebcamTrackRef.current = null;
    }
    if (participantMicTrackRef.current) {
      participantMicTrackRef.current.stop();
      participantMicTrackRef.current = null;
    }
    if (participantWebcamStreamRef.current) {
      participantWebcamStreamRef.current.getTracks().forEach(track => track.stop());
      participantWebcamStreamRef.current = null;
    }
    setIsWebcamActive(false);
    setIsMicActive(false);

    // Reset webcam request state
    setWebcamRequestPending(false);
    setWebcamApproved(false);

    // Close WebSocket
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    // Close peer connection
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }

    // Clear reconnect timeout
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }

    // Clear stream refs
    videoStreamRef.current = null;
    hostWebcamStreamRef.current = null;

    setIsConnected(false);
    setHostWebcamActive(false);
  }, []);

  /**
   * Manual reconnect function
   */
  const reconnect = useCallback(() => {
    console.log('[useWebRTCParticipant] Manual reconnect requested, enabled:', enabledRef.current);
    disconnect();
    setTimeout(() => {
      if (enabledRef.current) {
        connect();
      } else {
        console.log('[useWebRTCParticipant] Reconnect aborted - not enabled');
      }
    }, 1000);
  }, [disconnect, connect]);

  // Store latest callbacks in refs so we can use them without adding to dependencies
  const connectRef = useRef(connect);
  const disconnectRef = useRef(disconnect);
  useEffect(() => {
    connectRef.current = connect;
    disconnectRef.current = disconnect;
  });

  // Auto-connect effect - ONLY depends on enabled to avoid spurious disconnects
  useEffect(() => {
    if (enabled) {
      connectRef.current();
    } else {
      disconnectRef.current();
    }

    return () => {
      disconnectRef.current();
    };
  }, [enabled]);

  return {
    isConnected,
    reconnect,
    hostWebcamActive,
    // Participant webcam controls
    isWebcamActive,
    isMicActive,
    webcamError,
    webcamStream: participantWebcamStreamRef.current,
    // Request-based webcam flow
    webcamRequestPending,
    webcamApproved,
    requestWebcam,
    cancelWebcamRequest,
    startWebcam,
    stopWebcam,
    toggleWebcam,
    toggleMic,
  };
}
