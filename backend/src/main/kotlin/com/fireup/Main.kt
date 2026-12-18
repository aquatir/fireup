package com.fireup

import com.fireup.config.AppConfig
import java.time.Clock

fun main() {
    val config = AppConfig.fromEnv()
    val app = App.start(config, Clock.systemUTC())
    Runtime.getRuntime().addShutdownHook(Thread { app.close() })
}
