export const QUEUE_SCHEDULING = 'scheduling';
export const QUEUE_INDEXING = 'indexing';
export const QUEUE_WEBHOOKS = 'webhooks';

export const JOB_EXECUTE_SCHEDULED_ACTION = 'execute-scheduled-action';
export const JOB_INDEX_ENTRY = 'index-entry';
export const JOB_REMOVE_ENTRY = 'remove-entry';
export const JOB_DELIVER_WEBHOOK = 'deliver-webhook';

export interface ScheduledActionJob {
  scheduledActionId: string;
}

export interface IndexEntryJob {
  entryId: string;
}

export interface RemoveEntryJob {
  entryId: string;
}

export interface DeliverWebhookJob {
  deliveryId: string;
}
