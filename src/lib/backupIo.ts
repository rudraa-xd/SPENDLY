import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { readAsStringAsync } from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

export interface WrittenBackupFile {
  uri: string;
}

export type PickedBackupFile = { canceled: true } | { canceled: false; uri: string; name: string };

/**
 * Writes serialized backup JSON into the app's private document directory.
 */
export async function writeBackupFile(
  filename: string,
  contents: string,
): Promise<WrittenBackupFile> {
  const file = new File(Paths.document, filename);
  if (!file.exists) {
    file.create({ intermediates: true, overwrite: true });
  }
  await file.write(contents);
  return { uri: file.uri };
}

/**
 * Shares a local backup file URI using the OS share sheet when available.
 */
export async function shareBackupFile(uri: string): Promise<boolean> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    return false;
  }
  await Sharing.shareAsync(uri, {
    mimeType: 'application/json',
    dialogTitle: 'Export SPENDLY Backup',
    UTI: 'public.json',
  });
  return true;
}

/**
 * Opens the system document picker to select a JSON backup file.
 */
export async function pickBackupFile(): Promise<PickedBackupFile> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: false,
    multiple: false,
  });

  if (res.canceled || res.assets.length === 0) {
    return { canceled: true };
  }

  const asset = res.assets[0];
  if (!asset) {
    return { canceled: true };
  }

  return {
    canceled: false,
    uri: asset.uri,
    name: asset.name,
  };
}

/**
 * Reads UTF-8 text contents from a picked backup file URI (supports file:// and content:// URIs).
 */
export async function readBackupFileText(uri: string): Promise<string> {
  try {
    const file = new File(uri);
    return await file.text();
  } catch {
    try {
      return await readAsStringAsync(uri);
    } catch {
      const response = await fetch(uri);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return response.text();
    }
  }
}
