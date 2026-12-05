pluginManagement {
    repositories {
        gradlePluginPortal()
        google()
        mavenCentral()
        maven("https://maven.pkg.jetbrains.space/public/p/compose/dev")
    }
}

plugins {
    id("org.jetbrains.kotlin.jvm") version "2.1.20" apply false
    id("org.jetbrains.kotlin.android") version "2.1.20" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.1.20" apply false
    id("org.jetbrains.compose") version "1.13.0" apply false
    id("com.android.application") version "8.13.2" apply false
    id("com.google.gms.google-services") version "4.4.2" apply false
    id("com.google.firebase.crashlytics") version "3.0.3" apply false
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        mavenCentral()
        google()
        maven("https://maven.pkg.jetbrains.space/public/p/compose/dev")
    }
}

rootProject.name = "shuriko-clients"
include(":core")
include(":desktop")

fun sdkDirFrom(propertiesFile: java.io.File): String? {
    if (!propertiesFile.isFile) return null
    val properties = java.util.Properties()
    propertiesFile.inputStream().use { properties.load(it) }
    return properties.getProperty("sdk.dir")?.takeIf { it.isNotBlank() }
}

// Android Studio writes sdk.dir into the Android module, not the Gradle root.
val sdk = sdkDirFrom(file("local.properties"))
    ?: sdkDirFrom(file("android/local.properties"))
    ?: System.getenv("ANDROID_HOME")
    ?: System.getenv("ANDROID_SDK_ROOT")
val platforms = sdk?.let { file("$it/platforms") }
if (platforms != null && platforms.isDirectory && platforms.list()?.isNotEmpty() == true) {
    include(":android")
}
