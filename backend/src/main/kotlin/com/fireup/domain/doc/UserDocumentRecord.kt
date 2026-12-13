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
