// Type declarations for Google Cast SDK
// https://developers.google.com/cast/docs/reference/web_sender

declare namespace cast {
  namespace framework {
    class CastContext {
      static getInstance(): CastContext;
      setOptions(options: CastOptions): void;
      requestSession(): Promise<void>;
      getCurrentSession(): CastSession | null;
      getCastState(): CastState;
      addEventListener(
        type: CastContextEventType.CAST_STATE_CHANGED,
        handler: (event: CastStateEventData) => void
      ): void;
      addEventListener(
        type: CastContextEventType.SESSION_STATE_CHANGED,
        handler: (event: SessionStateEventData) => void
      ): void;
    }

    interface CastOptions {
      receiverApplicationId: string;
      autoJoinPolicy: chrome.cast.AutoJoinPolicy;
    }

    class CastSession {
      getCastDevice(): CastDevice;
      loadMedia(request: chrome.cast.media.LoadRequest): Promise<void>;
      getMediaSession(): chrome.cast.media.Media | null;
      endSession(stopCasting: boolean): void;
    }

    interface CastDevice {
      friendlyName: string;
    }

    interface CastStateEventData {
      castState: CastState;
    }

    interface SessionStateEventData {
      sessionState: SessionState;
    }

    enum CastContextEventType {
      CAST_STATE_CHANGED = 'caststatechanged',
      SESSION_STATE_CHANGED = 'sessionstatechanged',
    }

    enum CastState {
      NO_DEVICES_AVAILABLE = 'NO_DEVICES_AVAILABLE',
      NOT_CONNECTED = 'NOT_CONNECTED',
      CONNECTING = 'CONNECTING',
      CONNECTED = 'CONNECTED',
    }

    enum SessionState {
      NO_SESSION = 'NO_SESSION',
      SESSION_STARTING = 'SESSION_STARTING',
      SESSION_STARTED = 'SESSION_STARTED',
      SESSION_START_FAILED = 'SESSION_START_FAILED',
      SESSION_ENDING = 'SESSION_ENDING',
      SESSION_ENDED = 'SESSION_ENDED',
      SESSION_RESUMED = 'SESSION_RESUMED',
    }
  }
}

declare namespace chrome {
  namespace cast {
    enum AutoJoinPolicy {
      TAB_AND_ORIGIN_SCOPED = 'TAB_AND_ORIGIN_SCOPED',
      ORIGIN_SCOPED = 'ORIGIN_SCOPED',
      PAGE_SCOPED = 'PAGE_SCOPED',
    }

    class Error {
      code: string;
      description: string;
    }

    namespace media {
      const DEFAULT_MEDIA_RECEIVER_APP_ID: string;

      class MediaInfo {
        constructor(contentId: string, contentType: string);
        metadata: GenericMediaMetadata | null;
        duration: number;
      }

      class GenericMediaMetadata {
        title: string;
        images: Array<{ url: string }>;
      }

      class LoadRequest {
        constructor(mediaInfo: MediaInfo);
        currentTime: number;
        autoplay: boolean;
      }

      class PlayRequest {}
      class PauseRequest {}
      class StopRequest {}
      class SeekRequest {
        currentTime: number;
      }

      class Media {
        media: MediaInfo | null;
        playerState: PlayerState;
        getEstimatedTime(): number;
        addUpdateListener(listener: (isAlive: boolean) => void): void;
        play(
          request: PlayRequest,
          onSuccess: () => void,
          onError: (error: Error) => void
        ): void;
        pause(
          request: PauseRequest,
          onSuccess: () => void,
          onError: (error: Error) => void
        ): void;
        stop(
          request: StopRequest,
          onSuccess: () => void,
          onError: (error: Error) => void
        ): void;
        seek(
          request: SeekRequest,
          onSuccess: () => void,
          onError: (error: Error) => void
        ): void;
      }

      enum PlayerState {
        IDLE = 'IDLE',
        PLAYING = 'PLAYING',
        PAUSED = 'PAUSED',
        BUFFERING = 'BUFFERING',
      }
    }
  }
}
