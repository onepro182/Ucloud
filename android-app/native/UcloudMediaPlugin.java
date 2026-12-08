package app.ucloud.mobile;

import android.Manifest;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import androidx.core.content.ContextCompat;
import java.util.HashMap;
import java.util.Map;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

// Lists photos/videos from the Android MediaStore (the community Media plugin
// never implemented getMedias on Android, it just rejects "not implemented").
@CapacitorPlugin(
    name = "UcloudMedia",
    permissions = {
        @Permission(strings = { Manifest.permission.READ_EXTERNAL_STORAGE }, alias = "storageLegacy"),
        @Permission(strings = { Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO }, alias = "storage33")
    }
)
public class UcloudMediaPlugin extends Plugin {

  private boolean granted() {
    if (Build.VERSION.SDK_INT >= 33) {
      return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_MEDIA_IMAGES) == PackageManager.PERMISSION_GRANTED;
    }
    return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
  }

  @PluginMethod
  public void listMedia(PluginCall call) {
    if (!granted()) { requestAllPermissions(call, "permDone"); return; }
    doList(call);
  }

  @PermissionCallback
  private void permDone(PluginCall call) {
    if (!granted()) { call.reject("permission photos/videos refusee"); return; }
    doList(call);
  }

  @PluginMethod
  public void listBuckets(PluginCall call) {
    if (!granted()) { requestAllPermissions(call, "permDoneBuckets"); return; }
    doBuckets(call);
  }

  @PermissionCallback
  private void permDoneBuckets(PluginCall call) {
    if (!granted()) { call.reject("permission photos/videos refusee"); return; }
    doBuckets(call);
  }

  private void doBuckets(PluginCall call) {
    try {
      Uri uri = MediaStore.Files.getContentUri("external");
      String[] proj = new String[] { MediaStore.MediaColumns.BUCKET_DISPLAY_NAME };
      String sel = "(" + MediaStore.Files.FileColumns.MEDIA_TYPE + " IN (?,?,?) OR (" + MediaStore.Files.FileColumns.MEDIA_TYPE + " = ? AND (" + MediaStore.MediaColumns.DATA + " LIKE '%/Download/%' OR " + MediaStore.MediaColumns.DATA + " LIKE '%/Documents/%')))";
      String[] args = new String[] {
        String.valueOf(MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE),
        String.valueOf(MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO),
        String.valueOf(MediaStore.Files.FileColumns.MEDIA_TYPE_DOCUMENT),
        String.valueOf(MediaStore.Files.FileColumns.MEDIA_TYPE_NONE)
      };
      Cursor c = getContext().getContentResolver().query(uri, proj, sel, args, null);
      HashMap<String, Integer> counts = new HashMap<>();
      if (c != null) {
        while (c.moveToNext()) {
          String b = c.getString(0); if (b == null || b.length() == 0) b = "Autres";
          counts.put(b, counts.containsKey(b) ? counts.get(b) + 1 : 1);
        }
        c.close();
      }
      JSArray out = new JSArray();
      for (Map.Entry<String, Integer> e : counts.entrySet()) {
        JSObject o = new JSObject(); o.put("bucket", e.getKey()); o.put("count", e.getValue()); out.put(o);
      }
      JSObject r = new JSObject(); r.put("buckets", out);
      call.resolve(r);
    } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
  }

  // Deletes media the user picked (already backed up): one system confirmation for the whole batch.
  private androidx.activity.result.ActivityResultLauncher<androidx.activity.result.IntentSenderRequest> deleteLauncher;
  private PluginCall pendingDeleteCall;

  @Override
  public void load() {
    deleteLauncher = getBridge().registerForActivityResult(
      new androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult(),
      result -> {
        PluginCall c = pendingDeleteCall;
        pendingDeleteCall = null;
        if (c != null) {
          c.resolve(new JSObject().put("deleted", result.getResultCode() == android.app.Activity.RESULT_OK ? 1 : 0));
        }
      }
    );
  }

  // Saves a downloaded file into the phone gallery (images/videos) or Downloads (documents).
  @PluginMethod
  public void saveToGallery(PluginCall call) {
    try {
      String path = call.getString("path");
      String name = call.getString("name", "fichier");
      String mime = call.getString("mime", "application/octet-stream");
      android.content.ContentValues v = new android.content.ContentValues();
      v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
      v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
      android.net.Uri collection;
      if (mime.startsWith("image/")) collection = MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
      else if (mime.startsWith("video/")) collection = MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
      else if (Build.VERSION.SDK_INT >= 29) collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
      else collection = MediaStore.Files.getContentUri("external");
      android.content.ContentResolver cr = getContext().getContentResolver();
      android.net.Uri item = cr.insert(collection, v);
      if (item == null) { call.reject("insert impossible"); return; }
      java.io.InputStream in = new java.io.FileInputStream(path);
      java.io.OutputStream o = cr.openOutputStream(item);
      byte[] buf = new byte[65536]; int n;
      while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
      in.close(); o.close();
      call.resolve(new JSObject().put("ok", true));
    } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
  }

  // Android 11+: documents outside media collections need all-files access (sideloaded app, Play rules don't apply).
  @PluginMethod
  public void hasAllFilesAccess(PluginCall call) {
    call.resolve(new JSObject().put("granted", Build.VERSION.SDK_INT < 30 || android.os.Environment.isExternalStorageManager()));
  }

  @PluginMethod
  public void requestAllFilesAccess(PluginCall call) {
    try {
      if (Build.VERSION.SDK_INT >= 30 && !android.os.Environment.isExternalStorageManager()) {
        android.content.Intent i = new android.content.Intent(android.provider.Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
        getActivity().startActivity(i);
      }
      call.resolve(new JSObject().put("granted", Build.VERSION.SDK_INT < 30 || android.os.Environment.isExternalStorageManager()));
    } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
  }

  @PluginMethod
  public void deleteMedia(PluginCall call) {
    try {
      com.getcapacitor.JSArray uris = call.getArray("uris");
      if (uris == null || uris.length() == 0) { call.resolve(new JSObject().put("deleted", 0)); return; }
      if (pendingDeleteCall != null) { call.reject("delete already in progress"); return; }
      java.util.ArrayList<Uri> list = new java.util.ArrayList<>();
      for (int i = 0; i < uris.length(); i++) list.add(Uri.parse(uris.getString(i)));
      android.app.PendingIntent pi = MediaStore.createDeleteRequest(getContext().getContentResolver(), list);
      pendingDeleteCall = call;
      deleteLauncher.launch(new androidx.activity.result.IntentSenderRequest.Builder(pi.getIntentSender()).build());
    } catch (Exception e) { pendingDeleteCall = null; call.reject(String.valueOf(e.getMessage()), e); }
  }

  @PluginMethod
  public void shareFiles(PluginCall call) {
    try {
      JSArray items = call.getArray("items");
      java.util.ArrayList<Uri> uris = new java.util.ArrayList<>();
      if (items != null) {
        for (int i = 0; i < items.length(); i++) {
          org.json.JSONObject o = items.getJSONObject(i);
          String u = o.optString("uri", "");
          String path = o.optString("path", "");
          if (u.length() > 0) uris.add(Uri.parse(u));
          else if (path.length() > 0) uris.add(androidx.core.content.FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", new java.io.File(path)));
        }
      }
      if (uris.isEmpty()) { call.reject("rien a partager"); return; }
      android.content.Intent it = new android.content.Intent(uris.size() == 1 ? android.content.Intent.ACTION_SEND : android.content.Intent.ACTION_SEND_MULTIPLE);
      it.setType("*/*");
      if (uris.size() == 1) it.putExtra(android.content.Intent.EXTRA_STREAM, uris.get(0));
      else it.putParcelableArrayListExtra(android.content.Intent.EXTRA_STREAM, uris);
      it.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
      getActivity().startActivity(android.content.Intent.createChooser(it, "Partager"));
      call.resolve();
    } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
  }

  private void doList(PluginCall call) {
    try {
      int limit = call.getInt("limit", 5000);
      JSArray out = new JSArray();
      Uri uri = MediaStore.Files.getContentUri("external");
      String[] proj = new String[] {
        MediaStore.MediaColumns._ID,
        MediaStore.MediaColumns.DATA,
        MediaStore.MediaColumns.DISPLAY_NAME,
        MediaStore.MediaColumns.DATE_TAKEN,
        MediaStore.MediaColumns.DATE_MODIFIED,
        MediaStore.MediaColumns.MIME_TYPE,
        MediaStore.MediaColumns.BUCKET_DISPLAY_NAME,
        MediaStore.MediaColumns.SIZE
      };
      String sel = "(" + MediaStore.Files.FileColumns.MEDIA_TYPE + " IN (?,?,?) OR (" + MediaStore.Files.FileColumns.MEDIA_TYPE + " = ? AND (" + MediaStore.MediaColumns.DATA + " LIKE '%/Download/%' OR " + MediaStore.MediaColumns.DATA + " LIKE '%/Documents/%')))";
      String[] args = new String[] {
        String.valueOf(MediaStore.Files.FileColumns.MEDIA_TYPE_IMAGE),
        String.valueOf(MediaStore.Files.FileColumns.MEDIA_TYPE_VIDEO),
        String.valueOf(MediaStore.Files.FileColumns.MEDIA_TYPE_DOCUMENT),
        String.valueOf(MediaStore.Files.FileColumns.MEDIA_TYPE_NONE)
      };
      Cursor c = getContext().getContentResolver().query(uri, proj, sel, args, MediaStore.MediaColumns.DATE_ADDED + " DESC");
      if (c != null) {
        while (c.moveToNext() && out.length() < limit) {
          String p = c.getString(1);
          if (p == null || p.length() == 0) continue;
          long taken = c.getLong(3); if (taken == 0) taken = c.getLong(4) * 1000;
          JSObject o = new JSObject();
          o.put("path", p);
          o.put("uri", android.content.ContentUris.withAppendedId(uri, c.getLong(0)).toString());
          o.put("name", c.getString(2));
          o.put("taken", taken);
          o.put("mime", c.getString(5));
          o.put("bucket", c.getString(6));
          o.put("size", c.getLong(7));
          out.put(o);
        }
        c.close();
      }
      JSObject r = new JSObject();
      r.put("medias", out);
      call.resolve(r);
    } catch (Exception e) { call.reject(String.valueOf(e.getMessage()), e); }
  }
}
