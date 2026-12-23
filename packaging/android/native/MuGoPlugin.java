package app.mugo.music;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.yausername.youtubedl_android.YoutubeDL;
import com.yausername.youtubedl_android.YoutubeDLRequest;
import com.yausername.youtubedl_android.YoutubeDLResponse;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import kotlin.Unit;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * What the phone app can't do in the page itself: search YouTube and fetch the audio (yt-dlp, running
 * on the phone), and turn an edited song into an .m4a with Android's own AAC encoder.
 */
@CapacitorPlugin(name = "MuGo")
public class MuGoPlugin extends Plugin {

    private static final String VIDEO_ID = "[A-Za-z0-9_-]{11}";
    private static final long DAY = 24L * 3600 * 1000;

    private final ExecutorService finder = Executors.newSingleThreadExecutor();
    private final ExecutorService downloads = Executors.newFixedThreadPool(2);
    private final ExecutorService encoding = Executors.newSingleThreadExecutor();
    /** yt-dlp may be used by several jobs at once, but never while it is being replaced by a newer version */
    private final ReentrantReadWriteLock engine = new ReentrantReadWriteLock();
    private final Map<String, Encoder> encoders = new ConcurrentHashMap<>();
    private boolean ready = false;

    @Override
    public void load() {
        File[] old = dir().listFiles();          // leftovers of downloads that were cut off
        if (old != null) for (File f : old) f.delete();
        finder.execute(() -> { try { prepare(); updateIfOld(false); } catch (Throwable ignored) { } });
    }

    private File dir() {
        File d = new File(getContext().getCacheDir(), "mugo");
        d.mkdirs();
        return d;
    }

    private synchronized void prepare() throws Exception {
        if (ready) return;
        YoutubeDL.getInstance().init(getContext().getApplicationContext());
        ready = true;
    }

    /** YouTube changes often and old downloaders stop working: fetch the current yt-dlp once a day. */
    private void updateIfOld(boolean force) {
        SharedPreferences p = getContext().getSharedPreferences("mugo", Context.MODE_PRIVATE);
        long last = p.getLong("ytdlpUpdate", 0), now = System.currentTimeMillis();
        if (now - last < (force ? DAY / 24 : DAY)) return;
        engine.writeLock().lock();
        try {
            YoutubeDL.getInstance().updateYoutubeDL(getContext().getApplicationContext(), YoutubeDL.UpdateChannel.STABLE.INSTANCE);
            p.edit().putLong("ytdlpUpdate", now).apply();
        } catch (Throwable ignored) {            // offline: the version we have keeps working
        } finally {
            engine.writeLock().unlock();
        }
    }

    private static String reason(Throwable e) {
        String m = String.valueOf(e.getMessage());
        for (String line : m.split("\n")) if (line.startsWith("ERROR:")) { m = line.substring(6).trim(); break; }
        if (m.contains("not a bot")) return "YouTube is asking this connection to prove it isn't a bot. Try again later, or on another network.";
        if (m.contains("resolve host") || m.contains("Failed to resolve") || m.contains("Network is unreachable") || m.contains("No address")) return "No internet connection.";
        return m.length() > 220 ? m.substring(0, 220) : m;
    }

    // ---------------------------------------------------------------- YouTube

    @PluginMethod
    public void search(PluginCall call) {
        String q = call.getString("q", "").trim();
        int n = Math.max(1, Math.min(50, call.getInt("n", 20)));
        if (q.isEmpty()) { call.reject("Nothing to search for"); return; }
        finder.execute(() -> {
            engine.readLock().lock();
            try {
                prepare();
                YoutubeDLRequest r = new YoutubeDLRequest("ytsearch" + n + ":" + q);
                r.addOption("--flat-playlist");
                r.addOption("--dump-single-json");
                r.addOption("--no-warnings");
                YoutubeDLResponse out = YoutubeDL.getInstance().execute(r, "search-" + System.nanoTime());
                String text = out.getOut();
                JSONArray in = new JSONObject(text.substring(text.indexOf('{'))).optJSONArray("entries");
                JSArray res = new JSArray();
                for (int i = 0; in != null && i < in.length(); i++) {
                    JSONObject e = in.getJSONObject(i);
                    String id = e.optString("id");
                    if (!id.matches(VIDEO_ID)) continue;       // channels and playlists
                    JSObject o = new JSObject();
                    o.put("id", id);
                    o.put("title", e.optString("title", id));
                    o.put("channel", str(e, "channel", str(e, "uploader", "")).replaceAll(" - Topic$", ""));
                    o.put("duration", e.optDouble("duration", 0) > 0 ? e.optDouble("duration") : 0);
                    String live = e.optString("live_status");
                    o.put("live", live.equals("is_live") || live.equals("is_upcoming"));
                    res.put(o);
                }
                call.resolve(new JSObject().put("results", res));
            } catch (Throwable e) {
                call.reject(reason(e));
            } finally {
                engine.readLock().unlock();
            }
        });
    }

