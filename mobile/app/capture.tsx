import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import {
  CameraView,
  CameraType,
  FlashMode,
  useCameraPermissions,
} from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
// Legacy FileSystem API has the battle-tested uploadAsync helper we
// want here; the new File/Directory-based API doesn't expose an
// equivalent streaming PUT yet.
import * as FileSystem from 'expo-file-system/legacy';
import {
  X,
  Images as ImagesIcon,
  RefreshCw,
  Zap,
  ZapOff,
} from 'lucide-react-native';
import { getUploadUrl } from '@/api/user';
import { toApiError } from '@/api/client';
import { useConsent } from '@/contexts/ConsentContext';
import { goBackOr } from '@/lib/navigation';
import { colors } from '@/theme/colors';

const MAX_DIMENSION = 1024;
const UPLOAD_QUALITY = 0.85;

export default function Capture() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    event?: string;
    style?: string;
    referenceId?: string;
  }>();

  // Read consent state but never block the camera on it. The backend
  // enforces consent on analyze-user / generate-outfits — this screen's
  // job is to get a photo uploaded. If consent isn't given by the time
  // the user hits the shutter, ensureConsent() redirects to /consent
  // with returnTo=/capture.
  const { me, needsConsent, needsParentalVerification } = useConsent();

  const cameraRef = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();

  const [facing, setFacing] = useState<CameraType>('front');
  const [flash, setFlash] = useState<FlashMode>('off');
  const [capturing, setCapturing] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!permission) return;
    if (!permission.granted && permission.canAskAgain) {
      requestPermission();
    }
  }, [permission, requestPermission]);

  const toggleFacing = () =>
    setFacing((f) => (f === 'front' ? 'back' : 'front'));
  const toggleFlash = () =>
    setFlash((f) => (f === 'off' ? 'on' : f === 'on' ? 'auto' : 'off'));

  const flashIcon = () =>
    flash === 'off' ? (
      <ZapOff size={22} color={colors.white} strokeWidth={1.5} />
    ) : (
      <Zap size={22} color={colors.white} strokeWidth={1.5} />
    );

  const ensureConsent = (): boolean => {
    // Only short-circuit when we KNOW consent is missing (me loaded
    // and needsConsent true). Null me means the /v1/me probe failed or
    // hasn't returned yet — don't block the camera on that.
    if (me && needsConsent) {
      router.replace({
        pathname: '/consent',
        params: { returnTo: '/capture' },
      });
      return false;
    }
    if (me && needsParentalVerification) {
      router.replace({
        pathname: '/parental-consent',
        params: { returnTo: '/capture' },
      });
      return false;
    }
    return true;
  };

  const uploadUri = async (uri: string): Promise<string> => {
    setUploading(true);
    const started = Date.now();
    const log = (label: string, extra?: object) => {
      console.log(
        `[capture] ${label} (+${Date.now() - started}ms)`,
        extra ?? '',
      );
    };
    try {
      log('manipulating');
      const prepared = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: MAX_DIMENSION } }],
        { compress: UPLOAD_QUALITY, format: ImageManipulator.SaveFormat.JPEG },
      );
      log('manipulated', { uri: prepared.uri });

      log('requesting signed URL');
      const { upload_url, public_url } = await getUploadUrl(
        'capture.jpg',
        'image/jpeg',
      );
      log('got signed URL');

      // Native and web need different PUT strategies:
      //  - Native: FileSystem.uploadAsync streams the file to GCS
      //    directly — no in-memory blob, no iOS fetch(file://).blob()
      //    flakiness.
      //  - Web: the capture URI is a blob:// URL, which
      //    FileSystem.uploadAsync doesn't handle. Go via fetch().blob()
      //    → fetch(PUT) instead. Browsers resolve blob: URIs in fetch
      //    cleanly.
      if (Platform.OS === 'web') {
        const bodyBlob = await (await fetch(prepared.uri)).blob();
        const put = await fetch(upload_url, {
          method: 'PUT',
          headers: { 'Content-Type': 'image/jpeg' },
          body: bodyBlob,
        });
        log('put complete', { status: put.status });
        if (!put.ok) {
          throw new Error(
            `Upload failed: HTTP ${put.status} ${(await put.text()).slice(0, 200)}`,
          );
        }
      } else {
        const put = await FileSystem.uploadAsync(upload_url, prepared.uri, {
          httpMethod: 'PUT',
          uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
          headers: { 'Content-Type': 'image/jpeg' },
        });
        log('put complete', { status: put.status });
        if (put.status < 200 || put.status >= 300) {
          throw new Error(
            `Upload failed: HTTP ${put.status} ${put.body?.slice(0, 200) ?? ''}`,
          );
        }
      }
      return public_url;
    } finally {
      setUploading(false);
    }
  };

  const goToOccasion = (publicUrl: string) => {
    router.replace({
      pathname: '/occasion',
      params: {
        photoUrl: publicUrl,
        event: params.event ?? '',
        style: params.style ?? '',
        referenceId: params.referenceId ?? '',
      },
    });
  };

  const onShutter = async () => {
    if (!cameraRef.current || capturing) return;
    if (!ensureConsent()) return;
    setCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.9,
        skipProcessing: Platform.OS === 'android',
      });
      if (!photo?.uri) throw new Error('Camera returned no image');
      const publicUrl = await uploadUri(photo.uri);
      goToOccasion(publicUrl);
    } catch (e) {
      const err = toApiError(e);
      Alert.alert("Couldn't capture", err.message);
    } finally {
      setCapturing(false);
    }
  };

  const onGallery = async () => {
    if (!ensureConsent()) return;
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        'Photos permission needed',
        'Enable photo access in Settings to pick an image.',
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.9,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets[0]?.uri) return;
    try {
      const publicUrl = await uploadUri(result.assets[0].uri);
      goToOccasion(publicUrl);
    } catch (e) {
      Alert.alert("Couldn't upload", toApiError(e).message);
    }
  };

  // Still resolving permission state (first tick after mount).
  if (!permission) {
    return (
      <SafeAreaView style={[styles.safe, styles.dark]} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Pressable onPress={() => goBackOr('/(tabs)')} hitSlop={12}>
            <X size={22} color={colors.white} strokeWidth={1.5} />
          </Pressable>
          <Text style={styles.title}>New outfit</Text>
          <View style={{ width: 22 }} />
        </View>
        <View style={styles.centered}>
          <ActivityIndicator color={colors.white} />
        </View>
      </SafeAreaView>
    );
  }

  // Permission denied.
  if (!permission.granted) {
    return (
      <SafeAreaView style={[styles.safe, styles.dark]} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <Pressable onPress={() => goBackOr('/(tabs)')} hitSlop={12}>
            <X size={22} color={colors.white} strokeWidth={1.5} />
          </Pressable>
          <Text style={styles.title}>New outfit</Text>
          <View style={{ width: 22 }} />
        </View>
        <View style={styles.permissionBody}>
          <Text style={styles.permissionTitle}>Camera access needed</Text>
          <Text style={styles.permissionSub}>
            Dressr needs the camera to capture your photo. You can also pick
            one from your gallery.
          </Text>
          <Pressable style={styles.ctaBtn} onPress={requestPermission}>
            <Text style={styles.ctaText}>Grant camera access</Text>
          </Pressable>
          <Pressable style={styles.galleryBtn} onPress={onGallery}>
            <ImagesIcon size={18} color={colors.white} strokeWidth={1.5} />
            <Text style={styles.galleryBtnText}>Pick from gallery</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const busy = capturing || uploading;

  return (
    <SafeAreaView style={[styles.safe, styles.dark]} edges={['top', 'bottom']}>
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing={facing}
        flash={flash}
      />

      <View style={styles.overlay} pointerEvents="none">
        <View style={styles.frame}>
          <Text style={styles.frameText}>Position yourself in frame</Text>
        </View>
      </View>

      <View style={styles.topBar}>
        <Pressable onPress={() => goBackOr('/(tabs)')} hitSlop={12}>
          <X size={22} color={colors.white} strokeWidth={1.5} />
        </Pressable>
        <Text style={styles.title}>New outfit</Text>
        <View style={{ width: 22 }} />
      </View>

      <View style={styles.bottomBar}>
        <Pressable style={styles.sideBtn} onPress={onGallery} disabled={busy}>
          <ImagesIcon size={22} color={colors.white} strokeWidth={1.5} />
        </Pressable>

        <Pressable
          style={[styles.shutter, busy && styles.shutterDisabled]}
          onPress={onShutter}
          disabled={busy}
        >
          <View style={styles.shutterInner}>
            {busy ? <ActivityIndicator color={colors.white} /> : null}
          </View>
        </Pressable>

        <View style={styles.sideControls}>
          <Pressable style={styles.sideBtn} onPress={toggleFlash} disabled={busy}>
            {flashIcon()}
          </Pressable>
          <Pressable style={styles.sideBtn} onPress={toggleFacing} disabled={busy}>
            <RefreshCw size={22} color={colors.white} strokeWidth={1.5} />
          </Pressable>
        </View>
      </View>

      {uploading && (
        <View style={styles.uploadPill}>
          <ActivityIndicator color={colors.white} size="small" />
          <Text style={styles.uploadText}>Uploading…</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.white },
  dark: { backgroundColor: '#000' },
  topBar: {
    height: 48,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  title: { color: colors.white, fontSize: 16, fontWeight: '500' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: {
    width: 200,
    height: 280,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.8)',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 14,
  },
  frameText: {
    color: colors.white,
    fontSize: 11,
    fontWeight: '500',
    backgroundColor: 'rgba(0,0,0,0.4)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 40,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 28,
  },
  sideBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideControls: { flexDirection: 'row', gap: 12 },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: colors.primary,
  },
  shutterDisabled: { opacity: 0.6 },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionBody: {
    flex: 1,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  permissionTitle: {
    color: colors.white,
    fontSize: 18,
    fontWeight: '500',
  },
  permissionSub: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 12,
  },
  ctaBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
  },
  ctaText: { color: colors.white, fontSize: 14, fontWeight: '500' },
  galleryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  galleryBtnText: { color: colors.white, fontSize: 13 },
  uploadPill: {
    position: 'absolute',
    top: 60,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  uploadText: { color: colors.white, fontSize: 12, fontWeight: '500' },
});
