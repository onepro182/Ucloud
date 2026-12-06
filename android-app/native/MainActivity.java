package app.ucloud.mobile;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(ShareTargetPlugin.class);
    registerPlugin(UcloudSyncPlugin.class);
    registerPlugin(ApkInstallPlugin.class);
    registerPlugin(UcloudMediaPlugin.class);
    super.onCreate(savedInstanceState);
    handleShare(getIntent());
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    handleShare(intent);
  }

  private void handleShare(Intent intent) {
    if (intent == null) return;
    String action = intent.getAction();
    if (action == null) return;
    ArrayList<Uri> uris = new ArrayList<>();
    if (Intent.ACTION_SEND.equals(action)) {
      Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
      if (u != null) uris.add(u);
    } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
      ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
      if (list != null) uris.addAll(list);
    } else {
      return;
    }
    if (!uris.isEmpty()) {
      synchronized (ShareTargetPlugin.pending) {
        ShareTargetPlugin.pending.addAll(uris);
      }
    }
  }
}
