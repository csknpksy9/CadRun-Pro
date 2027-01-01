package io.github.csknpksy9.cadrun;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Files chosen in the window of the system, and files opened with CADRUN in another program. They are copied into the cache of the
 * program before the page hears of them, so it makes no difference where they came from, and a device that was short of memory and
 * ended the page while its user was choosing still gets them: the page that follows asks with `waiting`.
 */
@CapacitorPlugin(name = "Files")
public class FilesPlugin extends Plugin {

    private static final List<JSObject> READY = new ArrayList<>();
    private static final ExecutorService WORK = Executors.newSingleThreadExecutor();
    private static boolean cleared = false;
    private static int count = 0;
    private PluginCall asked; // by the page that is there now

    @Override
    public void load() {
        if (!cleared) { // what was opened the last time
            cleared = true;
            WORK.execute(() -> delete(folder()));
        }
        handleOnNewIntent(getActivity().getIntent());
    }

    @PluginMethod
    public void pick(PluginCall call) {
        asked = call;
        boolean pictures = Boolean.TRUE.equals(call.getBoolean("pictures", false));
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(pictures ? "image/*" : "*/*") // endings such as .step are unknown to the system: everything can be chosen
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, Boolean.TRUE.equals(call.getBoolean("many", false)));
        try {
            startActivityForResult(call, intent, "picked");
        } catch (ActivityNotFoundException e) {
            try {
                startActivityForResult(call, intent.setAction(Intent.ACTION_GET_CONTENT), "picked");
            } catch (ActivityNotFoundException none) {
                call.reject("Bu cihazda dosya seçme penceresi yok");
            }
        }
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        List<Uri> chosen = result.getResultCode() == Activity.RESULT_OK ? from(result.getData()) : new ArrayList<>();
        WORK.execute(() -> {
            JSArray files = new JSArray();
            for (Uri uri : chosen) files.put(copied(uri));
            if (call != null && call == asked) call.resolve(new JSObject().put("files", files));
            else tell(files); // the page that asked is gone, and the call is one that Capacitor made up for it
        });
    }

    /** Files that came without being asked for. They are handed out once. */
    @PluginMethod
    public void waiting(PluginCall call) {
        WORK.execute(() -> {
            JSArray files = new JSArray();
            for (JSObject f : READY) files.put(f);
            READY.clear();
            call.resolve(new JSObject().put("files", files));
        });
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        String what = intent == null ? null : intent.getAction();
        boolean again = intent != null && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (what == null || again || !(what.equals(Intent.ACTION_VIEW) || what.equals(Intent.ACTION_SEND) || what.equals(Intent.ACTION_SEND_MULTIPLE))) return;
        List<Uri> given = from(intent);
        intent.setAction(Intent.ACTION_MAIN); // not a second time when the system makes the window anew
        WORK.execute(() -> {
            JSArray files = new JSArray();
            for (Uri uri : given) files.put(copied(uri));
            tell(files);
        });
    }

    private void tell(JSArray files) {
        for (int i = 0; i < files.length(); i++) READY.add((JSObject) files.opt(i));
        if (files.length() > 0) notifyListeners("came", new JSObject());
    }

    private static List<Uri> from(Intent intent) {
        List<Uri> out = new ArrayList<>();
        if (intent == null) return out;
        ClipData clip = intent.getClipData();
        if (clip != null) for (int i = 0; i < clip.getItemCount(); i++) add(out, clip.getItemAt(i).getUri());
        add(out, intent.getData());
        return out;
    }

    private static void add(List<Uri> out, Uri uri) {
        // only files that another program hands over: a path could point at what belongs to this program
        if (uri != null && "content".equals(uri.getScheme()) && !out.contains(uri)) out.add(uri);
    }

    private File folder() {
        return new File(getContext().getCacheDir(), "opened");
    }

    private JSObject copied(Uri uri) {
        String name = nameOf(uri);
        File to = new File(new File(folder(), String.valueOf(System.currentTimeMillis()) + "-" + count++), name);
        JSObject out = new JSObject().put("name", name);
        to.getParentFile().mkdirs();
        try (InputStream in = getContext().getContentResolver().openInputStream(uri); OutputStream file = new FileOutputStream(to)) {
            byte[] part = new byte[1 << 16];
            for (int n; (n = in.read(part)) > 0; ) file.write(part, 0, n);
        } catch (Exception e) {
            return out.put("error", String.valueOf(e.getMessage()));
        }
        return out.put("path", to.getAbsolutePath());
    }

    private String nameOf(Uri uri) {
        String name = null;
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) name = c.getString(0);
        } catch (Exception e) {
            // then the name is in the address
        }
        if (name == null || name.isEmpty()) name = uri.getLastPathSegment();
        name = name == null ? "" : name.substring(name.lastIndexOf('/') + 1).replaceAll("[\\p{Cntrl}:*?\"<>|\\\\]", "_");
        return name.isEmpty() || name.equals(".") || name.equals("..") ? "dosya" : name;
    }

    private static void delete(File f) {
        File[] inside = f.listFiles();
        if (inside != null) for (File g : inside) delete(g);
        f.delete();
    }
}
