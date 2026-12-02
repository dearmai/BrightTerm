package kr.balkeunter.brightterm;

import android.util.Base64;
import com.jcraft.jsch.*;
import org.json.JSONObject;
import java.io.*;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.List;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * SSH 경로 — 점프 호스트(ssh -J)와 프록시. 데스크톱 src/main/transports/ssh.ts openRoute · src/main/proxy.ts 와 같은 규칙.
 * 프록시는 이 기기에서 나가는 첫 연결에만 쓴다.
 */
final class Routes {
    private Routes() { }

    /** 서버에 적힌 프록시(없으면 null). type·host·port·username·password(동기화 볼트에서 꺼낸 값) */
    static JSONObject proxyConfig(JSONObject profile) {
        JSONObject p = profile.optJSONObject("proxy");
        return p == null || p.optString("host").trim().isEmpty() ? null : p;
    }

    static String proxyLabel(JSONObject p) {
        String type = p.optString("type", "socks5").toUpperCase(java.util.Locale.ROOT);
        return type + " " + RdpGateway.hostPort(p.optString("host"), p.optInt("port"));
    }

    /** 프록시 설정 → JSch Proxy. HTTPS 는 프록시까지 TLS 로 감싸고 그 안에서 CONNECT */
    static Proxy proxy(JSONObject p) {
        String type = p.optString("type", "socks5"), host = p.optString("host").trim(), user = p.optString("username", ""), password = p.optString("password", "");
        int port = p.optInt("port", 0);
        switch (type) {
            case "socks5": {
                ProxySOCKS5 s = port > 0 ? new ProxySOCKS5(host, port) : new ProxySOCKS5(host);
                if (!user.isEmpty()) s.setUserPasswd(user, password);
                return s;
            }
            case "socks4": {
                ProxySOCKS4 s = port > 0 ? new ProxySOCKS4(host, port) : new ProxySOCKS4(host);
                if (!user.isEmpty()) s.setUserPasswd(user, "");
                return s;
            }
            case "http": return new HttpConnect(host, port > 0 ? port : 8080, false, user, password);
            case "https":
                // 인증서 확인을 끄는 TrustManager 는 넣지 않는다 — 데스크톱의 '인증서 확인 안 함' 프록시는 미지원으로 막는다(SyncSnapshot.unsupported)
                if (p.optBoolean("insecure", false)) throw new IllegalArgumentException("인증서 확인을 건너뛰는 HTTPS 프록시는 Android 에서 지원하지 않습니다");
                return new HttpConnect(host, port > 0 ? port : 443, true, user, password);
            default: throw new IllegalArgumentException("알 수 없는 프록시 종류: " + type);
        }
    }

    /** 프록시를 거쳐 host:port 로 이어진 소켓 — 원격 데스크톱 경로가 연결마다 쓴다 */
    static Socket proxySocket(JSONObject p, String host, int port, int timeout) throws IOException {
        Proxy proxy = proxy(p);
        try {
            proxy.connect(null, host, port, timeout);
            Socket s = proxy.getSocket(); s.setTcpNoDelay(true); s.setSoTimeout(0);
            return s;
        } catch (IOException e) { proxy.close(); throw e; }
        catch (Exception e) { proxy.close(); throw new IOException("프록시 " + proxyLabel(p) + " 연결 실패: " + e.getMessage(), e); }
    }

    /** 점프 호스트 세션의 direct-tcpip 채널을 다음 SSH 연결의 소켓 자리에 (ssh -J). 소켓이 없으므로 getSocket 은 null */
    static final class Forward implements Proxy {
        private final Session gateway;
        private ChannelDirectTCPIP channel;
        private InputStream in; private OutputStream out;
        Forward(Session gateway) { this.gateway = gateway; }
        @Override public void connect(SocketFactory factory, String host, int port, int timeout) throws Exception {
            channel = (ChannelDirectTCPIP)gateway.openChannel("direct-tcpip");
            channel.setHost(host); channel.setPort(port);
            in = channel.getInputStream(); out = channel.getOutputStream();
            channel.connect(timeout);
        }
        @Override public InputStream getInputStream() { return in; }
        @Override public OutputStream getOutputStream() { return out; }
        @Override public Socket getSocket() { return null; }
        @Override public void close() { if (channel != null) channel.disconnect(); }
    }

    /** HTTP·HTTPS CONNECT 프록시 (Basic 인증 선택) */
    static final class HttpConnect implements Proxy {
        private final String proxyHost, user, password; private final int proxyPort; private final boolean tls;
        private Socket socket; private InputStream in; private OutputStream out;
        HttpConnect(String host, int port, boolean tls, String user, String password) {
            this.proxyHost = host; this.proxyPort = port; this.tls = tls; this.user = user; this.password = password;
        }
        @Override public void connect(SocketFactory factory, String host, int port, int timeout) throws Exception {
            try {
                Socket raw = new Socket(); socket = raw;
                raw.connect(new InetSocketAddress(proxyHost, proxyPort), timeout);
                raw.setSoTimeout(timeout);
                if (tls) {
                    SSLSocket s = (SSLSocket)((SSLSocketFactory)SSLSocketFactory.getDefault()).createSocket(raw, proxyHost, proxyPort, true);
                    SSLParameters params = s.getSSLParameters(); params.setEndpointIdentificationAlgorithm("HTTPS"); s.setSSLParameters(params);
                    s.startHandshake(); socket = s;
                }
                in = socket.getInputStream(); out = socket.getOutputStream();
                String target = RdpGateway.hostPort(host, port);
                StringBuilder request = new StringBuilder("CONNECT ").append(target).append(" HTTP/1.1\r\nHost: ").append(target).append("\r\n");
                if (!user.isEmpty()) request.append("Proxy-Authorization: Basic ")
                    .append(Base64.encodeToString((user + ":" + password).getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP)).append("\r\n");
                out.write(request.append("\r\n").toString().getBytes(StandardCharsets.UTF_8)); out.flush();
                String status = line();
                if (!status.matches("HTTP/1\\.[01] 200( .*)?")) throw new IOException("프록시가 연결을 거부했습니다: " + status);
                while (!line().isEmpty()) { /* 머리글 건너뛰기 */ }
                socket.setSoTimeout(0);
            } catch (Exception e) { close(); throw e; }
        }
        /** 한 바이트씩 — 뒤따르는 SSH·RDP 바이트를 버퍼에 먹지 않게 */
        private String line() throws IOException {
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            for (int c; (c = in.read()) != '\n';) {
                if (c < 0) throw new IOException("프록시가 연결을 닫았습니다");
                if (c != '\r') b.write(c);
                if (b.size() > 8192) throw new IOException("프록시 응답이 너무 깁니다");
            }
            return b.toString("UTF-8");
        }
        @Override public InputStream getInputStream() { return in; }
        @Override public OutputStream getOutputStream() { return out; }
        @Override public Socket getSocket() { return socket; }
        @Override public void close() { try { if (socket != null) socket.close(); } catch (IOException ignored) { } }
    }

    /** 거친 세션을 역순(목적지 → 첫 베스천)으로 닫는다 */
    static void close(List<Session> chain) {
        for (int i = chain.size() - 1; i >= 0; i--) { try { chain.get(i).disconnect(); } catch (Exception ignored) { } }
    }
}
