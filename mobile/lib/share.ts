import { Platform, Alert, Linking, Share } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

/**
 * Open the native share sheet for an outfit image.
 *
 * Native (iOS/Android): downloads the image to the cache, then passes
 * the local file to expo-sharing. The share sheet lets the user pick
 * Save to Photos, WhatsApp, Messages, Instagram, Mail, etc. — this
 * replaces the older MediaLibrary.saveToLibraryAsync path which was
 * flaky on Expo Go Android (SAF permission regressions would fall
 * through to a garbled share dialog).
 *
 * Web: falls back to the Web Share API when available, otherwise
 * opens the image URL in a new tab so the browser's native
 * 'Save image as…' shows up.
 */
export async function shareOutfit(args: {
  imageUrl: string;
  title: string;
}): Promise<void> {
  const { imageUrl, title } = args;

  if (Platform.OS === 'web') {
    try {
      if (
        typeof navigator !== 'undefined' &&
        (navigator as unknown as { share?: unknown }).share
      ) {
        await (navigator as unknown as { share: (data: ShareData) => Promise<void> })
          .share({ title, text: title, url: imageUrl });
        return;
      }
    } catch {
      // user cancelled / not supported — fall through
    }
    await Linking.openURL(imageUrl);
    return;
  }

  try {
    const isAvailable = await Sharing.isAvailableAsync();
    if (!isAvailable) {
      // Extremely rare on modern iOS/Android. Fallback to the RN
      // Share API which at least ships a URL.
      await Share.share({ message: `${title}\n${imageUrl}`, url: imageUrl });
      return;
    }

    const safeId = imageUrl.split('/').pop()?.split('?')[0] ?? 'outfit.jpg';
    const fileUri = FileSystem.cacheDirectory + `dressr_${Date.now()}_${safeId}`;
    const { uri } = await FileSystem.downloadAsync(imageUrl, fileUri);
    await Sharing.shareAsync(uri, {
      mimeType: 'image/jpeg',
      dialogTitle: title,
      UTI: 'public.jpeg',
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    Alert.alert("Couldn't share", message);
  }
}
