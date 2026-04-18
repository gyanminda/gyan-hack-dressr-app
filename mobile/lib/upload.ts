import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import { getUploadUrl } from '@/api/user';

/**
 * Shrink → request signed URL → PUT to GCS. Returns the public URL
 * the backend can reference. Same approach used by the outfit
 * capture flow; pulled into a shared helper so other features
 * (avatar upload, future photo-picker flows) can reuse it without
 * reimplementing the native/web split.
 */
export async function uploadImage(
  uri: string,
  opts: { filename: string; maxDimension?: number; quality?: number } = {
    filename: 'upload.jpg',
  },
): Promise<string> {
  const maxDim = opts.maxDimension ?? 1024;
  const quality = opts.quality ?? 0.85;

  const prepared = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: maxDim } }],
    { compress: quality, format: ImageManipulator.SaveFormat.JPEG },
  );

  const { upload_url, public_url } = await getUploadUrl(
    opts.filename,
    'image/jpeg',
  );

  if (Platform.OS === 'web') {
    const body = await (await fetch(prepared.uri)).blob();
    const res = await fetch(upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body,
    });
    if (!res.ok) {
      throw new Error(`Upload failed: HTTP ${res.status}`);
    }
  } else {
    const res = await FileSystem.uploadAsync(upload_url, prepared.uri, {
      httpMethod: 'PUT',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: { 'Content-Type': 'image/jpeg' },
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Upload failed: HTTP ${res.status}`);
    }
  }

  return public_url;
}