    private static String str(JSONObject o, String k, String or) {
        return o.isNull(k) ? or : o.optString(k, or);
    }

    @PluginMethod
    public void download(PluginCall call) {
        String id = call.getString("id", "");
        if (!id.matches(VIDEO_ID)) { call.reject("That isn't a YouTube video"); return; }
        downloads.execute(() -> {
            try {
                JSObject res;
                try {
                    res = fetch(id);
                } catch (YoutubeDL.CanceledException e) {
                    throw e;
                } catch (Exception first) {      // maybe the downloader is out of date: update, then one more try
                    if (reason(first).startsWith("No internet")) throw first;
                    updateIfOld(true);
                    res = fetch(id);
                }
                call.resolve(res);
            } catch (YoutubeDL.CanceledException e) {
                call.reject("cancelled", "CANCELLED");
            } catch (Throwable e) {
                call.reject(reason(e));
            }
        });
    }

    private JSObject fetch(String id) throws Exception {
        engine.readLock().lock();
        try {
            prepare();
            YoutubeDLRequest r = new YoutubeDLRequest("https://www.youtube.com/watch?v=" + id);
            r.addOption("--no-playlist");
            r.addOption("--no-warnings");
            r.addOption("--no-mtime");
            r.addOption("--force-overwrites");
            r.addOption("--write-info-json");
            r.addOption("--fixup", "never");      // YouTube's audio is already .m4a: nothing to convert
            r.addOption("-f", "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio");
            r.addOption("-o", new File(dir(), "%(id)s.%(ext)s").getAbsolutePath());
            YoutubeDL.getInstance().execute(r, "dl-" + id, (percent, eta, line) -> {
                notifyListeners("progress", new JSObject().put("id", id).put("percent", Math.max(0, percent)));
                return Unit.INSTANCE;
            });
            File json = new File(dir(), id + ".info.json"), audio = null;
            JSONObject info = new JSONObject(read(json));
            json.delete();
            File[] all = dir().listFiles();
            if (all != null) for (File f : all) if (f.getName().startsWith(id + ".") && !f.getName().endsWith(".part") && !f.getName().endsWith(".jpg")) audio = f;
            if (audio == null || audio.length() == 0) throw new IOException("The download finished but there is no audio file");
            JSObject o = new JSObject();
            o.put("path", audio.getAbsolutePath());
            o.put("size", audio.length());
            o.put("title", str(info, "track", str(info, "title", id)));
            o.put("artist", str(info, "artist", str(info, "uploader", str(info, "channel", ""))).replaceAll(" - Topic$", ""));
            o.put("duration", info.optDouble("duration", 0));
            File art = cover(id);
            if (art != null) o.put("cover", art.getAbsolutePath());
            return o;
        } finally {
            engine.readLock().unlock();
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        call.resolve(new JSObject().put("ok", YoutubeDL.getInstance().destroyProcessById("dl-" + call.getString("id", ""))));
    }

    /** the page has copied the file into its own storage */
    @PluginMethod
    public void release(PluginCall call) {
        for (String k : new String[] { "path", "cover" }) {
            String p = call.getString(k);
            if (p == null) continue;
            File f = new File(p);
            if (dir().equals(f.getParentFile())) f.delete();
        }
        call.resolve();
    }

    private File cover(String id) {
        for (String size : new String[] { "maxresdefault", "hqdefault" }) {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL("https://i.ytimg.com/vi/" + id + "/" + size + ".jpg").openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(12000);
                if (c.getResponseCode() != 200) continue;
                File f = new File(dir(), id + ".jpg");
                try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(f)) { copy(in, out); }
                return f;
            } catch (IOException ignored) {
            } finally {
                if (c != null) c.disconnect();
            }
        }
        return null;
    }

    private static void copy(InputStream in, java.io.OutputStream out) throws IOException {
        byte[] b = new byte[65536];
        for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
    }

    private static String read(File f) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        try (InputStream in = new FileInputStream(f)) { copy(in, o); }
        return o.toString("UTF-8");
    }

    // ---------------------------------------------------------------- saving an edited song

    /** 16-bit PCM in, AAC in an .m4a file out. */
    private static class Encoder {
        final File file;
        final int rate, frame;
        final MediaCodec codec;
        final MediaMuxer muxer;
        final MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        int track = -1;
        long frames = 0;

        Encoder(File file, int rate, int channels) throws IOException {
            this.file = file;
            this.rate = rate;
            this.frame = channels * 2;
            MediaFormat f = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, rate, channels);
            f.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
            f.setInteger(MediaFormat.KEY_BIT_RATE, 256000);
            f.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 65536);
            codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC);
            codec.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            codec.start();
            muxer = new MediaMuxer(file.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        }

        void write(byte[] pcm) throws IOException {
            for (int at = 0; at < pcm.length; ) {
                int i = codec.dequeueInputBuffer(10000);
                if (i >= 0) {
                    ByteBuffer b = codec.getInputBuffer(i);
                    b.clear();
                    int n = Math.min(b.remaining() / frame * frame, pcm.length - at);
                    b.put(pcm, at, n);
                    codec.queueInputBuffer(i, 0, n, frames * 1000000L / rate, 0);
                    frames += n / frame;
                    at += n;
                }
                drain(false);
            }
        }

        void drain(boolean end) throws IOException {
            for (;;) {
                int i = codec.dequeueOutputBuffer(info, end ? 10000 : 0);
                if (i == MediaCodec.INFO_TRY_AGAIN_LATER) { if (end) continue; return; }
                if (i == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) { track = muxer.addTrack(codec.getOutputFormat()); muxer.start(); continue; }
                if (i < 0) continue;
                ByteBuffer b = codec.getOutputBuffer(i);
                if ((info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 && info.size > 0 && track >= 0) {
                    b.position(info.offset);
                    b.limit(info.offset + info.size);
                    muxer.writeSampleData(track, b, info);
                }
                codec.releaseOutputBuffer(i, false);
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) return;
            }
        }

        void finish() throws IOException {
            int i;
            while ((i = codec.dequeueInputBuffer(10000)) < 0) drain(false);
            codec.queueInputBuffer(i, 0, 0, frames * 1000000L / rate, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
            drain(true);
            close();
        }

        void close() {
            try { codec.stop(); } catch (Exception ignored) { }
            codec.release();
            try { muxer.stop(); } catch (Exception ignored) { }
            muxer.release();
        }
    }

    @PluginMethod
    public void encodeStart(PluginCall call) {
        String id = call.getString("id", "");
        if (!id.matches("[A-Za-z0-9-]{4,40}")) { call.reject("bad id"); return; }
        encoding.execute(() -> {
            try {
                encoders.put(id, new Encoder(new File(dir(), id + ".m4a"), call.getInt("sampleRate", 44100), call.getInt("channels", 2)));
                call.resolve();
            } catch (Throwable e) { call.reject("This phone couldn't start its audio encoder: " + e.getMessage()); }
        });
    }

    @PluginMethod
    public void encodeChunk(PluginCall call) {
        encoding.execute(() -> {
            Encoder e = encoders.get(call.getString("id", ""));
            try {
                if (e == null) throw new IOException("not started");
                e.write(Base64.decode(call.getString("data", ""), Base64.NO_WRAP));
                call.resolve();
            } catch (Throwable x) { drop(call.getString("id", "")); call.reject("Saving failed: " + x.getMessage()); }
        });
    }

    @PluginMethod
    public void encodeEnd(PluginCall call) {
        encoding.execute(() -> {
            Encoder e = encoders.remove(call.getString("id", ""));
            try {
                if (e == null) throw new IOException("not started");
                e.finish();
                call.resolve(new JSObject().put("path", e.file.getAbsolutePath()).put("size", e.file.length()));
            } catch (Throwable x) { if (e != null) e.file.delete(); call.reject("Saving failed: " + x.getMessage()); }
        });
    }

    private void drop(String id) {
        Encoder e = encoders.remove(id);
        if (e != null) { e.close(); e.file.delete(); }
    }
}
