package kotlinx.coroutines.test.internal;

import kotlin.coroutines.CoroutineContext;
import kotlinx.coroutines.Dispatchers;
import kotlinx.coroutines.MainCoroutineDispatcher;
import kotlinx.coroutines.internal.MainDispatcherFactory;
import java.util.List;

public final class TestMainDispatcherFactory implements MainDispatcherFactory {
    @Override
    public int getLoadPriority() {
        return Integer.MAX_VALUE;
    }

    @Override
    public String hintOnError() {
        return null;
    }

    @Override
    public MainCoroutineDispatcher createDispatcher(List<? extends MainDispatcherFactory> allFactories) {
        return ImmediateTestMainDispatcher.INSTANCE;
    }

    private static final class ImmediateTestMainDispatcher extends MainCoroutineDispatcher {
        static final ImmediateTestMainDispatcher INSTANCE = new ImmediateTestMainDispatcher();

        @Override
        public MainCoroutineDispatcher getImmediate() {
            return this;
        }

        @Override
        public void dispatch(CoroutineContext context, Runnable block) {
            Dispatchers.getUnconfined().dispatch(context, block);
        }

        @Override
        public boolean isDispatchNeeded(CoroutineContext context) {
            return false;
        }
    }
}
