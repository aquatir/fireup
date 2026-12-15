import { z } from 'zod';

export const UserDocumentResponseSchema = z.object({
  userId: z.string().uuid(),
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
