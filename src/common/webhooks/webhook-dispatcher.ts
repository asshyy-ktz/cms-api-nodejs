/**
 * DI contract for emitting content events to subscribed webhooks.
 * The webhooks module provides the concrete implementation under this token;
 * the content module depends only on this abstract class.
 */
export abstract class WebhookDispatcher {
  abstract dispatch(event: string, payload: Record<string, any>): Promise<void>;
}
