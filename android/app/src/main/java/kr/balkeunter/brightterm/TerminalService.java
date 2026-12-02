package kr.balkeunter.brightterm;

import android.app.*;
import android.content.Intent;
import android.net.Uri;
import android.os.*;
import android.util.Base64;
import com.jcraft.jsch.*;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.*;

/** Owns sockets independently of the Activity so window resize/display changes preserve sessions. */
public class TerminalService extends Service {
    interface Listener {
        void event(JSONObject event); boolean trust(String host, String fingerprint); String chooseTmux(String host, List<String> names, java.util.function.BooleanSupplier alive);
        /** 원격 데스크톱 서버 인증서 — 처음 보거나(old null) 바뀌었으면 묻는다 */
        default boolean trustCertificate(String hostPort, String fingerprint, String old) { return false; }
    }
    private volatile RdpSessions rdp;
    private final Handler lifecycle = new Handler(Looper.getMainLooper());
    private PowerManager.WakeLock sessionWakeLock;
    private boolean destroyed;
    /** 원격 데스크톱 연결 — 경로의 SSH 세션을 이 서비스가 쥐고 있어 화면이 다시 만들어져도 유지된다 */
    synchronized RdpSessions rdp() { if (rdp == null) rdp = new RdpSessions(this); return rdp; }
    volatile Listener listener;
    final ExecutorService workers = Executors.newCachedThreadPool();
    private final Map<String, Connection> connections = new ConcurrentHashMap<>();
    private final Object trustLock = new Object();
    private final IBinder binder = new LocalBinder();
    class LocalBinder extends Binder { TerminalService service() { return TerminalService.this; } }
    static class Connection {
        String id, name, state = "connecting";
        volatile Session session;
        volatile ChannelShell shell;
        volatile OutputStream input;
        volatile boolean closed;
        /** 화면 복귀 검사에서 끊긴 것으로 판정 — 오류 알림 없이 끊김으로 표시 */
        volatile boolean stale;
        volatile ExecutorService writes = Executors.newSingleThreadExecutor();
        /** 다시 접속·같은 서버 새 탭에 쓰는 접속 정보와 붙었던 tmux 세션 */
        JSONObject profile;
        volatile String tmux;
        /** SFTP 확인 결과 — 화면을 다시 붙일 때 다시 보낸다 */
        volatile String sftp = "checking";
        /** 자동 실행 명령을 한 줄씩 보낼 때 — 마지막 출력 시각과 끝부분(비밀번호 프롬프트 확인) */
        volatile long lastOutput;
        final StringBuilder tail = new StringBuilder();
        int cols = 80, rows = 24;
        // 서버별 키 코드·인코딩 (서버 편집 → 터미널)
        volatile JSONObject keys;
        volatile java.nio.charset.Charset charset = StandardCharsets.UTF_8;
        /** 탭 메뉴의 접속 상세 로그 — 다시 접속해도 이어서 쌓는다 */
        final ConnectLog log = new ConnectLog();
        TermCompat.Decoder decoder;
        final ByteArrayOutputStream history = new ByteArrayOutputStream();
        synchronized void remember(byte[] bytes) {
            if (history.size() + bytes.length > 512 * 1024) {
                byte[] old = history.toByteArray(); history.reset();
                int keep = Math.min(old.length, 256 * 1024);
                history.write(old, old.length - keep, keep);
            }
            history.write(bytes, 0, bytes.length);
        }
        synchronized String replay() { return Base64.encodeToString(history.toByteArray(), Base64.NO_WRAP); }
        /** 이 연결이 연 SSH 세션 — 점프 호스트들과 목적지(마지막). 닫을 때 역순으로 */
        final List<Session> chain = new CopyOnWriteArrayList<>();
        void close() {
            closed = true; writes.shutdownNow(); if (shell != null) shell.disconnect(); if (session != null) session.disconnect();
            Routes.close(chain); chain.clear();
        }
    }
    @Override public void onCreate() {
        super.onCreate();
        ((NotificationManager)getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(
            new NotificationChannel("sessions", "SSH · RDP 연결", NotificationManager.IMPORTANCE_LOW));
        sessionWakeLock = ((PowerManager)getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "BrightTerm:Sessions");
        sessionWakeLock.setReferenceCounted(false);
    }
    @Override public IBinder onBind(Intent intent) { return binder; }
    @Override protected void dump(FileDescriptor fd, PrintWriter writer, String[] args) {
        writer.println("sessions: ssh=" + sshCount() + " rdp=" + (rdp == null ? 0 : rdp.activeCount())
            + " wake=" + (sessionWakeLock != null && sessionWakeLock.isHeld()));
    }
    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && "disconnect".equals(intent.getAction())) {
            for (Connection c : connections.values()) c.close(); connections.clear();
            if (rdp != null) rdp.closeAll();
            emit("reset", "", ""); refreshSessions(); return START_NOT_STICKY;
        }
        updateNotification(); sessionsChanged(); return START_NOT_STICKY;
    }
    private int sshCount() {
        int count = 0;
        for (Connection c : connections.values()) if (!c.closed) count++;
        return count;
    }
    /** All foreground/wake-lock changes run on the service's main thread. */
    void sessionsChanged() { lifecycle.post(this::refreshSessions); }
    private void refreshSessions() {
        if (destroyed) return;
        if (sshCount() + (rdp == null ? 0 : rdp.activeCount()) == 0) {
            if (sessionWakeLock.isHeld()) sessionWakeLock.release();
            stopForeground(STOP_FOREGROUND_REMOVE); stopSelf();
        } else updateNotification();
    }
    @android.annotation.SuppressLint("WakelockTimeout") // User-owned sessions have no fixed duration; release on last disconnect/failure/destruction.
    private void updateNotification() {
        if (destroyed) return;
        int ssh = sshCount(), remote = rdp == null ? 0 : rdp.activeCount();
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent content = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, TerminalService.class).setAction("disconnect"), PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new Notification.Builder(this, "sessions").setSmallIcon(kr.balkeunter.brightterm.R.drawable.ic_terminal)
            .setContentTitle("BrightTerm").setContentText("연결 유지 중 · SSH " + ssh + "개 · RDP " + remote + "개")
            .setContentIntent(content).setOngoing(true).addAction(new Notification.Action.Builder(null, "모두 연결 끊기", stop).build()).build();
        startForeground(1, notification);
        if (ssh + remote > 0 && !sessionWakeLock.isHeld()) sessionWakeLock.acquire();
    }
    synchronized void emit(String type, String id, String value) {
        try { Listener l = listener; if (l != null) l.event(new JSONObject().put("type", type).put("id", id).put("value", value)); }
        catch (JSONException ignored) { }
    }
    synchronized void attach(Listener l) {
        listener = l;
        for (Connection c : connections.values()) {
            emit("session", c.id, c.name); emit("data", c.id, c.replay()); emit("state", c.id, c.state); emit("sftp", c.id, c.sftp);
        }
    }
    void connect(JSONObject profile, int cols, int rows) {
        startForegroundService(new Intent(this, TerminalService.class));
        Connection c = new Connection(); c.id = UUID.randomUUID().toString();
        c.name = profile.optString("name", profile.optString("host")); c.cols = cols; c.rows = rows;
        c.profile = profile;
        c.keys = profile.optJSONObject("keys"); c.charset = TermCompat.charset(profile.optString("encoding", "utf-8"));
        connections.put(c.id, c); emit("session", c.id, c.name); updateNotification();
        start(c);
    }
    /** 끊긴 탭에서 같은 접속 정보로 다시 접속한다 — tmux 를 썼으면 그 세션에 다시 붙는다 */
    void reconnect(String id, int cols, int rows) {
        Connection c = connections.get(id);
        if (c == null || !"disconnected".equals(c.state)) return;
        c.cols = Math.max(2, cols); c.rows = Math.max(1, rows);
        c.closed = false; c.stale = false; c.sftp = "checking"; c.session = null; c.shell = null; c.input = null;
        startForegroundService(new Intent(this, TerminalService.class));
        updateNotification();
        c.writes = Executors.newSingleThreadExecutor();
        start(c);
    }
    String connectLog(String id) {
        Connection c = connections.get(id);
        return c == null ? "" : c.log.text();
    }
    /** 같은 서버를 새 탭으로 */
    void duplicate(String id, int cols, int rows) {
        Connection c = connections.get(id);
        if (c != null) connect(c.profile, cols, rows);
    }
    /** 화면 복귀 때 세션 검사 — 잠든 동안 끊긴 TCP 는 읽기가 멈춰 있을 뿐이라 채널을 열어 본다 */
    void check() {
        for (Connection c : connections.values()) {
            if (!"connected".equals(c.state)) continue;
            workers.execute(() -> {
                Session session = c.session;
                boolean alive = session != null && session.isConnected() && c.shell != null && !c.shell.isClosed();
                if (alive) {
                    ChannelExec probe = null;
                    try { probe = (ChannelExec)session.openChannel("exec"); probe.setCommand("true"); probe.connect(5000); }
                    catch (Exception error) { alive = false; }
                    finally { if (probe != null) probe.disconnect(); }
                }
                if (!alive && !c.closed) { c.stale = true; c.close(); }
            });
        }
    }
    private static String name(JSONObject p) { String n = p.optString("name"); return n.isEmpty() ? p.optString("host") : n; }
    /** 점프 호스트 프로필 — 서버 안에 적은 베스천(jump) 또는 저장된 서버(jumpHostId). 없으면 null.
     *  프록시는 이 기기에서 나가는 첫 연결에 쓴다: 점프 호스트에 프록시가 없으면 이 서버의 것을 물려준다 (ssh.ts openRoute) */
    JSONObject jumpOf(JSONObject profile) throws Exception {
        JSONObject inline = profile.optJSONObject("jump"), jump;
        if (inline != null && !inline.optString("host").trim().isEmpty()) {
            jump = new JSONObject(inline.toString()).put("id", profile.optString("id") + ":jump")
                .put("name", name(profile) + " 베스천 (" + inline.getString("host") + ")");
        } else {
            String id = profile.optString("jumpHostId");
            if (id.isEmpty()) return null;
            Vault vault = ((BrightTermApp)getApplication()).vault;
            if (vault == null) throw new IllegalStateException("저장소를 열 수 없습니다");
            try { jump = new JSONObject(vault.find(id).toString()); }
            catch (IllegalArgumentException missing) { throw new IllegalArgumentException("점프 호스트가 Android 서버 목록에 없습니다 (SSH 서버만 가져옵니다)"); }
        }
        JSONObject proxy = Routes.proxyConfig(profile);
        if (proxy != null && Routes.proxyConfig(jump) == null) jump.put("proxy", proxy);
        return jump;
    }
    /** 접속·인증까지 마친 SSH 세션 — 점프 호스트(여러 단계)·프록시를 거친다. 거친 세션과 목적지 세션이 chain 에 쌓인다(실패해도 — 부른 쪽이 Routes.close) */
    Session open(JSONObject profile, String name, Rdp.Log log, java.util.function.BooleanSupplier cancelled, List<Session> chain) throws Exception {
        return open(profile, name, log, cancelled, chain, 0);
    }
    private Session open(JSONObject profile, String name, Rdp.Log log, java.util.function.BooleanSupplier cancelled, List<Session> chain, int depth) throws Exception {
        if (depth > 4) throw new IllegalArgumentException("점프 호스트 체인이 너무 깁니다");
        Proxy via = null;
        JSONObject jump = jumpOf(profile);
        if (jump != null) {
            String jn = name(jump);
            log.add("점프 호스트 " + jn + " (" + jump.optString("username") + "@" + RdpGateway.hostPort(jump.optString("host"), jump.optInt("port", 22)) + ") 경유 중...");
            Session gateway = open(jump, jn, m -> log.add("[" + jn + "] " + m), cancelled, chain, depth + 1);
            if (cancelled.getAsBoolean()) throw new InterruptedIOException("연결 취소");
            via = new Routes.Forward(gateway);
        } else if (Routes.proxyConfig(profile) != null) {
            log.add("프록시 " + Routes.proxyLabel(profile.getJSONObject("proxy")) + " 경유 중...");
            via = Routes.proxy(profile.getJSONObject("proxy"));
        }
        Session session = prepareSession(profile, name, log, cancelled);
        if (via != null) session.setProxy(via);
        chain.add(session);
        session.connect(25000);
        return session;
    }
    /** SSH 세션 준비(연결 전) — 터미널과 원격 데스크톱 경로(점프 호스트·SSH 터널)가 같이 쓴다 */
    Session prepareSession(JSONObject profile, String name, Rdp.Log log, java.util.function.BooleanSupplier cancelled) throws Exception {
        JSch jsch = new JSch();
        // ssh -v 에 해당 — 알고리즘 협상·인증 방식·끊김. 비밀번호와 터미널 입출력은 찍지 않는다
        jsch.setInstanceLogger(new com.jcraft.jsch.Logger() {
            @Override public boolean isEnabled(int level) { return true; }
            @Override public void log(int level, String message) { log.add(message); }
        });
        File known = new File(getFilesDir(), "known_hosts");
        synchronized (trustLock) { if (!known.exists() && !known.createNewFile()) throw new IOException("호스트 키 파일 생성 실패"); jsch.setKnownHosts(known.getAbsolutePath()); }
        String privateKey = profile.optString("privateKey");
        if (!privateKey.isEmpty()) jsch.addIdentity(name, privateKey.getBytes(StandardCharsets.UTF_8), null, profile.optString("passphrase").getBytes(StandardCharsets.UTF_8));
        // Verify against persistent known_hosts; changed keys are always rejected.
        HostKeyRepository repository = jsch.getHostKeyRepository();
        jsch.setHostKeyRepository(new HostKeyRepository() {
            @Override public int check(String host, byte[] key) {
                synchronized (trustLock) {
                    int result = repository.check(host, key);
                    if (result != NOT_INCLUDED) return result;
                    try {
                        String fingerprint = "SHA256:" + Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(key), Base64.NO_WRAP | Base64.NO_PADDING);
                        Listener l = listener;
                        if (l == null || !l.trust(host, fingerprint) || cancelled.getAsBoolean()) return NOT_INCLUDED;
                        repository.add(new HostKey(host, key), null); return OK;
                    } catch (Exception error) { return NOT_INCLUDED; }
                }
            }
            @Override public void add(HostKey key, UserInfo ui) { synchronized (trustLock) { repository.add(key, ui); } }
            @Override public void remove(String host, String type) { }
            @Override public void remove(String host, String type, byte[] key) { }
            @Override public String getKnownHostsRepositoryID() { return repository.getKnownHostsRepositoryID(); }
            @Override public HostKey[] getHostKey() { return repository.getHostKey(); }
            @Override public HostKey[] getHostKey(String host, String type) { return repository.getHostKey(host, type); }
        });
        Session session = jsch.getSession(profile.getString("username"), profile.getString("host"), profile.optInt("port", 22));
        session.setConfig("StrictHostKeyChecking", "yes");
        session.setConfig("PreferredAuthentications", "publickey,password,keyboard-interactive");
        String password = profile.optString("password"); session.setPassword(password);
        session.setUserInfo(new PasswordInfo(password));
        session.setServerAliveInterval(15000); session.setServerAliveCountMax(3);
        return session;
    }
    private void start(Connection c) {
        JSONObject profile = c.profile;
        c.state = "connecting"; c.decoder = new TermCompat.Decoder(c.charset);
        emit("state", c.id, c.state);
        workers.execute(() -> {
            try {
                c.log.add("접속 시작: " + profile.optString("username") + "@" + profile.optString("host") + ":" + profile.optInt("port", 22));
                c.session = open(profile, c.name, c.log::add, () -> c.closed, c.chain);
                if (c.closed) return;
                List<String> command;
                if (profile.optBoolean("persist", false) && c.tmux != null) command = Tmux.startup(profile, c.tmux);
                else if (profile.optBoolean("persist", false)) {
                    List<String> names = tmuxSessions(c);
                    Listener l = listener;
                    String choice = l == null ? null : l.chooseTmux(c.name, names, () -> !c.closed);
                    if (choice == null || c.closed) return;
                    if (choice.equals("\0")) command = Tmux.lines(profile);
                    else {
                        String name = choice.isEmpty() ? Tmux.name(profile) : choice;
                        if (choice.isEmpty() && names.contains(name)) name += "-" + UUID.randomUUID().toString().substring(0, 8);
                        c.tmux = name;
                        command = Tmux.startup(profile, name);
                    }
                } else command = Tmux.startup(profile);
                if (c.closed) return;
                c.shell = (ChannelShell)c.session.openChannel("shell");
                String termType = profile.optString("termType", "").trim();
                c.shell.setPtyType(termType.isEmpty() ? "xterm-256color" : termType, c.cols, c.rows, 0, 0);
                c.shell.setTerminalMode(TermCompat.terminalModes(c.keys));
                InputStream output = c.shell.getInputStream(); c.input = c.shell.getOutputStream(); c.shell.connect(15000);
                c.log.add("상태: connected");
                c.state = "connected"; emit("state", c.id, c.state);
                if (!command.isEmpty()) { final List<String> lines = command; workers.execute(() -> typeStartup(c, lines)); }
                workers.execute(() -> checkSftp(c));
                byte[] buffer = new byte[16384]; int count;
                while (!c.closed && (count = output.read(buffer)) != -1) {
                    byte[] bytes = c.decoder.toUtf8(Arrays.copyOf(buffer, count));
                    c.lastOutput = System.currentTimeMillis();
                    if (bytes.length == 0) continue;
                    synchronized (c.tail) {
                        c.tail.append(new String(bytes, StandardCharsets.UTF_8));
                        if (c.tail.length() > 300) c.tail.delete(0, c.tail.length() - 300);
                    }
                    synchronized (TerminalService.this) {
                        c.remember(bytes); emit("data", c.id, Base64.encodeToString(bytes, Base64.NO_WRAP));
                    }
                }
            } catch (Exception error) {
                c.log.add("오류: " + error);
                if (!c.closed) emit("error", c.id, error.getMessage() == null ? "SSH 연결 실패" : error.getMessage());
            } finally { c.log.add("상태: disconnected"); c.close(); c.state = "disconnected"; emit("state", c.id, c.state); sessionsChanged(); }
        });
    }
    /** 다음 줄이 비밀번호로 들어가지 않게 멈출 프롬프트 (sessions.ts SECRET_PROMPT) */
    private static final java.util.regex.Pattern SECRET_PROMPT =
        java.util.regex.Pattern.compile("(password|passphrase|passcode|암호|비밀번호)[^\\n]*[:：]\\s*$", java.util.regex.Pattern.CASE_INSENSITIVE);
    private static final String ANSI = "\u001b\\[[0-9;?]*[ -/]*[@-~]|\u001b\\][^\u0007\u001b]*(\u0007|\u001b\\\\)|\u001b[()][0-9A-Za-z]|\u001b[=>78DEHMc]";
    /** 접속 후 실행 명령을 한 줄씩 — 출력이 300ms 잠잠하면(프롬프트) 다음 줄, 출력이 계속돼도 5초 뒤에는 보낸다 */
    private void typeStartup(Connection c, List<String> lines) {
        ChannelShell shell = c.shell;
        c.lastOutput = System.currentTimeMillis();
        try {
            for (int i = 0; i < lines.size(); i++) {
                long start = System.currentTimeMillis(), min = i == 0 ? 400 : 0;
                while (true) {
                    long now = System.currentTimeMillis();
                    if (now - start >= 5000 || (now - start >= min && now - c.lastOutput >= 300)) break;
                    Thread.sleep(50);
                }
                if (c.closed || c.shell != shell) return;
                String tail; synchronized (c.tail) { tail = c.tail.toString().replaceAll(ANSI, ""); }
                if (i > 0 && SECRET_PROMPT.matcher(tail).find()) {
                    byte[] notice = ("\r\n\u001b[33m● 비밀번호 입력을 기다려 남은 자동 실행 명령 " + (lines.size() - i) + "줄은 보내지 않았습니다\u001b[0m\r\n").getBytes(StandardCharsets.UTF_8);
                    synchronized (this) { c.remember(notice); emit("data", c.id, Base64.encodeToString(notice, Base64.NO_WRAP)); }
                    return;
                }
                input(c.id, lines.get(i) + "\r");
                c.lastOutput = System.currentTimeMillis();
            }
        } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
    }
    /** 서버가 SFTP 서브시스템을 여는지 백그라운드로 확인 (sessions.ts checkSftp).
     *  안 되면 명령 채널을 확인해 되면 셸 명령(cat·ls)으로 파일을 다루고(shell), 그것도 안 되면 파일 버튼을 흐리게 */
    private void checkSftp(Connection c) {
        Session session = c.session;
        emit("sftp", c.id, "checking");
        ChannelSftp sftp = null;
        boolean ok;
        try { sftp = (ChannelSftp)session.openChannel("sftp"); sftp.connect(10000); ok = true; }
        catch (Exception error) { ok = false; }
        finally { if (sftp != null) sftp.disconnect(); }
        boolean shell = !ok && session != null && ShellFiles.available(session);
        if (c.session == session && !c.closed) { c.sftp = ok ? "ok" : shell ? "shell" : "unavailable"; emit("sftp", c.id, c.sftp); }
    }
    private List<String> tmuxSessions(Connection c) throws Exception {
        ChannelExec channel = (ChannelExec)c.session.openChannel("exec");
        try {
            channel.setCommand("if command -v tmux >/dev/null 2>&1; then tmux list-sessions -F '#S' 2>/dev/null; fi");
            InputStream output = channel.getInputStream();
            channel.connect(10000);
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
            while (!c.closed) {
                while (output.available() > 0) {
                    bytes.write(output.read());
                    if (bytes.size() > 65536) throw new IOException("tmux 세션 목록이 너무 큽니다.");
                }
                if (channel.isClosed() && output.available() == 0) break;
                if (System.nanoTime() > deadline) throw new IOException("tmux 세션 조회 시간 초과");
                Thread.sleep(25);
            }
            List<String> names = new ArrayList<>();
            for (String name : bytes.toString("UTF-8").split("\n"))
                if (!name.isEmpty() && !names.contains(name)) names.add(name);
            return names;
        } finally { channel.disconnect(); }
    }
    private static class PasswordInfo implements UserInfo, UIKeyboardInteractive {
        private final String password;
        PasswordInfo(String password) { this.password = password; }
        public String getPassword() { return password; }
        public String getPassphrase() { return null; }
        public boolean promptPassword(String message) { return !password.isEmpty(); }
        public boolean promptPassphrase(String message) { return false; }
        public boolean promptYesNo(String message) { return false; }
        public void showMessage(String message) { }
        public String[] promptKeyboardInteractive(String destination, String name, String instruction, String[] prompts, boolean[] echo) {
            // Only a single password prompt; never guess OTP/challenge answers.
            return prompts.length == 1 && prompts[0].toLowerCase(Locale.ROOT).contains("password") ? new String[]{password} : null;
        }
    }
    void input(String id, String data) {
        Connection c = connections.get(id); if (c == null || c.closed) return;
        try {
            c.writes.execute(() -> { try { if (c.input != null) { c.input.write(TermCompat.mapKeys(data, c.keys).getBytes(c.charset)); c.input.flush(); } } catch (IOException error) { emit("error", id, "입력 전송 실패"); } });
        } catch (RejectedExecutionException ignored) { /* Session closed between lookup and enqueue. */ }
    }
    void resize(String id, int cols, int rows) {
        Connection c = connections.get(id); if (c == null) return;
        c.cols = Math.max(2, Math.min(cols, 500)); c.rows = Math.max(1, Math.min(rows, 300));
        workers.execute(() -> { if (c.shell != null && c.shell.isConnected()) c.shell.setPtySize(c.cols, c.rows, 0, 0); });
    }
    void disconnect(String id) {
        Connection c = connections.remove(id); if (c != null) c.close();
        sessionsChanged();
    }
    private ChannelSftp sftp(String id) throws Exception {
        Connection c = connections.get(id);
        if (c == null || c.closed || c.session == null || !c.session.isConnected()) throw new IOException("SSH 서버에 먼저 연결하세요.");
        ChannelSftp sftp = (ChannelSftp)c.session.openChannel("sftp");
        try { sftp.connect(15000); return sftp; }
        catch (Exception error) { sftp.disconnect(); throw error; }
    }
    /** SFTP 가 없는 서버면 같은 SSH 연결의 셸 명령으로 */
    private Session shellFiles(String id) throws IOException {
        Connection c = connections.get(id);
        if (c == null || !"shell".equals(c.sftp)) return null;
        if (c.closed || c.session == null || !c.session.isConnected()) throw new IOException("SSH 서버에 먼저 연결하세요.");
        return c.session;
    }
    void list(String id, String path) {
        workers.execute(() -> {
            ChannelSftp sftp = null;
            try {
                Session shell = shellFiles(id);
                if (shell != null) { emit("files", id, ShellFiles.list(shell, path).toString()); return; }
                sftp = sftp(id); String resolved = sftp.realpath(path);
                JSONArray entries = new JSONArray();
                for (ChannelSftp.LsEntry entry : sftp.ls(resolved)) {
                    if (entry.getFilename().equals(".")) continue;
                    entries.put(new JSONObject().put("name", entry.getFilename()).put("directory", entry.getAttrs().isDir()).put("size", entry.getAttrs().getSize()));
                    if (entries.length() >= 2000) break;
                }
                emit("files", id, new JSONObject().put("path", resolved).put("entries", entries).toString());
            } catch (Exception error) { emit("error", id, "SFTP: " + error.getMessage()); }
            finally { if (sftp != null) sftp.disconnect(); }
        });
    }
    void transfer(String id, String path, Uri local, boolean upload) {
        workers.execute(() -> {
            ChannelSftp sftp = null;
            emit("transfer", id, upload ? "업로드 중…" : "다운로드 중…");
            try {
                Session shell = shellFiles(id);
                if (shell != null) {
                    if (upload) {
                        try (InputStream input = getContentResolver().openInputStream(local)) {
                            if (input == null) throw new IOException("파일을 열 수 없습니다.");
                            ShellFiles.upload(shell, input, path);
                        }
                    } else {
                        try (OutputStream output = getContentResolver().openOutputStream(local, "wt")) {
                            if (output == null) throw new IOException("파일을 저장할 수 없습니다.");
                            ShellFiles.download(shell, path, output);
                        }
                    }
                    emit("transfer", id, "전송 완료 (SSH 명령): " + path);
                    return;
                }
                sftp = sftp(id);
                if (upload) {
                    try (InputStream input = getContentResolver().openInputStream(local)) {
                        if (input == null) throw new IOException("파일을 열 수 없습니다.");
                        sftp.put(input, path, ChannelSftp.OVERWRITE);
                    }
                } else {
                    try (OutputStream output = getContentResolver().openOutputStream(local, "wt")) {
                        if (output == null) throw new IOException("파일을 저장할 수 없습니다.");
                        sftp.get(path, output);
                    }
                }
                emit("transfer", id, "전송 완료: " + path);
            } catch (Exception error) { emit("error", id, "SFTP 전송 실패 (일부 파일이 남을 수 있음): " + error.getMessage()); }
            finally { if (sftp != null) sftp.disconnect(); }
        });
    }
    @Override public void onDestroy() {
        destroyed = true; lifecycle.removeCallbacksAndMessages(null);
        if (sessionWakeLock != null && sessionWakeLock.isHeld()) sessionWakeLock.release();
        listener = null; for (Connection c : connections.values()) c.close(); synchronized (this) { if (rdp != null) rdp.closeAll(); } workers.shutdownNow(); super.onDestroy();
    }
}
