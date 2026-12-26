package io.github.insomnia8848.elstool;

import android.app.Activity;
import android.app.DownloadManager;
import android.app.PendingIntent;
import android.content.*;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.provider.Settings;
import android.webkit.WebView;
import org.json.JSONObject;
import java.io.*;
import java.lang.ref.WeakReference;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Only the bundled home page may request an update. Never take an arbitrary URL or file from JS. */
public final class AppUpdate {
    static final int SETTINGS = 31;
    private static final String SOURCE = "https://github.com/insomnia8848/elstool/releases/download/apk-v";
    private static final String PREFS = "apk-download";
    private static final int SIGNATURE_FLAGS = Build.VERSION.SDK_INT >= 28
        ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private static WeakReference<AppUpdate> foreground = new WeakReference<>(null);
    private final Activity activity;
    private final WebView web;
    private final String home;
    private final DownloadManager downloads;
    private final SharedPreferences prefs;
    private final File file;
    private final PackageManager pm;
    private boolean openingSettings;
    private String requested;

    AppUpdate(Activity activity, WebView web, String home) {
        this.activity = activity;
        this.web = web;
        this.home = home;
        downloads = activity.getSystemService(DownloadManager.class);
        pm = activity.getPackageManager();
        prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        file = new File(activity.getCacheDir(), "elstool-update.apk");
    }

    void resume() { foreground = new WeakReference<>(this); }
    void pause() { if (foreground.get() == this) foreground.clear(); }
    private boolean active() {
        return foreground.get() == this && !activity.isFinishing() && home.equals(web.getUrl());
    }

    private static int code(String name) {
        if (!name.matches("(0|[1-9][0-9]{0,2})(\\.(0|[1-9][0-9]{0,2})){2}")) return 0;
        String[] p = name.split("\\.");
        return Integer.parseInt(p[0])*1000000 + Integer.parseInt(p[1])*1000 + Integer.parseInt(p[2]);
    }

    private static JSONObject state(String status, String message) {
        try { return new JSONObject().put("status", status).put("message", message); }
        catch (Exception e) { throw new IllegalStateException(e); }
    }

    private void send(JSONObject value) {
        activity.runOnUiThread(() -> {
            if (!activity.isDestroyed() && home.equals(web.getUrl()))
                web.evaluateJavascript("window.ElstoolUpdates && window.ElstoolUpdates.receive("+value+")",null);
        });
    }

    void request(String data) {
        IO.execute(() -> {
            try {
                JSONObject req = new JSONObject(data);
                String action = req.getString("action");
                String name = prefs.getString("name","");
                PackageInfo current = pm.getPackageInfo(activity.getPackageName(),SIGNATURE_FLAGS);
                if (!name.isEmpty() && code(name) <= current.versionCode) { clear(); name = ""; }
                if ("cancel".equals(action)) {
                    clear();
                    send(state("idle",""));
                    return;
                }
                if ("start".equals(action)) {
                    String version = req.getString("name");
                    long size = req.getLong("size");
                    String digest = req.optString("digest","");
                    if (code(version) <= current.versionCode || size < 1 || size > 256L*1024*1024 ||
                        (!digest.isEmpty() && !digest.matches("sha256:[a-f0-9]{64}"))) {
                        send(state("error","版本、文件大小或校验信息无效，请重新检查更新。"));
                        return;
                    }
                    if (!name.equals(version)) {
                        clear();
                        DownloadManager.Request job = new DownloadManager.Request(Uri.parse(SOURCE+version+"/Elstool.apk"))
                            .setTitle("Elstool v"+version)
                            .setMimeType("application/vnd.android.package-archive")
                            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                            .addRequestHeader("Accept-Encoding","identity");
                        long id = downloads.enqueue(job);
                        prefs.edit().putLong("id",id).putString("name",version)
                            .putLong("size",size).putString("digest",digest).commit();
                        name = version;
                    }
                }
                if (name.isEmpty()) { send(state("idle","")); return; }
                if ("install".equals(action) && name.equals(req.optString("name"))) {
                    if (!pm.canRequestPackageInstalls()) {
                        String version = name;
                        activity.runOnUiThread(() -> permission(version));
                        return;
                    }
                    install(current, name);
                    return;
                }
                send(progress(current,name).put("name",name).put("size",prefs.getLong("size",0)));
            } catch (SecurityException e) {
                clear();
                send(state("error","无法验证安装包或系统限制了更新。请检查权限后重新下载。"));
            } catch (Exception e) {
                clear();
                send(state("error","更新失败，请检查系统下载管理器、网络和剩余空间后重试。"));
            }
        });
    }

