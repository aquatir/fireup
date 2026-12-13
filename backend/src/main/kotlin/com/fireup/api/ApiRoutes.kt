package com.fireup.api

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fireup.application.UserDocumentService
import io.javalin.config.RoutesConfig
import java.time.Instant
import java.util.UUID

data class UserDocumentResponse(
    val userId: UUID,
    val schemaVersion: Int,
    val revision: Long,
    val doc: JsonNode,
    val updatedAt: Instant,
)

data class UserDocumentsListResponse(
    val documents: List<UserDocumentResponse>,
)

class ApiRoutes(
    private val userDocumentService: UserDocumentService,
    private val objectMapper: ObjectMapper,
) {
    fun register(routes: RoutesConfig) {
        routes.get("/api/user-documents") { ctx ->
            val items = userDocumentService.listDocuments().map { record ->
                UserDocumentResponse(
                    userId = record.userId,
                    schemaVersion = record.schemaVersion,
                    revision = record.revision,
                    doc = objectMapper.readTree(record.docJson),
                    updatedAt = record.updatedAt,
                )
            }
            ctx.json(UserDocumentsListResponse(items))
        }
    }
}
