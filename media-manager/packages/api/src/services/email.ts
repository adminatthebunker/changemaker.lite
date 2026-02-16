import nodemailer from 'nodemailer';
import { randomBytes } from 'crypto';

// SMTP Configuration from environment
const SMTP_CONFIG = {
  host: process.env.SMTP_HOST,
  port: parseInt(process.env.SMTP_PORT || '587'),
  secure: process.env.SMTP_SECURE === 'true',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
};

const SMTP_FROM = process.env.SMTP_FROM || 'noreply@example.com';
const SMTP_FROM_NAME = process.env.SMTP_FROM_NAME || 'Horny Curator';
const APP_BASE_URL = process.env.APP_BASE_URL || 'http://localhost:3080';

// Token expiry configuration
export const EMAIL_VERIFICATION_EXPIRY_HOURS = parseInt(
  process.env.EMAIL_VERIFICATION_EXPIRY_HOURS || '24'
);
export const PASSWORD_RESET_EXPIRY_HOURS = parseInt(
  process.env.PASSWORD_RESET_EXPIRY_HOURS || '1'
);

// Create transporter (lazy initialization)
let transporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter {
  if (!transporter) {
    if (!SMTP_CONFIG.host) {
      throw new Error('SMTP not configured. Set SMTP_HOST environment variable.');
    }
    transporter = nodemailer.createTransport(SMTP_CONFIG);
  }
  return transporter;
}

