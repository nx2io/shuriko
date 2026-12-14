package android.util;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

public final class Log {
    public static final int VERBOSE = 2;
    public static final int DEBUG = 3;
    public static final int INFO = 4;
    public static final int WARN = 5;
    public static final int ERROR = 6;
    public static final int ASSERT = 7;

    public static final class Entry {
        public final int priority;
        public final String tag;
        public final String msg;

        public Entry(int priority, String tag, String msg) {
            this.priority = priority;
            this.tag = tag;
            this.msg = msg;
        }
    }

    private static final CopyOnWriteArrayList<Entry> RECORDED = new CopyOnWriteArrayList<>();
    private static volatile boolean recordingEnabled = false;

    private Log() {}

    public static void startRecording() {
        RECORDED.clear();
        recordingEnabled = true;
    }

    public static void stopRecording() {
        recordingEnabled = false;
        RECORDED.clear();
    }

    public static List<Entry> recordedEntries() {
        return new ArrayList<>(RECORDED);
    }

    private static void record(int priority, String tag, String msg) {
        if (recordingEnabled) {
            RECORDED.add(new Entry(priority, tag, msg));
        }
    }

    public static int v(String tag, String msg) { record(VERBOSE, tag, msg); return 0; }
    public static int v(String tag, String msg, Throwable tr) { record(VERBOSE, tag, msg); return 0; }
    public static int d(String tag, String msg) { record(DEBUG, tag, msg); return 0; }
    public static int d(String tag, String msg, Throwable tr) { record(DEBUG, tag, msg); return 0; }
    public static int i(String tag, String msg) { record(INFO, tag, msg); return 0; }
    public static int i(String tag, String msg, Throwable tr) { record(INFO, tag, msg); return 0; }
    public static int w(String tag, String msg) { record(WARN, tag, msg); return 0; }
    public static int w(String tag, String msg, Throwable tr) { record(WARN, tag, msg); return 0; }
    public static int w(String tag, Throwable tr) { record(WARN, tag, tr != null ? tr.getMessage() : ""); return 0; }
    public static int e(String tag, String msg) { record(ERROR, tag, msg); return 0; }
    public static int e(String tag, String msg, Throwable tr) { record(ERROR, tag, msg); return 0; }
    public static int wtf(String tag, String msg) { record(ASSERT, tag, msg); return 0; }
    public static int wtf(String tag, Throwable tr) { record(ASSERT, tag, tr != null ? tr.getMessage() : ""); return 0; }
    public static int wtf(String tag, String msg, Throwable tr) { record(ASSERT, tag, msg); return 0; }
    public static boolean isLoggable(String tag, int level) { return false; }
    public static int println(int priority, String tag, String msg) { record(priority, tag, msg); return 0; }
}
