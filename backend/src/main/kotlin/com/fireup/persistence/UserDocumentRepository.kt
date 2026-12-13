package com.fireup.persistence

import com.fireup.domain.doc.UserDocumentRecord
import org.jdbi.v3.core.Jdbi
import java.time.OffsetDateTime
import java.util.UUID

class UserDocumentRepository(private val jdbi: Jdbi) {
    fun findAll(): List<UserDocumentRecord> =
        jdbi.withHandle<List<UserDocumentRecord>, Exception> { handle ->
            handle.createQuery(
                """
                SELECT user_id, schema_version, revision, doc::text AS doc_json, updated_at
                FROM user_documents
                ORDER BY updated_at DESC
                """.trimIndent(),
            ).map { rs, _ ->
                UserDocumentRecord(
                    userId = rs.getObject("user_id", UUID::class.java),
                    schemaVersion = rs.getInt("schema_version"),
                    revision = rs.getLong("revision"),
                    docJson = rs.getString("doc_json"),
                    updatedAt = rs.getObject("updated_at", OffsetDateTime::class.java).toInstant(),
                )
            }.list()
        }
}
