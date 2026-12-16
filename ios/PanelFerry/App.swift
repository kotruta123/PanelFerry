import SwiftUI
import UIKit
import WebKit
import Translation
import NaturalLanguage
import Vision
import ImageIO
import UniformTypeIdentifiers
import Security
import CryptoKit
import UserNotifications

@main
struct PanelFerryApp: App {
    init() { UNUserNotificationCenter.current().delegate = ReaderNotifications.shared }
    var body: some Scene { WindowGroup { ReaderWindow() } }
}

// A tap can launch the app before the bundled reader is ready.
private final class ReaderNotifications: NSObject, UNUserNotificationCenterDelegate {
    static let shared = ReaderNotifications()
    @MainActor private weak var shell: WKWebView?
    @MainActor private var pendingUpdates = false

    @MainActor func connect(_ webView: WKWebView) {
        shell = webView
        if pendingUpdates { showUpdates() }
    }

    @MainActor private func showUpdates() {
        guard let shell else { pendingUpdates = true; return }
        pendingUpdates = false
        shell.evaluateJavaScript("window.panelFerryShowUpdates?.()", completionHandler: nil)
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification)
        async -> UNNotificationPresentationOptions { [.banner, .list, .sound] }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        if response.actionIdentifier == UNNotificationDefaultActionIdentifier,
           response.notification.request.content.userInfo["action"] as? String == "updates" {
            await showUpdates()
        }
    }
}

@MainActor
private final class TranslatorQueue: ObservableObject {
    @Published var config: TranslationSession.Configuration?
    private var job: (id: String, lines: [String], finish: ([String: Any]) -> Void)?
    private var pair = ""
    func request(_ id: String, _ from: String, _ to: String, _ lines: [String], reply: @escaping ([String: Any]) -> Void) {
        Task {
            let src = Locale.Language(identifier: from), dst = Locale.Language(identifier: to)
            let status = await LanguageAvailability().status(from: src, to: dst)
            guard status != .unsupported else { reply(["id":id]); return }
            job?.finish(["id": job?.id ?? "", "cancelled": true])
            job = (id, lines, reply)
            if pair == from + ":" + to, config != nil {
                config?.invalidate()
            } else {
                pair = from + ":" + to
                config = TranslationSession.Configuration(source: src, target: dst)
            }
        }
    }
    func handle(_ session: TranslationSession) async {
        guard let task = job else { return }
        do {
            try await session.prepareTranslation()
            let requests = task.lines.enumerated().map {
                TranslationSession.Request(sourceText: $0.element, clientIdentifier: String($0.offset))
            }
            let results = try await session.translations(from: requests)
            var texts = Array(repeating: "", count: requests.count)
            for result in results {
                if let key = result.clientIdentifier, let i = Int(key), texts.indices.contains(i) { texts[i] = result.targetText }
            }
            guard job?.id == task.id else { return }
            task.finish(texts.allSatisfy { !$0.isEmpty } ? ["id": task.id, "texts": texts] : ["id":task.id])
        } catch {
            guard job?.id == task.id else { return }
            task.finish((error is CancellationError || (error as NSError).code == NSUserCancelledError) ? ["id":task.id,"cancelled":true] : ["id":task.id])
        }
        if job?.id == task.id { job = nil }
    }
}
private struct ReaderWindow: View {
    @StateObject private var queue = TranslatorQueue()
    @State private var immersive = false
    var body: some View {
        ReaderScreen(queue: queue, onImmersiveChange: { immersive = $0 })
            .ignoresSafeArea(.container, edges: immersive ? .vertical : [])
            .statusBar(hidden: immersive)
            .persistentSystemOverlays(immersive ? .hidden : .automatic)
            .translationTask(queue.config) { session in await queue.handle(session) }
    }
}
private struct ReaderScreen: UIViewControllerRepresentable {
    let queue: TranslatorQueue
    let onImmersiveChange: (Bool) -> Void
    func makeUIViewController(context: Context) -> ReaderController { ReaderController(queue, onImmersiveChange) }
    func updateUIViewController(_ view: ReaderController, context: Context) {}
}

private func publicURL(_ str: String) -> URL? {
    guard let v = URLComponents(string:str), v.scheme?.lowercased()=="https", v.host != nil, v.user == nil, v.password == nil else {return nil}
    return v.url
}
private struct PublisherFilter: Sendable {
    var blockedHosts=Set<String>(), allowedHosts=Set<String>()
    var blockedPaths=[String:[String]](), allowedPaths=[String:[String]]()

    init(_ assets:URL) {
        let extra=assets.appendingPathComponent("publisher-blocklist.json")
        if let data=try? Data(contentsOf:extra),let hosts=try? JSONDecoder().decode([String].self,from:data) {
            blockedHosts.formUnion(hosts)
        }
        let source=assets.appendingPathComponent("publisher-network.txt")
        guard let list=try? String(contentsOf:source,encoding:.utf8) else{return}
        for line in list.split(whereSeparator:\.isNewline) where line.first=="+" || line.first=="-" {
            let pair=line.dropFirst().split(separator:"/",maxSplits:1,omittingEmptySubsequences:false)
            let host=String(pair[0]),block=line.first=="+"
            if pair.count==1 {
                if block {blockedHosts.insert(host)} else {allowedHosts.insert(host)}
            } else if block {
                blockedPaths[host,default:[]].append("/"+pair[1])
            } else {allowedPaths[host,default:[]].append("/"+pair[1])}
        }
    }

    func blocks(_ url:URL)->Bool {
        guard let parts=URLComponents(url:url,resolvingAgainstBaseURL:false),let host=parts.host else{return false}
        let path=(parts.percentEncodedPath.isEmpty ? "/" : parts.percentEncodedPath).lowercased() +
            (parts.percentEncodedQuery.map{"?"+$0.lowercased()} ?? "")
        var key=Substring(host.lowercased().trimmingCharacters(in:CharacterSet(charactersIn:".")))
        var blocked=false
        while !key.isEmpty {
            let domain=String(key)
            if allowedHosts.contains(domain) || allowedPaths[domain]?.contains(where:{path.hasPrefix($0)})==true {return false}
            blocked = blocked || blockedHosts.contains(domain) || blockedPaths[domain]?.contains(where:{path.hasPrefix($0)})==true
            guard let dot=key.firstIndex(of:".") else{break}
            key=key[key.index(after:dot)...]
        }
        return blocked || path.range(of:#"^/(?:ads|adserver|adverts|advertisement|adclick|popunder|popcash)(?:/|(?:\.php)?(?:\?|$))"#,
            options:.regularExpression) != nil
    }

    func encodedRules()->String? {
        func rule(_ host:String,_ path:String?,allow:Bool)->[String:Any] {
            let prefix = #"^https?://([a-z0-9_%.-]+[.])?"# + NSRegularExpression.escapedPattern(for:host)
            let suffix = path.map { #"(:[0-9]+)?"# + NSRegularExpression.escapedPattern(for:$0) } ?? #"[:/]"#
            return ["trigger":["url-filter":prefix+suffix,"url-filter-is-case-sensitive":path==nil],
                    "action":["type":allow ? "ignore-previous-rules" : "block"]]
        }
        var rules=blockedHosts.sorted().map{rule($0,nil,allow:false)}
        for (host,paths) in blockedPaths {rules += paths.map{rule(host,$0,allow:false)}}
        rules += allowedHosts.sorted().map{rule($0,nil,allow:true)}
        for (host,paths) in allowedPaths {rules += paths.map{rule(host,$0,allow:true)}}
        guard let data=try? JSONSerialization.data(withJSONObject:rules) else{return nil}
        return String(data:data,encoding:.utf8)
    }
}

private final class ManualRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}
private enum ReaderError: Error { case unavailable }

private final class ChapterFile {
    let key = UUID().uuidString
    let url: URL
    private let expected: Int
    private let output: FileHandle
    private var written = 0

    init(_ message: [String:Any]) throws {
        guard let name = message["name"] as? String, name.utf8.count <= 240,
              !name.contains("/"), !name.contains("\\"), name.rangeOfCharacter(from: .controlCharacters) == nil,
              name.hasSuffix(".pdf") || name.hasSuffix(".txt"),
              let size = message["size"] as? Int, (1...Int(Int32.max)).contains(size)
        else { throw ReaderError.unavailable }
        expected = size
        let files = FileManager.default
        let directory = files.temporaryDirectory.appendingPathComponent(key, isDirectory: true)
        url = directory.appendingPathComponent(name)
        try files.createDirectory(at: directory, withIntermediateDirectories: false)
        do {
            guard files.createFile(atPath: url.path, contents: nil) else { throw ReaderError.unavailable }
            output = try FileHandle(forWritingTo: url)
        } catch {
            try? files.removeItem(at: directory)
            throw error
        }
    }

