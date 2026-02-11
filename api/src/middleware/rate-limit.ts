import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { redis } from '../config/redis';
import { env } from '../config/env';

export const globalRateLimit = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({
    sendCommand: (command: string, ...args: string[]) => redis.call(command, ...args) as Promise<any>,
    prefix: 'rl:global:',
  }),
  message: {
    error: {
      message: 'Too many requests, please try again later',
      code: 'RATE_LIMIT_EXCEEDED',
    },
  },
});

export const emailRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({
    sendCommand: (command: string, ...args: string[]) => redis.call(command, ...args) as Promise<any>,
    prefix: 'rl:email:',
  }),
  message: {
    error: {
      message: 'Too many email requests, please try again later',
      code: 'EMAIL_RATE_LIMIT_EXCEEDED',
    },
  },
});

export const responseRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({
    sendCommand: (command: string, ...args: string[]) => redis.call(command, ...args) as Promise<any>,
    prefix: 'rl:response:',
  }),
  message: {
    error: {
      message: 'Too many response submissions, please try again later',
      code: 'RESPONSE_RATE_LIMIT_EXCEEDED',
    },
  },
});

export const shiftSignupRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({
    sendCommand: (command: string, ...args: string[]) => redis.call(command, ...args) as Promise<any>,
    prefix: 'rl:shift-signup:',
  }),
  message: {
    error: {
      message: 'Too many signup attempts, please try again later',
      code: 'SHIFT_SIGNUP_RATE_LIMIT_EXCEEDED',
    },
  },
});

export const canvassVisitRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({
    sendCommand: (command: string, ...args: string[]) => redis.call(command, ...args) as Promise<any>,
    prefix: 'rl:canvass-visit:',
  }),
  message: {
    error: {
      message: 'Too many visit recordings, please slow down',
      code: 'CANVASS_VISIT_RATE_LIMIT_EXCEEDED',
    },
  },
});

export const gpsTrackingRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 6,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({
    sendCommand: (command: string, ...args: string[]) => redis.call(command, ...args) as Promise<any>,
    prefix: 'rl:gps-tracking:',
  }),
  message: {
    error: {
      message: 'Too many GPS tracking requests, please slow down',
      code: 'GPS_TRACKING_RATE_LIMIT_EXCEEDED',
    },
  },
});

export const canvassGeocodeRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({
    sendCommand: (command: string, ...args: string[]) => redis.call(command, ...args) as Promise<any>,
    prefix: 'rl:canvass-geocode:',
  }),
  message: {
    error: {
      message: 'Too many geocode requests, please slow down',
      code: 'CANVASS_GEOCODE_RATE_LIMIT_EXCEEDED',
    },
  },
});

export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({
    sendCommand: (command: string, ...args: string[]) => redis.call(command, ...args) as Promise<any>,
    prefix: 'rl:auth:',
  }),
  message: {
    error: {
      message: 'Too many authentication attempts, please try again later',
      code: 'AUTH_RATE_LIMIT_EXCEEDED',
    },
  },
});
