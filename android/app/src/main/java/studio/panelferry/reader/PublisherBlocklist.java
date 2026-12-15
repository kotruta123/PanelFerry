package studio.panelferry.reader;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** Network rules for the separate publisher browser. */
final class PublisherBlocklist {
    private static final Pattern AD_PATH = Pattern.compile(
        "^/(?:ads|adserver|adverts|advertisement|adclick|popunder|popcash)(?:/|(?:\\.php)?(?:\\?|$))",
        Pattern.CASE_INSENSITIVE);
    private final Set<String> blockedHosts = new HashSet<>(), allowedHosts = new HashSet<>();
    private final Map<String, List<String>> blockedPaths = new HashMap<>(), allowedPaths = new HashMap<>();

    PublisherBlocklist(Iterable<String> extraHosts, InputStream network) throws IOException {
        extraHosts.forEach(blockedHosts::add);
        try (BufferedReader lines = new BufferedReader(new InputStreamReader(network, StandardCharsets.UTF_8))) {
            String rule;
            while ((rule = lines.readLine()) != null) {
                if (rule.isEmpty() || rule.charAt(0) == '#') continue;
                boolean block = rule.charAt(0) == '+';
                int slash = rule.indexOf('/');
                if (slash < 0) (block ? blockedHosts : allowedHosts).add(rule.substring(1));
                else (block ? blockedPaths : allowedPaths).computeIfAbsent(rule.substring(1, slash), key -> new ArrayList<>())
                    .add(rule.substring(slash));
            }
        }
    }

    boolean blocks(String host, String path) {
        if (host == null) return false;
        String key = host.toLowerCase(Locale.ROOT);
        if (key.endsWith(".")) key = key.substring(0, key.length() - 1);
        boolean blocked = false;
        while (!key.isEmpty()) {
            if (allowedHosts.contains(key) || startsWith(path, allowedPaths.get(key))) return false;
            blocked |= blockedHosts.contains(key) || startsWith(path, blockedPaths.get(key));
            int dot = key.indexOf('.');
            if (dot < 0) break;
            key = key.substring(dot + 1);
        }
        return blocked || path != null && AD_PATH.matcher(path).find();
    }

    private static boolean startsWith(String value, List<String> prefixes) {
        if (value == null || prefixes == null) return false;
        for (String prefix : prefixes) {
            if (value.regionMatches(true, 0, prefix, 0, prefix.length())) return true;
        }
        return false;
    }
}
