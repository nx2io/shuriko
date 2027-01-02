import java.security.KeyStore
import java.security.MessageDigest

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.gms.google-services") apply false
    id("com.google.firebase.crashlytics") apply false
}

// Each flavor supplies its own Firebase config: src/<flavor>/google-services.json.
// A file in the module root would take precedence for every variant, so it is not used.
if (file("src/dev/google-services.json").exists() || file("src/prod/google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
    apply(plugin = "com.google.firebase.crashlytics")
    // A checkout often has only one of the two files. The other flavor then builds without Firebase.
    configure<com.google.gms.googleservices.GoogleServicesPlugin.GoogleServicesPluginConfig> {
        missingGoogleServicesStrategy =
            com.google.gms.googleservices.GoogleServicesPlugin.MissingGoogleServicesStrategy.WARN
    }
}

// Point a build at another control API without editing this file:
//   gradle :android:assembleProdRelease -PvpnApiBase=https://api.example.com
val dotEnvValues: Map<String, String> = buildMap {
    listOf(rootProject.file("../.env"), rootProject.file(".env"), project.file(".env")).forEach { envFile ->
        if (envFile.exists()) {
            envFile.readLines().forEach { line ->
                val trimmed = line.trim()
                if (trimmed.isNotEmpty() && !trimmed.startsWith("#") && '=' in trimmed) {
                    val key = trimmed.substringBefore('=').trim().removePrefix("export ").trim()
                    val value = trimmed.substringAfter('=').trim().removeSurrounding("\"").removeSurrounding("'")
                    if (key.isNotEmpty() && value.isNotEmpty()) put(key, value)
                }
            }
        }
    }
}

fun resolveSetting(
    propName: String,
    envName: String,
    default: String,
    injectedProp: String? = null,
): String {
    return (
        providers.gradleProperty(propName).orNull
            ?.takeIf { it.isNotBlank() }
            ?: providers.gradleProperty(envName).orNull?.takeIf { it.isNotBlank() }
            ?: injectedProp?.let { providers.gradleProperty(it).orNull }?.takeIf { it.isNotBlank() }
            ?: providers.environmentVariable(envName).orNull?.takeIf { it.isNotBlank() }
            ?: dotEnvValues[envName]?.takeIf { it.isNotBlank() }
            ?: dotEnvValues[propName]?.takeIf { it.isNotBlank() }
            ?: default
        ).trim()
}

fun resolveKeystoreFile(rawPath: String): File? {
    val trimmed = rawPath.trim()
    if (trimmed.isEmpty()) return null
    val direct = File(trimmed)
    if (direct.isAbsolute) return direct
    return listOf(
        rootProject.file(trimmed),
        project.file(trimmed),
        rootProject.file("../$trimmed"),
    ).firstOrNull { it.exists() } ?: rootProject.file(trimmed)
}

fun quoted(value: String): String = "\"${value.replace("\\", "\\\\").replace("\"", "\\\"")}\""

fun apiBase(default: String): String = quoted(resolveSetting("vpnApiBase", "VPN_API_BASE", default))

fun legalBase(default: String): String = quoted(resolveSetting("legalBaseUrl", "LEGAL_BASE_URL", default))

fun revenueCatApiKey(): String = quoted(resolveSetting("revenueCatApiKey", "REVENUECAT_API_KEY", ""))

fun paywallDismissible(): String =
    resolveSetting("paywallDismissible", "PAYWALL_DISMISSIBLE", "true")
        .equals("true", ignoreCase = true)
        .toString()

fun extractWebClientIdFromGoogleServices(jsonFile: File, expectedPackageName: String): String {
    if (!jsonFile.exists()) return ""
    return runCatching {
        val root = groovy.json.JsonSlurper().parse(jsonFile) as? Map<*, *> ?: return ""
        val clients = root["client"] as? List<*> ?: return ""
        val matchedClient = clients.firstOrNull { entry ->
            val map = entry as? Map<*, *> ?: return@firstOrNull false
            val clientInfo = map["client_info"] as? Map<*, *>
            val androidInfo = clientInfo?.get("android_client_info") as? Map<*, *>
            androidInfo?.get("package_name") == expectedPackageName
        } as? Map<*, *> ?: clients.firstOrNull() as? Map<*, *> ?: return ""

        fun findType3(list: Any?): String? {
            val entries = list as? List<*> ?: return null
            for (item in entries) {
                val map = item as? Map<*, *> ?: continue
                val type = (map["client_type"] as? Number)?.toInt()
                val id = (map["client_id"] as? String)?.trim()
                if (type == 3 && !id.isNullOrEmpty()) return id
            }
            return null
        }

        findType3(matchedClient["oauth_client"])
            ?: run {
                val services = matchedClient["services"] as? Map<*, *>
                val appInvite = services?.get("appinvite_service") as? Map<*, *>
                findType3(appInvite?.get("other_platform_oauth_client"))
            }
            ?: ""
    }.getOrDefault("")
}

