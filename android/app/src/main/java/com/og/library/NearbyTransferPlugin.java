package com.og.library;

import android.net.Uri;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Environment;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * Phone-to-phone transfer over the local network. See docs/NEARBY-TRANSFER.md.
 *
 * Discovery is mDNS/NSD (no runtime permission on Android 13+). Transport is a
 * raw TCP socket with a small framed protocol: a 4-byte big-endian length, then
 * that many bytes of JSON, then raw file bytes. The receiver shows a six-digit
 * code, the sender must type it, and the receiver must also tap Accept before a
 * single byte of file data is written. Nothing leaves the local network.
 *
 * Every risky read is wrapped: an exception thrown out of a plugin method kills
 * the process on Android.
 */
@CapacitorPlugin(name = "NearbyTransfer")
public class NearbyTransferPlugin extends Plugin {

    private static final String SERVICE_TYPE = "_ogshare._tcp";
    private static final int MAX_HEADER_BYTES = 64 * 1024;
    private static final int CONNECT_TIMEOUT_MS = 10_000;
    private static final int HANDSHAKE_TIMEOUT_MS = 120_000;
    private static final long PROGRESS_INTERVAL_MS = 150;

    private final ExecutorService io = Executors.newCachedThreadPool();
    private final Map<String, PendingSession> sessions = new ConcurrentHashMap<>();

    private NsdManager nsdManager;
    private NsdManager.RegistrationListener registration;
    private NsdManager.DiscoveryListener discovery;
    private WifiManager.MulticastLock multicastLock;
    private ServerSocket serverSocket;
    private volatile boolean browsing;
    private volatile boolean browsingFailed;
    private String advertisedServiceName = "";
    private String receiverCode = "";
    private volatile Socket outgoingSocket;
    private volatile boolean cancelled;

    /** One incoming connection waiting for the user's Accept or Decline. */
    private static final class PendingSession {
        final Socket socket;
        final DataInputStream in;
        final DataOutputStream out;
        final String senderName;
        final JSONArray files;
        final long totalBytes;
        final CountDownLatch decision = new CountDownLatch(1);
        volatile boolean accepted;

        PendingSession(Socket socket, DataInputStream in, DataOutputStream out, String senderName,
                       JSONArray files, long totalBytes) {
            this.socket = socket;
            this.in = in;
            this.out = out;
            this.senderName = senderName;
            this.files = files;
            this.totalBytes = totalBytes;
        }
    }

    /** One file to send, resolved from the Uri the web layer handed over. */
    private static final class OutgoingFile {
        final Uri uri;
        final String name;
        final String mime;
        final long size;

        OutgoingFile(Uri uri, String name, String mime, long size) {
            this.uri = uri;
            this.name = name;
            this.mime = mime;
            this.size = size;
        }
    }

    // ---------------------------------------------------------------- receiver

    /** Binds a server socket and advertises it as _ogshare._tcp on this network. */
    @PluginMethod
    public void startReceiver(PluginCall call) {
        String rawName = call.getString("name", "OG");
        String code = call.getString("code", "");
        final String name = sanitizeName(rawName == null ? "OG" : rawName);
        if (code == null || code.trim().length() != 6) {
            call.reject("A six-digit code is needed before this phone can be found.");
            return;
        }
        receiverCode = code.trim();
        cancelled = false;
        stopReceiverNow();
        io.execute(() -> {
            try {
                ServerSocket socket = new ServerSocket(0);
                serverSocket = socket;
                final int port = socket.getLocalPort();
                io.execute(() -> acceptLoop(socket));
                JSObject result = new JSObject();
                result.put("name", name);
                result.put("port", port);
                runOnMain(() -> {
                    advertise(name, port);
                    call.resolve(result);
                });
            } catch (Exception exception) {
                rejectCall(call, "This phone could not open a local port for receiving.", exception);
            }
        });
    }

    @PluginMethod
    public void stopReceiver(PluginCall call) {
        stopReceiverNow();
        call.resolve();
    }

