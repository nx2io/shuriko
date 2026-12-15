# Preserve source file names and line numbers for symbolicated crash stack traces
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Keep AndroidX EdgeToEdge helpers un-obfuscated so Play Console recognizes them as
# official AndroidX backward-compatibility shims rather than direct deprecated API calls
-keep class androidx.activity.EdgeToEdge* { *; }

# WireGuard Android Tunnel & GoBackend JNI bridge
# Native libwg-go.so invokes methods across JNI on GoBackend, Tunnel, and InetNetwork/Config classes
-keep class com.wireguard.** { *; }
-dontwarn com.wireguard.**
-keep class dev.shuriko.vpn.core.tunnel.WgTunnel { *; }
-keep class dev.shuriko.vpn.core.tunnel.ShurikoVpnService { *; }
-keep class dev.shuriko.vpn.core.tunnel.WireGuardGoBridge { *; }
-keep class dev.shuriko.vpn.core.tunnel.ShurikoVpnMonitorService { *; }

# Shared Kotlin/JVM core (:core) blind-token cryptography, protocol policy & WireGuard helpers
-keep class dev.shuriko.vpn.token.** { *; }
-keep class dev.shuriko.vpn.connect.** { *; }
-keep class dev.shuriko.vpn.protocol.** { *; }

# Clean Pure Go multi-protocol engine (gomobile AAR when bundled)
-keep class dev.shuriko.vpn.engine.** { *; }
-dontwarn dev.shuriko.vpn.engine.**
-keep class go.** { *; }
-dontwarn go.**
-keep class dev.shuriko.vpn.core.tunnel.ShurikoEngineBridge { *; }

# RevenueCat & Google Play Billing Client
-keep class com.revenuecat.purchases.** { *; }
-dontwarn com.revenuecat.purchases.**
-keep class com.android.vending.billing.** { *; }
-keep class com.android.billingclient.api.** { *; }

# Firebase App Check & Play Integrity
-keep class com.google.firebase.** { *; }
-dontwarn com.google.firebase.**

# Jetpack Credential Manager & Google Identity Services (Sign in with Google)
-keep class androidx.credentials.** { *; }
-keep class androidx.credentials.playservices.** { *; }
-keepclassmembers class * extends androidx.credentials.CredentialOption {
    <init>(...);
}
-keep class com.google.android.libraries.identity.googleid.** { *; }
-keep class com.google.android.gms.auth.api.identity.** { *; }
-keep class com.google.android.gms.auth.api.signin.** { *; }
-dontwarn androidx.credentials.**

# MapLibre Native Android SDK & GeoJSON JNI bridge
-keep class org.maplibre.** { *; }
-dontwarn org.maplibre.**

# Kotlin coroutines & stdlib annotations
-dontwarn kotlinx.coroutines.**
-dontwarn com.google.errorprone.annotations.**
-dontwarn org.codehaus.mojo.animal_sniffer.**
-dontwarn javax.annotation.**
