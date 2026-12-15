import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api/userDocumentsApi';
import { useUserDocumentsStore } from './useUserDocumentsStore';

describe('useUserDocumentsStore', () => {
  beforeEach(() => {
    useUserDocumentsStore.setState({
      documents: [],
      status: 'idle',
      error: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stores documents and sets status to success when fetch succeeds', async () => {
    vi.spyOn(api, 'fetchUserDocuments').mockResolvedValue([
      {
        userId: '11111111-1111-1111-1111-111111111111',
        schemaVersion: 1,
        revision: 2,
        doc: { currency: 'USD', accounts: [] },
        updatedAt: '2026-12-15T12:00:00Z',
      },
    ]);

    await useUserDocumentsStore.getState().loadDocuments();

    const state = useUserDocumentsStore.getState();
    expect(state.status).toBe('success');
    expect(state.error).toBeNull();
    expect(state.documents).toHaveLength(1);
    expect(state.documents[0]?.revision).toBe(2);
  });

  it('sets status to error and captures error message when fetch fails', async () => {
    vi.spyOn(api, 'fetchUserDocuments').mockRejectedValue(
      new Error('Backend unreachable'),
    );

    await useUserDocumentsStore.getState().loadDocuments();

    const state = useUserDocumentsStore.getState();
    expect(state.status).toBe('error');
    expect(state.error).toBe('Backend unreachable');
    expect(state.documents).toEqual([]);
  });
});
