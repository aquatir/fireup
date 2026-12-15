package com.fireup.api

import com.fireup.application.UserDocumentService
import com.fireup.domain.doc.UserDocument
import io.javalin.config.RoutesConfig
import java.time.Instant
import java.util.UUID

data class UserDocumentResponse(
    val userId: UUID,
    val schemaVersion: Int,
    val revision: Long,
    val doc: UserDocument,
    val updatedAt: Instant,
)

data class UserDocumentsListResponse(
    val documents: List<UserDocumentResponse>,
)

class ApiRoutes(
    private val userDocumentService: UserDocumentService,
) {
    fun register(routes: RoutesConfig) {
        routes.get("/api/user-documents") { ctx ->
            val items = userDocumentService.listDocuments().map { document ->
                UserDocumentResponse(
                    userId = document.userId,
                    schemaVersion = document.schemaVersion,
                    revision = document.revision,
                    doc = document.doc,
                    updatedAt = document.updatedAt,
                )
            }
            ctx.json(UserDocumentsListResponse(items))
        }
    }
}
