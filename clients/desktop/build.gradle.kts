import org.jetbrains.compose.desktop.application.dsl.TargetFormat

plugins {
    id("org.jetbrains.kotlin.jvm")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.compose")
}

java {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

sourceSets {
    named("main") {
        resources {
            srcDir("../android/src/main/assets")
            srcDir("../android/src/main/res")
        }
    }
}

dependencies {
    implementation(project(":core"))
    implementation(compose.desktop.currentOs)
    implementation(compose.material3)
    implementation(compose.materialIconsExtended)
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-swing:1.10.1")
    testImplementation(kotlin("test"))
    testImplementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
}

tasks.withType<Test>().configureEach {
    jvmArgs("--enable-native-access=ALL-UNNAMED")
}

compose.desktop {
    application {
        mainClass = "dev.shuriko.vpn.desktop.MainKt"
        jvmArgs("--enable-native-access=ALL-UNNAMED")

        // Optional DSN for opt-in crash reports. The packaged app has none unless this is set.
        providers.environmentVariable("INSTATUS_DSN").orNull?.trim()?.takeIf { it.isNotEmpty() }?.let {
            jvmArgs("-Dshuriko.instatus.dsn=$it")
        }

        val configuredJavaHome = providers.gradleProperty("desktopJavaHome").orNull
            ?.takeIf { it.isNotBlank() }
            ?: providers.environmentVariable("DESKTOP_JAVA_HOME").orNull
                ?.takeIf { it.isNotBlank() }
        if (configuredJavaHome != null) {
            javaHome = configuredJavaHome
        }

        nativeDistributions {
            // Platform subdirectories are populated by scripts/package-desktop.
            // The privileged Go helper is a required part of every installer.
            appResourcesRootDir.set(rootProject.file("engine/build/app-resources"))

            targetFormats(
                TargetFormat.Dmg,
                TargetFormat.Msi,
                TargetFormat.Exe,
                TargetFormat.Deb,
                TargetFormat.Rpm,
            )
            packageName = "ShurikoVPN"
            // Local builds keep this default. CI sets PACKAGE_VERSION / -PpackageVersion
            // from the git tag (numeric MAJOR.MINOR.PATCH; jpackage rejects suffixes).
            val defaultPackageVersion = "2.0.0"
            val releasePackageVersion = providers.gradleProperty("packageVersion").orNull
                ?.takeIf { it.isNotBlank() }
                ?: providers.environmentVariable("PACKAGE_VERSION").orNull?.takeIf { it.isNotBlank() }
                ?: defaultPackageVersion
            if (!releasePackageVersion.matches(Regex("""\d+\.\d+\.\d+"""))) {
                throw GradleException(
                    "packageVersion '$releasePackageVersion' must be MAJOR.MINOR.PATCH",
                )
            }
            packageVersion = releasePackageVersion
            description = "Privacy-first WireGuard VPN client with unlinkable blind-token authentication"
            vendor = "Shuriko VPN"

            modules(
                "java.desktop",
                "java.logging",
                "java.management",
                "java.naming",
                "java.net.http",
                "java.prefs",
                "java.xml",
                "jdk.charsets",
                "jdk.crypto.ec",
                "jdk.unsupported",
            )

            val desktopIconsDir = project.file("src/main/resources/icons")
            val linuxPngIcon = desktopIconsDir.resolve("shuriko-app-icon.png")
            val windowsIcoIcon = desktopIconsDir.resolve("shuriko-app-icon.ico")
            val macIcnsIcon = desktopIconsDir.resolve("shuriko-app-icon.icns")

            linux {
                shortcut = true
                menuGroup = "Network"
                appCategory = "Network"
                debMaintainer = "dev@shuriko.cc"
                if (linuxPngIcon.exists()) {
                    iconFile.set(linuxPngIcon)
                }
            }
            windows {
                menuGroup = "Shuriko VPN"
                shortcut = true
                perUserInstall = true
                upgradeUuid = "8f4b2c1a-9d6e-4e73-a1b2-5c3d9e0f4a12"
                if (windowsIcoIcon.exists()) {
                    iconFile.set(windowsIcoIcon)
                }
            }
            macOS {
                bundleID = "dev.shuriko.vpn.desktop"
                dockName = "Shuriko VPN"
                if (macIcnsIcon.exists()) {
                    iconFile.set(macIcnsIcon)
                }
            }
        }
    }
}
