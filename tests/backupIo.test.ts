import {
  BACKUP_EXPORT_CACHE_DIR,
  BACKUP_SIZE_LIMIT_ERROR,
  BACKUP_URI_SCHEME_ERROR,
  deleteBackupFile,
  isAllowedBackupUri,
  MAX_BACKUP_FILE_BYTES,
  readBackupFileText,
  writeBackupFile,
} from '@/lib/backupIo';

const mockState = {
  files: [] as {
    uri: string;
    exists: boolean;
    size?: number | null;
    deleted: boolean;
    writtenContents?: string;
  }[],
  dirEntries: [] as {
    uri: string;
    exists: boolean;
    delete: () => void;
    deleted: boolean;
  }[],
  dirExists: true,
  dirCreate: jest.fn(),
  fileTextMode: 'ok' as 'ok' | 'throw' | 'oversized',
  fileInfoSize: 128 as number | null,
  legacyGetInfoAsync: jest.fn(),
  legacyReadAsStringAsync: jest.fn(),
};

jest.mock('expo-file-system', () => {
  class MockFile {
    uri: string;
    exists = true;
    deleted = false;
    writtenContents?: string;

    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts
        .map((part) => (typeof part === 'string' ? part : part.uri))
        .join('/')
        .replace(
          /^(file:\/\/\/|content:\/\/)?(.*)$/,
          (_, scheme: string | undefined, rest: string) => {
            return `${scheme ?? ''}${rest.replace(/\/+/g, '/').replace(/^\//, '')}`;
          },
        );
      mockState.files.push(this);
    }

    info() {
      return { exists: this.exists, size: mockState.fileInfoSize };
    }

    create() {
      this.exists = true;
    }

    async write(contents: string) {
      this.writtenContents = contents;
    }

    async text() {
      if (mockState.fileTextMode === 'throw') {
        throw new Error('use legacy');
      }
      if (mockState.fileTextMode === 'oversized') {
        return 'a'.repeat(10 * 1024 * 1024 + 1);
      }
      return '{"ok":true}';
    }

    delete() {
      this.deleted = true;
      this.exists = false;
    }
  }

  class MockDirectory {
    uri: string;

    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts
        .map((part) => (typeof part === 'string' ? part : part.uri))
        .join('/')
        .replace(
          /^(file:\/\/\/|content:\/\/)?(.*)$/,
          (_, scheme: string | undefined, rest: string) => {
            return `${scheme ?? ''}${rest.replace(/\/+/g, '/').replace(/^\//, '')}`;
          },
        );
    }

    get exists() {
      return mockState.dirExists;
    }

    create(options?: unknown) {
      mockState.dirCreate(options);
      mockState.dirExists = true;
    }

    list() {
      return mockState.dirEntries.map((entry) => {
        const f = new MockFile(entry.uri);
        f.delete = () => {
          entry.deleted = true;
          entry.exists = false;
        };
        return f;
      });
    }
  }

  return {
    Paths: {
      cache: 'file:///app-cache',
      document: 'file:///app-docs',
    },
    File: MockFile,
    Directory: MockDirectory,
  };
});

jest.mock('expo-file-system/legacy', () => ({
  getInfoAsync: (...args: unknown[]) => mockState.legacyGetInfoAsync(...args),
  readAsStringAsync: (...args: unknown[]) => mockState.legacyReadAsStringAsync(...args),
}));

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(),
  shareAsync: jest.fn(),
}));

describe('backupIo security controls', () => {
  beforeEach(() => {
    mockState.files.length = 0;
    mockState.dirEntries.length = 0;
    mockState.dirExists = true;
    mockState.dirCreate.mockReset();
    mockState.fileTextMode = 'ok';
    mockState.fileInfoSize = 128;
    mockState.legacyGetInfoAsync.mockReset();
    mockState.legacyReadAsStringAsync.mockReset();
  });

  it('allows only file:// and content:// backup URIs', () => {
    expect(isAllowedBackupUri('file:///cache/backup.json')).toBe(true);
    expect(isAllowedBackupUri('content://com.android.externalstorage/doc/1')).toBe(true);
    expect(isAllowedBackupUri('CONTENT://provider/item')).toBe(true);

    expect(isAllowedBackupUri('https://example.com/backup.json')).toBe(false);
    expect(isAllowedBackupUri('http://127.0.0.1:8081/backup.json')).toBe(false);
    expect(isAllowedBackupUri('ftp://host/backup.json')).toBe(false);
    expect(isAllowedBackupUri('data:application/json,{}')).toBe(false);
    expect(isAllowedBackupUri('/data/local/tmp/backup.json')).toBe(false);
  });

  it('writes exports inside Paths.cache/spendly-exports (never documents) and prunes stale files', async () => {
    const staleEntry = {
      uri: `file:///app-cache/${BACKUP_EXPORT_CACHE_DIR}/old.json`,
      exists: true,
      deleted: false,
      delete: () => {
        staleEntry.deleted = true;
        staleEntry.exists = false;
      },
    };
    mockState.dirEntries.push(staleEntry);

    const written = await writeBackupFile('../../evil/spendly-backup.json', '{"a":1}');

    expect(staleEntry.deleted).toBe(true);
    expect(written.uri).toContain(`file:///app-cache/${BACKUP_EXPORT_CACHE_DIR}/`);
    expect(written.uri).not.toContain('app-docs');
    expect(written.uri).not.toContain('..');
  });

  it('safely deletes only file:// temporary exports and ignores content:// URIs', async () => {
    await deleteBackupFile('content://com.android.providers/document/99');
    expect(mockState.files).toHaveLength(0);

    await deleteBackupFile('file:///app-cache/spendly-exports/temp.json');
    expect(mockState.files).toHaveLength(1);
    expect(mockState.files[0]?.deleted).toBe(true);
  });

  it('rejects non-local URIs in readBackupFileText without ever calling fetch', async () => {
    const originalFetch = globalThis.fetch;
    const fetchSpy = jest.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    try {
      await expect(readBackupFileText('https://example.com/backup.json')).rejects.toThrow(
        BACKUP_URI_SCHEME_ERROR,
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('enforces MAX_BACKUP_FILE_BYTES across expectedSize, legacy getInfoAsync, and decoded UTF-8 bytes', async () => {
    await expect(
      readBackupFileText('file:///cache/huge.json', MAX_BACKUP_FILE_BYTES + 1),
    ).rejects.toThrow(BACKUP_SIZE_LIMIT_ERROR);

    mockState.fileTextMode = 'throw';
    mockState.legacyGetInfoAsync.mockResolvedValue({
      exists: true,
      isDirectory: false,
      size: MAX_BACKUP_FILE_BYTES + 10,
    });

    await expect(
      readBackupFileText('content://com.android.providers/document/huge'),
    ).rejects.toThrow(BACKUP_SIZE_LIMIT_ERROR);
    expect(mockState.legacyReadAsStringAsync).not.toHaveBeenCalled();

    // Also enforce byte size after reading even if metadata did not report size.
    mockState.fileInfoSize = null;
    mockState.fileTextMode = 'oversized';
    await expect(readBackupFileText('file:///cache/stream.json')).rejects.toThrow(
      BACKUP_SIZE_LIMIT_ERROR,
    );
  });
});
