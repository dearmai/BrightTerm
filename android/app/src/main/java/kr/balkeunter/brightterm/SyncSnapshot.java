package kr.balkeunter.brightterm;

import org.json.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Edits only Android-owned fields; preserves unsupported desktop hosts, groups and credentials. */
final class SyncSnapshot {
    private static final String[] SECRETS = {"password", "privateKey", "passphrase"};
    /** 서버 편집 → 터미널: 터미널 종류·인코딩·키 코드·고른 템플릿 */
    static final String[] TERMINAL = {"termType", "encoding", "keys", "terminalPreset"};
    private static void terminal(JSONObject p, JSONObject h) throws Exception {
        p.put("termType", h.optString("termType", "xterm-256color")).put("encoding", h.optString("encoding", "utf-8"));
        if (h.optJSONObject("keys") != null) p.put("keys", new JSONObject(h.getJSONObject("keys").toString()));
        if (!h.optString("terminalPreset").isEmpty()) p.put("terminalPreset", h.getString("terminalPreset"));
    }
    /** 서버 OS·원격 데스크톱 설정과 경로 정보(점프 호스트) — RDP 는 SSH 를 못 쓰는 서버(점프 호스트 경유)에서도 쓴다 */
    private static void remote(JSONObject p, JSONObject h) throws Exception {
        if (!h.optString("os").isEmpty()) p.put("os", h.getString("os")); else p.remove("os");
        if (h.optJSONObject("rdp") != null) p.put("rdp", new JSONObject(h.getJSONObject("rdp").toString())); else p.remove("rdp");
        p.put("jumpHostId", h.isNull("jumpHostId") ? "" : h.optString("jumpHostId", ""));
        p.put("directSsh", h.isNull("jumpHostId") && h.isNull("jump") && h.isNull("proxy"));
    }
    /** 동기화 볼트의 계정 비밀번호 — RDP 전용 비밀번호(rdp.credentialId)를 접속할 때만 꺼낸다 */
    static String credentialPassword(JSONObject state, String credentialId) throws Exception {
        JSONObject c = credential(state, credentialId);
        return c == null ? "" : c.optString("password", "");
    }
    /** 동기화 볼트의 계정 항목(복호화) — 없으면 null */
    private static JSONObject credential(JSONObject state, String credentialId) throws Exception {
        if (credentialId == null || credentialId.isEmpty()) return null;
        JSONObject sync = state.optJSONObject("sync");
        if (sync == null || !sync.has("vaultKey") || sync.optJSONObject("portable") == null) return null;
        byte[] key = SyncCrypto.bytes(sync.getString("vaultKey"));
        try {
            JSONArray items = sync.getJSONObject("portable").getJSONObject("vault").getJSONArray("items");
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.getJSONObject(i);
                if (item.getString("id").equals(credentialId))
                    return new JSONObject(new String(SyncCrypto.open(key, item, credentialId), StandardCharsets.UTF_8));
            }
            return null;
        } finally { Arrays.fill(key, (byte)0); }
    }
    interface Credentials { JSONObject get(String id) throws Exception; }
    private static boolean hasRoute(JSONObject h) {
        JSONObject j = h.optJSONObject("jump"), x = h.optJSONObject("proxy");
        return j != null && !j.optString("host").isEmpty() || x != null && !x.optString("host").isEmpty();
    }
    /** SSH 경로 — 서버 안에 적은 베스천(jump)과 프록시(proxy). 비밀값은 동기화 볼트 계정에서 꺼내 기기 저장소(암호화)에 둔다 */
    private static void route(JSONObject p, JSONObject h, Credentials credentials) throws Exception {
        JSONObject j = h.optJSONObject("jump");
        if (j != null && !j.optString("host").isEmpty()) {
            JSONObject jump = new JSONObject().put("host", j.getString("host")).put("port", j.optInt("port", 22) > 0 ? j.optInt("port", 22) : 22)
                .put("username", j.optString("username", ""));
            JSONObject c = credentials.get(j.isNull("credentialId") ? "" : j.optString("credentialId", ""));
            if (c != null) {
                for (String secret : SECRETS) jump.put(secret, c.optString(secret, ""));
                if (jump.getString("username").isEmpty()) jump.put("username", c.optString("username", ""));
            }
            p.put("jump", jump);
        } else p.remove("jump");
        JSONObject x = h.optJSONObject("proxy");
        if (x != null && !x.optString("host").isEmpty()) {
            JSONObject proxy = new JSONObject().put("type", x.optString("type", "socks5")).put("host", x.getString("host")).put("port", x.optInt("port", 0))
                .put("username", x.optString("username", "")).put("insecure", x.optBoolean("insecure", false));
            JSONObject c = credentials.get(x.isNull("credentialId") ? "" : x.optString("credentialId", ""));
            if (c != null) proxy.put("password", c.optString("password", ""));
            p.put("proxy", proxy);
        } else p.remove("proxy");
    }
    static JSONObject create(String password, byte[] key) throws Exception {
        JSONObject kdf = SyncCrypto.kdf(); byte[] kek = SyncCrypto.derive(password, kdf);
        try {
            JSONObject vault = new JSONObject().put("version", 1).put("kdf", kdf)
                .put("wrapped", SyncCrypto.seal(kek, key, "vault-key")).put("items", new JSONArray());
            return new JSONObject().put("version", 1).put("groups", new JSONArray()).put("hosts", new JSONArray()).put("vault", vault);
        } finally { Arrays.fill(kek, (byte)0); }
    }
    static JSONArray project(JSONObject snapshot, byte[] key) throws Exception {
        Map<String, JSONObject> credentials = new HashMap<>();
        JSONArray items = snapshot.getJSONObject("vault").getJSONArray("items");
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.getJSONObject(i);
            credentials.put(item.getString("id"), new JSONObject(new String(SyncCrypto.open(key, item, item.getString("id")), StandardCharsets.UTF_8)));
        }
        JSONArray profiles = new JSONArray(), hosts = snapshot.getJSONArray("hosts");
        for (int i = 0; i < hosts.length(); i++) {
            JSONObject h = hosts.getJSONObject(i); if (!"ssh".equals(h.getString("protocol"))) continue;
            JSONObject credential = credentials.get(h.optString("credentialId"));
            JSONObject p = new JSONObject().put("id", h.getString("id")).put("name", h.getString("alias"))
                .put("host", h.getString("host")).put("port", h.getInt("port")).put("username", h.getString("username"))
                .put("command", h.optString("startupCommand", "")).put("persist", h.optBoolean("persist", false))
                .put("persistName", h.optString("persistName", "")).put("persistMouse", h.optBoolean("persistMouse", true));
            terminal(p, h);
            remote(p, h);
            route(p, h, id -> id == null || id.isEmpty() ? null : credentials.get(id));
            if (credential != null) {
                for (String secret : SECRETS) p.put(secret, credential.optString(secret, ""));
                if (p.getString("username").isEmpty()) p.put("username", credential.optString("username", ""));
            }
            String unsupported = unsupported(h);
            if (!unsupported.isEmpty()) p.put("unsupported", unsupported);
            profiles.put(p);
        }
        return profiles;
    }
    static JSONObject build(JSONObject original, JSONArray baseline, JSONArray profiles, byte[] key) throws Exception {
        JSONObject snapshot = new JSONObject(original.toString());
        JSONArray hosts = snapshot.getJSONArray("hosts"), items = snapshot.getJSONObject("vault").getJSONArray("items");
        Map<String, JSONObject> before = indexed(baseline), current = indexed(profiles);
        for (int i = hosts.length() - 1; i >= 0; i--) {
            JSONObject host = hosts.getJSONObject(i);
            if (before.containsKey(host.getString("id")) && !current.containsKey(host.getString("id"))) hosts.remove(i);
        }
        Map<String, JSONObject> existing = indexed(hosts);
        for (int i = 0; i < profiles.length(); i++) {
            JSONObject p = profiles.getJSONObject(i), old = before.get(p.getString("id")), host = existing.get(p.getString("id"));
            boolean fresh = host == null;
            if (fresh) {
                host = new JSONObject().put("id", p.getString("id")).put("groupId", JSONObject.NULL).put("protocol", "ssh")
                    .put("authType", "ask").put("tags", new JSONArray()).put("forwards", new JSONArray())
                    .put("encoding", "utf-8").put("termType", "xterm-256color").put("keepaliveSec", 30).put("sort", hosts.length());
                hosts.put(host);
            }
            String[][] fields = {{"name", "alias"}, {"host", "host"}, {"port", "port"}, {"username", "username"}, {"command", "startupCommand"}, {"persist", "persist"}, {"persistName", "persistName"}, {"persistMouse", "persistMouse"}};
            for (String[] field : fields) if (fresh || changed(p, old, field[0])) host.put(field[1], p.opt(field[0]) == null ? (field[0].equals("persist") ? false : field[0].equals("persistMouse") ? true : "") : p.opt(field[0]));
            for (String field : TERMINAL) if (fresh || changed(p, old, field)) {
                if (p.opt(field) == null) host.remove(field); else host.put(field, p.get(field));
            }
            for (String field : new String[]{"os", "rdp"}) if (fresh || changed(p, old, field)) {
                if (p.opt(field) == null) host.remove(field); else host.put(field, p.get(field) instanceof JSONObject ? new JSONObject(p.get(field).toString()) : p.get(field));
            }
            // Android 에서 RDP 전용 비밀번호를 새로 넣으면 새 계정 항목으로(다른 서버와 같이 쓰던 계정을 바꾸지 않게)
            if (!p.optString("rdpPassword").isEmpty() && (fresh || changed(p, old, "rdpPassword"))) {
                JSONObject rdp = host.optJSONObject("rdp") == null ? new JSONObject() : host.getJSONObject("rdp");
                String user = rdp.optString("username", p.optString("username", ""));
                String id = UUID.randomUUID().toString();
                JSONObject item = SyncCrypto.seal(key, new JSONObject().put("username", user).put("password", p.getString("rdpPassword")).toString().getBytes(StandardCharsets.UTF_8), id);
                item.put("id", id).put("name", p.optString("name", p.optString("host")) + " RDP").put("kind", "password").put("username", user).put("updatedAt", System.currentTimeMillis());
                items.put(item);
                rdp.put("credentialId", id).put("auth", "own");
                host.put("rdp", rdp);
            }
            if (host.optString("encoding", "").isEmpty()) host.put("encoding", "utf-8");
            if (host.optString("termType", "").isEmpty()) host.put("termType", "xterm-256color");
            boolean secretsChanged = fresh;
            for (String secret : SECRETS) secretsChanged |= changed(p, old, secret);
            if (secretsChanged) {
                JSONObject secret = new JSONObject().put("username", p.optString("username", ""));
                for (String name : SECRETS) if (!p.optString(name, "").isEmpty()) secret.put(name, p.getString(name));
                // A distinct item avoids changing another host that shares a desktop credential.
                String id = UUID.randomUUID().toString();
                JSONObject item = SyncCrypto.seal(key, secret.toString().getBytes(StandardCharsets.UTF_8), id);
                item.put("id", id).put("name", p.optString("name", p.optString("host")))
                    .put("kind", p.optString("privateKey", "").isEmpty() ? "password" : "key")
                    .put("username", p.optString("username", "")).put("updatedAt", System.currentTimeMillis());
                items.put(item); host.put("credentialId", id).put("authType", item.getString("kind"));
            }
        }
        SyncCrypto.validateSnapshot(snapshot); return snapshot;
    }
    private static String unsupported(JSONObject h) throws Exception {
        if (h.optJSONArray("forwards") != null && h.getJSONArray("forwards").length() > 0)
            return "이 서버의 포트 포워딩 설정은 Android에서 아직 지원하지 않습니다. 데스크톱 설정은 동기화에 보존됩니다.";
        JSONObject x = h.optJSONObject("proxy");
        if (x != null && !x.optString("host").isEmpty() && "https".equals(x.optString("type")) && x.optBoolean("insecure", false))
            return "인증서 확인을 건너뛰는 HTTPS 프록시는 Android에서 지원하지 않습니다. 데스크톱 설정은 동기화에 보존됩니다.";
        return "";
    }
    static void upgrade(Vault vault) throws Exception {
        synchronized (vault) {
            JSONObject state = vault.readState(), sync = state.optJSONObject("sync");
            JSONArray profiles = state.getJSONArray("profiles"); String oldHash = SyncCrypto.digest(profiles);
            JSONObject portable = sync == null ? null : sync.optJSONObject("portable");
            Map<String, JSONObject> hosts = portable == null ? new HashMap<>() : indexed(portable.getJSONArray("hosts"));
            Credentials credentials = id -> credential(state, id);
            boolean changed = upgradeProfiles(profiles, hosts, credentials);
            if (sync != null && sync.optJSONArray("projection") != null) changed |= upgradeProfiles(sync.getJSONArray("projection"), hosts, credentials);
            if (changed) {
                if (sync != null && oldHash.equals(sync.optString("localDigest"))) sync.put("localDigest", SyncCrypto.digest(profiles));
                vault.writeState(state);
            }
        }
    }
    private static boolean upgradeProfiles(JSONArray profiles, Map<String, JSONObject> hosts, Credentials credentials) throws Exception {
        String before = profiles.toString();
        for (int i = 0; i < profiles.length(); i++) {
            JSONObject p = profiles.getJSONObject(i), h = hosts.get(p.getString("id"));
            if (!p.has("persist")) p.put("persist", h != null && h.optBoolean("persist", false));
            if (!p.has("persistName")) p.put("persistName", h == null ? "" : h.optString("persistName", ""));
            if (!p.has("persistMouse")) p.put("persistMouse", h == null || h.optBoolean("persistMouse", true));
            if (!p.has("encoding") && h != null) terminal(p, h);
            if (!p.has("directSsh") && h != null) remote(p, h);
            // 경로 지원 전에 가져온 서버 — 베스천·프록시를 채운다(비밀값은 동기화 볼트에서)
            if (h != null && hasRoute(h) && !p.has("jump") && !p.has("proxy")) route(p, h, credentials);
            if (h != null) { String reason = unsupported(h); if (reason.isEmpty()) p.remove("unsupported"); else p.put("unsupported", reason); }
        }
        return !before.equals(profiles.toString());
    }
    private static boolean changed(JSONObject value, JSONObject previous, String field) {
        return previous == null || !Objects.equals(value.optString(field, ""), previous.optString(field, ""));
    }
    private static Map<String, JSONObject> indexed(JSONArray array) throws Exception {
        Map<String, JSONObject> map = new HashMap<>();
        for (int i = 0; i < array.length(); i++) { JSONObject value = array.getJSONObject(i); map.put(value.getString("id"), value); }
        return map;
    }
}
