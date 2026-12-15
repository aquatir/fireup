import { create } from 'zustand';
import { fetchUserDocuments, type UserDocumentResponse } from '../api/userDocumentsApi';

export type RequestStatus = 'idle' | 'loading' | 'success' | 'error';

export interface UserDocumentsState {
  documents: UserDocumentResponse[];
  status: RequestStatus;
  error: string | null;
  loadDocuments: (signal?: AbortSignal) => Promise<void>;
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

export const useUserDocumentsStore = create<UserDocumentsState>((set) => ({
  documents: [],
  status: 'idle',
  error: null,
  loadDocuments: async (signal?: AbortSignal) => {
    set({ status: 'loading', error: null });
    try {
      const documents = await fetchUserDocuments(signal);
      set({ documents, status: 'success', error: null });
    } catch (err: unknown) {
      if (isAbortError(err)) {
        return;
      }
      const message = err instanceof Error ? err.message : 'Unknown error';
      set({ status: 'error', error: message });
    }
  },
}));