    private void stopReceiverNow() {
        stopAdvertising();
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (Exception ignored) {
            // Already closed.
        }
        serverSocket = null;
        for (PendingSession session : sessions.values()) {
            closeQuietly(session.socket);
        }
        sessions.clear();
    }

    private void acceptLoop(ServerSocket socket) {
        while (!socket.isClosed()) {
            try {
                Socket client = socket.accept();
                io.execute(() -> handleIncoming(client));
            } catch (Exception exception) {
                // The socket was closed by stopReceiver; the loop ends below.
                if (socket.isClosed()) return;
            }
        }
    }

    /** Reads the offer, checks the code, then waits for the user's decision. */
    private void handleIncoming(Socket socket) {
        DataInputStream in = null;
        DataOutputStream out = null;
        try {
            socket.setSoTimeout(HANDSHAKE_TIMEOUT_MS);
            in = new DataInputStream(new BufferedInputStream(socket.getInputStream()));
            out = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
            JSONObject offer = readFrame(in);
            if (!"offer".equals(offer.optString("type"))) {
                writeFrame(out, errorFrame("This phone did not understand the offer."));
                closeQuietly(socket);
                return;
            }
            String code = offer.optString("code", "");
            if (!codesEqual(code, receiverCode)) {
                writeFrame(out, errorFrame("Wrong code. Check the six digits on the other phone."));
                closeQuietly(socket);
                return;
            }
            JSONArray files = offer.optJSONArray("files");
            if (files == null || files.length() == 0) {
                writeFrame(out, errorFrame("No files were offered."));
                closeQuietly(socket);
                return;
            }
            long total = 0;
            for (int index = 0; index < files.length(); index++) {
                JSONObject file = files.optJSONObject(index);
                if (file != null) total += Math.max(0, file.optLong("size", 0));
            }
            String senderName = offer.optString("senderName", "Another OG");
            String sessionId = UUID.randomUUID().toString();
            PendingSession session = new PendingSession(socket, in, out, senderName, files, total);
            sessions.put(sessionId, session);

            JSObject payload = new JSObject();
            payload.put("sessionId", sessionId);
            payload.put("senderName", senderName);
            payload.put("files", files);
            payload.put("totalBytes", total);
            emit("incomingOffer", payload);

            boolean decided = session.decision.await(HANDSHAKE_TIMEOUT_MS, TimeUnit.MILLISECONDS);
            if (!decided || !session.accepted) {
                writeFrame(out, errorFrame("Declined."));
                closeQuietly(socket);
                sessions.remove(sessionId);
                return;
            }
            writeFrame(out, simpleFrame("accept"));
            receiveFiles(sessionId, session);
        } catch (Exception exception) {
            emitFailure("", "The other phone stopped before anything arrived.");
        } finally {
            closeQuietly(socket);
            closeQuietly(in);
            closeQuietly(out);
        }
    }

