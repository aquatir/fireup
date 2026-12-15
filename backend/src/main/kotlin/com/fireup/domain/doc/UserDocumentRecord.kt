package com.fireup.domain.doc

import java.time.Instant
import java.util.UUID

data class UserDocumentRecord(
    val userId: UUID,
    val schemaVersion: Int,
    val revision: Long,
    val docJson: String,
    val updatedAt: Instant,
)

/** Persisted record with its JSON document deserialized and validated into the domain model. */
data class StoredUserDocument(
    val userId: UUID,
    val schemaVersion: Int,
    val revision: Long,
    val doc: UserDocument,
    val updatedAt: Instant,
)