fun resolveGoogleWebClientIdForFlavor(flavorName: String, expectedPackageName: String): String {
    val explicit = resolveSetting("googleWebClientId", "GOOGLE_WEB_CLIENT_ID", "")
    if (explicit.isNotBlank()) return explicit

    val fromBackendList = resolveSetting("googleClientIds", "GOOGLE_CLIENT_IDS", "")
        .split(',')
        .map { it.trim() }
        .firstOrNull { it.isNotEmpty() }
    if (!fromBackendList.isNullOrBlank()) return fromBackendList

    return extractWebClientIdFromGoogleServices(
        file("src/$flavorName/google-services.json"),
        expectedPackageName,
    )
}

fun googleWebClientId(flavorName: String, expectedPackageName: String): String =
    quoted(resolveGoogleWebClientIdForFlavor(flavorName, expectedPackageName))

// Keep this formula aligned with scripts/release-version.ts.
// v2.1.3 -> 2010399, v2.1.3-rc.2 -> 2010302. Stable (99) sorts above pre-releases
// (1..98) of the same triple, and the next patch sorts above both.
fun automaticAndroidVersionCode(versionName: String): Int {
    val match = Regex("""^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.]+))?$""").matchEntire(versionName)
        ?: throw GradleException(
            "versionName '$versionName' must look like 2.1.0 or 2.1.0-rc.1",
        )
    val major = match.groupValues[1].toInt()
    val minor = match.groupValues[2].toInt()
    val patch = match.groupValues[3].toInt()
    val pre = match.groupValues[4]
    val preCode = if (pre.isEmpty()) {
        99
    } else {
        val trailing = Regex("""(\d+)$""").find(pre)?.groupValues?.get(1)?.toInt() ?: 1
        if (trailing !in 1..98) {
            throw GradleException(
                "Pre-release '$versionName' must end with a number from 1 to 98",
            )
        }
        trailing
    }
    val code = major * 1_000_000 + minor * 10_000 + patch * 100 + preCode
    if (code <= 0 || code > 2_100_000_000) {
        throw GradleException("versionCode $code is outside the Play Store range")
    }
    return code
}

val releaseVersionName = resolveSetting("versionName", "APP_VERSION_NAME", "")
val releaseVersionCodeRaw = resolveSetting("versionCode", "APP_VERSION_CODE", "")
val resolvedVersionCode = when {
    releaseVersionCodeRaw.isNotBlank() -> releaseVersionCodeRaw.toIntOrNull()
        ?: throw GradleException("versionCode '$releaseVersionCodeRaw' is not an integer")
    releaseVersionName.isNotBlank() -> automaticAndroidVersionCode(releaseVersionName)
    else -> 6
}
val resolvedVersionName = releaseVersionName.ifBlank { "2.0.0" }

// Generate Signed Bundle passes the keystore chosen in the Android Studio dialog
// as android.injected.signing.* properties. .env / -P values still take priority.
val releaseKeystorePath = resolveSetting(
    "keystorePath",
    "KEYSTORE_PATH",
    "",
    "android.injected.signing.store.file",
)
val releaseKeystorePassword = resolveSetting(
    "keystorePassword",
    "KEYSTORE_PASSWORD",
    "",
    "android.injected.signing.store.password",
)
val releaseKeyAlias = resolveSetting(
    "keyAlias",
    "KEY_ALIAS",
    "",
    "android.injected.signing.key.alias",
)
val releaseKeyPassword = resolveSetting(
    "keyPassword",
    "KEY_PASSWORD",
    "",
    "android.injected.signing.key.password",
)
val releaseKeystoreFile = resolveKeystoreFile(releaseKeystorePath)
val hasReleaseSigning = releaseKeystoreFile != null &&
    releaseKeystoreFile.exists() &&
    releaseKeystorePassword.isNotBlank() &&
    releaseKeyAlias.isNotBlank() &&
    releaseKeyPassword.isNotBlank()

