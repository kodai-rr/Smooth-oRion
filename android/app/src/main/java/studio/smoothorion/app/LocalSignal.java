package studio.smoothorion.app;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.util.Base64;

import org.json.JSONArray;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

final class LocalSignal {
    private static final int PORT = 47831;
    private static final String GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    private static final Set<String> peers = ConcurrentHashMap.newKeySet();
    private static final Map<String, Set<Client>> rooms = new ConcurrentHashMap<>();
    private static volatile boolean started;
    private static final Set<String> pageTopics = ConcurrentHashMap.newKeySet();
    private static final Set<String> dialed = ConcurrentHashMap.newKeySet();
    private static volatile PageSink pageSink;

    interface PageSink { void onSignal(String topic, String payload); }

    static void setPageSink(PageSink sink) { pageSink = sink; }

    private static final Set<Client> outbound = ConcurrentHashMap.newKeySet();

    static void subscribePage(String topic) {
        if (topic == null || topic.isEmpty() || topic.length() > 200) return;
        pageTopics.add(topic);
        String text = "{\"type\":\"subscribe\",\"topic\":" + org.json.JSONObject.quote(topic) + "}";
        for (Client client : outbound) {
            try {
                sendClient(client.output, text);
                client.topics.add(topic);
                rooms.computeIfAbsent(topic, key -> ConcurrentHashMap.newKeySet()).add(client);
            } catch (Exception ignored) {
                outbound.remove(client);
            }
        }
        dialPeers();
    }

    static void publishPage(String topic, String payload) {
        if (topic == null || topic.isEmpty() || topic.length() > 200) return;
        fanout(null, topic, payload);
    }

    private LocalSignal() {}

    static void start(Context context) {
        if (started) return;
        started = true;
        Context app = context.getApplicationContext();
        Thread listen = new Thread(() -> serve(app), "orion-signal");
        listen.setDaemon(true);
        listen.start();
        Thread beacon = new Thread(LocalSignal::beacon, "orion-beacon");
        beacon.setDaemon(true);
        beacon.start();
    }

    static String urls() {
        JSONArray list = new JSONArray();
        list.put("ws://127.0.0.1:" + PORT);
        for (String peer : peers) list.put(peer);
        return list.toString();
    }

    private static void serve(Context context) {
        WifiManager.MulticastLock lock = null;
        try {
            WifiManager wifi = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
            if (wifi != null) {
                lock = wifi.createMulticastLock("smooth-orion");
                lock.setReferenceCounted(false);
                lock.acquire();
            }
        } catch (RuntimeException ignored) {
            lock = null;
        }
        try (ServerSocket server = new ServerSocket(PORT, 50, InetAddress.getByName("127.0.0.1"))) {
            while (true) {
                Socket socket = server.accept();
                Thread client = new Thread(() -> readClient(socket), "orion-peer");
                client.setDaemon(true);
                client.start();
            }
        } catch (Exception ignored) {
            started = false;
        } finally {
            if (lock != null && lock.isHeld()) lock.release();
        }
    }

    private static void beacon() {
        // The signal socket is loopback only, so this phone does not announce on the LAN.
    }

