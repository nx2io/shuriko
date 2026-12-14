package android.os;

public final class SystemClock {
    private static volatile long testElapsedRealtimeMs = 10_000L;

    private SystemClock() {}

    public static void setTestElapsedRealtimeMs(long value) {
        testElapsedRealtimeMs = value;
    }

    public static long elapsedRealtime() {
        return testElapsedRealtimeMs;
    }

    public static long uptimeMillis() {
        return testElapsedRealtimeMs;
    }

    public static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
    }
}
