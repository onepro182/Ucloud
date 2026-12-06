package app.ucloud.mobile;

import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import org.json.JSONArray;

// Receives files shared to Ucloud from other apps (Android share sheet).
// MainActivity collects the shared content URIs; the web layer polls getPending()
// and each item is copied to the cache dir so FileTransfer can upload it.
@CapacitorPlugin(name = "ShareTarget")
public class ShareTargetPlugin extends Plugin {
  static final ArrayList<Uri> pending = new ArrayList<>();

  @PluginMethod
  public void getPending(PluginCall call) {
    ArrayList<Uri> copy;
    synchronized (pending) {
      copy = new ArrayList<>(pending);
      pending.clear();
    }
    JSONArray files = new JSONArray();
    for (Uri u : copy) {
      try {
        String name = displayName(u);
        if (name == null) {
          String ext = ".bin";
          String mime = getContext().getContentResolver().getType(u);
          if (mime != null && mime.contains("/")) {
            ext = "." + mime.substring(mime.indexOf('/') + 1).replace("jpeg", "jpg").replace("quicktime", "mov");
          }
          name = "partage-" + System.currentTimeMillis() + ext;
        }
        File f = new File(getContext().getCacheDir(), System.currentTimeMillis() + "-" + name);
        InputStream in = getContext().getContentResolver().openInputStream(u);
        FileOutputStream fos = new FileOutputStream(f);
        byte[] buf = new byte[65536];
        int r;
        while ((r = in.read(buf)) != -1) fos.write(buf, 0, r);
        fos.close();
        in.close();
        JSObject o = new JSObject();
        o.put("path", "file://" + f.getAbsolutePath());
        o.put("name", name);
        files.put(o);
      } catch (Exception ignored) { }
    }
    JSObject ret = new JSObject();
    ret.put("files", files);
    call.resolve(ret);
  }

  private String displayName(Uri u) {
    try {
      Cursor c = getContext().getContentResolver().query(u, null, null, null, null);
      if (c != null) {
        int i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
        String n = null;
        if (i >= 0 && c.moveToFirst()) n = c.getString(i);
        c.close();
        return n;
      }
    } catch (Exception ignored) { }
    return null;
  }
}