    private static void readClient(Socket socket) {
        if (!localPeer(socket)) {
            try { socket.close(); } catch (Exception ignored) { /* already closed */ }
            return;
        }
        Client client = new Client(socket);
        try {
            InputStream input = socket.getInputStream();
            ByteArrayOutputStream head = new ByteArrayOutputStream();
            int bite;
            while ((bite = input.read()) >= 0) {
                head.write(bite);
                byte[] raw = head.toByteArray();
                if (raw.length >= 4 && raw[raw.length - 4] == '\r' && raw[raw.length - 3] == '\n' && raw[raw.length - 2] == '\r' && raw[raw.length - 1] == '\n') break;
                if (head.size() > 8192) return;
            }
            String text = head.toString(StandardCharsets.UTF_8.name());
            int keyAt = text.toLowerCase(java.util.Locale.US).indexOf("sec-websocket-key:");
            if (keyAt < 0) return;
            String key = text.substring(keyAt + 18).split("\r\n", 2)[0].trim();
            MessageDigest digest = MessageDigest.getInstance("SHA-1");
            String accept = Base64.encodeToString(digest.digest((key + GUID).getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
            OutputStream output = socket.getOutputStream();
            output.write(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            output.flush();
            byte[] frame = new byte[65536];
            while (true) {
                int first = input.read();
                int second = input.read();
                if (first < 0 || second < 0) break;
                int opcode = first & 15;
                int length = second & 127;
                if (length == 126) {
                    int hi = input.read();
                    int lo = input.read();
                    if (hi < 0 || lo < 0) break;
                    length = (hi << 8) | lo;
                } else if (length == 127) break;
                byte[] mask = new byte[4];
                if ((second & 128) != 0 && input.read(mask) != 4) break;
                int got = 0;
                while (got < length) {
                    int n = input.read(frame, got, length - got);
                    if (n < 0) return;
                    got += n;
                }
                for (int i = 0; i < length; i += 1) frame[i] ^= mask[i % 4];
                if (opcode == 8) break;
                if (opcode != 1) continue;
                handle(client, new String(frame, 0, length, StandardCharsets.UTF_8));
            }
        } catch (Exception ignored) {
            // The peer socket closed.
        } finally {
            client.topics.forEach(topic -> {
                Set<Client> set = rooms.get(topic);
                if (set != null) set.remove(client);
            });
            try { socket.close(); } catch (Exception ignored) { /* already closed */ }
        }
    }

    private static void handle(Client client, String text) {
        try {
            if (!allowed(client)) return;
            org.json.JSONObject message = new org.json.JSONObject(text);
            String topic = message.optString("topic", "");
            if (topic.isEmpty() || topic.length() > 200) return;
            String type = message.optString("type", "");
            if ("subscribe".equals(type)) {
                if (client.topics.size() >= 8) return;
                client.topics.add(topic);
                rooms.computeIfAbsent(topic, key -> ConcurrentHashMap.newKeySet()).add(client);
                return;
            }
            if ("unsubscribe".equals(type)) {
                client.topics.remove(topic);
                Set<Client> set = rooms.get(topic);
                if (set != null) set.remove(client);
                return;
            }
            if ("hello".equals(type)) return;
            if (!"publish".equals(type) || !pageTopics.contains(topic)) return;
            String payload = String.valueOf(message.opt("payload"));
            if (payload.length() > 48_000) return;
            PageSink sink = pageSink;
            if (sink != null && pageTopics.contains(topic)) sink.onSignal(topic, payload);
            String outbound = new org.json.JSONObject().put("topic", topic).put("payload", message.opt("payload")).toString();
            byte[] data = outbound.getBytes(StandardCharsets.UTF_8);
            byte[] header = data.length < 126
                ? new byte[] {(byte) 0x81, (byte) data.length}
                : new byte[] {(byte) 0x81, 126, (byte) (data.length >> 8), (byte) data.length};
            Set<Client> set = rooms.get(topic);
            if (set == null) return;
            for (Client peer : set) {
                if (peer == client) continue;
                try {
                    peer.output.write(header);
                    peer.output.write(data);
                    peer.output.flush();
                } catch (Exception ignored) {
                    set.remove(peer);
                }
            }
        } catch (Exception ignored) {
            // Ignore a frame that is not a signal.
        }
    }

    private static void fanout(Client from, String topic, String payload) {
        try {
            String outbound = new org.json.JSONObject().put("topic", topic).put("payload", new org.json.JSONTokener(payload).nextValue()).toString();
            byte[] data = outbound.getBytes(StandardCharsets.UTF_8);
            byte[] header = data.length < 126
                ? new byte[] {(byte) 0x81, (byte) data.length}
                : new byte[] {(byte) 0x81, 126, (byte) (data.length >> 8), (byte) data.length};
            Set<Client> set = rooms.get(topic);
            if (set == null) return;
            for (Client peer : set) {
                if (peer == from) continue;
                try {
                    peer.output.write(header);
                    peer.output.write(data);
                    peer.output.flush();
                } catch (Exception ignored) {
                    set.remove(peer);
                }
            }
        } catch (Exception ignored) {
            // The page payload was not JSON.
        }
    }

    private static boolean localPeer(Socket socket) {
        if (socket == null || socket.getInetAddress() == null) return false;
        return socket.getInetAddress().isLoopbackAddress();
    }

    private static boolean allowed(Client client) {
        long now = System.currentTimeMillis();
        if (now - client.window > 10_000) {
            client.window = now;
            client.count = 0;
        }
        client.count += 1;
        return client.count <= 120;
    }

    private static boolean privateHost(String host) {
        String[] parts = host.split("\\.");
        if (parts.length != 4) return false;
        int[] n = new int[4];
        for (int i = 0; i < 4; i += 1) {
            try { n[i] = Integer.parseInt(parts[i]); } catch (NumberFormatException error) { return false; }
            if (n[i] < 0 || n[i] > 255) return false;
        }
        if (n[0] == 10 || n[0] == 127) return true;
        if (n[0] == 192 && n[1] == 168) return true;
        if (n[0] == 172 && n[1] >= 16 && n[1] <= 31) return true;
        return n[0] == 169 && n[1] == 254;
    }

    private static void dialPeers() {
        for (String url : peers) {
            String host = url.startsWith("ws://") ? url.substring(5).split(":")[0] : "";
            if (privateHost(host)) dial(host);
        }
    }

    private static void dial(String host) {
        if (!dialed.add(host)) return;
        Thread thread = new Thread(() -> connectPeer(host), "orion-dial");
        thread.setDaemon(true);
        thread.start();
    }

    private static void connectPeer(String host) {
        Socket socket = null;
        try {
            socket = new Socket(host, PORT);
            OutputStream output = socket.getOutputStream();
            InputStream input = socket.getInputStream();
            String key = Base64.encodeToString(("orion-" + host).getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
            output.write(("GET / HTTP/1.1\r\nHost: " + host + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: " + key + "\r\nSec-WebSocket-Version: 13\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            output.flush();
            ByteArrayOutputStream head = new ByteArrayOutputStream();
            int bite;
            while ((bite = input.read()) >= 0) {
                head.write(bite);
                byte[] raw = head.toByteArray();
                if (raw.length >= 4 && raw[raw.length - 4] == '\r' && raw[raw.length - 3] == '\n' && raw[raw.length - 2] == '\r' && raw[raw.length - 1] == '\n') break;
                if (head.size() > 4096) return;
            }
            Client client = new Client(socket);
            outbound.add(client);
            for (String topic : pageTopics) {
                sendClient(output, "{\"type\":\"subscribe\",\"topic\":" + org.json.JSONObject.quote(topic) + "}");
                client.topics.add(topic);
                rooms.computeIfAbsent(topic, key -> ConcurrentHashMap.newKeySet()).add(client);
            }
            readServerFrames(socket, client);
        } catch (Exception ignored) {
            dialed.remove(host);
        } finally {
            if (socket != null) try { socket.close(); } catch (Exception ignored) { /* already closed */ }
        }
    }

    private static void readServerFrames(Socket socket, Client client) throws Exception {
        InputStream input = socket.getInputStream();
        while (true) {
            int first = input.read();
            int second = input.read();
            if (first < 0 || second < 0) break;
            int opcode = first & 15;
            int length = second & 127;
            boolean masked = (second & 128) != 0;
            if (length == 126) {
                int hi = input.read();
                int lo = input.read();
                if (hi < 0 || lo < 0) break;
                length = (hi << 8) | lo;
            } else if (length == 127) break;
            byte[] mask = new byte[4];
            if (masked && input.read(mask) != 4) break;
            byte[] data = new byte[length];
            int got = 0;
            while (got < length) {
                int n = input.read(data, got, length - got);
                if (n < 0) return;
                got += n;
            }
            if (masked) for (int i = 0; i < length; i += 1) data[i] ^= mask[i % 4];
            if (opcode == 8) break;
            if (opcode != 1) continue;
            handle(client, new String(data, StandardCharsets.UTF_8));
        }
    }

    private static void sendClient(OutputStream output, String text) throws Exception {
        byte[] data = text.getBytes(StandardCharsets.UTF_8);
        byte[] mask = new byte[] {1, 2, 3, 4};
        int length = data.length;
        if (length > 60000) return;
        byte[] header = length < 126
            ? new byte[] {(byte) 0x81, (byte) (0x80 | length), 1, 2, 3, 4}
            : new byte[] {(byte) 0x81, (byte) (0x80 | 126), (byte) (length >> 8), (byte) length, 1, 2, 3, 4};
        output.write(header);
        for (int i = 0; i < length; i += 1) data[i] ^= mask[i % 4];
        output.write(data);
        output.flush();
    }

    private static final class Client {
        final OutputStream output;
        final Set<String> topics = ConcurrentHashMap.newKeySet();

        long window = System.currentTimeMillis();
        int count;

        Client(Socket socket) throws Exception {
            this.output = socket.getOutputStream();
        }
    }
}
