import { prisma } from '@/lib/prisma';
import { storeTelegramPhoto } from '@/lib/images/blob';
import { storeImageBase64 } from '@/lib/images/upload';
import type { OldChannelRecipeRow } from '@/lib/recipes/oldChannelEdit';

export interface TelegramPhoto {
  fileId: string | null;
  key: string | null;
  revision: string;
}

/** The timestamp also orders updates across Telegram's update-id resets. */
export function telegramPhotoRevision(timestamp: number, updateId: number): string {
  return `${String(timestamp).padStart(12, '0')}:${String(updateId).padStart(12, '0')}`;
}

/**
 * Sync the photo carried by a full webhook message. A disappearing source
 * photo clears the image only if the recipe still displays that source URL.
 */
export async function applyTelegramPhoto(
  recipe: OldChannelRecipeRow,
  photo: TelegramPhoto
): Promise<boolean> {
  let current = recipe;
  let uploadedUrl: string | null = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    if (current.source_photo_revision && current.source_photo_revision >= photo.revision) {
      return false;
    }

    const newFileId = photo.key !== current.source_photo_key ? photo.fileId : null;
    if (newFileId && !uploadedUrl) {
      uploadedUrl = await storeTelegramPhoto(newFileId);
      if (!uploadedUrl) return false;
    }

    const imageUrl = newFileId ? uploadedUrl : null;
    const removed = Boolean(!photo.fileId && current.source_photo_url);
    const clearDisplayedImage = removed && current.image_url === current.source_photo_url;

    const result = await prisma.recipe.updateMany({
      where: {
        id: current.id,
        image_url: current.image_url,
        source_photo_revision: current.source_photo_revision
      },
      data: {
        source_photo_revision: photo.revision,
        ...(imageUrl || removed ? {
          source_photo_key: photo.key,
          source_photo_url: imageUrl
        } : {}),
        ...(imageUrl ? { image_url: imageUrl, media_type: 'image_url', last_sync: new Date() } : {}),
        ...(clearDisplayedImage ? { image_url: null, media_type: null, last_sync: new Date() } : {})
      }
    });

    if (result.count > 0) return Boolean(imageUrl || clearDisplayedImage);

    // Another edit committed while this photo was in flight. Recheck both
    // the source revision and which image the recipe is now displaying.
    const latest = await prisma.recipe.findUnique({
      where: { id: recipe.id },
      select: {
        image_url: true,
        source_photo_key: true,
        source_photo_url: true,
        source_photo_revision: true
      }
    });
    if (!latest) return false;
    current = { ...current, ...latest };
  }
  return false;
}

export async function repairMissingChannelPhoto(
  recipe: OldChannelRecipeRow,
  photoBase64: string
): Promise<'updated' | 'unchanged' | 'failed'> {
  if (recipe.image_url || recipe.source_photo_url) return 'unchanged';

  const imageUrl = await storeImageBase64(photoBase64, recipe.telegram_id);
  if (!imageUrl) return 'failed';

  // Guard the write after downloading, in case the webhook or app has changed
  // the image while the history repair was in progress.
  const result = await prisma.recipe.updateMany({
    where: {
      id: recipe.id,
      image_url: recipe.image_url,
      source_photo_revision: recipe.source_photo_revision
    },
    data: {
      image_url: imageUrl,
      media_type: 'image_url',
      source_photo_url: imageUrl,
      last_sync: new Date()
    }
  });

  return result.count > 0 ? 'updated' : 'unchanged';
}
