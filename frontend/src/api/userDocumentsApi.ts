import { z } from 'zod';

// Accept any hex UUID layout: backend fixtures use non-RFC version/variant nibbles.
const UUID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export const UserDocumentResponseSchema = z.object({
  userId: z.string().regex(UUID_PATTERN, 'Invalid UUID'),
  schemaVersion: z.number().int(),
  revision: z.number().int(),
  doc: z.unknown(),
  updatedAt: z.string(),
});

export const UserDocumentsListResponseSchema = z.object({
  documents: z.array(UserDocumentResponseSchema),
});

export type UserDocumentResponse = z.infer<typeof UserDocumentResponseSchema>;
export type UserDocumentsListResponse = z.infer<typeof UserDocumentsListResponseSchema>;

export async function fetchUserDocuments(signal?: AbortSignal): Promise<UserDocumentResponse[]> {
  const response = await fetch('/api/user-documents', {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch user documents (HTTP ${response.status})`);
  }

  const payload: unknown = await response.json();
  const parsed = UserDocumentsListResponseSchema.parse(payload);
  return parsed.documents;
}
