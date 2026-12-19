import * as ImagePicker from 'expo-image-picker';

/** Take a photo (camera) or pick an image (gallery); a copy in the cache, or null if cancelled. */
export async function pickImage(from: 'camera' | 'library'): Promise<string | null> {
  if (from === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return null;
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, exif: false };
  const r =
    from === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  return r.canceled ? null : (r.assets[0]?.uri ?? null);
}
