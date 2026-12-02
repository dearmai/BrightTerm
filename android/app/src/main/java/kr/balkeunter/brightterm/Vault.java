package kr.balkeunter.brightterm;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;

/** Entire profile file (including addresses and keys) is encrypted with a device-bound key. */
final class Vault {
    private final AtomicFile file;
    private final SecretKey key;
    Vault(Context context) throws Exception {
        file = new AtomicFile(new File(context.getFilesDir(), "profiles.enc"));
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        String alias = "brightterm.profiles.v1";
        if (!store.containsAlias(alias)) {
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
            generator.generateKey();
        }
        key = (SecretKey) store.getKey(alias, null);
    }
    /** 데스크톱에서 정한 SSH 경로 — 서버 안에 적은 베스천·프록시(비밀값 포함) */
    static final String[] ROUTE = {"jump", "proxy"};
    Runnable onChange = () -> {};
    synchronized JSONObject readState() throws Exception {
        if (!file.getBaseFile().exists()) return new JSONObject().put("profiles", new JSONArray());
        return decodeState(file.readFully());
    }
    private JSONObject decodeState(byte[] encoded) throws Exception {
        ByteBuffer bytes = ByteBuffer.wrap(encoded);
        byte[] iv = new byte[12]; bytes.get(iv);
        byte[] encrypted = new byte[bytes.remaining()]; bytes.get(encrypted);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
        String plain = new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
        return plain.trim().startsWith("[") ? new JSONObject().put("profiles", new JSONArray(plain)) : new JSONObject(plain);
    }
    synchronized JSONArray read() throws Exception { return readState().getJSONArray("profiles"); }
    synchronized void write(JSONArray profiles) throws Exception {
        JSONObject state = readState(); state.put("profiles", profiles); writeState(state); onChange.run();
    }
    synchronized void writeState(JSONObject state) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key);
        byte[] encrypted = cipher.doFinal(state.toString().getBytes(StandardCharsets.UTF_8));
        FileOutputStream stream = file.startWrite();
        try { stream.write(cipher.getIV()); stream.write(encrypted); file.finishWrite(stream); }
        catch (Exception error) { file.failWrite(stream); throw error; }
    }
    synchronized JSONObject find(String id) throws Exception {
        JSONArray profiles = read();
        for (int i = 0; i < profiles.length(); i++) if (profiles.getJSONObject(i).getString("id").equals(id)) return profiles.getJSONObject(i);
        throw new IllegalArgumentException("저장된 서버를 찾을 수 없습니다.");
    }
    synchronized JSONArray publicProfiles() throws Exception {
        JSONArray profiles = read();
        for (int i = 0; i < profiles.length(); i++) {
            JSONObject p = profiles.getJSONObject(i);
            p.put("hasKey", !p.optString("privateKey").isEmpty());
            p.put("hasRdpPassword", !p.optString("rdpPassword").isEmpty());
            p.remove("password"); p.remove("privateKey"); p.remove("passphrase"); p.remove("rdpPassword");
            // 경로(베스천·프록시)는 주소만 화면에 — 비밀값은 접속할 때 서비스가 저장본에서 읽는다
            JSONObject jump = p.optJSONObject("jump"), proxy = p.optJSONObject("proxy");
            if (jump != null) { jump.remove("password"); jump.remove("privateKey"); jump.remove("passphrase"); }
            if (proxy != null) proxy.remove("password");
        }
        return profiles;
    }
    synchronized void save(JSONObject profile) throws Exception {
        JSONArray profiles = read();
        for (int i = 0; i < profiles.length(); i++) {
            JSONObject old = profiles.getJSONObject(i);
            if (old.getString("id").equals(profile.getString("id"))) {
                for (String secret : new String[]{"password", "privateKey", "passphrase", "rdpPassword"})
                    if (profile.optString(secret).isEmpty()) profile.put(secret, old.optString(secret));
                for (String field : new String[]{"persist", "persistName", "persistMouse", "termType", "encoding", "keys", "terminalPreset", "os", "rdp", "jumpHostId", "directSsh"}) if (!profile.has(field) && old.has(field)) profile.put(field, old.get(field));
                // 베스천·프록시는 동기화로만 바뀐다 — 화면 사본(비밀값 없음)이 저장본을 덮지 않게
                for (String field : ROUTE) { if (old.has(field)) profile.put(field, old.get(field)); else profile.remove(field); }
                if (old.has("unsupported")) profile.put("unsupported", old.get("unsupported"));
                profiles.put(i, profile); write(profiles); return;
            }
        }
        profiles.put(profile); write(profiles);
    }
    synchronized void backup(Context context) throws Exception {
        if (!file.getBaseFile().exists()) return;
        File directory = new File(context.getFilesDir(), "sync-backups");
        if (!directory.isDirectory() && !directory.mkdirs()) throw new java.io.IOException("백업 폴더 생성 실패");
        FileOutputStream stream = new FileOutputStream(new File(directory, System.currentTimeMillis() + ".enc"));
        try { stream.write(file.readFully()); stream.getFD().sync(); } finally { stream.close(); }
        File[] backups = directory.listFiles();
        if (backups != null) {
            java.util.Arrays.sort(backups, java.util.Comparator.comparing(File::getName));
            for (int i = 0; i < backups.length - 10; i++) if (!backups[i].delete()) break;
        }
    }
    synchronized boolean hasBackup(Context context) {
        File[] files = new File(context.getFilesDir(), "sync-backups").listFiles((dir,name) -> name.matches("[0-9]+\\.enc"));
        return files != null && files.length > 0;
    }
    synchronized void restoreBackup(Context context) throws Exception {
        File[] files = new File(context.getFilesDir(), "sync-backups").listFiles((dir,name) -> name.matches("[0-9]+\\.enc"));
        if (files == null || files.length == 0) throw new IllegalArgumentException("복원할 백업이 없습니다.");
        java.util.Arrays.sort(files, java.util.Comparator.comparing(File::getName));
        JSONObject restored = decodeState(java.nio.file.Files.readAllBytes(files[files.length - 1].toPath()));
        restored.getJSONArray("profiles");
        JSONObject sync = restored.optJSONObject("sync");
        if (sync != null && sync.optJSONObject("config") != null) sync.getJSONObject("config").put("enabled", false);
        backup(context); writeState(restored);
    }
    synchronized void delete(String id) throws Exception {
        JSONArray profiles = read();
        for (int i = profiles.length() - 1; i >= 0; i--) if (profiles.getJSONObject(i).getString("id").equals(id)) profiles.remove(i);
        write(profiles);
    }
}
