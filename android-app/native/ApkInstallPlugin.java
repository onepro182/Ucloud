package app.ucloud.mobile;

import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

// Opens the Android package installer for a downloaded APK (in-app update).
@CapacitorPlugin(name = "ApkInstall")
public class ApkInstallPlugin extends Plugin {
  @PluginMethod
  public void install(PluginCall call) {
    String path = call.getString("path");
    if (path == null) { call.reject("path required"); return; }
    if (path.startsWith("file://")) path = path.substring(7);
    File f = new File(path);
    if (!f.exists()) { call.reject("fichier introuvable"); return; }
    try {
      Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
      Intent i = new Intent(Intent.ACTION_VIEW);
      i.setDataAndType(uri, "application/vnd.android.package-archive");
      i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
      getContext().startActivity(i);
      call.resolve();
    } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
  }
}