    func write(_ message: [String:Any]) throws {
        guard message["offset"] as? Int == written, let encoded = message["data"] as? String,
              encoded.utf8.count <= 349528, let chunk = Data(base64Encoded: encoded),
              (1...262144).contains(chunk.count), written + chunk.count <= expected
        else { throw ReaderError.unavailable }
        try output.write(contentsOf: chunk)
        written += chunk.count
    }

    func finish() throws {
        guard written == expected else { throw ReaderError.unavailable }
        try output.close()
    }

    deinit {
        try? output.close()
        try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
    }
}

private final class Images {
    private let redirects = ManualRedirects()
    private lazy var session: URLSession = {
        let cfg=URLSessionConfiguration.ephemeral
        cfg.httpShouldSetCookies=false;cfg.httpCookieStorage=nil;cfg.timeoutIntervalForRequest=20
        return URLSession(configuration:cfg,delegate:redirects,delegateQueue:nil)
    }()
    private let cache=NSCache<NSString,NSData>()
    init(){cache.totalCostLimit=24*1024*1024}
    func reset(){cache.removeAllObjects()}
    func load(_ initial: String, page: String, cookies: [HTTPCookie]) async throws -> Data {
        guard var target=publicURL(initial), let parent=publicURL(page) else {throw ReaderError.unavailable}
        let key=(page+"\n"+initial) as NSString
        if let hit=cache.object(forKey:key){return hit as Data}
        for _ in 0..<5 {
            try Task.checkCancellation()
            var r=URLRequest(url:target);r.setValue("image/*",forHTTPHeaderField:"Accept")
            var parts=URLComponents(url:parent,resolvingAgainstBaseURL:false)
            parts?.path="/";parts?.query=nil;parts?.fragment=nil;r.setValue(parts?.string,forHTTPHeaderField:"Referer")
            if target.host==parent.host {
                let allowed=cookies.filter { cookie in
                    let domain=cookie.domain.trimmingCharacters(in:CharacterSet(charactersIn:".")).lowercased()
                    let host=(target.host ?? "").lowercased(),path=target.path.isEmpty ? "/" : target.path
                    let pathOK=path==cookie.path || (path.hasPrefix(cookie.path) && (cookie.path.hasSuffix("/") || path.dropFirst(cookie.path.count).first=="/"))
                    return (host==domain || host.hasSuffix("."+domain)) && pathOK && (cookie.expiresDate ?? .distantFuture) > Date()
                }
                for (k,v) in HTTPCookie.requestHeaderFields(with:allowed){r.setValue(v,forHTTPHeaderField:k)}
            }
            let (temp,response)=try await session.download(for:r)
            defer { try? FileManager.default.removeItem(at:temp) }
            guard let http=response as? HTTPURLResponse else{throw ReaderError.unavailable}
            if (300..<400).contains(http.statusCode),let location=http.value(forHTTPHeaderField:"Location"),let u=URL(string:location,relativeTo:target)?.absoluteURL,publicURL(u.absoluteString) != nil {target=u;continue}
            let size=try temp.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? Int.max
            guard http.statusCode==200,size<=20*1024*1024 else{throw ReaderError.unavailable}
            let data=try Data(contentsOf:temp)
            guard CGImageSourceCreateWithData(data as CFData,nil) != nil else{throw ReaderError.unavailable}
            cache.setObject(data as NSData,forKey:key,cost:data.count);return data
        }
        throw ReaderError.unavailable
    }
}

@MainActor
private final class LocalContent: NSObject, WKURLSchemeHandler {
    let root:URL, images:Images
    var cookies:[HTTPCookie]=[]
    var pending:[ObjectIdentifier:Task<Void,Never>]=[:]
    init(_ root:URL, _ images:Images) {self.root=root;self.images=images}
    func webView(_ webView:WKWebView,start urlSchemeTask:WKURLSchemeTask) {
        guard let url=urlSchemeTask.request.url else{return}
        let id=ObjectIdentifier(urlSchemeTask)
        pending[id]=Task { [weak self] in
            guard let self=self else{return}
            do{
                let bytes:Data, mime:String
                if url.path=="/media" {
                    let items=URLComponents(url:url,resolvingAgainstBaseURL:false)?.queryItems ?? []
                    let source=items.first(where:{$0.name=="url"})?.value ?? "",page=items.first(where:{$0.name=="page"})?.value ?? ""
                    bytes=try await self.images.load(source,page:page,cookies:self.cookies)
                    if let src=CGImageSourceCreateWithData(bytes as CFData,nil),let type=CGImageSourceGetType(src){mime=UTType(type as String)?.preferredMIMEType ?? "application/octet-stream"}else{throw ReaderError.unavailable}
                }else{
                    let path=String(url.path.dropFirst())
                    guard !path.isEmpty,!path.split(separator:"/").contains(".."),!path.contains("\\") else{throw ReaderError.unavailable}
                    let file=self.root.appendingPathComponent(path)
                    bytes=try Data(contentsOf:file,options:.mappedIfSafe)
                    let m=["js":"application/javascript","css":"text/css","html":"text/html","wasm":"application/wasm","webp":"image/webp","svg":"image/svg+xml","ttf":"font/ttf","png":"image/png","json":"application/json"]
                    mime=m[file.pathExtension] ?? "application/octet-stream"
                }
                guard self.pending.removeValue(forKey:id) != nil,!Task.isCancelled else{return}
                let resp=URLResponse(url:url,mimeType:mime,expectedContentLength:bytes.count,textEncodingName:nil)
                urlSchemeTask.didReceive(resp);urlSchemeTask.didReceive(bytes);urlSchemeTask.didFinish()
            }catch{if self.pending.removeValue(forKey:id) != nil && !Task.isCancelled {urlSchemeTask.didFailWithError(error)}}
        }
    }
    func webView(_ webView:WKWebView,stop urlSchemeTask:WKURLSchemeTask){pending.removeValue(forKey:ObjectIdentifier(urlSchemeTask))?.cancel()}
}

private enum PageOCR {
    static func recognize(_ data:Data,hint:String)throws->[String:Any] {
        guard let source=CGImageSourceCreateWithData(data as CFData,nil),
              let image=CGImageSourceCreateThumbnailAtIndex(source,0,[kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:22000] as CFDictionary) else{throw ReaderError.unavailable}
        let w=image.width,h=image.height
        var items=[[String:Any]]()
        let tile=2000, overlap=140
        let req=VNRecognizeTextRequest()
        req.recognitionLevel = .accurate
        req.usesLanguageCorrection=true
        req.automaticallyDetectsLanguage=true
        let supported=try req.supportedRecognitionLanguages()
        let preferred=hint=="ko" ? ["ko","en"] : [hint,"ko","ja","zh-Hans","zh-Hant","en","ru","fr","de","es","it","ro"]
        var choices=[String]()
        for lang in preferred where !lang.isEmpty {
            if let match=supported.first(where:{$0==lang || $0.hasPrefix(lang+"-")}),!choices.contains(match){choices.append(match)}
        }
        if !choices.isEmpty {req.recognitionLanguages=choices}
        for y in stride(from:0,to:h,by:tile-overlap) {
            let th=min(tile,h-y)
            guard let clipped=image.cropping(to:CGRect(x:0,y:y,width:w,height:th)) else{continue}
            try VNImageRequestHandler(cgImage:clipped,options:[:]).perform([req])
            for obs in req.results ?? []{
                guard let candidate=obs.topCandidates(1).first,candidate.confidence>0.24 else{continue}
                let box=obs.boundingBox,top=(Double(y)+(1-box.maxY)*Double(th))/Double(h)
                let height=box.height*Double(th)/Double(h)
                if items.contains(where:{ old in
                    guard let bb=old["box"] as? [Double],(old["text"] as? String)==candidate.string else{return false}
                    let overlapX=max(0,min(bb[0]+bb[2],box.maxX)-max(bb[0],box.minX))
                    let overlapY=max(0,min(bb[1]+bb[3],top+height)-max(bb[1],top))
                    return overlapX*overlapY>min(bb[2]*bb[3],box.width*height)*0.6
                }){continue}
                let n=NLLanguageRecognizer();n.processString(candidate.string)
                items.append(["text":candidate.string,"lang":n.dominantLanguage?.rawValue ?? hint,"confidence":Double(candidate.confidence),"box":[box.minX,top,box.width,height]])
            }
            if y+th>=h{break}
        }
        return ["width":w,"height":h,"regions":items]
    }
}

