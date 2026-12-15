package com.fireup.application

import com.fasterxml.jackson.databind.ObjectMapper
import com.fireup.domain.doc.StoredUserDocument
import com.fireup.domain.doc.UserDocument
import com.fireup.persistence.UserDocumentRepository

class UserDocumentService(
    private val repository: UserDocumentRepository,
    private val objectMapper: ObjectMapper,
) {
    fun listDocuments(): List<StoredUserDocument> =
        repository.findAll().map { record ->
            StoredUserDocument(
                userId = record.userId,
                schemaVersion = record.schemaVersion,
                revision = record.revision,
                doc = objectMapper.readValue(record.docJson, UserDocument::class.java),
                updatedAt = record.updatedAt,
            )
        }
}
