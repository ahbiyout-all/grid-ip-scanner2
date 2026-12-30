package com.gridipscanner2.app;

import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int MAX_REPORT_FILE_BYTES = 50 * 1024 * 1024;
    private static final Set<String> ALLOWED_EXTENSIONS = new HashSet<>(Arrays.asList(
        ".pdf", ".xlsx", ".csv", ".json", ".md", ".html", ".txt"
    ));

    private MobileEngineServer mobileEngine;

    private String sanitizeDownloadFilename(String rawFilename) {
        String name = rawFilename == null ? "" : rawFilename;
        int slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
        if (slash >= 0) {
            name = name.substring(slash + 1);
        }
        name = name.replaceAll("[\\x00-\\x1F\\x7F<>:\"|?*]", "_").replaceAll("^\\.+", "").trim();
        if (name.length() > 140) {
            name = name.substring(0, 140);
        }
        if (name.isEmpty()) {
            name = "GridIPScanner2_Report.txt";
        }
        int dot = name.lastIndexOf('.');
        String ext = dot >= 0 ? name.substring(dot).toLowerCase(Locale.ROOT) : "";
        if (!ALLOWED_EXTENSIONS.contains(ext)) {
            name = name + ".txt";
        }
        return name;
    }

    private String resolveMimeType(String filename, String providedMime) {
        String lower = filename.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".pdf")) return "application/pdf";
        if (lower.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        if (lower.endsWith(".csv")) return "text/csv";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".md")) return "text/markdown";
        if (lower.endsWith(".html")) return "text/html";
        if (providedMime != null && !providedMime.trim().isEmpty()) {
            int semi = providedMime.indexOf(';');
            return (semi >= 0 ? providedMime.substring(0, semi) : providedMime).trim();
        }
        return "application/octet-stream";
    }

    private String saveBytesToDownloads(String rawFilename, String mimeType, byte[] bytes) {
        JSONObject result = new JSONObject();
        try {
            if (bytes == null || bytes.length == 0) {
                result.put("success", false);
                result.put("error", "Empty file payload");
                return result.toString();
            }
            if (bytes.length > MAX_REPORT_FILE_BYTES) {
                result.put("success", false);
                result.put("error", "File size exceeds 50MB limit");
                return result.toString();
            }

            final String safeName = sanitizeDownloadFilename(rawFilename);
            final String resolvedMime = resolveMimeType(safeName, mimeType);
            String savedLocation;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                values.put(MediaStore.Downloads.MIME_TYPE, resolvedMime);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/GridIPScanner2");
                values.put(MediaStore.Downloads.IS_PENDING, 1);

                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    throw new IllegalStateException("MediaStore failed to create download entry");
                }
                try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                    if (os == null) {
                        throw new IllegalStateException("Failed to open output stream for download");
                    }
                    os.write(bytes);
                    os.flush();
                }
                ContentValues finished = new ContentValues();
                finished.put(MediaStore.Downloads.IS_PENDING, 0);
                getContentResolver().update(uri, finished, null, null);
                savedLocation = "Download/GridIPScanner2/" + safeName;
            } else {
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) {
                    dir = getFilesDir();
                }
                File targetDir = new File(dir, "GridIPScanner2");
                if (!targetDir.exists()) {
                    targetDir.mkdirs();
                }
                File outFile = new File(targetDir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }
                savedLocation = outFile.getAbsolutePath();
            }

            runOnUiThread(() -> Toast.makeText(
                MainActivity.this,
                "파일 저장 완료: " + safeName,
                Toast.LENGTH_SHORT
            ).show());

            result.put("success", true);
            result.put("filename", safeName);
            result.put("location", savedLocation);
            return result.toString();
        } catch (Exception e) {
            try {
                result.put("success", false);
                result.put("error", e.getMessage() != null ? e.getMessage() : "File save failed");
            } catch (Exception ignored) {
            }
            return result.toString();
        }
    }

    private String saveBase64Payload(String filename, String mimeType, String base64Data) {
        try {
            String raw = base64Data == null ? "" : base64Data.trim();
            if (raw.startsWith("data:")) {
                int comma = raw.indexOf(',');
                if (comma >= 0) {
                    raw = raw.substring(comma + 1);
                }
            }
            byte[] decoded = Base64.decode(raw, Base64.DEFAULT);
            return saveBytesToDownloads(filename, mimeType, decoded);
        } catch (Exception e) {
            JSONObject err = new JSONObject();
            try {
                err.put("success", false);
                err.put("error", e.getMessage() != null ? e.getMessage() : "Invalid base64 payload");
            } catch (Exception ignored) {
            }
            return err.toString();
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        mobileEngine = new MobileEngineServer(this);
        mobileEngine.start();
        super.onCreate(savedInstanceState);

        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                WebView webView = getBridge().getWebView();
                WebSettings settings = webView.getSettings();
                settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
                webView.addJavascriptInterface(new Object() {
                    @JavascriptInterface
                    public String getApiBaseUrl() {
                        return mobileEngine != null ? mobileEngine.getBaseUrl() : "http://127.0.0.1:3031";
                    }
                }, "AndroidScanBridge");

                webView.addJavascriptInterface(new Object() {
                    @JavascriptInterface
                    public String saveBase64File(String filename, String mimeType, String base64Data) {
                        return saveBase64Payload(filename, mimeType, base64Data);
                    }
                }, "AndroidDownloadBridge");

                webView.setDownloadListener(new DownloadListener() {
                    @Override
                    public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                        final String suggested = sanitizeDownloadFilename(URLUtil.guessFileName(url, contentDisposition, mimetype));
                        if (url != null && url.startsWith("data:")) {
                            int comma = url.indexOf(',');
                            if (comma > 0) {
                                String header = url.substring(5, comma);
                                String payload = url.substring(comma + 1);
                                if (header.contains(";base64")) {
                                    saveBase64Payload(suggested, mimetype, payload);
                                } else {
                                    try {
                                        String decoded = Uri.decode(payload);
                                        saveBytesToDownloads(suggested, mimetype, decoded.getBytes(StandardCharsets.UTF_8));
                                    } catch (Exception ignored) {
                                    }
                                }
                            }
                            return;
                        }
                        if (url != null && url.startsWith("blob:")) {
                            String js = "(function(){fetch(" + JSONObject.quote(url) + ").then(function(r){return r.blob();}).then(function(b){var rd=new FileReader();rd.onloadend=function(){if(window.AndroidDownloadBridge&&rd.result){window.AndroidDownloadBridge.saveBase64File(" + JSONObject.quote(suggested) + "," + JSONObject.quote(mimetype != null ? mimetype : "application/octet-stream") + ",String(rd.result));}};rd.readAsDataURL(b);}).catch(function(){});})();";
                            runOnUiThread(() -> webView.evaluateJavascript(js, null));
                        }
                    }
                });
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onDestroy() {
        if (mobileEngine != null) {
            mobileEngine.stop();
        }
        super.onDestroy();
    }
}
