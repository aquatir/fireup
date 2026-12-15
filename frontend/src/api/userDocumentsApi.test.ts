import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  UserDocumentsListResponseSchema,
  fetchUserDocuments,
} from './userDocumentsApi';

describe('UserDocumentsListResponseSchema', () => {
  it('validates a list response from the backend', () => {
    const sample = {
      documents: [
        {
          userId: '11111111-1111-1111-1111-111111111111',
          schemaVersion: 1,
          revision: 1,
          doc: { currency: 'USD', accounts: [] },
          updatedAt: '2026-12-15T10:00:00Z',
        },
      ],
    };

    const parsed = UserDocumentsListResponseSchema.parse(sample);
    expect(parsed.documents).toHaveLength(1);
    expect(parsed.documents[0]?.userId).toBe('11111111-1111-1111-1111-111111111111');
  });
});

describe('fetchUserDocuments', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls GET /api/user-documents and returns parsed documents', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        documents: [
          {
            userId: '22222222-2222-2222-2222-222222222222',
            schemaVersion: 1,
            revision: 3,
            doc: { currency: 'USD' },
            updatedAt: '2026-12-15T11:00:00Z',
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const docs = await fetchUserDocuments();

    expect(fetchMock).toHaveBeenCalledWith('/api/user-documents', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: undefined,
    });
    expect(docs).toHaveLength(1);
    expect(docs[0]?.revision).toBe(3);
  });

  it('throws an error when the HTTP response is not ok', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
      }),
    );

    await expect(fetchUserDocuments()).rejects.toThrow(
      'Failed to fetch user documents (HTTP 500)',
    );
  });
});
