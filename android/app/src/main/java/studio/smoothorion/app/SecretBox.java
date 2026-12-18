package studio.smoothorion.app;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Session blob sealed with an Android Keystore key that never leaves the device. */
final class SecretBox {
    private static final String ALIAS = "smooth-orion-session";

    private SecretBox() {}

    static String read(Context context) {
        return read(context, "session");
    }

    static String read(Context context, String name) {
        File file = file(context, name);
        if (file == null || !file.isFile()) return file == null ? null : "";
        try {
            byte[] packed = readAll(file);
            if (packed.length < 13) return null;
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, packed, 0, 12));
            byte[] plain = cipher.doFinal(packed, 12, packed.length - 12);
            return new String(plain, StandardCharsets.UTF_8);
        } catch (Exception error) {
            return null;
        }
    }

    static boolean write(Context context, String plain) {
        return write(context, "session", plain, 200_000);
    }

    static boolean write(Context context, String name, String plain, int max) {
        if (plain == null || plain.length() > max || file(context, name) == null) return false;
        if (read(context, name) == null) return false;
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            byte[] iv = cipher.getIV();
            byte[] body = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
            byte[] packed = new byte[iv.length + body.length];
            System.arraycopy(iv, 0, packed, 0, iv.length);
            System.arraycopy(body, 0, packed, iv.length, body.length);
            File file = file(context, name);
            File tmp = new File(file.getParentFile(), file.getName() + ".tmp");
            FileOutputStream out = new FileOutputStream(tmp);
            out.write(packed);
            out.close();
            return tmp.renameTo(file);
        } catch (Exception error) {
            return false;
        }
    }

    private static File file(Context context, String name) {
        String leaf = "session".equals(name) ? "session.bin" : "name-recovery".equals(name) ? "recovery.bin" : "address".equals(name) ? "address.bin" : null;
        return leaf == null ? null : new File(context.getNoBackupFilesDir(), leaf);
    }

    private static SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (!store.containsAlias(ALIAS)) {
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build());
            generator.generateKey();
        }
        return (SecretKey) store.getKey(ALIAS, null);
    }

    private static byte[] readAll(File file) throws Exception {
        FileInputStream input = new FileInputStream(file);
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[4096];
        int read;
        while ((read = input.read(chunk)) != -1) buffer.write(chunk, 0, read);
        input.close();
        return buffer.toByteArray();
    }
}