    /** Writes accepted files into Downloads/OG/Nearby and verifies each hash. */
    private void receiveFiles(String sessionId, PendingSession session) throws Exception {
        NearbyTransferService.start(getContext(), "Receiving files");
        File folder = downloadFolder();
        int filesDone = 0;
        long sent = 0;
        long total = Math.max(1, session.totalBytes);
        long lastReport = 0;
        try {
            while (true) {
                JSONObject frame = readFrame(session.in);
                String type = frame.optString("type");
                if ("end".equals(type)) break;
                if (!"file".equals(type)) continue;
                String rawName = frame.optString("name", "Received file");
                long size = frame.optLong("size", 0);
                if (size <= 0) {
                    throw new IOException("The sender did not report a file size.");
                }
                File target = freeFile(folder, rawName);
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                OutputStream fileOut = new BufferedOutputStream(new FileOutputStream(target));
                byte[] buffer = new byte[64 * 1024];
                long remaining = size;
                try {
                    while (remaining > 0) {
                        int want = (int) Math.min(buffer.length, remaining);
                        int read = session.in.read(buffer, 0, want);
                        if (read < 0) throw new IOException("The connection ended early.");
                        digest.update(buffer, 0, read);
                        fileOut.write(buffer, 0, read);
                        remaining -= read;
                        sent += read;
                        long now = System.currentTimeMillis();
                        if (now - lastReport >= PROGRESS_INTERVAL_MS) {
                            lastReport = now;
                            emitProgress(sessionId, sent, total, filesDone, session.files.length(), rawName);
                        }
                    }
                } finally {
                    fileOut.close();
                }
                JSONObject checksum = readFrame(session.in);
                String expected = checksum.optString("sha256", "");
                String actual = toHex(digest.digest());
                if (!expected.isEmpty() && !expected.equalsIgnoreCase(actual)) {
                    writeFrame(session.out, errorFrame("A file did not arrive intact."));
                    throw new IOException("Checksum mismatch");
                }
                filesDone += 1;
            }
            writeFrame(session.out, simpleFrame("result"));
            JSObject done = new JSObject();
            done.put("sessionId", sessionId);
            done.put("filesDone", filesDone);
            done.put("totalBytes", session.totalBytes);
            done.put("folder", folderLabel);
            emit("transferDone", done);
        } finally {
            NearbyTransferService.stop(getContext());
            sessions.remove(sessionId);
        }
    }

    /** The user tapped Accept; the waiting handler thread takes over. */
    @PluginMethod
    public void accept(PluginCall call) {
        String sessionId = call.getString("sessionId", "");
        PendingSession session = sessionId == null ? null : sessions.get(sessionId);
        if (session == null) {
            call.reject("That offer has already ended.");
            return;
        }
        session.accepted = true;
        session.decision.countDown();
        call.resolve();
    }

    /** The user tapped Decline; the sender is told, nothing is written. */
    @PluginMethod
    public void decline(PluginCall call) {
        String sessionId = call.getString("sessionId", "");
        PendingSession session = sessionId == null ? null : sessions.get(sessionId);
        if (session == null) {
            call.resolve();
            return;
        }
        session.accepted = false;
        session.decision.countDown();
        call.resolve();
    }

    // ------------------------------------------------------------------ sender

    /** Sends an offer and, once accepted, streams the files over one socket. */
    @PluginMethod
    public void connect(PluginCall call) {
        String host = call.getString("host", "");
        Integer port = call.getInt("port");
        String code = call.getString("code", "");
        String senderName = sanitizeName(call.getString("senderName", "OG"));
        if (host == null || host.trim().isEmpty()) {
            call.reject("The other phone has no address yet.");
            return;
        }
        if (port == null || port <= 0 || port > 65535) {
            call.reject("The other phone has no open port.");
            return;
        }
        if (code == null || code.trim().length() != 6) {
            call.reject("Type the six-digit code shown on the other phone.");
            return;
        }
        final List<OutgoingFile> files = new ArrayList<>();
        JSArray source = call.getArray("files");
        if (source == null) {
            call.reject("Choose at least one file to send.");
            return;
        }
        try {
            for (int index = 0; index < source.length(); index++) {
                JSONObject file = source.optJSONObject(index);
                if (file == null) continue;
                String uriValue = file.optString("uri", "");
                if (uriValue.isEmpty()) continue;
                String name = file.optString("name", "File");
                String mime = file.optString("mime", "application/octet-stream");
                long size = file.optLong("size", 0);
                files.add(new OutgoingFile(Uri.parse(uriValue), name, mime, size));
            }
        } catch (Exception exception) {
            call.reject("Those files cannot be read.", exception);
            return;
        }
        if (files.isEmpty()) {
            call.reject("Only files stored on this device can be sent.");
            return;
        }

        final String sessionId = UUID.randomUUID().toString();
        final int targetPort = port;
        final String targetHost = host.trim();
        final String pairingCode = code.trim();
        cancelled = false;
        JSObject result = new JSObject();
        result.put("sessionId", sessionId);
        call.resolve(result);
        io.execute(() -> sendSession(sessionId, targetHost, targetPort, pairingCode, senderName, files));
    }