val rootDebugKeystore = rootProject.file("debug.keystore")

android {
    namespace = "dev.shuriko.vpn"
    compileSdk = 36

    defaultConfig {
        applicationId = "dev.shuriko.vpn"
        minSdk = 26
        targetSdk = 36
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        versionCode = resolvedVersionCode
        versionName = resolvedVersionName
        buildConfigField("String", "LEGAL_BASE_URL", legalBase("https://shuriko.cc"))
        buildConfigField("String", "REVENUECAT_API_KEY", revenueCatApiKey())
        buildConfigField("boolean", "PAYWALL_DISMISSIBLE", paywallDismissible())
    }

    signingConfigs {
        if (rootDebugKeystore.exists()) {
            create("debugConfig") {
                storeFile = rootDebugKeystore
                storePassword = "android"
                keyAlias = "androiddebugkey"
                keyPassword = "android"
            }
        }
        create("release") {
            if (hasReleaseSigning && releaseKeystoreFile != null) {
                storeFile = releaseKeystoreFile
                storePassword = releaseKeystorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
                enableV1Signing = true
                enableV2Signing = true
                enableV3Signing = true
                enableV4Signing = true
            }
        }
    }

    buildTypes {
        debug {
            if (rootDebugKeystore.exists()) {
                signingConfig = signingConfigs.getByName("debugConfig")
            }
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    // Compress native libraries in direct APKs. Android extracts the matching ABI at install.
    packaging {
        jniLibs {
            useLegacyPackaging = true
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests.all {
            it.useJUnitPlatform()
        }
    }

    flavorDimensions += "env"
    productFlavors {
        create("dev") {
            dimension = "env"
            applicationIdSuffix = ".dev"
            buildConfigField("boolean", "DEV", "true")
            buildConfigField("String", "API_BASE", apiBase("https://api.shuriko.cc"))
            buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", googleWebClientId("dev", "dev.shuriko.vpn.dev"))
        }
        create("prod") {
            dimension = "env"
            buildConfigField("boolean", "DEV", "false")
            buildConfigField("String", "API_BASE", apiBase("https://api.shuriko.cc"))
            buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", googleWebClientId("prod", "dev.shuriko.vpn"))
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(project(":core"))
    implementation(fileTree(mapOf("dir" to "libs", "include" to listOf("*.aar"))))
    val composeBom = platform("androidx.compose:compose-bom:2025.01.00")
    implementation(composeBom)
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.core:core-splashscreen:1.2.0")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-ktx:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.1")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    implementation("com.wireguard.android:tunnel:1.0.20260102")
    implementation("io.coil-kt:coil-compose:2.7.0")
    implementation("io.coil-kt:coil-svg:2.7.0")
    implementation("org.maplibre.gl:android-sdk-opengl:13.7.1")
    implementation("com.revenuecat.purchases:purchases:11.2.1")
    implementation("com.revenuecat.purchases:purchases-ui:11.2.1")
    implementation("com.google.firebase:firebase-analytics:22.1.2")
    implementation("com.google.firebase:firebase-crashlytics:19.4.1")
    implementation("com.google.firebase:firebase-appcheck-playintegrity:18.0.0")
    implementation("androidx.credentials:credentials:1.5.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    constraints {
        implementation("androidx.fragment:fragment:1.8.9") {
            because("play-services-basement transitively requests 1.1.0, which Google Play flags as outdated")
        }
    }
    testImplementation(kotlin("test"))
    testImplementation(kotlin("test-junit5"))
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}

tasks.matching { it.name == "assembleDebug" || it.name == "assembleDevDebug" }.configureEach {
    doLast {
        val devApk = listOf(
            layout.buildDirectory.file("outputs/apk/dev/debug/android-dev-debug.apk").get().asFile,
            layout.buildDirectory.file("outputs/apk/dev/debug/app-dev-debug.apk").get().asFile,
        ).firstOrNull { it.exists() }
        if (devApk != null) {
            val localTarget = layout.buildDirectory.file("outputs/apk/debug/app-debug.apk").get().asFile
            localTarget.parentFile.mkdirs()
            devApk.copyTo(localTarget, overwrite = true)

            val workspaceRoot = if (rootProject.projectDir.name == "clients") {
                rootProject.projectDir.parentFile
            } else {
                rootProject.projectDir
            }

            val standardAppApkTarget = File(workspaceRoot, "app/build/outputs/apk/debug/app-debug.apk")
            standardAppApkTarget.parentFile.mkdirs()
            devApk.copyTo(standardAppApkTarget, overwrite = true)

            val rootOutputTarget = File(workspaceRoot, ".build-outputs/app-debug.apk")
            rootOutputTarget.parentFile.mkdirs()
            devApk.copyTo(rootOutputTarget, overwrite = true)
        }
    }
}

val releaseArtifactTasks = setOf(
    "bundleRelease",
    "bundleDevRelease",
    "bundleProdRelease",
    "assembleRelease",
    "assembleDevRelease",
    "assembleProdRelease",
)

val prodReleaseArtifactTasks = setOf("bundleProdRelease", "assembleProdRelease", "installProdRelease")
val allowUnsignedRelease = providers.gradleProperty("allowUnsignedRelease").orNull?.equals("true", ignoreCase = true) == true
val resolvedRevenueCatKey = resolveSetting("revenueCatApiKey", "REVENUECAT_API_KEY", "")
val resolvedProdGoogleWebClientId = resolveGoogleWebClientIdForFlavor("prod", "dev.shuriko.vpn")

fun computeKeystoreSha1Hex(keystoreFile: File?, storePassword: String, alias: String): String? {
    if (keystoreFile == null || !keystoreFile.exists() || storePassword.isBlank() || alias.isBlank()) return null
    return runCatching {
        val ks = KeyStore.getInstance(KeyStore.getDefaultType())
        keystoreFile.inputStream().use { ks.load(it, storePassword.toCharArray()) }
        val cert = ks.getCertificate(alias) ?: return@runCatching null
        val digest = MessageDigest.getInstance("SHA-1").digest(cert.encoded)
        digest.joinToString("") { byte -> "%02x".format(byte) }
    }.getOrNull()
}

fun formatColonSha1(hex40: String): String =
    hex40.uppercase().chunked(2).joinToString(":")

fun runGoogleSignInProdPreflight(logger: Logger) {
    val gsFile = file("src/prod/google-services.json")
    val maskedWebId = if (resolvedProdGoogleWebClientId.length > 16) {
        "${resolvedProdGoogleWebClientId.take(12)}...${resolvedProdGoogleWebClientId.takeLast(12)}"
    } else {
        resolvedProdGoogleWebClientId.ifBlank { "<empty>" }
    }
    if (resolvedProdGoogleWebClientId.isBlank()) {
        logger.warn(
            "WARNING [GoogleSignIn]: GOOGLE_WEB_CLIENT_ID / GOOGLE_CLIENT_IDS is empty and " +
                "src/prod/google-services.json contains no client_type=3 Web OAuth client.",
        )
    }
    if (!gsFile.exists()) return
    runCatching {
        val root = groovy.json.JsonSlurper().parse(gsFile) as? Map<*, *> ?: return
        val projectInfo = root["project_info"] as? Map<*, *>
        val projectNumber = (projectInfo?.get("project_number") as? String)?.trim().orEmpty()
        val clients = root["client"] as? List<*> ?: emptyList<Any?>()
        val prodClient = clients.firstOrNull { entry ->
            val map = entry as? Map<*, *> ?: return@firstOrNull false
            val info = map["client_info"] as? Map<*, *>
            val androidInfo = info?.get("android_client_info") as? Map<*, *>
            androidInfo?.get("package_name") == "dev.shuriko.vpn"
        } as? Map<*, *>

        val oauthClients = (prodClient?.get("oauth_client") as? List<*>).orEmpty()
            .mapNotNull { it as? Map<*, *> }
        val androidCertHashes = oauthClients
            .filter { (it["client_type"] as? Number)?.toInt() == 1 }
            .mapNotNull { ((it["android_info"] as? Map<*, *>)?.get("certificate_hash") as? String)?.trim()?.lowercase() }
            .filter { it.isNotEmpty() }

        val keystoreSha1 = if (hasReleaseSigning) {
            computeKeystoreSha1Hex(releaseKeystoreFile, releaseKeystorePassword, releaseKeyAlias)
        } else {
            null
        }

        logger.lifecycle(
            "Google Sign-In preflight (prod): webClientId=$maskedWebId, projectNumber=${projectNumber.ifBlank { "<unknown>" }}, " +
                "registeredAndroidSha1s=${androidCertHashes.size}, keystoreSha1=${keystoreSha1?.let(::formatColonSha1) ?: "<unsigned>"}",
        )

        if (resolvedProdGoogleWebClientId.isNotBlank() && projectNumber.isNotBlank() &&
            !resolvedProdGoogleWebClientId.startsWith("$projectNumber-")
        ) {
            logger.warn(
                "WARNING [GoogleSignIn]: Resolved Web Client ID ($maskedWebId) does NOT start with Firebase project_number '$projectNumber-'. " +
                    "Sign in with Google requires the Web OAuth Client ID and Android OAuth Client (dev.shuriko.vpn + SHA-1) to live in the SAME Google Cloud project!",
            )
        }

        if (androidCertHashes.isEmpty()) {
            logger.warn(
                "WARNING [GoogleSignIn]: src/prod/google-services.json has NO Android OAuth client (client_type=1) for dev.shuriko.vpn. " +
                    "Add your signing SHA-1 in Firebase Console -> Project Settings -> Android app and re-download google-services.json.",
            )
        } else if (keystoreSha1 != null && keystoreSha1 !in androidCertHashes) {
            logger.warn(
                "WARNING [GoogleSignIn]: Active release keystore SHA-1 (${formatColonSha1(keystoreSha1)}) does NOT match any certificate_hash in src/prod/google-services.json " +
                    "(${androidCertHashes.joinToString(", ") { formatColonSha1(it) }}). " +
                    "If testing locally via installProdRelease, add THIS upload keystore SHA-1 to Firebase/Google Cloud Console (in addition to Play App Signing SHA-1) and re-download google-services.json!",
            )
        }
    }
}

tasks.matching { it.name in prodReleaseArtifactTasks }.configureEach {
    doFirst {
        runGoogleSignInProdPreflight(logger)
        if (!allowUnsignedRelease) {
            val errors = buildList {
                if (!hasReleaseSigning) {
                    add("Release signing keystore/credentials are missing (KEYSTORE_PATH, KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD).")
                }
                if (resolvedRevenueCatKey.isBlank()) {
                    add("REVENUECAT_API_KEY is empty (Google Play Billing would be disabled in production).")
                }
                if (!file("src/prod/google-services.json").exists()) {
                    add("clients/android/src/prod/google-services.json is missing (Firebase App Check Play Integrity would be disabled).")
                }
            }
            if (errors.isNotEmpty()) {
                throw GradleException(
                    "Refusing to build production release '$name' due to missing release configuration:\n" +
                        errors.joinToString("\n") { "  - $it" } +
                        "\nPass -PallowUnsignedRelease=true only for local R8 dry-run builds.",
                )
            }
        }
    }
}

tasks.matching { it.name in releaseArtifactTasks }.configureEach {
    doLast {
        if (!hasReleaseSigning) {
            val missingVars = buildList {
                if (releaseKeystorePath.isBlank()) {
                    add("KEYSTORE_PATH (or -PkeystorePath)")
                } else if (releaseKeystoreFile?.exists() != true) {
                    add("KEYSTORE_PATH file not found at '${releaseKeystoreFile?.path ?: releaseKeystorePath}'")
                }
                if (releaseKeystorePassword.isBlank()) add("KEYSTORE_PASSWORD (or -PkeystorePassword)")
                if (releaseKeyAlias.isBlank()) add("KEY_ALIAS (or -PkeyAlias)")
                if (releaseKeyPassword.isBlank()) add("KEY_PASSWORD (or -PkeyPassword)")
            }
            logger.warn(
                """
                |
                |╔══════════════════════════════════════════════════════════════════════════════╗
                |║  ⚠️  HUGE WARNING: UNSIGNED ANDROID RELEASE BUILD (${name.padEnd(23)}) ║
                |╠══════════════════════════════════════════════════════════════════════════════╣
                |║  Release signing credentials are NOT fully configured or keystore is missing ║
                |║  Missing / Invalid:                                                          ║
                |${missingVars.joinToString("\n") { "║    • ${it.padEnd(71)} ║" }}
                |║                                                                              ║
                |║  The generated release APK / AAB is UNSIGNED and CANNOT be uploaded to       ║
                |║  Google Play Console or installed on devices without manual signing.         ║
                |╚══════════════════════════════════════════════════════════════════════════════╝
                |""".trimMargin(),
            )
        }
    }
}