// Check if SMTP is configured
export function isSmtpConfigured(): boolean {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

// Generate cryptographically secure token
export function generateSecureToken(length: number = 32): string {
  return randomBytes(length).toString('hex');
}

// Common email styles with Horny Curator branding
const EMAIL_STYLES = `
  body { font-family: 'Segoe UI', Arial, sans-serif; line-height: 1.6; color: #333; background-color: #1a1a2e; margin: 0; padding: 20px; }
  .container { max-width: 600px; margin: 0 auto; padding: 0; background-color: #ffffff; border-radius: 12px; box-shadow: 0 4px 20px rgba(236,72,153,0.3); overflow: hidden; }
  .header { background: linear-gradient(135deg, #ec4899 0%, #8b5cf6 100%); padding: 30px; text-align: center; }
  .header h1 { color: #ffffff; margin: 0; font-size: 28px; text-shadow: 2px 2px 4px rgba(0,0,0,0.2); }
  .header .tagline { color: rgba(255,255,255,0.9); font-size: 14px; margin-top: 5px; }
  .content { padding: 30px; }
  .content h2 { color: #1a1a2e; margin-top: 0; }
  .button {
    display: inline-block;
    padding: 14px 32px;
    background: linear-gradient(135deg, #ec4899 0%, #8b5cf6 100%);
    color: #ffffff !important;
    text-decoration: none;
    border-radius: 25px;
    margin: 20px 0;
    font-weight: bold;
    text-transform: uppercase;
    letter-spacing: 1px;
    box-shadow: 0 4px 15px rgba(236,72,153,0.4);
  }
  .button-green {
    background: linear-gradient(135deg, #10b981 0%, #059669 100%);
    box-shadow: 0 4px 15px rgba(16,185,129,0.4);
  }
  .link { word-break: break-all; color: #ec4899; }
  .highlight { color: #ec4899; font-weight: bold; }
  .highlight-green { color: #10b981; font-weight: bold; }
  .stats { background: linear-gradient(135deg, #fdf2f8 0%, #f5f3ff 100%); padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #ec4899; }
  .stats-item { margin: 10px 0; }
  .stats-label { color: #666; }
  .stats-value { color: #8b5cf6; font-weight: bold; }
  .error-box { background-color: #fef2f2; padding: 15px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #ef4444; }
  .error-label { color: #991b1b; font-weight: bold; margin-bottom: 8px; }
  .error-message { color: #7f1d1d; font-family: monospace; font-size: 13px; white-space: pre-wrap; word-break: break-word; }
  .context { background-color: #f9fafb; padding: 12px; border-radius: 8px; margin: 15px 0; }
  .context-item { margin: 6px 0; font-size: 14px; }
  .context-label { color: #666; }
  .expiry { color: #ec4899; font-weight: bold; }
  .warning { color: #f59e0b; font-weight: bold; }
  .footer { background-color: #1a1a2e; color: #9ca3af; font-size: 12px; padding: 20px 30px; text-align: center; }
  .footer a { color: #ec4899; }
  .emoji { font-size: 48px; margin: 15px 0; }
  .output-path { font-family: monospace; font-size: 12px; color: #666; word-break: break-all; margin-top: 15px; padding: 10px; background-color: #f9fafb; border-radius: 4px; }
`;

// Base email sending function
async function sendEmail(
  to: string,
  subject: string,
  html: string,
  text: string
): Promise<boolean> {
  if (!isSmtpConfigured()) {
    console.warn('SMTP not configured, email not sent:', { to, subject });
    return false;
  }

  try {
    await getTransporter().sendMail({
      from: `"${SMTP_FROM_NAME}" <${SMTP_FROM}>`,
      to,
      subject: `${subject}`,
      text,
      html,
    });
    console.log('Email sent successfully:', { to, subject });
    return true;
  } catch (error) {
    console.error('Failed to send email:', error);
    return false;
  }
}

// Email verification template
export async function sendVerificationEmail(
  email: string,
  username: string,
  token: string
): Promise<boolean> {
  const verifyUrl = `${APP_BASE_URL}/verify-email?token=${token}`;

  const subject = `Verify Your Email - Let's Get You In Here`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>${EMAIL_STYLES}</style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Horny Curator</h1>
          <div class="tagline">Your personal spank bank, curated with care</div>
        </div>
        <div class="content">
          <div class="emoji">🔥</div>
          <h2>Almost There, ${username}!</h2>
          <p>We're excited you want to join the fun! Just one quick thing - we need to make sure you're really you (and not some bot trying to crash the party).</p>
          <p>Click the button below to verify your email and unlock all the good stuff:</p>
          <center><a href="${verifyUrl}" class="button">Verify & Get Started</a></center>
          <p>Or if you're old school, copy this link:</p>
          <p><a href="${verifyUrl}" class="link">${verifyUrl}</a></p>
          <p class="expiry">⏰ This link self-destructs in ${EMAIL_VERIFICATION_EXPIRY_HOURS} hours. Don't leave us hanging!</p>
        </div>
        <div class="footer">
          <p>Didn't sign up? No worries, just ignore this email and pretend it never happened.</p>
          <p>Made with 💖 by <a href="${APP_BASE_URL}">Horny Curator</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Horny Curator - Verify Your Email

Hey ${username}!

We're excited you want to join! Click the link below to verify your email:
${verifyUrl}

This link expires in ${EMAIL_VERIFICATION_EXPIRY_HOURS} hours.

Didn't sign up? Just ignore this email.

- The Horny Curator Team
  `;

  return sendEmail(email, subject, html, text);
}

// Password reset template
export async function sendPasswordResetEmail(
  email: string,
  username: string,
  token: string
): Promise<boolean> {
  const resetUrl = `${APP_BASE_URL}/reset-password?token=${token}`;

  const subject = `Password Reset - We've All Been There`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>${EMAIL_STYLES}</style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Horny Curator</h1>
          <div class="tagline">Your personal spank bank, curated with care</div>
        </div>
        <div class="content">
          <div class="emoji">🔐</div>
          <h2>Forgot Your Password, ${username}?</h2>
          <p>Hey, it happens to the best of us. Maybe you were... distracted? 😏</p>
          <p>No judgment here. Click below to set a new password:</p>
          <center><a href="${resetUrl}" class="button">Reset My Password</a></center>
          <p>Or copy this link:</p>
          <p><a href="${resetUrl}" class="link">${resetUrl}</a></p>
          <p class="warning">⚠️ This link expires in ${PASSWORD_RESET_EXPIRY_HOURS} hour(s). Tick tock!</p>
        </div>
        <div class="footer">
          <p>Didn't request this? Someone might be trying to get into your stash. You can safely ignore this email.</p>
          <p>Made with 💖 by <a href="${APP_BASE_URL}">Horny Curator</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Horny Curator - Password Reset

Hey ${username},

Forgot your password? No worries, we've all been there.

Reset it here: ${resetUrl}

This link expires in ${PASSWORD_RESET_EXPIRY_HOURS} hour(s).

Didn't request this? Just ignore this email.

- The Horny Curator Team
  `;

  return sendEmail(email, subject, html, text);
}

// Email change verification template
export async function sendEmailChangeVerification(
  newEmail: string,
  username: string,
  token: string
): Promise<boolean> {
  const verifyUrl = `${APP_BASE_URL}/verify-email-change?token=${token}`;

  const subject = `Confirm Your New Email - Moving to a New Address?`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>${EMAIL_STYLES}</style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Horny Curator</h1>
          <div class="tagline">Your personal spank bank, curated with care</div>
        </div>
        <div class="content">
          <div class="emoji">📧</div>
          <h2>New Email, Who Dis?</h2>
          <p>Hey ${username}, looks like you want to switch up your email address. Smart move - gotta keep things fresh!</p>
          <p>Click below to confirm this is really your new email:</p>
          <center><a href="${verifyUrl}" class="button">Confirm New Email</a></center>
          <p>Or copy this link:</p>
          <p><a href="${verifyUrl}" class="link">${verifyUrl}</a></p>
          <p class="expiry">⏰ This link expires in ${EMAIL_VERIFICATION_EXPIRY_HOURS} hours.</p>
        </div>
        <div class="footer">
          <p>Didn't request this change? Just ignore this email and your old email stays put.</p>
          <p>Made with 💖 by <a href="${APP_BASE_URL}">Horny Curator</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Horny Curator - Confirm Email Change

Hey ${username},

You requested to change your email. Confirm it here:
${verifyUrl}

This link expires in ${EMAIL_VERIFICATION_EXPIRY_HOURS} hours.

Didn't request this? Just ignore this email.

- The Horny Curator Team
  `;

  return sendEmail(newEmail, subject, html, text);
}

// Admin-triggered password reset template
export async function sendAdminPasswordResetEmail(
  email: string,
  username: string,
  token: string
): Promise<boolean> {
  const resetUrl = `${APP_BASE_URL}/reset-password?token=${token}`;

  const subject = `Admin Password Reset - The Boss Wants You Back In`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>${EMAIL_STYLES}</style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Horny Curator</h1>
          <div class="tagline">Your personal spank bank, curated with care</div>
        </div>
        <div class="content">
          <div class="emoji">👑</div>
          <h2>Password Reset from the Top</h2>
          <p>Hey ${username}, an admin has reset your password. Maybe you asked nicely, or maybe they just like you. Either way, here you go!</p>
          <p>Click below to set your new password:</p>
          <center><a href="${resetUrl}" class="button">Set New Password</a></center>
          <p>Or copy this link:</p>
          <p><a href="${resetUrl}" class="link">${resetUrl}</a></p>
          <p class="warning">⚠️ This link expires in ${PASSWORD_RESET_EXPIRY_HOURS} hour(s).</p>
        </div>
        <div class="footer">
          <p>Questions? Hit up your admin - they're the ones pulling the strings.</p>
          <p>Made with 💖 by <a href="${APP_BASE_URL}">Horny Curator</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Horny Curator - Admin Password Reset

Hey ${username},

An admin has reset your password. Set a new one here:
${resetUrl}

This link expires in ${PASSWORD_RESET_EXPIRY_HOURS} hour(s).

Questions? Contact your admin.

- The Horny Curator Team
  `;

  return sendEmail(email, subject, html, text);
}

// Friend request notification email
export async function sendFriendRequestEmail(
  toEmail: string,
  toUsername: string,
  fromUsername: string
): Promise<boolean> {
  const dashboardUrl = `${APP_BASE_URL}/friends`;

  const subject = `${fromUsername} Wants to Be Friends 👀`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>${EMAIL_STYLES}</style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Horny Curator</h1>
          <div class="tagline">Your personal spank bank, curated with care</div>
        </div>
        <div class="content">
          <div class="emoji">👋</div>
          <h2>Someone's Sliding Into Your DMs!</h2>
          <p>Hey ${toUsername},</p>
          <p><span class="highlight">${fromUsername}</span> wants to be your friend! Maybe they've got great taste, or maybe they just want to see what you're into. 😏</p>
          <p>Accept their request to share activity and see what each other is watching.</p>
          <center><a href="${dashboardUrl}" class="button">Check Them Out</a></center>
        </div>
        <div class="footer">
          <p>Don't know them? No pressure - you can always ignore or block.</p>
          <p>Made with 💖 by <a href="${APP_BASE_URL}">Horny Curator</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Horny Curator - New Friend Request!

Hey ${toUsername},

${fromUsername} wants to be your friend!

Check it out: ${dashboardUrl}

Don't know them? Feel free to ignore or block.

- The Horny Curator Team
  `;

  return sendEmail(toEmail, subject, html, text);
}

// Friend request accepted notification email
export async function sendFriendRequestAcceptedEmail(
  toEmail: string,
  toUsername: string,
  friendUsername: string
): Promise<boolean> {
  const friendsUrl = `${APP_BASE_URL}/friends`;

  const subject = `${friendUsername} Said Yes! You're Friends Now`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>${EMAIL_STYLES}</style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Horny Curator</h1>
          <div class="tagline">Your personal spank bank, curated with care</div>
        </div>
        <div class="content">
          <div class="emoji">🎉</div>
          <h2>It's Official!</h2>
          <p>Hey ${toUsername},</p>
          <p>Great news! <span class="highlight-green">${friendUsername}</span> accepted your friend request. You two are now officially connected! 🤝</p>
          <p>Now you can see when they're online and what they're watching. Time to compare notes... 😉</p>
          <center><a href="${friendsUrl}" class="button button-green">See Your Friends</a></center>
        </div>
        <div class="footer">
          <p>Have fun exploring together!</p>
          <p>Made with 💖 by <a href="${APP_BASE_URL}">Horny Curator</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Horny Curator - Friend Request Accepted!

Hey ${toUsername},

${friendUsername} accepted your friend request! You're now friends.

See your friends: ${friendsUrl}

Have fun!

- The Horny Curator Team
  `;

  return sendEmail(toEmail, subject, html, text);
}

// Poke notification email
export async function sendPokeEmail(
  toEmail: string,
  toUsername: string,
  fromUsername: string
): Promise<boolean> {
  const dashboardUrl = `${APP_BASE_URL}/friends`;

  const subject = `${fromUsername} Poked You 👉`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>${EMAIL_STYLES}</style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Horny Curator</h1>
          <div class="tagline">Your personal spank bank, curated with care</div>
        </div>
        <div class="content">
          <div class="emoji">👉👈</div>
          <h2>*Poke Poke*</h2>
          <p>Hey ${toUsername},</p>
          <p><span class="highlight">${fromUsername}</span> just poked you! What does it mean? Are they bored? Flirting? Want to watch something together? The mystery is half the fun! 😏</p>
          <p>Only one way to find out...</p>
          <center><a href="${dashboardUrl}" class="button">Poke Back</a></center>
        </div>
        <div class="footer">
          <p>Pokes: The OG way to say "hey, I'm thinking about you" 💭</p>
          <p>Made with 💖 by <a href="${APP_BASE_URL}">Horny Curator</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Horny Curator - You Got Poked!

Hey ${toUsername},

${fromUsername} poked you! 👉

Poke them back: ${dashboardUrl}

- The Horny Curator Team
  `;

  return sendEmail(toEmail, subject, html, text);
}

// Video recommendation notification email
export async function sendVideoRecommendationEmail(
  toEmail: string,
  toUsername: string,
  fromUsername: string,
  videoTitle: string,
  mediaId: number,
  message?: string
): Promise<boolean> {
  const videoUrl = `${APP_BASE_URL}/?mediaId=${mediaId}`;
  const displayTitle = videoTitle.replace(/\.[^.]+$/, '').replace(/\[.*?\]/g, '').trim();

  const subject = `${fromUsername} Shared a Video With You 🎬`;

  const messageSection = message
    ? `<p style="background: rgba(139, 92, 246, 0.1); padding: 12px; border-radius: 8px; border-left: 3px solid #8b5cf6; margin: 16px 0;"><em>"${message}"</em></p>`
    : '';

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>${EMAIL_STYLES}</style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Horny Curator</h1>
          <div class="tagline">Your personal spank bank, curated with care</div>
        </div>
        <div class="content">
          <div class="emoji">🎬</div>
          <h2>Video Recommendation!</h2>
          <p>Hey ${toUsername},</p>
          <p><span class="highlight">${fromUsername}</span> thinks you should check this out:</p>
          <p style="font-weight: 600; color: #e2e8f0;">${displayTitle}</p>
          ${messageSection}
          <p>They clearly have good taste... or they just want to share the vibe! 😏</p>
          <center><a href="${videoUrl}" class="button">Watch Now</a></center>
        </div>
        <div class="footer">
          <p>Sharing is caring 💕</p>
          <p>Made with 💖 by <a href="${APP_BASE_URL}">Horny Curator</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Horny Curator - Video Recommendation

Hey ${toUsername},

${fromUsername} shared a video with you: ${displayTitle}
${message ? `\nMessage: "${message}"` : ''}

Watch now: ${videoUrl}

- The Horny Curator Team
  `;

  return sendEmail(toEmail, subject, html, text);
}

// Digest completion success notification email
export async function sendDigestCompletionEmail(
  toEmail: string,
  videoFilename: string,
  digestId: number,
  tagCount: number,
  clipCount: number,
  runtimeMs?: number
): Promise<boolean> {
  const digestUrl = `${APP_BASE_URL}/admin/fractal?digestId=${digestId}`;

  // Format runtime as HH:MM:SS
  const formatRuntime = (ms: number): string => {
    const totalSeconds = Math.floor(ms / 1000);
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    if (hrs > 0) {
      return `${hrs}h ${mins}m ${secs}s`;
    } else if (mins > 0) {
      return `${mins}m ${secs}s`;
    }
    return `${secs}s`;
  };

  const runtimeText = runtimeMs ? formatRuntime(runtimeMs) : 'N/A';

  const subject = `Digest Done! Your Video Has Been... Analyzed 🔬`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>${EMAIL_STYLES}</style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Horny Curator</h1>
          <div class="tagline">Your personal spank bank, curated with care</div>
        </div>
        <div class="content">
          <div class="emoji">✅</div>
          <h2>Digest Complete!</h2>
          <p>Our AI has finished "studying" your video very carefully. For science, of course. 🧪</p>
          <div class="stats">
            <div class="stats-item"><span class="stats-label">Video:</span> <span class="stats-value">${videoFilename}</span></div>
            <div class="stats-item"><span class="stats-label">Tags Found:</span> <span class="stats-value">${tagCount} spicy tags 🌶️</span></div>
            <div class="stats-item"><span class="stats-label">Clips Selected:</span> <span class="stats-value">${clipCount} choice moments 🎬</span></div>
            <div class="stats-item"><span class="stats-label">Runtime:</span> <span class="stats-value">${runtimeText} ⏱️</span></div>
          </div>
          <center><a href="${digestUrl}" class="button button-green">See the Results</a></center>
        </div>
        <div class="footer">
          <p>Automated notification from your friendly neighborhood Horny Curator 🤖</p>
          <p>Made with 💖 by <a href="${APP_BASE_URL}">Horny Curator</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Horny Curator - Digest Complete!

Our AI finished analyzing your video.

Video: ${videoFilename}
Tags Found: ${tagCount}
Clips Selected: ${clipCount}
Runtime: ${runtimeText}

Check it out: ${digestUrl}

- The Horny Curator Team
  `;

  return sendEmail(toEmail, subject, html, text);
}

// Digest failure notification email
export async function sendDigestFailureEmail(
  toEmail: string,
  videoFilename: string,
  digestId: number,
  errorMessage: string,
  runtimeMs?: number
): Promise<boolean> {
  const digestUrl = `${APP_BASE_URL}/admin/fractal?digestId=${digestId}`;

  // Format runtime as HH:MM:SS
  const formatRuntime = (ms: number): string => {
    const totalSeconds = Math.floor(ms / 1000);
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    if (hrs > 0) {
      return `${hrs}h ${mins}m ${secs}s`;
    } else if (mins > 0) {
      return `${mins}m ${secs}s`;
    }
    return `${secs}s`;
  };

  const runtimeText = runtimeMs ? formatRuntime(runtimeMs) : undefined;
  const runtimeHtml = runtimeText
    ? `<div class="context"><div class="context-item"><span class="context-label">Failed after:</span> ${runtimeText}</div></div>`
    : '';

  const subject = `Digest Failed - Houston, We Have a Problem 🚨`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>${EMAIL_STYLES}</style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Horny Curator</h1>
          <div class="tagline">Your personal spank bank, curated with care</div>
        </div>
        <div class="content">
          <div class="emoji">😵</div>
          <h2>Well, That Didn't Work...</h2>
          <p>The digest for <strong>${videoFilename}</strong> hit a snag. Even our AI gets performance anxiety sometimes.</p>
          ${runtimeHtml}
          <div class="error-box">
            <div class="error-label">What went wrong:</div>
            <div class="error-message">${errorMessage}</div>
          </div>
          <center><a href="${digestUrl}" class="button">Investigate</a></center>
        </div>
        <div class="footer">
          <p>Don't worry, these things happen. Try again or check the logs!</p>
          <p>Made with 💖 by <a href="${APP_BASE_URL}">Horny Curator</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Horny Curator - Digest Failed

The digest for ${videoFilename} failed.
${runtimeText ? `Failed after: ${runtimeText}\n` : ''}
Error: ${errorMessage}

Check details: ${digestUrl}

- The Horny Curator Team
  `;

  return sendEmail(toEmail, subject, html, text);
}

// Anime generation completion success notification email
export async function sendAnimeCompletionEmail(
  toEmail: string,
  inputFilename: string,
  generationId: number,
  outputPath: string,
  styleName: string,
  totalFrames: number,
  processedFrames: number,
  durationSeconds?: number
): Promise<boolean> {
  const animeUrl = `${APP_BASE_URL}/admin/fractal?animeId=${generationId}`;

  // Format duration as HH:MM:SS if provided
  const formatDuration = (seconds: number): string => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    if (hrs > 0) {
      return `${hrs}h ${mins}m ${secs}s`;
    } else if (mins > 0) {
      return `${mins}m ${secs}s`;
    }
    return `${secs}s`;
  };

  const durationText = durationSeconds ? formatDuration(durationSeconds) : 'N/A';

  const subject = `Anime Complete! Your Waifu Transformation is Ready ✨`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>${EMAIL_STYLES}</style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Horny Curator</h1>
          <div class="tagline">Your personal spank bank, curated with care</div>
        </div>
        <div class="content">
          <div class="emoji">🎨</div>
          <h2>Anime-ification Complete!</h2>
          <p>Your video has been successfully transformed into glorious 2D. The weebs rejoice! 🙏</p>
          <div class="stats">
            <div class="stats-item"><span class="stats-label">Input Video:</span> <span class="stats-value">${inputFilename}</span></div>
            <div class="stats-item"><span class="stats-label">Style:</span> <span class="stats-value">${styleName} ✨</span></div>
            <div class="stats-item"><span class="stats-label">Frames Processed:</span> <span class="stats-value">${processedFrames}/${totalFrames}</span></div>
            <div class="stats-item"><span class="stats-label">Time Taken:</span> <span class="stats-value">${durationText}</span></div>
          </div>
          <div class="output-path">Output: ${outputPath}</div>
          <center><a href="${animeUrl}" class="button">See Your Creation</a></center>
        </div>
        <div class="footer">
          <p>Now you can say you watch anime and technically be telling the truth 📺</p>
          <p>Made with 💖 by <a href="${APP_BASE_URL}">Horny Curator</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Horny Curator - Anime Generation Complete!

Your video has been transformed into anime!

Input: ${inputFilename}
Style: ${styleName}
Frames: ${processedFrames}/${totalFrames}
Time: ${durationText}

Output: ${outputPath}

Check it out: ${animeUrl}

- The Horny Curator Team
  `;

  return sendEmail(toEmail, subject, html, text);
}

// High-severity content moderation alert email
export async function sendHighSeverityAlertEmail(
  toEmail: string,
  commentId: number,
  commentContent: string,
  username: string,
  mediaTitle: string,
  categories: string[],
  categoryNames: Record<string, string>
): Promise<boolean> {
  const adminUrl = `${APP_BASE_URL}/admin/moderation`;

  // Get human-readable category names
  const categoryList = categories
    .map(cat => `${cat}: ${categoryNames[cat] || 'Unknown'}`)
    .join(', ');

  const subject = `🚨 HIGH SEVERITY: Content Flagged for ${categories.join(', ')}`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>${EMAIL_STYLES}</style>
    </head>
    <body>
      <div class="container">
        <div class="header" style="background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%);">
          <h1>⚠️ HIGH SEVERITY ALERT</h1>
          <div class="tagline">Immediate Attention Required</div>
        </div>
        <div class="content">
          <div class="emoji">🚨</div>
          <h2>Critical Content Flagged</h2>
          <p>Our AI safety system has flagged content in a <strong>high-severity category</strong> that requires immediate review.</p>

          <div class="error-box">
            <div class="error-label">Flagged Categories:</div>
            <div class="error-message">${categoryList}</div>
          </div>

          <div class="stats">
            <div class="stats-item"><span class="stats-label">Comment ID:</span> <span class="stats-value">#${commentId}</span></div>
            <div class="stats-item"><span class="stats-label">User:</span> <span class="stats-value">${username}</span></div>
            <div class="stats-item"><span class="stats-label">Video:</span> <span class="stats-value">${mediaTitle}</span></div>
            <div class="stats-item"><span class="stats-label">Content Preview:</span> <span class="stats-value">${commentContent.substring(0, 100)}${commentContent.length > 100 ? '...' : ''}</span></div>
          </div>

          <p><strong>The comment has been automatically hidden.</strong> Please review and take appropriate action.</p>

          <center><a href="${adminUrl}" class="button" style="background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%);">Review Now</a></center>
        </div>
        <div class="footer">
          <p>This is an automated alert from the content safety system.</p>
          <p>Made with 💖 by <a href="${APP_BASE_URL}">Horny Curator</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
HIGH SEVERITY CONTENT ALERT

Our AI safety system has flagged content that requires immediate review.

Flagged Categories: ${categoryList}
Comment ID: #${commentId}
User: ${username}
Video: ${mediaTitle}
Content: ${commentContent.substring(0, 100)}${commentContent.length > 100 ? '...' : ''}

The comment has been automatically hidden.

Review: ${adminUrl}

- The Horny Curator Team
  `;

  return sendEmail(toEmail, subject, html, text);
}

// Anime generation failure notification email
export async function sendAnimeFailureEmail(
  toEmail: string,
  inputFilename: string,
  generationId: number,
  errorMessage: string,
  styleName: string,
  lastStage?: string,
  frameProgress?: string
): Promise<boolean> {
  const animeUrl = `${APP_BASE_URL}/admin/fractal?animeId=${generationId}`;

  const subject = `Anime Failed - Your Waifu Transformation Hit a Wall 💔`;

  const contextItems = [];
  if (styleName) contextItems.push(`<div class="context-item"><span class="context-label">Style:</span> ${styleName}</div>`);
  if (lastStage) contextItems.push(`<div class="context-item"><span class="context-label">Failed at:</span> ${lastStage}</div>`);
  if (frameProgress) contextItems.push(`<div class="context-item"><span class="context-label">Progress:</span> ${frameProgress}</div>`);
  const contextHtml = contextItems.length > 0 ? `<div class="context">${contextItems.join('\n')}</div>` : '';

  const contextTextItems = [];
  if (styleName) contextTextItems.push(`Style: ${styleName}`);
  if (lastStage) contextTextItems.push(`Failed at: ${lastStage}`);
  if (frameProgress) contextTextItems.push(`Progress: ${frameProgress}`);
  const contextText = contextTextItems.length > 0 ? contextTextItems.join('\n') + '\n\n' : '';

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>${EMAIL_STYLES}</style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Horny Curator</h1>
          <div class="tagline">Your personal spank bank, curated with care</div>
        </div>
        <div class="content">
          <div class="emoji">😿</div>
          <h2>Anime Generation Failed</h2>
          <p>The anime transformation for <strong>${inputFilename}</strong> didn't make it. Even Stable Diffusion has bad days.</p>
          ${contextHtml}
          <div class="error-box">
            <div class="error-label">What went wrong:</div>
            <div class="error-message">${errorMessage}</div>
          </div>
          <center><a href="${animeUrl}" class="button">Debug This</a></center>
        </div>
        <div class="footer">
          <p>Don't give up! Try different settings or a shorter clip.</p>
          <p>Made with 💖 by <a href="${APP_BASE_URL}">Horny Curator</a></p>
        </div>
      </div>
    </body>
    </html>
  `;

  const text = `
Horny Curator - Anime Generation Failed

The anime transformation for ${inputFilename} failed.

${contextText}Error: ${errorMessage}

Check details: ${animeUrl}

- The Horny Curator Team
  `;

  return sendEmail(toEmail, subject, html, text);
}