    private void sendSession(String sessionId, String host, int port, String code,
                             String senderName, List<OutgoingFile> files) {
        Socket socket = null;
        DataInputStream in = null;
        DataOutputStream out = null;
        try {
            socket = new Socket();
            socket.connect(new InetSocketAddress(host, port), CONNECT_TIMEOUT_MS);
            socket.setSoTimeout(HANDSHAKE_TIMEOUT_MS);
            outgoingSocket = socket;
            in = new DataInputStream(new BufferedInputStream(socket.getInputStream()));
            out = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));

            JSONArray list = new JSONArray();
            long total = 0;
            for (OutgoingFile file : files) {
                JSONObject entry = new JSONObject();
                entry.put("name", file.name);
                entry.put("mime", file.mime);
                entry.put("size", file.size);
                list.put(entry);
                total += Math.max(0, file.size);
            }
            JSONObject offer = new JSONObject();
            offer.put("type", "offer");
            offer.put("code", code);
            offer.put("senderName", senderName);
            offer.put("files", list);
            writeFrame(out, offer);

            JSONObject reply = readFrame(in);
            if (!"accept".equals(reply.optString("type"))) {
                emitFailure(sessionId, reply.optString("message", "The other phone declined."));
                return;
            }

            NearbyTransferService.start(getContext(), "Sending files");
            int filesDone = 0;
            long sent = 0;
            long lastReport = 0;
            for (OutgoingFile file : files) {
                if (cancelled) throw new IOException("Cancelled");
                if (file.size <= 0) {
                    throw new IOException("That file does not report a size, so it cannot be sent.");
                }
                JSONObject header = new JSONObject();
                header.put("type", "file");
                header.put("name", file.name);
                header.put("mime", file.mime);
                header.put("size", file.size);
                writeFrame(out, header);

                InputStream source = getContext().getContentResolver().openInputStream(file.uri);
                if (source == null) throw new IOException("A file could not be read.");
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                byte[] buffer = new byte[64 * 1024];
                long remaining = file.size;
                try {
                    while (remaining > 0) {
                        int read = source.read(buffer, 0, (int) Math.min(buffer.length, remaining));
                        if (read < 0) throw new IOException("A file ended before its reported size.");
                        digest.update(buffer, 0, read);
                        out.write(buffer, 0, read);
                        remaining -= read;
                        sent += read;
                        long now = System.currentTimeMillis();
                        if (now - lastReport >= PROGRESS_INTERVAL_MS) {
                            lastReport = now;
                            emitProgress(sessionId, sent, Math.max(1, total), filesDone, files.size(), file.name);
                        }
                    }
                    out.flush();
                } finally {
                    closeQuietly(source);
                }
                JSONObject checksum = new JSONObject();
                checksum.put("type", "checksum");
                checksum.put("sha256", toHex(digest.digest()));
                writeFrame(out, checksum);
                filesDone += 1;
                emitProgress(sessionId, sent, Math.max(1, total), filesDone, files.size(), file.name);
            }
            JSONObject end = new JSONObject();
            end.put("type", "end");
            end.put("files", filesDone);
            writeFrame(out, end);

