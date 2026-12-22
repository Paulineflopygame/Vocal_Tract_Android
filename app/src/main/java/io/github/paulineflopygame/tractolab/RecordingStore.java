package io.github.paulineflopygame.tractolab;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Log;

import androidx.annotation.RequiresApi;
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
    static final String MUSIC = Environment.DIRECTORY_MUSIC + "/TractoLab/";
    static final String FOLDER = Build.VERSION.SDK_INT >= 31
            ? Environment.DIRECTORY_RECORDINGS + "/TractoLab/" : MUSIC;
    static final String MIME = "audio/wav";
    private final Context context;
    private final ContentResolver resolver;
    private final File privateFolder;

    RecordingStore(Context context) {
        this.context = context.getApplicationContext();
        resolver = this.context.getContentResolver();
        privateFolder = new File(this.context.getFilesDir(), "recordings");
    }

    private boolean canReadLegacy() {
        return Build.VERSION.SDK_INT < 29 && context.checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE)
                == PackageManager.PERMISSION_GRANTED;
    }

    boolean canWriteLegacy() {
        return canReadLegacy() && context.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                == PackageManager.PERMISSION_GRANTED;
    }

    private static File legacyFolder() {
        return new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), "TractoLab");
    }

    String preferredFolder() {
        return Build.VERSION.SDK_INT >= 29 || canWriteLegacy() ? FOLDER : "";
    }

    static final class Take {
        final String id;
        final String name;
        final long date;
        final Uri uri;
        final String folder;

        Take(String id, String name, long date, Uri uri, String folder) {
            this.folder = folder;
            this.id = id;
            this.name = name;
            this.date = date;
            this.uri = uri;
        }

        JSONObject json() throws JSONException {
            return new JSONObject().put("id", id).put("name", name).put("date", date)
                    .put("privateFile", folder.isEmpty()).put("folder", folder);
        }
    }

    @RequiresApi(29)
    private static Uri collection() {
        return MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
    }

    Take save(short[] samples, int count, int rate, long date) throws IOException {
        String stamp = new SimpleDateFormat("yyyy-MM-dd_HH-mm-ss-SSS", Locale.US).format(new Date(date));
        String name = "TractoLab_" + stamp + ".wav";
        if (Build.VERSION.SDK_INT >= 29) {
            // Some OEM media providers still reject Recordings/. Try Music before falling back.
            for (String folder : sharedFolders()) {
                try {
                    return saveShared(folder, name, date, samples, count, rate);
                } catch (IOException | RuntimeException e) {
                    Log.w("TractoLab", "Cannot publish WAV in " + folder, e);
                }
            }
        } else if (canWriteLegacy()) {
            try {
                return saveFile(legacyFolder(), MUSIC, name, samples, count, rate);
            } catch (IOException | RuntimeException e) {
                Log.w("TractoLab", "Shared storage unavailable", e);
            }
        }
        return saveFile(privateFolder, "", name, samples, count, rate);
    }

    private Take saveFile(File directory, String folder, String name, short[] samples, int count, int rate)
            throws IOException {
        Files.createDirectories(directory.toPath());
        File temp = File.createTempFile(".capture-", ".part", directory);
        try {
            try (OutputStream out = Files.newOutputStream(temp.toPath())) {
                writeWav(out, samples, count, rate);
            }
            File dest = new File(directory, name);
            for (int suffix = 2; dest.exists(); suffix++) {
                dest = new File(directory, name.substring(0, name.length() - 4) + "-" + suffix + ".wav");
            }
            Files.move(temp.toPath(), dest.toPath());
            if (!folder.isEmpty()) {
                try {
                    MediaScannerConnection.scanFile(context, new String[]{dest.getPath()}, new String[]{MIME}, null);
                } catch (RuntimeException e) {
                    Log.w("TractoLab", "WAV saved, media scan deferred", e);
                }
            }
            return fileTake(dest, folder);
        } finally {
            Files.deleteIfExists(temp.toPath());
        }
    }

    private static String[] sharedFolders() {
        return FOLDER.equals(MUSIC) ? new String[]{MUSIC} : new String[]{FOLDER, MUSIC};
    }

    @RequiresApi(29)
    private Take saveShared(String folder, String name, long date, short[] samples, int count, int rate) throws IOException {
        ContentValues values = new ContentValues();
        values.put(MediaStore.Audio.Media.DISPLAY_NAME, name);
        values.put(MediaStore.Audio.Media.MIME_TYPE, MIME);
        values.put(MediaStore.Audio.Media.RELATIVE_PATH, folder);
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
            return new Take("m" + ContentUris.parseId(uri), name, date, uri, folder);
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

    private Take fileTake(File file, String folder) {
        Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".recordings", file);
        return new Take((folder.isEmpty() ? "p" : "l") + file.getName(), file.getName(), file.lastModified(), uri, folder);
    }

    @RequiresApi(29)
    private List<Take> sharedTakes(Uri uri) throws IOException {
        String[] columns = {MediaStore.Audio.Media._ID, MediaStore.Audio.Media.DISPLAY_NAME,
                MediaStore.Audio.Media.DATE_ADDED, MediaStore.Audio.Media.RELATIVE_PATH};
        String[] folders = sharedFolders();
        String where = MediaStore.Audio.Media.RELATIVE_PATH + (folders.length == 1 ? " = ?" : " IN (?, ?)")
                + " AND " + MediaStore.Audio.Media.IS_PENDING + " = 0";
        List<Take> takes = new ArrayList<>();
        try (Cursor rows = resolver.query(uri, columns, where, folders, null)) {
            if (rows == null) throw new IOException("Cannot read recording folder");
            while (rows.moveToNext()) {
                long id = rows.getLong(0);
                takes.add(new Take("m" + id, rows.getString(1), rows.getLong(2) * 1000,
                        ContentUris.withAppendedId(collection(), id), rows.getString(3)));
            }
        }
        return takes;
    }

    private void addFiles(List<Take> takes, File directory, String folder) {
        File[] files = directory.listFiles((dir, name) -> name.matches("TractoLab_[0-9_-]+[.]wav"));
        if (files != null) for (File file : files) {
            if (file.isFile()) takes.add(fileTake(file, folder));
        }
    }

    JSONArray list() throws IOException, JSONException {
        List<Take> takes = new ArrayList<>();
        addFiles(takes, privateFolder, "");
        if (canReadLegacy()) addFiles(takes, legacyFolder(), MUSIC);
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
        if (id != null && id.matches("[pl]TractoLab_[0-9_-]+[.]wav")) {
            boolean legacy = id.startsWith("l");
            if (legacy && !canReadLegacy()) throw new FileNotFoundException("Folder access unavailable");
            File file = new File(legacy ? legacyFolder() : privateFolder, id.substring(1));
            if (file.isFile()) return fileTake(file, legacy ? MUSIC : "");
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
