package com.fireup.application

import com.fireup.domain.doc.UserDocumentRecord
import com.fireup.persistence.UserDocumentRepository

class UserDocumentService(private val repository: UserDocumentRepository) {
    fun listDocuments(): List<UserDocumentRecord> = repository.findAll()
}