            JSONObject result = readFrame(in);
            if (!"result".equals(result.optString("type"))) {
                emitFailure(sessionId, result.optString("message", "The other phone did not confirm the files."));
                return;
            }
            JSObject done = new JSObject();
            done.put("sessionId", sessionId);
            done.put("filesDone", filesDone);
            done.put("totalBytes", total);
            done.put("folder", "");
            emit("transferDone", done);
        } catch (Exception exception) {
            String reason = exception.getMessage();
            emitFailure(sessionId, reason == null || reason.trim().isEmpty()
                ? "The transfer stopped. Keep both phones on this network."
                : reason);
        } finally {
            NearbyTransferService.stop(getContext());
            closeQuietly(socket);
            closeQuietly(in);
            closeQuietly(out);
        }
    }

    /** Stops whatever is running without leaving sockets open. */
    @PluginMethod
    public void cancel(PluginCall call) {
        cancelled = true;
        closeQuietly(outgoingSocket);
        outgoingSocket = null;
        for (PendingSession session : sessions.values()) {
            session.accepted = false;
            session.decision.countDown();
            closeQuietly(session.socket);
        }
        sessions.clear();
        NearbyTransferService.stop(getContext());
        call.resolve();
    }

    // --------------------------------------------------------------- discovery

    @PluginMethod
    public void startBrowse(PluginCall call) {
        browsing = false;
        browsingFailed = false;
        stopDiscovery();
        runOnMain(() -> {
            try {
                acquireMulticastLock();
                discovery = new NsdManager.DiscoveryListener() {
                    @Override
                    public void onStartDiscoveryFailed(String serviceType, int errorCode) {
                        browsing = false;
                        browsingFailed = true;
                        emitFailure("", "This phone cannot search the network right now.");
                    }

                    @Override
                    public void onStopDiscoveryFailed(String serviceType, int errorCode) {
                        browsing = false;
                    }

                    @Override
                    public void onDiscoveryStarted(String serviceType) {
                        browsing = true;
                    }

                    @Override
                    public void onDiscoveryStopped(String serviceType) {
                        browsing = false;
                    }

                    @Override
                    public void onServiceFound(NsdServiceInfo info) {
                        if (info == null) return;
                        String name = info.getServiceName();
                        if (name != null && name.equals(advertisedServiceName)) return;
                        io.execute(() -> resolve(info));
                    }

                    @Override
                    public void onServiceLost(NsdServiceInfo info) {
                        if (info == null) return;
                        JSObject payload = new JSObject();
                        payload.put("id", info.getServiceName());
                        emit("peerLost", payload);
                    }
                };
                nsd().discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, discovery);
                call.resolve();
            } catch (Exception exception) {
                rejectCall(call, "Finding another phone is not available on this network.", exception);
            }
        });
    }

    @PluginMethod
    public void stopBrowse(PluginCall call) {
        stopDiscovery();
        call.resolve();
    }

    private void resolve(NsdServiceInfo info) {
        try {
            nsd().resolveService(info, new NsdManager.ResolveListener() {
                @Override
                public void onResolveFailed(NsdServiceInfo failed, int errorCode) {
                    // Leave it out of the list: a half-resolved peer cannot be sent to.
                }

                @Override
                public void onServiceResolved(NsdServiceInfo resolved) {
                    if (resolved == null || resolved.getHost() == null) return;
                    String host = resolved.getHost().getHostAddress();
                    int port = resolved.getPort();
                    if (host == null || host.isEmpty() || port <= 0) return;
                    JSObject payload = new JSObject();
                    payload.put("id", resolved.getServiceName());
                    payload.put("name", friendlyName(resolved.getServiceName()));
                    payload.put("host", host);
                    payload.put("port", port);
                    emit("peerFound", payload);
                }
            });
        } catch (Exception ignored) {
            // Resolution is best effort; a failed peer is simply not listed.
        }
    }

    private void advertise(String name, int port) {
        try {
            stopAdvertising();
            NsdServiceInfo info = new NsdServiceInfo();
            info.setServiceName(name);
            info.setServiceType(SERVICE_TYPE);
            info.setPort(port);
            advertisedServiceName = name;
            registration = new NsdManager.RegistrationListener() {
                @Override
                public void onServiceRegistered(NsdServiceInfo registered) {
                    if (registered != null && registered.getServiceName() != null) {
                        advertisedServiceName = registered.getServiceName();
                    }
                }

                @Override
                public void onRegistrationFailed(NsdServiceInfo failed, int errorCode) {
                    emitFailure("", "This network will not let other phones find OG.");
                }

                @Override
                public void onServiceUnregistered(NsdServiceInfo unregistered) {
                    // Nothing to clean up.
                }

                @Override
                public void onUnregistrationFailed(NsdServiceInfo failed, int errorCode) {
                    // The service is going away anyway.
                }
            };
            nsd().registerService(info, NsdManager.PROTOCOL_DNS_SD, registration);
            acquireMulticastLock();
        } catch (Exception exception) {
            emitFailure("", "This phone could not advertise itself on the network.");
        }
    }

    private void stopAdvertising() {
        if (registration == null) return;
        try {
            nsd().unregisterService(registration);
        } catch (Exception ignored) {
            // Already unregistered.
        }
        registration = null;
        advertisedServiceName = "";
        releaseMulticastLock();
    }

    private void stopDiscovery() {
        if (discovery == null) return;
        try {
            nsd().stopServiceDiscovery(discovery);
        } catch (Exception ignored) {
            // Already stopped.
        }
        discovery = null;
        browsing = false;
        releaseMulticastLock();
    }

    private NsdManager nsd() {
        if (nsdManager == null) {
            nsdManager = (NsdManager) getContext().getSystemService(android.content.Context.NSD_SERVICE);
        }
        return nsdManager;
    }

    /**
     * WiFi multicasts are filtered unless the app holds this lock on Android 13
     * before T extensions 7. Holding it is cheap and makes discovery work on
     * older builds; it is released the moment discovery stops.
     */
    private void acquireMulticastLock() {
        try {
            if (multicastLock != null && multicastLock.isHeld()) return;
            WifiManager wifi = (WifiManager) getContext().getApplicationContext()
                .getSystemService(android.content.Context.WIFI_SERVICE);
            if (wifi == null) return;
            multicastLock = wifi.createMulticastLock("og-nearby");
            multicastLock.setReferenceCounted(false);
            multicastLock.acquire();
        } catch (Exception ignored) {
            // Discovery still works on builds that do not need the lock.
        }
    }

    private void releaseMulticastLock() {
        try {
            if (multicastLock != null && multicastLock.isHeld()) multicastLock.release();
        } catch (Exception ignored) {
            // Already released.
        }
        multicastLock = null;
    }

    // ------------------------------------------------------------------ frames

    private JSONObject readFrame(DataInputStream in) throws IOException {
        int length = in.readInt();
        if (length <= 0 || length > MAX_HEADER_BYTES) throw new IOException("Bad frame from the other phone.");
        byte[] bytes = new byte[length];
        in.readFully(bytes);
        try {
            return new JSONObject(new String(bytes, "UTF-8"));
        } catch (Exception exception) {
            throw new IOException("The other phone sent a frame OG cannot read.");
        }
    }

    private void writeFrame(DataOutputStream out, JSONObject payload) throws IOException {
        byte[] bytes = payload.toString().getBytes("UTF-8");
        if (bytes.length == 0 || bytes.length > MAX_HEADER_BYTES) throw new IOException("Frame too large.");
        out.writeInt(bytes.length);
        out.write(bytes);
        out.flush();
    }

    private JSONObject simpleFrame(String type) {
        JSONObject frame = new JSONObject();
        try {
            frame.put("type", type);
        } catch (Exception ignored) {
            // A string key cannot fail.
        }
        return frame;
    }

    private JSONObject errorFrame(String message) {
        JSONObject frame = simpleFrame("error");
        try {
            frame.put("message", message);
        } catch (Exception ignored) {
            // A string value cannot fail.
        }
        return frame;
    }

    // ------------------------------------------------------------------- files

    private String folderLabel = "";

    private File downloadFolder() {
        try {
            File downloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
            File folder = new File(downloads, "OG/Nearby");
            if (folder.exists() || folder.mkdirs()) {
                folderLabel = "Download/OG/Nearby";
                return folder;
            }
        } catch (Exception ignored) {
            // Fall through to app storage, which is always writable.
        }
        File fallback = new File(getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "Nearby");
        //noinspection ResultOfMethodCallIgnored
        fallback.mkdirs();
        folderLabel = "App storage/Nearby";
        return fallback;
    }

    /** Never overwrite: "photo (2).jpg" and so on, case-insensitively. */
    private File freeFile(File folder, String rawName) {
        String name = rawName == null ? "" : rawName.replaceAll("[\\\\/:*?\"<>|]+", "-").trim();
        if (name.isEmpty()) name = "Received file";
        Set<String> taken = new HashSet<>();
        File[] existing = folder.listFiles();
        if (existing != null) {
            for (File file : existing) taken.add(file.getName().toLowerCase(Locale.ROOT));
        }
        if (!taken.contains(name.toLowerCase(Locale.ROOT))) return new File(folder, name);
        int dot = name.lastIndexOf('.');
        String stem = dot > 0 ? name.substring(0, dot) : name;
        String extension = dot > 0 ? name.substring(dot) : "";
        int counter = 2;
        while (taken.contains((stem + " (" + counter + ")" + extension).toLowerCase(Locale.ROOT))) {
            counter += 1;
        }
        return new File(folder, stem + " (" + counter + ")" + extension);
    }

    // -------------------------------------------------------------- utilities

    private static boolean codesEqual(String typed, String actual) {
        if (typed == null || actual == null) return false;
        String a = typed.replaceAll("\\D+", "");
        String b = actual.replaceAll("\\D+", "");
        if (a.length() != 6 || b.length() != 6) return false;
        return MessageDigest.isEqual(a.getBytes(), b.getBytes());
    }

    private static String sanitizeName(String value) {
        String clean = value == null ? "" : value.replaceAll("[\\p{Cntrl}]+", " ").trim();
        if (clean.isEmpty()) clean = "OG";
        return clean.length() > 30 ? clean.substring(0, 30) : clean;
    }

    private static String friendlyName(String serviceName) {
        if (serviceName == null || serviceName.trim().isEmpty()) return "Another OG";
        return serviceName.trim();
    }

    private static String toHex(byte[] bytes) {
        StringBuilder builder = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) builder.append(String.format(Locale.ROOT, "%02x", value));
        return builder.toString();
    }

    private void emitProgress(String sessionId, long sent, long total, int filesDone, int totalFiles, String fileName) {
        JSObject payload = new JSObject();
        payload.put("sessionId", sessionId);
        payload.put("sentBytes", sent);
        payload.put("totalBytes", total);
        payload.put("filesDone", filesDone);
        payload.put("totalFiles", totalFiles);
        payload.put("fileName", fileName == null ? "" : fileName);
        emit("transferProgress", payload);
    }

    private void emitFailure(String sessionId, String message) {
        JSObject payload = new JSObject();
        payload.put("sessionId", sessionId == null ? "" : sessionId);
        payload.put("message", message);
        emit("transferFailed", payload);
    }

    /** Notifications must reach the web layer on the main thread. */
    private void emit(String event, JSObject payload) {
        try {
            if (getBridge() == null) return;
            getBridge().executeOnMainThread(() -> {
                try {
                    notifyListeners(event, payload);
                } catch (Exception ignored) {
                    // The web layer is gone; nobody is listening.
                }
            });
        } catch (Exception ignored) {
            // Bridge already torn down.
        }
    }

    private void runOnMain(Runnable action) {
        try {
            if (getActivity() != null) {
                getActivity().runOnUiThread(action);
                return;
            }
        } catch (Exception ignored) {
            // Fall through to running here.
        }
        action.run();
    }

    private void resolveCall(PluginCall call, JSObject result) {
        runOnMain(() -> call.resolve(result));
    }

    private void rejectCall(PluginCall call, String message) {
        if (call != null) call.reject(message);
    }

    private void rejectCall(PluginCall call, String message, Exception exception) {
        if (call != null) call.reject(message, exception);
    }

    private static void closeQuietly(java.io.Closeable closeable) {
        if (closeable == null) return;
        try {
            closeable.close();
        } catch (Exception ignored) {
            // Closing twice is fine.
        }
    }

    @Override
    protected void handleOnDestroy() {
        cancelled = true;
        stopReceiverNow();
        stopDiscovery();
        closeQuietly(outgoingSocket);
        NearbyTransferService.stop(getContext());
        io.shutdownNow();
        super.handleOnDestroy();
    }
}
