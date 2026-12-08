package studio.panelferry.reader;

import java.net.*;
import java.nio.charset.StandardCharsets;
import org.json.*;
import android.content.Intent;
import android.net.Uri;

/** Read public publisher metadata. Network content is returned as text to the trusted reader. */
final class Catalog {
    static void handle(final ReaderActivity a,final JSONObject req) throws JSONException {
        final String id=req.getString("id"),raw=req.getString("url");
        if(!ReaderActivity.https(raw)){a.emit("panelDeviceReply",ReaderActivity.message("id",id));return;}
        if("external".equals(req.getString("op"))){
            try{a.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(raw)));}catch(Exception ignored){}
            a.emit("panelDeviceReply",ReaderActivity.message("id",id));return;
        }
        new Thread(new Runnable(){public void run(){
            final JSONObject result=ReaderActivity.message("id",id);
            try{
                URL url=new URL(raw);
                for(int hop=0;hop<5;hop++){
                    if(!ReaderActivity.https(url.toString()))break;
                    HttpURLConnection c=(HttpURLConnection)url.openConnection();
                    try{
                        c.setInstanceFollowRedirects(false);c.setConnectTimeout(7500);c.setReadTimeout(13000);
                        c.setRequestProperty("Accept","application/atom+xml, application/rss+xml, application/json, text/html, application/xml, */*;q=0.5");
                        c.setRequestProperty("User-Agent","PanelFerry/2.5 (reader; public catalog)");
                        int status=c.getResponseCode();
                        if(status>=300&&status<400){String loc=c.getHeaderField("Location");if(loc==null)break;url=new URL(url,loc);continue;}
                        if(status!=200)break;
                        byte[] data=ReaderActivity.bytes(c.getInputStream(),3200000);
                        result.put("body",new String(data,StandardCharsets.UTF_8));result.put("url",url.toString());break;
                    }finally{c.disconnect();}
                }
            }catch(Exception ignored){}
            a.runOnUiThread(new Runnable(){public void run(){a.emit("panelDeviceReply",result);}});
        }}).start();
    }
}