    private void permission(String name) {
        if (!active() || openingSettings) return;
        requested = name;
        try {
            openingSettings = true;
            activity.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:"+activity.getPackageName())), SETTINGS);
        } catch (RuntimeException e) {
            openingSettings = false;
            send(state("permission","请在系统设置中允许 Elstool 安装未知应用，然后点继续安装。"));
        }
    }

    void permissionResult() {
        openingSettings = false;
        if (requested != null && pm.canRequestPackageInstalls() && home.equals(web.getUrl())) {
            request("{\"action\":\"install\",\"name\":\""+requested+"\"}");
        } else {
            send(state("permission","未获得安装权限，已保留下载。可稍后再点继续安装。"));
        }
        requested = null;
    }

    private long id() { return prefs.getLong("id",-1); }
    private void removeDownload() {
        if (id() >= 0) {
            try { downloads.remove(id()); } catch (RuntimeException ignored) {}
        }
    }
    private void clear() {
        removeDownload();
        file.delete();
        prefs.edit().clear().commit();
    }

    private JSONObject progress(PackageInfo current, String name) throws Exception {
        if (prefs.getInt("session",-1) >= 0) {
            int sid = prefs.getInt("session",-1);
            if (sid >= 0 && pm.getPackageInstaller().getSessionInfo(sid) != null)
                return state("installing","请在系统安装窗口中确认更新。");
            prefs.edit().remove("session").apply();
        }
        if (id() >= 0) {
            try (Cursor c = downloads.query(new DownloadManager.Query().setFilterById(id()))) {
                if (c == null || !c.moveToFirst()) throw new IOException();
                int status = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                long done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                if (status == DownloadManager.STATUS_FAILED) {
                    int reason = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON));
                    clear();
                    return state("error",reason == DownloadManager.ERROR_INSUFFICIENT_SPACE ?
                        "手机剩余空间不足，请清理后重试。" : "下载失败，请检查网络后重试。");
                }
                if (status != DownloadManager.STATUS_SUCCESSFUL)
                    return state("downloading",status == DownloadManager.STATUS_PAUSED ?
                        "等待网络恢复或系统重试" : "").put("done",Math.max(0,done));
            }
            try (InputStream in = new ParcelFileDescriptor.AutoCloseInputStream(downloads.openDownloadedFile(id()));
                 FileOutputStream out = new FileOutputStream(file)) {
                transfer(in,out,prefs.getLong("size",0));
            }
            verify(current, name);
            removeDownload();
            prefs.edit().remove("id").commit();
        }
        if (!file.isFile()) throw new IOException();
        return state("ready","安装包已校验。请在系统窗口中确认安装。");
    }

    private static void transfer(InputStream in, OutputStream out, long size) throws IOException {
        byte[] buffer = new byte[65536];
        int count;
        while ((count = in.read(buffer)) != -1) {
            size -= count;
            if (size < 0) throw new SecurityException();
            out.write(buffer,0,count);
        }
        if (size != 0) throw new SecurityException();
    }

    private void verify(PackageInfo current, String name) throws Exception {
        if (file.length() != prefs.getLong("size",0)) throw new SecurityException();
        String digest = prefs.getString("digest","");
        if (!digest.isEmpty()) {
            MessageDigest hash = MessageDigest.getInstance("SHA-256");
            try (FileInputStream in = new FileInputStream(file)) {
                byte[] bytes = new byte[65536];
                int n;
                while ((n=in.read(bytes)) != -1) hash.update(bytes,0,n);
            }
            StringBuilder actual = new StringBuilder("sha256:");
            for (byte b:hash.digest()) actual.append(Integer.toHexString(256+(b & 255)).substring(1));
            if (!digest.contentEquals(actual)) throw new SecurityException();
        }
        PackageInfo apk = pm.getPackageArchiveInfo(file.getAbsolutePath(),SIGNATURE_FLAGS);
        Signature[] installed = signers(current);
        if (apk == null || !current.packageName.equals(apk.packageName) || !name.equals(apk.versionName)
            || apk.versionCode != code(name) || apk.versionCode <= current.versionCode
            || (Build.VERSION.SDK_INT >= 28 && apk.getLongVersionCode() != code(name))
            || installed == null || installed.length != 1
            || !Arrays.equals(installed,signers(apk))) throw new SecurityException();
    }

    private static Signature[] signers(PackageInfo info) {
        if (Build.VERSION.SDK_INT < 28) return info.signatures;
        return info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners();
    }

    // PackageInstaller copies the verified file into an OS-owned session. No storage permission
    // or exported file provider is needed. Do not launch UI from a backgrounded app.
    private void install(PackageInfo current, String name) throws Exception {
        if (prefs.getInt("session",-1) >= 0) { send(progress(current,name).put("name",name)); return; }
        verify(current,name);
        PackageInstaller installer = pm.getPackageInstaller();
        PackageInstaller.SessionParams options = new PackageInstaller.SessionParams(
            PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        options.setAppPackageName(current.packageName);
        options.setSize(file.length());
        if (Build.VERSION.SDK_INT >= 31)
            options.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
        int sid = installer.createSession(options);
        try (PackageInstaller.Session session = installer.openSession(sid)) {
            try (InputStream in = new FileInputStream(file);
                 OutputStream out = session.openWrite("base.apk",0,file.length())) {
                transfer(in,out,file.length());
                session.fsync(out);
            }
            Intent intent = new Intent(activity,Result.class).setAction(current.packageName+".INSTALL."+sid);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
            PendingIntent callback = PendingIntent.getBroadcast(activity,sid,intent,flags);
            prefs.edit().putInt("session",sid).commit();
            send(state("installing","请在系统安装窗口中确认更新。"));
            session.commit(callback.getIntentSender());
        } catch (Exception e) {
            prefs.edit().remove("session").apply();
            installer.abandonSession(sid);
            throw e;
        }
    }

    public static final class Result extends BroadcastReceiver {
        @Override public void onReceive(Context context,Intent intent) {
            SharedPreferences p = context.getSharedPreferences(PREFS,Context.MODE_PRIVATE);
            int sid = p.getInt("session",-1);
            if (sid < 0 || !(context.getPackageName()+".INSTALL."+sid).equals(intent.getAction())) return;
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
            AppUpdate app = foreground.get();
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (app != null && app.active() && confirm != null) {
                    try { app.activity.startActivity(confirm); return; }
                    catch (RuntimeException ignored) {}
                }
                try { context.getPackageManager().getPackageInstaller().abandonSession(sid); }
                catch (RuntimeException ignored) {}
            }
            p.edit().remove("session").apply();
            if (status == PackageInstaller.STATUS_SUCCESS) {
                new File(context.getCacheDir(),"elstool-update.apk").delete();
                p.edit().clear().apply();
            } else if (app != null) {
                app.send(state("ready",status == PackageInstaller.STATUS_FAILURE_ABORTED ?
                    "安装已取消，安装包已保留。" : "安装未完成，请检查安装权限和剩余空间后重试。"));
            }
        }
    }
}
