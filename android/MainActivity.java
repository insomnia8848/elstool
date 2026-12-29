package io.github.insomnia8848.elstool;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.widget.FrameLayout;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String ROOT = "https://appassets.androidplatform.net/assets/";
    private static final String HOME = ROOT + "index.html";
    private WebView web;
    private AppUpdate updates;
    private ValueCallback<Uri[]> upload;
    private JsPromptResult saveResult;
    private String saveText;
    private static final int PICK=10, SAVE=20;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        updates = new AppUpdate(this, web, HOME);
        // Resize the WebView itself so fixed HTML controls and their hit targets
        // stay inside the safe rectangle, including in landscape and with an IME.
        FrameLayout frame = new FrameLayout(this);
        frame.addView(web, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            if (android.os.Build.VERSION.SDK_INT < 35) {
                getWindow().setStatusBarColor(android.graphics.Color.TRANSPARENT);
                getWindow().setNavigationBarColor(android.graphics.Color.TRANSPARENT);
            }
            frame.setBackgroundColor(0xfff5f7fb);
            frame.setOnApplyWindowInsetsListener((v,w) -> {
                android.graphics.Insets bars = w.getInsetsIgnoringVisibility(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                android.graphics.Insets active = w.getInsets(WindowInsets.Type.ime()
                    | WindowInsets.Type.tappableElement() | WindowInsets.Type.mandatorySystemGestures());
                android.graphics.Insets safe = android.graphics.Insets.max(bars, active);
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        // On Android 8–10 the standard decor and adjustResize handle the bars.
        setContentView(frame);
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            int darkIcons = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (controller != null) controller.setSystemBarsAppearance(darkIcons, darkIcons);
            frame.requestApplyInsets();
        }
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req){
                Uri u=req.getUrl();
                if (u.toString().startsWith(ROOT)) {
                    String file=u.getPath().substring("/assets/".length());
                    if (file.matches("[a-zA-Z0-9_./-]+") && !file.contains("..")) {
                        try { return new WebResourceResponse(mime(file),null,getAssets().open(file)); }
                        catch (IOException ignored) {}
                    }
                    return blocked();
                }
                if (!req.isForMainFrame() && "https".equals(u.getScheme())
                    && "api.github.com".equals(u.getAuthority())
                    && "/repos/insomnia8848/elstool/releases".equals(u.getPath())) return null;
                return blocked();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req){
                Uri uri=req.getUrl();
                if (uri.toString().startsWith(ROOT)) return false;
                if (req.isForMainFrame() && req.hasGesture() && "https".equals(uri.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW,uri)); }
                    catch (RuntimeException e) { message("请安装可用的浏览器"); }
                }
                return true;
            }
            @Override public void onPageFinished(WebView v,String url) {
                if(HOME.equals(url)) v.clearHistory();
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams params){
                if (v.getUrl()==null || !v.getUrl().startsWith(ROOT) || upload!=null) return false;
                boolean image=false;
                for(String a:params.getAcceptTypes()) if(a.startsWith("image/")) image=true;
                Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(image?"image/*":"*/*");
                upload=cb;
                try { startActivityForResult(i,PICK); }
                catch(RuntimeException e){ upload=null;cb.onReceiveValue(null);message("无法打开文件选择器"); }
                return true;
            }
            @Override public boolean onJsPrompt(WebView v,String url,String msg,String data,JsPromptResult result){
                if ("elstool:update".equals(msg)) {
                    if (HOME.equals(url) && HOME.equals(v.getUrl()) && data != null && data.length() < 512) {
                        updates.request(data);
                        result.confirm("accepted");
                    } else result.cancel();
                    return true;
                }
                if (!"elstool:save".equals(msg)) return false;
                if (saveResult!=null || !(url.equals(ROOT+"weekly/index.html") || url.equals(ROOT+"team_break/index.html"))) {
                    result.cancel();return true;
                }
                try {
                    JSONObject obj=new JSONObject(data);
                    String name=obj.getString("name").replaceAll("[^\\p{L}\\p{N}_.-]","_");
                    if(!name.endsWith(".json")) name+=".json";
                    saveText=obj.getString("text");
                    saveResult=result;
                    Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json").putExtra(Intent.EXTRA_TITLE,name);
                    startActivityForResult(i,SAVE);
                } catch(Exception e) {
                    saveResult=null;saveText=null;result.cancel();message("无法创建文件");
                }
                return true;
            }
        });
        web.loadUrl(HOME);
    }
    private static WebResourceResponse blocked(){
        return new WebResourceResponse("text/plain","UTF-8",404,"Not found",null,new ByteArrayInputStream(new byte[0]));
    }
    private static String mime(String name) {
        switch(name.substring(name.lastIndexOf('.')+1).toLowerCase(Locale.ROOT)){
            case "html": return "text/html";
            case "js": return "application/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "svg": return "image/svg+xml";
            case "jpg": case "jpeg": return "image/jpeg";
            case "png": return "image/png";
            case "webp": return "image/webp";
            default: return "application/octet-stream";
        }
    }
    private void message(String s){Toast.makeText(this,s,Toast.LENGTH_SHORT).show();}
    @Override protected void onActivityResult(int code,int status,Intent data){
        super.onActivityResult(code,status,data);
        if (code == AppUpdate.SETTINGS) { updates.permissionResult(); return; }
        Uri uri=status==RESULT_OK && data!=null ? data.getData():null;
        if(uri!=null && !"content".equals(uri.getScheme())) uri=null;
        if(code==PICK && upload!=null){
            ValueCallback<Uri[]> cb=upload;upload=null;
            cb.onReceiveValue(uri==null?null:new Uri[]{uri});
        } else if(code==SAVE && saveResult!=null) {
            JsPromptResult cb=saveResult;
            saveResult=null;
            try {
                if(uri==null) { cb.cancel();return; }
                try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){
                    out.write(saveText.getBytes(StandardCharsets.UTF_8));
                }
                cb.confirm("saved");message("已导出");
            } catch(Exception e){cb.cancel();message("保存失败，请检查存储位置");}
            finally {saveText=null;}
        }
    }
    @Override public void onBackPressed(){
        web.evaluateJavascript("(function(){var d=document.querySelector('dialog[open]');if(d){d.close();return true;}var a=document.querySelector('[aria-expanded=true],.modal-overlay:not(.hidden),.modal-mask.show');if(a){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return !a.getClientRects().length || a.getAttribute('aria-expanded')==='false';}return false;})()",r->{
            if("true".equals(r))return;
            if(HOME.equals(web.getUrl()))finish();else web.loadUrl(HOME);
        });
    }
    @Override protected void onResume(){
        super.onResume();
        web.onResume();
        updates.resume();
        if(HOME.equals(web.getUrl())) web.evaluateJavascript("void window.ElstoolUpdates?.onAppOpen()",null);
    }
    @Override protected void onPause(){updates.pause();web.onPause();super.onPause();}
    @Override protected void onDestroy(){
        if(upload!=null)upload.onReceiveValue(null);
        if(saveResult!=null)saveResult.cancel();
        web.destroy();
        super.onDestroy();
    }
}
