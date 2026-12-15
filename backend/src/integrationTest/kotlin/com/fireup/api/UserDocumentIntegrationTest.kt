package com.fireup.api

import com.fireup.IntegrationTestBase
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.nio.file.Files
import java.nio.file.Path
import java.util.UUID

class UserDocumentIntegrationTest : IntegrationTestBase() {
    @Test
    fun `GET user-documents returns empty list on clean database`() {
        val response = get("/api/user-documents")

        assertThat(response.statusCode()).isEqualTo(200)
        assertThat(mapper.readTree(response.body()).get("documents")).isEmpty()
    }

    @Test
    fun `GET user-documents returns rows stored in Postgres`() {
        val userId = UUID.fromString("11111111-1111-1111-1111-111111111111")
        app.database.jdbi.useHandle<Exception> { handle ->
            handle.createUpdate(
                """
                INSERT INTO user_documents (user_id, schema_version, revision, doc)
                VALUES (:userId, :schemaVersion, :revision, CAST(:doc AS jsonb))
                """.trimIndent(),
            )
                .bind("userId", userId)
                .bind("schemaVersion", 1)
                .bind("revision", 1L)
                .bind("doc", fixtureJson())
                .execute()
        }

        val response = get("/api/user-documents")

        assertThat(response.statusCode()).isEqualTo(200)
        val docs = mapper.readTree(response.body()).get("documents")
        assertThat(docs).hasSize(1)

        val first = docs.get(0)
        assertThat(first.get("userId").asText()).isEqualTo(userId.toString())
        assertThat(first.get("schemaVersion").asInt()).isEqualTo(1)
        assertThat(first.get("revision").asLong()).isEqualTo(1L)
        assertThat(first.get("doc").get("currency").asText()).isEqualTo("USD")
        assertThat(first.get("doc").get("snapshots")).hasSize(3)
    }

    private fun fixtureJson(): String = Files.readString(fixturePath)

    companion object {
        private val fixturePath: Path =
            Path.of(System.getProperty("user.dir")).resolve("../fixtures/sample-user-document.json").normalize()
    }
}
