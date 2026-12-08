package studio.panelferry.reader;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Small app-private values encrypted with a non-exportable device key. */
final class SecureValue {
    private final Context context;
    private final String name;

    SecureValue(Context context, String name) {
        this.context = context;
        this.name = name;
    }

    String read() throws Exception {
        String data = preferences().getString(name, "");
        if (data.isEmpty()) return "";
        String[] parts = data.split("\\.", 2);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.getDecoder().decode(parts[0])));
        return new String(cipher.doFinal(Base64.getDecoder().decode(parts[1])), StandardCharsets.UTF_8);
    }

    boolean write(String value) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        Base64.Encoder encoder = Base64.getEncoder();
        String packed = encoder.encodeToString(cipher.getIV()) + "." +
            encoder.encodeToString(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)));
        return preferences().edit().putString(name, packed).commit();
    }

    boolean clear() { return preferences().edit().remove(name).commit(); }

    private SharedPreferences preferences() { return context.getSharedPreferences(name, Context.MODE_PRIVATE); }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey key = (SecretKey) store.getKey(name, null);
        if (key != null) return key;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(name, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }
}
