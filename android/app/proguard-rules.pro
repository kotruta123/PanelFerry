# The bundled reader invokes these method names through WebView's JavaScript bridge.
-keepclassmembers class studio.panelferry.reader.Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
