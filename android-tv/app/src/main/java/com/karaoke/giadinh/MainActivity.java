package com.karaoke.giadinh;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity {

    public static volatile boolean isForeground = false;

    private static final String ALLOWED_HOST = "karaoke-gia-dinh.onrender.com";
    private static final String KARAOKE_TV_URL = "https://" + ALLOWED_HOST + "/tv";
    private static final String HEALTH_PING_URL = "https://" + ALLOWED_HOST + "/api/ping";

    private FrameLayout rootLayout;
    private WebView webView;
    private LinearLayout splashOverlay;
    private TextView splashStatus;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private long lastBackPressMs = 0L;
    private volatile boolean destroyed = false;
    private volatile boolean isProbing = false;
    private volatile boolean mainPageHealthy = false;
    private int probeAttempt = 0;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Keep TV screen awake and full-screen immersive
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        enterImmersiveMode();

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.parseColor("#070b16"));
        setContentView(rootLayout);

        // 1. Setup Direct Hardware Overlay WebView for Android TV
        // NOTE: Do NOT call setLayerType(LAYER_TYPE_HARDWARE) on the WebView itself —
        // android:hardwareAccelerated="true" in Manifest already enables direct SurfaceView
        // video overlay without allocating an extra offscreen GPU texture buffer!
        webView = new WebView(this);
        webView.setBackgroundColor(Color.BLACK);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        }
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        // Enable cookies & third-party YouTube embed cookies (prevents YouTube Error 5)
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            cookieManager.setAcceptThirdPartyCookies(webView, true);
        }

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }

        webView.setWebViewClient(new WebViewClient() {
            // DOMAIN LOCK: Never let the TV navigate away to Render login or any external website!
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && request != null && request.getUrl() != null) {
                    if (request.isForMainFrame()) {
                        String host = request.getUrl().getHost();
                        if (host == null || !host.equalsIgnoreCase(ALLOWED_HOST)) {
                            return true; // Block external top-level navigation
                        }
                    }
                }
                return false;
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url != null) {
                    Uri u = Uri.parse(url);
                    String host = u.getHost();
                    if (host == null || !host.equalsIgnoreCase(ALLOWED_HOST)) {
                        return true;
                    }
                }
                return false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (url != null && url.contains(ALLOWED_HOST) && !isProbing) {
                    // Verify the loaded page is actually Karaoke Gia Dinh (not a gateway error)
                    view.evaluateJavascript(
                            "(function(){return document.title && document.title.indexOf('Karaoke') !== -1;})()",
                            value -> {
                                if ("true".equals(value)) {
                                    mainPageHealthy = true;
                                    splashOverlay.setVisibility(View.GONE);
                                } else {
                                    recoverWithHealthProbe("Máy chủ đang khởi động lại... Tự kết nối sau vài giây");
                                }
                            }
                    );
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                super.onReceivedHttpError(view, request, errorResponse);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && request != null && request.isForMainFrame()) {
                    int code = errorResponse != null ? errorResponse.getStatusCode() : 502;
                    if (code >= 400) {
                        recoverWithHealthProbe("Máy chủ đang đánh thức (HTTP " + code + ")... Vui lòng chờ");
                    }
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && request != null && request.isForMainFrame()) {
                    recoverWithHealthProbe("Đang chờ Wi-Fi ổn định để kết nối Karaoke...");
                }
            }

            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                super.onReceivedError(view, errorCode, description, failingUrl);
                if (failingUrl != null && failingUrl.contains(ALLOWED_HOST)) {
                    recoverWithHealthProbe("Đang chờ Wi-Fi ổn định để kết nối Karaoke...");
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                recreate();
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customView = view;
                customViewCallback = callback;
                rootLayout.addView(customView, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                ));
                webView.setVisibility(View.GONE);
                enterImmersiveMode();
            }

            @Override
            public void onHideCustomView() {
                if (customView == null) return;
                rootLayout.removeView(customView);
                customView = null;
                if (customViewCallback != null) {
                    customViewCallback.onCustomViewHidden();
                    customViewCallback = null;
                }
                webView.setVisibility(View.VISIBLE);
                enterImmersiveMode();
            }
        });

        rootLayout.addView(webView);

        // 2. Native Loading Splash (stays up until BOTH TV Wi-Fi AND Render server return 200 OK)
        splashOverlay = new LinearLayout(this);
        splashOverlay.setOrientation(LinearLayout.VERTICAL);
        splashOverlay.setGravity(Gravity.CENTER);
        splashOverlay.setBackgroundColor(Color.parseColor("#090d1a"));
        splashOverlay.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        TextView title = new TextView(this);
        title.setText("KARAOKE GIA ĐÌNH");
        title.setTextColor(Color.WHITE);
        title.setTextSize(36f);
        title.setGravity(Gravity.CENTER);

        splashStatus = new TextView(this);
        splashStatus.setText("Đang kết nối Wi-Fi và máy chủ Karaoke...");
        splashStatus.setTextColor(Color.parseColor("#e2e8f0"));
        splashStatus.setTextSize(18f);
        splashStatus.setGravity(Gravity.CENTER);
        splashStatus.setPadding(40, 20, 40, 30);

        ProgressBar spinner = new ProgressBar(this);
        spinner.setIndeterminate(true);

        splashOverlay.addView(title);
        splashOverlay.addView(splashStatus);
        splashOverlay.addView(spinner);
        rootLayout.addView(splashOverlay);

        startAutoLaunchService();
        maybePromptAutoStartPermission();
        startHealthProbeAndLoad("Đang kết nối Wi-Fi và máy chủ Karaoke...");
    }

    private void recoverWithHealthProbe(String statusMsg) {
        mainPageHealthy = false;
        handler.post(() -> {
            if (destroyed) return;
            splashOverlay.setVisibility(View.VISIBLE);
            splashStatus.setText(statusMsg);
            try {
                webView.stopLoading();
                webView.loadUrl("about:blank");
            } catch (Exception ignored) {
            }
            if (!isProbing) {
                handler.postDelayed(() -> startHealthProbeAndLoad(statusMsg), 2500);
            }
        });
    }

    private boolean isNetworkAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            NetworkInfo active = cm.getActiveNetworkInfo();
            return active != null && active.isConnected();
        } catch (Exception e) {
            return true;
        }
    }

    private void startHealthProbeAndLoad(String initialMsg) {
        if (destroyed || isProbing) return;
        isProbing = true;
        probeAttempt = 0;

        handler.post(() -> {
            if (!destroyed) {
                splashOverlay.setVisibility(View.VISIBLE);
                splashStatus.setText(initialMsg);
            }
        });

        new Thread(() -> {
            while (!destroyed && isProbing) {
                probeAttempt++;
                if (!isNetworkAvailable()) {
                    updateSplash("Đang chờ TV kết nối mạng Wi-Fi...");
                    sleepQuietly(2000);
                    continue;
                }

                if (probeAttempt > 1) {
                    updateSplash("Đang đánh thức máy chủ Karaoke... (vui lòng chờ 10–30 giây)");
                }

                if (pingKaraokeServer()) {
                    isProbing = false;
                    updateSplash("Đã kết nối! Đang mở màn hình Karaoke...");
                    handler.post(() -> {
                        if (!destroyed && webView != null) {
                            webView.loadUrl(KARAOKE_TV_URL);
                        }
                    });
                    return;
                }

                sleepQuietly(3000);
            }
        }, "KaraokeHealthProbe").start();
    }

    private boolean pingKaraokeServer() {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(HEALTH_PING_URL);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(15000);
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            int code = conn.getResponseCode();
            if (code == 200) {
                BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream()));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = reader.readLine()) != null) sb.append(line);
                reader.close();
                return sb.toString().contains("\"ok\":true");
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) {
                try { conn.disconnect(); } catch (Exception ignored) {}
            }
        }
        return false;
    }

    private void updateSplash(String msg) {
        handler.post(() -> {
            if (!destroyed && splashStatus != null) {
                splashStatus.setText(msg);
            }
        });
    }

    private void sleepQuietly(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ignored) {
        }
    }

    private void startAutoLaunchService() {
        Intent svc = new Intent(this, AutoLaunchService.class);
        svc.putExtra(AutoLaunchService.EXTRA_LAUNCH_NOW, false);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(svc);
            } else {
                startService(svc);
            }
        } catch (Exception ignored) {
        }
    }

    private void maybePromptAutoStartPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        if (Settings.canDrawOverlays(this)) return;

        handler.postDelayed(() -> {
            if (destroyed || isFinishing() || Settings.canDrawOverlays(this)) return;
            try {
                new AlertDialog.Builder(this)
                        .setTitle("Cấp quyền tự mở Karaoke khi bật TV")
                        .setMessage("Để TV tự động mở thẳng Karaoke Gia Đình mỗi khi bật nguồn điện hoặc bấm remote, hãy bấm 'Mở cài đặt' → bật cho phép 'Hiển thị trên ứng dụng khác' cho Karaoke Gia Đình (chỉ làm 1 lần).")
                        .setPositiveButton("Mở cài đặt", (d, w) -> {
                            try {
                                Intent intent = new Intent(
                                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                        Uri.parse("package:" + getPackageName())
                                );
                                startActivity(intent);
                            } catch (Exception e) {
                                try {
                                    Intent fallback = new Intent(
                                            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                            Uri.parse("package:" + getPackageName())
                                    );
                                    startActivity(fallback);
                                } catch (Exception ignored) {
                                }
                            }
                        })
                        .setNegativeButton("Để sau", null)
                        .show();
            } catch (Exception ignored) {
            }
        }, 2500);
    }

    private void enterImmersiveMode() {
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        );
    }

    @Override
    protected void onResume() {
        super.onResume();
        isForeground = true;
        enterImmersiveMode();
        if (webView != null && !isProbing) {
            String curUrl = webView.getUrl();
            if (!mainPageHealthy || curUrl == null || !curUrl.contains(ALLOWED_HOST)) {
                startHealthProbeAndLoad("Đang kết nối lại máy chủ Karaoke...");
            }
        }
    }

    @Override
    protected void onPause() {
        isForeground = false;
        super.onPause();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) enterImmersiveMode();
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_MENU) {
            Toast.makeText(this, "Đang tải lại Karaoke Gia Đình...", Toast.LENGTH_SHORT).show();
            recoverWithHealthProbe("Đang tải lại Karaoke Gia Đình...");
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public void onBackPressed() {
        if (customView != null && customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPressMs < 2200) {
            super.onBackPressed();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, "Bấm Quay lại lần nữa để thoát Karaoke", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        isProbing = false;
        isForeground = false;
        handler.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
