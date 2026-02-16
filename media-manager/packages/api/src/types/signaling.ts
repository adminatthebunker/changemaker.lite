/**
 * WebRTC Signaling Types
 * Defines message types for WebSocket-based WebRTC signaling
 */

export type SignalMessageType =
  | 'offer'
  | 'answer'
  | 'ice-candidate'
  | 'join'
  | 'leave'
  | 'participant_joined'
  | 'participant_left'
  | 'error'
  | 'webcam_request'
  | 'webcam_approved'
  | 'webcam_denied'
  | 'host_webcam_stopped';

/**
 * Base signaling message structure
 */
export interface SignalMessage {
  type: SignalMessageType;
  from: number; // userId
  to?: number; // target userId (optional for broadcast messages)
  data: unknown;
  timestamp?: string;
}

/**
 * SDP Offer message from host to participant
 */
export interface OfferMessage extends SignalMessage {
  type: 'offer';
  from: number; // host userId
  to: number; // participant userId
  data: {
    sdp: RTCSessionDescriptionInit;
  };
}

/**
 * SDP Answer message from participant to host
 */
export interface AnswerMessage extends SignalMessage {
  type: 'answer';
  from: number; // participant userId
  to: number; // host userId
  data: {
    sdp: RTCSessionDescriptionInit;
  };
}

/**
 * ICE Candidate exchange message
 */
export interface IceCandidateMessage extends SignalMessage {
  type: 'ice-candidate';
  from: number;
  to: number;
  data: {
    candidate: RTCIceCandidateInit;
  };
}

/**
 * Join message when participant connects to party
 */
export interface JoinMessage extends SignalMessage {
  type: 'join';
  from: number; // userId
  data: {
    username: string;
    isHost: boolean;
  };
}

/**
 * Leave message when participant disconnects
 */
export interface LeaveMessage extends SignalMessage {
  type: 'leave';
  from: number; // userId
  data: Record<string, never>; // empty object
}

/**
 * Broadcast message when a participant joins the party
 */
export interface ParticipantJoinedMessage extends SignalMessage {
  type: 'participant_joined';
  from: number; // server (0)
  data: {
    userId: number;
    username: string;
    isHost: boolean;
  };
}

/**
 * Broadcast message when a participant leaves the party
 */
export interface ParticipantLeftMessage extends SignalMessage {
  type: 'participant_left';
  from: number; // server (0)
  data: {
    userId: number;
    username: string;
  };
}

/**
 * Error message
 */
export interface ErrorMessage extends SignalMessage {
  type: 'error';
  from: number; // server (0)
  data: {
    message: string;
    code?: string;
  };
}

/**
 * Webcam request from participant to host
 */
export interface WebcamRequestMessage extends SignalMessage {
  type: 'webcam_request';
  from: number; // participant userId
  data: {
    username: string;
  };
}

/**
 * Webcam approval from host to participant
 */
export interface WebcamApprovedMessage extends SignalMessage {
  type: 'webcam_approved';
  from: number; // host userId
  to: number; // participant userId
  data: Record<string, never>; // empty object
}

/**
 * Webcam denial from host to participant
 */
export interface WebcamDeniedMessage extends SignalMessage {
  type: 'webcam_denied';
  from: number; // host userId
  to: number; // participant userId
  data: {
    reason?: string;
  };
}

/**
 * Host webcam stopped notification (broadcast to all participants)
 */
export interface HostWebcamStoppedMessage extends SignalMessage {
  type: 'host_webcam_stopped';
  from: number; // host userId
  data: Record<string, never>; // empty object
}

/**
 * Union type of all specific signal messages
 */
export type SpecificSignalMessage =
  | OfferMessage
  | AnswerMessage
  | IceCandidateMessage
  | JoinMessage
  | LeaveMessage
  | ParticipantJoinedMessage
  | ParticipantLeftMessage
  | ErrorMessage
  | WebcamRequestMessage
  | WebcamApprovedMessage
  | WebcamDeniedMessage
  | HostWebcamStoppedMessage;

/**
 * In-memory state for party WebSocket connections
 */
export interface PartySignalingState {
  partyId: number;
  connections: Map<number, import('ws').WebSocket>; // userId -> WebSocket
  hostId: number;
  participantUsernames: Map<number, string>; // userId -> username
}
