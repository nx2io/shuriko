package dev.shuriko.vpn.desktop.core.platform

import java.util.UUID
import java.util.prefs.Preferences
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopPreferencesStoreTest {

    @Test
    fun jvmPreferencesStoreReadsWritesAndRemovesTypedValuesInIsolatedNode() {
        val nodeName = "dev/shuriko/vpn/desktop-test-${UUID.randomUUID()}"
        val node = Preferences.userRoot().node(nodeName)
        try {
            val store = JvmPreferencesStore(node)
            assertNull(store.getString("missing"))
            assertEquals("fallback", store.getString("missing", "fallback"))
            assertFalse(store.getBoolean("boolKey", false))
            assertEquals(42L, store.getLong("longKey", 42L))

            store.putString("strKey", "hello")
            store.putBoolean("boolKey", true)
            store.putLong("longKey", 9_876_543_210L)

            assertEquals("hello", store.getString("strKey"))
            assertTrue(store.getBoolean("boolKey", false))
            assertEquals(9_876_543_210L, store.getLong("longKey", 0L))

            store.remove("strKey")
            assertNull(store.getString("strKey"))
            assertEquals("dev/shuriko/vpn/desktop", JvmPreferencesStore.DEFAULT_NODE_PATH)
        } finally {
            runCatching { node.removeNode() }
        }
    }
}
