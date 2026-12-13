package com.fireup

import com.fireup.config.AppConfig

fun main() {
    val config = AppConfig.fromEnv()
    val app = App.start(config)
    Runtime.getRuntime().addShutdownHook(Thread { app.close() })
}
