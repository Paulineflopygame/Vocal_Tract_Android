package io.github.paulineflopygame.tractolab;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Log;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Locale;

final class RecordingStore {
    static final String FOLDER = Environment.DIRECTORY_MUSIC + "/TractoLab/";
    static final String MIME = "audio/wav";
    private final Context context;
    private final ContentResolver resolver;
    private final File privateFolder;

    RecordingStore(Context context) {
        this.context = context.getApplicationContext();
        resolver = this.context.getContentResolver();
        privateFolder = new File(this.context.getFilesDir(), "recordings");
    }

    static final class Take {
        final String id;
        final String name;
        final long date;
        final Uri uri;

        Take(String id, String name, long date, Uri uri) {
            this.id = id;
            this.name = name;
            this.date = date;
            this.uri = uri;
        }

        JSONObject json() throws JSONException {
            return new JSONObject().put("id", id).put("name", name).put("date", date)
                    .put("privateFile", id.startsWith("p"));
        }
    }

    private static Uri collection() {
        return MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
    }

    Take save(short[] samples, int count, int rate, long date) throws IOException {
        String stamp = new SimpleDateFormat("yyyy-MM-dd_HH-mm-ss-SSS", Locale.US).format(new Date(date));
        String name = "TractoLab_" + stamp + ".wav";
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                return saveShared(name, date, samples, count, rate);
            } catch (IOException | RuntimeException e) {
                Log.w("TractoLab", "Shared recording folder unavailable, keeping a local copy", e);
            }
        }
        Files.createDirectories(privateFolder.toPath());
        File temp = File.createTempFile(".capture-", ".part", privateFolder);
        try {
            try (OutputStream out = Files.newOutputStream(temp.toPath())) {
                writeWav(out, samples, count, rate);
            }
            File dest = new File(privateFolder, name);
            for (int suffix = 2; dest.exists(); suffix++) {
                dest = new File(privateFolder, "TractoLab_" + stamp + "-" + suffix + ".wav");
            }
            Files.move(temp.toPath(), dest.toPath());
            return privateTake(dest);
        } finally {
            Files.deleteIfExists(temp.toPath());
        }
    }

    private Take saveShared(String name, long date, short[] samples, int count, int rate) throws IOException {
        ContentValues values = new ContentValues();
        values.put(MediaStore.Audio.Media.DISPLAY_NAME, name);
        values.put(MediaStore.Audio.Media.MIME_TYPE, MIME);
        values.put(MediaStore.Audio.Media.RELATIVE_PATH, FOLDER);
        values.put(MediaStore.Audio.Media.IS_PENDING, 1);
        Uri uri = resolver.insert(collection(), values);
        if (uri == null) throw new IOException("Cannot create recording");
        boolean published = false;
        try {
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) throw new IOException("Cannot write recording");
                writeWav(out, samples, count, rate);
            }
            values.clear();
            values.put(MediaStore.Audio.Media.IS_PENDING, 0);
            if (resolver.update(uri, values, null, null) != 1) throw new IOException("Cannot publish recording");
            published = true;
            return new Take("m" + ContentUris.parseId(uri), name, date, uri);
        } finally {
            if (!published) resolver.delete(uri, null, null);
        }
    }

    // RIFF/WAVE PCM, mono. Write only the captured frames, in their original sample rate and level.
    static void writeWav(OutputStream out, short[] samples, int count, int rate) throws IOException {
        ByteBuffer header = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN);
        header.putInt(0x46464952).putInt(36 + count * 2).putInt(0x45564157); // RIFF, WAVE
        header.putInt(0x20746d66).putInt(16).putShort((short) 1).putShort((short) 1); // fmt , PCM, mono
        header.putInt(rate).putInt(rate * 2).putShort((short) 2).putShort((short) 16);
        header.putInt(0x61746164).putInt(count * 2); // data
        out.write(header.array());
        ByteBuffer chunk = ByteBuffer.allocate(8192).order(ByteOrder.LITTLE_ENDIAN);
        for (int offset = 0; offset < count;) {
            int frames = Math.min(chunk.capacity() / 2, count - offset);
            chunk.asShortBuffer().put(samples, offset, frames);
            out.write(chunk.array(), 0, frames * 2);
            offset += frames;
        }
    }

    private Take privateTake(File file) {
        Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".recordings", file);
        return new Take("p" + file.getName(), file.getName(), file.lastModified(), uri);
    }

    private List<Take> sharedTakes(Uri uri) throws IOException {
        String[] columns = {MediaStore.Audio.Media._ID, MediaStore.Audio.Media.DISPLAY_NAME,
                MediaStore.Audio.Media.DATE_ADDED};
        String where = MediaStore.Audio.Media.RELATIVE_PATH + " = ? AND " + MediaStore.Audio.Media.IS_PENDING + " = 0";
        List<Take> takes = new ArrayList<>();
        try (Cursor rows = resolver.query(uri, columns, where, new String[]{FOLDER}, null)) {
            if (rows == null) throw new IOException("Cannot read recording folder");
            while (rows.moveToNext()) {
                long id = rows.getLong(0);
                takes.add(new Take("m" + id, rows.getString(1), rows.getLong(2) * 1000,
                        ContentUris.withAppendedId(collection(), id)));
            }
        }
        return takes;
    }

    JSONArray list() throws IOException, JSONException {
        List<Take> takes = new ArrayList<>();
        File[] files = privateFolder.listFiles((dir, name) -> name.startsWith("TractoLab_") && name.endsWith(".wav"));
        if (files != null) for (File file : files) takes.add(privateTake(file));
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                takes.addAll(sharedTakes(collection()));
            } catch (IOException | RuntimeException e) {
                if (takes.isEmpty()) throw e;
                Log.w("TractoLab", "Only local recordings are available", e);
            }
        }
        takes.sort(Comparator.comparingLong((Take take) -> take.date)
                .thenComparing(take -> take.name).reversed());
        JSONArray list = new JSONArray();
        for (Take take : takes) list.put(take.json());
        return list;
    }

    Take find(String id) throws IOException {
        if (id != null && id.matches("pTractoLab_[0-9_-]+\\.wav")) {
            File file = new File(privateFolder, id.substring(1));
            if (file.isFile()) return privateTake(file);
        } else if (Build.VERSION.SDK_INT >= 29 && id != null && id.matches("m[0-9]{1,18}")) {
            Uri uri = ContentUris.withAppendedId(collection(), Long.parseLong(id.substring(1)));
            List<Take> takes = sharedTakes(uri);
            if (!takes.isEmpty()) return takes.get(0);
        }
        throw new FileNotFoundException("Recording unavailable");
    }

    InputStream open(Take take) throws IOException {
        InputStream in = resolver.openInputStream(take.uri);
        if (in == null) throw new FileNotFoundException("Recording unavailable");
        return in;
    }
}
