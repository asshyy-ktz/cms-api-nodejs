export const CONTENT_EVENTS = {
  PUBLISHED: 'content.published',
  UNPUBLISHED: 'content.unpublished',
  UPDATED: 'content.updated',
  DELETED: 'content.deleted',
  MEDIA_UPLOADED: 'media.uploaded',
} as const;

export type ContentEvent = (typeof CONTENT_EVENTS)[keyof typeof CONTENT_EVENTS];

export const ALL_CONTENT_EVENTS: string[] = Object.values(CONTENT_EVENTS);
