package com.karaoke.giadinh;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {

    private static final String KARAOKE_TV_URL = "https://karaoke-gia-dinh.onrender.com/tv";

    private FrameLayout rootLayout;
    private WebView webView;
    private LinearLayout splashOverlay;
    private TextView splashStatus;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private long lastBackPressMs = 0L;
    private boolean pageLoadedOnce = false;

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

        // 1. Setup WebView for Karaoke TV (Hardware-accelerated H.264 decoding)
        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#070b16"));
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        }
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        // Allow cookies & third-party YouTube embed cookies (prevents YouTube Error 5)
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
        // Keep the TV's native Android WebView User-Agent so YouTube serves
        // hardware-accelerated H.264 video instead of heavy desktop AV1/VP9 streams!

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (url != null && url.contains("karaoke-gia-dinh.onrender.com")) {
                    pageLoadedOnce = true;
                    splashOverlay.setVisibility(View.GONE);
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && request != null && request.isForMainFrame()) {
                    scheduleRetry();
                }
            }

            @SuppressWarnings("deprecation")
            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                super.onReceivedError(view, errorCode, description, failingUrl);
                if (failingUrl != null && failingUrl.contains("karaoke-gia-dinh.onrender.com")) {
                    scheduleRetry();
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // Auto-recover cleanly if Android TV ever reclaims WebView memory after hours of idle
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

        // 2. Friendly Native Loading Splash (handles Render free cold start smoothly)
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
        title.setTextSize(34f);
        title.setGravity(Gravity.CENTER);

        splashStatus = new TextView(this);
        splashStatus.setText("Đang khởi động máy chủ Karaoke... Vui lòng chờ giây lát");
        splashStatus.setTextColor(Color.parseColor("#cbd5e1"));
        splashStatus.setTextSize(17f);
        splashStatus.setGravity(Gravity.CENTER);
        splashStatus.setPadding(32, 18, 32, 28);

        ProgressBar spinner = new ProgressBar(this);
        spinner.setIndeterminate(true);

        splashOverlay.addView(title);
        splashOverlay.addView(splashStatus);
        splashOverlay.addView(spinner);
        rootLayout.addView(splashOverlay);

        webView.loadUrl(KARAOKE_TV_URL);
        startAutoLaunchService();
        maybePromptAutoStartPermission();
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
            if (isFinishing() || Settings.canDrawOverlays(this)) return;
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
        }, 2000);
    }

    private void scheduleRetry() {
        if (pageLoadedOnce) return;
        splashOverlay.setVisibility(View.VISIBLE);
        splashStatus.setText("Máy chủ đang thức dậy... Tự kết nối lại sau 3 giây");
        handler.removeCallbacksAndMessages(null);
        handler.postDelayed(() -> {
            if (!isFinishing() && !pageLoadedOnce) {
                webView.loadUrl(KARAOKE_TV_URL);
            }
        }, 3000);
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
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) enterImmersiveMode();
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
        handler.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.destroy();
        }
        super.onDestroy();
    }
}
