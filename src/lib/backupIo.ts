import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { getInfoAsync, readAsStringAsync } from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

/** Maximum JSON backup size accepted for import/validation (10 MiB). */
export const MAX_BACKUP_FILE_BYTES = 10 * 1024 * 1024;
export const BACKUP_EXPORT_CACHE_DIR = 'spendly-exports';
export const BACKUP_SIZE_LIMIT_ERROR = 'Backup file exceeds the 10 MB maximum allowed size.';
export const BACKUP_URI_SCHEME_ERROR =
  'Only local file:// and content:// backup URIs are supported.';

export interface WrittenBackupFile {
  uri: string;
}

export type PickedBackupFile =
  { canceled: true } | { canceled: false; uri: string; name: string; sizeBytes?: number };

const ALLOWED_BACKUP_URI_RE = /^(file|content):\/\//i;
const LOCAL_FILE_URI_RE = /^file:\/\//i;

/**
 * Validates that a picked backup URI uses a local Android/iOS file or SAF content scheme.
 */
export function isAllowedBackupUri(uri: string): boolean {
  return ALLOWED_BACKUP_URI_RE.test(uri.trim());
}

/**
 * Computes exact UTF-8 byte length for enforcing memory/payload limits before JSON.parse.
 */
export function getUtf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      bytes += 4;
      i++;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function sanitizeExportFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? 'spendly-backup.json';
  const safe = base.replace(/[^a-zA-Z0-9._-]/g, '_');
  return safe.length > 0 ? safe : 'spendly-backup.json';
}

function isBackupSizeLimitError(error: unknown): boolean {
  return error instanceof Error && error.message === BACKUP_SIZE_LIMIT_ERROR;
}

function assertWithinMaxBackupSize(byteCount: number | null | undefined): void {
  if (
    typeof byteCount === 'number' &&
    Number.isFinite(byteCount) &&
    byteCount > MAX_BACKUP_FILE_BYTES
  ) {
    throw new Error(BACKUP_SIZE_LIMIT_ERROR);
  }
}

/**
 * Deletes a temporary local file:// export if it still exists. Ignores missing files and errors.
 */
export async function deleteBackupFile(uri: string): Promise<void> {
  const trimmed = uri.trim();
  if (!LOCAL_FILE_URI_RE.test(trimmed)) {
    return;
  }
  try {
    const file = new File(trimmed);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Cleanup failures must not break export flows or mask caller errors.
  }
}

/**
 * Removes any leftover temporary export files in Spendly's private cache export directory.
 */
export async function cleanupStaleBackupExports(): Promise<void> {
  try {
    const exportDir = new Directory(Paths.cache, BACKUP_EXPORT_CACHE_DIR);
    if (!exportDir.exists) {
      return;
    }
    for (const entry of exportDir.list()) {
      if (entry instanceof File) {
        try {
          if (entry.exists) {
            entry.delete();
          }
        } catch {
          // Best-effort cleanup of stale cache exports.
        }
      }
    }
  } catch {
    // Ignore unavailable cache directory in non-native test environments.
  }
}

/**
 * Writes serialized backup JSON into a private temporary cache directory (never permanent documents).
 */
export async function writeBackupFile(
  filename: string,
  contents: string,
): Promise<WrittenBackupFile> {
  await cleanupStaleBackupExports();

  const exportDir = new Directory(Paths.cache, BACKUP_EXPORT_CACHE_DIR);
  if (!exportDir.exists) {
    exportDir.create({ intermediates: true, idempotent: true });
  }

  const file = new File(exportDir, sanitizeExportFilename(filename));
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
    dialogTitle: 'Export Spendly Backup',
    UTI: 'public.json',
  });
  return true;
}

/**
 * Opens the system document picker to select a local JSON backup file.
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
    ...(typeof asset.size === 'number' ? { sizeBytes: asset.size } : {}),
  };
}

/**
 * Reads UTF-8 text contents from a local file:// or content:// backup URI up to MAX_BACKUP_FILE_BYTES.
 */
export async function readBackupFileText(uri: string, expectedSizeBytes?: number): Promise<string> {
  const trimmedUri = uri.trim();
  if (!isAllowedBackupUri(trimmedUri)) {
    throw new Error(BACKUP_URI_SCHEME_ERROR);
  }

  assertWithinMaxBackupSize(expectedSizeBytes);

  let contents: string;
  try {
    const file = new File(trimmedUri);
    try {
      const info = file.info();
      assertWithinMaxBackupSize(info.size);
    } catch (infoError: unknown) {
      if (isBackupSizeLimitError(infoError)) {
        throw infoError;
      }
      // Some content:// providers omit info metadata; continue to stream/read check below.
    }
    contents = await file.text();
  } catch (primaryError: unknown) {
    if (isBackupSizeLimitError(primaryError)) {
      throw primaryError;
    }

    try {
      const legacyInfo = await getInfoAsync(trimmedUri);
      if (legacyInfo.exists && 'size' in legacyInfo) {
        assertWithinMaxBackupSize(legacyInfo.size);
      }
    } catch (legacyInfoError: unknown) {
      if (isBackupSizeLimitError(legacyInfoError)) {
        throw legacyInfoError;
      }
    }

    contents = await readAsStringAsync(trimmedUri);
  }

  assertWithinMaxBackupSize(getUtf8ByteLength(contents));
  return contents;
}
