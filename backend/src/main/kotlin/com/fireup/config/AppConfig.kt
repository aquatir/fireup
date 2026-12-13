package com.fireup.config

data class AppConfig(
    val port: Int,
    val dbUrl: String,
    val dbUser: String,
    val dbPassword: String,
) {
    companion object {
        fun fromEnv(env: Map<String, String> = System.getenv()): AppConfig =
            AppConfig(
                port = env["PORT"]?.toIntOrNull() ?: 8080,
                dbUrl = env["DB_URL"] ?: "jdbc:postgresql://localhost:5432/fireup",
                dbUser = env["DB_USER"] ?: "fireup",
                dbPassword = env["DB_PASSWORD"] ?: "fireup",
            )
    }
}
