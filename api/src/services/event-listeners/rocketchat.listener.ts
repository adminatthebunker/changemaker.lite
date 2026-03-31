/**
 * Rocket.Chat EventBus Listener
 *
 * Subscribes to platform events and posts notifications to RC channels.
 * Extends the existing rocketchat-webhook.service with new event coverage.
 *
 * Channels:
 *   #shifts     — shift CRUD + signups
 *   #canvassing — canvass sessions + visit milestones
 *   #campaigns  — campaign publish, responses, email milestones
 *
 * Feature guard: ENABLE_CHAT=true (checked inside rocketchatWebhookService)
 */

import { eventBus } from '../event-bus.service';
import { rocketchatWebhookService } from '../rocketchat-webhook.service';

export function registerRocketChatListener(): void {
  // --- Shifts ---

  eventBus.subscribe('shift.signup.created', 'rocketchat:shift-signup', (payload) => {
    rocketchatWebhookService.onShiftSignup({
      userName: payload.userName,
      shiftTitle: payload.shiftTitle,
      shiftDate: payload.shiftDate,
    });
  });

  eventBus.subscribe('shift.signup.cancelled', 'rocketchat:shift-cancel', (payload) => {
    rocketchatWebhookService.onShiftCancellation({
      userName: payload.userName,
      shiftTitle: payload.shiftTitle,
      shiftDate: payload.shiftDate,
    });
  });

  // --- Canvass ---

  eventBus.subscribe('canvass.session.completed', 'rocketchat:canvass-completed', (payload) => {
    rocketchatWebhookService.onCanvassSessionCompleted({
      userName: payload.userName,
      visitCount: payload.visitCount,
      cutName: payload.cutName,
    });
  });

  // --- Responses ---

  eventBus.subscribe('response.submitted', 'rocketchat:response-submitted', (payload) => {
    rocketchatWebhookService.onCampaignResponseSubmitted({
      campaignTitle: payload.campaignTitle,
      representativeName: payload.representativeName,
    });
  });
}
