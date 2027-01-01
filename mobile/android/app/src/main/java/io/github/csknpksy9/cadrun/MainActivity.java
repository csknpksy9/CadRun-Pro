package io.github.csknpksy9.cadrun;

import android.os.Bundle;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    private static long ended = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(FilesPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // A device short of memory may end the page, above all while another window is in front. The program then starts its page
        // anew instead of closing; the page offers what was not saved, and opens the files chosen meanwhile.
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                long now = System.currentTimeMillis(), before = ended;
                ended = now;
                if (now - before < 20000) return false; // it can not even start
                recreate();
                return true;
            }
        });
    }
}