@MainActor
private final class ReaderController:UIViewController,WKNavigationDelegate,WKScriptMessageHandler,UIGestureRecognizerDelegate,UIDocumentPickerDelegate {
    let queue:TranslatorQueue
    private var incomingChapter: ChapterFile?
    private var presentedChapter: ChapterFile?
    private var translationRun: String?
    private var translationTask: UIBackgroundTaskIdentifier = .invalid
    private let resumeKey = "interruptedTranslation"
    private var shell: WKWebView!
    private var source: WKWebView?
    private var overlay: UIStackView?
    private var layout:WKWebView?
    private var retainedLayout:WKWebView?
    private var layoutPane:UIView?
    private var layoutBar:UIStackView?
    private var layoutFullscreenButton:UIButton?
    private var layoutTop:NSLayoutConstraint?
    private var layoutUnderBar:NSLayoutConstraint?
    private var layoutImmersive=false
    private var layoutChromeTimer:DispatchWorkItem?
    private var layoutStatus:UILabel?
    private var layoutURL:URL?
    private var layoutScript=""
    private var publisherCleaner=""
    private var publisherRules:WKContentRuleList?
    private var publisherFilter:PublisherFilter?
    private var sourceAds=true, layoutAds=true, retainedAds=true
    private var sourceURL:URL?
    private var sourceCommitted=false
    private var layoutToken=""
    private var layoutProgress=""
    private var layoutReady=false
    private var layoutTranslated=true
    private var russianUI=false
    private func ui(_ english:String,_ russian:String)->String { russianUI ? russian : english }
    private var layoutNear = -1
    private var layoutFirst = -1
    private var layoutOffset = -1.0
    private var layoutFirstOffset = 0.0
    private var layoutReview = false
    private var layoutPlacing = false
    private var layoutReturning = false
    private var layoutPositionPass = 0
    private let images=Images()
    private var local:LocalContent!
    private var capture="",token=""
    private var backgroundSource=false
    private var generation=0
    private let onImmersiveChange: (Bool) -> Void
    private var immersive = false
    init(_ queue:TranslatorQueue,_ onImmersiveChange:@escaping (Bool) -> Void){
        self.queue=queue;self.onImmersiveChange=onImmersiveChange;super.init(nibName:nil,bundle:nil)
    }
    required init?(coder:NSCoder){fatalError("Use ReaderWindow")}
    override var prefersStatusBarHidden: Bool { immersive }
    override var prefersHomeIndicatorAutoHidden: Bool { immersive }
    private func setImmersive(_ enabled:Bool) {
        guard immersive != enabled else{return}
        immersive=enabled
        onImmersiveChange(enabled)
        setNeedsStatusBarAppearanceUpdate()
        setNeedsUpdateOfHomeIndicatorAutoHidden()
    }
    override func viewDidLoad(){
        super.viewDidLoad();view.backgroundColor = .systemBackground
        let assets=Bundle.main.resourceURL!.appendingPathComponent("reader",isDirectory:true)
        local=LocalContent(assets,images)
        let cfg=WKWebViewConfiguration();cfg.websiteDataStore = .default()
        cfg.setURLSchemeHandler(local,forURLScheme:"panelferry");cfg.userContentController.add(self,name:"panel")
        prepareResume(cfg.userContentController)
        NotificationCenter.default.addObserver(self, selector: #selector(extendTranslation(_:)), name: UIApplication.didBecomeActiveNotification, object: nil)
        shell=WKWebView(frame:.zero,configuration:cfg);shell.navigationDelegate=self;shell.scrollView.contentInsetAdjustmentBehavior = .never;pin(shell)
        capture=["publisher-policy.js","capture.js"].compactMap {
            try? String(contentsOf:assets.appendingPathComponent($0),encoding:.utf8)
        }.joined(separator:"\n")
        publisherCleaner=["publisher-policy.js","publisher-clean.js"].compactMap {
            try? String(contentsOf:assets.appendingPathComponent($0),encoding:.utf8)
        }.joined(separator:"\n")
        layoutScript=(try? String(contentsOf:assets.appendingPathComponent("publisher-layout.js"),encoding:.utf8)) ?? ""
        compilePublisherRules(assets)
        shell.load(URLRequest(url:URL(string:"panelferry://app/index.html")!))
    }
    private func compilePublisherRules(_ assets:URL) {
        let filter=PublisherFilter(assets)
        publisherFilter=filter
        let identifier="PanelFerryPublisher28"
        let store=WKContentRuleListStore.default()
        store?.lookUpContentRuleList(forIdentifier:identifier){[weak self] found,_ in
            Task { @MainActor in
                if let found {self?.installPublisherRules(found);return}
                guard let json=await Task.detached(priority:.utility,operation:{filter.encodedRules()}).value else{return}
                store?.compileContentRuleList(forIdentifier:identifier,encodedContentRuleList:json){[weak self] compiled,_ in
                    Task { @MainActor in if let compiled {self?.installPublisherRules(compiled)} }
                }
            }
        }
    }
    private func installPublisherRules(_ rules:WKContentRuleList) {
        publisherRules=rules
        if sourceAds {source?.configuration.userContentController.add(rules)}
        if layoutAds {layout?.configuration.userContentController.add(rules)}
        if retainedAds {retainedLayout?.configuration.userContentController.add(rules)}
    }
    private func publisherConfiguration(_ blockAds:Bool)->WKWebViewConfiguration {
        let cfg=WKWebViewConfiguration();cfg.websiteDataStore = .nonPersistent()
        if blockAds {
            cfg.preferences.javaScriptCanOpenWindowsAutomatically=false
            if let publisherRules {cfg.userContentController.add(publisherRules)}
            cfg.userContentController.addUserScript(WKUserScript(source:publisherCleaner,injectionTime:.atDocumentStart,forMainFrameOnly:false))
        }
        return cfg
    }
    private func pin(_ v:UIView){
        view.addSubview(v);v.translatesAutoresizingMaskIntoConstraints=false;let guide=view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([v.leadingAnchor.constraint(equalTo:guide.leadingAnchor),v.trailingAnchor.constraint(equalTo:guide.trailingAnchor),v.topAnchor.constraint(equalTo:guide.topAnchor),v.bottomAnchor.constraint(equalTo:guide.bottomAnchor)])
    }
    private func emit(_ name:String,_ value:[String:Any]){
        shell.callAsyncJavaScript("window[callback]?.(payload)",arguments:["callback":name,"payload":value],in:nil,in:.page,completionHandler:nil)
    }

    // The JS draft stores all progress. Only remember which run was active so a
    // manual pause does not turn into an automatic restart after termination.
    private func prepareResume(_ controller: WKUserContentController) {
        controller.removeAllUserScripts()
        guard let token = UserDefaults.standard.string(forKey: resumeKey),
              let data = try? JSONEncoder().encode(token) else { return }
        let script = "window.interruptedTranslation = " + String(decoding: data, as: UTF8.self)
        controller.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    @objc private func extendTranslation(_ notification: NSNotification? = nil) {
        guard translationRun != nil, translationTask == .invalid else { return }
        translationTask = UIApplication.shared.beginBackgroundTask(withName: "Chapter translation") { [weak self] in
            self?.endTranslationTask()
        }
    }

    private func endTranslationTask() {
        guard translationTask != .invalid else { return }
        UIApplication.shared.endBackgroundTask(translationTask)
        translationTask = .invalid
    }

    private func translationWork(_ message: [String:Any]) {
        guard let run = message["run"] as? String, let running = message["running"] as? Bool,
              let token = message["token"] as? String, !token.isEmpty, token.utf8.count <= 160 else { return }
        if running {
            guard run != translationRun else { return }
            translationRun = run
            UserDefaults.standard.set(token, forKey: resumeKey)
            extendTranslation()
        } else {
            guard run == translationRun else { return }
            translationRun = nil
            UserDefaults.standard.removeObject(forKey: resumeKey)
            endTranslationTask()
        }
        prepareResume(shell.configuration.userContentController)
    }

    private func exportChapter(_ message: [String:Any], _ id: String) {
        let op = message["op"] as? String
        do {
            if op == "begin" {
                let file = try ChapterFile(message)
                incomingChapter = file
                emit("panelDeviceReply", ["id": id, "ok": true, "key": file.key])
                return
            }
            guard let file = incomingChapter, message["key"] as? String == file.key else {
                emit("panelDeviceReply", ["id": id, "ok": false])
                return
            }
            switch op {
            case "write": try file.write(message)
            case "cancel": incomingChapter = nil
            case "share", "save":
                guard presentedViewController == nil, view.window != nil else { throw ReaderError.unavailable }
                try file.finish()
                incomingChapter = nil
                presentedChapter = file
                if op == "share" {
                    let sheet = UIActivityViewController(activityItems: [file.url], applicationActivities: nil)
                    sheet.popoverPresentationController?.sourceView = view
                    sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                    sheet.completionWithItemsHandler = { [weak self] _, _, _, _ in
                        Task { @MainActor in self?.presentedChapter = nil }
                    }
                    present(sheet, animated: true)
                } else {
                    let picker = UIDocumentPickerViewController(forExporting: [file.url], asCopy: true)
                    picker.delegate = self
                    present(picker, animated: true)
                }
            default: throw ReaderError.unavailable
            }
            emit("panelDeviceReply", ["id": id, "ok": true])
        } catch {
            incomingChapter = nil
            emit("panelDeviceReply", ["id": id, "ok": false])
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { presentedChapter = nil }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { presentedChapter = nil }

    private func notifications(_ message: [String:Any], _ id: String) async {
        let center = UNUserNotificationCenter.current()
        let op = message["op"] as? String
        if op == "request" {
            _ = try? await center.requestAuthorization(options: [.alert, .sound])
        }
        let settings = await center.notificationSettings()
        let granted = [UNAuthorizationStatus.authorized, .provisional, .ephemeral].contains(settings.authorizationStatus)
        var sent = false
        if granted, op == "notify", let title = message["title"] as? String, let body = message["body"] as? String {
            let content = UNMutableNotificationContent()
            content.title = String(title.prefix(160))
            content.body = String(body.prefix(600))
            content.sound = .default
            if message["action"] as? String == "updates" { content.userInfo = ["action": "updates"] }
            do {
                try await center.add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
                sent = true
            } catch {}
        }
        emit("panelDeviceReply", ["id": id, "granted": granted, "sent": sent])
    }

    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage) {
        guard message.webView===shell,message.frameInfo.isMainFrame,message.frameInfo.request.url?.scheme=="panelferry",let e=message.body as? [String:Any],let kind=e["kind"] as? String else{return}
        if kind=="language" {russianUI=(e["locale"] as? String)=="ru";return}
        if kind=="translationWork" {translationWork(e);return}
        if ["open","preload"].contains(kind),let raw=e["url"] as? String,let url=publicURL(raw),let token=e["token"] as? String{
            openSource(url,token,behind:kind=="preload",blockAds:e["blockAds"] as? Bool ?? true);return
        }
        if kind=="stopPreload",backgroundSource,e["token"] as? String == token{closeSource();return}
        guard let id=e["id"] as? String else{return}
        if kind=="digest" {
            guard let base64=e["base64"] as? String,base64.utf8.count<=23_000_000 else {
                emit("panelDeviceReply",["id":id])
                return
            }
            Task {
                let digest=await Task.detached(priority:.utility) {
                    guard let data=Data(base64Encoded:base64) else{return ""}
                    return SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()
                }.value
                emit("panelDeviceReply",["id":id,"digest":digest])
            }
            return
        }
        if kind=="exportChapter" {exportChapter(e,id);return}
        if kind=="notifications" {Task {await notifications(e,id)};return}
        if kind=="immersive",let enabled=e["enabled"] as? Bool {
            setImmersive(enabled);emit("panelDeviceReply",["id":id]);return
        }
        if kind=="layout" {handleLayout(e,id);return}
        if kind=="catalog",let raw=e["url"] as? String,let url=publicURL(raw){
            if e["op"] as? String == "external"{UIApplication.shared.open(url);emit("panelDeviceReply",["id":id]);return}
            Task {
                var reply:[String:Any]=["id":id];var target=url
                do{
                    for _ in 0..<5{
                        var request=URLRequest(url:target);request.timeoutInterval=13;request.setValue("PanelFerry/2.5 (reader; public catalog)",forHTTPHeaderField:"User-Agent")
                        let (file,response)=try await translationNetwork.download(for:request)
                        defer{try? FileManager.default.removeItem(at:file)}
                        guard let http=response as? HTTPURLResponse else{break}
                        if (300..<400).contains(http.statusCode),let loc=http.value(forHTTPHeaderField:"Location"),let dest=URL(string:loc,relativeTo:target)?.absoluteURL,publicURL(dest.absoluteString) != nil{target=dest;continue}
                        guard http.statusCode==200,(try file.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? Int.max)<=3200000 else{break}
                        reply["body"]=try String(contentsOf:file,encoding:.utf8);reply["url"]=target.absoluteString;break
                    }
                }catch{}
                emit("panelDeviceReply",reply)
            };return
        }
        if kind=="account" {account(e,id);return}
        if kind=="cloud" {cloud(e,id);return}
        if kind=="detect",let text=e["text"] as? String {
            let rec=NLLanguageRecognizer();rec.processString(text)
            let best=rec.languageHypotheses(withMaximum:1).first
            emit("panelDeviceReply",["id":id,"lang":best?.key.rawValue ?? "","confidence":best?.value ?? 0]);return
        }
        if kind=="translate",let from=e["from"] as? String,let to=e["to"] as? String,let lines=e["texts"] as? [String]{
            queue.request(id,from,to,lines){[weak self] in self?.emit("panelDeviceReply",$0)};return
        }
        if kind=="imageData",let raw=e["url"] as? String,let page=e["page"] as? String {
            Task {
                do{let data=try await images.load(raw,page:page,cookies:local.cookies)
                    guard let src=CGImageSourceCreateWithData(data as CFData,nil),let t=CGImageSourceGetType(src) else{throw ReaderError.unavailable}
                    emit("panelDeviceReply",["id":id,"content":data.base64EncodedString(),"mime":UTType(t as String)?.preferredMIMEType ?? "image/png"])
                }catch{emit("panelDeviceReply",["id":id])}
            };return
        }
        if kind=="ocr",let raw=e["url"] as? String,let page=e["page"] as? String {
            let hint=e["hint"] as? String ?? ""
            Task {
                do{let data=try await images.load(raw,page:page,cookies:local.cookies)
                    let digest=await Task.detached(priority:.utility){SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()}.value
                    if e["knownHash"] as? String == digest {emit("panelDeviceReply",["id":id,"cached":true,"digest":digest]);return}
                    var result=try await Task.detached(priority:.userInitiated){try PageOCR.recognize(data,hint:hint)}.value
                    result["digest"]=digest;result["id"]=id;emit("panelDeviceReply",result)
                }catch{emit("panelDeviceReply",["id":id])}
            }
        }
    }

    private lazy var translationNetwork: URLSession = {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.urlCache=nil;cfg.httpCookieStorage=nil;cfg.httpShouldSetCookies=false;cfg.timeoutIntervalForRequest=60
        return URLSession(configuration:cfg,delegate:ManualRedirects(),delegateQueue:nil)
    }()
    private func account(_ e:[String:Any],_ id:String) {
        func reply(_ extra:[String:Any]=[:]) {
            var message=extra
            message["id"]=id
            emit("panelDeviceReply",message)
        }
        let key:[String:Any]=[kSecClass as String:kSecClassGenericPassword,kSecAttrService as String:"studio.panelferry.account",kSecAttrAccount as String:"refresh"]
        switch e["op"] as? String {
        case "read":
            var query=key
            query[kSecReturnData as String]=true
            var out:CFTypeRef?
            if SecItemCopyMatching(query as CFDictionary,&out)==errSecSuccess,
               let data=out as? Data,let token=String(data:data,encoding:.utf8) {reply(["token":token])}
            else {reply()}
        case "write":
            guard let token=e["token"] as? String,!token.isEmpty,token.utf8.count<=4096 else{reply();return}
            let attributes:[String:Any]=[kSecValueData as String:Data(token.utf8),kSecAttrAccessible as String:kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
            let status=SecItemUpdate(key as CFDictionary,attributes as CFDictionary)
            reply(["stored":status==errSecSuccess || (status==errSecItemNotFound && SecItemAdd(key.merging(attributes){_,r in r} as CFDictionary,nil)==errSecSuccess)])
        case "clear":
            let status=SecItemDelete(key as CFDictionary)
            reply(["stored":status==errSecSuccess || status==errSecItemNotFound])
        case "request":
            guard let raw=e["url"] as? String,let url=publicURL(raw),let parts=URLComponents(url:url,resolvingAgainstBaseURL:false),parts.port==nil,parts.fragment==nil,
                  let method=e["method"] as? String,let bearer=e["bearer"] as? String,bearer.count<=6000,
                  bearer.range(of:"^[a-zA-Z0-9_.-]*$",options:.regularExpression) != nil else{reply();return}
            let path=parts.path,host=parts.host
            let auth=host=="identitytoolkit.googleapis.com" && path.range(of:"^/v1/accounts:(signUp|signInWithPassword|lookup|sendOobCode|delete)$",options:.regularExpression) != nil
            let refresh=host=="securetoken.googleapis.com" && path=="/v1/token"
            let prefix=#"^/v1/projects/[a-z][a-z0-9-]{4,28}[a-z0-9]/databases/\(default\)/documents"#
            let read=method=="GET" && path.range(of:prefix+#"/(readerOwners|readerSync)/[^/]{1,254}$"#,options:.regularExpression) != nil
            let write=method=="POST" && path.range(of:prefix+":commit$",options:.regularExpression) != nil
            guard (method=="POST" && (auth||refresh)) || (host=="firestore.googleapis.com" && (read||write)) else{reply();return}
            var request=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:18)
            request.httpMethod=method
            if !bearer.isEmpty {request.setValue("Bearer "+bearer,forHTTPHeaderField:"Authorization")}
            if method=="POST" {
                let data=Data((e["body"] as? String ?? "").utf8)
                guard data.count<=768000 else{reply();return}
                request.httpBody=data
                request.setValue(refresh ? "application/x-www-form-urlencoded" : "application/json",forHTTPHeaderField:"Content-Type")
            }
            Task {
                do {
                    let (temp,response)=try await translationNetwork.download(for:request)
                    defer { try? FileManager.default.removeItem(at:temp) }
                    guard let http=response as? HTTPURLResponse else{reply();return}
                    let size=try temp.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? Int.max
                    guard size<=768000 else{reply();return}
                    reply(["status":http.statusCode,"body":try String(contentsOf:temp,encoding:.utf8)])
                }catch{reply(["unavailable":true])}
            }
        default: reply()
        }
    }


    private struct DeepLCredential: Codable {
        let key:String
        let free:Bool
    }
    private struct DeepLFailure: Error {
        let status:Int
        let message:String
    }
    private let deepLIdentity:[String:Any]=[
        kSecClass as String:kSecClassGenericPassword,
        kSecAttrService as String:"studio.panelferry.deepl",
        kSecAttrAccount as String:"api"
    ]
    private func deepLCredential()->DeepLCredential? {
        var query=deepLIdentity;query[kSecReturnData as String]=true
        var output:CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary,&output)==errSecSuccess,let data=output as? Data else{return nil}
        return try? JSONDecoder().decode(DeepLCredential.self,from:data)
    }
    private func saveDeepL(_ credential:DeepLCredential) throws {
        let data=try JSONEncoder().encode(credential)
        let attrs:[String:Any]=[kSecValueData as String:data,kSecAttrAccessible as String:kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        let status=SecItemUpdate(deepLIdentity as CFDictionary,attrs as CFDictionary)
        if status==errSecSuccess{return}
        if status==errSecItemNotFound,SecItemAdd(deepLIdentity.merging(attrs){_,v in v} as CFDictionary,nil)==errSecSuccess{return}
        throw DeepLFailure(status:0,message:"Could not save the DeepL key on this device.")
    }
    private func deepLRequest(_ route:String,_ credential:DeepLCredential,_ payload:[String:Any]?=nil) async throws->[String:Any] {
        let server=credential.free ? "https://api-free.deepl.com/v2/" : "https://api.deepl.com/v2/"
        var req=URLRequest(url:URL(string:server+route)!,timeoutInterval:22)
        req.setValue("DeepL-Auth-Key "+credential.key,forHTTPHeaderField:"Authorization")
        if let payload {
            let bytes=try JSONSerialization.data(withJSONObject:payload)
            guard bytes.count<=118000 else{throw DeepLFailure(status:0,message:"The DeepL translation batch is too large.")}
            req.httpMethod="POST";req.httpBody=bytes
            req.setValue("application/json",forHTTPHeaderField:"Content-Type")
        }
        let (body,response)=try await translationNetwork.data(for:req)
        let status=(response as? HTTPURLResponse)?.statusCode ?? 0
        switch status{
        case 401,403:throw DeepLFailure(status:status,message:"DeepL rejected this key. Check or replace it in Settings.")
        case 456:throw DeepLFailure(status:status,message:"Your DeepL account’s translation limit has been reached.")
        case 429:throw DeepLFailure(status:status,message:"DeepL is rate-limiting requests. Try again later.")
        default:break
        }
        guard status==200,body.count<=1000000,let response=try JSONSerialization.jsonObject(with:body) as? [String:Any] else{
            throw DeepLFailure(status:status,message:"DeepL could not complete this request.")
        }
        return response
    }
    private func cloud(_ e:[String:Any],_ id:String) {
        func reply(_ result:[String:Any]=[:]){
            var payload=result;payload["id"]=id;payload["connected"]=deepLCredential() != nil
            emit("panelDeviceReply",payload)
        }
        func usage(_ value:[String:Any],changed:Bool=false)->[String:Any] {
            var result:[String:Any]=["verified":true,"changed":changed]
            result["used"]=value["character_count"];result["limit"]=value["character_limit"]
            return result
        }
        func failed(_ error:Error){
            if let failure=error as? DeepLFailure {reply(["status":failure.status,"error":failure.message])}
            else {reply(["error":"DeepL could not be reached. Check your connection or use Automatic."])}
        }
        switch e["op"] as? String {
        case "configure":
            let box=UIAlertController(title:ui("Connect DeepL", "Подключить DeepL"),
                message:ui("Copy the API key from your DeepL account and paste it here. Panel Ferry checks the key before saving it on this device.",
                           "Скопируйте ключ API из аккаунта DeepL и вставьте его сюда. Panel Ferry проверит ключ и сохранит его на этом устройстве."),
                preferredStyle:.alert)
            box.addTextField { f in f.placeholder=self.ui("Paste your API key", "Вставьте ключ API");f.isSecureTextEntry=true;f.autocorrectionType = .no;f.autocapitalizationType = .none }
            box.addAction(UIAlertAction(title:ui("Cancel", "Отмена"),style:.cancel){_ in reply(["cancelled":true])})
            box.addAction(UIAlertAction(title:ui("Check and save", "Проверить и сохранить"),style:.default){[weak box] _ in
                let key=box?.textFields?.first?.text?.trimmingCharacters(in:.whitespacesAndNewlines) ?? ""
                box?.textFields?.first?.text=nil
                guard key.range(of:"^[a-zA-Z0-9._:-]{12,250}$",options:.regularExpression) != nil else{reply(["error":"Paste a key from your DeepL API account."]);return}
                Task {
                    do {
                        var credential=DeepLCredential(key:key,free:key.hasSuffix(":fx"))
                        let quota:[String:Any]
                        do {quota=try await self.deepLRequest("usage",credential)}
                        catch let failure as DeepLFailure where [401,403].contains(failure.status) {
                            credential=DeepLCredential(key:key,free:!credential.free)
                            quota=try await self.deepLRequest("usage",credential)
                        }
                        try self.saveDeepL(credential);reply(usage(quota,changed:true))
                    }catch{failed(error)}
                }
            })
            present(box,animated:true)
        case "forget":
            let status=SecItemDelete(deepLIdentity as CFDictionary)
            if status==errSecSuccess||status==errSecItemNotFound {reply(["changed":true])}
            else {reply(["error":"Could not remove the stored key."])}
        case "check":
            guard let credential=deepLCredential() else{reply(["error":"Connect a DeepL API key in Settings."]);return}
            Task {do{reply(usage(try await deepLRequest("usage",credential)))}catch{failed(error)}}
        case "translate":
            guard let credential=deepLCredential() else{
                reply(["error":"Connect a DeepL API key in Settings."]);return
            }
            let context=e["context"] as? String ?? ""
            guard let lines=e["texts"] as? [String],(1...12).contains(lines.count),let to=e["to"] as? String,
                  lines.allSatisfy({ !$0.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty && $0.utf16.count<=700 }),
                  lines.reduce(0,{$0+$1.unicodeScalars.count})<=6000,context.utf16.count<=3500 else{
                reply(["status":422,"error":"The translation batch is invalid."]);return
            }
            let source=(e["from"] as? String ?? "").uppercased()
            let from=["ZH-HANS","ZH-HANT"].contains(source) ? "ZH" : source
            let target=to=="en" ? "EN-US" : to=="pt" ? "PT-PT" : to.uppercased()
            Task {
                do {
                    var payload:[String:Any]=["text":lines,"target_lang":target]
                    if !context.isEmpty {payload["context"]=context}
                    if from.range(of:"^[A-Z]{2,3}$",options:.regularExpression) != nil {payload["source_lang"]=from}
                    if !credential.free {payload["model_type"]="prefer_quality_optimized"}
                    let result:[String:Any]
                    do {result=try await deepLRequest("translate",credential,payload)}
                    catch let failure as DeepLFailure where failure.status==400 && payload["model_type"] != nil {
                        payload.removeValue(forKey:"model_type")
                        result=try await deepLRequest("translate",credential,payload)
                    }
                    let texts=(result["translations"] as? [[String:Any]] ?? []).compactMap{$0["text"] as? String}
                    guard texts.count==lines.count,
                          texts.allSatisfy({ !$0.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty && $0.utf16.count<=9000 }) else{
                        throw DeepLFailure(status:502,message:"DeepL returned an incomplete batch.")
                    }
                    reply(["texts":texts])
                }catch{failed(error)}
            }
        default:reply()
        }
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView) {
        if webView === retainedLayout {retainedLayout=nil;return}
        if webView === shell {
            incomingChapter = nil
            translationRun = nil
            endTranslationTask()
            closeLayout()
            shell.reload()
        } else if webView === layout {closeLayout("The website layout closed. Reading can continue in Panel Ferry.")} else if webView === source {finish(["error":"The website closed during import. Reopen its link."])}
    }

    private func samePage(_ a:URL?,_ b:URL?)->Bool {
        guard let a,let b else{return false}
        var x=URLComponents(url:a,resolvingAgainstBaseURL:false),y=URLComponents(url:b,resolvingAgainstBaseURL:false)
        x?.fragment=nil;y?.fragment=nil
        return x?.url==y?.url
    }
    private func handleLayout(_ input:[String:Any],_ id:String) {
        let token=input["token"] as? String ?? ""
        var reply:[String:Any]=["id":id]
        switch input["op"] as? String {
        case "open":
            let filtered=input["blockAds"] as? Bool ?? true
            if let raw=input["url"] as? String,let url=publicURL(raw),!token.isEmpty,token.count<=80,!layoutScript.isEmpty,
               !filtered || publisherFilter?.blocks(url) != true {
                openLayout(url,token,input["ref"] as? Int ?? -1,offset:input["offset"] as? Double ?? 0,blockAds:filtered)
                reply["opened"]=true
            }
        case "close":
            if token==layoutToken {closeLayout()}
        case "status":
            if token==layoutToken,let message=input["message"] as? String,message.count<=64 {
                layoutProgress=message;updateLayoutStatus()
            }
        case "patch":
            if layoutReady,let w=layout,token==layoutToken,let p=input["patch"] as? [String:Any],
               let url=p["page"] as? String,samePage(URL(string:url),layoutURL),
               samePage(w.url,layoutURL),let size=(try? JSONSerialization.data(withJSONObject:p))?.count,size<170000 {
                w.callAsyncJavaScript("return window.__panelFerryLayout?.receive(patch) ?? false",arguments:["patch":p],in:nil,in:.defaultClient){[weak self,weak w] result in
                    guard let self else{return}
                    if case .success(let value)=result {reply["applied"] = w === layout && (value as? Bool == true)}
                    emit("panelDeviceReply",reply)
                }
                return
            }
        default:break
        }
        emit("panelDeviceReply",reply)
    }
    private func openLayout(_ url:URL,_ id:String,_ first:Int,offset:Double,blockAds:Bool) {
        closeLayout()
        layoutToken=id;layoutURL=url;layoutTranslated=true;layoutNear = -1;layoutFirst=first
        layoutOffset = -1;layoutFirstOffset=offset.isFinite ? max(0,min(1,offset)) : 0
        layoutReview=false;layoutPlacing=false;layoutReturning=false
        layoutProgress="";layoutAds=blockAds
        let w:WKWebView
        let reuse:Bool
        if let saved=retainedLayout,retainedAds==blockAds,samePage(saved.url,url){
            w=saved;reuse=true
        }else{
            let cfg=publisherConfiguration(blockAds)
            w=WKWebView(frame:.zero,configuration:cfg);reuse=false
        }
        retainedLayout=nil;w.navigationDelegate=self;layout=w
        let back=UIButton(type:.system);back.setTitle(ui("Reader", "К чтению"),for:.normal);back.addTarget(self,action:#selector(returnToReader),for:.touchUpInside)
        back.accessibilityLabel=ui("Back to the reader", "Вернуться к чтению в приложении")
        let label=UILabel();label.textAlignment = .center;label.font = .preferredFont(forTextStyle:.footnote);label.text=ui("Loading page…", "Загружаем страницу…");label.numberOfLines=0
        label.setContentCompressionResistancePriority(.defaultLow,for:.horizontal);layoutStatus=label
        let toggle=UIButton(type:.system)
        updateTranslationButton(toggle)
        toggle.addTarget(self,action:#selector(toggleLayout(_:)),for:.touchUpInside)
        let fullscreen=UIButton(type:.system);fullscreen.setImage(UIImage(systemName:"arrow.up.left.and.arrow.down.right"),for:.normal)
        fullscreen.accessibilityLabel=ui("Enter fullscreen", "На весь экран")
        fullscreen.widthAnchor.constraint(greaterThanOrEqualToConstant:44).isActive=true
        fullscreen.addTarget(self,action:#selector(toggleLayoutFullscreen),for:.touchUpInside);layoutFullscreenButton=fullscreen
        let bar=UIStackView(arrangedSubviews:[back,label,toggle,fullscreen]);bar.spacing=6;bar.isLayoutMarginsRelativeArrangement=true
        bar.layoutMargins=UIEdgeInsets(top:3,left:12,bottom:3,right:12);bar.heightAnchor.constraint(greaterThanOrEqualToConstant:44).isActive=true
        bar.backgroundColor = .systemBackground;layoutBar=bar
        let pane=UIView();pane.backgroundColor = .systemBackground
        pane.addSubview(w);pane.addSubview(bar)
        w.translatesAutoresizingMaskIntoConstraints=false;bar.translatesAutoresizingMaskIntoConstraints=false
        layoutTop=w.topAnchor.constraint(equalTo:pane.topAnchor)
        let below=w.topAnchor.constraint(equalTo:bar.bottomAnchor);layoutUnderBar=below
        NSLayoutConstraint.activate([w.leadingAnchor.constraint(equalTo:pane.leadingAnchor),w.trailingAnchor.constraint(equalTo:pane.trailingAnchor),
            w.bottomAnchor.constraint(equalTo:pane.bottomAnchor),below,
            bar.topAnchor.constraint(equalTo:pane.topAnchor),bar.leadingAnchor.constraint(equalTo:pane.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo:pane.trailingAnchor)])
        let tap=UITapGestureRecognizer(target:self,action:#selector(tapLayout(_:)))
        tap.delegate=self;tap.cancelsTouchesInView=false;w.addGestureRecognizer(tap)
        layoutPane=pane;shell.accessibilityElementsHidden=true;pin(pane)
        if reuse {didPrepareLayout(w)} else {w.load(URLRequest(url:url))}
    }
    @objc private func toggleLayoutFullscreen() { setLayoutImmersive(!layoutImmersive) }
    private func setLayoutImmersive(_ enabled:Bool) {
        guard layoutImmersive != enabled else{return}
        layoutImmersive=enabled
        layoutTop?.isActive=false;layoutUnderBar?.isActive=false
        (enabled ? layoutTop : layoutUnderBar)?.isActive=true
        let symbol=enabled ? "arrow.down.right.and.arrow.up.left" : "arrow.up.left.and.arrow.down.right"
        layoutFullscreenButton?.setImage(UIImage(systemName:symbol),for:.normal)
        layoutFullscreenButton?.accessibilityLabel=enabled ? ui("Exit fullscreen", "Выйти из полноэкранного режима") : ui("Enter fullscreen", "На весь экран")
        showLayoutChrome(true)
        setImmersive(enabled)
    }
    private func showLayoutChrome(_ shown:Bool) {
        layoutChromeTimer?.cancel();layoutChromeTimer=nil
        layoutBar?.isHidden = !shown
        guard shown,layoutImmersive,!UIAccessibility.isVoiceOverRunning else{return}
        let task=DispatchWorkItem { [weak self] in self?.layoutBar?.isHidden=true }
        layoutChromeTimer=task
        DispatchQueue.main.asyncAfter(deadline:.now()+3.2,execute:task)
    }
    @objc private func tapLayout(_ gesture:UITapGestureRecognizer) {
        guard layoutImmersive,let w=gesture.view as? WKWebView,w === layout,
              w.bounds.width>0,w.bounds.height>0 else{return}
        let point=gesture.location(in:w)
        let x=point.x/w.bounds.width,y=point.y/w.bounds.height
        guard (0.28...0.72).contains(x) else{return}
        if !layoutReady {showLayoutChrome(layoutBar?.isHidden==true);return}
        w.callAsyncJavaScript("return window.__panelFerryLayout?.controlsHit(x,y) ?? false",
            arguments:["x":x,"y":y],in:nil,in:.defaultClient){[weak self,weak w] result in
                guard let self,let w,w === layout,layoutImmersive,case .success(let hit)=result,hit as? Bool==true else{return}
                showLayoutChrome(layoutBar?.isHidden==true)
            }
    }
    func gestureRecognizer(_ gestureRecognizer:UIGestureRecognizer,
        shouldRecognizeSimultaneouslyWith otherGestureRecognizer:UIGestureRecognizer)->Bool { true }
    @objc private func returnToReader(){
        guard !layoutReturning,let w=layout else{return}
        guard layoutReady else{closeLayout();return}
        layoutReturning=true
        w.evaluateJavaScript("window.__panelFerryLayout?.near()",in:nil,in:.defaultClient){[weak self,weak w] result in
            guard let self,let w,w === layout else{return}
            if case .success(let value)=result {receiveLayoutPosition(value)}
            closeLayout()
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+0.22){[weak self,weak w] in
            guard let self,let w,w === layout else{return}
            closeLayout()
        }
    }
    private func updateTranslationButton(_ button:UIButton) {
        button.setTitle(layoutTranslated ? ui("Original", "Оригинал") : ui("Translation", "Перевод"),for:.normal)
        button.accessibilityLabel=layoutTranslated
            ? ui("Show the original page", "Показать оригинал страницы")
            : ui("Show the translated page", "Показать перевод страницы")
    }
    @objc private func toggleLayout(_ button:UIButton){
        layoutTranslated.toggle()
        updateTranslationButton(button)
        applyLayoutMode()
    }
    private func applyLayoutMode(){
        guard layoutReady,let w=layout else{return}
        updateLayoutStatus()
        w.callAsyncJavaScript("window.__panelFerryLayout?.show(translated)",arguments:["translated":layoutTranslated],in:nil,in:.defaultClient,completionHandler:nil)
    }
    private func updateLayoutStatus() {
        guard layoutReady else{return}
        let status=layoutTranslated ? (layoutProgress.isEmpty ? ui("Translated page", "Страница с переводом") : layoutProgress) : ui("Original page", "Оригинал страницы")
        layoutStatus?.text=layoutAds ? status+ui("\nFiltering ads", "\nБлокируем рекламу") : status
    }
    private func didPrepareLayout(_ w:WKWebView) {
        guard !layoutReady else{return}
        layoutReady=true;applyLayoutMode()
        if layoutFirst>=0 {
            w.callAsyncJavaScript("window.__panelFerryLayout?.scrollToRef(ref,offset)",arguments:["ref":layoutFirst,"offset":layoutFirstOffset],
                                  in:nil,in:.defaultClient,completionHandler:nil)
            layoutFirst = -1
        }
        emit("panelLayoutEvent",["ready":true,"token":layoutToken])
        layoutPositionPass+=1
        checkLayoutPosition(w,layoutPositionPass)
    }
    private func startLayout(_ w:WKWebView){
        guard w === layout,samePage(w.url,layoutURL),!layoutReady else{return}
        w.evaluateJavaScript((layoutAds ? publisherCleaner+"\n" : "")+layoutScript+"\n"+capture,in:nil,in:.defaultClient){[weak self,weak w] _ in
            if let w {self?.waitForLayout(w,0)}
        }
    }
    private func waitForLayout(_ w:WKWebView,_ n:Int){
        guard w === layout,samePage(w.url,layoutURL) else{return}
        if n>55{closeLayout("The website took too long to prepare its layout.");return}
        let script="window.__panelFerryScan?.ready === true ? !window.__panelFerryScan.error : null"
        w.evaluateJavaScript(script,in:nil,in:.defaultClient){[weak self,weak w] result in
            guard let self,let w,w === layout else{return}
            if case .success(let value)=result,let ok=value as? Bool {
                guard ok else{closeLayout("The publisher page’s layout could not be read.");return}
                didPrepareLayout(w);return
            }
            DispatchQueue.main.asyncAfter(deadline:.now()+0.25){[weak self,weak w] in
                if let w {self?.waitForLayout(w,n+1)}
            }
        }
    }
    private func checkLayoutPosition(_ w:WKWebView,_ pass:Int){
        guard w === layout,layoutReady,pass==layoutPositionPass else{return}
        w.evaluateJavaScript("window.__panelFerryLayout?.near()",in:nil,in:.defaultClient){[weak self,weak w] result in
            guard let self,let w,w === layout,layoutReady,pass==layoutPositionPass else{return}
            if case .success(let value)=result {receiveLayoutPosition(value)}
            DispatchQueue.main.asyncAfter(deadline:.now()+1.6){[weak self,weak w] in
                if let w {self?.checkLayoutPosition(w,pass)}
            }
        }
    }
    private func receiveLayoutPosition(_ value:Any?){
        guard let status=value as? [String:Any],let ref=status["ref"] as? Int,(-1...4000).contains(ref),
              let offset=status["offset"] as? Double,(0...1).contains(offset),
              let review=status["review"] as? Bool,let placing=status["placing"] as? Bool,
              ref != layoutNear || abs(offset-layoutOffset)>=0.01 || review != layoutReview || placing != layoutPlacing else{return}
        layoutNear=ref;layoutOffset=offset;layoutReview=review;layoutPlacing=placing
        emit("panelLayoutEvent",["ref":ref,"offset":offset,"review":review,"placing":placing,"token":layoutToken])
    }
    private func closeLayout(_ error:String?=nil){
        guard let previous=layout else{return}
        setLayoutImmersive(false)
        layout=nil;layoutReady=false;layoutURL=nil
        previous.navigationDelegate=nil;previous.stopLoading();layoutPane?.removeFromSuperview()
        layoutPane=nil;layoutBar=nil;layoutFullscreenButton=nil;layoutTop=nil;layoutUnderBar=nil
        layoutStatus=nil;shell.accessibilityElementsHidden=false
        var event:[String:Any]=["token":layoutToken,"closed":true]
        if let error {event["error"]=error}
        emit("panelLayoutEvent",event);layoutToken=""
    }

    private func openSource(_ url:URL,_ id:String,behind:Bool=false,blockAds:Bool=true) {
        closeSource();images.reset();token=id;backgroundSource=behind
        sourceAds=blockAds
        sourceURL=url
        sourceCommitted=false
        if !behind{retainedLayout=nil}
        if blockAds,publisherFilter?.blocks(url)==true {blockedPublisher();return}
        let cfg=publisherConfiguration(blockAds)
        let w=WKWebView(frame:.zero,configuration:cfg);w.navigationDelegate=self;source=w
        let cancel=UIButton(type:.system);cancel.setTitle(ui("Cancel", "Отмена"),for:.normal);cancel.addTarget(self,action:#selector(cancelSource),for:.touchUpInside)
        let scan=UIButton(type:.system);scan.setTitle(ui("Scan page", "Сканировать"),for:.normal);scan.addTarget(self,action:#selector(scanNow),for:.touchUpInside)
        scan.accessibilityLabel=ui("Scan this page for text and images", "Найти текст и изображения на странице")
        let text=UILabel();text.text=url.host;text.textAlignment = .center;text.font = .preferredFont(forTextStyle:.footnote)
        text.lineBreakMode = .byTruncatingMiddle;text.setContentCompressionResistancePriority(.defaultLow,for:.horizontal)
        let bar=UIStackView(arrangedSubviews:[cancel,text,scan]);bar.spacing=10;bar.isLayoutMarginsRelativeArrangement=true;bar.layoutMargins=UIEdgeInsets(top:3,left:12,bottom:3,right:12)
        bar.heightAnchor.constraint(greaterThanOrEqualToConstant:44).isActive=true
        let stack=UIStackView(arrangedSubviews:[bar,w]);stack.axis = .vertical;stack.backgroundColor = .systemBackground
        overlay=stack;pin(stack);if behind{stack.accessibilityElementsHidden=true;stack.isUserInteractionEnabled=false;view.sendSubviewToBack(stack)};w.load(URLRequest(url:url))
    }
    @objc private func cancelSource() { finish(["cancelled":true]) }
    @objc private func scanNow() { generation+=1;startScan(generation) }
    private func closeSource() { backgroundSource=false;generation+=1;source?.navigationDelegate=nil;source?.stopLoading();source=nil;sourceURL=nil;overlay?.removeFromSuperview();overlay=nil }
    private func finish(_ data:[String:Any]) {
        var msg=data;msg["token"]=token
        if !backgroundSource,data["snapshot"] != nil,let w=source {
            overlay?.removeArrangedSubview(w);w.removeFromSuperview()
            retainedLayout=w;retainedAds=sourceAds;source=nil
        }
        closeSource();emit("panelCaptured",msg)
    }
    private func blockedPublisher() {
        finish(["error":ui("An advertising link was blocked. Open a direct chapter link.",
                           "Рекламная ссылка заблокирована. Откройте прямую ссылку на главу.")])
    }
    private func samePublisher(_ url:URL,_ source:URL?)->Bool {
        func site(_ value:URL)->String? {
            value.host?.lowercased().replacingOccurrences(of:#"^(?:www|mobile|m)\."#,with:"",options:.regularExpression)
        }
        guard let source,url.scheme=="https",url.port==source.port else{return false}
        return site(url)==site(source)
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
        let url=action.request.url
        let filtered=webView === source ? sourceAds : webView === layout ? layoutAds : webView === retainedLayout && retainedAds
        if filtered {
            guard let url,let frame=action.targetFrame else{
                decisionHandler(.cancel);return
            }
            if publisherFilter?.blocks(url)==true {
                decisionHandler(.cancel)
                if webView === source,frame.isMainFrame,!sourceCommitted {blockedPublisher()}
                return
            }
            if frame.isMainFrame {
                guard publicURL(url.absoluteString) != nil else{decisionHandler(.cancel);return}
                if webView === source {
                    if !samePublisher(url,sourceURL) {
                        guard !backgroundSource,action.sourceFrame.isMainFrame,action.navigationType == .linkActivated else{
                            decisionHandler(.cancel)
                            if !sourceCommitted {blockedPublisher()}
                            return
                        }
                        sourceURL=url
                    } else if sourceCommitted,action.navigationType == .other,!samePage(url,sourceURL) {
                        decisionHandler(.cancel)
                        return
                    }
                }
            }
        }
        if webView === shell {
            decisionHandler(url?.absoluteString=="about:blank" || url?.scheme=="panelferry" && url?.host=="app" ? .allow:.cancel)
        }else if webView === retainedLayout,action.targetFrame?.isMainFrame ?? true {
            decisionHandler(.cancel)
        }else if webView === layout,action.targetFrame?.isMainFrame ?? true,let url,!samePage(url,layoutURL){
            decisionHandler(.cancel)
            if action.navigationType == .linkActivated,(!filtered || action.sourceFrame.isMainFrame),
               let destination=publicURL(url.absoluteString){
                emit("panelLayoutEvent",["url":destination.absoluteString,"token":layoutToken])
                closeLayout()
            }
        }else {decisionHandler(url?.scheme=="https" || url?.absoluteString=="about:blank" ? .allow:.cancel)}
    }
    func webView(_ webView:WKWebView,decidePolicyFor response:WKNavigationResponse,decisionHandler:@escaping (WKNavigationResponsePolicy)->Void) {
        // Check the final destination of server redirects as well as clicked links.
        if webView === source,sourceAds,response.isForMainFrame,let url=response.response.url,
           !samePublisher(url,sourceURL) || publisherFilter?.blocks(url)==true {
            decisionHandler(.cancel)
            blockedPublisher()
            return
        }
        decisionHandler(.allow)
    }
    func webView(_ webView:WKWebView,didCommit navigation:WKNavigation!) {
        if webView === source {
            sourceCommitted=true
            sourceURL=webView.url ?? sourceURL
        }
    }
    func webView(_ webView:WKWebView,didStartProvisionalNavigation navigation:WKNavigation!) {
        if webView === source {generation+=1}
        if webView === layout,layoutReady {
            layoutReady=false;layoutFirst=layoutNear;layoutFirstOffset=max(0,layoutOffset)
            emit("panelLayoutEvent",["preparing":true,"token":layoutToken])
        }
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!) {
        if webView === shell {ReaderNotifications.shared.connect(webView);return}
        if webView === layout {
            DispatchQueue.main.asyncAfter(deadline:.now()+0.65){[weak self,weak webView] in
                if let webView {self?.startLayout(webView)}
            };return
        }
        guard webView === source else {return}
        generation+=1;let gen=generation
        DispatchQueue.main.asyncAfter(deadline:.now()+0.6){[weak self] in self?.startScan(gen)}
    }
    private func startScan(_ gen:Int) {
        guard gen==generation,let w=source else{return}
        w.evaluateJavaScript((sourceAds ? publisherCleaner+"\n" : "")+layoutScript+"\n"+capture,in:nil,in:.defaultClient){ [weak self] _ in self?.poll(gen,0) }
    }
    private func poll(_ gen:Int,_ count:Int) {
        guard gen==generation,let w=source else{return}
        if count>50 {finish(["error":"This page could not be captured. Try a direct chapter link."]);return}
        let js="window.__panelFerryScan && window.__panelFerryScan.ready ? JSON.stringify(window.__panelFerryScan) : null"
        w.evaluateJavaScript(js,in:nil,in:.defaultClient){ [weak self] result in
            guard let self=self, self.generation==gen else{return}
            if case .success(let value)=result,let text=value as? String,
               let result=(try? JSONSerialization.jsonObject(with:Data(text.utf8))) as? [String:Any] {
                if let error=result["error"] as? String {self.finish(["error":error]);return}
                if var doc=result["value"] as? [String:Any] {
                    doc["url"]=w.url?.absoluteString ?? ""
                    if self.sourceAds,let filter=self.publisherFilter,let items=doc["items"] as? [[String:Any]] {
                        doc["items"]=items.filter { item in
                            guard item["type"] as? String=="image",let raw=item["src"] as? String,let url=URL(string:raw) else{return true}
                            return !filter.blocks(url)
                        }
                    }
                    w.configuration.websiteDataStore.httpCookieStore.getAllCookies { [weak self] list in
                        guard let self=self, self.generation==gen else{return}
                        self.local.cookies=list;self.finish(["snapshot":doc])
                    }
                    return
                }
            }
            DispatchQueue.main.asyncAfter(deadline:.now()+0.35){[weak self] in self?.poll(gen,count+1)}
        }
    }
    func webView(_ webView:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error) {
        if webView === layout {
            if (error as NSError).code != NSURLErrorCancelled {closeLayout("The publisher page could not be opened.")}
            return
        }
        guard webView === source else{return}
        if (error as NSError).code != NSURLErrorCancelled {finish(["error":"The website could not be opened. Check the link and connection."])}
    }
}
