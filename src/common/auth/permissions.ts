export const PERMISSIONS = {
  CONTENT_TYPE_MANAGE: 'content-type.manage',
  CONTENT_CREATE: 'content.create',
  CONTENT_UPDATE: 'content.update',
  CONTENT_DELETE: 'content.delete',
  CONTENT_PUBLISH: 'content.publish',
  CONTENT_REVIEW: 'content.review',
  MEDIA_MANAGE: 'media.manage',
  LOCALE_MANAGE: 'locale.manage',
  WEBHOOK_MANAGE: 'webhook.manage',
  APIKEY_MANAGE: 'apikey.manage',
  USER_MANAGE: 'user.manage',
} as const;

export const ALL_PERMISSIONS = Object.values(PERMISSIONS);

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  admin: ALL_PERMISSIONS,
  editor: [
    PERMISSIONS.CONTENT_CREATE,
    PERMISSIONS.CONTENT_UPDATE,
    PERMISSIONS.CONTENT_DELETE,
    PERMISSIONS.CONTENT_PUBLISH,
    PERMISSIONS.CONTENT_REVIEW,
    PERMISSIONS.MEDIA_MANAGE,
  ],
  author: [
    PERMISSIONS.CONTENT_CREATE,
    PERMISSIONS.CONTENT_UPDATE,
    PERMISSIONS.MEDIA_MANAGE,
  ],
  viewer: [],
};

export const DELIVERY_PERMISSIONS = {
  READ: 'delivery.read',
  SEARCH: 'delivery.search',
} as const;

export const ALL_DELIVERY_PERMISSIONS = Object.values(DELIVERY_PERMISSIONS);
